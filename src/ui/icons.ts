import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  ArrowUp,
  Bookmark,
  Box,
  BrickWall,
  Camera,
  Castle,
  ChevronDown,
  ChevronUp,
  Circle,
  CircleArrowDown,
  ClipboardCopy,
  ClipboardPaste,
  Coins,
  Compass,
  Download,
  Eraser,
  FastForward,
  Feather,
  Flag,
  Gauge,
  Ghost,
  Heart,
  Home,
  Hourglass,
  Images,
  Keyboard,
  LayoutGrid,
  Link,
  MapPin,
  Minus,
  MousePointer2,
  NotebookPen,
  Pause,
  Pencil,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Snowflake,
  Star,
  ToggleLeft,
  Waypoints,
  X,
  createElement,
  type IconNode,
} from "lucide";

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

const NODES: Record<IconName, IconNode> = {
  level: Compass,
  reset: RotateCcw,
  new: Shuffle,
  campaign: Castle,
  home: Home,
  pause: Pause,
  levels: LayoutGrid,
  heart: Heart,
  coin: Coins,
  star: Star,
  wings: Feather,
  ghost: Ghost,
  motion: Smartphone,
  settings: SlidersHorizontal,
  camera: Camera,
  gauge: Gauge,
  edit: Pencil,
  author: NotebookPen,
  wins: Images,
  move: MousePointer2,
  erase: Eraser,
  wall: BrickWall,
  gate: ArrowRightLeft,
  pit: Circle,
  start: MapPin,
  goal: Flag,
  floor: Eraser,
  boost: FastForward,
  warp: Waypoints,
  ice: Snowflake,
  crumble: Hourglass,
  block: Box,
  switch: ToggleLeft,
  hatch: CircleArrowDown,
  north: ArrowUp,
  east: ArrowRight,
  south: ArrowDown,
  west: ArrowLeft,
  close: X,
  minus: Minus,
  plus: Plus,
  share: Link,
  save: Save,
  saved: Bookmark,
  keyboard: Keyboard,
  copy: ClipboardCopy,
  paste: ClipboardPaste,
  load: Download,
  angleDown: ChevronDown,
  angleUp: ChevronUp,
  orbitLeft: RotateCcw,
  orbitRight: RotateCw,
};

function renderPixel(def: PixelDef, size: number): string {
  const inner = def.raw.replace(/^[\s\S]*?<svg[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
  const body = def.transform ? `<g transform="${def.transform}">${inner}</g>` : inner;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${size}" height="${size}" ` +
    `class="btn-icon pixel-icon" aria-hidden="true">${body}</svg>`
  );
}

function renderLucide(name: IconName, size: number): string {
  const el = createElement(NODES[name], {
    width: size,
    height: size,
    "stroke-width": STROKE,
    class: "btn-icon",
    "aria-hidden": "true",
  });
  return el.outerHTML;
}

export function iconSvg(name: IconName, size = ICON_SIZE): string {
  const pixel = PIXEL[name];
  if (pixel) return renderPixel(pixel, size);
  return renderLucide(name, size);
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
