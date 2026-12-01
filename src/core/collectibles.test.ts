import { describe, expect, it } from "vitest";
import {
  clearAllCollectibles,
  clearCellCollectibles,
  collectibleAt,
  emptyCollectibles,
  filterCollectibles,
  hasCollectible,
  mapCollectibles,
  scrubCollectibleLists,
} from "./collectibles.ts";
import { emptyFloor, setCollectible, toggleCollectible } from "./maze.ts";

describe("collectibles helpers", () => {
  it("enforces mutual exclusion on a cell via setCollectible", () => {
    const maze = emptyFloor(4, 4);
    const cell = { c: 1, r: 1 };
    setCollectible(maze, "heart", cell, true);
    expect(hasCollectible(maze, "heart", cell)).toBe(true);

    setCollectible(maze, "coin", cell, true);
    expect(hasCollectible(maze, "heart", cell)).toBe(false);
    expect(hasCollectible(maze, "coin", cell)).toBe(true);
    expect(collectibleAt(maze, cell)).toBe("coin");
  });

  it("toggles collectibles on and off", () => {
    const maze = emptyFloor(4, 4);
    const cell = { c: 2, r: 1 };
    toggleCollectible(maze, "star", cell);
    expect(hasCollectible(maze, "star", cell)).toBe(true);
    toggleCollectible(maze, "star", cell);
    expect(hasCollectible(maze, "star", cell)).toBe(false);
    expect(collectibleAt(maze, cell)).toBeNull();
  });

  it("clears a single cell or all cells", () => {
    const lists = emptyCollectibles();
    lists.hearts.push({ c: 1, r: 1 }, { c: 2, r: 2 });
    lists.ghosts.push({ c: 1, r: 1 });
    clearCellCollectibles(lists, { c: 1, r: 1 }, "heart");
    expect(lists.hearts).toEqual([{ c: 1, r: 1 }, { c: 2, r: 2 }]);
    expect(lists.ghosts).toEqual([]);

    clearAllCollectibles(lists);
    expect(lists).toEqual(emptyCollectibles());
  });

  it("maps and filters across all collectible lists", () => {
    const lists = emptyCollectibles();
    lists.coins.push({ c: 0, r: 0 }, { c: 2, r: 0 });
    lists.wings.push({ c: 1, r: 1 });
    mapCollectibles(lists, (p) => ({ c: p.c + 1, r: p.r }));
    expect(lists.coins).toEqual([{ c: 1, r: 0 }, { c: 3, r: 0 }]);
    expect(lists.wings).toEqual([{ c: 2, r: 1 }]);

    filterCollectibles(lists, (p) => p.c < 3);
    expect(lists.coins).toEqual([{ c: 1, r: 0 }]);
    expect(lists.wings).toEqual([{ c: 2, r: 1 }]);
  });

  it("scrubCollectibleLists enforces priority order, deduplicates, and filters", () => {
    const lists = emptyCollectibles();
    lists.hearts.push({ c: 1, r: 1 }, { c: 1, r: 1 }, { c: 0, r: 0 });
    lists.coins.push({ c: 1, r: 1 }, { c: 2, r: 1 });
    lists.stars.push({ c: 2, r: 1 }, { c: 3, r: 1 });
    lists.wings.push({ c: 3, r: 1 }, { c: 2, r: 2 });
    lists.ghosts.push({ c: 2, r: 2 }, { c: 1, r: 2 });

    scrubCollectibleLists(lists, (p) => !(p.c === 0 && p.r === 0));

    expect(lists.hearts).toEqual([{ c: 1, r: 1 }]);
    expect(lists.coins).toEqual([{ c: 2, r: 1 }]);
    expect(lists.stars).toEqual([{ c: 3, r: 1 }]);
    expect(lists.wings).toEqual([{ c: 2, r: 2 }]);
    expect(lists.ghosts).toEqual([{ c: 1, r: 2 }]);
  });
});
