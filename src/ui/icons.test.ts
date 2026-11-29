import { describe, expect, it } from "vitest";
import { hasPixelIcon, iconSvg, ICONS_TO_DRAW, type IconName } from "./icons.ts";

const ALL: IconName[] = [
  "level",
  "reset",
  "new",
  "campaign",
  "home",
  "levels",
  "heart",
  "coin",
  "star",
  "wings",
  "ghost",
  "motion",
  "settings",
  "edit",
  "author",
  "move",
  "erase",
  "wall",
  "gate",
  "pit",
  "start",
  "goal",
  "floor",
  "boost",
  "warp",
  "ice",
  "crumble",
  "block",
  "switch",
  "hatch",
  "north",
  "east",
  "south",
  "west",
  "close",
  "minus",
  "plus",
  "share",
  "save",
  "saved",
  "keyboard",
  "camera",
  "gauge",
  "wins",
  "copy",
  "paste",
  "load",
  "angleDown",
  "angleUp",
  "orbitLeft",
  "orbitRight",
  "pause",
];

describe("iconSvg", () => {
  it("renders every IconName", () => {
    for (const name of ALL) {
      const html = iconSvg(name);
      expect(html).toContain("<svg");
      expect(html).toContain('class="btn-icon');
    }
  });

  it("uses pixel glyphs where migrated", () => {
    expect(hasPixelIcon("close")).toBe(true);
    expect(iconSvg("close")).toContain("pixel-icon");
    expect(iconSvg("close")).toContain("currentColor");
    expect(hasPixelIcon("east")).toBe(true);
    expect(iconSvg("east")).toContain("rotate(90");
  });

  it("keeps Lucide for undrawn game icons", () => {
    expect(hasPixelIcon("heart")).toBe(false);
    expect(iconSvg("heart")).not.toContain("pixel-icon");
    expect(ICONS_TO_DRAW).toContain("heart");
    expect(ICONS_TO_DRAW).toContain("campaign");
  });
});
