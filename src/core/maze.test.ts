import { describe, expect, it } from "vitest";
import {
  Wall,
  bindSwitchWall,
  cancelPendingPair,
  carveFloor,
  cloneMaze,
  deleteColumn,
  deleteRow,
  emptyFloor,
  hasCoin,
  hasHeart,
  insertColumn,
  insertRow,
  interiorClosed,
  liftAt,
  moveColumn,
  moveLifted,
  moveRow,
  oneWayAt,
  paintOneWay,
  paintSwitch,
  pendingSwitch,
  placeStart,
  relinkSwitchAt,
  setCoin,
  setHeart,
  setInteriorWall,
  tileAt,
  unlinkSwitchAt,
} from "./maze.ts";

describe("carveFloor", () => {
  it("is deterministic for a seed", () => {
    const a = carveFloor(123, 7, 7, { c: 0, r: 0 });
    const b = carveFloor(123, 7, 7, { c: 0, r: 0 });
    expect(a.walls).toEqual(b.walls);
    expect(a.start).toEqual(b.start);
    expect(a.goal).toEqual(b.goal);
  });

  it("keeps start and goal inside bounds", () => {
    const maze = carveFloor(7, 9, 5, { c: 20, r: -3 });
    expect(maze.cols).toBe(9);
    expect(maze.rows).toBe(5);
    expect(maze.start.c).toBeGreaterThanOrEqual(0);
    expect(maze.start.c).toBeLessThan(maze.cols);
    expect(maze.start.r).toBeGreaterThanOrEqual(0);
    expect(maze.start.r).toBeLessThan(maze.rows);
    expect(maze.goal.c).toBeGreaterThanOrEqual(0);
    expect(maze.goal.r).toBeLessThan(maze.rows);
  });

  it("opens at least one wall path from a carved cell", () => {
    const maze = carveFloor(1, 5, 5, { c: 0, r: 0 });
    let open = 0;
    for (let r = 0; r < maze.rows; r += 1) {
      for (let c = 0; c < maze.cols; c += 1) {
        const bits = maze.walls[r]![c]!;
        if ((bits & Wall.north) === 0) open += 1;
        if ((bits & Wall.east) === 0) open += 1;
        if ((bits & Wall.south) === 0) open += 1;
        if ((bits & Wall.west) === 0) open += 1;
      }
    }
    expect(open).toBeGreaterThan(0);
  });
});

describe("cloneMaze", () => {
  it("deep-copies walls and markers", () => {
    const maze = carveFloor(3, 4, 4, { c: 1, r: 1 });
    maze.holes = [{ c: 2, r: 2 }];
    const copy = cloneMaze(maze);
    copy.walls[0]![0] = 0;
    copy.holes[0]!.c = 0;
    expect(maze.walls[0]![0]).not.toBe(0);
    expect(maze.holes[0]!.c).toBe(2);
  });
});

describe("grid structural edits", () => {
  it("shifts collectibles and walls on insertColumn / deleteColumn", () => {
    const maze = emptyFloor(4, 3, { c: 0, r: 0 });
    setHeart(maze, { c: 2, r: 1 }, true);
    setInteriorWall(maze, "v", 1, 1, true);

    const grown = insertColumn(maze, 1);
    expect(grown.cols).toBe(5);
    expect(hasHeart(grown, { c: 3, r: 1 })).toBe(true);
    expect(interiorClosed(grown, "v", 2, 1)).toBe(true);

    const shrunk = deleteColumn(grown, 1);
    expect(shrunk.cols).toBe(4);
    expect(hasHeart(shrunk, { c: 2, r: 1 })).toBe(true);
    expect(interiorClosed(shrunk, "v", 1, 1)).toBe(true);
  });

  it("shifts collectibles and walls on insertRow / deleteRow", () => {
    const maze = emptyFloor(3, 4, { c: 0, r: 0 });
    setCoin(maze, { c: 1, r: 2 }, true);
    setInteriorWall(maze, "h", 1, 1, true);

    const grown = insertRow(maze, 1);
    expect(grown.rows).toBe(5);
    expect(hasCoin(grown, { c: 1, r: 3 })).toBe(true);
    expect(interiorClosed(grown, "h", 1, 2)).toBe(true);

    const shrunk = deleteRow(grown, 1);
    expect(shrunk.rows).toBe(4);
    expect(hasCoin(shrunk, { c: 1, r: 2 })).toBe(true);
    expect(interiorClosed(shrunk, "h", 1, 1)).toBe(true);
  });

  it("flips one-way gate directions when moveColumn / moveRow reverses adjacent seams", () => {
    const maze = emptyFloor(4, 4, { c: 0, r: 0 });
    paintOneWay(maze, { axis: "v", c: 1, r: 0 });
    expect(oneWayAt(maze, { axis: "v", c: 1, r: 0 })?.dir).toBe("e");

    const movedCol = moveColumn(maze, 1, 2);
    expect(oneWayAt(movedCol, { axis: "v", c: 1, r: 0 })?.dir).toBe("w");

    paintOneWay(maze, { axis: "h", c: 0, r: 1 });
    expect(oneWayAt(maze, { axis: "h", c: 0, r: 1 })?.dir).toBe("s");

    const movedRow = moveRow(maze, 1, 2);
    expect(oneWayAt(movedRow, { axis: "h", c: 0, r: 1 })?.dir).toBe("n");
  });
});

describe("switches, one-ways, and lifting", () => {
  it("paints and flips one-way gates and clears on wall open", () => {
    const maze = emptyFloor(4, 3);
    const wall = { axis: "v" as const, c: 1, r: 1 };
    paintOneWay(maze, wall);
    expect(interiorClosed(maze, "v", 1, 1)).toBe(true);
    expect(oneWayAt(maze, wall)?.dir).toBe("e");

    paintOneWay(maze, wall);
    expect(oneWayAt(maze, wall)?.dir).toBe("w");

    setInteriorWall(maze, "v", 1, 1, false);
    expect(oneWayAt(maze, wall)).toBeUndefined();
  });

  it("links switches to walls and cancels unfinished pairings", () => {
    const maze = emptyFloor(4, 3);
    paintSwitch(maze, { c: 1, r: 1 });
    expect(pendingSwitch(maze)).toBe(true);

    bindSwitchWall(maze, { axis: "v", c: 1, r: 1 });
    expect(pendingSwitch(maze)).toBe(false);
    const sw = tileAt(maze, 1, 1);
    expect(sw?.kind).toBe("switch");
    if (sw?.kind === "switch") {
      expect(sw.wall).toEqual({ axis: "v", c: 1, r: 1 });
    }

    paintSwitch(maze, { c: 2, r: 1 });
    expect(pendingSwitch(maze)).toBe(true);
    expect(cancelPendingPair(maze)).toBe(true);
    expect(pendingSwitch(maze)).toBe(false);
  });

  it("lifts and moves collectibles and tiles", () => {
    const maze = emptyFloor(4, 3, { c: 0, r: 0 });
    setHeart(maze, { c: 1, r: 1 }, true);
    const lift = liftAt(maze, { c: 1, r: 1 }, { start: true, goal: true, hatch: false });
    expect(lift).toEqual({ kind: "heart" });
    expect(moveLifted(maze, { c: 1, r: 1 }, { c: 2, r: 1 }, lift!)).toBe(true);
    expect(hasHeart(maze, { c: 1, r: 1 })).toBe(false);
    expect(hasHeart(maze, { c: 2, r: 1 })).toBe(true);
  });

  it("relinks and unlinks switches at a cell", () => {
    const maze = emptyFloor(4, 3);
    paintSwitch(maze, { c: 1, r: 1 });
    bindSwitchWall(maze, { axis: "v", c: 1, r: 1 });
    expect(pendingSwitch(maze)).toBe(false);

    expect(unlinkSwitchAt(maze, { c: 1, r: 1 })).toBe(true);
    expect(pendingSwitch(maze)).toBe(true);
    expect(unlinkSwitchAt(maze, { c: 1, r: 1 })).toBe(false);

    bindSwitchWall(maze, { axis: "v", c: 1, r: 1 });
    expect(pendingSwitch(maze)).toBe(false);
    expect(relinkSwitchAt(maze, { c: 1, r: 1 })).toBe(true);
    expect(pendingSwitch(maze)).toBe(true);
  });

  it("allows moving start onto a stale goal cell when hatch is the active exit", () => {
    const maze = emptyFloor(4, 3, { c: 0, r: 0 });
    maze.goal = { c: 2, r: 2 };
    maze.hatch = { c: 3, r: 2 };
    const lift = liftAt(maze, { c: 0, r: 0 }, { start: true, goal: false, hatch: true });
    expect(lift).toEqual({ kind: "start" });
    expect(moveLifted(maze, { c: 0, r: 0 }, { c: 2, r: 2 }, lift!)).toBe(true);
    expect(maze.start).toEqual({ c: 2, r: 2 });
    expect(placeStart(maze, { c: 3, r: 2 })).toBe(false);
  });
});
