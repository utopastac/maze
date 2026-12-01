import { MAZE_MAX, MAZE_MIN, type Maze, type WallAxis } from "../core/maze.ts";
import { setTip } from "./kit/index.ts";

export interface InnerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function boardInnerRect(board: HTMLElement): InnerRect | null {
  const rect = board.getBoundingClientRect();
  const style = getComputedStyle(board);
  const left = parseFloat(style.borderLeftWidth) || 0;
  const top = parseFloat(style.borderTopWidth) || 0;
  const right = parseFloat(style.borderRightWidth) || 0;
  const bottom = parseFloat(style.borderBottomWidth) || 0;
  const width = rect.width - left - right;
  const height = rect.height - top - bottom;
  if (width <= 0 || height <= 0) return null;
  return {
    left: rect.left + left,
    top: rect.top + top,
    width,
    height,
  };
}

export function cellAtPoint(
  rect: InnerRect | null,
  x: number,
  y: number,
  cols: number,
  rows: number,
): { c: number; r: number } | null {
  if (!rect || rect.width <= 0 || rect.height <= 0 || cols <= 0 || rows <= 0) return null;
  const localX = x - rect.left;
  const localY = y - rect.top;
  if (localX < 0 || localY < 0 || localX >= rect.width || localY >= rect.height) return null;
  const c = Math.floor((localX / rect.width) * cols);
  const r = Math.floor((localY / rect.height) * rows);
  if (c < 0 || r < 0 || c >= cols || r >= rows) return null;
  return { c, r };
}

export function axisIndexAtPoint(
  rect: InnerRect | null,
  x: number,
  y: number,
  axis: WallAxis,
  cols: number,
  rows: number,
): number {
  const active = axis === "v" ? rows : cols;
  if (!rect || active <= 0) return 0;
  const size = axis === "v" ? rect.height : rect.width;
  const local = axis === "v" ? y - rect.top : x - rect.left;
  const index = Math.floor((local / Math.max(size, 1)) * active);
  return Math.min(active - 1, Math.max(0, index));
}

type LineDrag = {
  kind: "col" | "row";
  from: number;
  over: number;
  moved: boolean;
  pointerId: number;
};

export interface EditorGridChromeElements {
  board: HTMLElement;
  sheet: HTMLElement;
  playFrame: HTMLElement;
  chrome: HTMLElement;
  colRail: HTMLElement;
  rowRail: HTMLElement;
  gapBtn: HTMLButtonElement;
  gapLine: HTMLElement;
  edgeSouth: HTMLButtonElement;
  edgeEast: HTMLButtonElement;
  deleteBtn: HTMLButtonElement;
  selectBox: HTMLElement;
}

export interface EditorGridChromeHost {
  draft: () => Maze;
  isBusy: () => boolean;
  isPairing: () => boolean;
  hideTileMenu: () => void;
  onInsert: (kind: "col" | "row", at: number) => void;
  onRemove: (kind: "col" | "row", index: number) => void;
  onMove: (kind: "col" | "row", from: number, to: number) => void;
}

/**
 * Owns the board's outer row/column rails, drag-to-reorder handles,
 * gap-insert pill, edge append pills, and line-selection chrome.
 */
export class EditorGridChrome {
  private readonly els: EditorGridChromeElements;
  private readonly cells: ReadonlyMap<string, HTMLButtonElement>;
  private readonly host: EditorGridChromeHost;
  private lineSelect: { kind: "col" | "row"; index: number } | null = null;
  private railHover: { col: number | null; row: number | null } = { col: null, row: null };
  private lineDrag: LineDrag | null = null;

  constructor(
    els: EditorGridChromeElements,
    cells: ReadonlyMap<string, HTMLButtonElement>,
    host: EditorGridChromeHost,
  ) {
    this.els = els;
    this.cells = cells;
    this.host = host;

    this.els.edgeSouth.addEventListener("click", () => this.host.onInsert("row", this.host.draft().rows));
    this.els.edgeEast.addEventListener("click", () => this.host.onInsert("col", this.host.draft().cols));
    this.els.gapBtn.addEventListener("click", () => {
      const kind = this.els.gapBtn.dataset.kind === "col" ? "col" : "row";
      const at = Number(this.els.gapBtn.dataset.at);
      if (!Number.isInteger(at)) return;
      this.host.onInsert(kind, at);
    });
    this.els.deleteBtn.addEventListener("click", () => {
      if (!this.lineSelect) return;
      this.host.onRemove(this.lineSelect.kind, this.lineSelect.index);
    });
    this.els.colRail.addEventListener("pointerdown", (event) => this.onHandlePointerDown(event, "col"));
    this.els.rowRail.addEventListener("pointerdown", (event) => this.onHandlePointerDown(event, "row"));
    this.els.colRail.addEventListener("pointermove", this.onLinePointerMove);
    this.els.rowRail.addEventListener("pointermove", this.onLinePointerMove);
    this.els.colRail.addEventListener("pointerup", this.onLinePointerUp);
    this.els.rowRail.addEventListener("pointerup", this.onLinePointerUp);
    this.els.colRail.addEventListener("pointercancel", this.onLinePointerUp);
    this.els.rowRail.addEventListener("pointercancel", this.onLinePointerUp);
    this.els.sheet.addEventListener("pointermove", this.onSheetPointerMove);
    this.els.sheet.addEventListener("pointerleave", this.onSheetPointerLeave);
  }

  get selectedLine(): { kind: "col" | "row"; index: number } | null {
    return this.lineSelect;
  }

  get isDragging(): boolean {
    return this.lineDrag !== null;
  }

  get deleteDisabled(): boolean {
    return this.els.deleteBtn.disabled;
  }

  cellAt(x: number, y: number): { c: number; r: number } | null {
    const draft = this.host.draft();
    return cellAtPoint(boardInnerRect(this.els.board), x, y, draft.cols, draft.rows);
  }

  alongIndex(x: number, y: number, axis: WallAxis): number {
    const draft = this.host.draft();
    return axisIndexAtPoint(boardInnerRect(this.els.board), x, y, axis, draft.cols, draft.rows);
  }

  clearSelection(): void {
    this.lineSelect = null;
    this.sync();
  }

  hideGap(): void {
    this.els.gapBtn.hidden = true;
    this.els.gapLine.hidden = true;
    delete this.els.sheet.dataset.gap;
  }

  reset(): void {
    this.lineDrag = null;
    this.lineSelect = null;
    this.railHover = { col: null, row: null };
    this.hideGap();
    delete this.els.chrome.dataset.dragging;
  }

  sync(): void {
    const { cols, rows } = this.host.draft();
    for (const el of [this.els.chrome, this.els.playFrame, this.els.sheet]) {
      el.style.setProperty("--cols", String(cols));
      el.style.setProperty("--rows", String(rows));
    }
    this.els.edgeSouth.disabled = rows >= MAZE_MAX;
    this.els.edgeEast.disabled = cols >= MAZE_MAX;

    if (
      this.lineSelect
      && (
        (this.lineSelect.kind === "col" && this.lineSelect.index >= cols)
        || (this.lineSelect.kind === "row" && this.lineSelect.index >= rows)
      )
    ) {
      this.lineSelect = null;
    }

    for (const handle of this.els.colRail.querySelectorAll<HTMLButtonElement>("[data-handle]")) {
      const index = Number(handle.dataset.index);
      handle.dataset.selected = this.lineSelect?.kind === "col" && this.lineSelect.index === index ? "true" : "";
      handle.dataset.hot = this.railHover.col === index ? "true" : "";
    }
    for (const handle of this.els.rowRail.querySelectorAll<HTMLButtonElement>("[data-handle]")) {
      const index = Number(handle.dataset.index);
      handle.dataset.selected = this.lineSelect?.kind === "row" && this.lineSelect.index === index ? "true" : "";
      handle.dataset.hot = this.railHover.row === index ? "true" : "";
    }

    this.syncLineHighlight();
  }

  selectLine(kind: "col" | "row", index: number): void {
    const draft = this.host.draft();
    if (kind === "col" && (index < 0 || index >= draft.cols)) return;
    if (kind === "row" && (index < 0 || index >= draft.rows)) return;
    this.lineSelect = { kind, index };
    this.hideGap();
    this.host.hideTileMenu();
    this.sync();
  }

  private onHandlePointerDown = (event: PointerEvent, kind: "col" | "row"): void => {
    if (event.button !== 0 || this.host.isPairing()) return;
    const handle = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-handle]");
    if (!handle || handle.disabled) return;
    const index = Number(handle.dataset.index);
    if (!Number.isInteger(index)) return;
    event.preventDefault();
    event.stopPropagation();
    this.host.hideTileMenu();
    this.hideGap();
    this.lineDrag = { kind, from: index, over: index, moved: false, pointerId: event.pointerId };
    this.selectLine(kind, index);
    handle.setPointerCapture(event.pointerId);
    this.els.chrome.dataset.dragging = kind;
  };

  private onLinePointerMove = (event: PointerEvent): void => {
    const drag = this.lineDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const active = boardInnerRect(this.els.board);
    if (!active) return;
    const draft = this.host.draft();
    const count = drag.kind === "col" ? draft.cols : draft.rows;
    const span = drag.kind === "col" ? active.width : active.height;
    const local = drag.kind === "col" ? event.clientX - active.left : event.clientY - active.top;
    const over = Math.min(count - 1, Math.max(0, Math.floor(local / Math.max(span / count, 1))));
    if (over === drag.over) return;
    drag.over = over;
    drag.moved = over !== drag.from;
    this.selectLine(drag.kind, over);
  };

  private onLinePointerUp = (event: PointerEvent): void => {
    const drag = this.lineDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this.lineDrag = null;
    delete this.els.chrome.dataset.dragging;
    if (drag.moved && drag.over !== drag.from) {
      this.host.onMove(drag.kind, drag.from, drag.over);
      this.selectLine(drag.kind, drag.over);
      return;
    }
    this.selectLine(drag.kind, drag.from);
  };

  private onSheetPointerMove = (event: PointerEvent): void => {
    if (this.host.isBusy() || this.lineDrag || this.host.isPairing()) return;
    const target = event.target as Element | null;
    const onChromeControl = target?.closest<HTMLElement>(
      "[data-gap-btn], [data-append], [data-delete-line], [data-handle]",
    );
    if (onChromeControl?.hasAttribute("data-gap-btn")) {
      if (!this.els.gapBtn.hidden) this.els.gapLine.hidden = false;
      this.clearRailHover();
      return;
    }
    if (onChromeControl && !onChromeControl.hasAttribute("data-handle")) return;

    const active = boardInnerRect(this.els.board);
    if (!active) {
      this.hideGap();
      this.els.sheet.dataset.edge = "";
      this.clearRailHover();
      return;
    }
    const { cols, rows } = this.host.draft();
    const cellW = active.width / cols;
    const cellH = active.height / rows;
    const x = event.clientX - active.left;
    const y = event.clientY - active.top;
    const rail = 34;
    const frame = parseFloat(getComputedStyle(this.els.sheet).getPropertyValue("--frame")) || 8;
    const edge = frame + 28;
    const gapHit = 12;

    const inRailX = x >= -rail && x < Math.min(cellW * 0.55, 40);
    const inRailY = y >= -rail && y < Math.min(cellH * 0.55, 40);
    const inBoard = x >= 0 && y >= 0 && x <= active.width && y <= active.height;

    let gap: { kind: "col" | "row"; at: number } | null = null;
    if (cols < MAZE_MAX && (inBoard || inRailY) && y >= -rail && y <= active.height + edge) {
      for (let at = 0; at <= cols; at += 1) {
        if (Math.abs(x - at * cellW) <= gapHit) {
          gap = { kind: "col", at };
          break;
        }
      }
    }
    if (!gap && rows < MAZE_MAX && (inBoard || inRailX) && x >= -rail && x <= active.width + edge) {
      for (let at = 0; at <= rows; at += 1) {
        if (Math.abs(y - at * cellH) <= gapHit) {
          gap = { kind: "row", at };
          break;
        }
      }
    }

    if (gap) {
      this.showGap(gap.kind, gap.at, active, cellW, cellH);
      this.clearRailHover();
      this.els.sheet.dataset.edge = "";
      this.els.sheet.dataset.hot = "true";
      return;
    }

    this.hideGap();

    let hoverCol: number | null = null;
    let hoverRow: number | null = null;
    if (onChromeControl?.hasAttribute("data-handle")) {
      const kind = onChromeControl.dataset.handle === "row" ? "row" : "col";
      const index = Number(onChromeControl.dataset.index);
      if (kind === "col") hoverCol = index;
      else hoverRow = index;
    } else {
      if (inBoard || inRailY) {
        const col = Math.floor(x / cellW);
        if (col >= 0 && col < cols) hoverCol = col;
      }
      if (inBoard || inRailX) {
        const row = Math.floor(y / cellH);
        if (row >= 0 && row < rows) hoverRow = row;
      }
      if (inRailY && !inBoard) hoverRow = null;
      if (inRailX && !inBoard) hoverCol = null;
    }
    this.setRailHover(hoverCol, hoverRow);

    let edgeMode: "" | "south" | "east" | "both" = "";
    if (x >= 0 && x <= active.width && y >= active.height - edge && y <= active.height + edge + 10) {
      edgeMode = "south";
    }
    if (y >= 0 && y <= active.height && x >= active.width - edge && x <= active.width + edge + 10) {
      edgeMode = edgeMode === "south" ? "both" : "east";
    }
    this.els.sheet.dataset.edge = edgeMode;
    this.els.sheet.dataset.hot = inBoard || inRailX || inRailY || edgeMode !== "" ? "true" : "";
  };

  private onSheetPointerLeave = (): void => {
    this.hideGap();
    this.els.sheet.dataset.edge = "";
    this.els.sheet.dataset.hot = "";
    this.clearRailHover();
  };

  private setRailHover(col: number | null, row: number | null): void {
    if (this.railHover.col === col && this.railHover.row === row) return;
    this.railHover = { col, row };
    for (const handle of this.els.colRail.querySelectorAll<HTMLButtonElement>("[data-handle]")) {
      const index = Number(handle.dataset.index);
      handle.dataset.hot = col === index ? "true" : "";
    }
    for (const handle of this.els.rowRail.querySelectorAll<HTMLButtonElement>("[data-handle]")) {
      const index = Number(handle.dataset.index);
      handle.dataset.hot = row === index ? "true" : "";
    }
    this.syncLineHighlight();
  }

  private clearRailHover(): void {
    this.setRailHover(null, null);
  }

  /** Selected line, or a single-axis rail hover (about to drag). */
  private activeLine(): { kind: "col" | "row"; index: number; peek: boolean } | null {
    if (this.lineSelect) return { ...this.lineSelect, peek: false };
    const { col, row } = this.railHover;
    if (col !== null && row === null) return { kind: "col", index: col, peek: true };
    if (row !== null && col === null) return { kind: "row", index: row, peek: true };
    return null;
  }

  private syncLineHighlight(): void {
    const { cols, rows } = this.host.draft();
    const canDeleteCol = cols > MAZE_MIN;
    const canDeleteRow = rows > MAZE_MIN;
    const line = this.activeLine();

    for (const cell of this.cells.values()) delete cell.dataset.line;

    if (!line || (line.kind === "col" && line.index >= cols) || (line.kind === "row" && line.index >= rows)) {
      this.els.selectBox.hidden = true;
      delete this.els.selectBox.dataset.peek;
      if (!this.lineSelect) this.els.deleteBtn.hidden = true;
      return;
    }

    const { kind, index, peek } = line;
    this.els.selectBox.hidden = false;
    if (peek) this.els.selectBox.dataset.peek = "true";
    else delete this.els.selectBox.dataset.peek;
    this.els.selectBox.dataset.kind = kind;

    if (kind === "col") {
      this.els.selectBox.style.left = `calc(${index} / var(--cols) * 100%)`;
      this.els.selectBox.style.top = "0";
      this.els.selectBox.style.width = `calc(100% / var(--cols))`;
      this.els.selectBox.style.height = "100%";
    } else {
      this.els.selectBox.style.left = "0";
      this.els.selectBox.style.top = `calc(${index} / var(--rows) * 100%)`;
      this.els.selectBox.style.width = "100%";
      this.els.selectBox.style.height = `calc(100% / var(--rows))`;
    }

    if (peek) {
      this.els.deleteBtn.hidden = true;
    } else {
      this.els.deleteBtn.hidden = false;
      this.els.deleteBtn.disabled = kind === "col" ? !canDeleteCol : !canDeleteRow;
      const deleteLabel = kind === "col" ? `Delete column ${index + 1}` : `Delete row ${index + 1}`;
      this.els.deleteBtn.setAttribute("aria-label", deleteLabel);
      setTip(
        this.els.deleteBtn,
        `${deleteLabel}\nRemove this ${kind === "col" ? "column" : "row"} from the board.`,
        kind === "col" ? "top" : "left",
      );
      if (kind === "col") {
        this.els.deleteBtn.style.left = `calc((${index} + 0.5) / var(--cols) * 100%)`;
        this.els.deleteBtn.style.top = "0";
        this.els.deleteBtn.style.transform = "translate(-50%, calc(-100% - 8px))";
      } else {
        this.els.deleteBtn.style.left = "0";
        this.els.deleteBtn.style.top = `calc((${index} + 0.5) / var(--rows) * 100%)`;
        this.els.deleteBtn.style.transform = "translate(calc(-100% - 8px), -50%)";
      }
    }

    for (const cell of this.cells.values()) {
      const match = kind === "col"
        ? Number(cell.dataset.c) === index
        : Number(cell.dataset.r) === index;
      if (match) cell.dataset.line = "true";
    }
  }

  private showGap(
    kind: "col" | "row",
    at: number,
    active: InnerRect,
    cellW: number,
    cellH: number,
  ): void {
    const draft = this.host.draft();
    const chrome = this.els.chrome.getBoundingClientRect();
    const frame = parseFloat(getComputedStyle(this.els.sheet).getPropertyValue("--frame")) || 8;
    const outside = frame + 18;
    this.els.gapBtn.hidden = false;
    this.els.gapLine.hidden = true;
    this.els.gapBtn.dataset.kind = kind;
    this.els.gapBtn.dataset.at = String(at);
    this.els.sheet.dataset.gap = kind;
    if (kind === "row") {
      const y = active.top - chrome.top + at * cellH;
      this.els.gapLine.style.left = `${active.left - chrome.left}px`;
      this.els.gapLine.style.top = `${y}px`;
      this.els.gapLine.style.width = `${active.width}px`;
      this.els.gapLine.style.height = "2px";
      if (at <= 0) {
        this.els.gapBtn.style.left = `${active.left - chrome.left + active.width / 2}px`;
        this.els.gapBtn.style.top = `${active.top - chrome.top - outside}px`;
      } else if (at >= draft.rows) {
        this.els.gapBtn.style.left = `${active.left - chrome.left + active.width / 2}px`;
        this.els.gapBtn.style.top = `${active.top - chrome.top + active.height + outside}px`;
      } else {
        this.els.gapBtn.style.left = `${active.left - chrome.left - outside}px`;
        this.els.gapBtn.style.top = `${y}px`;
      }
      const rowLabel = at === 0 ? "Add a row above" : at >= draft.rows ? "Add a row below" : "Insert a row";
      this.els.gapBtn.setAttribute("aria-label", rowLabel);
      setTip(
        this.els.gapBtn,
        `${rowLabel}\nGrow the board here without clearing existing tiles.`,
        at <= 0 ? "bottom" : at >= draft.rows ? "top" : "right",
      );
    } else {
      const x = active.left - chrome.left + at * cellW;
      this.els.gapLine.style.left = `${x}px`;
      this.els.gapLine.style.top = `${active.top - chrome.top}px`;
      this.els.gapLine.style.width = "2px";
      this.els.gapLine.style.height = `${active.height}px`;
      if (at <= 0) {
        this.els.gapBtn.style.left = `${active.left - chrome.left - outside}px`;
        this.els.gapBtn.style.top = `${active.top - chrome.top + active.height / 2}px`;
      } else if (at >= draft.cols) {
        this.els.gapBtn.style.left = `${active.left - chrome.left + active.width + outside}px`;
        this.els.gapBtn.style.top = `${active.top - chrome.top + active.height / 2}px`;
      } else {
        this.els.gapBtn.style.left = `${x}px`;
        this.els.gapBtn.style.top = `${active.top - chrome.top - outside}px`;
      }
      const colLabel = at === 0 ? "Add a column left" : at >= draft.cols ? "Add a column right" : "Insert a column";
      this.els.gapBtn.setAttribute("aria-label", colLabel);
      setTip(
        this.els.gapBtn,
        `${colLabel}\nGrow the board here without clearing existing tiles.`,
        at <= 0 ? "right" : at >= draft.cols ? "left" : "bottom",
      );
    }
  }
}
