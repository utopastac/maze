import { describe, expect, it } from "vitest";
import { interiorClosed, liftAt, moveLifted } from "./maze.ts";
import {
  addFloor,
  DEFAULT_MAX_HEARTS,
  deleteFloorColumn,
  deleteFloorRow,
  generateTower,
  insertFloorColumn,
  insertFloorRow,
  maxHeartsOf,
} from "./tower.ts";
import { blankAuthorTower } from "./blankTower.ts";

describe("generateTower", () => {
  it("starts free-play towers with the default heart limit", () => {
    const tower = generateTower(42, 7, 7, 3);
    expect(maxHeartsOf(tower)).toBe(DEFAULT_MAX_HEARTS);
    expect(tower.maxHearts).toBe(DEFAULT_MAX_HEARTS);
  });
});

describe("blankAuthorTower", () => {
  it("starts with one empty 7x7 floor containing only start and goal", () => {
    const tower = blankAuthorTower();
    expect(tower.floors).toHaveLength(1);
    const floor = tower.floors[0]!;
    expect(floor.cols).toBe(7);
    expect(floor.rows).toBe(7);
    expect(floor.hatch).toBeNull();
    expect(floor.start).toEqual({ c: 0, r: 0 });
    expect(floor.goal).toEqual({ c: 6, r: 6 });
    expect(floor.holes).toEqual([]);
    expect(floor.tiles).toEqual([]);
    expect(floor.hearts).toEqual([]);
    expect(floor.coins).toEqual([]);
    expect(floor.stars).toEqual([]);
    expect(floor.wings).toEqual([]);
    expect(floor.ghosts).toEqual([]);
    expect(floor.oneWays).toEqual([]);
    for (let r = 0; r < floor.rows; r += 1) {
      for (let c = 0; c < floor.cols - 1; c += 1) {
        expect(interiorClosed(floor, "v", c, r)).toBe(false);
      }
    }
    for (let r = 0; r < floor.rows - 1; r += 1) {
      for (let c = 0; c < floor.cols; c += 1) {
        expect(interiorClosed(floor, "h", c, r)).toBe(false);
      }
    }
  });
});

describe("addFloor", () => {
  it("appends an empty open floor matching the size above", () => {
    const base = blankAuthorTower();
    const tower = addFloor(base);
    expect(tower.floors).toHaveLength(2);
    const floor = tower.floors[1]!;
    expect(floor.cols).toBe(7);
    expect(floor.rows).toBe(7);
    expect(floor.holes).toEqual([]);
    expect(floor.tiles).toEqual([]);
    expect(floor.hearts).toEqual([]);
    expect(floor.coins).toEqual([]);
    expect(floor.oneWays).toEqual([]);
    for (let r = 0; r < floor.rows; r += 1) {
      for (let c = 0; c < floor.cols - 1; c += 1) {
        expect(interiorClosed(floor, "v", c, r)).toBe(false);
      }
    }
    for (let r = 0; r < floor.rows - 1; r += 1) {
      for (let c = 0; c < floor.cols; c += 1) {
        expect(interiorClosed(floor, "h", c, r)).toBe(false);
      }
    }
  });
});

describe("start tile after resizing columns/rows", () => {
  it("preserves ability to move start on floor 1 and floor 2+ after insert/delete", () => {
    let tower = addFloor(blankAuthorTower());

    // Resize floor 0 by inserting and deleting columns and rows
    tower = insertFloorColumn(tower, 0, tower.floors[0]!.cols);
    tower = insertFloorRow(tower, 0, tower.floors[0]!.rows);
    tower = deleteFloorColumn(tower, 0, tower.floors[0]!.cols - 1);
    tower = deleteFloorRow(tower, 0, tower.floors[0]!.rows - 1);

    const f0 = tower.floors[0]!;
    const lift0 = liftAt(f0, f0.start, { start: true, goal: false, hatch: true });
    expect(lift0).toEqual({ kind: "start" });
    expect(moveLifted(f0, f0.start, { c: 2, r: 3 }, lift0!)).toBe(true);
    expect(f0.start).toEqual({ c: 2, r: 3 });

    // Resize floor 1 and move its start tile; repairTower must not overwrite it back to hatch projection
    tower = insertFloorColumn(tower, 1, tower.floors[1]!.cols);
    tower = insertFloorRow(tower, 1, tower.floors[1]!.rows);
    let f1 = tower.floors[1]!;
    const lift1 = liftAt(f1, f1.start, { start: true, goal: true, hatch: false });
    expect(lift1).toEqual({ kind: "start" });
    expect(moveLifted(f1, f1.start, { c: 1, r: 2 }, lift1!)).toBe(true);

    // Deleting a column/row on floor 1 keeps the custom start position
    tower = deleteFloorColumn(tower, 1, tower.floors[1]!.cols - 1);
    tower = deleteFloorRow(tower, 1, tower.floors[1]!.rows - 1);
    f1 = tower.floors[1]!;
    expect(f1.start).toEqual({ c: 1, r: 2 });
    const lift1After = liftAt(f1, f1.start, { start: true, goal: true, hatch: false });
    expect(moveLifted(f1, f1.start, { c: 3, r: 1 }, lift1After!)).toBe(true);
    expect(f1.start).toEqual({ c: 3, r: 1 });
  });
});
