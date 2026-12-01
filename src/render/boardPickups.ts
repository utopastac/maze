import {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  type BufferGeometry,
} from "three";
import type { MazeLayout } from "../core/layout.ts";
import type { BoardEffects } from "./boardEffects.ts";
import {
  ghostGeometry,
  glow,
  starGeometry,
  token,
  wingGeometry,
} from "./boardMaterials.ts";
import {
  makeCoinGeo,
  makeCoinMaterial,
  makeHeartGeo,
  makeHeartIcon,
  makeHeartMaterials,
} from "./collectibleMeshes.ts";
import { easeOutCubic } from "./easing.ts";
import type { PickupBit } from "./mazeWorldTypes.ts";

/** Match HUD heart/coin proportions at maze-cell scale. */
const PICKUP_ICON_SCALE = 0.55;

export interface BoardPickupsDeps {
  fx: BoardEffects;
  starFlashColors: readonly string[];
}

/** Owns 3D pickup/power-up meshes, materials, collection pops, and bob/spin animation. */
export class BoardPickups {
  private readonly fx: BoardEffects;
  private readonly starFlashColors: readonly string[];
  private readonly heartGeometry: BufferGeometry;
  private readonly coinGeometry: BufferGeometry;
  private readonly starGeometry: BufferGeometry;
  private readonly wingGeometry: BufferGeometry;
  private readonly ghostGeometry: BufferGeometry;
  private readonly heartBodyMat: MeshStandardMaterial;
  private readonly heartShadeMat: MeshStandardMaterial;
  private readonly coinMat: MeshStandardMaterial;
  private readonly starMat: MeshToonMaterial;
  private readonly wingMat: MeshToonMaterial;
  private readonly ghostMat: MeshToonMaterial;
  private readonly hearts: PickupBit[] = [];
  private readonly coins: PickupBit[] = [];
  private readonly stars: PickupBit[] = [];
  private readonly wings: PickupBit[] = [];
  private readonly ghosts: PickupBit[] = [];

  constructor(deps: BoardPickupsDeps) {
    this.fx = deps.fx;
    this.starFlashColors = deps.starFlashColors;
    this.heartGeometry = makeHeartGeo();
    this.coinGeometry = makeCoinGeo();
    this.starGeometry = starGeometry();
    this.wingGeometry = wingGeometry();
    this.ghostGeometry = ghostGeometry();
    const heartMats = makeHeartMaterials(token("--maze-heart"));
    heartMats.outline.dispose();
    this.heartBodyMat = heartMats.body;
    this.heartShadeMat = heartMats.shade;
    this.coinMat = makeCoinMaterial(token("--maze-coin"), token("--maze-coin-shine"));
    this.starMat = glow(token("--maze-power"));
    this.starMat.emissiveIntensity = 0.95;
    this.wingMat = glow(token("--maze-hover"));
    this.wingMat.emissiveIntensity = 0.85;
    this.ghostMat = glow(token("--maze-ghost"));
    this.ghostMat.emissiveIntensity = 0.8;
  }

  ownsGeometry(geometry: BufferGeometry): boolean {
    return (
      geometry === this.heartGeometry
      || geometry === this.coinGeometry
      || geometry === this.starGeometry
      || geometry === this.wingGeometry
      || geometry === this.ghostGeometry
    );
  }

  addFloorPickups(parent: Group, layout: MazeLayout): void {
    for (const heart of layout.hearts) {
      const icon = makeHeartIcon(
        this.heartGeometry,
        // Same red as the body so spinning sides/back stay uniform (HUD keeps the dark rim).
        this.heartBodyMat,
        this.heartBodyMat,
        this.heartShadeMat,
      );
      icon.scale.setScalar(PICKUP_ICON_SCALE);
      icon.position.set(heart.x, 0.38, heart.z);
      icon.renderOrder = 2;
      for (const child of icon.children) {
        if (!(child instanceof Mesh)) continue;
        child.castShadow = true;
        child.renderOrder = 2;
      }
      const body = icon.children[1];
      parent.add(icon);
      this.hearts.push({
        root: icon,
        visual: body instanceof Mesh ? body : (icon.children[0] as Mesh),
        cell: `${heart.c},${heart.r}`,
        group: parent,
        taken: false,
        age: 0,
        baseY: 0.38,
        kind: "heart",
      });
    }
    for (const coin of layout.coins) {
      const root = new Group();
      root.position.set(coin.x, 0.42, coin.z);
      root.scale.setScalar(PICKUP_ICON_SCALE);
      const visual = new Mesh(this.coinGeometry, this.coinMat);
      // makeCoinGeo already faces ±Z (disc in XY); parent spins around world Y.
      visual.castShadow = true;
      visual.renderOrder = 2;
      root.add(visual);
      parent.add(root);
      this.coins.push({
        root,
        visual,
        cell: `${coin.c},${coin.r}`,
        group: parent,
        taken: false,
        age: 0,
        baseY: 0.42,
        kind: "coin",
      });
    }
    this.addPowerUps(parent, layout);
  }

  restorePowerUps(group: Group, layout: MazeLayout): void {
    this.clearPowerUpsOn(group);
    this.addPowerUps(group, layout);
  }

  collect(
    kind: PickupBit["kind"],
    cell: string,
    activeGroup: Group | null | undefined,
    reduceMotion: boolean,
  ): void {
    const list = this.listFor(kind);
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const bit = list[i];
      if (!bit || bit.taken || bit.cell !== cell || bit.group !== activeGroup) continue;
      if (reduceMotion) {
        this.dropPickup(bit);
        list.splice(i, 1);
        continue;
      }
      bit.taken = true;
      bit.age = 0;
      if (bit.kind === "coin") this.fx.spawnPickupSparks(bit, this.fx.coinSparkColors);
      else if (bit.kind === "star") this.fx.spawnPickupSparks(bit, this.fx.starSparkColors);
      else if (bit.kind === "wings") this.fx.spawnPickupSparks(bit, this.fx.wingSparkColors);
      else if (bit.kind === "ghost") this.fx.spawnPickupSparks(bit, this.fx.ghostSparkColors);
      if (bit.kind === "heart" || bit.kind === "wings") {
        for (const child of bit.root.children) {
          if (!(child instanceof Mesh)) continue;
          const source = child.material;
          if (
            !(source instanceof MeshToonMaterial
              || source instanceof MeshStandardMaterial
              || source instanceof MeshBasicMaterial)
          ) {
            continue;
          }
          const mat = source.clone();
          mat.transparent = true;
          child.material = mat;
          child.userData.owned = true;
          child.userData.baseOpacity = source.opacity;
        }
        continue;
      }
      const source = bit.visual.material;
      if (source instanceof MeshToonMaterial || source instanceof MeshStandardMaterial) {
        const mat = source.clone();
        mat.transparent = true;
        bit.visual.material = mat;
        bit.visual.userData.owned = true;
      }
    }
  }

  tick(time: number, dt: number, reduceMotion: boolean): void {
    this.tickList(this.hearts, time, dt, 1.7, 2.4, reduceMotion);
    this.tickList(this.coins, time, dt, 3.6, 2.8, reduceMotion);
    this.tickList(this.stars, time, dt, 2.8, 3.2, reduceMotion);
    this.tickList(this.wings, time, dt, 2.2, 2.6, reduceMotion);
    this.tickList(this.ghosts, time, dt, 2.4, 2.4, reduceMotion);
  }

  clear(): void {
    this.hearts.length = 0;
    this.coins.length = 0;
    this.stars.length = 0;
    this.wings.length = 0;
    this.ghosts.length = 0;
  }

  private listFor(kind: PickupBit["kind"]): PickupBit[] {
    if (kind === "heart") return this.hearts;
    if (kind === "coin") return this.coins;
    if (kind === "star") return this.stars;
    if (kind === "wings") return this.wings;
    return this.ghosts;
  }

  private addPowerUps(parent: Group, layout: MazeLayout): void {
    for (const star of layout.stars) {
      const mesh = new Mesh(this.starGeometry, this.starMat);
      mesh.position.set(star.x, 0.4, star.z);
      mesh.castShadow = true;
      mesh.renderOrder = 2;
      parent.add(mesh);
      this.stars.push({
        root: mesh,
        visual: mesh,
        cell: `${star.c},${star.r}`,
        group: parent,
        taken: false,
        age: 0,
        baseY: 0.4,
        kind: "star",
      });
    }
    for (const wing of layout.wings) {
      const root = new Group();
      root.position.set(wing.x, 0.4, wing.z);
      const left = new Mesh(this.wingGeometry, this.wingMat);
      const right = new Mesh(this.wingGeometry, this.wingMat);
      left.scale.x = -1;
      left.position.x = -0.02;
      right.position.x = 0.02;
      left.rotation.y = 0.45;
      right.rotation.y = -0.45;
      left.castShadow = true;
      right.castShadow = true;
      left.renderOrder = 2;
      right.renderOrder = 2;
      root.add(left, right);
      parent.add(root);
      this.wings.push({
        root,
        visual: right,
        cell: `${wing.c},${wing.r}`,
        group: parent,
        taken: false,
        age: 0,
        baseY: 0.4,
        kind: "wings",
      });
    }
    for (const ghost of layout.ghosts) {
      const mesh = new Mesh(this.ghostGeometry, this.ghostMat);
      mesh.position.set(ghost.x, 0.4, ghost.z);
      // Tip toward the camera so the eye cutouts read from the usual overhead angle.
      mesh.rotation.x = -0.42;
      mesh.castShadow = true;
      mesh.renderOrder = 2;
      parent.add(mesh);
      this.ghosts.push({
        root: mesh,
        visual: mesh,
        cell: `${ghost.c},${ghost.r}`,
        group: parent,
        taken: false,
        age: 0,
        baseY: 0.4,
        kind: "ghost",
      });
    }
  }

  private clearPowerUpsOn(group: Group): void {
    for (const list of [this.stars, this.wings, this.ghosts]) {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const bit = list[i];
        if (!bit || bit.group !== group) continue;
        this.dropPickup(bit);
        list.splice(i, 1);
      }
    }
  }

  private tickList(
    list: PickupBit[],
    time: number,
    dt: number,
    spin: number,
    bob: number,
    reduceMotion: boolean,
  ): void {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const bit = list[i];
      if (!bit) continue;
      if (!bit.root.parent) {
        list.splice(i, 1);
        continue;
      }
      if (!bit.taken) {
        if (bit.kind === "star" && bit.visual.material instanceof MeshToonMaterial) {
          const colors = this.starFlashColors;
          const hex = colors[Math.floor(time * 8) % colors.length] ?? this.starFlashColors[0]!;
          bit.visual.material.color.set(hex);
          bit.visual.material.emissive.set(hex);
        }
        if (reduceMotion) continue;
        bit.root.rotation.y = time * spin;
        bit.root.position.y = bit.baseY + Math.sin(time * bob + bit.root.position.x) * 0.04;
        if (bit.kind === "wings") {
          const flap = Math.sin(time * 5.5) * 0.28;
          const left = bit.root.children[0];
          const right = bit.root.children[1];
          if (left) left.rotation.z = flap;
          if (right) right.rotation.z = -flap;
        }
        continue;
      }
      bit.age += dt;
      if (bit.kind === "heart") {
        if (this.tickHeartPop(bit, dt)) continue;
        this.dropPickup(bit);
        list.splice(i, 1);
        continue;
      }
      const rise = Math.min(1, bit.age / 0.28);
      bit.root.position.y = bit.baseY + rise * 0.42;
      const baseScale = bit.kind === "coin" ? PICKUP_ICON_SCALE : 1;
      bit.root.scale.setScalar(baseScale * (1 + rise * 0.35));
      bit.root.rotation.y += dt * 6;
      if (bit.kind === "wings") {
        for (const child of bit.root.children) {
          if (!(child instanceof Mesh)) continue;
          const mat = child.material;
          if (mat instanceof MeshToonMaterial || mat instanceof MeshStandardMaterial) mat.opacity = 1 - rise;
        }
      } else {
        const mat = bit.visual.material;
        if (mat instanceof MeshToonMaterial || mat instanceof MeshStandardMaterial) mat.opacity = 1 - rise;
      }
      if (rise < 1) continue;
      this.dropPickup(bit);
      list.splice(i, 1);
    }
  }

  /** Grow, then pop with sparks. Returns true while the pop is still playing. */
  private tickHeartPop(bit: PickupBit, dt: number): boolean {
    const growFor = 0.2;
    const popFor = 0.12;
    bit.root.rotation.y += dt * (bit.age < growFor ? 2.4 : 7);
    if (bit.age <= growFor) {
      const t = easeOutCubic(bit.age / growFor);
      bit.root.scale.setScalar(PICKUP_ICON_SCALE * (1 + t * 0.95));
      bit.root.position.y = bit.baseY + t * 0.1;
      this.setPickupOpacity(bit, 1);
      return true;
    }
    if (bit.age - dt <= growFor) this.fx.spawnPickupSparks(bit, this.fx.heartSparkColors);
    const t = Math.min(1, (bit.age - growFor) / popFor);
    const snap = t * t * (3 - 2 * t);
    bit.root.scale.setScalar(PICKUP_ICON_SCALE * Math.max(0.01, 1.95 * (1 - snap)));
    bit.root.position.y = bit.baseY + 0.1 + snap * 0.06;
    this.setPickupOpacity(bit, 1 - snap);
    return t < 1;
  }

  private setPickupOpacity(bit: PickupBit, opacity: number): void {
    if (bit.kind === "heart" || bit.kind === "wings") {
      for (const child of bit.root.children) {
        if (!(child instanceof Mesh)) continue;
        const mat = child.material;
        if (
          mat instanceof MeshToonMaterial
          || mat instanceof MeshStandardMaterial
          || mat instanceof MeshBasicMaterial
        ) {
          const base = typeof child.userData.baseOpacity === "number" ? child.userData.baseOpacity : 1;
          mat.opacity = base * opacity;
        }
      }
      return;
    }
    const mat = bit.visual.material;
    if (mat instanceof MeshToonMaterial || mat instanceof MeshStandardMaterial) mat.opacity = opacity;
  }

  private dropPickup(bit: PickupBit): void {
    bit.group.remove(bit.root);
    if (bit.kind === "heart" || bit.kind === "wings") {
      for (const child of bit.root.children) {
        if (!(child instanceof Mesh)) continue;
        if (
          child.userData.owned === true
          && (child.material instanceof MeshToonMaterial
            || child.material instanceof MeshStandardMaterial
            || child.material instanceof MeshBasicMaterial)
        ) {
          child.material.dispose();
        }
      }
      return;
    }
    if (
      bit.visual.userData.owned === true
      && (bit.visual.material instanceof MeshToonMaterial || bit.visual.material instanceof MeshStandardMaterial)
    ) {
      bit.visual.material.dispose();
    }
  }
}
