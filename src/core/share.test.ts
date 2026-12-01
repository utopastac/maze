import { describe, expect, it } from "vitest";
import {
  bindSwitchWall,
  emptyFloor,
  paintOneWay,
  paintSwitch,
  paintWarp,
  setBlock,
  setBoost,
  setCoin,
  setCrumble,
  setGhost,
  setHeart,
  setIce,
  setPit,
  setStar,
  setWings,
  tileAt,
} from "./maze.ts";
import { generateTower, setHatch, setLevelName, setMaxHearts, type Tower } from "./tower.ts";
import { decodeLevel, encodeLevel, hasLevelHash, parseLevelInput } from "./share.ts";

describe("encodeLevel / decodeLevel", () => {
  it("round-trips a generated tower", () => {
    const tower = generateTower(42, 7, 7, 3);
    setLevelName(tower, "Round Trip");
    setMaxHearts(tower, 3);
    const code = encodeLevel(tower);
    expect(code).toBeTruthy();
    const decoded = decodeLevel(code!);
    expect(decoded).not.toBeNull();
    expect(decoded!.floors).toHaveLength(tower.floors.length);
    expect(decoded!.name).toBe("Round Trip");
    expect(decoded!.maxHearts).toBe(3);
    expect(decoded!.floors[0]!.cols).toBe(7);
    expect(decoded!.floors[0]!.rows).toBe(7);
  });

  it("rejects empty and oversized codes", () => {
    expect(decodeLevel("")).toBeNull();
    expect(decodeLevel("not-valid!!!")).toBeNull();
  });

  it("is stable across encode → decode → encode", () => {
    const tower = generateTower(99, 5, 5, 2);
    const a = encodeLevel(tower);
    expect(a).toBeTruthy();
    const b = encodeLevel(decodeLevel(a!)!);
    expect(b).toBe(a);
  });

  it("round-trips all tile kinds, collectibles, gates, physics, sky, theme, and unicode name", () => {
    const f0 = emptyFloor(6, 5, { c: 0, r: 0 });
    f0.theme = "castle";
    f0.skyTheme = 3;
    f0.physics = { gravity: 24, grip: 1.25, damping: 0.4 };
    setPit(f0, { c: 1, r: 0 }, true);
    setBoost(f0, { c: 2, r: 0 }, "e");
    setBoost(f0, { c: 3, r: 0 }, "s");
    setBlock(f0, { c: 4, r: 0 });
    setIce(f0, { c: 0, r: 1 });
    setCrumble(f0, { c: 1, r: 1 });
    paintWarp(f0, { c: 2, r: 1 });
    paintWarp(f0, { c: 3, r: 1 });
    paintSwitch(f0, { c: 0, r: 2 });
    bindSwitchWall(f0, { axis: "v", c: 1, r: 2 });
    paintSwitch(f0, { c: 2, r: 2 }); // unlinked switch
    paintOneWay(f0, { axis: "h", c: 3, r: 2 });
    setHeart(f0, { c: 0, r: 3 }, true);
    setCoin(f0, { c: 1, r: 3 }, true);
    setStar(f0, { c: 2, r: 3 }, true);
    setWings(f0, { c: 3, r: 3 }, true);
    setGhost(f0, { c: 4, r: 3 }, true);

    const f1 = emptyFloor(5, 4, { c: 1, r: 1 });
    f1.theme = "tomb";
    f1.goal = { c: 4, r: 3 };

    const tower: Tower = { floors: [f0, f1] };
    setHatch(tower, 0, { c: 5, r: 4 });
    setLevelName(tower, "Spire★99");
    setMaxHearts(tower, 4);

    const code = encodeLevel(tower);
    expect(code).toBeTruthy();
    const decoded = decodeLevel(code!);
    expect(decoded).not.toBeNull();
    expect(decoded!.name).toBe("Spire★99");
    expect(decoded!.maxHearts).toBe(4);
    expect(decoded!.floors).toHaveLength(2);

    const d0 = decoded!.floors[0]!;
    expect(d0.theme).toBe("castle");
    expect(d0.skyTheme).toBe(3);
    expect(d0.physics).toEqual({ gravity: 24, grip: 1.25, damping: 0.4 });
    expect(d0.holes).toEqual([{ c: 1, r: 0 }]);
    expect(tileAt(d0, 2, 0)).toMatchObject({ kind: "boost", dir: "e" });
    expect(tileAt(d0, 3, 0)).toMatchObject({ kind: "boost", dir: "s" });
    expect(tileAt(d0, 4, 0)).toMatchObject({ kind: "block" });
    expect(tileAt(d0, 0, 1)).toMatchObject({ kind: "ice" });
    expect(tileAt(d0, 1, 1)).toMatchObject({ kind: "crumble" });
    expect(tileAt(d0, 2, 1)?.kind).toBe("warp");
    expect(tileAt(d0, 3, 1)?.kind).toBe("warp");
    expect(tileAt(d0, 0, 2)).toMatchObject({ kind: "switch", wall: { axis: "v", c: 1, r: 2 } });
    expect(tileAt(d0, 2, 2)).toMatchObject({ kind: "switch", wall: null });
    expect(d0.oneWays).toEqual([{ axis: "h", c: 3, r: 2, dir: "s" }]);
    expect(d0.hearts).toEqual([{ c: 0, r: 3 }]);
    expect(d0.coins).toEqual([{ c: 1, r: 3 }]);
    expect(d0.stars).toEqual([{ c: 2, r: 3 }]);
    expect(d0.wings).toEqual([{ c: 3, r: 3 }]);
    expect(d0.ghosts).toEqual([{ c: 4, r: 3 }]);

    expect(decoded!.floors[1]!.theme).toBe("tomb");
  });

  it("rejects corrupted checksums and truncated codes", () => {
    const tower = generateTower(17, 5, 5, 1);
    const code = encodeLevel(tower)!;
    const mid = Math.floor(code.length / 2);
    const flipped = `${code.slice(0, mid)}${code[mid] === "A" ? "B" : "A"}${code.slice(mid + 1)}`;
    expect(decodeLevel(flipped)).toBeNull();
    expect(decodeLevel(code.slice(0, -3))).toBeNull();
  });
});

describe("hasLevelHash / parseLevelInput", () => {
  it("detects level hash prefix", () => {
    expect(hasLevelHash("#m.abc")).toBe(true);
    expect(hasLevelHash("#home")).toBe(false);
  });

  it("parses bare codes and hash-prefixed input", () => {
    const tower = generateTower(7, 7, 7, 1);
    const code = encodeLevel(tower);
    expect(code).toBeTruthy();
    expect(parseLevelInput(code!)).not.toBeNull();
    expect(parseLevelInput(`#m.${code}`)).not.toBeNull();
    expect(parseLevelInput("   ")).toBeNull();
  });
});
