import { afterEach, describe, expect, it } from "vitest";
import {
  EDITOR_GUIDE_PAGES,
  EDITOR_GUIDE_TIPS,
  buildGuidePage,
  hasSeenEditorGuide,
  markEditorGuideSeen,
} from "./editorGuide.ts";

afterEach(() => {
  localStorage.clear();
});

describe("editorGuide prefs", () => {
  it("starts unseen and marks seen", () => {
    expect(hasSeenEditorGuide()).toBe(false);
    markEditorGuideSeen();
    expect(hasSeenEditorGuide()).toBe(true);
  });
});

describe("EDITOR_GUIDE_PAGES", () => {
  it("keeps the overview tips on the first page", () => {
    expect(EDITOR_GUIDE_PAGES[0]?.tips).toEqual(EDITOR_GUIDE_TIPS);
    expect(EDITOR_GUIDE_PAGES.length).toBeGreaterThan(1);
  });
});

describe("buildGuidePage", () => {
  it("renders overview tips", () => {
    const page = buildGuidePage(EDITOR_GUIDE_PAGES[0]!);
    expect(page.textContent).toContain(EDITOR_GUIDE_TIPS[0]!.title);
  });

  it("renders chips for build page", () => {
    const build = EDITOR_GUIDE_PAGES.find((page) => page.id === "build");
    expect(build).toBeTruthy();
    const page = buildGuidePage(build!);
    const chips = page.querySelectorAll("[data-tex]");
    expect(chips.length).toBe(build!.chips!.length);
  });
});
