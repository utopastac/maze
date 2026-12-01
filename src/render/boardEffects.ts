import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Object3D,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Group,
  type Scene,
  type WebGLRenderer,
} from "three";
import type { Piece, PieceKind, TowerLayout } from "../core/layout.ts";
import { facet, token } from "./boardMaterials.ts";
import {
  MEADOW_SPAN_MULT,
  type Debris,
  type PickupBit,
} from "./mazeWorldTypes.ts";

const MAX_SPARKS = 256;
const MAX_FIREWORKS = 1024;
const MAX_RAINDROPS = 260;

interface SparkSlot {
  pos: Vector3;
  vel: Vector3;
  spin: Vector3;
  quat: Quaternion;
  color: Color;
  age: number;
  life: number;
  baseScale: number;
}

interface FireworkSlot {
  pos: Vector3;
  vel: Vector3;
  spin: Vector3;
  quat: Quaternion;
  color: Color;
  age: number;
  life: number;
  gravity: number;
  drag: number;
  baseScale: number;
}

interface RainSlot {
  pos: Vector3;
  vel: Vector3;
  quat: Quaternion;
  age: number;
  life: number;
  scaleX: number;
  baseScale: number;
  scaleZ: number;
}

/** What the effects need from the world — keeps this module off MazeWorld internals. */
export interface BoardEffectsHost {
  readonly scene: Scene;
  readonly ball: Mesh;
  readonly materials: Record<PieceKind, MeshToonMaterial>;
  /** Active tower (sizes the win/fail meadow volume). */
  tower(): TowerLayout | null;
  /** Current win / fail / home meadow root, if any. */
  meadow(): Group | null;
}

/**
 * Debris, shards, sparks, fireworks, and rain: self-contained spawn / tick / clear
 * helpers so board and gallery code do not share a file.
 */
export class BoardEffects {
  readonly sparkGeometry: BufferGeometry = facet(new BoxGeometry(0.05, 0.14, 0.05));
  readonly rainGeometry: BufferGeometry = facet(new BoxGeometry(0.028, 0.42, 0.028));
  readonly coinSparkColors = [token("--maze-coin"), token("--maze-coin-shine"), "#ffffff"];
  readonly heartSparkColors = [token("--maze-heart"), "#ff8a9a", "#ffffff"];
  readonly starSparkColors = [
    token("--maze-power"),
    token("--sky-rainbow-0"),
    token("--sky-rainbow-2"),
    token("--sky-rainbow-4"),
    token("--sky-rainbow-6"),
    "#ffffff",
  ];
  readonly wingSparkColors = [token("--maze-hover"), token("--sky-ocean-1"), "#ffffff"];
  readonly ghostSparkColors = [token("--maze-ghost"), "#e4d9ff", "#ffffff"];
  private readonly fireworkColors = [
    token("--maze-win-neon"),
    token("--maze-heart"),
    token("--maze-coin"),
    token("--maze-coin-shine"),
    token("--maze-warp-0"),
    token("--maze-warp-1"),
    token("--maze-warp-2"),
    token("--maze-goal"),
    "#ffffff",
  ];
  private readonly debris: Debris[] = [];
  private readonly sparkPool: SparkSlot[] = [];
  private sparkCount = 0;
  private readonly fireworkPool: FireworkSlot[] = [];
  private fireworkCount = 0;
  private readonly rainPool: RainSlot[] = [];
  private rainCount = 0;
  private readonly sparksMat: MeshBasicMaterial;
  private readonly sparksMesh: InstancedMesh;
  private readonly fireworksMat: MeshBasicMaterial;
  private readonly fireworksMesh: InstancedMesh;
  private readonly rainMat: MeshBasicMaterial;
  private readonly rainMesh: InstancedMesh;
  private readonly up = new Vector3(0, 1, 0);
  private readonly scratchVec = new Vector3();
  private readonly scratchDir = new Vector3();
  private readonly scratchOrigin = new Vector3();
  private readonly scratchScale = new Vector3();
  private readonly scratchQuat = new Quaternion();
  private readonly scratchEuler = new Euler();
  private readonly scratchMatrix = new Matrix4();
  private readonly scratchColor = new Color(0xffffff);
  fireworkCooldown = 0;
  /** 1 = normal win meadow; higher = denser tower-clear salvos. */
  fireworkDensity = 1;
  rainCooldown = 0;
  private warmed = false;
  private readonly scene: Scene;
  private readonly ball: Mesh;
  private readonly materials: Record<PieceKind, MeshToonMaterial>;

  private readonly host: BoardEffectsHost;

  constructor(host: BoardEffectsHost) {
    this.host = host;
    this.scene = host.scene;
    this.ball = host.ball;
    this.materials = host.materials;

    this.sparksMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    });
    this.sparksMesh = new InstancedMesh(this.sparkGeometry, this.sparksMat, MAX_SPARKS);
    this.sparksMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.sparksMesh.frustumCulled = false;
    this.sparksMesh.renderOrder = 3;
    this.sparksMesh.setMatrixAt(0, this.scratchMatrix);
    this.sparksMesh.setColorAt(0, this.scratchColor);
    this.sparksMesh.instanceColor?.setUsage(DynamicDrawUsage);
    this.sparksMesh.count = 0;

    this.fireworksMat = new MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.fireworksMesh = new InstancedMesh(this.sparkGeometry, this.fireworksMat, MAX_FIREWORKS);
    this.fireworksMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.fireworksMesh.frustumCulled = false;
    this.fireworksMesh.renderOrder = 4;
    this.fireworksMesh.setMatrixAt(0, this.scratchMatrix);
    this.fireworksMesh.setColorAt(0, this.scratchColor);
    this.fireworksMesh.instanceColor?.setUsage(DynamicDrawUsage);
    this.fireworksMesh.count = 0;

    this.rainMat = new MeshBasicMaterial({
      color: "#b6c9dc",
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
    });
    this.rainMesh = new InstancedMesh(this.rainGeometry, this.rainMat, MAX_RAINDROPS);
    this.rainMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.renderOrder = 4;
    this.rainMesh.setMatrixAt(0, this.scratchMatrix);
    this.rainMesh.count = 0;

    for (let i = 0; i < MAX_SPARKS; i += 1) {
      this.sparkPool.push({
        pos: new Vector3(),
        vel: new Vector3(),
        spin: new Vector3(),
        quat: new Quaternion(),
        color: new Color(0xffffff),
        age: 0,
        life: 1,
        baseScale: 1,
      });
    }
    for (let i = 0; i < MAX_FIREWORKS; i += 1) {
      this.fireworkPool.push({
        pos: new Vector3(),
        vel: new Vector3(),
        spin: new Vector3(),
        quat: new Quaternion(),
        color: new Color(0xffffff),
        age: 0,
        life: 1,
        gravity: 2,
        drag: 0.6,
        baseScale: 1,
      });
    }
    for (let i = 0; i < MAX_RAINDROPS; i += 1) {
      this.rainPool.push({
        pos: new Vector3(),
        vel: new Vector3(),
        quat: new Quaternion(),
        age: 0,
        life: 1,
        scaleX: 1,
        baseScale: 1,
        scaleZ: 1,
      });
    }
  }

  /**
   * Compile transparent debris / glass material variants and instanced particle
   * pools once so the first burst, pickup, or meadow does not hitch on shader creation.
   */
  warm(renderer: WebGLRenderer, camera: Camera): void {
    if (this.warmed) return;
    this.warmed = true;
    const probes: Mesh[] = [];
    for (const source of Object.values(this.materials)) {
      if (!(source instanceof MeshToonMaterial)) continue;
      const mat = source.clone();
      mat.transparent = true;
      mat.opacity = 0.65;
      mat.depthWrite = false;
      const mesh = new Mesh(this.sparkGeometry, mat);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      probes.push(mesh);
    }
    const pooled: { mesh: InstancedMesh; prevParent: Object3D | null; prevCount: number }[] = [];
    for (const mesh of [this.sparksMesh, this.fireworksMesh, this.rainMesh]) {
      const prevParent = mesh.parent;
      const prevCount = mesh.count;
      if (!prevParent) this.scene.add(mesh);
      if (prevCount === 0) mesh.count = 1;
      pooled.push({ mesh, prevParent, prevCount });
    }
    renderer.compile(this.scene, camera);
    for (const { mesh, prevParent, prevCount } of pooled) {
      mesh.count = prevCount;
      if (!prevParent) this.scene.remove(mesh);
    }
    for (const mesh of probes) {
      this.scene.remove(mesh);
      const mat = mesh.material;
      if (!Array.isArray(mat)) mat.dispose();
    }
  }

  private get tower(): TowerLayout | null {
    return this.host.tower();
  }

  private get meadow(): Group | null {
    return this.host.meadow();
  }

  /** Shared spark / rain geometries must survive generated-mesh disposal. */
  ownsGeometry(geometry: BufferGeometry): boolean {
    return geometry === this.sparkGeometry || geometry === this.rainGeometry;
  }

  /** Pooled instanced particle meshes must survive floor/meadow disposal. */
  ownsMesh(mesh: Object3D): boolean {
    return (
      mesh === this.sparksMesh
      || mesh === this.fireworksMesh
      || mesh === this.rainMesh
    );
  }

  /** Keep in-flight debris attached to the board when floors rebase. */
  shiftDebris(offset: Vector3): void {
    for (const bit of this.debris) bit.mesh.position.add(offset);
  }

  /** Small stone chips for crumble warn / break — muted browns, no glow. */
  spawnCrumbleDust(
    from: Mesh,
    boardQuat: Quaternion,
    count: number,
    burst: boolean,
  ): void {
    const origin = from.getWorldPosition(this.scratchOrigin);
    const colors = [
      token("--maze-crumble"),
      token("--maze-crumble-crack"),
      "#6e5c48",
      "#a09078",
    ];
    for (let i = 0; i < count; i += 1) {
      const size = burst ? 0.05 + Math.random() * 0.07 : 0.028 + Math.random() * 0.04;
      const geo = new BoxGeometry(
        size * (0.6 + Math.random()),
        size * (0.5 + Math.random()),
        size * (0.5 + Math.random()),
      );
      const mat = new MeshBasicMaterial({
        color: colors[i % colors.length]!,
        transparent: true,
        opacity: burst ? 0.9 : 0.75,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new Mesh(geo, mat);
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * (burst ? 0.28 : 0.16);
      mesh.position.set(
        origin.x + Math.cos(angle) * radius,
        origin.y + 0.04 + Math.random() * 0.08,
        origin.z + Math.sin(angle) * radius,
      );
      mesh.quaternion.copy(boardQuat);
      const speed = burst ? 1.1 + Math.random() * 1.8 : 0.45 + Math.random() * 0.9;
      const vel = new Vector3(
        Math.cos(angle) * speed,
        (burst ? 1.4 : 0.7) + Math.random() * (burst ? 1.6 : 0.9),
        Math.sin(angle) * speed,
      );
      const spin = new Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
      );
      this.scene.add(mesh);
      this.debris.push({
        mesh,
        vel,
        spin,
        delay: Math.random() * 0.02,
        age: 0,
        life: burst ? 0.7 + Math.random() * 0.35 : 0.35 + Math.random() * 0.25,
      });
    }
  }

  spawnShards(
    from: Mesh,
    boardQuat: Quaternion,
    blast: Vector3,
    count: number,
    size: number,
    source: MeshToonMaterial,
    opacity: number,
  ): void {
    const origin = from.getWorldPosition(this.scratchOrigin);
    for (let i = 0; i < count; i += 1) {
      const geo = new BoxGeometry(
        size * (0.5 + Math.random()),
        size * (0.7 + Math.random() * 1.4),
        size * (0.35 + Math.random() * 0.5),
      );
      const mat = source.clone();
      mat.transparent = true;
      mat.opacity = opacity;
      mat.depthWrite = false;
      const mesh = new Mesh(geo, mat);
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const radius = 0.08 + Math.random() * 0.2;
      mesh.position.set(
        origin.x + Math.cos(angle) * radius,
        origin.y + (Math.random() - 0.3) * 0.35,
        origin.z + Math.sin(angle) * radius,
      );
      mesh.quaternion.copy(boardQuat);
      const away = this.scratchVec.copy(mesh.position).sub(blast);
      if (away.lengthSq() < 0.0001) away.set(Math.cos(angle), 0.5, Math.sin(angle));
      away.normalize();
      const speed = 1.6 + Math.random() * 2.4;
      const vel = new Vector3(
        away.x * speed,
        away.y * speed + 1.2 + Math.random() * 1.6,
        away.z * speed,
      );
      const spin = new Vector3(
        (Math.random() - 0.5) * 16,
        (Math.random() - 0.5) * 16,
        (Math.random() - 0.5) * 16,
      );
      this.scene.add(mesh);
      this.debris.push({
        mesh,
        vel,
        spin,
        delay: Math.random() * 0.04,
        age: 0,
        life: 0.85 + Math.random() * 0.35,
      });
    }
  }

  spawnGlassBurst(piece: Piece, floorY: number, boardQuat: Quaternion): void {
    const source = this.materials.goal;
    const cols = 4;
    const rows = 2;
    const depth = 4;
    const sx = (piece.hx * 2) / cols;
    const sy = (piece.hy * 2) / rows;
    const sz = (piece.hz * 2) / depth;
    const blast = this.ball.position;
    for (let ix = 0; ix < cols; ix += 1) {
      for (let iy = 0; iy < rows; iy += 1) {
        for (let iz = 0; iz < depth; iz += 1) {
          const ox = (ix + 0.5) / cols - 0.5;
          const oy = (iy + 0.5) / rows - 0.5;
          const oz = (iz + 0.5) / depth - 0.5;
          const geo = new BoxGeometry(sx * 0.85, sy * 0.85, sz * 0.85);
          const mat = source.clone();
          mat.transparent = true;
          mat.opacity = 0.65;
          mat.depthWrite = false;
          const mesh = new Mesh(geo, mat);
          this.scratchVec.set(
            piece.x + ox * piece.hx * 2,
            piece.y + floorY + oy * piece.hy * 2,
            piece.z + oz * piece.hz * 2,
          );
          mesh.position.copy(this.scratchVec.applyQuaternion(boardQuat));
          mesh.quaternion.copy(boardQuat);
          const away = this.scratchDir.copy(mesh.position).sub(blast);
          if (away.lengthSq() < 0.0001) away.set(ox + 0.001, 0.5, oz + 0.001);
          away.normalize();
          const speed = 1.8 + Math.random() * 2.6;
          const vel = new Vector3(
            away.x * speed,
            away.y * speed + 1.1 + Math.random() * 1.7,
            away.z * speed,
          );
          const spin = new Vector3(
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
          );
          this.scene.add(mesh);
          this.debris.push({
            mesh,
            vel,
            spin,
            delay: Math.random() * 0.03,
            age: 0,
            life: 0.9 + Math.random() * 0.4,
          });
        }
      }
    }
  }

  spawnPickupSparks(bit: PickupBit, colors: string[]): void {
    if (this.sparksMesh.parent !== bit.group) {
      if (this.sparkCount > 0) this.clearSparks();
      bit.group.add(this.sparksMesh);
    }
    const origin = bit.root.position;
    const count = 12;
    let spawned = false;
    for (let i = 0; i < count; i += 1) {
      if (this.sparkCount >= MAX_SPARKS) break;
      const idx = this.sparkCount;
      const slot = this.sparkPool[idx]!;
      this.sparkCount += 1;
      spawned = true;

      const color = colors[i % colors.length] ?? colors[0]!;
      slot.color.set(color);
      slot.pos.set(origin.x, origin.y, origin.z);
      const yaw = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const pitch = 0.35 + Math.random() * 1.1;
      const speed = 1.6 + Math.random() * 2.4;
      slot.vel.set(
        Math.cos(yaw) * Math.cos(pitch) * speed,
        Math.sin(pitch) * speed * 0.85 + 0.55,
        Math.sin(yaw) * Math.cos(pitch) * speed,
      );
      slot.spin.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      );
      slot.age = 0;
      slot.life = 0.32 + Math.random() * 0.22;
      slot.baseScale = 0.55 + Math.random() * 0.7;

      this.scratchDir.copy(slot.vel);
      if (this.scratchDir.lengthSq() > 0.001) {
        this.scratchDir.normalize();
        slot.quat.setFromUnitVectors(this.up, this.scratchDir);
      } else {
        slot.quat.identity();
      }
      this.scratchScale.setScalar(slot.baseScale);
      this.scratchMatrix.compose(slot.pos, slot.quat, this.scratchScale);
      this.sparksMesh.setMatrixAt(idx, this.scratchMatrix);
      this.sparksMesh.setColorAt(idx, slot.color);
    }
    if (!spawned) return;
    this.sparksMesh.count = this.sparkCount;
    this.sparksMesh.instanceMatrix.needsUpdate = true;
    if (this.sparksMesh.instanceColor) this.sparksMesh.instanceColor.needsUpdate = true;
  }

  tickSparks(dt: number): void {
    if (this.sparkCount === 0) return;
    if (!this.sparksMesh.parent || !this.sparksMesh.parent.parent) {
      this.clearSparks();
      return;
    }
    const matArr = this.sparksMesh.instanceMatrix.array as Float32Array;
    const colArr = this.sparksMesh.instanceColor?.array as Float32Array | undefined;
    let colorDirty = false;
    for (let i = this.sparkCount - 1; i >= 0; i -= 1) {
      const slot = this.sparkPool[i]!;
      slot.age += dt;
      const t = slot.age / slot.life;
      if (t >= 1) {
        this.sparkCount -= 1;
        const lastIdx = this.sparkCount;
        if (i < lastIdx) {
          const last = this.sparkPool[lastIdx]!;
          this.sparkPool[i] = last;
          this.sparkPool[lastIdx] = slot;
          matArr.copyWithin(i * 16, lastIdx * 16, lastIdx * 16 + 16);
          if (colArr) {
            colArr.copyWithin(i * 3, lastIdx * 3, lastIdx * 3 + 3);
            colorDirty = true;
          }
        }
        continue;
      }
      slot.vel.y -= 7.5 * dt;
      slot.pos.addScaledVector(slot.vel, dt);
      this.scratchEuler.set(slot.spin.x * dt, slot.spin.y * dt, slot.spin.z * dt);
      this.scratchQuat.setFromEuler(this.scratchEuler);
      slot.quat.multiply(this.scratchQuat);
      const lifeLeft = Math.max(0, 1 - t);
      const s = Math.max(0.03, slot.baseScale * (0.25 + 0.75 * lifeLeft));
      this.scratchScale.setScalar(s);
      this.scratchMatrix.compose(slot.pos, slot.quat, this.scratchScale);
      this.sparksMesh.setMatrixAt(i, this.scratchMatrix);
    }
    this.sparksMesh.count = this.sparkCount;
    this.sparksMesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && this.sparksMesh.instanceColor) {
      this.sparksMesh.instanceColor.needsUpdate = true;
    }
  }

  clearSparks(): void {
    this.sparkCount = 0;
    this.sparksMesh.count = 0;
    this.sparksMesh.removeFromParent();
  }

  tickFireworks(dt: number): void {
    const meadow = this.meadow;
    if (!meadow) {
      this.clearFireworks();
      return;
    }
    if (this.fireworksMesh.parent !== meadow) {
      if (this.fireworkCount > 0) this.clearFireworks();
      meadow.add(this.fireworksMesh);
    }
    this.fireworkCooldown -= dt;
    if (this.fireworkCooldown <= 0) {
      const density = Math.max(1, this.fireworkDensity);
      const salvos = Math.round((2 + Math.floor(Math.random() * 3)) * density);
      for (let i = 0; i < salvos; i += 1) this.launchFirework(meadow);
      this.fireworkCooldown = (0.12 + Math.random() * 0.28) / density;
      if (Math.random() < 0.45 + density * 0.1) this.fireworkCooldown *= 0.35;
    }
    if (this.fireworkCount === 0) return;
    const matArr = this.fireworksMesh.instanceMatrix.array as Float32Array;
    const colArr = this.fireworksMesh.instanceColor?.array as Float32Array | undefined;
    let colorDirty = false;
    for (let i = this.fireworkCount - 1; i >= 0; i -= 1) {
      const slot = this.fireworkPool[i]!;
      slot.age += dt;
      const t = slot.age / slot.life;
      if (t >= 1) {
        this.fireworkCount -= 1;
        const lastIdx = this.fireworkCount;
        if (i < lastIdx) {
          const last = this.fireworkPool[lastIdx]!;
          this.fireworkPool[i] = last;
          this.fireworkPool[lastIdx] = slot;
          matArr.copyWithin(i * 16, lastIdx * 16, lastIdx * 16 + 16);
          if (colArr) {
            colArr.copyWithin(i * 3, lastIdx * 3, lastIdx * 3 + 3);
            colorDirty = true;
          }
        }
        continue;
      }
      slot.vel.y -= slot.gravity * dt;
      slot.vel.multiplyScalar(Math.max(0, 1 - slot.drag * dt));
      slot.pos.addScaledVector(slot.vel, dt);
      this.scratchEuler.set(slot.spin.x * dt, slot.spin.y * dt, slot.spin.z * dt);
      this.scratchQuat.setFromEuler(this.scratchEuler);
      slot.quat.multiply(this.scratchQuat);
      const fade = 1 - t * t;
      const s = Math.max(0.02, slot.baseScale * (0.15 + fade * 0.85));
      this.scratchScale.setScalar(s);
      this.scratchMatrix.compose(slot.pos, slot.quat, this.scratchScale);
      this.fireworksMesh.setMatrixAt(i, this.scratchMatrix);
    }
    this.fireworksMesh.count = this.fireworkCount;
    this.fireworksMesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && this.fireworksMesh.instanceColor) {
      this.fireworksMesh.instanceColor.needsUpdate = true;
    }
  }

  launchFirework(meadow: Group): void {
    const tower = this.tower;
    if (!tower) return;
    if (this.fireworksMesh.parent !== meadow) {
      if (this.fireworkCount > 0) this.clearFireworks();
      meadow.add(this.fireworksMesh);
    }
    const span = Math.max(tower.width, tower.depth) * MEADOW_SPAN_MULT;
    const x = (Math.random() - 0.5) * span * 1.55;
    const y = span * (0.14 + Math.random() * 0.34);
    const z = -span * (0.12 + Math.random() * 0.55);
    const palette = this.fireworkColors;
    const main = palette[Math.floor(Math.random() * Math.max(1, palette.length - 1))] ?? palette[0]!;
    const c0 = main;
    const c1 = Math.random() < 0.55 ? (palette[Math.floor(Math.random() * palette.length)] ?? main) : main;
    const c2 = "#ffffff";
    const count = 48 + Math.floor(Math.random() * 36);
    const burst = 2.8 + Math.random() * 3.4;
    let spawned = false;
    for (let i = 0; i < count; i += 1) {
      if (this.fireworkCount >= MAX_FIREWORKS) break;
      const idx = this.fireworkCount;
      const slot = this.fireworkPool[idx]!;
      this.fireworkCount += 1;
      spawned = true;

      const mod = i % 3;
      slot.color.set(mod === 0 ? c0 : mod === 1 ? c1 : c2);
      slot.pos.set(x, y, z);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = burst * (0.55 + Math.random() * 0.7);
      const sinPhi = Math.sin(phi);
      slot.vel.set(
        sinPhi * Math.cos(theta) * speed,
        Math.cos(phi) * speed,
        sinPhi * Math.sin(theta) * speed,
      );
      slot.spin.set(
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
      );
      slot.age = 0;
      slot.life = 0.85 + Math.random() * 0.7;
      slot.gravity = 1.6 + Math.random() * 1.4;
      slot.drag = 0.55 + Math.random() * 0.7;
      slot.baseScale = 0.7 + Math.random() * 0.9;

      this.scratchDir.copy(slot.vel);
      if (this.scratchDir.lengthSq() > 0.001) {
        this.scratchDir.normalize();
        slot.quat.setFromUnitVectors(this.up, this.scratchDir);
      } else {
        slot.quat.identity();
      }
      this.scratchScale.setScalar(slot.baseScale);
      this.scratchMatrix.compose(slot.pos, slot.quat, this.scratchScale);
      this.fireworksMesh.setMatrixAt(idx, this.scratchMatrix);
      this.fireworksMesh.setColorAt(idx, slot.color);
    }
    if (!spawned) return;
    this.fireworksMesh.count = this.fireworkCount;
    this.fireworksMesh.instanceMatrix.needsUpdate = true;
    if (this.fireworksMesh.instanceColor) this.fireworksMesh.instanceColor.needsUpdate = true;
  }

  clearFireworks(): void {
    this.fireworkCount = 0;
    this.fireworksMesh.count = 0;
    this.fireworksMesh.removeFromParent();
    this.fireworkCooldown = 0;
    this.fireworkDensity = 1;
  }

  tickRain(dt: number): void {
    const meadow = this.meadow;
    if (!meadow) {
      this.clearRain();
      return;
    }
    if (this.rainMesh.parent !== meadow) {
      if (this.rainCount > 0) this.clearRain();
      meadow.add(this.rainMesh);
    }
    this.rainCooldown -= dt;
    if (this.rainCooldown <= 0) {
      const drops = 10 + Math.floor(Math.random() * 14);
      for (let i = 0; i < drops; i += 1) this.spawnRaindrop(meadow);
      this.rainCooldown = 0.04 + Math.random() * 0.06;
    }
    if (this.rainCount === 0) return;
    const matArr = this.rainMesh.instanceMatrix.array as Float32Array;
    for (let i = this.rainCount - 1; i >= 0; i -= 1) {
      const slot = this.rainPool[i]!;
      slot.age += dt;
      const t = slot.age / slot.life;
      if (t >= 1 || slot.pos.y < -0.2) {
        this.rainCount -= 1;
        const lastIdx = this.rainCount;
        if (i < lastIdx) {
          const last = this.rainPool[lastIdx]!;
          this.rainPool[i] = last;
          this.rainPool[lastIdx] = slot;
          matArr.copyWithin(i * 16, lastIdx * 16, lastIdx * 16 + 16);
        }
        continue;
      }
      slot.pos.addScaledVector(slot.vel, dt);
      const fade = t < 0.75 ? 0.55 + (1 - t) * 0.35 : (1 - t) * 2.2;
      const mul = Math.max(0.08, 0.85 + fade * 0.2);
      this.scratchScale.set(slot.scaleX * mul, slot.baseScale * mul, slot.scaleZ * mul);
      this.scratchMatrix.compose(slot.pos, slot.quat, this.scratchScale);
      this.rainMesh.setMatrixAt(i, this.scratchMatrix);
    }
    this.rainMesh.count = this.rainCount;
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  spawnRaindrop(meadow: Group): void {
    const tower = this.tower;
    if (!tower) return;
    if (this.rainMesh.parent !== meadow) {
      if (this.rainCount > 0) this.clearRain();
      meadow.add(this.rainMesh);
    }
    if (this.rainCount >= MAX_RAINDROPS) return;
    const idx = this.rainCount;
    const slot = this.rainPool[idx]!;
    this.rainCount += 1;

    const span = Math.max(tower.width, tower.depth) * MEADOW_SPAN_MULT;
    slot.pos.set(
      (Math.random() - 0.5) * span * 1.35,
      span * (0.55 + Math.random() * 0.55),
      (Math.random() - 0.5) * span * 1.15 - span * 0.08,
    );
    const wind = 0.35 + Math.random() * 0.55;
    const fall = 7.5 + Math.random() * 5.5;
    slot.vel.set(
      -wind * (0.7 + Math.random() * 0.6),
      -fall,
      wind * 0.15 * (Math.random() - 0.5),
    );
    slot.age = 0;
    slot.life = 1.1 + Math.random() * 0.7;
    slot.scaleX = 0.55 + Math.random() * 0.5;
    slot.baseScale = 0.75 + Math.random() * 1.1;
    slot.scaleZ = 0.55 + Math.random() * 0.5;

    this.scratchDir.copy(slot.vel);
    if (this.scratchDir.lengthSq() > 0.001) {
      this.scratchDir.normalize();
      slot.quat.setFromUnitVectors(this.up, this.scratchDir);
    } else {
      slot.quat.identity();
    }
    this.scratchScale.set(slot.scaleX, slot.baseScale, slot.scaleZ);
    this.scratchMatrix.compose(slot.pos, slot.quat, this.scratchScale);
    this.rainMesh.setMatrixAt(idx, this.scratchMatrix);
    this.rainMesh.count = this.rainCount;
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  clearRain(): void {
    this.rainCount = 0;
    this.rainMesh.count = 0;
    this.rainMesh.removeFromParent();
    this.rainCooldown = 0;
  }

  spawnWallBurst(
    piece: Piece,
    floorY: number,
    boardQuat: Quaternion,
    from?: Mesh,
  ): void {
    const shared = from?.material;
    const source = shared instanceof MeshToonMaterial
      ? shared
      : this.materials[piece.kind];
    if (!(source instanceof MeshToonMaterial)) return;
    const long = Math.max(piece.hx, piece.hz);
    const cols = long > 0.2 ? 4 : 2;
    const rows = 3;
    const depth = long > 0.2 ? 2 : 2;
    const sx = (piece.hx * 2) / cols;
    const sy = (piece.hy * 2) / rows;
    const sz = (piece.hz * 2) / depth;
    const blast = this.ball.position;
    for (let ix = 0; ix < cols; ix += 1) {
      for (let iy = 0; iy < rows; iy += 1) {
        for (let iz = 0; iz < depth; iz += 1) {
          const ox = (ix + 0.5) / cols - 0.5;
          const oy = (iy + 0.5) / rows - 0.5;
          const oz = (iz + 0.5) / depth - 0.5;
          const geo = new BoxGeometry(sx * 0.9, sy * 0.9, sz * 0.9);
          const mat = source.clone();
          mat.transparent = true;
          mat.opacity = 1;
          const mesh = new Mesh(geo, mat);
          this.scratchVec.set(
            piece.x + ox * piece.hx * 2,
            piece.y + floorY + oy * piece.hy * 2,
            piece.z + oz * piece.hz * 2,
          );
          mesh.position.copy(this.scratchVec.applyQuaternion(boardQuat));
          mesh.quaternion.copy(boardQuat);
          const away = this.scratchDir.copy(mesh.position).sub(blast);
          if (away.lengthSq() < 0.0001) {
            away.set(ox + 0.001, 0.4, oz + 0.001);
          }
          away.normalize();
          const speed = 2.2 + Math.random() * 2.8;
          const vel = new Vector3(
            away.x * speed,
            away.y * speed + 1.4 + Math.random() * 1.8,
            away.z * speed,
          );
          const spin = new Vector3(
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
          );
          this.scene.add(mesh);
          this.debris.push({
            mesh,
            vel,
            spin,
            delay: Math.random() * 0.03,
            age: 0,
            life: 0.9 + Math.random() * 0.4,
          });
        }
      }
    }
  }

  spawnDebris(piece: Piece, floorY: number, boardQuat: Quaternion, hatch: { x: number; z: number } | null): void {
    const source = this.materials[piece.kind];
    if (!(source instanceof MeshToonMaterial)) return;
    const geo = new BoxGeometry(piece.hx * 2, piece.hy * 2, piece.hz * 2);
    const mat = source.clone();
    mat.transparent = true;
    mat.opacity = 1;
    const mesh = new Mesh(geo, mat);
    this.scratchVec.set(piece.x, piece.y + floorY, piece.z);
    mesh.position.copy(this.scratchVec.applyQuaternion(boardQuat));
    mesh.quaternion.copy(boardQuat);
    const hx = hatch?.x ?? 0;
    const hz = hatch?.z ?? 0;
    let dx = piece.x - hx;
    let dz = piece.z - hz;
    const dist = Math.hypot(dx, dz);
    const len = dist || 1;
    dx /= len;
    dz /= len;
    const speed = 1.15 + Math.random() * 1.45;
    const vel = new Vector3(dx * speed, 0.4 + Math.random() * 1.05, dz * speed).applyQuaternion(boardQuat);
    const spin = new Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    this.scene.add(mesh);
    this.debris.push({ mesh, vel, spin, delay: Math.min(0.48, dist * 0.06), age: 0, life: 1.15 });
  }

  tickDebris(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i -= 1) {
      const bit = this.debris[i];
      if (!bit) continue;
      bit.age += dt;
      const elapsed = bit.age - bit.delay;
      if (elapsed < 0) continue;
      bit.vel.y -= 18 * dt;
      bit.mesh.position.addScaledVector(bit.vel, dt);
      bit.mesh.rotateX(bit.spin.x * dt);
      bit.mesh.rotateY(bit.spin.y * dt);
      bit.mesh.rotateZ(bit.spin.z * dt);
      const fade = elapsed < 0.28 ? 1 : Math.max(0, 1 - (elapsed - 0.28) / 0.7);
      if (bit.mesh.material instanceof MeshToonMaterial) bit.mesh.material.opacity = fade;
      if (elapsed <= bit.life) continue;
      this.scene.remove(bit.mesh);
      bit.mesh.geometry.dispose();
      if (bit.mesh.material instanceof MeshToonMaterial) bit.mesh.material.dispose();
      this.debris.splice(i, 1);
    }
  }

  clearDebris(): void {
    for (const bit of this.debris) {
      this.scene.remove(bit.mesh);
      bit.mesh.geometry.dispose();
      if (bit.mesh.material instanceof MeshToonMaterial) bit.mesh.material.dispose();
    }
    this.debris.length = 0;
  }
}
