/** Play-board tile maps loaded from `texture-imports/` (PNG). */

import {
  ClampToEdgeWrapping,
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from "three";
import { SWITCH_COLOR_COUNT, WARP_COLOR_COUNT } from "../core/maze.ts";
import {
  FLOOR_THEMES,
  type FloorThemeId,
} from "../core/theme.ts";
import crumbleUrl from "../../texture-imports/crumble.png";
import blockUrl from "../../texture-imports/tiles/block.png";
import boostUrl from "../../texture-imports/tiles/boost.png";
import goalUrl from "../../texture-imports/tiles/goal.png";
import iceUrl from "../../texture-imports/tiles/ice.png";
import pitUrl from "../../texture-imports/tiles/pit.png";
import startUrl from "../../texture-imports/tiles/start.png";
import switchUrl from "../../texture-imports/tiles/switch.png";
import switch0Url from "../../texture-imports/tiles/switch-0.png";
import switch1Url from "../../texture-imports/tiles/switch-1.png";
import switch2Url from "../../texture-imports/tiles/switch-2.png";
import switch3Url from "../../texture-imports/tiles/switch-3.png";
import switch4Url from "../../texture-imports/tiles/switch-4.png";
import switch5Url from "../../texture-imports/tiles/switch-5.png";
import warpUrl from "../../texture-imports/tiles/warp.png";
import warp0Url from "../../texture-imports/tiles/warp-0.png";
import warp1Url from "../../texture-imports/tiles/warp-1.png";
import warp2Url from "../../texture-imports/tiles/warp-2.png";
import warp3Url from "../../texture-imports/tiles/warp-3.png";
import warp4Url from "../../texture-imports/tiles/warp-4.png";
import warp5Url from "../../texture-imports/tiles/warp-5.png";
import castleFloorUrl from "../../texture-imports/themes/castle-floor.png";
import castleWallUrl from "../../texture-imports/themes/castle-wall.png";
import desertFloorUrl from "../../texture-imports/themes/desert-floor.png";
import desertWallUrl from "../../texture-imports/themes/desert-wall.png";
import futuristicFloorUrl from "../../texture-imports/themes/futuristic-floor.png";
import futuristicWallUrl from "../../texture-imports/themes/futuristic-wall.png";
import officeFloorUrl from "../../texture-imports/themes/office-floor.png";
import officeWallUrl from "../../texture-imports/themes/office-wall.png";
import suburbiaFloorUrl from "../../texture-imports/themes/suburbia-floor.png";
import suburbiaWallUrl from "../../texture-imports/themes/suburbia-wall.png";
import tombFloorUrl from "../../texture-imports/themes/tomb-floor.png";
import tombWallUrl from "../../texture-imports/themes/tomb-wall.png";
import coinPickupUrl from "../../texture-imports/pickups/coin.png";
import ghostPickupUrl from "../../texture-imports/pickups/ghost.png";
import heartPickupUrl from "../../texture-imports/pickups/heart.png";
import starPickupUrl from "../../texture-imports/pickups/star.png";
import wingsPickupUrl from "../../texture-imports/pickups/wings.png";

export const SPECIAL_TILES = ["boost", "warp", "ice", "switch", "goal"] as const;
export type SpecialTileId = (typeof SPECIAL_TILES)[number];

/** Extra board PNGs for 2D editor / thumbnails (not loaded as Three maps yet). */
export const PREVIEW_TILES = ["pit", "start", "block"] as const;
export type PreviewTileId = (typeof PREVIEW_TILES)[number];

/** Power-up mark PNGs for editor cells / palette / board previews. */
export const PICKUP_TILES = ["heart", "coin", "star", "wings", "ghost"] as const;
export type PickupTileId = (typeof PICKUP_TILES)[number];

export const WARP_COLOR_TILES = [0, 1, 2, 3, 4, 5] as const;
export type WarpColorTileId = (typeof WARP_COLOR_TILES)[number];

export const SWITCH_COLOR_TILES = [0, 1, 2, 3, 4, 5] as const;
export type SwitchColorTileId = (typeof SWITCH_COLOR_TILES)[number];

if (WARP_COLOR_TILES.length !== WARP_COLOR_COUNT) {
  throw new Error("WARP_COLOR_TILES must match WARP_COLOR_COUNT");
}

if (SWITCH_COLOR_TILES.length !== SWITCH_COLOR_COUNT) {
  throw new Error("SWITCH_COLOR_TILES must match SWITCH_COLOR_COUNT");
}

const THEME_FLOOR_URL: Record<FloorThemeId, string> = {
  futuristic: futuristicFloorUrl,
  desert: desertFloorUrl,
  castle: castleFloorUrl,
  tomb: tombFloorUrl,
  office: officeFloorUrl,
  suburbia: suburbiaFloorUrl,
};

const THEME_WALL_URL: Record<FloorThemeId, string> = {
  futuristic: futuristicWallUrl,
  desert: desertWallUrl,
  castle: castleWallUrl,
  tomb: tombWallUrl,
  office: officeWallUrl,
  suburbia: suburbiaWallUrl,
};

const SPECIAL_URL: Record<SpecialTileId, string> = {
  boost: boostUrl,
  warp: warpUrl,
  ice: iceUrl,
  switch: switchUrl,
  goal: goalUrl,
};

const PREVIEW_URL: Record<PreviewTileId, string> = {
  pit: pitUrl,
  start: startUrl,
  block: blockUrl,
};

const PICKUP_URL: Record<PickupTileId, string> = {
  heart: heartPickupUrl,
  coin: coinPickupUrl,
  star: starPickupUrl,
  wings: wingsPickupUrl,
  ghost: ghostPickupUrl,
};

const WARP_COLOR_URL: Record<WarpColorTileId, string> = {
  0: warp0Url,
  1: warp1Url,
  2: warp2Url,
  3: warp3Url,
  4: warp4Url,
  5: warp5Url,
};

const SWITCH_COLOR_URL: Record<SwitchColorTileId, string> = {
  0: switch0Url,
  1: switch1Url,
  2: switch2Url,
  3: switch3Url,
  4: switch4Url,
  5: switch5Url,
};

let crumble: Texture | null = null;
const floors = new Map<FloorThemeId, Texture>();
const walls = new Map<FloorThemeId, Texture>();
const specials = new Map<SpecialTileId, Texture>();
const switchColors = new Map<SwitchColorTileId, Texture>();
let loaded = false;

/** Vite URL for 2D editor / thumbnail CSS (`--maze-crumble-tex`). */
export function crumbleTextureUrl(): string {
  return crumbleUrl;
}

/** Vite URL for 2D editor / thumbnail CSS (`--maze-*-tex`). */
export function specialTileTextureUrl(id: SpecialTileId): string {
  return SPECIAL_URL[id];
}

/** Vite URL for 2D-only board tiles (`--maze-*-tex`). */
export function previewTileTextureUrl(id: PreviewTileId): string {
  return PREVIEW_URL[id];
}

/** Vite URL for editor power-up marks (`--maze-*-tex`). */
export function pickupTextureUrl(id: PickupTileId): string {
  return PICKUP_URL[id];
}

/** Vite URL for per-color warp tiles (`--maze-warp-N-tex`). */
export function warpColorTextureUrl(id: WarpColorTileId): string {
  return WARP_COLOR_URL[id];
}

/** Vite URL for per-color switch tiles (`--maze-switch-N-tex`). */
export function switchColorTextureUrl(id: SwitchColorTileId): string {
  return SWITCH_COLOR_URL[id];
}

/** Vite URL for theme floor PNGs (`--theme-*-floor-tex`). */
export function themeFloorTextureUrl(id: FloorThemeId): string {
  return THEME_FLOOR_URL[id];
}

export async function loadTileTextures(): Promise<void> {
  if (loaded) return;
  const loader = new TextureLoader();
  crumble = configureCrumble(await loader.loadAsync(crumbleUrl));
  for (const id of FLOOR_THEMES) {
    floors.set(id, configureTheme(await loader.loadAsync(THEME_FLOOR_URL[id])));
    walls.set(id, configureTheme(await loader.loadAsync(THEME_WALL_URL[id])));
  }
  for (const id of SPECIAL_TILES) {
    specials.set(id, configureSpecial(await loader.loadAsync(SPECIAL_URL[id])));
  }
  for (const id of SWITCH_COLOR_TILES) {
    switchColors.set(id, configureSpecial(await loader.loadAsync(SWITCH_COLOR_URL[id])));
  }
  loaded = true;
}

export function crumbleTexture(): Texture {
  return requireLoaded(crumble, "crumble");
}

export function themeFloorTexture(id: FloorThemeId): Texture {
  return requireLoaded(floors.get(id) ?? null, `${id} floor`);
}

export function themeWallTexture(id: FloorThemeId): Texture {
  return requireLoaded(walls.get(id) ?? null, `${id} wall`);
}

export function specialTileTexture(id: SpecialTileId): Texture {
  return requireLoaded(specials.get(id) ?? null, id);
}

export function switchColorTexture(id: SwitchColorTileId): Texture {
  return requireLoaded(switchColors.get(id) ?? null, `switch-${id}`);
}

function requireLoaded(tex: Texture | null, label: string): Texture {
  if (!tex) throw new Error(`Tile texture not loaded: ${label}`);
  return tex;
}

function configureCrumble(tex: Texture): Texture {
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function configureSpecial(tex: Texture): Texture {
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function configureTheme(tex: Texture): Texture {
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = NearestFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
