import RAPIER from "@dimforge/rapier3d-compat";
import {
  BALL_R,
  CELL,
  CELL_FLOOR_HALF,
  FLOOR_T,
  FRAME_GUARD,
  PIT_WELL,
  SPAWN_Y,
  MEADOW_DROP,
  WALL,
  isSolid,
  type MazeLayout,
  type PieceKind,
  type TowerLayout,
} from "./layout.ts";
import { DIRECTION_VECTOR, type Direction } from "./maze.ts";
import { conjugate, quatFromTilt, rotateVec, type Quat, type Vec3 } from "./math.ts";
import { resolveFloorPhysics, type PlaySettings } from "./playSettings.ts";

const STEP = 1 / 90;
const MAX_STEPS = 5;
const FALL_Y = -0.08;
const VOID_Y = -(PIT_WELL + BALL_R);
const HATCH_REACH = (CELL - WALL) * 0.46;
const BOOST_ACCEL = 34;
const STICK_LIFT = 0.035;
const STICK_SINK = 0.02;
const CRUMBLE_HOLD = 1.7;
const CRUMBLE_REGEN = 5;
/** Max tangent speed while on a switch plate (still a pause, not a drive-by). */
const SWITCH_SPEED = 1.85;
const ICE_DAMP = 0.08;
const STAR_TIME = 7;
const STAR_SCALE = 1.75;
const HOVER_TIME = 8;
const HOVER_GAP = 0.12;
const GHOST_TIME = 8;
/** How close the ball must be to a one-way's entry face before it opens. */
const ONE_WAY_APPROACH = CELL * 0.55;
const EMPTY_IDS: string[] = [];
Object.freeze(EMPTY_IDS);

type WarpExit = { key: string; x: number; z: number };

type Surface = {
  collider: RAPIER.Collider;
  kind: PieceKind;
  floor: number;
  cell?: string;
  gate?: string;
  wall?: string;
  oneWay?: Direction;
};

export interface CrumbleView {
  cell: string;
  progress: number;
  gone: boolean;
}

export interface Pose {
  board: Quat;
  ballPosition: Vec3;
  ballRotation: Quat;
  ballScale: number;
  starPower: number;
  hoverPower: number;
  ghostPower: number;
  fallingThrough: boolean;
  crumbles: CrumbleView[];
  gates: string[];
  /** Interior wall ids for one-way gates that are currently open. */
  oneWays: string[];
  smashed: string[];
  gatesSet?: ReadonlySet<string>;
  oneWaysSet?: ReadonlySet<string>;
  smashedSet?: ReadonlySet<string>;
  crumbleMap?: ReadonlyMap<string, CrumbleView>;
}

export type SimEvent = "none" | "fell" | "goal" | "descend" | "escape" | "fail";

let ready: Promise<void> | null = null;

export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

export class Simulation {
  private readonly world: RAPIER.World;
  private readonly board: RAPIER.RigidBody;
  private readonly ball: RAPIER.RigidBody;
  private layout!: MazeLayout;
  private readonly levels: MazeLayout[];
  private readonly story: number;
  private active = 0;
  private fallingThrough = false;
  private escaping = false;
  private failing = false;
  private sentDescend = false;
  private sentEscape = false;
  private meadowY = -MEADOW_DROP;
  private fallShield = 0;
  private readonly boardRot: Quat = { x: 0, y: 0, z: 0, w: 1 };
  private readonly ballPos: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly ballRot: Quat = { x: 0, y: 0, z: 0, w: 1 };
  private readonly lin: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly surfaces: Surface[] = [];
  private readonly ballCollider: RAPIER.Collider;
  private acc = 0;
  private appliedPitch = 0;
  private appliedRoll = 0;
  private goalTime = 0;
  private maxSpeed = 6.2;
  private cols!: number;
  private rows!: number;
  private originX!: number;
  private originZ!: number;
  private grip = 1;
  private raised = 0;
  private readonly boostDir = new Map<string, { x: number; z: number }>();
  private readonly warpTo = new Map<string, WarpExit>();
  private readonly holes = new Set<string>();
  private readonly ice = new Set<string>();
  private readonly crumbles = new Set<string>();
  private readonly crumbleTime = new Map<string, number>();
  private readonly crumbleGone = new Set<string>();
  private readonly switches = new Map<string, string>();
  private readonly openGates = new Set<string>();
  private readonly openOneWays = new Set<string>();
  private readonly smashed = new Set<string>();
  private gatesDirty = true;
  private oneWaysDirty = true;
  private smashedDirty = true;
  private cachedGates: string[] = EMPTY_IDS;
  private cachedOneWays: string[] = EMPTY_IDS;
  private cachedSmashed: string[] = EMPTY_IDS;
  private readonly crumbleViews: CrumbleView[] = [];
  private readonly crumbleViewMap = new Map<string, CrumbleView>();
  private readonly hearts = new Set<string>();
  private readonly coins = new Set<string>();
  private readonly stars = new Set<string>();
  private readonly wings = new Set<string>();
  private readonly ghosts = new Set<string>();
  private readonly pickedHearts: string[] = [];
  private readonly pickedCoins: string[] = [];
  private readonly pickedStars: string[] = [];
  private readonly pickedWings: string[] = [];
  private readonly pickedGhosts: string[] = [];
  private readonly ghostHold = new Set<Surface>();
  private readonly hoverPlates: RAPIER.Collider[] = [];
  private ballR = BALL_R;
  private starLeft = 0;
  private hoverLeft = 0;
  private ghostLeft = 0;
  private damping = 0.55;
  private settings!: PlaySettings;
  private onIce = false;
  private warpGrace = "";
  private boosting = false;
  private dropping = false;
  private dropSettled = false;
  private dropReported = false;
  private dropX = 0;
  private dropZ = 0;
  private dropY = 0;
  private dropVy = 0;
  private aimX = 0;
  private aimZ = 0;

  constructor(layout: TowerLayout, settings: PlaySettings) {
    const first = layout.floors[0];
    if (!first) throw new Error("A tower needs a floor.");
    this.settings = settings;
    this.levels = layout.floors.slice();
    this.story = layout.story;
    this.useLayout(first);
    const startPhysics = resolveFloorPhysics(settings, first.physics);
    this.world = new RAPIER.World({ x: 0, y: -startPhysics.gravity, z: 0 });
    this.world.timestep = STEP;
    this.world.integrationParameters.numSolverIterations = 8;

    this.board = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    for (let floor = 0; floor < this.levels.length; floor += 1) {
      const level = this.levels[floor];
      if (!level) continue;
      this.addSolids(level, floor, -floor * this.story);
    }

    this.ball = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(first.start.x, SPAWN_Y, first.start.z)
        .setCcdEnabled(true)
        .setSoftCcdPrediction(0.12)
        .setCanSleep(true),
    );
    this.ballCollider = this.world.createCollider(
      RAPIER.ColliderDesc.ball(BALL_R)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setDensity(1.4),
      this.ball,
    );
    this.apply(settings);
  }

  apply(settings?: PlaySettings): void {
    if (settings) this.settings = settings;
    const active = resolveFloorPhysics(this.settings, this.levels[this.active]?.physics);
    this.world.gravity = { x: 0, y: -active.gravity, z: 0 };
    this.grip = active.grip;
    this.damping = active.damping;
    this.ball.setLinearDamping(active.damping * (this.onIce ? ICE_DAMP : 1));
    this.ball.setAngularDamping(active.damping * 0.51 * (this.onIce ? 0.25 : 1));
    this.maxSpeed = 3.2 + active.gravity * 0.125;
    this.ballCollider.setFriction(0.45 * active.grip);
    this.ballCollider.setRestitution(0);
    for (const surface of this.surfaces) {
      const grip = resolveFloorPhysics(this.settings, this.levels[surface.floor]?.physics).grip;
      const material = materialFor(surface.kind, grip);
      surface.collider.setFriction(material.friction);
      surface.collider.setRestitution(0);
    }
    this.ball.wakeUp();
  }

  update(dt: number, pitch: number, roll: number): SimEvent {
    if (Math.abs(pitch - this.appliedPitch) > 0.0008 || Math.abs(roll - this.appliedRoll) > 0.0008) {
      this.ball.wakeUp();
    }

    this.acc += Math.min(dt, 0.05);
    let steps = 0;
    while (this.acc >= STEP && steps < MAX_STEPS) {
      this.acc -= STEP;
      steps += 1;
    }
    if (steps === 0) return "none";

    const fromPitch = this.appliedPitch;
    const fromRoll = this.appliedRoll;
    let fell = false;
    for (let i = 1; i <= steps; i += 1) {
      const blend = i / steps;
      this.appliedPitch = fromPitch + (pitch - fromPitch) * blend;
      this.appliedRoll = fromRoll + (roll - fromRoll) * blend;
      this.board.setNextKinematicRotation(quatFromTilt(this.appliedPitch, this.appliedRoll));
      this.world.step();
      this.tickStar();
      this.tickHover();
      this.tickGhost();
      this.tickOneWays();
      this.tickCrumble();
      if (this.dropping) {
        this.advanceDrop();
        if (this.dropSettled && !this.dropReported) {
          this.dropReported = true;
          fell = true;
        }
      } else {
        this.applyTiles();
        this.stick();
        this.limitSpeed();
        this.contain();
        if (this.fallingThrough) this.guideToLanding();
        else if (this.escaping && this.sentEscape) this.guideToward(0, 0);
        else if (this.failing) this.guideToward(0, 0);
        if (this.fallShield > 0) this.fallShield = Math.max(0, this.fallShield - STEP);
        const local = this.localBall();
        if (
          !this.escaping
          && !this.failing
          && local.y < FALL_Y
          && this.fallShield <= 0
          && this.canFall(local)
        ) {
          if (!this.fallingThrough && this.inPassage(local)) {
            this.fallingThrough = true;
            if (this.inExit(local)) this.escaping = true;
          }
          if (!this.fallingThrough) this.beginDrop(local);
        }
      }
    }

    if (this.escaping) return this.trackEscape();
    if (this.failing) return this.trackFail();
    if (this.fallingThrough) return this.trackDescent();
    if (fell) {
      this.goalTime = 0;
      return "fell";
    }
    return "none";
  }

  pose(): Pose {
    this.board.rotation(this.boardRot);
    this.ball.translation(this.ballPos);
    this.ball.rotation(this.ballRot);
    if (this.gatesDirty) {
      this.cachedGates = this.openGates.size === 0 ? EMPTY_IDS : [...this.openGates];
      this.gatesDirty = false;
    }
    if (this.oneWaysDirty) {
      this.cachedOneWays = this.openOneWays.size === 0 ? EMPTY_IDS : [...this.openOneWays];
      this.oneWaysDirty = false;
    }
    if (this.smashedDirty) {
      this.cachedSmashed = this.smashed.size === 0 ? EMPTY_IDS : [...this.smashed];
      this.smashedDirty = false;
    }
    for (const view of this.crumbleViews) {
      const gone = this.crumbleGone.has(view.cell);
      const time = this.crumbleTime.get(view.cell) ?? 0;
      view.gone = gone;
      view.progress = gone ? 1 : Math.min(1, time / CRUMBLE_HOLD);
    }
    return {
      board: { x: this.boardRot.x, y: this.boardRot.y, z: this.boardRot.z, w: this.boardRot.w },
      ballPosition: { x: this.ballPos.x, y: this.ballPos.y, z: this.ballPos.z },
      ballRotation: { x: this.ballRot.x, y: this.ballRot.y, z: this.ballRot.z, w: this.ballRot.w },
      ballScale: this.ballR / BALL_R,
      starPower: this.starLeft > 0 ? this.starLeft / STAR_TIME : 0,
      hoverPower: this.hoverLeft > 0 ? this.hoverLeft / HOVER_TIME : 0,
      ghostPower: this.ghostLeft > 0 ? this.ghostLeft / GHOST_TIME : 0,
      fallingThrough: this.fallingThrough || this.escaping,
      crumbles: this.crumbleViews,
      gates: this.cachedGates,
      oneWays: this.cachedOneWays,
      smashed: this.cachedSmashed,
      gatesSet: this.openGates,
      oneWaysSet: this.openOneWays,
      smashedSet: this.smashed,
      crumbleMap: this.crumbleViewMap,
    };
  }

  private takeIds(picked: string[]): string[] {
    if (picked.length === 0) return EMPTY_IDS;
    const got = picked.slice();
    picked.length = 0;
    return got;
  }

  takeHearts(): string[] {
    return this.takeIds(this.pickedHearts);
  }

  takeCoins(): string[] {
    return this.takeIds(this.pickedCoins);
  }

  takeStars(): string[] {
    return this.takeIds(this.pickedStars);
  }

  takeWings(): string[] {
    return this.takeIds(this.pickedWings);
  }

  takeGhosts(): string[] {
    return this.takeIds(this.pickedGhosts);
  }

  hold(): void {
    this.ball.setGravityScale(0, true);
    this.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  resetBall(repairCrumble = true): void {
    this.board.rotation(this.boardRot);
    const placed = rotateVec(this.boardRot, {
      x: this.layout.start.x,
      y: SPAWN_Y,
      z: this.layout.start.z,
    });
    this.ball.setGravityScale(1, true);
    this.ball.setTranslation(placed, true);
    this.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.goalTime = 0;
    this.warpGrace = "";
    this.boosting = false;
    this.fallingThrough = false;
    this.escaping = false;
    this.failing = false;
    this.sentDescend = false;
    this.sentEscape = false;
    this.fallShield = 0;
    this.endStar();
    this.endHover();
    this.endGhost(true);
    this.restorePowerUps();
    this.restoreTiles(repairCrumble);
    this.clearDrop();
  }

  /** Put stars/wings/ghosts back on the active floor after a retry. */
  private restorePowerUps(): void {
    this.stars.clear();
    for (const star of this.layout.stars) this.stars.add(`${star.c},${star.r}`);
    this.wings.clear();
    for (const wing of this.layout.wings) this.wings.add(`${wing.c},${wing.r}`);
    this.ghosts.clear();
    for (const ghost of this.layout.ghosts) this.ghosts.add(`${ghost.c},${ghost.r}`);
    this.pickedStars.length = 0;
    this.pickedWings.length = 0;
    this.pickedGhosts.length = 0;
  }

  dropTop(): void {
    const gone = this.active;
    for (let i = this.surfaces.length - 1; i >= 0; i -= 1) {
      const surface = this.surfaces[i];
      if (!surface || surface.floor !== gone) continue;
      this.world.removeCollider(surface.collider, true);
      this.surfaces.splice(i, 1);
    }
    this.active += 1;
    const next = this.levels[this.active];
    if (next) {
      this.useLayout(next);
      this.crumbleTime.clear();
      this.crumbleGone.clear();
      if (this.openGates.size > 0) {
        this.openGates.clear();
        this.gatesDirty = true;
      }
      if (this.openOneWays.size > 0) {
        this.openOneWays.clear();
        this.oneWaysDirty = true;
      }
      if (this.smashed.size > 0) {
        this.smashed.clear();
        this.smashedDirty = true;
      }
      this.endStar();
      this.endHover();
      this.endGhost(true);
      this.onIce = false;
      this.apply();
    }
    this.goalTime = 0;
    this.warpGrace = "";
    this.boosting = false;
    this.fallingThrough = false;
    this.escaping = false;
    this.failing = false;
    this.sentDescend = false;
    this.sentEscape = false;
    this.clearDrop();
    this.ball.wakeUp();
  }

  beginEscape(): void {
    this.openMeadow();
    this.fallingThrough = false;
    this.failing = false;
    this.goalTime = 0;
    this.ballCollider.setSensor(false);
    this.ball.setGravityScale(1, true);
    this.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.flatten();
    this.ball.wakeUp();
  }

  beginFail(): void {
    this.clearDrop();
    this.openMeadow(true);
    this.fallingThrough = false;
    this.escaping = false;
    this.failing = true;
    this.goalTime = 0;
    this.ballCollider.setSensor(false);
    this.ball.setGravityScale(1, true);
    this.board.rotation(this.boardRot);
    const up = rotateVec(this.boardRot, { x: 0, y: 1, z: 0 });
    const fall = 2.4;
    this.ball.setLinvel({ x: -up.x * fall, y: -up.y * fall, z: -up.z * fall }, true);
    this.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.flatten();
    this.ball.wakeUp();
  }

  private openMeadow(clearAll = false): void {
    const gone = this.active;
    this.ghostLeft = 0;
    this.ghostHold.clear();
    for (let i = this.surfaces.length - 1; i >= 0; i -= 1) {
      const surface = this.surfaces[i];
      if (!surface) continue;
      if (!clearAll && surface.floor !== gone) continue;
      this.world.removeCollider(surface.collider, true);
      this.surfaces.splice(i, 1);
    }
    this.meadowY = -MEADOW_DROP;
    const half = Math.max(this.layout.width, this.layout.depth) * 1.6;
    const thick = 0.55;
    const ground = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half, thick, half)
        .setTranslation(0, this.meadowY - thick, 0)
        .setFriction(1.25 * this.grip)
        .setRestitution(0),
      this.board,
    );
    this.surfaces.push({ collider: ground, kind: "floor", floor: this.active });
  }

  shift(dy: number): void {
    this.raised += dy;
    for (const surface of this.surfaces) {
      const at = surface.collider.translationWrtParent();
      if (!at) continue;
      surface.collider.setTranslationWrtParent({ x: at.x, y: at.y + dy, z: at.z });
    }
    this.flatten();
    this.placeAtStart();
    this.fallShield = 0.4;
  }

  flatten(): void {
    this.board.setNextKinematicRotation(quatFromTilt(0, 0));
    this.appliedPitch = 0;
    this.appliedRoll = 0;
  }

  appendFloor(layout: MazeLayout): void {
    const floor = this.levels.length;
    this.levels.push(layout);
    this.addSolids(layout, floor, -floor * this.story + this.raised);
  }

  dispose(): void {
    this.world.free();
  }

  private indexTiles(layout: MazeLayout): void {
    this.boostDir.clear();
    this.warpTo.clear();
    this.holes.clear();
    this.ice.clear();
    this.crumbles.clear();
    this.switches.clear();
    for (const boost of layout.boosts) {
      this.boostDir.set(`${boost.c},${boost.r}`, DIRECTION_VECTOR[boost.dir]);
    }
    for (const hole of layout.holes) this.holes.add(hole);
    const grouped = new Map<number, WarpExit[]>();
    for (const warp of layout.warps) {
      const list = grouped.get(warp.pair) ?? [];
      list.push({ key: `${warp.c},${warp.r}`, x: warp.x, z: warp.z });
      grouped.set(warp.pair, list);
    }
    for (const list of grouped.values()) {
      const a = list[0];
      const b = list[1];
      if (!a || !b || list.length !== 2) continue;
      this.warpTo.set(a.key, b);
      this.warpTo.set(b.key, a);
    }
    for (const ice of layout.ices) this.ice.add(`${ice.c},${ice.r}`);
    for (const crumble of layout.crumbles) this.crumbles.add(`${crumble.c},${crumble.r}`);
    this.crumbleViews.length = 0;
    this.crumbleViewMap.clear();
    for (const cell of this.crumbles) {
      const view: CrumbleView = { cell, progress: 0, gone: false };
      this.crumbleViews.push(view);
      this.crumbleViewMap.set(cell, view);
    }
    for (const plate of layout.switches) {
      if (plate.gate) this.switches.set(`${plate.c},${plate.r}`, plate.gate);
    }
    this.hearts.clear();
    for (const heart of layout.hearts) this.hearts.add(`${heart.c},${heart.r}`);
    this.coins.clear();
    for (const coin of layout.coins) this.coins.add(`${coin.c},${coin.r}`);
    this.stars.clear();
    for (const star of layout.stars) this.stars.add(`${star.c},${star.r}`);
    this.wings.clear();
    for (const wing of layout.wings) this.wings.add(`${wing.c},${wing.r}`);
    this.ghosts.clear();
    for (const ghost of layout.ghosts) this.ghosts.add(`${ghost.c},${ghost.r}`);
  }

  private useLayout(layout: MazeLayout): void {
    this.layout = layout;
    this.cols = layout.cols;
    this.rows = layout.rows;
    this.originX = layout.minX;
    this.originZ = layout.minZ;
    this.indexTiles(layout);
  }

  private addSolids(layout: MazeLayout, floor: number, drop: number): void {
    const grip = resolveFloorPhysics(this.settings, layout.physics).grip;
    for (const piece of layout.pieces) {
      if (!isSolid(piece.kind)) continue;
      const guard = piece.kind === "frame" ? FRAME_GUARD : 0;
      // Meshes abut at CELL/2; expand walkable colliders so seams never catch the ball.
      const pad = walkableFloorPad(piece.kind);
      const desc = RAPIER.ColliderDesc.cuboid(piece.hx + pad, piece.hy + guard / 2, piece.hz + pad)
        .setTranslation(piece.x, piece.y + guard / 2 + drop, piece.z);
      const collider = this.world.createCollider(desc, this.board);
      if (piece.kind === "ice") collider.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      const material = materialFor(piece.kind, grip);
      collider.setFriction(material.friction);
      collider.setRestitution(0);
      this.surfaces.push({
        collider,
        kind: piece.kind,
        floor,
        cell: piece.cell,
        gate: piece.gate,
        wall: piece.wall,
        oneWay: piece.oneWay,
      });
    }
  }

  private applyTiles(): void {
    this.boosting = false;
    if (this.ball.gravityScale() === 0) return;
    let local = this.localBall();
    if (local.y < FALL_Y) return;
    let id = this.cellKeyAt(local);
    if (!id) {
      this.applyIce("", local);
      return;
    }

    const tileY = this.ballR + 0.26;
    const dest = this.warpTo.get(id);
    if (dest && this.warpGrace !== id && local.y < tileY) {
      this.ball.setTranslation(rotateVec(this.boardRot, { x: dest.x, y: local.y, z: dest.z }), true);
      this.warpGrace = dest.key;
      local = this.localBall();
      if (local.y < FALL_Y) return;
      id = this.cellKeyAt(local);
      if (!id) return;
    } else if (this.warpGrace && this.warpGrace !== id) {
      this.warpGrace = "";
    }

    if (local.y < tileY) this.applyBoost(id);
    this.applyIce(id, local);
    this.applySwitch(id, local);
    this.applyHeart(id, local);
    this.applyCoin(id, local);
    this.applyStar(id, local);
    this.applyWings(id, local);
    this.applyGhost(id, local);
  }

  private stick(): void {
    if (this.fallingThrough || this.escaping || this.failing || this.ball.gravityScale() === 0) return;
    this.board.rotation(this.boardRot);
    const local = this.localBall();
    if (this.canFall(local)) return;

    const ride = this.ballR + (this.hoverLeft > 0 ? HOVER_GAP : 0.012);
    const lift = local.y - ride;
    if (this.hoverLeft <= 0 && lift <= STICK_LIFT && lift >= -STICK_SINK) return;
    if (this.hoverLeft > 0 && Math.abs(lift) < 0.01) return;

    const up = rotateVec(this.boardRot, { x: 0, y: 1, z: 0 });
    this.ball.linvel(this.lin);
    const vn = this.lin.x * up.x + this.lin.y * up.y + this.lin.z * up.z;
    this.ball.setTranslation(rotateVec(this.boardRot, { x: local.x, y: ride, z: local.z }), true);
    this.ball.setLinvel(
      {
        x: this.lin.x - up.x * vn,
        y: this.lin.y - up.y * vn,
        z: this.lin.z - up.z * vn,
      },
      true,
    );
  }

  private canFall(local: Vec3): boolean {
    if (this.inPassage(local)) return true;
    const id = this.cellKeyAt(local);
    if (!id) return false;
    if (this.hoverLeft > 0 && this.holes.has(id)) return false;
    return this.holes.has(id) || this.crumbleGone.has(id);
  }

  private applyIce(id: string, local: Vec3): void {
    const tileY = this.ballR + 0.26;
    const on = this.ice.has(id) && local.y < tileY && local.y > FALL_Y;
    if (on === this.onIce) return;
    this.onIce = on;
    const grip = on ? ICE_DAMP : 1;
    this.ball.setLinearDamping(this.damping * grip);
    this.ball.setAngularDamping(this.damping * 0.51 * (on ? 0.25 : 1));
  }

  private tickCrumble(): void {
    if (this.crumbles.size === 0) return;
    const local = this.localBall();
    const tileY = this.ballR + 0.26;
    const standing = this.ball.gravityScale() !== 0 && local.y < tileY && local.y > FALL_Y;
    const id = standing ? this.cellKeyAt(local) : null;
    const occupied = this.cellKeyAt(local);
    for (const cell of this.crumbles) {
      if (this.crumbleGone.has(cell)) {
        const waited = (this.crumbleTime.get(cell) ?? 0) + STEP;
        this.crumbleTime.set(cell, waited);
        if (waited >= CRUMBLE_REGEN && occupied !== cell) this.restoreCrumble(cell);
        continue;
      }
      if (!this.crumbleTime.has(cell) && cell !== id) continue;
      const time = (this.crumbleTime.get(cell) ?? 0) + STEP;
      this.crumbleTime.set(cell, time);
      if (time >= CRUMBLE_HOLD) this.breakCrumble(cell);
    }
  }

  private breakCrumble(cell: string): void {
    this.crumbleGone.add(cell);
    this.crumbleTime.set(cell, 0);
    for (const surface of this.surfaces) {
      if (surface.floor === this.active && surface.cell === cell) surface.collider.setSensor(true);
    }
  }

  private restoreCrumble(cell: string): void {
    this.crumbleGone.delete(cell);
    this.crumbleTime.delete(cell);
    for (const surface of this.surfaces) {
      if (surface.floor === this.active && surface.cell === cell) surface.collider.setSensor(false);
    }
  }

  /** Instantly restore every broken crumble tile on the active floor. */
  restoreCrumbleTiles(): void {
    if (this.crumbleGone.size === 0 && this.crumbleTime.size === 0) return;
    for (const surface of this.surfaces) {
      if (surface.floor !== this.active) continue;
      if (surface.cell && this.crumbleGone.has(surface.cell)) surface.collider.setSensor(false);
    }
    this.crumbleTime.clear();
    this.crumbleGone.clear();
  }

  private applyHeart(id: string, local: Vec3): void {
    const tileY = this.ballR + 0.26;
    if (!this.hearts.has(id) || local.y >= tileY || local.y <= FALL_Y) return;
    this.hearts.delete(id);
    this.pickedHearts.push(id);
  }

  private applyCoin(id: string, local: Vec3): void {
    const tileY = this.ballR + 0.26;
    if (!this.coins.has(id) || local.y >= tileY || local.y <= FALL_Y) return;
    this.coins.delete(id);
    this.pickedCoins.push(id);
  }

  private applyStar(id: string, local: Vec3): void {
    const tileY = this.ballR + 0.26;
    if (!this.stars.has(id) || local.y >= tileY || local.y <= FALL_Y) return;
    this.stars.delete(id);
    this.pickedStars.push(id);
    this.beginStar();
  }

  private applyWings(id: string, local: Vec3): void {
    const tileY = this.ballR + 0.26;
    if (!this.wings.has(id) || local.y >= tileY || local.y <= FALL_Y) return;
    this.wings.delete(id);
    this.pickedWings.push(id);
    this.beginHover();
  }

  private applyGhost(id: string, local: Vec3): void {
    const tileY = this.ballR + 0.26;
    if (!this.ghosts.has(id) || local.y >= tileY || local.y <= FALL_Y) return;
    this.ghosts.delete(id);
    this.pickedGhosts.push(id);
    this.beginGhost();
  }

  private applySwitch(id: string, local: Vec3): void {
    const tileY = this.ballR + 0.26;
    if (local.y >= tileY || local.y <= FALL_Y) return;
    const gate = this.switches.get(id);
    if (!gate || this.openGates.has(gate) || this.smashed.has(gate)) return;
    if (this.tangentSpeed() > SWITCH_SPEED) return;
    this.openGates.add(gate);
    this.gatesDirty = true;
    for (const surface of this.surfaces) {
      if (surface.floor === this.active && (surface.gate === gate || surface.wall === gate)) {
        surface.collider.setSensor(true);
      }
    }
  }

  private tickStar(): void {
    if (this.starLeft <= 0) return;
    this.starLeft = Math.max(0, this.starLeft - STEP);
    this.smashContacts();
    if (this.starLeft <= 0) this.endStar();
  }

  private tickHover(): void {
    if (this.hoverLeft <= 0) return;
    this.hoverLeft = Math.max(0, this.hoverLeft - STEP);
    if (this.hoverLeft <= 0) this.endHover();
  }

  private tickGhost(): void {
    if (this.ghostLeft > 0) {
      this.ghostLeft = Math.max(0, this.ghostLeft - STEP);
      // Re-assert every step — smash/switch/one-way paths can touch sensors.
      this.syncWalls();
      if (this.ghostLeft <= 0) this.endGhost();
      return;
    }
    if (this.ghostHold.size > 0) this.releaseGhostHold();
  }

  private tickOneWays(): void {
    if (this.layout.oneWays.length === 0) {
      if (this.openOneWays.size > 0) {
        this.openOneWays.clear();
        this.oneWaysDirty = true;
      }
      return;
    }
    for (const surface of this.surfaces) {
      if (!surface.oneWay || surface.floor !== this.active) continue;
      this.syncWall(surface);
      if (!surface.wall) continue;
      if (this.oneWayEntry(surface)) {
        if (!this.openOneWays.has(surface.wall)) {
          this.openOneWays.add(surface.wall);
          this.oneWaysDirty = true;
        }
      } else if (this.openOneWays.delete(surface.wall)) {
        this.oneWaysDirty = true;
      }
    }
  }

  private beginGhost(): void {
    this.ghostLeft = GHOST_TIME;
    this.ghostHold.clear();
    this.syncWalls();
    this.ball.wakeUp();
  }

  private endGhost(force = false): void {
    this.ghostLeft = 0;
    if (force) {
      this.ghostHold.clear();
      this.syncWalls();
      return;
    }
    const local = this.localBall();
    for (const surface of this.surfaces) {
      if (surface.floor !== this.active || surface.kind !== "wall") continue;
      if (this.overlapsBall(surface, local)) this.ghostHold.add(surface);
    }
    this.syncWalls();
  }

  /** Keep walls passable while the ball is still inside them after the ghost effect ends. */
  private releaseGhostHold(): void {
    const local = this.localBall();
    for (const surface of this.ghostHold) {
      if (this.overlapsBall(surface, local)) continue;
      this.ghostHold.delete(surface);
      this.syncWall(surface);
    }
  }

  private overlapsBall(surface: Surface, local: Vec3): boolean {
    const at = surface.collider.translationWrtParent();
    const half = surface.collider.halfExtents();
    if (!at || !half) return false;
    const dx = Math.max(0, Math.abs(local.x - at.x) - half.x);
    const dy = Math.max(0, Math.abs(local.y - at.y) - half.y);
    const dz = Math.max(0, Math.abs(local.z - at.z) - half.z);
    const reach = this.ballR + 0.02;
    return dx * dx + dy * dy + dz * dz <= reach * reach;
  }

  private syncWalls(): void {
    for (const surface of this.surfaces) {
      if (surface.floor === this.active && surface.kind === "wall") this.syncWall(surface);
    }
  }

  private syncWall(surface: Surface): void {
    const open = this.wallOpen(surface);
    if (surface.collider.isSensor() !== open) surface.collider.setSensor(open);
  }

  private wallOpen(surface: Surface): boolean {
    if (surface.wall && (this.smashed.has(surface.wall) || this.openGates.has(surface.wall))) return true;
    if (surface.gate && this.openGates.has(surface.gate)) return true;
    if (this.ghostLeft > 0 || this.ghostHold.has(surface)) return true;
    return surface.oneWay ? this.oneWayEntry(surface) : false;
  }

  /**
   * A one-way opens near its entry face, stays open while the ball crosses,
   * then closes once the exit face is cleared (blocking return).
   */
  private oneWayEntry(surface: Surface): boolean {
    const at = surface.collider.translationWrtParent();
    const half = surface.collider.halfExtents();
    if (!at || !half || !surface.oneWay) return false;
    const local = this.localBall();
    const pad = this.ballR + 0.06;
    if (surface.oneWay === "e") {
      if (local.x >= at.x + half.x) return false;
      if (at.x - half.x - local.x > ONE_WAY_APPROACH) return false;
      return Math.abs(local.z - at.z) <= half.z + pad;
    }
    if (surface.oneWay === "w") {
      if (local.x <= at.x - half.x) return false;
      if (local.x - (at.x + half.x) > ONE_WAY_APPROACH) return false;
      return Math.abs(local.z - at.z) <= half.z + pad;
    }
    if (surface.oneWay === "s") {
      if (local.z >= at.z + half.z) return false;
      if (at.z - half.z - local.z > ONE_WAY_APPROACH) return false;
      return Math.abs(local.x - at.x) <= half.x + pad;
    }
    if (local.z <= at.z - half.z) return false;
    if (local.z - (at.z + half.z) > ONE_WAY_APPROACH) return false;
    return Math.abs(local.x - at.x) <= half.x + pad;
  }

  private beginStar(): void {
    this.starLeft = STAR_TIME;
    this.setBallRadius(BALL_R * STAR_SCALE);
  }

  private endStar(): void {
    this.starLeft = 0;
    this.setBallRadius(BALL_R);
  }

  private beginHover(): void {
    this.hoverLeft = HOVER_TIME;
    this.clearHoverPlates();
    const hy = FLOOR_T / 2;
    for (const hole of this.holes) {
      const [c, r] = hole.split(",").map(Number);
      if (c === undefined || r === undefined || Number.isNaN(c) || Number.isNaN(r)) continue;
      const x = this.originX + (c + 0.5) * CELL;
      const z = this.originZ + (r + 0.5) * CELL;
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(CELL_FLOOR_HALF, hy, CELL_FLOOR_HALF)
          .setTranslation(x, -hy, z)
          .setFriction(0.45 * this.grip)
          .setRestitution(0),
        this.board,
      );
      this.hoverPlates.push(collider);
    }
    this.ball.wakeUp();
  }

  private endHover(): void {
    this.hoverLeft = 0;
    this.clearHoverPlates();
  }

  private clearHoverPlates(): void {
    for (const collider of this.hoverPlates) this.world.removeCollider(collider, true);
    this.hoverPlates.length = 0;
  }

  private setBallRadius(radius: number): void {
    if (Math.abs(this.ballR - radius) < 0.0001) return;
    this.ballR = radius;
    this.ballCollider.setRadius(radius);
    if (this.dropping || this.fallingThrough || this.escaping || this.failing) return;
    const local = this.localBall();
    if (local.y <= FALL_Y) return;
    this.board.rotation(this.boardRot);
    this.ball.setTranslation(
      rotateVec(this.boardRot, { x: local.x, y: Math.max(local.y, radius + 0.012), z: local.z }),
      true,
    );
    this.ball.wakeUp();
  }

  private smashContacts(): void {
    if (this.fallingThrough || this.escaping || this.failing || this.dropping) return;
    const byHandle = new Map<number, Surface>();
    for (const surface of this.surfaces) {
      if (surface.floor !== this.active || surface.kind !== "wall" || !surface.wall) continue;
      if (this.smashed.has(surface.wall)) continue;
      byHandle.set(surface.collider.handle, surface);
    }
    if (byHandle.size === 0) return;

    this.world.contactPairsWith(this.ballCollider, (other) => {
      const surface = byHandle.get(other.handle);
      if (surface?.wall) this.smashWall(surface.wall);
    });

    // Geometric fallback: contacts can miss after a bounce or when only a post is hit.
    const local = this.localBall();
    if (local.y <= FALL_Y) return;
    const reach = this.ballR + 0.04;
    for (const surface of byHandle.values()) {
      if (!surface.wall || this.smashed.has(surface.wall)) continue;
      const at = surface.collider.translationWrtParent();
      if (!at) continue;
      const half = surface.collider.halfExtents();
      if (!half) continue;
      const dx = Math.max(0, Math.abs(local.x - at.x) - half.x);
      const dy = Math.max(0, Math.abs(local.y - at.y) - half.y);
      const dz = Math.max(0, Math.abs(local.z - at.z) - half.z);
      if (dx * dx + dy * dy + dz * dz <= reach * reach) this.smashWall(surface.wall);
    }
  }

  private smashWall(id: string): void {
    if (this.smashed.has(id)) return;
    this.smashed.add(id);
    this.smashedDirty = true;
    if (this.openGates.delete(id)) this.gatesDirty = true;
    for (const surface of this.surfaces) {
      if (surface.floor !== this.active) continue;
      if (surface.wall === id || surface.gate === id) surface.collider.setSensor(true);
    }
  }

  private restoreTiles(repairCrumble: boolean): void {
    for (const surface of this.surfaces) {
      if (surface.floor !== this.active) continue;
      if (repairCrumble && surface.cell && this.crumbleGone.has(surface.cell)) surface.collider.setSensor(false);
      if (surface.gate && this.openGates.has(surface.gate)) surface.collider.setSensor(false);
      if (surface.wall && this.smashed.has(surface.wall)) surface.collider.setSensor(false);
    }
    if (repairCrumble) {
      this.crumbleTime.clear();
      this.crumbleGone.clear();
    }
    if (this.openGates.size > 0) {
      this.openGates.clear();
      this.gatesDirty = true;
    }
    if (this.openOneWays.size > 0) {
      this.openOneWays.clear();
      this.oneWaysDirty = true;
    }
    if (this.smashed.size > 0) {
      this.smashed.clear();
      this.smashedDirty = true;
    }
    this.syncWalls();
    this.onIce = false;
    this.ball.setLinearDamping(this.damping);
    this.ball.setAngularDamping(this.damping * 0.51);
  }

  private tangentSpeed(): number {
    this.board.rotation(this.boardRot);
    const up = rotateVec(this.boardRot, { x: 0, y: 1, z: 0 });
    this.ball.linvel(this.lin);
    const vn = this.lin.x * up.x + this.lin.y * up.y + this.lin.z * up.z;
    const tx = this.lin.x - up.x * vn;
    const ty = this.lin.y - up.y * vn;
    const tz = this.lin.z - up.z * vn;
    return Math.hypot(tx, ty, tz);
  }

  private applyBoost(id: string): void {
    const dir = this.boostDir.get(id);
    if (!dir) return;
    const world = rotateVec(this.boardRot, { x: dir.x, y: 0, z: dir.z });
    const dv = BOOST_ACCEL * STEP;
    this.ball.linvel(this.lin);
    this.ball.setLinvel(
      {
        x: this.lin.x + world.x * dv,
        y: this.lin.y + world.y * dv,
        z: this.lin.z + world.z * dv,
      },
      true,
    );
    this.boosting = true;
  }

  private cellKeyAt(local: Vec3): string | null {
    const c = Math.floor((local.x - this.originX) / CELL);
    const r = Math.floor((local.z - this.originZ) / CELL);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return null;
    return `${c},${r}`;
  }

  private limitSpeed(): void {
    this.board.rotation(this.boardRot);
    const up = rotateVec(this.boardRot, { x: 0, y: 1, z: 0 });
    this.ball.linvel(this.lin);
    const vn = this.lin.x * up.x + this.lin.y * up.y + this.lin.z * up.z;
    const tx = this.lin.x - up.x * vn;
    const ty = this.lin.y - up.y * vn;
    const tz = this.lin.z - up.z * vn;
    const speed = Math.hypot(tx, ty, tz);
    const cap = this.boosting ? this.maxSpeed * 1.4 : this.maxSpeed;
    if (speed <= cap) return;
    const scale = cap / speed;
    this.ball.setLinvel(
      {
        x: tx * scale + up.x * vn,
        y: ty * scale + up.y * vn,
        z: tz * scale + up.z * vn,
      },
      true,
    );
  }

  private placeAtStart(): void {
    this.board.rotation(this.boardRot);
    this.ball.setGravityScale(1, true);
    this.ball.setTranslation(
      rotateVec(this.boardRot, {
        x: this.layout.start.x,
        y: SPAWN_Y,
        z: this.layout.start.z,
      }),
      true,
    );
    this.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  private guideToLanding(): void {
    const landing = this.escaping
      ? this.layout.goal
      : this.levels[this.active + 1]?.start;
    if (!landing) return;
    this.guideToward(landing.x, landing.z);
  }

  private guideToward(tx: number, tz: number): void {
    const local = this.localBall();
    const blend = 1 - Math.exp(-12 * STEP);
    const x = local.x + (tx - local.x) * blend;
    const z = local.z + (tz - local.z) * blend;
    this.board.rotation(this.boardRot);
    this.ball.setTranslation(rotateVec(this.boardRot, { x, y: local.y, z }), true);
    const up = rotateVec(this.boardRot, { x: 0, y: 1, z: 0 });
    this.ball.linvel(this.lin);
    const vn = this.lin.x * up.x + this.lin.y * up.y + this.lin.z * up.z;
    this.ball.setLinvel({ x: up.x * vn, y: up.y * vn, z: up.z * vn }, true);
  }

  private beginDrop(local: Vec3): void {
    const center = this.cellCenter(local);
    this.dropping = true;
    this.dropSettled = false;
    this.dropReported = false;
    this.dropX = local.x;
    this.dropZ = local.z;
    this.dropY = local.y;
    this.aimX = center?.x ?? local.x;
    this.aimZ = center?.z ?? local.z;
    this.board.rotation(this.boardRot);
    const up = rotateVec(this.boardRot, { x: 0, y: 1, z: 0 });
    this.ball.linvel(this.lin);
    const vy = this.lin.x * up.x + this.lin.y * up.y + this.lin.z * up.z;
    this.dropVy = Math.min(-0.8, vy);
    this.ballCollider.setSensor(true);
    this.ball.setGravityScale(0, true);
    this.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.ball.wakeUp();
  }

  private advanceDrop(): void {
    if (!this.dropSettled) {
      const gravity = Math.abs(this.world.gravity.y);
      this.dropVy -= gravity * STEP;
      this.dropY += this.dropVy * STEP;
      const blend = 1 - Math.exp(-28 * STEP);
      this.dropX += (this.aimX - this.dropX) * blend;
      this.dropZ += (this.aimZ - this.dropZ) * blend;
      if (this.dropY <= VOID_Y) {
        this.dropY = VOID_Y;
        this.dropVy = 0;
        this.dropSettled = true;
      }
    }
    this.board.rotation(this.boardRot);
    this.ball.setTranslation(
      rotateVec(this.boardRot, { x: this.dropX, y: this.dropY, z: this.dropZ }),
      true,
    );
    this.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }

  private clearDrop(): void {
    if (this.dropping) this.ball.setGravityScale(1, true);
    this.dropping = false;
    this.dropSettled = false;
    this.dropReported = false;
    this.ballCollider.setSensor(false);
  }

  private cellCenter(local: Vec3): { x: number; z: number } | null {
    const c = Math.floor((local.x - this.originX) / CELL);
    const r = Math.floor((local.z - this.originZ) / CELL);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return null;
    return {
      x: this.originX + (c + 0.5) * CELL,
      z: this.originZ + (r + 0.5) * CELL,
    };
  }

  private contain(): void {
    if (this.fallingThrough || this.escaping || this.failing) return;
    const local = this.localBall();
    const inset = WALL / 2 + this.ballR - 0.02;
    const minX = this.layout.minX + inset;
    const maxX = this.layout.maxX - inset;
    const minZ = this.layout.minZ + inset;
    const maxZ = this.layout.maxZ - inset;
    const x = Math.min(maxX, Math.max(minX, local.x));
    const z = Math.min(maxZ, Math.max(minZ, local.z));
    if (x === local.x && z === local.z) return;

    this.ball.linvel(this.lin);
    const vel = rotateVec(conjugate(this.boardRot), this.lin);
    const vx = x > local.x ? Math.max(0, vel.x) : x < local.x ? Math.min(0, vel.x) : vel.x;
    const vz = z > local.z ? Math.max(0, vel.z) : z < local.z ? Math.min(0, vel.z) : vel.z;
    this.ball.setTranslation(rotateVec(this.boardRot, { x, y: local.y, z }), true);
    this.ball.setLinvel(rotateVec(this.boardRot, { x: vx, y: vel.y, z: vz }), true);
  }

  private localBall(): Vec3 {
    this.board.rotation(this.boardRot);
    this.ball.translation(this.ballPos);
    return rotateVec(conjugate(this.boardRot), this.ballPos);
  }

  private inPassage(local: Vec3): boolean {
    return this.inHatch(local) || this.inExit(local);
  }

  private inHatch(local: Vec3): boolean {
    const hatch = this.levels[this.active]?.hatch;
    if (!hatch || this.active >= this.levels.length - 1) return false;
    const dx = local.x - hatch.x;
    const dz = local.z - hatch.z;
    return dx * dx + dz * dz < HATCH_REACH * HATCH_REACH;
  }

  private inExit(local: Vec3): boolean {
    if (this.active !== this.levels.length - 1 || !this.layout.finale) return false;
    const dx = local.x - this.layout.goal.x;
    const dz = local.z - this.layout.goal.z;
    return dx * dx + dz * dz < HATCH_REACH * HATCH_REACH;
  }

  private trackDescent(): SimEvent {
    const local = this.localBall();
    const floorY = -this.story + SPAWN_Y;
    const arrived = local.y <= floorY + 0.12;
    const speed = this.verticalSpeed();
    const settled = local.y < -0.7 && Math.abs(speed) < 0.45;
    const missed = local.y < -this.story - 0.7;
    if ((arrived || settled || missed) && !this.sentDescend) {
      this.sentDescend = true;
      return "descend";
    }
    return "none";
  }

  private trackEscape(): SimEvent {
    if (!this.sentEscape) {
      this.sentEscape = true;
      return "escape";
    }
    return this.trackMeadowLanding("goal");
  }

  private trackFail(): SimEvent {
    return this.trackMeadowLanding("fail");
  }

  private trackMeadowLanding(done: "goal" | "fail"): SimEvent {
    let local = this.localBall();
    const rest = this.meadowY + SPAWN_Y;
    if (local.y < rest - 0.02) {
      this.board.rotation(this.boardRot);
      this.ball.setTranslation(rotateVec(this.boardRot, { x: 0, y: rest, z: 0 }), true);
      this.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
      local = this.localBall();
    }
    const speed = Math.hypot(this.verticalSpeed(), this.tangentSpeed());
    const onGrass = local.y <= rest + 0.22 && local.y >= rest - 0.05;
    if (onGrass && speed < 1.4) {
      this.goalTime += STEP;
      if (this.goalTime > 0.4) return done;
    } else {
      this.goalTime = 0;
    }
    return "none";
  }

  private verticalSpeed(): number {
    this.board.rotation(this.boardRot);
    const up = rotateVec(this.boardRot, { x: 0, y: 1, z: 0 });
    this.ball.linvel(this.lin);
    return this.lin.x * up.x + this.lin.y * up.y + this.lin.z * up.z;
  }
}

/** Extra collider extent past mesh half so abutting floor tiles still overlap in physics. */
function walkableFloorPad(kind: PieceKind): number {
  if (
    kind === "floor" ||
    kind === "start" ||
    kind === "boost" ||
    kind === "warp" ||
    kind === "ice" ||
    kind === "crumble" ||
    kind === "switch"
  ) {
    return CELL_FLOOR_HALF - CELL / 2;
  }
  return 0;
}

function materialFor(kind: PieceKind, grip: number): { friction: number } {
  if (kind === "goal") return { friction: 1.15 * grip };
  if (kind === "wall" || kind === "frame" || kind === "block") return { friction: 0.16 * grip };
  if (kind === "boost") return { friction: 0.18 * grip };
  if (kind === "warp") return { friction: 0.55 * grip };
  if (kind === "ice") return { friction: 0.02 };
  if (kind === "crumble") return { friction: 0.9 * grip };
  if (kind === "switch") return { friction: 1.05 * grip };
  return { friction: 0.84 * grip };
}
