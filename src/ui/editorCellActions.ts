import {
  clearFloor,
  collectibleAt,
  isCollectibleKind,
  loneWarpPair,
  paintSwitch,
  paintWarp,
  pendingSwitch,
  placeGoal,
  placeStart,
  setBlock,
  setBoost,
  setCollectible,
  setCrumble,
  setIce,
  setPit,
  tileAt,
  type Direction,
  type GridPoint,
  type Maze,
  type WallAxis,
} from "../core/maze.ts";
import { repairTower, setHatch, type Tower } from "../core/tower.ts";
import { samePoint } from "./editorBoardPaint.ts";
import { boardInnerRect } from "./editorGridChrome.ts";
import type { PaletteKind } from "./editorTools.ts";

export type PlacementOutcome = "boost" | "switch" | "warp" | "done";

/** Apply a palette tile, collectible, or clear action to a single cell. */
export function applyPalettePlacement(
  maze: Maze,
  point: GridPoint,
  kind: PaletteKind | "clear",
  boostDir: Direction,
): PlacementOutcome {
  if (kind === "clear") {
    clearFloor(maze, point);
    return "done";
  }
  if (kind === "pit") {
    setPit(maze, point, true);
    return "done";
  }
  if (kind === "boost") {
    setBoost(maze, point, boostDir);
    return "boost";
  }
  if (kind === "ice") {
    setIce(maze, point);
    return "done";
  }
  if (kind === "crumble") {
    setCrumble(maze, point);
    return "done";
  }
  if (kind === "block") {
    setBlock(maze, point);
    return "done";
  }
  if (kind === "switch") {
    paintSwitch(maze, point);
    return pendingSwitch(maze) ? "switch" : "done";
  }
  if (kind === "warp") {
    paintWarp(maze, point);
    return loneWarpPair(maze) !== null ? "warp" : "done";
  }
  if (isCollectibleKind(kind)) {
    const existingTile = tileAt(maze, point.c, point.r);
    if (existingTile?.kind === "block" || maze.holes.some((h) => samePoint(h, point))) {
      clearFloor(maze, point);
    }
    setCollectible(maze, kind, point, true);
  }
  return "done";
}

/** Remove any collectible pickup at `point`. Returns true if one was removed. */
export function removeCellPickup(maze: Maze, point: GridPoint): boolean {
  const pickup = collectibleAt(maze, point);
  if (!pickup) return false;
  setCollectible(maze, pickup, point, false);
  return true;
}

/** Move Start/Landing, Goal, or Hatch onto `point`. Returns true if mutated. */
export function moveFloorMarker(
  tower: Tower,
  floorIndex: number,
  point: GridPoint,
  marker: "start" | "goal" | "hatch",
): boolean {
  const floor = tower.floors[floorIndex];
  if (!floor) return false;
  if (marker === "start") {
    if (samePoint(point, floor.start) || !placeStart(floor, point)) return false;
    repairTower(tower);
    return true;
  }
  if (marker === "hatch") {
    if (samePoint(point, floor.start) || (floor.hatch && samePoint(point, floor.hatch))) return false;
    setHatch(tower, floorIndex, point);
    return true;
  }
  if (samePoint(point, floor.goal) || samePoint(point, floor.start)) return false;
  return placeGoal(floor, point);
}

/** Swap Start/Landing with the floor's active exit (Hatch or Goal). */
export function swapFloorMarkers(tower: Tower, floorIndex: number): boolean {
  const floor = tower.floors[floorIndex];
  if (!floor) return false;
  const isLast = floorIndex === tower.floors.length - 1;
  const exit = isLast ? floor.goal : floor.hatch;
  if (!exit || samePoint(floor.start, exit)) return false;
  const prevStart = { ...floor.start };
  const prevExit = { ...exit };
  if (isLast) {
    floor.start = prevExit;
    floor.goal = prevStart;
  } else {
    floor.start = prevExit;
    floor.hatch = prevStart;
    floor.goal = { ...prevStart };
  }
  repairTower(tower);
  return true;
}

/** True when `(x, y)` lies directly on the wall seam rather than deep inside a cell. */
export function isNearWallSeam(
  board: HTMLElement,
  maze: Maze,
  wall: HTMLElement,
  x: number,
  y: number,
): boolean {
  const rect = boardInnerRect(board);
  if (!rect) return true;
  const axis: WallAxis = wall.dataset.axis === "h" ? "h" : "v";
  const c = Number(wall.dataset.c);
  const r = Number(wall.dataset.r);
  if (!Number.isInteger(c) || !Number.isInteger(r)) return true;
  if (axis === "v") {
    const cellW = rect.width / maze.cols;
    const edgeX = rect.left + (c + 1) * cellW;
    return Math.abs(x - edgeX) <= cellW * 0.18;
  }
  const cellH = rect.height / maze.rows;
  const edgeY = rect.top + (r + 1) * cellH;
  return Math.abs(y - edgeY) <= cellH * 0.18;
}

/** Color tone of the most recently created unlinked switch, or 0 if none. */
export function lastPendingSwitchTone(maze: Maze): number {
  for (let i = maze.tiles.length - 1; i >= 0; i -= 1) {
    const tile = maze.tiles[i];
    if (tile?.kind === "switch" && tile.wall === null) return tile.tone % 6;
  }
  return 0;
}
