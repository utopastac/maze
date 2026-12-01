import { describe, expect, it } from "vitest";
import { generateTower } from "./tower.ts";
import { CELL, CELL_FLOOR_MESH_HALF, isSolid, layoutMaze, layoutTower } from "./layout.ts";

describe("layoutTower", () => {
  it("produces one floor layout per tower floor", () => {
    const tower = generateTower(21, 7, 7, 3);
    const layout = layoutTower(tower);
    expect(layout.floors).toHaveLength(3);
    expect(layout.story).toBeGreaterThan(0);
    expect(layout.width).toBeGreaterThan(0);
    expect(layout.depth).toBeGreaterThan(0);
  });

  it("marks only the last floor as finale", () => {
    const tower = generateTower(8, 5, 5, 2);
    const layout = layoutTower(tower);
    expect(layout.floors[0]!.finale).toBe(false);
    expect(layout.floors[1]!.finale).toBe(true);
  });
});

describe("layoutMaze", () => {
  it("keeps start and goal inside bounds", () => {
    const tower = generateTower(3, 7, 7, 1);
    const maze = tower.floors[0]!;
    const layout = layoutMaze(maze, true);
    expect(layout.cols).toBe(7);
    expect(layout.rows).toBe(7);
    expect(layout.start.x).toBeGreaterThanOrEqual(layout.minX);
    expect(layout.start.x).toBeLessThanOrEqual(layout.maxX);
    expect(layout.goal.z).toBeGreaterThanOrEqual(layout.minZ);
    expect(layout.goal.z).toBeLessThanOrEqual(layout.maxZ);
    expect(layout.pieces.some((piece) => piece.kind === "start")).toBe(true);
  });

  it("includes solid wall pieces for closed interiors", () => {
    const tower = generateTower(11, 5, 5, 1);
    const layout = layoutMaze(tower.floors[0]!, true);
    expect(layout.pieces.some((piece) => isSolid(piece.kind))).toBe(true);
  });

  it("keeps floor beds out of pit openings so void stars stay visible", () => {
    const tower = generateTower(17, 7, 7, 1);
    const maze = {
      ...tower.floors[0]!,
      holes: [{ c: 3, r: 3 }],
    };
    const layout = layoutMaze(maze, true);
    expect(layout.pieces.some((piece) => piece.kind === "void")).toBe(true);
    const pitVoid = layout.pieces.find((piece) => piece.kind === "void");
    expect(pitVoid).toBeTruthy();
    const bedOverPit = layout.pieces.some(
      (piece) =>
        piece.kind === "grout"
        && Math.abs(piece.x - pitVoid!.x) < 0.01
        && Math.abs(piece.z - pitVoid!.z) < 0.01
        && piece.y < -0.18,
    );
    expect(bedOverPit).toBe(false);
  });

  it("keeps walkable floor meshes from overlapping so tops do not Z-fight", () => {
    const tower = generateTower(5, 5, 5, 1);
    const layout = layoutMaze(tower.floors[0]!, true);
    const floors = layout.pieces.filter((piece) =>
      piece.kind === "floor" ||
      piece.kind === "start" ||
      piece.kind === "boost" ||
      piece.kind === "warp" ||
      piece.kind === "ice" ||
      piece.kind === "crumble" ||
      piece.kind === "switch"
    );
    expect(floors.length).toBeGreaterThan(0);
    for (const piece of floors) {
      expect(piece.hx).toBe(CELL_FLOOR_MESH_HALF);
      expect(piece.hz).toBe(CELL_FLOOR_MESH_HALF);
    }
    // Neighbour centers are one CELL apart; abutting halves must not overlap.
    for (let i = 0; i < floors.length; i += 1) {
      const a = floors[i]!;
      for (let j = i + 1; j < floors.length; j += 1) {
        const b = floors[j]!;
        const dx = Math.abs(a.x - b.x);
        const dz = Math.abs(a.z - b.z);
        if (dx < 1e-6 && Math.abs(dz - CELL) < 1e-6) {
          expect(a.hz + b.hz).toBeLessThanOrEqual(dz + 1e-9);
        }
        if (dz < 1e-6 && Math.abs(dx - CELL) < 1e-6) {
          expect(a.hx + b.hx).toBeLessThanOrEqual(dx + 1e-9);
        }
      }
    }
  });
});
