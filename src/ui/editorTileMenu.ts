import { isCollectibleKind, type Direction } from "../core/maze.ts";
import styles from "./editor.module.css";
import { EDITOR_TIPS, toolTip } from "./editorTips.ts";
import { DIRECTION_TOOLS, PALETTE, type PaletteKind } from "./editorTools.ts";
import { iconSvg } from "./icons.ts";
import { setTip } from "./kit/index.ts";

export interface EditorTileMenuDeps {
  menu: HTMLElement;
  boardWrap: HTMLElement;
  cells: ReadonlyMap<string, HTMLButtonElement>;
  onPlace: (kind: PaletteKind | "clear") => void;
  onPickBoostDir: (dir: Direction) => void;
}

/** Floating cell context menu for placing tiles or picking boost directions. */
export class EditorTileMenu {
  private readonly menu: HTMLElement;
  private readonly boardWrap: HTMLElement;
  private readonly cells: ReadonlyMap<string, HTMLButtonElement>;
  private readonly onPlace: (kind: PaletteKind | "clear") => void;
  private readonly onPickBoostDir: (dir: Direction) => void;
  private targetAt: { c: number; r: number } | null = null;

  constructor(deps: EditorTileMenuDeps) {
    this.menu = deps.menu;
    this.boardWrap = deps.boardWrap;
    this.cells = deps.cells;
    this.onPlace = deps.onPlace;
    this.onPickBoostDir = deps.onPickBoostDir;
    this.menu.addEventListener("click", this.onClick);
  }

  get at(): { c: number; r: number } | null {
    return this.targetAt;
  }

  isOpenAt(c: number, r: number): boolean {
    return !!this.targetAt && this.targetAt.c === c && this.targetAt.r === r;
  }

  contains(target: Node | null): boolean {
    return target !== null && this.menu.contains(target);
  }

  mount(): void {
    this.menu.replaceChildren();
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = styles.tileMenuItem;
    clear.dataset.place = "clear";
    clear.setAttribute("role", "menuitem");
    setTip(clear, EDITOR_TIPS.menuClear);
    clear.innerHTML = `${iconSvg("floor")}<span>Clear</span>`;
    this.menu.append(clear);

    for (const tile of PALETTE) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = styles.tileMenuItem;
      button.dataset.place = tile.id;
      button.setAttribute("role", "menuitem");
      setTip(button, toolTip(tile.id));
      const glyph = isCollectibleKind(tile.icon)
        ? `<span class="${styles.pickupGlyph}" data-icon="${tile.icon}" aria-hidden="true"></span>`
        : iconSvg(tile.icon);
      button.innerHTML = `${glyph}<span>${tile.label}</span>`;
      this.menu.append(button);
    }

    for (const dir of DIRECTION_TOOLS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = styles.tileMenuItem;
      button.dataset.dir = dir.id;
      button.hidden = true;
      button.setAttribute("role", "menuitemradio");
      setTip(button, `${dir.label}\nPoint boosts this way.`);
      button.innerHTML = `${iconSvg(dir.icon)}<span>${dir.label}</span>`;
      this.menu.append(button);
    }
  }

  openTile(point: { c: number; r: number }): void {
    const cell = this.cells.get(`${point.c},${point.r}`);
    if (!cell) return;
    this.targetAt = point;
    this.menu.dataset.mode = "place";
    this.menu.setAttribute("aria-label", "Place tile");
    for (const button of this.menu.querySelectorAll<HTMLButtonElement>("[data-place]")) {
      button.hidden = false;
      button.disabled = false;
    }
    for (const button of this.menu.querySelectorAll<HTMLButtonElement>("[data-dir]")) {
      button.hidden = true;
      button.classList.remove("selected");
      button.setAttribute("aria-checked", "false");
    }
    this.position(cell);
  }

  openBoostDir(point: { c: number; r: number }, currentDir: Direction): void {
    const cell = this.cells.get(`${point.c},${point.r}`);
    if (!cell) return;
    this.targetAt = point;
    this.menu.dataset.mode = "boost";
    this.menu.setAttribute("aria-label", "Boost direction");
    for (const button of this.menu.querySelectorAll<HTMLButtonElement>("[data-place]")) {
      button.hidden = true;
    }
    for (const button of this.menu.querySelectorAll<HTMLButtonElement>("[data-dir]")) {
      const on = button.dataset.dir === currentDir;
      button.hidden = false;
      button.disabled = false;
      button.classList.toggle("selected", on);
      button.setAttribute("aria-checked", String(on));
    }
    this.position(cell);
  }

  hide(): void {
    this.targetAt = null;
    this.menu.hidden = true;
    delete this.menu.dataset.mode;
    this.syncHighlight();
  }

  private position(cell: HTMLElement): void {
    this.menu.hidden = false;
    this.syncHighlight();
    this.menu.style.left = "0px";
    this.menu.style.top = "0px";
    const wrap = this.boardWrap.getBoundingClientRect();
    const rect = cell.getBoundingClientRect();
    const menuW = this.menu.offsetWidth;
    const menuH = this.menu.offsetHeight;
    let left = rect.left - wrap.left + rect.width + 8;
    let top = rect.top - wrap.top;
    if (left + menuW > wrap.width) left = rect.left - wrap.left - menuW - 8;
    if (top + menuH > wrap.height) top = Math.max(0, wrap.height - menuH);
    if (left < 0) left = Math.max(0, rect.left - wrap.left);
    this.menu.style.left = `${Math.round(left)}px`;
    this.menu.style.top = `${Math.round(top)}px`;
  }

  private syncHighlight(): void {
    for (const cell of this.cells.values()) {
      const on = !!this.targetAt
        && Number(cell.dataset.c) === this.targetAt.c
        && Number(cell.dataset.r) === this.targetAt.r;
      if (on) cell.dataset.menu = "true";
      else delete cell.dataset.menu;
    }
  }

  private onClick = (event: MouseEvent): void => {
    const dirButton = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-dir]");
    if (dirButton && !dirButton.disabled) {
      const dir = dirButton.dataset.dir;
      if (dir === "n" || dir === "e" || dir === "s" || dir === "w") {
        this.onPickBoostDir(dir);
      }
      return;
    }
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-place]");
    if (!button || button.disabled) return;
    const place = button.dataset.place;
    if (place === "clear" || PALETTE.some((tile) => tile.id === place)) {
      this.onPlace(place as PaletteKind | "clear");
    }
  };
}
