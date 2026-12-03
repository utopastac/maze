import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankAuthorTower } from "../core/blankTower.ts";
import { bindSwitchWall, paintSwitch, paintWarp, setIce, tileAt } from "../core/maze.ts";
import { addFloor } from "../core/tower.ts";
import { HOLD_PICKUP_MS, LevelEditor } from "./editor.ts";

function setupEditorDom() {
  const root = document.createElement("div");
  document.body.append(root);
  const editor = new LevelEditor(root, {
    onPlay: vi.fn(),
    onClose: vi.fn(),
    onShare: vi.fn().mockResolvedValue(true),
    onToast: vi.fn(),
  });
  return { root, editor };
}

function mockBoardGeometry(root: HTMLElement, cols = 7, rows = 7) {
  const board = root.querySelector<HTMLElement>("[data-board]")!;
  const boardWrap = root.querySelector<HTMLElement>("[data-board-wrap]")!;
  const cellW = 40;
  const cellH = 40;
  board.getBoundingClientRect = () => new DOMRect(0, 0, cols * cellW, rows * cellH);
  boardWrap.getBoundingClientRect = () => new DOMRect(0, 0, 500, 500);
  for (const cell of board.querySelectorAll<HTMLElement>("[data-cell]")) {
    const c = Number(cell.dataset.c);
    const r = Number(cell.dataset.r);
    cell.getBoundingClientRect = () => new DOMRect(c * cellW, r * cellH, cellW, cellH);
  }
  return {
    board,
    centerOf: (c: number, r: number) => ({
      clientX: (c + 0.5) * cellW,
      clientY: (r + 0.5) * cellH,
    }),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  if (!document.elementsFromPoint) {
    document.elementsFromPoint = () => [];
  }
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
  localStorage.clear();
  vi.useRealTimers();
});

describe("LevelEditor interactions", () => {
  it("shows unified tile menu on left-click with Move and right-click with any tool", () => {
    const { root, editor } = setupEditorDom();
    const tower = blankAuthorTower();
    editor.open(tower, "share");
    const { board, centerOf } = mockBoardGeometry(root, 7, 7);

    // Left-click empty cell with Move tool active -> unified menu
    const pos = centerOf(2, 3);
    board.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 10, ...pos }));
    board.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 10, ...pos }));

    const menu = root.querySelector<HTMLElement>("[data-tile-menu]")!;
    expect(menu.hidden).toBe(false);
    expect(menu.dataset.mode).toBe("place");
    expect(menu.textContent).toContain("Col 3, Row 4");
    expect(menu.querySelector('[data-context-action="marker:start"]')).toBeTruthy();
    expect(menu.querySelector('[data-context-action="marker:goal"]')).toBeTruthy();
    expect(menu.querySelector('[data-context-action="place:clear"]')).toBeNull();

    // Place Ice from the unified menu
    const iceBtn = menu.querySelector<HTMLButtonElement>('[data-context-action="place:ice"]')!;
    expect(iceBtn).toBeTruthy();
    iceBtn.click();
    expect(menu.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="2"][data-r="3"]')?.dataset.kind).toBe("ice");

    // Switch to Wall tool and right-click -> same unified menu opens
    root.querySelector<HTMLButtonElement>('[data-palette="wall"]')?.click();
    board.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...pos }));
    expect(menu.hidden).toBe(false);
    expect(menu.querySelector('[data-context-action="place:clear"]')).toBeTruthy();
    expect(menu.querySelector('[data-context-action="use-tool"]')?.textContent?.trim()).toBe("Use Ice tool");

    // Place Boost from menu -> immediately opens compact boost direction picker
    menu.querySelector<HTMLButtonElement>('[data-context-action="place:boost"]')?.click();
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="2"][data-r="3"]')?.dataset.kind).toBe("boost");
    expect(menu.hidden).toBe(false);
    expect(menu.dataset.mode).toBe("boost");
    menu.querySelector<HTMLButtonElement>('[data-context-action="dir:e"]')?.click();
    expect(menu.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="2"][data-r="3"]')?.dataset.dir).toBe("e");

    // Right click on Boost shows inline Boost direction row and Clear cell
    board.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...pos }));
    expect(menu.dataset.mode).toBe("place");
    menu.querySelector<HTMLButtonElement>('[data-context-action="dir:s"]')?.click();
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="2"][data-r="3"]')?.dataset.dir).toBe("s");

    // Right click to move Start here
    const pos2 = centerOf(1, 2);
    board.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...pos2 }));
    const startBtn = menu.querySelector<HTMLButtonElement>('[data-context-action="marker:start"]')!;
    expect(startBtn.textContent?.trim()).toBe("Start here");
    startBtn.click();
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="1"][data-r="2"]')?.dataset.kind).toBe("start");
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="0"][data-r="0"]')?.dataset.kind).toBe("floor");

    // Right click on Start to swap Start & Exit
    board.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...pos2 }));
    menu.querySelector<HTMLButtonElement>('[data-context-action="swap-ends"]')?.click();
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="6"][data-r="6"]')?.dataset.kind).toBe("start");
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="1"][data-r="2"]')?.dataset.kind).toBe("goal");

    // Use <Tile> tool from menu switches active brush
    board.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...pos }));
    menu.querySelector<HTMLButtonElement>('[data-context-action="use-tool"]')?.click();
    expect(board.dataset.brush).toBe("boost");

    // Clear cell removes the tile
    board.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ...pos }));
    menu.querySelector<HTMLButtonElement>('[data-context-action="place:clear"]')?.click();
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="2"][data-r="3"]')?.dataset.kind).toBe("floor");
  });

  it("opens unified tile menu when clicking a tile with its matching tool active", () => {
    const { root, editor } = setupEditorDom();
    const tower = blankAuthorTower();
    setIce(tower.floors[0]!, { c: 2, r: 2 });
    editor.open(tower, "share");
    const { board, centerOf } = mockBoardGeometry(root, 7, 7);

    // Select Ice tool
    root.querySelector<HTMLButtonElement>('[data-palette="ice"]')?.click();
    const pos = centerOf(2, 2);

    board.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1, ...pos }));
    board.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 1, ...pos }));

    const tileMenu = root.querySelector<HTMLElement>("[data-tile-menu]")!;
    expect(tileMenu.hidden).toBe(false);
    expect(tileMenu.dataset.mode).toBe("place");
    expect(tileMenu.querySelector('[data-context-action="place:clear"]')).toBeTruthy();
    expect(tileMenu.querySelector('[data-context-action="marker:start"]')).toBeTruthy();
    // Already using Ice tool, so redundant "Use Ice tool" button is omitted
    expect(tileMenu.querySelector('[data-context-action="use-tool"]')).toBeNull();
    // Tile itself wasn't deleted or overwritten by the click
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="2"][data-r="2"]')?.dataset.kind).toBe("ice");
  });

  it("picks up and moves a tile on press-and-hold with any tool active", () => {
    const { root, editor } = setupEditorDom();
    const tower = blankAuthorTower();
    setIce(tower.floors[0]!, { c: 2, r: 2 });
    editor.open(tower, "share");
    const { board, centerOf } = mockBoardGeometry(root, 7, 7);

    // Select Erase tool (not Move)
    root.querySelector<HTMLButtonElement>('[data-palette="erase"]')?.click();

    const from = centerOf(2, 2);
    const to = centerOf(4, 2);
    board.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 2, ...from }));
    vi.advanceTimersByTime(HOLD_PICKUP_MS);

    const sourceCell = root.querySelector<HTMLElement>('[data-cell][data-c="2"][data-r="2"]')!;
    expect(sourceCell.dataset.drop).toBe("ok");

    board.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 2, ...to }));
    board.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 2, ...to }));

    expect(root.querySelector<HTMLElement>('[data-cell][data-c="2"][data-r="2"]')?.dataset.kind).toBe("floor");
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="4"][data-r="2"]')?.dataset.kind).toBe("ice");
    // Active tool stays Erase
    expect(board.dataset.brush).toBe("erase");

    // Also test press-and-hold moving Start while Ice tool is selected
    root.querySelector<HTMLButtonElement>('[data-palette="ice"]')?.click();
    const startFrom = centerOf(0, 0);
    const startTo = centerOf(1, 0);
    board.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 3, ...startFrom }));
    vi.advanceTimersByTime(HOLD_PICKUP_MS);
    board.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 3, ...startTo }));
    board.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 3, ...startTo }));

    expect(root.querySelector<HTMLElement>('[data-cell][data-c="0"][data-r="0"]')?.dataset.kind).toBe("floor");
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="1"][data-r="0"]')?.dataset.kind).toBe("start");
  });

  it("allows moving start tile after resizing columns and rows on multi-floor levels", () => {
    const { root, editor } = setupEditorDom();
    const tower = addFloor(blankAuthorTower());
    editor.open(tower, "share");

    // Switch to floor 2
    root.querySelector<HTMLButtonElement>('[data-floor="1"]')?.click();

    // Add and remove columns and rows
    root.querySelector<HTMLButtonElement>('[data-axis="cols"][data-delta="1"]')?.click();
    root.querySelector<HTMLButtonElement>('[data-axis="rows"][data-delta="1"]')?.click();
    root.querySelector<HTMLButtonElement>('[data-axis="cols"][data-delta="-1"]')?.click();
    root.querySelector<HTMLButtonElement>('[data-axis="rows"][data-delta="-1"]')?.click();

    const { board, centerOf } = mockBoardGeometry(root, 7, 7);
    // Floor 2 landing starts at (6, 6); drag it to (1, 1) with Move tool
    const from = centerOf(6, 6);
    const to = centerOf(1, 1);
    board.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 4, ...from }));
    board.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 4, ...to }));
    board.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 4, ...to }));

    expect(root.querySelector<HTMLElement>('[data-cell][data-c="1"][data-r="1"]')?.dataset.kind).toBe("start");
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="6"][data-r="6"]')?.dataset.kind).toBe("floor");

    // Trigger Play to inspect exported tower state
    root.querySelector<HTMLButtonElement>("[data-play]")?.click();
    expect(tileAt(tower.floors[1]!, 1, 1)).toBeUndefined();
  });

  it("keeps start movable even when deleting a column breaks a switch wall or warp pair", () => {
    const { root, editor } = setupEditorDom();
    const tower = blankAuthorTower();
    const floor = tower.floors[0]!;
    paintSwitch(floor, { c: 1, r: 1 });
    bindSwitchWall(floor, { axis: "v", c: 5, r: 1 });
    paintWarp(floor, { c: 2, r: 2 });
    paintWarp(floor, { c: 6, r: 2 });
    editor.open(tower, "share");

    // Delete last column — breaks the linked switch wall and removes one warp end
    root.querySelector<HTMLButtonElement>('[data-axis="cols"][data-delta="-1"]')?.click();
    expect(root.querySelector<HTMLElement>("[data-cols]")?.textContent).toBe("6");

    const { board, centerOf } = mockBoardGeometry(root, 6, 7);
    const from = centerOf(0, 0);
    const to = centerOf(3, 0);
    board.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 5, ...from }));
    board.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerId: 5, ...to }));
    board.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, button: 0, pointerId: 5, ...to }));

    expect(root.querySelector<HTMLElement>('[data-cell][data-c="3"][data-r="0"]')?.dataset.kind).toBe("start");
    expect(root.querySelector<HTMLElement>('[data-cell][data-c="0"][data-r="0"]')?.dataset.kind).toBe("floor");
  });
});
