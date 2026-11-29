import { describe, expect, it } from "vitest";
import {
  GALLERY_SCENES,
  TOWER_WIN_SCENE,
  WIN_SCENES,
  gallerySkyTheme,
} from "./winGalleryKit.ts";

describe("tower win gallery", () => {
  it("keeps summit out of the random win pool", () => {
    expect(WIN_SCENES).not.toContain(TOWER_WIN_SCENE);
    expect(GALLERY_SCENES).toContain(TOWER_WIN_SCENE);
  });

  it("ends the gallery with fail after summit", () => {
    expect(GALLERY_SCENES.at(-1)).toBe("fail");
    expect(GALLERY_SCENES.at(-2)).toBe(TOWER_WIN_SCENE);
  });

  it("maps summit to the bright beach sky theme", () => {
    expect(gallerySkyTheme("summit")).toBe("beach");
  });
});
