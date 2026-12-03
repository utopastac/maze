import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  BALL_R,
  CELL,
  MEADOW_DROP,
  STORY,
  type MazeLayout,
  type Piece,
  type PieceKind,
  type TowerLayout,
} from "../core/layout.ts";
import { DIRECTION_VECTOR, SWITCH_COLOR_COUNT, WARP_COLOR_COUNT } from "../core/maze.ts";
import {
  resolveFloorSky,
  skyThemeAt,
  type PlaySettings,
} from "../core/playSettings.ts";
import type { Pose } from "../core/simulation.ts";
import { DEFAULT_FLOOR_THEME, type FloorThemeId } from "../core/theme.ts";
import {
  EnterPlayController,
  type EnterPlayKind,
} from "./enterPlayCamera.ts";
import {
  ENTER_PLAY_SKY_ZOOM_DOOR,
  HOME_BACKDROP_SPAN,
  HOME_TOWER_H,
  type HomeViewMode,
} from "./homeEnterConstants.ts";
import { BoardEffects } from "./boardEffects.ts";
import { BoardPickups } from "./boardPickups.ts";
import { HomeBackdropController } from "./homeBackdrop.ts";
import { WinGalleryScenes } from "./winGalleryScenes.ts";
import type { ThemeSurfaces } from "./themeMaterials.ts";
import {
  MEADOW_CAM_SECS,
  PlayCameraGlance,
  activeFloorSize,
  clampPlayFollowFocus,
  computePlayOrbitCamera,
  defaultMeadowY,
  placeHomeBackdropCamera,
  placeMeadowWinCamera,
  playAngleFromSettings,
  playViewSpan,
  shownPlayAngle,
  shownPlayOrbit,
} from "./playCamera.ts";
import { MEADOW_SPAN_MULT } from "./mazeWorldTypes.ts";
import { VoidSky } from "./voidSky.ts";
import {
  ramp,
  paintedSteps,
  paintedNormal,
  setOrganicProps,
  paintRamp,
  makeCrumbleWell,
  makeVoidStarMat,
  crumbleChunks,
  toon,
  facet,
  token,
} from "./boardMaterials.ts";
import {
  WIN_SCENES,
  TOWER_WIN_SCENE,
  GALLERY_SCENES,
} from "./winGalleryKit.ts";
import {
  EXIT_GATE_ALPHA,
  EXIT_GATE_H,
  EXIT_GATE_R,
  SWITCH_CUBE,
  WARP_GATE_H,
  WARP_GATE_R,
  collectWorldToonTextures,
  createWorldMaterials,
  type WorldMaterials,
} from "./worldMaterials.ts";

const SHELL_ALPHA = 0.18;

type PoseWithSets = Pose & {
  gatesSet?: ReadonlySet<string>;
  oneWaysSet?: ReadonlySet<string>;
  smashedSet?: ReadonlySet<string>;
  crumbleMap?: ReadonlyMap<string, Pose["crumbles"][number]>;
};

export type { EnterPlayKind };

export class MazeWorld {
  readonly scene = new Scene();
  private readonly fx: BoardEffects;
  private readonly gallery: WinGalleryScenes;
  readonly camera: PerspectiveCamera;
  private readonly board = new Group();
  private readonly ball: Mesh;
  private readonly ballBands: [Mesh, Mesh];
  private readonly ballToonMat: MeshToonMaterial;
  private readonly ballSmoothMat: MeshStandardMaterial;
  private readonly bandPixelMat: MeshBasicMaterial;
  private readonly bandSmoothMat: MeshStandardMaterial;
  private ballGeoPixel: BufferGeometry;
  private ballGeoSmooth: BufferGeometry | null = null;
  private bandGeoPixel: BufferGeometry;
  private bandGeoSmooth: BufferGeometry | null = null;
  private ballNormal = false;
  private readonly key: DirectionalLight;
  private readonly mats: WorldMaterials;
  private readonly pickups: BoardPickups;
  private readonly home: HomeBackdropController;
  private readonly gateMeshes: Mesh[] = [];
  private readonly oneWayMeshes: Mesh[] = [];
  private readonly smashWalls: Mesh[] = [];
  /** Interior wall meshes (cloned mats) — pulsed translucent while ghost is active. */
  private readonly ghostWalls: Mesh[] = [];
  private ghostWallsLit = false;
  private readonly crumbleMeshes: Mesh[] = [];
  private readonly switchSpins: Mesh[] = [];
  private readonly switchCubeGeometry: BufferGeometry;
  private readonly warpGateGeometry: BufferGeometry;
  private readonly exitGateGeometry: BufferGeometry;
  private readonly gateSignGeometry: PlaneGeometry;
  private readonly ballBaseColor: string;
  private readonly bandBaseColor: string;
  private starFlashing = false;
  private readonly ballAura: Mesh;
  private readonly ballAuraMat: MeshBasicMaterial;
  private readonly hoverAuraColor: string;
  private readonly ghostAuraColor: string;
  private readonly warpSpins: Group[] = [];
  private readonly floorGroups: (Group | null)[] = [];
  private readonly frames: (Mesh | null)[] = [];
  private readonly goalRings: Mesh[] = [];
  private readonly goalGates: Mesh[] = [];
  private readonly goalLights: PointLight[] = [];
  private exitBreached = false;
  private escaped = false;
  private failed = false;
  private readonly enterCtl: EnterPlayController;
  private readonly hemiLight: HemisphereLight;
  private readonly ambientLight: AmbientLight;
  private tower: TowerLayout | null = null;
  private settings: PlaySettings | null = null;
  private aspect = 1;
  /** Board-local play-camera look focus (XZ follows the ball on large mazes). */
  private focusX = 0;
  private focusY = 0;
  private focusZ = 0;
  private camWidth = 0;
  private camDepth = 0;
  /** Snap follow focus on the next aim tick (level load / enter play). */
  private followSnap = true;
  private readonly aimLocal = new Vector3();
  private readonly aimInv = new Quaternion();
  private lastTime = 0;
  private story = STORY;
  private raised = 0;
  private readonly playGlance = new PlayCameraGlance();
  private meadowCamT = 0;
  private meadowCamLive = false;
  private meadowCamSecs = MEADOW_CAM_SECS;
  private readonly meadowCamFromPos = new Vector3();
  private readonly meadowCamFromLook = new Vector3();
  private readonly meadowCamEye = new Vector3();
  private readonly meadowCamLook = new Vector3();
  private readonly meadowCamLookBlend = new Vector3();
  private readonly reduceMotion: boolean;
  private readonly voidSky = new VoidSky();
  private readonly voidStarMat: ShaderMaterial;
  private readonly voidCamDir = new Vector3();
  private readonly voidResolution = new Vector2(1, 1);

  constructor() {
    this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.camera = new PerspectiveCamera(30, 1, 0.1, 140);
    this.enterCtl = new EnterPlayController({
      camera: this.camera,
      scene: this.scene,
      voidSky: this.voidSky,
      computePlayCamera: (eye, look) => this.computePlayCamera(eye, look),
      doorRoot: (kind) => this.home.doorRoot(kind),
      meadowY: () => this.gallery.meadow?.position.y ?? -MEADOW_DROP,
      homeOrbit: () => this.home.orbit,
      setHomeTropicalMood: (t) => {
        this.voidSky.setTropicalMood(t);
        this.home.setOceanMood(t);
      },
    });
    this.scene.background = this.voidSky.texture;
    this.scene.add(this.board);
    this.voidStarMat = makeVoidStarMat(this.voidResolution, this.voidCamDir);

    this.mats = createWorldMaterials();
    this.switchCubeGeometry = facet(new BoxGeometry(SWITCH_CUBE, SWITCH_CUBE, SWITCH_CUBE));
    this.warpGateGeometry = facet(new CylinderGeometry(WARP_GATE_R, WARP_GATE_R, WARP_GATE_H, 8, 1, true));
    this.exitGateGeometry = facet(
      new CylinderGeometry(EXIT_GATE_R, EXIT_GATE_R, EXIT_GATE_H, 8, 1, true),
    );
    this.gateSignGeometry = new PlaneGeometry(1, 1);
    this.ballBaseColor = token("--maze-ball");
    this.bandBaseColor = token("--maze-mark");
    this.hoverAuraColor = token("--maze-hover");
    this.ghostAuraColor = token("--maze-ghost");
    this.ballAuraMat = new MeshBasicMaterial({
      color: token("--maze-hover"),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      toneMapped: false,
    });
    this.ballAura = new Mesh(new SphereGeometry(BALL_R * 1.55, 16, 12), this.ballAuraMat);
    this.ballAura.visible = false;
    this.ballAura.renderOrder = 4;

    this.hemiLight = new HemisphereLight(token("--maze-sky"), token("--maze-floor"), 0.7);
    this.ambientLight = new AmbientLight("#ffffff", 0.28);
    this.key = new DirectionalLight("#fff6ea", 1.45);
    this.key.position.set(4.4, 12.8, 6.2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(512, 512);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 40;
    const fill = new DirectionalLight(token("--maze-sky"), 0.32);
    fill.position.set(-7.5, 5.5, -3.5);
    const rim = new DirectionalLight("#ffffff", 0.18);
    rim.position.set(-2.5, 7, -9);
    this.scene.add(this.hemiLight, this.ambientLight, this.key, this.key.target, fill, rim);

    this.ballToonMat = toon(token("--maze-ball"));
    this.ballSmoothMat = new MeshStandardMaterial({
      color: token("--maze-ball"),
      roughness: 0.28,
      metalness: 0.08,
    });
    this.bandPixelMat = new MeshBasicMaterial({ color: token("--maze-mark"), toneMapped: false });
    this.bandSmoothMat = new MeshStandardMaterial({
      color: token("--maze-mark"),
      roughness: 0.55,
      metalness: 0.12,
    });
    this.ballGeoPixel = facet(new SphereGeometry(BALL_R, 8, 6));
    this.bandGeoPixel = new TorusGeometry(BALL_R * 0.98, BALL_R * 0.04, 5, 20);
    this.ball = new Mesh(this.ballGeoPixel, this.ballToonMat);
    this.ball.castShadow = true;
    this.ball.receiveShadow = true;
    const bandA = new Mesh(this.bandGeoPixel, this.bandPixelMat);
    const bandB = new Mesh(this.bandGeoPixel, this.bandPixelMat);
    bandB.rotation.x = Math.PI / 2;
    this.ballBands = [bandA, bandB];
    this.ball.add(bandA, bandB, this.ballAura);
    this.scene.add(this.ball);
    this.fx = new BoardEffects({
      scene: this.scene,
      ball: this.ball,
      materials: this.mats.materials,
      tower: () => this.tower,
      meadow: () => this.gallery.meadow,
    });
    this.pickups = new BoardPickups({
      fx: this.fx,
      starFlashColors: this.mats.starFlashColors,
    });
    this.gallery = new WinGalleryScenes(
      {
        board: this.board,
        camera: this.camera,
        fx: this.fx,
        tower: () => this.tower,
        clearMeadow: () => this.clearMeadow(),
        disposeGenerated: (child) => this.disposeGenerated(child),
        setFailed: (failed) => {
          this.failed = failed;
        },
        syncBackdrop: () => {
          this.scene.background = this.voidSky.texture;
          this.syncVoidSky(this.lastTime);
        },
      },
      {
        groundMats: this.mats.groundMats,
        floorMats: this.mats.floorMats,
        failFloorMat: this.mats.failFloorMat,
        streamMat: this.mats.streamMat,
        streamDeepMat: this.mats.streamDeepMat,
        oceanMat: this.mats.oceanMat,
        oceanDeepMat: this.mats.oceanDeepMat,
        cactusMat: this.mats.cactusMat,
        cactusLitMat: this.mats.cactusLitMat,
        palmMat: this.mats.palmMat,
        palmLitMat: this.mats.palmLitMat,
        treeMats: this.mats.treeMats,
        flowerMats: this.mats.flowerMats,
        animalMats: this.mats.animalMats,
        discoMats: this.mats.discoMats,
        frameMat: this.mats.materials.frame,
      },
    );
    this.home = new HomeBackdropController({
      board: this.board,
      camera: this.camera,
      hemiLight: this.hemiLight,
      ambientLight: this.ambientLight,
      keyLight: this.key,
      voidSky: this.voidSky,
      fx: this.fx,
      gallery: this.gallery,
      mats: this.mats,
    });
  }

  setTower(layout: TowerLayout, opts?: { fromEnterPlay?: boolean }): void {
    const fromEnter = Boolean(opts?.fromEnterPlay && this.enterCtl.state);
    this.tower = layout;
    this.story = layout.story;
    this.raised = 0;
    this.escaped = false;
    this.failed = false;
    this.fx.clearDebris();
    this.fx.clearSparks();
    this.home.active = false;
    this.home.clearLightning();
    this.home.restoreLighting();
    this.meadowCamLive = false;
    this.meadowCamT = 0;
    this.meadowCamSecs = MEADOW_CAM_SECS;
    this.clearMeadow();
    this.clearGenerated();
    this.key.shadow.camera.far = 40;
    this.camera.far = 140;
    this.scene.background = this.voidSky.texture;
    this.exitBreached = false;
    this.floorGroups.length = 0;
    this.frames.length = 0;
    this.focusX = 0;
    this.focusY = 0;
    this.focusZ = 0;
    const active = activeFloorSize(layout, 0);
    this.camWidth = active.width;
    this.camDepth = active.depth;
    this.followSnap = true;
    this.board.position.set(0, 0, 0);
    layout.floors.forEach((floor, index) => {
      const group = this.makeFloor(floor, -index * layout.story);
      this.frames[index] = this.addPieces(group, floor.pieces, floor.theme);
      this.addMarkers(group, floor);
      this.addTileMarks(group, floor);
      this.pickups.addFloorPickups(group, floor);
      this.board.add(group);
      this.floorGroups.push(group);
    });
    this.setGoalLightsVisible(true);
    if (fromEnter && this.enterCtl.state) {
      this.ball.visible = true;
      this.syncShell(0, true);
      return;
    }
    this.ball.visible = true;
    this.fit();
    this.syncShell(0, true);
  }

  crumbleTop(): void {
    this.shatterFloor(this.topFloorIndex(), null);
  }

  /** Blow the ceiling off the stage we just landed on (hole was already open at start). */
  shatterRoof(): void {
    this.shatterRoofAt(this.topFloorIndex());
  }

  /** Blow the exit open and drop into a win meadow (`towerClear` forces the summit scene). */
  shatterEscape(towerClear = false): void {
    const index = this.topFloorIndex();
    const group = index >= 0 ? this.floorGroups[index] : null;
    const blast = group
      ? (group.userData.exit as { x: number; z: number } | null) ??
        (group.userData.hatch as { x: number; z: number } | null)
      : null;
    this.shatterExit();
    this.shatterFloor(index, blast);
    this.escaped = true;
    this.failed = false;
    this.clearGoalMarkers();
    if (towerClear) {
      const summit = GALLERY_SCENES.indexOf(TOWER_WIN_SCENE);
      this.gallery.sceneIndex = summit >= 0 ? summit : 0;
      this.meadowCamSecs = MEADOW_CAM_SECS * 1.65;
    } else {
      this.gallery.sceneIndex = Math.floor(Math.random() * WIN_SCENES.length);
      this.meadowCamSecs = MEADOW_CAM_SECS;
    }
    this.gallery.applyWinScene(this.gallery.sceneIndex);
    this.beginMeadowCamera();
  }

  shatterFail(): void {
    const index = this.topFloorIndex();
    this.shatterFloor(index, { x: 0, z: 0 });
    for (let i = 0; i < this.floorGroups.length; i += 1) {
      if (i === index) continue;
      const group = this.floorGroups[i];
      if (group) group.visible = false;
      const frame = this.frames[i];
      if (frame) frame.visible = false;
    }
    this.escaped = true;
    this.clearGoalMarkers();
    this.gallery.applyWinScene(GALLERY_SCENES.length - 1);
    this.beginMeadowCamera();
  }

  cycleWinScene(step = 1): boolean {
    if (!this.escaped) return false;
    const count = GALLERY_SCENES.length;
    this.gallery.sceneIndex = ((this.gallery.sceneIndex + step) % count + count) % count;
    this.gallery.applyWinScene(this.gallery.sceneIndex);
    return true;
  }

  setWinScene(index: number): boolean {
    if (!this.escaped) return false;
    const count = GALLERY_SCENES.length;
    if (count <= 0) return false;
    this.gallery.sceneIndex = ((index % count) + count) % count;
    this.gallery.applyWinScene(this.gallery.sceneIndex);
    return true;
  }

  enterWinGallery(): void {
    this.home.active = false;
    this.home.view = "menu";
    this.home.viewBlend = 1;
    this.home.arriveT = 1;
    this.home.clearLightning();
    this.home.restoreLighting();
    this.camera.far = 140;
    this.camera.fov = this.settings?.values.field ?? 40;
    this.camera.updateProjectionMatrix();
    this.escaped = true;
    this.failed = false;
    this.clearGoalMarkers();
    this.ball.visible = false;
    for (const group of this.floorGroups) {
      if (group) group.visible = false;
    }
    for (const frame of this.frames) {
      if (frame) frame.visible = false;
    }
    // Gallery from the title screen has no play tower — give meadows a normal footprint.
    if (!this.tower || this.tower.floors.length === 0) {
      this.tower = {
        floors: [],
        width: CELL * 11,
        depth: CELL * 11,
        story: STORY,
      };
    }
    this.gallery.sceneIndex = 0;
    this.gallery.applyWinScene(0);
    this.beginMeadowCamera();
    // Gallery browse has no escape fly-to — snap the meadow camera.
    this.meadowCamT = 1;
    this.placeCamera();
  }

  /** Ominous 100-floor tower meadow for the title screen. */
  enterHomeBackdrop(): void {
    this.clearEnterPlay(false);
    this.fx.clearDebris();
    this.fx.clearSparks();
    this.clearMeadow();
    this.clearGenerated();
    this.home.clearLightning();
    this.floorGroups.length = 0;
    this.frames.length = 0;
    this.exitBreached = false;
    this.raised = 0;
    this.focusX = 0;
    this.focusY = 0;
    this.focusZ = 0;
    this.camWidth = 0;
    this.camDepth = 0;
    this.followSnap = true;
    this.escaped = true;
    this.failed = false;
    this.home.active = true;
    this.home.view = "menu";
    this.home.viewBlend = 1;
    this.home.arriveT = this.reduceMotion ? 1 : 0;
    this.home.orbit = 0.55; // start on a corner so the pyramid taper reads clearly
    this.home.lightningCooldown = 0.6 + Math.random() * 1.4;
    this.ball.visible = false;
    this.board.position.set(0, 0, 0);
    this.board.quaternion.identity();
    this.tower = {
      floors: [],
      width: HOME_BACKDROP_SPAN,
      depth: HOME_BACKDROP_SPAN,
      story: STORY,
    };
    this.story = STORY;
    this.home.buildScene(this.tower, () => this.clearMeadow());
    this.scene.background = this.voidSky.texture;
    this.syncVoidSky(this.lastTime);
    this.home.applyLighting();
    this.key.shadow.camera.far = 80;
    // Far enough for the arrive pull (HOME_ARRIVE_FAR × menu distance + lift).
    this.camera.far = 480;
    // Ultrawide like an iPhone 0.5× — big floor, looming stack.
    this.camera.fov = 88;
    this.camera.updateProjectionMatrix();
    this.meadowCamLive = true;
    this.meadowCamT = 1;
    this.restCamera();
    this.placeCamera();
  }

  leaveHomeBackdrop(): void {
    if (!this.home.active && !this.enterCtl.state) return;
    this.clearEnterPlay(false);
    this.home.active = false;
    this.home.view = "menu";
    this.home.viewBlend = 1;
    this.home.arriveT = 1;
    this.escaped = false;
    this.failed = false;
    this.meadowCamLive = false;
    this.meadowCamT = 0;
    this.home.clearLightning();
    this.home.restoreLighting();
    this.key.shadow.camera.far = 40;
    this.camera.far = 140;
    this.camera.fov = this.settings?.values.field ?? 40;
    this.camera.updateProjectionMatrix();
    this.clearMeadow();
    this.clearGenerated();
    this.floorGroups.length = 0;
    this.frames.length = 0;
    this.tower = null;
    this.camWidth = 0;
    this.camDepth = 0;
    this.board.position.set(0, 0, 0);
    this.ball.visible = false;
    this.scene.background = this.voidSky.texture;
    this.syncVoidSky(this.lastTime);
  }

  /** Crane between title / tower summit / path-islet shots. */
  setHomeView(mode: HomeViewMode, snap = false): void {
    if (!this.home.active) return;
    if (this.home.view === mode && this.home.viewBlend >= 1) return;
    this.home.viewFromEye.copy(this.camera.position);
    this.home.viewFromLook.copy(this.meadowCamLook);
    this.home.view = mode;
    this.home.viewBlend = snap || this.reduceMotion ? 1 : 0;
    this.placeCamera();
  }

  homeViewMode(): HomeViewMode {
    return this.home.view;
  }

  /**
   * Start a camera handoff from the home storm scene into play.
   * Returns false when there is no home backdrop (caller should mount immediately).
   */
  beginEnterPlay(kind: EnterPlayKind): boolean {
    if (!this.home.active || this.reduceMotion) {
      this.clearEnterPlay(false);
      return false;
    }
    this.enterCtl.begin(
      kind,
      this.camera.position,
      this.meadowCamLook,
      this.camera.fov,
      this.settings?.values.field ?? 40,
    );
    this.restCamera();
    return true;
  }

  isEnterPlay(): boolean {
    return this.enterCtl.state !== null;
  }

  enterPlayNeedsSwap(): boolean {
    return this.enterCtl.needsSwap();
  }

  /** Call after mounting the play tower mid-transition. */
  notifyEnterPlaySwapped(): void {
    const ep = this.enterCtl.state;
    if (!ep || ep.swapped) return;
    ep.swapped = true;
    ep.toFov = this.settings?.values.field ?? 40;
    this.beginEnterCurtainReveal();
  }

  /**
   * Advance the home → play camera beat. Returns true when finished.
   * Call every frame while `isEnterPlay()`; mount the play tower when `enterPlayNeedsSwap()`.
   */
  tickEnterPlay(dt: number, time: number): boolean {
    const ep = this.enterCtl.state;
    if (!ep) return true;
    const done = this.enterCtl.advance(dt);
    if (this.home.active && !ep.playSky) {
      this.home.tickLightning(dt, this.reduceMotion);
      this.fx.tickRain(dt);
      this.syncVoidSky(time);
    } else {
      if (this.home.active && ep.playSky) {
        this.home.suppressLightning();
      }
      this.syncVoidSky(time);
    }
    this.placeCamera();
    if (!done) return false;
    this.finishEnterPlay();
    return true;
  }

  /** Tick rain, lightning, and orbit camera while the title backdrop is up. */
  updateHome(time: number): void {
    if (!this.home.active) return;
    const dt = Math.min(0.05, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.home.tickScene(time, dt, this.reduceMotion);
    this.syncVoidSky(time);
    this.placeCamera();
  }

  isHomeBackdrop(): boolean {
    return this.home.active;
  }

  private finishEnterPlay(): void {
    const ep = this.enterCtl.state;
    if (!ep) return;
    if (!ep.crossed) this.beginEnterCurtainReveal();
    this.board.position.set(0, 0, 0);
    this.ball.visible = true;
    for (const group of this.floorGroups) if (group) group.visible = true;
    for (const frame of this.frames) if (frame) frame.visible = true;
    this.camera.fov = ep.toFov;
    this.camera.far = 140;
    this.key.shadow.camera.far = 40;
    this.camera.up.set(0, 1, 0);
    this.camera.updateProjectionMatrix();
    this.enterCtl.release();
    this.meadowCamLive = false;
    this.meadowCamT = 0;
    this.home.restoreLighting();
    this.placeCamera();
  }

  private clearEnterPlay(restoreBoard: boolean): void {
    if (!this.enterCtl.state && this.board.position.y === 0) return;
    this.enterCtl.release();
    this.camera.up.set(0, 1, 0);
    if (restoreBoard) {
      this.board.position.set(0, 0, 0);
      this.ball.visible = true;
    }
  }

  /**
   * Door has filled the frame — drop the storm, cover with curtains, and start
   * from a pulled-back play orbit so the board reads far away before we dolly in.
   */
  private beginEnterCurtainReveal(): void {
    const ep = this.enterCtl.state;
    if (!ep || ep.crossed) return;
    ep.crossed = true;
    ep.playSky = true;
    this.home.active = false;
    this.home.clearLightning();
    this.home.restoreLighting();
    this.key.shadow.camera.far = 80;
    this.camera.far = 220;
    this.board.position.set(0, 0, 0);
    for (const group of this.floorGroups) if (group) group.visible = true;
    for (const frame of this.frames) if (frame) frame.visible = true;
    this.ball.visible = true;
    this.enterCtl.positionRevealCamera();
    const themeId = this.playSkyThemeId();
    this.voidSky.configure(this.settings?.values.skyPixels ?? 4, this.settings?.values.skyShade ?? 6, themeId);
    // Curtains hide this cut: drop the free-enter tropical blend now so release() has nothing to pop.
    this.voidSky.setTropicalMood(0);
    this.home.setOceanMood(0);
    this.voidSky.setZoom(ENTER_PLAY_SKY_ZOOM_DOOR);
    this.voidSky.paint(this.lastTime, true);
    this.scene.background = this.voidSky.texture;
    this.enterCtl.showCurtains();
  }

  winGalleryScenes(): readonly string[] {
    return GALLERY_SCENES;
  }

  winGalleryStatus(): { index: number; count: number; name: string } {
    const count = GALLERY_SCENES.length;
    const index = ((this.gallery.sceneIndex % count) + count) % count;
    return {
      index,
      count,
      name: GALLERY_SCENES[index] ?? "pasture",
    };
  }

  rebase(dy: number): void {
    this.raised += dy;
    const up = new Vector3(0, dy, 0).applyQuaternion(this.board.quaternion);
    for (const group of this.floorGroups) {
      if (group) group.position.y += dy;
    }
    if (this.gallery.meadow) this.gallery.meadow.position.y += dy;
    this.fx.shiftDebris(up);
    this.focusY += dy;
    this.placeCamera();
  }

  appendFloor(layout: MazeLayout): void {
    const tower = this.tower;
    if (!tower) return;
    const index = this.floorGroups.length;
    const group = this.makeFloor(layout, -index * this.story + this.raised);
    this.frames[index] = this.addPieces(group, layout.pieces, layout.theme);
    this.addMarkers(group, layout);
    this.addTileMarks(group, layout);
    this.pickups.addFloorPickups(group, layout);
    this.board.add(group);
    this.floorGroups.push(group);
    tower.floors.push(layout);
    tower.width = Math.max(tower.width, layout.width);
    tower.depth = Math.max(tower.depth, layout.depth);
    this.setGoalLightsVisible(true);
    this.fit();
  }

  /** Precompile burst/crumble shader variants so the first descend does not hitch. */
  warmBurstEffects(renderer: WebGLRenderer): void {
    this.fx.warm(renderer, this.camera);
  }

  collectHeart(cell: string): void {
    this.pickups.collect("heart", cell, this.floorGroups[this.currentFloor()], this.reduceMotion);
  }

  collectCoin(cell: string): void {
    this.pickups.collect("coin", cell, this.floorGroups[this.currentFloor()], this.reduceMotion);
  }

  collectStar(cell: string): void {
    this.pickups.collect("star", cell, this.floorGroups[this.currentFloor()], this.reduceMotion);
  }

  collectWings(cell: string): void {
    this.pickups.collect("wings", cell, this.floorGroups[this.currentFloor()], this.reduceMotion);
  }

  collectGhosts(cell: string): void {
    this.pickups.collect("ghost", cell, this.floorGroups[this.currentFloor()], this.reduceMotion);
  }

  /** Respawn stars/wings/ghosts on the active floor after a ball reset / retry. */
  restorePowerUps(): void {
    const tower = this.tower;
    if (!tower) return;
    const index = this.currentFloor();
    const group = this.floorGroups[index];
    const layout = tower.floors[index];
    if (!group || !layout) return;
    this.pickups.restorePowerUps(group, layout);
  }

  resize(width: number, height: number): void {
    this.aspect = width / Math.max(height, 1);
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    this.voidResolution.set(Math.max(1, width), Math.max(1, height));
    this.voidStarMat.uniforms.uResolution.value = this.voidResolution;
    this.fit();
  }

  useSettings(settings: PlaySettings): void {
    this.settings = settings;
    this.applyPicture();
    this.applyCamera();
  }

  applyPicture(): void {
    const steps = this.settings?.values.shade ?? 3;
    const normal = this.settings?.normalLook ?? false;
    const lookChanged = normal !== paintedNormal;
    const shadowSize = normal ? 2048 : 512;
    if (this.key.shadow.mapSize.x !== shadowSize) {
      this.key.shadow.mapSize.set(shadowSize, shadowSize);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null;
    }
    this.applyBallLook(normal);
    setOrganicProps(normal);
    this.syncVoidSky(this.lastTime);
    if (lookChanged && this.home.active) this.home.buildScene(this.tower, () => this.clearMeadow());
    else if (lookChanged && this.escaped && !this.failed) this.gallery.applyWinScene(this.gallery.sceneIndex);
    else if (lookChanged && this.failed) this.gallery.buildFailScene();
    if (!lookChanged && Math.abs(steps - paintedSteps) < 0.001) return;
    paintRamp(ramp, steps, normal);
    this.setTextureFiltering(normal);
  }

  private applyBallLook(normal: boolean): void {
    if (normal === this.ballNormal) return;
    this.ballNormal = normal;
    if (normal) {
      if (!this.ballGeoSmooth) this.ballGeoSmooth = new SphereGeometry(BALL_R, 48, 32);
      if (!this.bandGeoSmooth) {
        this.bandGeoSmooth = new TorusGeometry(BALL_R * 0.98, BALL_R * 0.032, 14, 64);
      }
      this.ball.geometry = this.ballGeoSmooth;
      this.ball.material = this.ballSmoothMat;
      for (const band of this.ballBands) {
        band.geometry = this.bandGeoSmooth;
        band.material = this.bandSmoothMat;
        band.castShadow = true;
      }
    } else {
      this.ball.geometry = this.ballGeoPixel;
      this.ball.material = this.ballToonMat;
      for (const band of this.ballBands) {
        band.geometry = this.bandGeoPixel;
        band.material = this.bandPixelMat;
        band.castShadow = false;
      }
    }
  }

  private setTextureFiltering(normal: boolean): void {
    const mag = normal ? LinearFilter : NearestFilter;
    const min = normal ? LinearMipmapLinearFilter : NearestFilter;
    for (const tex of collectWorldToonTextures(this.mats)) {
      const nextMin = tex.generateMipmaps ? min : mag;
      if (tex.magFilter === mag && tex.minFilter === nextMin) continue;
      tex.magFilter = mag;
      tex.minFilter = nextMin;
      tex.needsUpdate = true;
    }
    ramp.magFilter = normal ? LinearFilter : NearestFilter;
    ramp.minFilter = normal ? LinearFilter : NearestFilter;
    ramp.needsUpdate = true;
  }

  private syncVoidSky(time: number): void {
    const chunk = this.settings?.values.skyPixels ?? 4;
    const steps = this.settings?.values.skyShade ?? 6;
    const themeId = (this.home.active && !this.enterCtl.state?.playSky)
      ? "sad"
      : this.escaped
        ? this.gallery.skyThemeId()
        : this.playSkyThemeId();
    const changed = this.voidSky.configure(chunk, steps, themeId);
    if (this.reduceMotion) {
      if (changed) this.voidSky.paint(0, true);
      return;
    }
    this.voidSky.paint(time, changed);
  }

  /** Authored floor sky when present, otherwise the player's Picture setting. */
  private playSkyThemeId(): string {
    const floor = this.tower?.floors[this.currentFloor()];
    if (this.settings) return resolveFloorSky(this.settings, floor?.skyTheme);
    return skyThemeAt(floor?.skyTheme ?? 0).id;
  }

  applyCamera(): void {
    this.restCamera();
    const field = this.settings?.values.field ?? 30;
    if (this.camera.fov !== field) {
      this.camera.fov = field;
      this.camera.updateProjectionMatrix();
    }
    this.fit();
  }

  nudgeCamera(dAngle: number, dOrbit: number): void {
    if (this.escaped || this.home.active) {
      this.playGlance.nudgeMeadow(dAngle, dOrbit);
      return;
    }
    this.playGlance.nudgePlay(dAngle, dOrbit, playAngleFromSettings(this.settings));
  }

  recallCamera(): void {
    this.playGlance.recall(this.reduceMotion);
  }

  stepCamera(dt: number): void {
    this.playGlance.step(dt);
  }

  restCamera(): void {
    this.playGlance.rest();
  }

  update(time: number, pose: Pose): void {
    this.board.quaternion.set(pose.board.x, pose.board.y, pose.board.z, pose.board.w);
    this.ball.position.set(pose.ballPosition.x, pose.ballPosition.y, pose.ballPosition.z);
    this.ball.quaternion.set(pose.ballRotation.x, pose.ballRotation.y, pose.ballRotation.z, pose.ballRotation.w);
    this.ball.scale.setScalar(pose.ballScale);
    this.syncStarBall(pose, time);
    this.syncHoverAura(pose, time);
    const dt = Math.min(0.05, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.fx.tickDebris(dt);
    this.fx.tickSparks(dt);
    this.tickAim(dt);
    this.tickMeadowCamera(dt);
    this.syncShell(dt, this.reduceMotion);
    this.placeCamera();
    this.syncVoidStars(time);
    this.syncTiles(pose, time);
    this.syncGhostWalls(pose, time);
    if (pose.fallingThrough) this.shatterExit();
    this.pickups.tick(time, dt, this.reduceMotion);
    this.syncVoidSky(time);
    if (this.reduceMotion) return;
    if (this.goalRings.length || this.goalGates.length) {
      const wave = Math.sin(time * 2.2);
      const pulse = 0.75 + wave * 0.25;
      const scale = 1 + wave * 0.03;
      this.mats.goalRingMat.emissiveIntensity = pulse;
      this.mats.exitGateMat.emissiveIntensity = pulse;
      this.mats.exitGateMat.opacity = EXIT_GATE_ALPHA * (0.85 + wave * 0.15);
      for (const ring of this.goalRings) ring.scale.setScalar(scale);
      for (const gate of this.goalGates) gate.rotation.y = time * 0.65;
      for (const light of this.goalLights) light.intensity = 2.8 + wave * 0.8;
    }
    if (this.escaped) {
      this.gallery.tick(time, this.failed);
      if (this.home.active || this.failed) this.fx.tickRain(dt);
      else this.fx.tickFireworks(dt);
      if (this.home.active) {
        this.home.tickBackdropEffects(time, dt, this.reduceMotion);
      }
    }
    for (const [index, mat] of this.mats.warpMats.entries()) {
      const pulse = 0.55 + Math.sin(time * 2.2 + index * 0.7) * 0.25;
      mat.emissiveIntensity = pulse;
      const gate = this.mats.warpGateMats[index];
      if (gate) gate.emissiveIntensity = pulse;
    }
    for (const spin of this.warpSpins) spin.rotation.y = time * 0.65;
    if (!this.reduceMotion) {
      for (const cube of this.switchSpins) {
        if (cube.userData.shattered) continue;
        cube.rotation.x = time * 0.9;
        cube.rotation.y = time * 1.25;
        cube.rotation.z = time * 0.55;
      }
    }
  }

  private makeFloor(layout: MazeLayout, y: number): Group {
    const group = new Group();
    group.position.y = y;
    group.userData.generated = true;
    group.userData.pieces = layout.pieces;
    group.userData.hatch = layout.hatch;
    group.userData.start = layout.start;
    group.userData.exit = layout.finale ? layout.goal : null;
    return group;
  }

  private topFloorIndex(): number {
    let index = -1;
    let top = -Infinity;
    this.floorGroups.forEach((group, i) => {
      if (!group || group.position.y <= top) return;
      top = group.position.y;
      index = i;
    });
    return index;
  }

  private shatterFloor(index: number, blast: { x: number; z: number } | null): void {
    const group = index >= 0 ? this.floorGroups[index] : null;
    if (!group) return;
    if (!this.reduceMotion) {
      const pieces = group.userData.pieces as Piece[] | undefined;
      const hatch =
        blast ??
        (group.userData.hatch as { x: number; z: number } | null) ??
        (group.userData.exit as { x: number; z: number } | null);
      this.board.updateWorldMatrix(true, true);
      if (pieces) {
        for (const piece of pieces) {
          if (
            piece.kind === "pit" ||
            piece.kind === "void" ||
            piece.kind === "lip" ||
            piece.kind === "grout" ||
            piece.kind === "roof" ||
            (piece.kind === "goal" && this.exitBreached)
          ) {
            continue;
          }
          this.fx.spawnDebris(piece, group.position.y, this.board.quaternion, hatch);
        }
      }
    }
    this.board.remove(group);
    group.traverse((child) => this.disposeGenerated(child));
    this.floorGroups[index] = null;
    this.frames[index] = null;
    this.pruneSpins();
    this.pruneGoalMarkers();
    this.exitBreached = false;
  }

  /** Shatter the exit glass pad, veil, and ring as the ball passes through. */
  private shatterExit(): void {
    if (this.exitBreached) return;
    const index = this.topFloorIndex();
    const group = index >= 0 ? this.floorGroups[index] : null;
    if (!group) return;
    const hasExit =
      (group.userData.exit as { x: number; z: number } | null) != null ||
      (group.userData.hatch as { x: number; z: number } | null) != null;
    if (!hasExit) return;

    this.exitBreached = true;
    this.board.updateWorldMatrix(true, true);
    const floorY = group.position.y;
    const quat = this.board.quaternion;

    const pieces = (group.userData.pieces as Piece[] | undefined) ?? [];
    const goals = pieces.filter((piece) => piece.kind === "goal");
    group.userData.pieces = pieces.filter((piece) => piece.kind !== "goal");

    const remove: Object3D[] = [];
    for (const child of group.children) {
      if (child instanceof Mesh && child.userData.pieceKind === "goal") remove.push(child);
    }
    for (const mesh of remove) {
      group.remove(mesh);
      this.disposeGenerated(mesh);
    }

    if (!this.reduceMotion) {
      for (const piece of goals) this.fx.spawnGlassBurst(piece, floorY, quat);
      this.burstExitMarkers(group, quat);
    } else {
      this.stripExitMarkers(group);
    }
  }

  private burstExitMarkers(group: Group, boardQuat: Quaternion): void {
    const blast = this.ball.position.clone();
    for (let i = this.goalRings.length - 1; i >= 0; i -= 1) {
      const ring = this.goalRings[i];
      if (!ring || ring.parent !== group) continue;
      this.spawnMarkerShards(ring, boardQuat, blast, 10, 0.08);
      ring.removeFromParent();
      this.goalRings.splice(i, 1);
    }
    for (let i = this.goalGates.length - 1; i >= 0; i -= 1) {
      const gate = this.goalGates[i];
      if (!gate || gate.parent !== group) continue;
      this.spawnMarkerShards(gate, boardQuat, blast, 14, 0.12);
      gate.removeFromParent();
      this.goalGates.splice(i, 1);
    }
    for (let i = this.goalLights.length - 1; i >= 0; i -= 1) {
      const light = this.goalLights[i];
      if (!light || light.parent !== group) continue;
      light.visible = false;
      light.removeFromParent();
      this.goalLights.splice(i, 1);
    }
  }

  private stripExitMarkers(group: Group): void {
    for (let i = this.goalRings.length - 1; i >= 0; i -= 1) {
      const ring = this.goalRings[i];
      if (!ring || ring.parent !== group) continue;
      ring.removeFromParent();
      this.goalRings.splice(i, 1);
    }
    for (let i = this.goalGates.length - 1; i >= 0; i -= 1) {
      const gate = this.goalGates[i];
      if (!gate || gate.parent !== group) continue;
      gate.removeFromParent();
      this.goalGates.splice(i, 1);
    }
    for (let i = this.goalLights.length - 1; i >= 0; i -= 1) {
      const light = this.goalLights[i];
      if (!light || light.parent !== group) continue;
      light.visible = false;
      light.removeFromParent();
      this.goalLights.splice(i, 1);
    }
  }

  private spawnMarkerShards(
    from: Mesh,
    boardQuat: Quaternion,
    blast: Vector3,
    count: number,
    size: number,
  ): void {
    this.fx.spawnShards(from, boardQuat, blast, count, size, this.mats.exitGateMat, 0.7);
  }

  private syncSwitchCubes(open: ReadonlySet<string>): void {
    let needBurst = false;
    for (const cube of this.switchSpins) {
      const gate = cube.userData.gate as string;
      const triggered = gate.length > 0 && open.has(gate);
      if (triggered && !cube.userData.shattered) {
        needBurst = true;
        break;
      }
    }
    if (needBurst) this.board.updateWorldMatrix(true, true);
    const blast = this.ball.position;
    const boardQuat = this.board.quaternion;
    for (let i = this.switchSpins.length - 1; i >= 0; i -= 1) {
      const cube = this.switchSpins[i];
      if (!cube?.parent) {
        this.switchSpins.splice(i, 1);
        continue;
      }
      const gate = cube.userData.gate as string;
      const triggered = gate.length > 0 && open.has(gate);
      if (triggered && !cube.userData.shattered) {
        cube.userData.shattered = true;
        cube.visible = false;
        if (!this.reduceMotion) {
          const tone = (cube.userData.tone as number | undefined) ?? 0;
          const source = this.mats.switchCubeMats[tone % SWITCH_COLOR_COUNT] ?? this.mats.switchCubeMats[0]!;
          this.fx.spawnShards(cube, boardQuat, blast, 18, 0.14, source, 0.85);
        }
        continue;
      }
      if (!triggered && cube.userData.shattered) {
        cube.userData.shattered = false;
        cube.visible = true;
        cube.rotation.set(0, 0, 0);
      }
    }
  }

  private shatterRoofAt(index: number): void {
    const group = index >= 0 ? this.floorGroups[index] : null;
    if (!group) return;
    const pieces = group.userData.pieces as Piece[] | undefined;
    if (!pieces?.some((piece) => piece.kind === "roof")) return;
    const blast =
      (group.userData.start as { x: number; z: number } | null) ??
      (group.userData.hatch as { x: number; z: number } | null);
    if (!this.reduceMotion) {
      this.board.updateWorldMatrix(true, true);
      for (const piece of pieces) {
        if (piece.kind !== "roof") continue;
        this.fx.spawnDebris(piece, group.position.y, this.board.quaternion, blast);
      }
    }
    for (const child of [...group.children]) {
      if (child.userData.pieceKind !== "roof") continue;
      group.remove(child);
      this.disposeGenerated(child);
    }
    group.userData.pieces = pieces.filter((piece) => piece.kind !== "roof");
  }

  private addPieces(parent: Group, pieces: Piece[], theme: FloorThemeId): Mesh | null {
    const surfaces = this.mats.themeSurfaces.get(theme);
    const groups = new Map<PieceKind, BufferGeometry[]>();
    const switchGroups = new Map<number, BufferGeometry[]>();
    for (const piece of pieces) {
      if (piece.kind === "void") {
        this.addVoidFloor(parent, piece);
        continue;
      }
      if (piece.gate || piece.kind === "crumble" || piece.wall) {
        this.addLoose(parent, piece, theme);
        continue;
      }
      const geo = new BoxGeometry(piece.hx * 2, piece.hy * 2, piece.hz * 2);
      if (piece.kind === "boost" && piece.dir) {
        const dir = DIRECTION_VECTOR[piece.dir];
        geo.rotateY(Math.atan2(-dir.x, -dir.z));
      }
      geo.translate(piece.x, piece.y, piece.z);
      if (piece.kind === "switch") {
        const tone = (piece.tone ?? 0) % SWITCH_COLOR_COUNT;
        const list = switchGroups.get(tone) ?? [];
        list.push(geo);
        switchGroups.set(tone, list);
        continue;
      }
      const list = groups.get(piece.kind) ?? [];
      list.push(geo);
      groups.set(piece.kind, list);
    }
    let frame: Mesh | null = null;
    for (const [kind, geos] of groups) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos);
      if (!merged) continue;
      if (geos.length > 1) {
        for (const geo of geos) geo.dispose();
      }
      const shared = this.surfaceMaterial(kind, surfaces);
      const material = kind === "wall" ? shared.clone() : shared;
      const mesh = new Mesh(merged, material);
      mesh.userData.pieceKind = kind;
      mesh.castShadow = kind === "wall" || kind === "frame" || kind === "block" || kind === "roof";
      mesh.receiveShadow =
        kind === "floor" ||
        kind === "start" ||
        kind === "boost" ||
        kind === "warp" ||
        kind === "ice" ||
        kind === "crumble" ||
        kind === "block" ||
        kind === "grout" ||
        kind === "roof";
      if (kind === "goal") {
        mesh.renderOrder = 2;
        mesh.castShadow = false;
      }
      if (kind === "frame") {
        frame = mesh;
        mesh.userData.theme = theme;
      }
      if (kind === "wall") {
        mesh.userData.owned = true;
        this.trackGhostWall(mesh);
      }
      parent.add(mesh);
    }
    for (const [tone, geos] of switchGroups) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos);
      if (!merged) continue;
      if (geos.length > 1) {
        for (const geo of geos) geo.dispose();
      }
      const material = this.mats.switchFloorMats[tone] ?? this.mats.switchFloorMats[0]!;
      const mesh = new Mesh(merged, material);
      mesh.userData.pieceKind = "switch";
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    return frame;
  }

  private surfaceMaterial(kind: PieceKind, surfaces: ThemeSurfaces | undefined): MeshToonMaterial {
    if (surfaces) {
      if (kind === "floor") return surfaces.floor;
      if (kind === "start") return surfaces.start;
      if (kind === "wall" || kind === "block") return surfaces.wall;
      if (kind === "grout") return surfaces.grout;
      if (kind === "frame") return surfaces.frame;
      if (kind === "roof") return surfaces.wall;
    }
    return this.mats.materials[kind];
  }

  private syncShell(dt: number, snap: boolean): void {
    const current = this.currentFloor();
    let glass: MeshToonMaterial | null = null;
    for (let index = 0; index < this.frames.length; index += 1) {
      const mesh = this.frames[index];
      if (!mesh) continue;
      const theme = (mesh.userData.theme as FloorThemeId | undefined) ?? DEFAULT_FLOOR_THEME;
      const surfaces = this.mats.themeSurfaces.get(theme);
      if (!surfaces) continue;
      if (index === current) {
        if (mesh.material !== surfaces.glass) {
          mesh.material = surfaces.glass;
          mesh.castShadow = false;
          mesh.renderOrder = 2;
          surfaces.glass.opacity = snap ? SHELL_ALPHA : 1;
        }
        glass = surfaces.glass;
        continue;
      }
      if (mesh.material !== surfaces.frame) {
        mesh.material = surfaces.frame;
        mesh.castShadow = true;
        mesh.renderOrder = 0;
      }
    }
    if (!glass) return;
    const blend = snap ? 1 : 1 - Math.exp(-8 * dt);
    glass.opacity += (SHELL_ALPHA - glass.opacity) * blend;
    glass.depthWrite = glass.opacity > 0.85;
  }

  private currentFloor(): number {
    let index = -1;
    let top = -Infinity;
    this.floorGroups.forEach((group, i) => {
      if (!group || group.position.y <= top) return;
      top = group.position.y;
      index = i;
    });
    return index;
  }

  private addMarkers(parent: Group, layout: MazeLayout): void {
    const start = new Mesh(facet(new TorusGeometry(0.26, 0.04, 4, 8)), this.mats.startRingMat);
    start.rotation.x = Math.PI / 2;
    start.position.set(layout.start.x, 0.03, layout.start.z);
    parent.add(start);

    const goal = layout.hatch ?? layout.goal;
    const ring = new Mesh(facet(new TorusGeometry(0.34, 0.045, 4, 8)), this.mats.goalRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(goal.x, 0.045, goal.z);
    ring.renderOrder = 2;
    this.goalRings.push(ring);
    parent.add(ring);

    const gate = new Mesh(this.exitGateGeometry, this.mats.exitGateMat);
    gate.position.set(goal.x, EXIT_GATE_H / 2 + 0.02, goal.z);
    gate.renderOrder = 3;
    this.goalGates.push(gate);
    parent.add(gate);

    const light = new PointLight(this.mats.goalLightColor, 3.2, 4.2, 2);
    light.position.set(goal.x, 0.62, goal.z);
    this.goalLights.push(light);
    parent.add(light);
  }

  private clearMeadow(): void {
    this.fx.clearFireworks();
    this.fx.clearRain();
    this.home.detachMeadowRefs();
    this.gallery.clear();
  }

  private fit(): void {
    this.placeCamera();
  }

  private beginMeadowCamera(): void {
    this.meadowCamFromPos.copy(this.camera.position);
    this.meadowCamFromLook.set(0, this.focusY, 0).applyQuaternion(this.board.quaternion);
    this.meadowCamLive = true;
    this.meadowCamT = this.reduceMotion ? 1 : 0;
    // Meadow sits at -MEADOW_DROP; stretch the shadow volume to match home backdrop.
    this.key.shadow.camera.near = 0.5;
    this.key.shadow.camera.far = 120;
    this.key.shadow.bias = -0.0002;
    this.key.shadow.normalBias = 0.02;
    // Let the key light dominate so cast shadows read on the big meadow pads.
    this.hemiLight.intensity = 0.42;
    this.ambientLight.intensity = 0.14;
    this.key.intensity = 1.75;
    this.restCamera();
  }

  private tickMeadowCamera(dt: number): void {
    if (!this.meadowCamLive || this.meadowCamT >= 1) return;
    if (this.reduceMotion) {
      this.meadowCamT = 1;
      return;
    }
    this.meadowCamT = Math.min(1, this.meadowCamT + dt / this.meadowCamSecs);
  }

  private placeCamera(): void {
    if (this.enterCtl.state) {
      this.placeEnterPlayCamera();
      return;
    }
    if (!this.tower) return;
    if (this.home.active) {
      this.placeHomeCamera();
      return;
    }
    if (this.escaped && this.meadowCamLive) {
      this.placeMeadowCamera();
      return;
    }
    this.computePlayCamera(this.enterCtl.eye, this.enterCtl.look);
    this.camera.position.copy(this.enterCtl.eye);
    this.camera.lookAt(this.enterCtl.look);

    const low = this.escaped ? 0 : this.lowest();
    const span = Math.max(this.tower.width, this.tower.depth) + Math.abs(low) * 0.28;
    const range = span * 0.78 + Math.abs(low) * 0.2;
    const shadow = this.key.shadow.camera as OrthographicCamera;
    shadow.left = -range;
    shadow.right = range;
    shadow.top = range;
    shadow.bottom = -range;
    shadow.updateProjectionMatrix();
    // Snap the shadow frustum to texel centers so BasicShadowMap does not swim while panning.
    const look = this.enterCtl.look;
    const texel = (range * 2) / this.key.shadow.mapSize.x;
    this.key.target.position.set(
      Math.round(look.x / texel) * texel,
      Math.round(look.y / texel) * texel,
      Math.round(look.z / texel) * texel,
    );
  }

  /** Play-orbit eye/look for the current tower (includes board rise offset). */
  private computePlayCamera(outEye: Vector3, outLook: Vector3): void {
    computePlayOrbitCamera(outEye, outLook, {
      tower: this.tower,
      floorIndex: this.currentFloor(),
      floorWidth: this.camWidth > 0 ? this.camWidth : undefined,
      floorDepth: this.camDepth > 0 ? this.camDepth : undefined,
      focusX: this.focusX,
      focusY: this.focusY,
      focusZ: this.focusZ,
      board: this.board,
      lowest: this.lowest(),
      escaped: this.escaped,
      aspect: this.aspect,
      settings: this.settings,
      angleDeg: shownPlayAngle(this.settings, this.playGlance.glanceDAngle),
      orbitDeg: shownPlayOrbit(this.settings, this.playGlance.glanceDOrbit),
      fovDeg: this.enterCtl.state?.toFov ?? this.camera.fov,
      fallbackEye: this.camera.position,
    });
  }

  private placeEnterPlayCamera(): void {
    if (!this.enterCtl.state) return;
    const ctl = this.enterCtl;
    ctl.place();
    this.meadowCamEye.copy(ctl.eye);
    this.meadowCamLook.copy(ctl.look);

    const tower = this.tower;
    const span = tower ? Math.max(tower.width, tower.depth) : HOME_BACKDROP_SPAN;
    const range = Math.max(span * 2.2, HOME_TOWER_H * 0.55) * 0.9;
    const shadow = this.key.shadow.camera as OrthographicCamera;
    shadow.left = -range;
    shadow.right = range;
    shadow.top = range;
    shadow.bottom = -range;
    shadow.updateProjectionMatrix();
    this.key.target.position.copy(ctl.look);
  }

  private placeHomeCamera(): void {
    const tower = this.tower;
    if (!tower) return;
    const meadowY = this.gallery.meadow?.position.y ?? defaultMeadowY();
    placeHomeBackdropCamera(this.meadowCamEye, this.meadowCamLook, {
      homeViewEye: this.home.viewEye,
      homeViewLook: this.home.viewLook,
      meadowCamEye: this.meadowCamEye,
      meadowCamLook: this.meadowCamLook,
    }, {
      tower,
      meadowY,
      homeOrbit: this.home.orbit,
      glance: this.playGlance,
      homeView: this.home.view,
      homeViewBlend: this.home.viewBlend,
      homeViewFromEye: this.home.viewFromEye,
      homeViewFromLook: this.home.viewFromLook,
      boardQuat: this.board.quaternion,
      homeArriveT: this.home.arriveT,
      freeIsland: this.home.freeIslandAt,
    });

    this.camera.position.copy(this.meadowCamEye);
    this.camera.lookAt(this.meadowCamLook);

    const range = Math.max(tower.width * 2.8, HOME_TOWER_H) * 0.9;
    const shadow = this.key.shadow.camera as OrthographicCamera;
    shadow.left = -range;
    shadow.right = range;
    shadow.top = range;
    shadow.bottom = -range;
    shadow.updateProjectionMatrix();
    this.key.target.position.copy(this.meadowCamLook);
  }

  private placeMeadowCamera(): void {
    const tower = this.tower;
    if (!tower) return;
    const meadowY = this.gallery.meadow?.position.y ?? defaultMeadowY();
    placeMeadowWinCamera(
      this.camera.position,
      this.meadowCamLookBlend,
      {
        meadowCamEye: this.meadowCamEye,
        meadowCamLook: this.meadowCamLook,
        meadowCamLookBlend: this.meadowCamLookBlend,
      },
      {
        tower,
        meadowY,
        glance: this.playGlance,
        meadowCamT: this.meadowCamT,
        meadowCamFromPos: this.meadowCamFromPos,
        meadowCamFromLook: this.meadowCamFromLook,
        boardQuat: this.board.quaternion,
        spanMult: MEADOW_SPAN_MULT,
      },
    );
    this.camera.lookAt(this.meadowCamLookBlend);

    const span = Math.max(tower.width, tower.depth) * MEADOW_SPAN_MULT;
    const range = span * 1.05;
    const look = this.meadowCamLookBlend;
    // Keep the key light above the meadow so casters stay inside the shadow frustum.
    this.key.position.set(look.x + span * 0.55, look.y + span * 0.95, look.z + span * 0.7);
    const shadow = this.key.shadow.camera as OrthographicCamera;
    shadow.left = -range;
    shadow.right = range;
    shadow.top = range;
    shadow.bottom = -range;
    shadow.updateProjectionMatrix();
    this.key.target.position.copy(look);
  }

  private addTileMarks(parent: Group, layout: MazeLayout): void {
    for (const warp of layout.warps) {
      const tone = warp.pair % WARP_COLOR_COUNT;
      const mat = this.mats.warpMats[tone];
      const gateMat = this.mats.warpGateMats[tone];
      if (!mat || !gateMat) continue;
      const spin = new Group();
      spin.position.set(warp.x, 0, warp.z);
      const ring = new Mesh(facet(new TorusGeometry(0.32, 0.045, 4, 8)), mat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.034;
      ring.renderOrder = 2;
      const disc = new Mesh(new CircleGeometry(0.12, 6), mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.022;
      disc.renderOrder = 2;
      const gate = new Mesh(this.warpGateGeometry, gateMat);
      gate.position.y = WARP_GATE_H / 2 + 0.02;
      gate.renderOrder = 3;
      spin.add(ring, disc, gate);
      this.warpSpins.push(spin);
      parent.add(spin);
    }

    for (const plate of layout.switches) {
      const tone = plate.tone % SWITCH_COLOR_COUNT;
      const cubeMat = this.mats.switchCubeMats[tone];
      if (!cubeMat) continue;
      const group = new Group();
      group.position.set(plate.x, 0, plate.z);
      const cube = new Mesh(this.switchCubeGeometry, cubeMat);
      cube.position.y = SWITCH_CUBE * 0.5 + 0.06;
      cube.renderOrder = 3;
      cube.userData.gate = plate.gate ?? "";
      cube.userData.shattered = false;
      cube.userData.tone = tone;
      group.add(cube);
      this.switchSpins.push(cube);
      parent.add(group);
    }
  }

  private addVoidFloor(parent: Group, piece: Piece): void {
    const mesh = new Mesh(new BoxGeometry(piece.hx * 2, piece.hy * 2, piece.hz * 2), this.voidStarMat);
    mesh.position.set(piece.x, piece.y, piece.z);
    mesh.userData.pieceKind = "void";
    mesh.renderOrder = -1;
    parent.add(mesh);
  }

  private syncVoidStars(time: number): void {
    this.camera.getWorldDirection(this.voidCamDir);
    this.voidStarMat.uniforms.uCamDir.value.copy(this.voidCamDir);
    this.voidStarMat.uniforms.uTime.value = this.reduceMotion ? 0 : time;
  }

  private addLoose(parent: Group, piece: Piece, theme: FloorThemeId = DEFAULT_FLOOR_THEME): void {
    const geo = new BoxGeometry(piece.hx * 2, piece.hy * 2, piece.hz * 2);
    const surfaces = this.mats.themeSurfaces.get(theme);
    const shared = this.surfaceMaterial(piece.kind, surfaces);
    const material = piece.oneWay
      ? this.gateWallMaterials(piece.oneWay)
      : piece.gate
        ? this.switchGateWallMaterial(piece.tone ?? 0)
        : piece.kind === "crumble" || piece.kind === "wall"
          ? shared.clone()
          : shared;
    const mesh = new Mesh(geo, material);
    mesh.position.set(piece.x, piece.y, piece.z);
    mesh.castShadow = piece.kind === "wall";
    mesh.receiveShadow = false;
    mesh.userData.restX = piece.x;
    mesh.userData.restY = piece.y;
    mesh.userData.restZ = piece.z;
    if (piece.kind === "crumble") {
      mesh.userData.owned = true;
      mesh.userData.cell = piece.cell ?? "";
      if (material instanceof MeshToonMaterial) {
        material.transparent = true;
        material.opacity = 0;
        material.depthWrite = false;
      }
      const chunkMat = shared.clone();
      mesh.userData.chunkMat = chunkMat;
      const slab = new Mesh(new BoxGeometry(piece.hx * 2, piece.hy * 2, piece.hz * 2), chunkMat);
      slab.castShadow = true;
      slab.receiveShadow = true;
      mesh.add(slab);
      mesh.userData.slab = slab;
      mesh.userData.chunks = crumbleChunks(mesh, piece, chunkMat);
      mesh.userData.apart = 0;
      mesh.userData.dustAt = 0;
      mesh.userData.burst = false;
      const well = makeCrumbleWell(
        piece,
        this.mats.materials.pit,
        this.mats.materials.lip,
        this.voidStarMat,
      );
      well.visible = false;
      mesh.add(well);
      mesh.userData.well = well;
      this.crumbleMeshes.push(mesh);
    }
    if (piece.kind === "wall") {
      mesh.userData.owned = true;
      this.trackGhostWall(mesh);
    }
    if (piece.gate) {
      mesh.userData.gate = piece.gate;
      mesh.userData.ownedMats = true;
      this.gateMeshes.push(mesh);
    }
    if (piece.oneWay) {
      mesh.userData.oneWay = piece.oneWay;
      mesh.userData.ownedMats = true;
      this.addGateSigns(mesh, piece);
      this.oneWayMeshes.push(mesh);
    }
    if (piece.wall) {
      mesh.userData.wall = piece.wall;
      mesh.userData.piece = piece;
      mesh.userData.shattered = false;
      this.smashWalls.push(mesh);
    }
    parent.add(mesh);
  }

  private trackGhostWall(mesh: Mesh): void {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.userData.baseEmissives = mats.map((mat) => {
      if (!(mat instanceof MeshToonMaterial)) return { hex: 0, intensity: 0 };
      return { hex: mat.emissive.getHex(), intensity: mat.emissiveIntensity };
    });
    const first = mats[0];
    if (first instanceof MeshToonMaterial) {
      mesh.userData.baseEmissive = first.emissive.getHex();
      mesh.userData.baseEmissiveIntensity = first.emissiveIntensity;
    }
    this.ghostWalls.push(mesh);
  }

  /** Box face order: +x, -x, +y, -y, +z, -z — green on entry, red on blocked; top matches editor. */
  private gateWallMaterials(dir: NonNullable<Piece["oneWay"]>): MeshToonMaterial[] {
    const ok = this.mats.gateOkWallMat.clone();
    const no = this.mats.gateNoWallMat.clone();
    const edge = this.mats.gateEdgeWallMat.clone();
    const top = this.gateTopMaterial(dir);
    if (dir === "e") return [no, ok, top, edge, edge, edge];
    if (dir === "w") return [ok, no, top, edge, edge, edge];
    if (dir === "s") return [edge, edge, top, edge, no, ok];
    return [edge, edge, top, edge, ok, no];
  }

  /** Half green / half red on +y, same split as the editor wall preview. */
  private gateTopMaterial(dir: NonNullable<Piece["oneWay"]>): MeshToonMaterial {
    const mat = toon("#ffffff", "#ffffff", 0.22);
    mat.map = this.mats.gateTopTextures[dir];
    return mat;
  }

  /** Full wall painted with the linked switch colour so the barrier is obvious. */
  private switchGateWallMaterial(tone: number): MeshToonMaterial {
    const color = token(`--maze-switch-${tone % SWITCH_COLOR_COUNT}`);
    return toon(color, color, 0.45);
  }

  /** Green tick on entry, red bang on blocked. */
  private addGateSigns(mesh: Mesh, piece: Piece): void {
    if (!piece.oneWay) return;
    const allow = new Mesh(this.gateSignGeometry, this.mats.gateAllowMat);
    const deny = new Mesh(this.gateSignGeometry, this.mats.gateDenyMat);
    const size = 0.3;
    const pad = 0.018;
    allow.scale.setScalar(size);
    deny.scale.setScalar(size);
    allow.renderOrder = 3;
    deny.renderOrder = 3;
    if (piece.oneWay === "e") {
      allow.position.set(-(piece.hx + pad), 0.02, 0);
      allow.rotation.y = -Math.PI / 2;
      deny.position.set(piece.hx + pad, 0.02, 0);
      deny.rotation.y = Math.PI / 2;
    } else if (piece.oneWay === "w") {
      allow.position.set(piece.hx + pad, 0.02, 0);
      allow.rotation.y = Math.PI / 2;
      deny.position.set(-(piece.hx + pad), 0.02, 0);
      deny.rotation.y = -Math.PI / 2;
    } else if (piece.oneWay === "s") {
      allow.position.set(0, 0.02, -(piece.hz + pad));
      allow.rotation.y = Math.PI;
      deny.position.set(0, 0.02, piece.hz + pad);
      deny.rotation.y = 0;
    } else {
      allow.position.set(0, 0.02, piece.hz + pad);
      allow.rotation.y = 0;
      deny.position.set(0, 0.02, -(piece.hz + pad));
      deny.rotation.y = Math.PI;
    }

    mesh.add(allow, deny);
  }

  /** Interior walls go soft and pulse while the ghost power-up is active. */
  private syncGhostWalls(pose: Pose, time: number): void {
    const on = pose.ghostPower > 0;
    if (!on && !this.ghostWallsLit) return;
    const active = this.floorGroups[this.currentFloor()];
    const hurry = on && pose.ghostPower < 0.28;
    const wave = this.reduceMotion
      ? 0.55
      : 0.5 + 0.5 * Math.sin(time * (hurry ? 9 : 4.2));
    const opacity = on ? 0.16 + 0.22 * wave : 1;
    const glow = on ? 0.2 + 0.45 * wave : 0;
    for (let i = this.ghostWalls.length - 1; i >= 0; i -= 1) {
      const mesh = this.ghostWalls[i];
      if (!mesh?.parent) {
        this.ghostWalls.splice(i, 1);
        continue;
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const bases = (mesh.userData.baseEmissives as { hex: number; intensity: number }[] | undefined)
        ?? mats.map(() => ({
          hex: (mesh.userData.baseEmissive as number | undefined) ?? 0,
          intensity: (mesh.userData.baseEmissiveIntensity as number | undefined) ?? 0,
        }));
      const live = on && mesh.parent === active && !mesh.userData.shattered;
      let any = false;
      for (let m = 0; m < mats.length; m += 1) {
        const mat = mats[m];
        if (!(mat instanceof MeshToonMaterial)) continue;
        any = true;
        const base = bases[m] ?? { hex: 0, intensity: 0 };
        if (live) {
          mat.transparent = true;
          mat.opacity = opacity;
          mat.depthWrite = false;
          mat.emissive.set(this.ghostAuraColor);
          mat.emissiveIntensity = glow;
          continue;
        }
        if (!mat.transparent && mat.opacity >= 1 && mat.emissiveIntensity === base.intensity) continue;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
        mat.emissive.setHex(base.hex);
        mat.emissiveIntensity = base.intensity;
      }
      if (!any) continue;
    }
    this.ghostWallsLit = on;
  }

  private syncTiles(pose: Pose, time: number): void {
    const fast = pose as PoseWithSets;
    if (this.smashWalls.length > 0) {
      const smashed = fast.smashedSet ?? new Set(pose.smashed);
      for (let i = this.smashWalls.length - 1; i >= 0; i -= 1) {
        const mesh = this.smashWalls[i];
        if (!mesh?.parent) {
          this.smashWalls.splice(i, 1);
          continue;
        }
        const id = mesh.userData.wall as string;
        const gone = smashed.has(id);
        if (gone && !mesh.userData.shattered) {
          mesh.userData.shattered = true;
          mesh.visible = false;
          if (!this.reduceMotion) {
            const piece = mesh.userData.piece as Piece;
            const floorY = (mesh.parent as Group | null)?.position.y ?? 0;
            this.board.updateWorldMatrix(true, true);
            this.fx.spawnWallBurst(piece, floorY, this.board.quaternion, mesh);
          }
        } else if (!gone && mesh.userData.shattered) {
          mesh.userData.shattered = false;
          mesh.visible = true;
          mesh.position.y = mesh.userData.restY as number;
        }
      }
    }

    if (this.gateMeshes.length > 0 || this.switchSpins.length > 0) {
      const open = fast.gatesSet ?? new Set(pose.gates);
      for (let i = this.gateMeshes.length - 1; i >= 0; i -= 1) {
        const mesh = this.gateMeshes[i];
        if (!mesh?.parent) {
          this.gateMeshes.splice(i, 1);
          continue;
        }
        if (mesh.userData.shattered) continue;
        const rest = mesh.userData.restY as number;
        const target = open.has(mesh.userData.gate as string) ? rest - 0.86 : rest;
        const blend = this.reduceMotion ? 1 : 0.22;
        mesh.position.y += (target - mesh.position.y) * blend;
      }

      if (this.switchSpins.length > 0) {
        this.syncSwitchCubes(open);
      }
    }

    if (this.oneWayMeshes.length > 0) {
      const openWays = fast.oneWaysSet ?? new Set(pose.oneWays);
      for (let i = this.oneWayMeshes.length - 1; i >= 0; i -= 1) {
        const mesh = this.oneWayMeshes[i];
        if (!mesh?.parent) {
          this.oneWayMeshes.splice(i, 1);
          continue;
        }
        if (mesh.userData.shattered) continue;
        const rest = mesh.userData.restY as number;
        const id = mesh.userData.wall as string | undefined;
        const target = id && openWays.has(id) ? rest - 0.86 : rest;
        const blend = this.reduceMotion ? 1 : 0.28;
        mesh.position.y += (target - mesh.position.y) * blend;
      }
    }

    if (this.crumbleMeshes.length === 0) return;
    const crumble = fast.crumbleMap ?? new Map(pose.crumbles.map((item) => [item.cell, item]));
    for (let i = this.crumbleMeshes.length - 1; i >= 0; i -= 1) {
      const mesh = this.crumbleMeshes[i];
      if (!mesh?.parent) {
        this.crumbleMeshes.splice(i, 1);
        continue;
      }
      const info = crumble.get(mesh.userData.cell as string);
      const restX = mesh.userData.restX as number;
      const restY = mesh.userData.restY as number;
      const restZ = mesh.userData.restZ as number;
      mesh.visible = true;
      const progress = info?.progress ?? 0;
      const gone = info?.gone === true;
      const wasGone = mesh.userData.wasGone === true;
      const apart = mesh.userData.apart as number;
      const target = gone ? 1 : 0;
      // Snap back when sim restores crumples (e.g. heart loss) — no slow rebuild.
      const next = !gone && wasGone
        ? 0
        : this.reduceMotion
          ? target
          : apart + (target - apart) * 0.18;
      mesh.userData.apart = next;
      mesh.userData.wasGone = gone;
      const warning = progress > 0 && !gone;
      const collapsing = gone || next > 0.02;

      if (warning && !this.reduceMotion) {
        const shake = 0.014 + progress * 0.038;
        mesh.position.x = restX + Math.sin(time * 52) * shake;
        mesh.position.y = restY + Math.sin(time * 61) * shake * 0.4;
        mesh.position.z = restZ + Math.cos(time * 47) * shake;
        const dustAt = mesh.userData.dustAt as number;
        if (time - dustAt > 0.07) {
          mesh.userData.dustAt = time;
          const puffs = 1 + Math.floor(progress * 3);
          this.fx.spawnCrumbleDust(mesh, this.board.quaternion, puffs, false);
        }
      } else {
        mesh.position.set(restX, restY, restZ);
      }

      if (gone && !mesh.userData.burst && !this.reduceMotion) {
        mesh.userData.burst = true;
        this.board.updateWorldMatrix(true, true);
        this.fx.spawnCrumbleDust(mesh, this.board.quaternion, 14, true);
      }
      if (!gone) mesh.userData.burst = false;

      const slab = mesh.userData.slab as Mesh | undefined;
      if (slab) {
        slab.visible = !collapsing;
        if (warning && !this.reduceMotion) {
          const tip = progress * 0.05;
          slab.rotation.x = Math.sin(time * 41) * tip;
          slab.rotation.z = Math.cos(time * 33) * tip;
          slab.rotation.y = Math.sin(time * 27) * tip * 0.8;
        } else {
          slab.rotation.set(0, 0, 0);
        }
      }
      const chunks = mesh.userData.chunks as Mesh[];
      for (const chunk of chunks) {
        const dx = chunk.userData.dirX as number;
        const dz = chunk.userData.dirZ as number;
        const tilt = chunk.userData.tilt as number;
        const spread = next * 0.22;
        const sink = next * next * 1.05;
        chunk.position.x = (chunk.userData.restX as number) + dx * spread;
        chunk.position.z = (chunk.userData.restZ as number) + dz * spread;
        chunk.position.y = -sink;
        const spin = this.reduceMotion ? 0 : next * 1.8 * tilt;
        chunk.rotation.x = dz * spin * 0.4;
        chunk.rotation.z = -dx * spin * 0.4;
        chunk.rotation.y = this.reduceMotion ? 0 : Math.sin(time * 2.4 + tilt) * next * 0.6;
        chunk.visible = collapsing && next < 0.94;
      }
      const well = mesh.userData.well as Group | undefined;
      if (well) well.visible = gone || next > 0.55;
    }
  }

  private disposeGenerated(child: object): void {
    if (!(child instanceof Mesh)) return;
    if (this.fx.ownsMesh(child)) return;
    const shared =
      child.geometry === this.gateSignGeometry
      || this.pickups.ownsGeometry(child.geometry)
      || this.fx.ownsGeometry(child.geometry)
      || child.geometry === this.switchCubeGeometry
      || child.geometry === this.warpGateGeometry
      || child.geometry === this.exitGateGeometry;
    if (this.mats.switchCubeMats.includes(child.material as MeshToonMaterial)) {
      return;
    }
    if (
      child.material === this.mats.gateAllowMat
      || child.material === this.mats.gateDenyMat
    ) {
      return;
    }
    if (!shared) child.geometry.dispose();
    if (child.userData.chunkMat instanceof MeshToonMaterial) child.userData.chunkMat.dispose();
    if (child.userData.owned === true || child.userData.ownedMats === true) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (
          mat instanceof MeshToonMaterial
          || mat instanceof MeshStandardMaterial
          || mat instanceof MeshBasicMaterial
          || mat instanceof ShaderMaterial
        ) {
          if (child.userData.ownedTex instanceof CanvasTexture) {
            child.userData.ownedTex.dispose();
            child.userData.ownedTex = null;
          }
          mat.dispose();
        }
      }
    }
    if (
      child.material instanceof MeshBasicMaterial
      && this.fx.ownsGeometry(child.geometry)
    ) {
      child.material.dispose();
    }
  }

  private clearGenerated(): void {
    this.fx.clearSparks();
    this.fx.clearFireworks();
    this.fx.clearRain();
    const gone = this.board.children.filter((child) => child.userData.generated === true);
    for (const obj of gone) {
      this.board.remove(obj);
      obj.traverse((child) => this.disposeGenerated(child));
    }
    this.goalRings.length = 0;
    this.goalGates.length = 0;
    this.goalLights.length = 0;
    this.exitBreached = false;
    this.gallery.meadow = null;
    this.pickups.clear();
    this.warpSpins.length = 0;
    this.switchSpins.length = 0;
    this.gateMeshes.length = 0;
    this.oneWayMeshes.length = 0;
    this.smashWalls.length = 0;
    this.ghostWalls.length = 0;
    this.ghostWallsLit = false;
    this.crumbleMeshes.length = 0;
  }

  private syncHoverAura(pose: Pose, time: number): void {
    const power = Math.max(pose.hoverPower, pose.ghostPower);
    const on = power > 0;
    this.ballAura.visible = on;
    if (!on) return;
    this.ballAuraMat.color.set(pose.ghostPower > pose.hoverPower ? this.ghostAuraColor : this.hoverAuraColor);
    const hurry = power < 0.28;
    const pulse = this.reduceMotion
      ? 0.3
      : 0.22 + (0.14 + (hurry ? 0.1 : 0)) * (0.5 + 0.5 * Math.sin(time * (hurry ? 10 : 4.5)));
    this.ballAuraMat.opacity = pulse;
    const swell = this.reduceMotion ? 1 : 1 + 0.06 * Math.sin(time * (hurry ? 9 : 3.6));
    this.ballAura.scale.setScalar(swell);
  }

  private syncStarBall(pose: Pose, time: number): void {
    if (pose.starPower <= 0) {
      if (!this.starFlashing) return;
      this.starFlashing = false;
      this.paintBallColor(this.ballBaseColor, this.bandBaseColor);
      return;
    }
    this.starFlashing = true;
    if (this.reduceMotion) {
      this.paintBallColor(this.mats.starFlashColors[0] ?? this.ballBaseColor, "#ffffff");
      return;
    }
    const hurry = pose.starPower < 0.28;
    const rate = hurry ? 16 : 8;
    const colors = this.mats.starFlashColors;
    const index = Math.floor(time * rate) % colors.length;
    const hex = colors[index] ?? this.ballBaseColor;
    this.paintBallColor(hex, "#ffffff");
  }

  private paintBallColor(body: string, band: string): void {
    this.ballToonMat.color.set(body);
    this.ballSmoothMat.color.set(body);
    this.bandPixelMat.color.set(band);
    this.bandSmoothMat.color.set(band);
  }

  private tickAim(dt: number): void {
    this.aimInv.copy(this.board.quaternion).invert();
    this.aimLocal.copy(this.ball.position).applyQuaternion(this.aimInv);
    const localY = this.aimLocal.y;
    const floor = this.escaped ? (this.gallery.meadow?.position.y ?? localY) : this.lowest();
    const rest = this.escaped ? floor : floor * 0.28;
    const targetY = this.escaped
      ? localY
      : Math.min(rest, Math.max(localY, floor));

    const tower = this.tower;
    const active = activeFloorSize(tower, this.currentFloor());
    const boardSpan = Math.max(active.width, active.depth);
    const viewSpan = playViewSpan(boardSpan);
    const follow = tower
      ? clampPlayFollowFocus(
        this.aimLocal.x,
        this.aimLocal.z,
        active.width,
        active.depth,
        viewSpan,
      )
      : { x: 0, z: 0 };

    if (this.followSnap || this.reduceMotion || this.camWidth <= 0 || this.camDepth <= 0) {
      this.focusX = follow.x;
      this.focusY = targetY;
      this.focusZ = follow.z;
      this.camWidth = active.width;
      this.camDepth = active.depth;
      this.followSnap = false;
      return;
    }
    const blend = 1 - Math.exp(-7 * dt);
    this.focusX += (follow.x - this.focusX) * blend;
    this.focusY += (targetY - this.focusY) * blend;
    this.focusZ += (follow.z - this.focusZ) * blend;
    this.camWidth += (active.width - this.camWidth) * blend;
    this.camDepth += (active.depth - this.camDepth) * blend;
  }

  private lowest(): number {
    let low = 0;
    for (const group of this.floorGroups) {
      if (group) low = Math.min(low, group.position.y);
    }
    return low;
  }

  private setGoalLightsVisible(visible: boolean): void {
    for (const light of this.goalLights) light.visible = visible;
  }

  private clearGoalMarkers(): void {
    for (const ring of this.goalRings) ring.removeFromParent();
    this.goalRings.length = 0;
    for (const gate of this.goalGates) gate.removeFromParent();
    this.goalGates.length = 0;
    for (const light of this.goalLights) {
      light.visible = false;
      light.removeFromParent();
    }
    this.goalLights.length = 0;
  }

  private pruneGoalMarkers(): void {
    for (let i = this.goalRings.length - 1; i >= 0; i -= 1) {
      if (!this.goalRings[i]?.parent) this.goalRings.splice(i, 1);
    }
    for (let i = this.goalGates.length - 1; i >= 0; i -= 1) {
      if (!this.goalGates[i]?.parent) this.goalGates.splice(i, 1);
    }
    for (let i = this.goalLights.length - 1; i >= 0; i -= 1) {
      if (!this.goalLights[i]?.parent) this.goalLights.splice(i, 1);
    }
  }

  private pruneSpins(): void {
    for (let i = this.warpSpins.length - 1; i >= 0; i -= 1) {
      if (!this.warpSpins[i]?.parent) this.warpSpins.splice(i, 1);
    }
  }

}
