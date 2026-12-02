import { describe, expect, it } from "vitest";
import { interiorClosed } from "./maze.ts";
import { addFloor, DEFAULT_MAX_HEARTS, generateTower, maxHeartsOf } from "./tower.ts";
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
