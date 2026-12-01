import { describe, expect, it } from "vitest";
import { CELL } from "../core/layout.ts";
import {
  PLAY_FOLLOW_CELLS,
  PLAY_FOLLOW_SPAN,
  clampPlayFollowFocus,
  playViewSpan,
} from "./playCamera.ts";

describe("playViewSpan", () => {
  it("keeps small boards uncapped", () => {
    const span = 7 * CELL;
    expect(playViewSpan(span)).toBe(span);
  });

  it("caps large boards at the follow span", () => {
    expect(playViewSpan(16 * CELL)).toBe(PLAY_FOLLOW_SPAN);
    expect(PLAY_FOLLOW_SPAN).toBe(PLAY_FOLLOW_CELLS * CELL);
  });
});

describe("clampPlayFollowFocus", () => {
  it("stays centered when the board fits in view", () => {
    const span = 8 * CELL;
    expect(clampPlayFollowFocus(3, -2, span, span, span)).toEqual({ x: 0, z: 0 });
  });

  it("tracks the ball within the crop window on large boards", () => {
    const width = 16 * CELL;
    const depth = 16 * CELL;
    const view = PLAY_FOLLOW_SPAN;
    const max = (width - view) * 0.5;
    expect(clampPlayFollowFocus(0, 0, width, depth, view)).toEqual({ x: 0, z: 0 });
    expect(clampPlayFollowFocus(max + 4, -max - 2, width, depth, view)).toEqual({
      x: max,
      z: -max,
    });
    expect(clampPlayFollowFocus(1.5, -0.8, width, depth, view)).toEqual({
      x: 1.5,
      z: -0.8,
    });
  });
});
