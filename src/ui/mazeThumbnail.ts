import { Wall, type Maze } from "../core/maze.ts";
import { FLOOR_THEME_META, parseFloorTheme, type FloorThemeId } from "../core/theme.ts";
import { describeCell, openWarpPairs } from "./mazeCellKind.ts";
import styles from "./mazeThumbnail.module.css";

const CELL_PX = 6;

type ThemePalette = {
  floor: string;
  wall: string;
  pit: string;
  start: string;
  goal: string;
  hatch: string;
  boost: string;
  boostMark: string;
  ice: string;
  crumble: string;
  block: string;
  warp: string;
  warpPairs: readonly string[];
  switchBg: string;
  switchPairs: readonly string[];
};

const THEME_FALLBACKS: Record<FloorThemeId, { floor: string; wall: string }> = {
  futuristic: { floor: "#2a3340", wall: "#6e7f92" },
  desert: { floor: "#d2b48a", wall: "#743c1e" },
  castle: { floor: "#6d6a63", wall: "#8b5a2b" },
  tomb: { floor: "#8b7355", wall: "#c6dbb2" },
  office: { floor: "#5a6570", wall: "#c8ced4" },
  suburbia: { floor: "#5a8f4d", wall: "#e8d9a8" },
};

const WARP_FALLBACKS = ["#e8b22e", "#6aafdf", "#ffbc61", "#c75c29", "#d5dde6", "#f4f1ea"] as const;
const SWITCH_FALLBACKS = ["#3dcf7a", "#6aafdf", "#ffbc61", "#c75c29", "#d5dde6", "#f4f1ea"] as const;

const paletteCache = new Map<FloorThemeId, ThemePalette>();

function readToken(style: CSSStyleDeclaration | null, prop: string, fallback: string): string {
  const value = style?.getPropertyValue(prop).trim();
  return value || fallback;
}

function resolvePalette(theme: FloorThemeId): ThemePalette {
  const cached = paletteCache.get(theme);
  if (cached) return cached;

  const style = typeof getComputedStyle === "function"
    ? getComputedStyle(document.documentElement)
    : null;
  const meta = FLOOR_THEME_META[theme];
  const fallback = THEME_FALLBACKS[theme];

  const palette: ThemePalette = {
    floor: readToken(style, meta.floor, fallback.floor),
    wall: readToken(style, meta.wall, fallback.wall),
    pit: readToken(style, "--maze-pit", "#000000"),
    start: readToken(style, "--maze-start", "#3a4652"),
    goal: readToken(style, "--maze-goal-floor", "#ffd78a"),
    hatch: readToken(style, "--maze-hatch", "#6aafdf"),
    boost: readToken(style, "--maze-boost", "#16384a"),
    boostMark: readToken(style, "--maze-boost-mark", "#6aafdf"),
    ice: readToken(style, "--maze-ice", "#8eacbc"),
    crumble: readToken(style, "--maze-crumble", "#8a7862"),
    block: readToken(style, "--maze-block", "#7a8694"),
    warp: readToken(style, "--maze-warp", "#2a2233"),
    warpPairs: WARP_FALLBACKS.map((hex, index) => readToken(style, `--maze-warp-${index}`, hex)),
    switchBg: readToken(style, "--maze-switch", "#24312b"),
    switchPairs: SWITCH_FALLBACKS.map((hex, index) => readToken(style, `--maze-switch-${index}`, hex)),
  };

  paletteCache.set(theme, palette);
  return palette;
}

export function renderMazeThumbnail(maze: Maze): HTMLElement {
  const theme = parseFloorTheme(maze.theme);
  const frame = document.createElement("span");
  frame.className = styles.frame;
  frame.dataset.theme = theme;
  frame.setAttribute("aria-hidden", "true");

  const canvas = document.createElement("canvas");
  canvas.className = styles.board;
  canvas.width = maze.cols * CELL_PX + 2;
  canvas.height = maze.rows * CELL_PX + 2;
  frame.append(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) return frame;

  const palette = resolvePalette(theme);
  const openPairs = openWarpPairs(maze);
  const showGoal = !maze.hatch;

  ctx.fillStyle = palette.floor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < maze.rows; r += 1) {
    const y = 1 + r * CELL_PX;
    for (let c = 0; c < maze.cols; c += 1) {
      const x = 1 + c * CELL_PX;
      const paint = describeCell(maze, c, r, openPairs, showGoal);
      switch (paint.kind) {
        case "pit":
          ctx.fillStyle = palette.pit;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          break;
        case "start":
          ctx.fillStyle = palette.start;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          break;
        case "goal":
          ctx.fillStyle = palette.goal;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          break;
        case "hatch":
          ctx.fillStyle = palette.goal;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          ctx.fillStyle = palette.hatch;
          ctx.fillRect(x + 2, y + 2, 2, 2);
          break;
        case "boost":
          ctx.fillStyle = palette.boost;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          ctx.fillStyle = palette.boostMark;
          ctx.fillRect(x + 2, y + 2, 2, 2);
          break;
        case "ice":
          ctx.fillStyle = palette.ice;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          break;
        case "crumble":
          ctx.fillStyle = palette.crumble;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          break;
        case "block":
          ctx.fillStyle = palette.block;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          break;
        case "warp":
          if (paint.open) ctx.globalAlpha = 0.62;
          ctx.fillStyle = palette.warp;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          ctx.fillStyle = palette.warpPairs[paint.pair ?? 0] ?? palette.warpPairs[0]!;
          ctx.fillRect(x + 2, y + 2, 2, 2);
          if (paint.open) ctx.globalAlpha = 1;
          break;
        case "switch":
          ctx.fillStyle = palette.switchBg;
          ctx.fillRect(x, y, CELL_PX, CELL_PX);
          ctx.fillStyle = palette.switchPairs[paint.pair ?? 0] ?? palette.switchPairs[0]!;
          ctx.fillRect(x + 2, y + 2, 2, 2);
          break;
        default:
          break;
      }
    }
  }

  ctx.fillStyle = palette.wall;
  for (let r = 0; r < maze.rows; r += 1) {
    const rowY = r * CELL_PX;
    for (let c = 0; c < maze.cols; c += 1) {
      const colX = c * CELL_PX;
      const bits = maze.walls[r]?.[c] ?? 0;
      if ((bits & Wall.north) !== 0) ctx.fillRect(colX, rowY, CELL_PX + 2, 2);
      if ((bits & Wall.west) !== 0) ctx.fillRect(colX, rowY, 2, CELL_PX + 2);
      if ((bits & Wall.south) !== 0) ctx.fillRect(colX, (r + 1) * CELL_PX, CELL_PX + 2, 2);
      if ((bits & Wall.east) !== 0) ctx.fillRect((c + 1) * CELL_PX, rowY, 2, CELL_PX + 2);
    }
  }

  return frame;
}
