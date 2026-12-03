import { Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CELL, STORY, type MazeLayout, type TowerLayout } from "../core/layout.ts";
import {
  PLAY_FOLLOW_CELLS,
  PLAY_FOLLOW_SPAN,
  activeFloorSize,
  clampPlayFollowFocus,
  computePlayOrbitCamera,
  playViewSpan,
} from "./playCamera.ts";

function fakeFloor(cols: number, rows: number): MazeLayout {
  const width = cols * CELL;
  const depth = rows * CELL;
  return {
    pieces: [],
    boosts: [],
    warps: [],
    holes: [],
    ices: [],
    crumbles: [],
    switches: [],
    hearts: [],
    coins: [],
    stars: [],
    wings: [],
    ghosts: [],
    oneWays: [],
    start: { x: 0, z: 0 },
    goal: { x: 0, z: 0 },
    hatch: null,
    width,
    depth,
    cols,
    rows,
    minX: -width / 2,
    maxX: width / 2,
    minZ: -depth / 2,
    maxZ: depth / 2,
    finale: false,
    theme: "futuristic",
  };
}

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

describe("per-floor camera framing", () => {
  it("frames and pans relative to the active floor when a lower floor is larger", () => {
    const small = fakeFloor(7, 7);
    const large = fakeFloor(16, 16);
    const tower: TowerLayout = {
      floors: [small, large],
      width: large.width,
      depth: large.depth,
      story: STORY,
    };

    const active0 = activeFloorSize(tower, 0);
    expect(active0).toEqual({ width: small.width, depth: small.depth });
    expect(
      clampPlayFollowFocus(3, -2, active0.width, active0.depth, playViewSpan(Math.max(active0.width, active0.depth))),
    ).toEqual({ x: 0, z: 0 });

    const active1 = activeFloorSize(tower, 1);
    expect(active1).toEqual({ width: large.width, depth: large.depth });
    expect(
      clampPlayFollowFocus(2, -1, active1.width, active1.depth, playViewSpan(Math.max(active1.width, active1.depth))),
    ).toEqual({ x: 2, z: -1 });

    const board = new Object3D();
    const eyeSmall = new Vector3();
    const lookSmall = new Vector3();
    computePlayOrbitCamera(eyeSmall, lookSmall, {
      tower,
      floorIndex: 0,
      focusX: 0,
      focusY: 0,
      focusZ: 0,
      board,
      lowest: -STORY,
      escaped: false,
      aspect: 1.5,
      settings: null,
      angleDeg: 46.5,
      orbitDeg: 0,
      fovDeg: 40,
      fallbackEye: new Vector3(),
    });

    const eyeSingle = new Vector3();
    const lookSingle = new Vector3();
    computePlayOrbitCamera(eyeSingle, lookSingle, {
      tower: { floors: [small], width: small.width, depth: small.depth, story: STORY },
      floorIndex: 0,
      focusX: 0,
      focusY: 0,
      focusZ: 0,
      board,
      lowest: -STORY,
      escaped: false,
      aspect: 1.5,
      settings: null,
      angleDeg: 46.5,
      orbitDeg: 0,
      fovDeg: 40,
      fallbackEye: new Vector3(),
    });

    expect(eyeSmall.distanceTo(lookSmall)).toBeCloseTo(eyeSingle.distanceTo(lookSingle), 5);
    expect(lookSmall.x).toBeCloseTo(lookSingle.x, 5);
    expect(lookSmall.z).toBeCloseTo(lookSingle.z, 5);

    const eyeLarge = new Vector3();
    const lookLarge = new Vector3();
    computePlayOrbitCamera(eyeLarge, lookLarge, {
      tower,
      floorIndex: 1,
      focusX: 2,
      focusY: -STORY,
      focusZ: -1,
      board,
      lowest: -STORY,
      escaped: false,
      aspect: 1.5,
      settings: null,
      angleDeg: 46.5,
      orbitDeg: 0,
      fovDeg: 40,
      fallbackEye: new Vector3(),
    });

    expect(eyeLarge.distanceTo(lookLarge)).toBeGreaterThan(eyeSmall.distanceTo(lookSmall));
  });
});
