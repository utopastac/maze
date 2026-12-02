import artCreate from "./icons/home/create.png";
import artSaved from "./icons/home/saved.png";
import { buttonClassAttr } from "./kit/index.ts";
import styles from "./editor.module.css";

const STORAGE_KEY = "maze.editorGuideSeen";

export function hasSeenEditorGuide(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markEditorGuideSeen(): void {
  try {
    localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Private mode can reject writes; still dismiss for this session.
  }
}

/** CSS texture keys installed by `installTilePreviewCss`. */
export type GuideTexId =
  | "pit"
  | "boost"
  | "warp"
  | "ice"
  | "crumble"
  | "block"
  | "switch"
  | "start"
  | "goal"
  | "heart"
  | "coin"
  | "star"
  | "wings"
  | "ghost";

export type GuideChip = {
  label: string;
  tex: GuideTexId;
};

export type GuidePage = {
  id: string;
  title: string;
  /** Large hero image (home art / promotional). */
  hero?: string;
  /** Overview tip list — page 0. */
  tips?: readonly { title: string; body: string }[];
  /** Detail paragraphs for concept pages. */
  body?: readonly string[];
  /** Tile / pickup chips drawn with game textures. */
  chips?: readonly GuideChip[];
};

export const EDITOR_GUIDE_TIPS: readonly { title: string; body: string }[] = [
  {
    title: "Tools",
    body: "Pick a tool on the left, then paint on the board. Move lets you click a cell for options or drag tiles and row/column handles.",
  },
  {
    title: "Build",
    body: "Walls and gates shape the path. Pits, boosts, warps, ice, crumble, blocks, and switches add hazards and shortcuts.",
  },
  {
    title: "Power-ups",
    body: "Hearts, coins, stars, wings, and ghosts go on open floor tiles. The heart budget under the level name is how many lives play starts with.",
  },
  {
    title: "Finish",
    body: "Save keeps the level on this device. Play drops you into a test run. Share (when available) copies a link you can send.",
  },
];

export const EDITOR_GUIDE_PAGES: readonly GuidePage[] = [
  {
    id: "overview",
    title: "Level editor",
    hero: artCreate,
    tips: EDITOR_GUIDE_TIPS,
  },
  {
    id: "tools",
    title: "Tools & board",
    hero: artCreate,
    body: [
      "Move is your default — click a cell for start, goal, hatch, or tile options. Drag tiles to relocate them, or drag the row and column handles to reorder the grid.",
      "Erase clears paint and walls. Wall and Gate tools draw on edges: click or drag along a seam. Gates are one-way; click again to flip the direction, or erase to remove them.",
      "Cols / Rows steppers grow or shrink the board. The + pills on the south and east edges append a row or column.",
    ],
    chips: [
      { label: "Start", tex: "start" },
      { label: "Goal", tex: "goal" },
    ],
  },
  {
    id: "build",
    title: "Build pieces",
    body: [
      "Pit drops the ball through to the floor below (or a fail if it’s the last). Block is a solid cube the ball can’t cross.",
      "Boost launches along its arrows — click a boost to rotate, or use the direction menu. Ice is slick. Crumble holds briefly, then breaks (it resets when a life is lost).",
      "Warp links two cells of the same color — click twice to pair. Switch places a plate, then the wall it opens when the ball stops on it.",
    ],
    chips: [
      { label: "Pit", tex: "pit" },
      { label: "Boost", tex: "boost" },
      { label: "Warp", tex: "warp" },
      { label: "Ice", tex: "ice" },
      { label: "Crumble", tex: "crumble" },
      { label: "Block", tex: "block" },
      { label: "Switch", tex: "switch" },
    ],
  },
  {
    id: "power",
    title: "Power-ups",
    body: [
      "Heart adds a life when picked up. Coin is for score and the HUD counter — place as many as you like.",
      "Star grows the ball and lets it smash interior walls for a short time. Wings hover over pits. Ghost phases through interior walls (not pits).",
      "Set starting lives with the heart stepper beside the level name. That budget is how many hearts play begins with before pickups.",
    ],
    chips: [
      { label: "Heart", tex: "heart" },
      { label: "Coin", tex: "coin" },
      { label: "Star", tex: "star" },
      { label: "Wings", tex: "wings" },
      { label: "Ghost", tex: "ghost" },
    ],
  },
  {
    id: "finish",
    title: "Look & finish",
    hero: artSaved,
    body: [
      "Theme and Sky change the look of the current floor. Floor settings can enable custom physics (tilt strength, friction) for that floor only.",
      "Undo / Redo cover paint and structure edits. Random carves a fresh maze; Clear wipes interior walls and paint but keeps start and goal.",
      "Save stores the level on this device. Play jumps into a test run. Share (in share mode) copies a link. Open this guide anytime with the i button.",
    ],
  },
];

export type EditorGuideRoots = {
  root: HTMLElement;
  title: HTMLElement;
  body: HTMLElement;
  back: HTMLButtonElement;
  next: HTMLButtonElement;
  dots: HTMLElement;
};

/** First-use / help overlay for the level editor — multi-page tour. */
export class EditorGuidePanel {
  private readonly roots: EditorGuideRoots;
  private page = 0;

  constructor(roots: EditorGuideRoots) {
    this.roots = roots;
    this.roots.back.addEventListener("click", () => this.go(-1));
    this.roots.next.addEventListener("click", () => {
      if (this.page >= EDITOR_GUIDE_PAGES.length - 1) this.hide();
      else this.go(1);
    });
    this.mountDots();
    this.render();
  }

  isOpen(): boolean {
    return !this.roots.root.hidden;
  }

  show(): void {
    this.page = 0;
    this.render();
    this.roots.root.hidden = false;
  }

  hide(markSeen = true): void {
    this.roots.root.hidden = true;
    if (markSeen) markEditorGuideSeen();
  }

  /** Arrow keys while the guide is open. Returns true if handled. */
  handleKey(key: string): boolean {
    if (!this.isOpen()) return false;
    if (key === "ArrowRight" || key === "ArrowDown") {
      if (this.page >= EDITOR_GUIDE_PAGES.length - 1) this.hide();
      else this.go(1);
      return true;
    }
    if (key === "ArrowLeft" || key === "ArrowUp") {
      this.go(-1);
      return true;
    }
    return false;
  }

  private go(delta: number): void {
    const next = this.page + delta;
    if (next < 0 || next >= EDITOR_GUIDE_PAGES.length) return;
    this.page = next;
    this.render();
  }

  private mountDots(): void {
    this.roots.dots.replaceChildren();
    EDITOR_GUIDE_PAGES.forEach((_, index) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = styles.guideDot;
      dot.setAttribute("aria-label", `Page ${index + 1}`);
      dot.addEventListener("click", () => {
        this.page = index;
        this.render();
      });
      this.roots.dots.append(dot);
    });
  }

  private render(): void {
    const page = EDITOR_GUIDE_PAGES[this.page];
    if (!page) return;
    this.roots.title.textContent = page.title;
    this.roots.body.replaceChildren(buildGuidePage(page));

    const atStart = this.page === 0;
    const atEnd = this.page >= EDITOR_GUIDE_PAGES.length - 1;
    this.roots.back.disabled = atStart;
    this.roots.back.style.visibility = atStart ? "hidden" : "visible";
    this.roots.next.textContent = atEnd ? "Got it" : "Next";
    this.roots.next.className = buttonClassAttr(
      "pill",
      atEnd ? "accent" : "default",
      styles.guideNavBtn,
    );

    const dots = this.roots.dots.querySelectorAll<HTMLButtonElement>(`.${styles.guideDot}`);
    dots.forEach((dot, index) => {
      const on = index === this.page;
      dot.dataset.active = on ? "true" : "";
      dot.setAttribute("aria-current", on ? "true" : "false");
    });
  }
}

export function buildGuidePage(page: GuidePage): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = styles.guidePage;

  if (page.hero) {
    const hero = document.createElement("div");
    hero.className = styles.guideHero;
    const img = document.createElement("img");
    img.src = page.hero;
    img.alt = "";
    img.draggable = false;
    hero.append(img);
    wrap.append(hero);
  }

  if (page.tips) {
    const list = document.createElement("ul");
    list.className = styles.guideTips;
    for (const tip of page.tips) {
      const item = document.createElement("li");
      item.className = styles.guideTip;
      const title = document.createElement("strong");
      title.className = styles.guideTipTitle;
      title.textContent = tip.title;
      const body = document.createElement("p");
      body.className = styles.guideTipBody;
      body.textContent = tip.body;
      item.append(title, body);
      list.append(item);
    }
    wrap.append(list);
  }

  if (page.body) {
    const copy = document.createElement("div");
    copy.className = styles.guideCopy;
    for (const paragraph of page.body) {
      const p = document.createElement("p");
      p.className = styles.guideBody;
      p.textContent = paragraph;
      copy.append(p);
    }
    wrap.append(copy);
  }

  if (page.chips?.length) {
    const row = document.createElement("ul");
    row.className = styles.guideChips;
    row.setAttribute("aria-label", "Examples");
    for (const chip of page.chips) {
      const item = document.createElement("li");
      item.className = styles.guideChip;
      const glyph = document.createElement("span");
      glyph.className = styles.guideChipGlyph;
      glyph.dataset.tex = chip.tex;
      glyph.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.className = styles.guideChipLabel;
      label.textContent = chip.label;
      item.append(glyph, label);
      row.append(item);
    }
    wrap.append(row);
  }

  return wrap;
}
