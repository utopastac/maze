/** Installs board-tile PNGs as CSS vars for 2D editor / thumbnails. */

import { FLOOR_THEMES, type FloorThemeId } from "../core/theme.ts";
import {
  crumbleTextureUrl,
  pickupTextureUrl,
  PICKUP_TILES,
  previewTileTextureUrl,
  PREVIEW_TILES,
  specialTileTextureUrl,
  SPECIAL_TILES,
  switchColorTextureUrl,
  SWITCH_COLOR_TILES,
  themeFloorTextureUrl,
  warpColorTextureUrl,
  WARP_COLOR_TILES,
  type PickupTileId,
  type PreviewTileId,
  type SpecialTileId,
  type SwitchColorTileId,
  type WarpColorTileId,
} from "./tileTextures.ts";

const TILE_CSS_VAR: Record<SpecialTileId | PreviewTileId | PickupTileId | "crumble", string> = {
  boost: "--maze-boost-tex",
  warp: "--maze-warp-tex",
  ice: "--maze-ice-tex",
  switch: "--maze-switch-tex",
  goal: "--maze-goal-tex",
  pit: "--maze-pit-tex",
  start: "--maze-start-tex",
  block: "--maze-block-tex",
  heart: "--maze-heart-tex",
  coin: "--maze-coin-tex",
  star: "--maze-star-tex",
  wings: "--maze-wings-tex",
  ghost: "--maze-ghost-tex",
  crumble: "--maze-crumble-tex",
};

function warpColorCssVar(id: WarpColorTileId): string {
  return `--maze-warp-${id}-tex`;
}

function switchColorCssVar(id: SwitchColorTileId): string {
  return `--maze-switch-${id}-tex`;
}

function themeFloorCssVar(id: FloorThemeId): string {
  return `--theme-${id}-floor-tex`;
}

/** Sets `--maze-*-tex` / `--theme-*-floor-tex` url() vars once on `:root`. */
export function installTilePreviewCss(): void {
  const root = document.documentElement;
  for (const id of SPECIAL_TILES) {
    const prop = TILE_CSS_VAR[id];
    if (root.style.getPropertyValue(prop)) continue;
    root.style.setProperty(prop, `url("${specialTileTextureUrl(id)}")`);
  }
  for (const id of PREVIEW_TILES) {
    const prop = TILE_CSS_VAR[id];
    if (root.style.getPropertyValue(prop)) continue;
    root.style.setProperty(prop, `url("${previewTileTextureUrl(id)}")`);
  }
  for (const id of PICKUP_TILES) {
    const prop = TILE_CSS_VAR[id];
    if (root.style.getPropertyValue(prop)) continue;
    root.style.setProperty(prop, `url("${pickupTextureUrl(id)}")`);
  }
  for (const id of WARP_COLOR_TILES) {
    const prop = warpColorCssVar(id);
    if (root.style.getPropertyValue(prop)) continue;
    root.style.setProperty(prop, `url("${warpColorTextureUrl(id)}")`);
  }
  for (const id of SWITCH_COLOR_TILES) {
    const prop = switchColorCssVar(id);
    if (root.style.getPropertyValue(prop)) continue;
    root.style.setProperty(prop, `url("${switchColorTextureUrl(id)}")`);
  }
  for (const id of FLOOR_THEMES) {
    const prop = themeFloorCssVar(id);
    if (root.style.getPropertyValue(prop)) continue;
    root.style.setProperty(prop, `url("${themeFloorTextureUrl(id)}")`);
  }
  const crumbleProp = TILE_CSS_VAR.crumble;
  if (!root.style.getPropertyValue(crumbleProp)) {
    root.style.setProperty(crumbleProp, `url("${crumbleTextureUrl()}")`);
  }
}

/** @deprecated Prefer `installTilePreviewCss`. */
export function installCrumblePreviewCss(): void {
  installTilePreviewCss();
}
