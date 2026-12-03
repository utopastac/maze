import {
  collectibleAt,
  isCollectibleKind,
  loneWarpPair,
  tileAt,
  type Direction,
  type GridPoint,
  type Maze,
} from "../core/maze.ts";
import styles from "./editor.module.css";
import { samePoint } from "./editorBoardPaint.ts";
import { toolTip } from "./editorTips.ts";
import {
  DIRECTION_TOOLS,
  HINT_TITLE,
  PALETTE,
  isPowerUpTool,
  type EditorTool,
  type PaletteKind,
} from "./editorTools.ts";
import { iconSvg } from "./icons.ts";
import { setTip } from "./kit/index.ts";

export interface EditorTileMenuDeps {
  menu: HTMLElement;
  boardWrap: HTMLElement;
  cells: ReadonlyMap<string, HTMLButtonElement>;
  onPlace: (point: GridPoint, kind: PaletteKind | "clear") => void;
  onRemovePickup: (point: GridPoint) => void;
  onPickBoostDir: (point: GridPoint, dir: Direction) => void;
  onLinkSwitch: (point: GridPoint) => void;
  onUnlinkSwitch: (point: GridPoint) => void;
  onLinkWarp: (point: GridPoint) => void;
  onSelectTool: (tool: EditorTool) => void;
  onMoveMarker: (point: GridPoint, marker: "start" | "goal" | "hatch") => void;
  onSwapEnds: () => void;
}

export interface TileMenuOpenState {
  maze: Maze;
  point: GridPoint;
  floorIndex: number;
  floorCount: number;
  activeBrush: EditorTool;
}

const BUILD_PALETTE = PALETTE.filter((item) => !isPowerUpTool(item.id));
const POWER_UP_PALETTE = PALETTE.filter((item) => isPowerUpTool(item.id));

/** Floating unified cell menu for placing tiles, markers, and boost directions. */
export class EditorTileMenu {
  private readonly menu: HTMLElement;
  private readonly boardWrap: HTMLElement;
  private readonly cells: ReadonlyMap<string, HTMLButtonElement>;
  private readonly deps: EditorTileMenuDeps;
  private targetAt: GridPoint | null = null;

  constructor(deps: EditorTileMenuDeps) {
    this.deps = deps;
    this.menu = deps.menu;
    this.boardWrap = deps.boardWrap;
    this.cells = deps.cells;
    this.menu.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  get at(): GridPoint | null {
    return this.targetAt;
  }

  isOpenAt(c: number, r: number): boolean {
    return !!this.targetAt && this.targetAt.c === c && this.targetAt.r === r;
  }

  contains(target: Node | null): boolean {
    return target !== null && this.menu.contains(target);
  }

  openTile(state: TileMenuOpenState): void {
    const { maze, point, floorIndex, floorCount, activeBrush } = state;
    const cell = this.cells.get(`${point.c},${point.r}`);
    if (!cell) return;
    this.targetAt = { c: point.c, r: point.r };
    this.menu.dataset.mode = "place";
    this.menu.setAttribute("aria-label", "Tile options");
    this.renderTile(maze, point, floorIndex, floorCount, activeBrush);
    this.position(cell);
  }

  openBoostDir(point: GridPoint, currentDir: Direction): void {
    const cell = this.cells.get(`${point.c},${point.r}`);
    if (!cell) return;
    this.targetAt = { c: point.c, r: point.r };
    this.menu.dataset.mode = "boost";
    this.menu.setAttribute("aria-label", "Boost direction");
    this.menu.replaceChildren();
    this.menu.append(this.section("Boost direction", this.buildDirRow(point, currentDir)));
    this.position(cell);
  }

  hide(): void {
    this.targetAt = null;
    this.menu.hidden = true;
    delete this.menu.dataset.mode;
    this.menu.replaceChildren();
    this.syncHighlight();
  }

  private renderTile(
    maze: Maze,
    point: GridPoint,
    floorIndex: number,
    floorCount: number,
    activeBrush: EditorTool,
  ): void {
    const isStart = samePoint(point, maze.start);
    const isLast = floorIndex === floorCount - 1;
    const hasHatch = !isLast && maze.hatch !== null;
    const isHatch = hasHatch && maze.hatch !== null && samePoint(point, maze.hatch);
    const isGoal = isLast && samePoint(point, maze.goal);
    const isEndMarker = isStart || isHatch || isGoal;

    const pickup = collectibleAt(maze, point);
    const hasPit = maze.holes.some((hole) => samePoint(hole, point));
    const tile = tileAt(maze, point.c, point.r);
    const activeTileKind: PaletteKind | null = hasPit
      ? "pit"
      : tile
        ? tile.kind
        : null;
    const activeToolKind: PaletteKind | null = pickup ?? activeTileKind;

    this.menu.replaceChildren();

    const head = document.createElement("div");
    head.className = styles.contextHead;
    const title = document.createElement("span");
    title.className = styles.contextTitle;
    title.textContent = describeHeader(
      isStart,
      isHatch,
      isGoal,
      floorIndex > 0,
      hasPit,
      tile?.kind ?? null,
      pickup,
    );
    const coords = document.createElement("span");
    coords.className = styles.contextCoords;
    coords.textContent = `Col ${point.c + 1}, Row ${point.r + 1}`;
    head.append(title, coords);
    this.menu.append(head);

    if (tile?.kind === "boost") {
      this.menu.append(this.section("Boost direction", this.buildDirRow(point, tile.dir)));
    }

    const actionItems: HTMLElement[] = [];
    if (tile?.kind === "switch") {
      actionItems.push(
        this.makeActionBtn("switch", "Link wall…", "link-switch", () => {
          this.hide();
          this.deps.onLinkSwitch(point);
        }),
      );
      if (tile.wall !== null) {
        actionItems.push(
          this.makeActionBtn("erase", "Unlink wall", "unlink-switch", () => {
            this.hide();
            this.deps.onUnlinkSwitch(point);
          }),
        );
      }
    }

    if (tile?.kind === "warp" && loneWarpPair(maze) === tile.pair) {
      actionItems.push(
        this.makeActionBtn("warp", "Link warp…", "link-warp", () => {
          this.hide();
          this.deps.onLinkWarp(point);
        }),
      );
    }

    if (activeToolKind && activeBrush !== activeToolKind) {
      const label = HINT_TITLE[activeToolKind];
      actionItems.push(
        this.makeActionBtn(activeToolKind, `Use ${label} tool`, "use-tool", () => {
          this.hide();
          this.deps.onSelectTool(activeToolKind);
        }),
      );
    }

    if (pickup && activeTileKind) {
      actionItems.push(
        this.makeActionBtn("erase", `Remove ${HINT_TITLE[pickup]}`, "remove-pickup", () => {
          this.hide();
          this.deps.onRemovePickup(point);
        }),
      );
    }

    if (hasPit || tile || pickup) {
      const clearBtn = this.makeActionBtn("floor", "Clear cell", "place:clear", () => {
        this.hide();
        this.deps.onPlace(point, "clear");
      });
      clearBtn.dataset.place = "clear";
      actionItems.push(clearBtn);
    }

    if (actionItems.length > 0) {
      const list = document.createElement("div");
      list.className = styles.contextActionList;
      list.append(...actionItems);
      this.menu.append(this.section(null, list));
    }

    const markerGrid = document.createElement("div");
    markerGrid.className = styles.contextGrid;
    if (isEndMarker) {
      const startLabel = floorIndex > 0 ? "Landing" : "Start";
      const exitLabel = isLast ? "Exit" : "Hatch";
      const swap = this.makeActionBtn("move", `Swap ${startLabel} & ${exitLabel}`, "swap-ends", () => {
        this.hide();
        this.deps.onSwapEnds();
      });
      swap.classList.add(styles.contextSpanFull);
      markerGrid.append(swap);
    } else {
      const startLabel = floorIndex > 0 ? "Landing here" : "Start here";
      markerGrid.append(
        this.makeActionBtn("start", startLabel, "marker:start", () => {
          this.hide();
          this.deps.onMoveMarker(point, "start");
        }),
        this.makeActionBtn(
          isLast ? "goal" : "hatch",
          isLast ? "Exit here" : "Hatch here",
          isLast ? "marker:goal" : "marker:hatch",
          () => {
            this.hide();
            this.deps.onMoveMarker(point, isLast ? "goal" : "hatch");
          },
        ),
      );
    }
    this.menu.append(this.section("Markers", markerGrid));

    if (!isEndMarker) {
      const tileGrid = document.createElement("div");
      tileGrid.className = styles.contextGrid;
      for (const item of BUILD_PALETTE) {
        const btn = this.makeActionBtn(item.id, item.label, `place:${item.id}`, () => {
          this.hide();
          this.deps.onPlace(point, item.id);
        });
        btn.dataset.place = item.id;
        setTip(btn, toolTip(item.id));
        if (activeTileKind === item.id) btn.classList.add("selected");
        tileGrid.append(btn);
      }
      this.menu.append(this.section("Place tile", tileGrid));

      const powerRow = document.createElement("div");
      powerRow.className = styles.contextPowerRow;
      for (const item of POWER_UP_PALETTE) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = styles.contextPowerBtn;
        btn.dataset.place = item.id;
        btn.dataset.contextAction = `place:${item.id}`;
        btn.setAttribute("role", "menuitem");
        btn.setAttribute("aria-label", item.label);
        setTip(btn, toolTip(item.id));
        if (pickup === item.id) btn.classList.add("selected");
        btn.innerHTML = `<span class="${styles.pickupGlyph}" data-icon="${item.icon}" aria-hidden="true"></span>`;
        btn.addEventListener("click", () => {
          this.hide();
          this.deps.onPlace(point, item.id);
        });
        powerRow.append(btn);
      }
      this.menu.append(this.section("Power-ups", powerRow));
    }
  }

  private buildDirRow(point: GridPoint, currentDir: Direction): HTMLElement {
    const dirRow = document.createElement("div");
    dirRow.className = styles.contextDirRow;
    for (const dir of DIRECTION_TOOLS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = styles.contextChipBtn;
      btn.dataset.dir = dir.id;
      btn.dataset.contextAction = `dir:${dir.id}`;
      btn.setAttribute("role", "menuitemradio");
      const on = currentDir === dir.id;
      btn.classList.toggle("selected", on);
      btn.setAttribute("aria-checked", String(on));
      setTip(btn, `${dir.label}\nPoint boosts this way.`);
      btn.innerHTML = `${iconSvg(dir.icon, 14)}<span>${dir.label}</span>`;
      btn.addEventListener("click", () => {
        this.hide();
        this.deps.onPickBoostDir(point, dir.id);
      });
      dirRow.append(btn);
    }
    return dirRow;
  }

  private section(label: string | null, content: HTMLElement): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = styles.contextSection;
    if (label) {
      const heading = document.createElement("p");
      heading.className = styles.contextLabel;
      heading.textContent = label;
      wrap.append(heading);
    }
    wrap.append(content);
    return wrap;
  }

  private makeActionBtn(
    icon: Parameters<typeof iconSvg>[0] | PaletteKind,
    label: string,
    actionId: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = styles.contextBtn;
    btn.dataset.contextAction = actionId;
    btn.setAttribute("role", "menuitem");
    const glyph = isCollectibleKind(icon)
      ? `<span class="${styles.pickupGlyph}" data-icon="${icon}" aria-hidden="true"></span>`
      : iconSvg(icon, 14);
    btn.innerHTML = `${glyph}<span>${label}</span>`;
    btn.addEventListener("click", onClick);
    return btn;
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
    const pad = 8;
    let left = rect.left - wrap.left + rect.width + 8;
    let top = rect.top - wrap.top;
    if (left + menuW > wrap.width - pad) left = rect.left - wrap.left - menuW - 8;
    if (top + menuH > wrap.height - pad) top = Math.max(pad, wrap.height - menuH - pad);
    if (left < pad) left = Math.max(pad, rect.left - wrap.left);
    if (top < pad) top = pad;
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
}

function describeHeader(
  isStart: boolean,
  isHatch: boolean,
  isGoal: boolean,
  landing: boolean,
  hasPit: boolean,
  tileKind: string | null,
  pickup: PaletteKind | null,
): string {
  if (isStart) return landing ? "Landing" : "Start";
  if (isHatch) return "Hatch";
  if (isGoal) return "Exit";
  const base = hasPit ? "Pit" : tileKind ? HINT_TITLE[tileKind as PaletteKind] ?? tileKind : null;
  const pick = pickup ? HINT_TITLE[pickup] : null;
  if (base && pick) return `${base} + ${pick}`;
  if (base) return base;
  if (pick) return pick;
  return "Empty floor";
}
