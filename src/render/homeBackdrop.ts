import {
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Vector3,
} from "three";
import { MEADOW_DROP, type TowerLayout } from "../core/layout.ts";
import type { BoardEffects } from "./boardEffects.ts";
import { organicProps } from "./boardMaterials.ts";
import type { EnterPlayKind } from "./enterPlayCamera.ts";
import {
  HOME_ARRIVE_SECS,
  HOME_BACKDROP_SPAN,
  HOME_ISLAND_SPAN_MULT,
  HOME_TOWER_H,
  type HomeViewMode,
} from "./homeEnterConstants.ts";
import { addFreePlayIsland } from "./homeFreeIsland.ts";
import { addHomeOcean, setHomeOceanMood, tickHomeOcean } from "./homeOcean.ts";
import { addCreateIsland, addSavedIsland } from "./homePathIslands.ts";
import { addHomeSkyLogo, tickHomeSkyLogo } from "./homeSkyLogo.ts";
import {
  addBarrenRocks,
  addHomeShacks,
  addOminousTower,
  type HomeTowerContext,
} from "./homeTower.ts";
import { MEADOW_SPAN_MULT } from "./mazeWorldTypes.ts";
import type { VoidSky } from "./voidSky.ts";
import type { WinGalleryScenes } from "./winGalleryScenes.ts";
import type { WorldMaterials } from "./worldMaterials.ts";

export interface HomeBackdropDeps {
  board: Group;
  camera: PerspectiveCamera;
  hemiLight: HemisphereLight;
  ambientLight: AmbientLight;
  keyLight: DirectionalLight;
  voidSky: VoidSky;
  fx: BoardEffects;
  gallery: WinGalleryScenes;
  mats: WorldMaterials;
}

/** Owns the stormy home island backdrop, ocean/sky-logo motion, and lightning bolts. */
export class HomeBackdropController {
  active = false;
  orbit = 0;
  view: HomeViewMode = "menu";
  viewBlend = 1;
  /** 0..1 fly-in from a distant title shot (1 = settled). */
  arriveT = 1;
  readonly viewFromEye = new Vector3();
  readonly viewFromLook = new Vector3();
  readonly viewEye = new Vector3();
  readonly viewLook = new Vector3();
  /** Free-play islet center (meadow-local XZ) for camera framing. */
  readonly freeIslandAt = new Vector3();
  lightningCooldown = 1.2;

  private readonly board: Group;
  private readonly camera: PerspectiveCamera;
  private readonly hemiLight: HemisphereLight;
  private readonly ambientLight: AmbientLight;
  private readonly key: DirectionalLight;
  private readonly voidSky: VoidSky;
  private readonly fx: BoardEffects;
  private readonly gallery: WinGalleryScenes;
  private readonly mats: WorldMaterials;

  private towerFloorMat: MeshToonMaterial | null = null;
  private towerWallMat: MeshToonMaterial | null = null;
  private doorRootGroup: Group | null = null;
  private freeDoorRootGroup: Group | null = null;
  private skyLogo: Group | null = null;
  private ocean: Group | null = null;
  private lightningFlash = 0;
  private lightningLight: PointLight | null = null;
  private lightningBolt: Group | null = null;

  constructor(deps: HomeBackdropDeps) {
    this.board = deps.board;
    this.camera = deps.camera;
    this.hemiLight = deps.hemiLight;
    this.ambientLight = deps.ambientLight;
    this.key = deps.keyLight;
    this.voidSky = deps.voidSky;
    this.fx = deps.fx;
    this.gallery = deps.gallery;
    this.mats = deps.mats;
  }

  doorRoot(kind: EnterPlayKind): Group | null {
    return kind === "free" ? this.freeDoorRootGroup : this.doorRootGroup;
  }

  setOceanMood(t: number): void {
    if (this.ocean) setHomeOceanMood(this.ocean, t);
  }

  buildScene(tower: TowerLayout | null, clearMeadow: () => void): void {
    clearMeadow();
    if (!tower) return;
    // Compact rocky island — ocean fills the horizons beyond the shore.
    const span = Math.max(tower.width, tower.depth) * HOME_ISLAND_SPAN_MULT;
    const group = new Group();
    group.position.y = -MEADOW_DROP;
    group.visible = true;
    group.userData.generated = true;
    this.fx.rainCooldown = 0.01;

    const homeCtx = this.towerContext();
    const freeIsle = addFreePlayIsland(homeCtx, group, span, {
      trunk: this.mats.treeMats.trunk,
      palm: this.mats.palmMat,
      palmLit: this.mats.palmLitMat,
    });
    const createIsle = addCreateIsland(homeCtx, group, span, this.mats.materials.frame);
    const savedIsle = addSavedIsland(homeCtx, group, span, this.mats.groundMats.winNeon);
    this.freeIslandAt.set(freeIsle.x, 0, freeIsle.z);
    this.ocean = addHomeOcean(group, [
      { x: 0, z: 0, r: span * 0.52 },
      { x: freeIsle.x, z: freeIsle.z, r: freeIsle.radius },
      { x: createIsle.x, z: createIsle.z, r: createIsle.radius },
      { x: savedIsle.x, z: savedIsle.z, r: savedIsle.radius },
    ]);

    const pad = new Mesh(new BoxGeometry(span, 0.42, span), this.mats.groundMats.failGroundDark);
    pad.position.y = -0.12;
    pad.receiveShadow = organicProps;
    group.add(pad);

    // Cliff lip so the island reads as rock rising from the sea.
    const cliff = new Mesh(
      new BoxGeometry(span * 1.04, 0.55, span * 1.04),
      this.mats.groundMats.failGroundDark,
    );
    cliff.position.y = -0.28;
    cliff.receiveShadow = organicProps;
    cliff.castShadow = organicProps;
    group.add(cliff);

    const tiles = Math.max(6, Math.round(span / 2.0));
    if (this.mats.failFloorMat.map) {
      this.mats.failFloorMat.map.repeat.set(tiles, tiles);
      this.mats.failFloorMat.map.needsUpdate = true;
    }
    const carpet = new Mesh(new PlaneGeometry(span, span), this.mats.failFloorMat);
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.y = 0.01;
    carpet.receiveShadow = organicProps;
    group.add(carpet);

    addBarrenRocks(homeCtx, group, span);
    // Tower footprint still keyed to the playable tower span, not the island pad.
    const towerSpan = Math.max(tower.width, tower.depth) * MEADOW_SPAN_MULT;
    addOminousTower(homeCtx, group, towerSpan);
    addHomeShacks(homeCtx, group, span, towerSpan * 0.36);
    this.skyLogo = addHomeSkyLogo(group);

    const light = new PointLight("#eef4ff", 0, span * 3.2, 1.6);
    light.position.set(0, 1.5, span * 0.15);
    group.add(light);
    this.lightningLight = light;

    // Soft fill so the tower silhouette stays readable under the storm sky.
    const wash = new PointLight("#8a9bb0", 2.2, span * 1.8, 2);
    wash.position.set(span * 0.22, HOME_TOWER_H * 0.55, span * 0.35);
    group.add(wash);
    const rim = new PointLight("#6a8098", 1.6, span * 1.6, 2);
    rim.position.set(-span * 0.3, HOME_TOWER_H * 0.4, -span * 0.2);
    group.add(rim);

    this.board.add(group);
    this.gallery.meadow = group;
    for (let i = 0; i < 64; i += 1) this.fx.spawnRaindrop(group);
  }

  applyLighting(): void {
    this.hemiLight.intensity = 0.48;
    this.ambientLight.intensity = 0.22;
    this.key.intensity = 0.85;
    this.key.color.set("#b0bec8");
    this.key.position.set(6, HOME_TOWER_H * 0.85, 10);
  }

  restoreLighting(): void {
    this.hemiLight.intensity = 0.7;
    this.ambientLight.intensity = 0.28;
    this.key.intensity = 1.45;
    this.key.color.set("#fff6ea");
    this.key.position.set(4.4, 12.8, 6.2);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.camera.near = 1;
  }

  tickScene(time: number, dt: number, reduceMotion: boolean): void {
    if (!reduceMotion) {
      this.orbit += dt * (this.view === "tower" ? 0.045 : 0.085);
      if (this.viewBlend < 1) {
        this.viewBlend = Math.min(1, this.viewBlend + dt / 2.75);
      }
      if (this.arriveT < 1) {
        this.arriveT = Math.min(1, this.arriveT + dt / HOME_ARRIVE_SECS);
      }
    } else {
      this.viewBlend = 1;
      this.arriveT = 1;
    }
    this.tickLightning(dt, reduceMotion);
    this.fx.tickRain(dt);
    this.tickAmbientProps(time, reduceMotion);
  }

  tickBackdropEffects(time: number, dt: number, reduceMotion: boolean): void {
    this.tickLightning(dt, reduceMotion);
    this.tickAmbientProps(time, reduceMotion);
  }

  tickLightning(dt: number, reduceMotion: boolean): void {
    if (!this.active || reduceMotion) {
      if (this.lightningLight) this.lightningLight.intensity = 0;
      if (this.lightningBolt) this.lightningBolt.visible = false;
      this.setTowerLightningFlash(0);
      return;
    }
    this.lightningCooldown -= dt;
    if (this.lightningFlash > 0) {
      this.lightningFlash -= dt;
      const peak = this.lightningFlash > 0.05;
      const after = this.lightningFlash > 0.02;
      const burst = peak
        ? 28 + Math.random() * 22
        : after
          ? 8 + Math.random() * 10
          : 1.2 + Math.random() * 2.5;
      if (this.lightningLight) this.lightningLight.intensity = burst;
      this.hemiLight.intensity = 0.48 + burst * 0.12;
      this.ambientLight.intensity = 0.22 + burst * 0.07;
      this.key.intensity = 0.85 + burst * 0.08;
      // Tower stack is tall — emissive flash so every floor reads the strike.
      this.setTowerLightningFlash(peak ? 0.85 + Math.random() * 0.35 : after ? 0.35 : 0.08);
      if (this.lightningBolt) this.lightningBolt.visible = peak || after;
      if (this.lightningFlash <= 0) {
        if (this.lightningLight) this.lightningLight.intensity = 0;
        this.dropLightningBolt();
        this.hemiLight.intensity = 0.48;
        this.ambientLight.intensity = 0.22;
        this.key.intensity = 0.85;
        this.setTowerLightningFlash(0);
      }
      return;
    }
    if (this.lightningCooldown > 0) return;
    this.strikeLightning();
    // Frequent double/triple cracks for a violent storm.
    this.lightningCooldown = Math.random() < 0.55
      ? 0.08 + Math.random() * 0.16
      : 0.9 + Math.random() * 2.4;
  }

  suppressLightning(): void {
    this.lightningFlash = 0;
    if (this.lightningLight) this.lightningLight.intensity = 0;
    if (this.lightningBolt) this.lightningBolt.visible = false;
    this.setTowerLightningFlash(0);
  }

  clearLightning(): void {
    this.lightningFlash = 0;
    this.lightningCooldown = 1;
    if (this.lightningLight) {
      this.lightningLight.intensity = 0;
      this.lightningLight = null;
    }
    this.dropLightningBolt();
    this.setTowerLightningFlash(0);
  }

  detachMeadowRefs(): void {
    this.dropLightningBolt();
    this.lightningLight = null;
    this.setTowerLightningFlash(0);
    this.towerFloorMat = null;
    this.towerWallMat = null;
    this.doorRootGroup = null;
    this.freeDoorRootGroup = null;
    this.skyLogo = null;
    this.ocean = null;
  }

  private tickAmbientProps(time: number, reduceMotion: boolean): void {
    if (this.skyLogo) {
      tickHomeSkyLogo(this.skyLogo, this.camera, time, reduceMotion);
    }
    if (this.ocean) {
      tickHomeOcean(this.ocean, time, reduceMotion);
    }
  }

  private towerContext(): HomeTowerContext {
    return {
      groundMats: this.mats.groundMats,
      frameMat: this.mats.materials.frame,
      onFloorMat: (mat) => {
        this.towerFloorMat = mat;
      },
      onWallMat: (mat) => {
        this.towerWallMat = mat;
      },
      onTowerDoorRoot: (root) => {
        this.doorRootGroup = root;
      },
      onFreeDoorRoot: (root) => {
        this.freeDoorRootGroup = root;
      },
      // Create/saved hatches are set dressing for the orbit shot (no enter dive).
      onCreateDoorRoot: () => {},
      onSavedDoorRoot: () => {},
    };
  }

  private setTowerLightningFlash(amount: number): void {
    const a = Math.max(0, amount);
    if (this.towerFloorMat) this.towerFloorMat.emissiveIntensity = a * 0.9;
    if (this.towerWallMat) this.towerWallMat.emissiveIntensity = a;
    this.voidSky.setLightningFlash(a);
  }

  private strikeLightning(): void {
    const meadow = this.gallery.meadow;
    if (!meadow) return;
    this.lightningFlash = 0.16 + Math.random() * 0.12;
    const span = HOME_BACKDROP_SPAN * 4.2;
    const side = Math.random() < 0.5 ? -1 : 1;
    // Strike beside the tower, mid-height so the stack catches the flash.
    const x = side * (span * (0.12 + Math.random() * 0.22));
    const z = span * (0.08 + Math.random() * 0.18) * (Math.random() < 0.5 ? 1 : -0.35);
    if (this.lightningLight) {
      this.lightningLight.position.set(x, HOME_TOWER_H * (0.35 + Math.random() * 0.45), z);
      this.lightningLight.intensity = 36;
      this.lightningLight.distance = Math.max(span * 2.8, HOME_TOWER_H * 2.4);
    }
    if (this.lightningBolt) this.dropLightningBolt();
    const bolt = new Group();
    bolt.userData.generated = true;
    const coreMat = new MeshBasicMaterial({
      color: "#f4f8ff",
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
    });
    const glowMat = new MeshBasicMaterial({
      color: "#9eb8ff",
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      toneMapped: false,
    });
    bolt.userData.boltMat = coreMat;
    bolt.userData.boltGlowMat = glowMat;

    const skyY = HOME_TOWER_H * 2.1 + Math.random() * 2.5;
    const floorY = 0.06;
    this.addLightningFork(bolt, coreMat, glowMat, x, skyY, z, x, floorY, z, 0.11, true);

    // Side branches that peel off mid-fall.
    const branches = 2 + Math.floor(Math.random() * 3);
    for (let b = 0; b < branches; b += 1) {
      const t = 0.25 + Math.random() * 0.45;
      const by = skyY + (floorY - skyY) * t;
      const bx = x + (Math.random() - 0.5) * 0.4;
      const bz = z + (Math.random() - 0.5) * 0.4;
      const endX = bx + side * (1.2 + Math.random() * 2.4);
      const endZ = bz + (Math.random() - 0.5) * 2.2;
      const endY = Math.max(floorY, by - (2.5 + Math.random() * 5.5));
      this.addLightningFork(bolt, coreMat, glowMat, bx, by, bz, endX, endY, endZ, 0.055, false);
    }

    // Ground bloom where the bolt hits the barren floor.
    const bloom = new Mesh(
      new BoxGeometry(0.55 + Math.random() * 0.35, 0.08, 0.55 + Math.random() * 0.35),
      glowMat,
    );
    bloom.position.set(x, 0.08, z);
    bolt.add(bloom);

    meadow.add(bolt);
    this.lightningBolt = bolt;
  }

  private addLightningFork(
    parent: Group,
    coreMat: MeshBasicMaterial,
    glowMat: MeshBasicMaterial,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    thickness: number,
    main: boolean,
  ): void {
    const drop = Math.max(0.5, y0 - y1);
    const segments = main
      ? Math.max(10, Math.round(drop / 1.15))
      : Math.max(4, Math.round(drop / 1.6));
    let cx = x0;
    let cy = y0;
    let cz = z0;
    for (let i = 0; i < segments; i += 1) {
      const t = (i + 1) / segments;
      const remain = segments - i;
      const step = (cy - y1) / remain;
      const len = Math.min(step, 0.7 + Math.random() * 1.35);
      const jag = main ? 0.85 : 1.25;
      const nx = i === segments - 1
        ? x1
        : cx + (x1 - cx) * (1 / remain) + (Math.random() - 0.5) * jag;
      const nz = i === segments - 1
        ? z1
        : cz + (z1 - cz) * (1 / remain) + (Math.random() - 0.5) * jag * 0.85;
      const ny = i === segments - 1 ? y1 : cy - len;
      const dx = nx - cx;
      const dy = ny - cy;
      const dz = nz - cz;
      const segLen = Math.hypot(dx, dy, dz) || 0.01;
      const thick = thickness * (main ? (1.15 - t * 0.35) : 0.7);
      const core = new Mesh(new BoxGeometry(thick, segLen, thick), coreMat);
      const glow = new Mesh(new BoxGeometry(thick * 2.6, segLen * 1.02, thick * 2.6), glowMat);
      const midX = (cx + nx) * 0.5;
      const midY = (cy + ny) * 0.5;
      const midZ = (cz + nz) * 0.5;
      const orient = (mesh: Mesh): void => {
        mesh.position.set(midX, midY, midZ);
        mesh.quaternion.setFromUnitVectors(
          new Vector3(0, 1, 0),
          new Vector3(dx / segLen, dy / segLen, dz / segLen),
        );
        parent.add(mesh);
      };
      orient(glow);
      orient(core);
      cx = nx;
      cy = ny;
      cz = nz;
    }
  }

  private dropLightningBolt(): void {
    const bolt = this.lightningBolt;
    if (!bolt) return;
    this.gallery.meadow?.remove(bolt);
    const mat = bolt.userData.boltMat;
    const glow = bolt.userData.boltGlowMat;
    bolt.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      child.geometry.dispose();
    });
    if (mat instanceof MeshBasicMaterial) mat.dispose();
    if (glow instanceof MeshBasicMaterial) glow.dispose();
    this.lightningBolt = null;
  }
}
