import { BoxGeometry } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeGateTopTexture } from "./boardMaterials.ts";

const OK_COLOR = "#3dcf7a";
const NO_COLOR = "#e64545";

interface FillRectCall {
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

describe("makeGateTopTexture", () => {
  beforeEach(() => {
    document.documentElement.style.setProperty("--maze-gate-ok", OK_COLOR);
    document.documentElement.style.setProperty("--maze-gate-no", NO_COLOR);
  });

  afterEach(() => {
    document.documentElement.style.cssText = "";
    vi.restoreAllMocks();
  });

  function sampleColor(
    rects: FillRectCall[],
    size: number,
    u: number,
    v: number,
    flipY: boolean,
  ): string | undefined {
    const px = Math.min(size - 1, Math.max(0, Math.floor(u * size)));
    const texY = flipY ? 1 - v : v;
    const py = Math.min(size - 1, Math.max(0, Math.floor(texY * size)));
    let hit: string | undefined;
    for (const rect of rects) {
      if (px >= rect.x && px < rect.x + rect.w && py >= rect.y && py < rect.y + rect.h) {
        hit = rect.color;
      }
    }
    return hit;
  }

  function topFaceMidUv(xSign: -1 | 1 | 0, zSign: -1 | 1 | 0): { u: number; v: number } {
    const geo = new BoxGeometry(2, 2, 2);
    const pos = geo.attributes.position!;
    const norm = geo.attributes.normal!;
    const uv = geo.attributes.uv!;
    const samples: Array<{ u: number; v: number }> = [];
    for (let i = 0; i < pos.count; i += 1) {
      if (norm.getY(i) <= 0.5) continue;
      if (xSign !== 0 && Math.sign(pos.getX(i)) !== xSign) continue;
      if (zSign !== 0 && Math.sign(pos.getZ(i)) !== zSign) continue;
      samples.push({ u: uv.getX(i), v: uv.getY(i) });
    }
    geo.dispose();
    const u = samples.reduce((sum, p) => sum + p.u, 0) / samples.length;
    const v = samples.reduce((sum, p) => sum + p.v, 0) / samples.length;
    return { u, v };
  }

  it.each([
    { dir: "e" as const, enter: topFaceMidUv(-1, 0), deny: topFaceMidUv(1, 0) },
    { dir: "w" as const, enter: topFaceMidUv(1, 0), deny: topFaceMidUv(-1, 0) },
    { dir: "s" as const, enter: topFaceMidUv(0, -1), deny: topFaceMidUv(0, 1) },
    { dir: "n" as const, enter: topFaceMidUv(0, 1), deny: topFaceMidUv(0, -1) },
  ])("paints green on the enter half and red on the blocked half for $dir", ({ dir, enter, deny }) => {
    const rects: FillRectCall[] = [];
    let currentFill = "";
    const fakeCtx = {
      set fillStyle(value: string) {
        currentFill = value;
      },
      get fillStyle(): string {
        return currentFill;
      },
      fillRect: (x: number, y: number, w: number, h: number) => {
        rects.push({ color: currentFill, x, y, w, h });
      },
    } as unknown as CanvasRenderingContext2D;

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fakeCtx);

    const tex = makeGateTopTexture(dir);
    const canvas = tex.image as HTMLCanvasElement;
    expect(tex.flipY).toBe(true);
    expect(canvas.width).toBe(canvas.height);

    const enterSample = sampleColor(rects, canvas.width, enter.u, enter.v, tex.flipY);
    const denySample = sampleColor(rects, canvas.width, deny.u, deny.v, tex.flipY);

    expect(enterSample).toBe(OK_COLOR);
    expect(denySample).toBe(NO_COLOR);

    tex.dispose();
  });
});
