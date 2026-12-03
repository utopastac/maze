import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyFloor } from "../core/maze.ts";
import { Hud } from "./hud.ts";
import { TowerPause } from "./towerPause.ts";

beforeEach(() => {
  if (!window.matchMedia) {
    window.matchMedia = () =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("Hud share control", () => {
  it("shows share next to pause only when enabled and invokes onShare", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const onShare = vi.fn();
    const hud = new Hud(root, {
      onHome: vi.fn(),
      onSettings: vi.fn(),
      onEdit: vi.fn(),
      onAuthor: vi.fn(),
      onWins: vi.fn(),
      onWinScene: vi.fn(),
      onShare,
      onPause: vi.fn(),
    });

    const shareBtn = root.querySelector<HTMLButtonElement>("[data-share]")!;
    const pauseBtn = root.querySelector<HTMLButtonElement>("[data-pause]")!;
    expect(shareBtn).toBeTruthy();
    expect(pauseBtn).toBeTruthy();
    expect(shareBtn.hidden).toBe(true);
    expect(shareBtn.nextElementSibling).toBe(pauseBtn);

    hud.setPauseAvailable(true);
    hud.setShareAvailable(true);
    expect(shareBtn.hidden).toBe(false);
    expect(pauseBtn.hidden).toBe(false);

    shareBtn.click();
    expect(onShare).toHaveBeenCalledTimes(1);

    hud.setShareAvailable(false);
    expect(shareBtn.hidden).toBe(true);
  });
});

describe("TowerPause share control", () => {
  it("shows share on custom free-play levels and hides it on campaign or random levels", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const onShareLevel = vi.fn();
    const pause = new TowerPause(root, {
      onResume: vi.fn(),
      onQuit: vi.fn(),
      onSave: vi.fn(),
      onSaveLeave: vi.fn(),
      onClearSave: vi.fn(),
      onNewRun: vi.fn(),
      onRemix: vi.fn(),
      onSaveLevel: vi.fn(),
      onShareLevel,
    });

    const maze = emptyFloor(5, 5);
    pause.show({
      mode: "free",
      floor: 1,
      total: 1,
      lives: 3,
      seconds: 12.4,
      sizes: [5],
      themes: ["futuristic"],
      maze,
      showGoal: true,
      landing: false,
      hasSave: false,
      canShare: true,
    });

    const shareBtn = root.querySelector<HTMLButtonElement>("[data-share-level]")!;
    expect(shareBtn).toBeTruthy();
    expect(shareBtn.hidden).toBe(false);
    shareBtn.click();
    expect(onShareLevel).toHaveBeenCalledTimes(1);

    pause.update({
      mode: "free",
      floor: 1,
      total: 1,
      lives: 3,
      seconds: 12.4,
      sizes: [5],
      themes: ["futuristic"],
      maze,
      showGoal: true,
      landing: false,
      hasSave: false,
      canShare: false,
    });
    expect(shareBtn.hidden).toBe(true);

    pause.update({
      mode: "campaign",
      floor: 1,
      total: 100,
      lives: 3,
      seconds: 12.4,
      sizes: [5],
      themes: ["futuristic"],
      maze,
      showGoal: false,
      landing: false,
      hasSave: false,
      canShare: true,
    });
    expect(shareBtn.hidden).toBe(true);
  });
});
