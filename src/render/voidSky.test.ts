import { beforeEach, describe, expect, it, vi } from "vitest";
import { VoidSky } from "./voidSky.ts";

function installSkyTokens(prefix: string, deep: string, blobs: string[]): void {
  const style = document.documentElement.style;
  style.setProperty(`--sky-${prefix}-deep`, deep);
  for (let i = 0; i < blobs.length; i += 1) {
    style.setProperty(`--sky-${prefix}-${i}`, blobs[i]!);
  }
}

describe("VoidSky", () => {
  beforeEach(() => {
    document.documentElement.style.cssText = "";
    installSkyTokens("neon", "#12081f", [
      "#9a4dff",
      "#ff4fb8",
      "#3af0ff",
      "#ff6b4a",
      "#5a7fff",
      "#ffc14a",
      "#3a2a8a",
    ]);
    installSkyTokens("sad", "#080a10", [
      "#182030",
      "#202838",
      "#2a3548",
      "#7a8898",
      "#1c2636",
      "#323d4e",
      "#101620",
    ]);
    installSkyTokens("beach", "#1a88c8", [
      "#7af0ff",
      "#ffe0a8",
      "#ffb07a",
      "#4ad4e8",
      "#fff0d0",
      "#2de2c8",
      "#0a5a88",
    ]);
  });

  it("writes opaque pixels on paint and sets --maze-void-deep", () => {
    const sky = new VoidSky();
    expect(document.documentElement.style.getPropertyValue("--maze-void-deep")).toBe("#12081f");

    const data = sky.image.data;
    expect(data.length).toBe(320 * 180 * 4);
    let nonBlack = false;
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i + 3]).toBe(255);
      if (data[i]! > 0 || data[i + 1]! > 0 || data[i + 2]! > 0) {
        nonBlack = true;
      }
    }
    expect(nonBlack).toBe(true);

    // Forced repaint at a different time updates pixels cleanly without throwing.
    sky.paint(10, true);
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i + 3]).toBe(255);
    }
  });

  it("reports configure changes and caches --maze-void-deep writes", () => {
    const sky = new VoidSky();
    const setPropSpy = vi.spyOn(document.documentElement.style, "setProperty");

    expect(sky.configure(4, 6, "neon")).toBe(false);
    expect(setPropSpy).not.toHaveBeenCalled();

    // Small delta that rounds to the same chunk (4) and min steps (6).
    expect(sky.configure(4.1, 4, "neon")).toBe(false);
    expect(setPropSpy).not.toHaveBeenCalled();

    expect(sky.configure(0.5, 12, "neon")).toBe(true);
    expect(setPropSpy).not.toHaveBeenCalled();

    expect(sky.configure(0.5, 12, "sad")).toBe(true);
    expect(setPropSpy).toHaveBeenCalledTimes(1);
    expect(setPropSpy).toHaveBeenCalledWith("--maze-void-deep", "#080a10");

    setPropSpy.mockRestore();
  });

  it("washes the sky and --maze-void-deep on setLightningFlash", () => {
    const sky = new VoidSky();
    sky.configure(2, 16, "sad");
    const calmR = sky.image.data[0]!;
    const calmG = sky.image.data[1]!;
    const calmB = sky.image.data[2]!;
    const calmCss = document.documentElement.style.getPropertyValue("--maze-void-deep");

    sky.setLightningFlash(1);
    const flashCss = document.documentElement.style.getPropertyValue("--maze-void-deep");
    expect(flashCss).not.toBe(calmCss);
    expect(sky.image.data[0]!).toBeGreaterThan(calmR);
    expect(sky.image.data[1]!).toBeGreaterThan(calmG);
    expect(sky.image.data[2]!).toBeGreaterThan(calmB);

    // Settling back to 0 restores the calm CSS variable.
    sky.setLightningFlash(0);
    expect(document.documentElement.style.getPropertyValue("--maze-void-deep")).toBe(calmCss);
  });

  it("blends toward beach colors on setTropicalMood", () => {
    const sky = new VoidSky();
    sky.configure(2, 16, "sad");
    const stormCss = document.documentElement.style.getPropertyValue("--maze-void-deep");
    const stormSnapshot = new Uint8ClampedArray(sky.image.data);

    sky.setTropicalMood(1);
    const beachCss = document.documentElement.style.getPropertyValue("--maze-void-deep");
    expect(beachCss).toBe("#1a88c8");
    expect(beachCss).not.toBe(stormCss);

    let diffCount = 0;
    for (let i = 0; i < stormSnapshot.length; i += 4) {
      if (
        sky.image.data[i] !== stormSnapshot[i]
        || sky.image.data[i + 1] !== stormSnapshot[i + 1]
        || sky.image.data[i + 2] !== stormSnapshot[i + 2]
      ) {
        diffCount += 1;
      }
    }
    expect(diffCount).toBeGreaterThan(0);
  });
});
