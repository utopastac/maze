import { describe, expect, it, vi } from "vitest";
import { Wall, type Maze } from "../core/maze.ts";
import { renderMazeThumbnail } from "./mazeThumbnail.ts";

function makeSampleMaze(cols = 8, rows = 6): Maze {
  const walls = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      let bits = 0;
      if (r === 0) bits |= Wall.north;
      if (r === rows - 1) bits |= Wall.south;
      if (c === 0) bits |= Wall.west;
      if (c === cols - 1) bits |= Wall.east;
      return bits;
    }),
  );
  return {
    cols,
    rows,
    walls,
    holes: [{ c: 2, r: 1 }],
    tiles: [
      { kind: "boost", c: 1, r: 0, dir: "e" },
      { kind: "ice", c: 2, r: 0 },
      { kind: "crumble", c: 3, r: 0 },
      { kind: "block", c: 4, r: 0 },
      { kind: "warp", c: 1, r: 2, pair: 0 },
      { kind: "switch", c: 2, r: 2, tone: 0, wall: null },
    ],
    hearts: [],
    coins: [],
    stars: [],
    wings: [],
    ghosts: [],
    oneWays: [],
    start: { c: 0, r: 0 },
    goal: { c: cols - 1, r: rows - 1 },
    hatch: { c: cols - 2, r: rows - 1 },
    theme: "desert",
  };
}

describe("renderMazeThumbnail", () => {
  it("renders a single canvas inside a frame with positive dimensions and minimal DOM nodes", () => {
    const maze = makeSampleMaze(12, 10);
    const el = renderMazeThumbnail(maze);

    expect(el.tagName).toBe("SPAN");
    expect(el.dataset.theme).toBe("desert");
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelectorAll("*")).toHaveLength(1);

    const canvas = el.querySelector("canvas");
    expect(canvas).not.toBeNull();
    expect(canvas!.width).toBe(12 * 6 + 2);
    expect(canvas!.height).toBe(10 * 6 + 2);
    expect(canvas!.width).toBeGreaterThan(0);
    expect(canvas!.height).toBeGreaterThan(0);
  });

  it("paints cells and walls when a 2d context is available", () => {
    const fillRect = vi.fn();
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const fakeCtx = {
      fillStyle: "",
      globalAlpha: 1,
      fillRect,
    } as unknown as CanvasRenderingContext2D;

    HTMLCanvasElement.prototype.getContext = vi.fn(() => fakeCtx) as unknown as typeof origGetContext;
    try {
      const maze = makeSampleMaze(5, 5);
      const el = renderMazeThumbnail(maze);
      expect(el.querySelector("canvas")).not.toBeNull();
      expect(fillRect).toHaveBeenCalled();
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });
});
