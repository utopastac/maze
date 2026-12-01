import { describe, expect, it } from "vitest";
import { axisIndexAtPoint, cellAtPoint } from "./editorGridChrome.ts";

describe("editorGridChrome geometry helpers", () => {
  const rect = { left: 100, top: 50, width: 300, height: 200 };

  it("maps interior coordinates to grid cells", () => {
    expect(cellAtPoint(rect, 100, 50, 3, 2)).toEqual({ c: 0, r: 0 });
    expect(cellAtPoint(rect, 250, 120, 3, 2)).toEqual({ c: 1, r: 0 });
    expect(cellAtPoint(rect, 399, 249, 3, 2)).toEqual({ c: 2, r: 1 });
  });

  it("returns null outside bounds or for degenerate rects", () => {
    expect(cellAtPoint(null, 150, 100, 3, 2)).toBeNull();
    expect(cellAtPoint({ left: 0, top: 0, width: 0, height: 100 }, 0, 0, 3, 2)).toBeNull();
    expect(cellAtPoint(rect, 99, 100, 3, 2)).toBeNull();
    expect(cellAtPoint(rect, 400, 100, 3, 2)).toBeNull();
    expect(cellAtPoint(rect, 150, 49, 3, 2)).toBeNull();
    expect(cellAtPoint(rect, 150, 250, 3, 2)).toBeNull();
  });

  it("clamps axis indices along vertical and horizontal walls", () => {
    expect(axisIndexAtPoint(rect, 200, 20, "v", 3, 4)).toBe(0);
    expect(axisIndexAtPoint(rect, 200, 175, "v", 3, 4)).toBe(2);
    expect(axisIndexAtPoint(rect, 200, 400, "v", 3, 4)).toBe(3);

    expect(axisIndexAtPoint(rect, 50, 100, "h", 5, 4)).toBe(0);
    expect(axisIndexAtPoint(rect, 250, 100, "h", 5, 4)).toBe(2);
    expect(axisIndexAtPoint(rect, 500, 100, "h", 5, 4)).toBe(4);
    expect(axisIndexAtPoint(null, 250, 100, "h", 5, 4)).toBe(0);
  });
});
