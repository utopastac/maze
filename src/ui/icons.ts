import ArrowRightLeft from "lucide/dist/esm/icons/arrow-right-left.mjs";
import Bookmark from "lucide/dist/esm/icons/bookmark.mjs";
import Box from "lucide/dist/esm/icons/box.mjs";
import BrickWall from "lucide/dist/esm/icons/brick-wall.mjs";
import Camera from "lucide/dist/esm/icons/camera.mjs";
import Castle from "lucide/dist/esm/icons/castle.mjs";
import CircleArrowDown from "lucide/dist/esm/icons/circle-arrow-down.mjs";
import Coins from "lucide/dist/esm/icons/coins.mjs";
import Compass from "lucide/dist/esm/icons/compass.mjs";
import FastForward from "lucide/dist/esm/icons/fast-forward.mjs";
import Feather from "lucide/dist/esm/icons/feather.mjs";
import Flag from "lucide/dist/esm/icons/flag.mjs";
import Gauge from "lucide/dist/esm/icons/gauge.mjs";
import Ghost from "lucide/dist/esm/icons/ghost.mjs";
import Heart from "lucide/dist/esm/icons/heart.mjs";
import Hourglass from "lucide/dist/esm/icons/hourglass.mjs";
import House from "lucide/dist/esm/icons/house.mjs";
import Link from "lucide/dist/esm/icons/link.mjs";
import MapPin from "lucide/dist/esm/icons/map-pin.mjs";
import NotebookPen from "lucide/dist/esm/icons/notebook-pen.mjs";
import Pause from "lucide/dist/esm/icons/pause.mjs";
import Save from "lucide/dist/esm/icons/save.mjs";
import Shuffle from "lucide/dist/esm/icons/shuffle.mjs";
import SlidersHorizontal from "lucide/dist/esm/icons/sliders-horizontal.mjs";
import Smartphone from "lucide/dist/esm/icons/smartphone.mjs";
import Snowflake from "lucide/dist/esm/icons/snowflake.mjs";
import ToggleLeft from "lucide/dist/esm/icons/toggle-left.mjs";
import Waypoints from "lucide/dist/esm/icons/waypoints.mjs";

import arrowDownRaw from "./icons/pixel/arrow-down.svg?raw";
import arrowUpRaw from "./icons/pixel/arrow-up.svg?raw";
import chevronDownRaw from "./icons/pixel/chevron-down.svg?raw";
import circleRaw from "./icons/pixel/circle.svg?raw";
import closeRaw from "./icons/pixel/close.svg?raw";
import copyRaw from "./icons/pixel/copy.svg?raw";
import downloadRaw from "./icons/pixel/download.svg?raw";
import eraseRaw from "./icons/pixel/erase.svg?raw";
import gridRaw from "./icons/pixel/grid.svg?raw";
import imageRaw from "./icons/pixel/image.svg?raw";
import keyboardRaw from "./icons/pixel/keyboard.svg?raw";
import minusRaw from "./icons/pixel/minus.svg?raw";
import moveRaw from "./icons/pixel/move.svg?raw";
import pasteRaw from "./icons/pixel/paste.svg?raw";
import pencilRaw from "./icons/pixel/pencil.svg?raw";
import plusRaw from "./icons/pixel/plus.svg?raw";
import rotateRaw from "./icons/pixel/rotate.svg?raw";
import starRaw from "./icons/pixel/star.svg?raw";

const ICON_SIZE = 18;
const STROKE = 1.5;

export type IconName =
  | "level"
  | "reset"
  | "new"
  | "campaign"
  | "home"
  | "levels"
  | "heart"
  | "coin"
  | "star"
  | "wings"
  | "ghost"
  | "motion"
  | "settings"
  | "edit"
  | "author"
  | "move"
  | "erase"
  | "wall"
  | "gate"
  | "pit"
  | "start"
  | "goal"
  | "floor"
  | "boost"
  | "warp"
  | "ice"
  | "crumble"
  | "block"
  | "switch"
  | "hatch"
  | "north"
  | "east"
  | "south"
  | "west"
  | "close"
  | "minus"
  | "plus"
  | "share"
  | "save"
  | "saved"
  | "keyboard"
  | "camera"
  | "gauge"
  | "wins"
  | "copy"
  | "paste"
  | "load"
  | "angleDown"
  | "angleUp"
  | "orbitLeft"
  | "orbitRight"
  | "pause";

/** Icons still on Lucide — draw these in Pixelator next. */
export const ICONS_TO_DRAW: readonly IconName[] = [
  "level",
  "new",
  "campaign",
  "home",
  "heart",
  "coin",
  "wings",
  "ghost",
  "motion",
  "settings",
  "author",
  "wall",
  "gate",
  "start",
  "goal",
  "boost",
  "warp",
  "ice",
  "crumble",
  "block",
  "switch",
  "hatch",
  "share",
  "save",
  "saved",
  "camera",
  "gauge",
  "pause",
] as const;

type PixelDef = { raw: string; transform?: string };

const PIXEL: Partial<Record<IconName, PixelDef>> = {
  close: { raw: closeRaw },
  edit: { raw: pencilRaw },
  erase: { raw: eraseRaw },
  floor: { raw: eraseRaw },
  plus: { raw: plusRaw },
  minus: { raw: minusRaw },
  north: { raw: arrowUpRaw },
  south: { raw: arrowDownRaw },
  east: { raw: arrowUpRaw, transform: "rotate(90 8 8)" },
  west: { raw: arrowUpRaw, transform: "rotate(-90 8 8)" },
  load: { raw: downloadRaw },
  copy: { raw: copyRaw },
  paste: { raw: pasteRaw },
  keyboard: { raw: keyboardRaw },
  star: { raw: starRaw },
  move: { raw: moveRaw },
  wins: { raw: imageRaw },
  levels: { raw: gridRaw },
  reset: { raw: rotateRaw },
  orbitLeft: { raw: rotateRaw },
  orbitRight: { raw: rotateRaw, transform: "scale(-1 1) translate(-16 0)" },
  angleDown: { raw: chevronDownRaw },
  angleUp: { raw: chevronDownRaw, transform: "scale(1 -1) translate(0 -16)" },
  pit: { raw: circleRaw },
};

type LucideIconNode = readonly (readonly [string, Record<string, string | number | undefined>])[];

const NODES: Partial<Record<IconName, LucideIconNode>> = {
  level: Compass,
  new: Shuffle,
  campaign: Castle,
  home: House,
  pause: Pause,
  heart: Heart,
  coin: Coins,
  wings: Feather,
  ghost: Ghost,
  motion: Smartphone,
  settings: SlidersHorizontal,
  camera: Camera,
  gauge: Gauge,
  author: NotebookPen,
  wall: BrickWall,
  gate: ArrowRightLeft,
  start: MapPin,
  goal: Flag,
  boost: FastForward,
  warp: Waypoints,
  ice: Snowflake,
  crumble: Hourglass,
  block: Box,
  switch: ToggleLeft,
  hatch: CircleArrowDown,
  share: Link,
  save: Save,
  saved: Bookmark,
};

const SVG_CACHE = new Map<string, string>();

function escapeAttr(value: string | number): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function serializeNode([tag, attrs]: readonly [string, Record<string, string | number | undefined>]): string {
  let out = `<${tag}`;
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) out += ` ${key}="${escapeAttr(value)}"`;
  }
  return `${out}></${tag}>`;
}

function renderPixel(def: PixelDef, size: number): string {
  const inner = def.raw.replace(/^[\s\S]*?<svg[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
  const body = def.transform ? `<g transform="${def.transform}">${inner}</g>` : inner;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${size}" height="${size}" ` +
    `class="btn-icon pixel-icon" aria-hidden="true">${body}</svg>`
  );
}

function renderLucide(name: IconName, size: number): string {
  const nodes = NODES[name] ?? [];
  const body = nodes.map(serializeNode).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
    `fill="none" stroke="currentColor" stroke-width="${STROKE}" stroke-linecap="round" ` +
    `stroke-linejoin="round" class="btn-icon" aria-hidden="true">${body}</svg>`
  );
}

export function iconSvg(name: IconName, size = ICON_SIZE): string {
  const key = `${name}:${size}`;
  const cached = SVG_CACHE.get(key);
  if (cached !== undefined) return cached;
  const pixel = PIXEL[name];
  const svg = pixel ? renderPixel(pixel, size) : renderLucide(name, size);
  SVG_CACHE.set(key, svg);
  return svg;
}

export function hasPixelIcon(name: IconName): boolean {
  return name in PIXEL;
}

export type CellMarkIcon = "heart" | "coin" | "star" | "wings" | "ghost" | "north" | "east" | "south" | "west";

const PICKUP_MARKS = new Set<CellMarkIcon>(["heart", "coin", "star", "wings", "ghost"]);

/** True when the mark uses a `texture-imports/pickups` PNG (not an SVG). */
export function isPickupMark(kind: CellMarkIcon): boolean {
  return PICKUP_MARKS.has(kind);
}

/** Swap the centered glyph in an editor/preview cell mark slot when the kind changes. */
export function setPickupIcon(pickup: HTMLElement, kind: CellMarkIcon | null): void {
  const next = kind ?? "";
  if (pickup.dataset.icon === next) return;
  pickup.dataset.icon = next;
  // Power-ups are PNG marks via CSS; direction ghosts still inject SVG.
  if (!kind || isPickupMark(kind)) {
    pickup.innerHTML = "";
    return;
  }
  pickup.innerHTML = iconSvg(kind);
}
