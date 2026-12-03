import { decorateMaze } from "../core/decorate.ts";
import {
  COLLECTIBLE_KINDS,
  MAZE_MAX,
  MAZE_MIN,
  WARP_COLOR_COUNT,
  bindSwitchWall,
  canDropLifted,
  cancelPendingPair,
  carveFloor,
  clearFloor,
  clearInterior,
  collectibleAt,
  hasCollectible,
  interiorClosed,
  isCollectibleKind,
  liftAt,
  loneWarpPair,
  moveLifted,
  oneWayAt,
  paintOneWay,
  paintSwitch,
  paintWarp,
  pendingSwitch,
  relinkSwitchAt,
  resizeMaze,
  setBlock,
  setBoost,
  setCrumble,
  setIce,
  setInteriorWall,
  setPit,
  tileAt,
  toggleCollectible,
  unlinkSwitchAt,
  type Direction,
  type GridPoint,
  type LiftedTile,
  type Maze,
  type WallAxis,
} from "../core/maze.ts";
import {
  SKY_THEMES,
  clampSkyThemeIndex,
  cloneFloorPhysics,
  type PhysicsSettingKey,
} from "../core/playSettings.ts";
import {
  replaceAuthoredLevel,
  saveAuthoredLevel,
  type AuthoredLevel,
} from "../core/authoredLevels.ts";
import { saveLevel } from "../core/savedLevels.ts";
import {
  copyText,
  formatAuthoredFloorLine,
} from "../core/share.ts";
import {
  DEFAULT_FLOOR_THEME,
  FLOOR_THEMES,
  FLOOR_THEME_META,
  parseFloorTheme,
  type FloorThemeId,
} from "../core/theme.ts";
import {
  DEFAULT_LEVEL_NAME,
  FLOOR_MAX,
  FLOOR_MIN,
  LEVEL_NAME_MAX,
  addFloor,
  cloneTower,
  deleteFloorColumn,
  deleteFloorRow,
  DEFAULT_MAX_HEARTS,
  MAX_HEARTS_CAP,
  insertFloorColumn,
  insertFloorRow,
  levelNameOf,
  maxHeartsOf,
  moveFloorColumn,
  moveFloorRow,
  removeFloor,
  repairTower,
  setHatch,
  setLevelName,
  setMaxHearts,
  type Tower,
} from "../core/tower.ts";
import { installTilePreviewCss } from "../render/tilePreviewCss.ts";
import {
  cellMatchesBrush,
  describeCell,
  describeLift,
  elementAt,
  floorName,
  openWarpPairs,
  previewSwitchTone,
  previewWarpPair,
  samePoint,
  switchTone,
  type CellPaint,
} from "./editorBoardPaint.ts";
import {
  applyPalettePlacement,
  isNearWallSeam,
  lastPendingSwitchTone,
  moveFloorMarker,
  removeCellPickup,
  swapFloorMarkers,
} from "./editorCellActions.ts";
import {
  BUILD_TOOLS,
  DIR_WORD,
  HINT_BRUSH,
  HINT_TITLE,
  MAIN_TOOLS,
  NEXT_DIR,
  POWER_UP_TOOLS,
  type EditorTool,
  type PaletteKind,
} from "./editorTools.ts";
import { EDITOR_TIPS, tipAttr, toolTip } from "./editorTips.ts";
import { iconSvg, setPickupIcon, type IconName } from "./icons.ts";
import { buttonClassAttr, installTooltips, setTip, type TooltipController } from "./kit/index.ts";
import styles from "./editor.module.css";
import { renderBoardDom } from "./editorBoardDom.ts";
import { EditorDraftsPanel } from "./editorDraftsPanel.ts";
import { EditorGridChrome } from "./editorGridChrome.ts";
import {
  EditorGuidePanel,
  hasSeenEditorGuide,
} from "./editorGuide.ts";
import { EditorHistory } from "./editorHistory.ts";
import { EditorPhysicsPanel } from "./editorPhysicsPanel.ts";
import { EditorTileMenu } from "./editorTileMenu.ts";

export const HOLD_PICKUP_MS = 220;
export const HOLD_MOVE_SLOP_PX = 6;

export type EditorMode = "share" | "campaign";

export interface EditorCallbacks {
  onPlay: (tower: Tower) => void;
  onClose: () => void;
  onShare: (tower: Tower) => Promise<boolean | null>;
  onToast: (message: string) => void;
}

type Stroke = "open" | "close";
type WallDrag = {
  axis: WallAxis;
  anchor: number;
  origin: number;
  dir: -1 | 1 | 0;
};

type TileDrag = {
  lift: LiftedTile;
  from: { c: number; r: number };
  over: { c: number; r: number };
  moved: boolean;
  held: boolean;
};

type PendingHold = {
  pointerId: number;
  point: GridPoint;
  lift: LiftedTile;
  downX: number;
  downY: number;
  timer: number;
};

export class LevelEditor {
  private readonly root: HTMLElement;
  private readonly callbacks: EditorCallbacks;
  private readonly board: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly hintTitle: HTMLElement;
  private readonly hintBody: HTMLElement;
  private readonly paletteButtons = new Map<EditorTool, HTMLButtonElement>();
  private readonly cells = new Map<string, HTMLButtonElement>();
  private readonly walls = new Map<string, HTMLElement>();
  private readonly colReadout: HTMLElement;
  private readonly rowReadout: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly colRail: HTMLElement;
  private readonly rowRail: HTMLElement;
  private readonly gridChrome: EditorGridChrome;
  private readonly tileMenu: EditorTileMenu;
  private tower: Tower = {
    floors: [
      resizeMaze(
        {
          cols: 1,
          rows: 1,
          walls: [[0]],
          holes: [],
          tiles: [],
          hearts: [],
          coins: [],
          stars: [],
          wings: [],
          ghosts: [],
          oneWays: [],
          start: { c: 0, r: 0 },
          goal: { c: 0, r: 0 },
          hatch: null,
          theme: DEFAULT_FLOOR_THEME,
        },
        MAZE_MIN,
        MAZE_MIN,
      ),
    ],
    maxHearts: DEFAULT_MAX_HEARTS,
  };
  private readonly heartNeedReadout: HTMLElement;
  private floorIndex = 0;
  private mode: EditorMode = "share";
  private brush: EditorTool = "move";
  private boostDir: Direction = "n";
  private readonly themeSelect: HTMLSelectElement;
  private readonly skySelect: HTMLSelectElement;
  private readonly settingsField: HTMLElement;
  private readonly settingsOpen: HTMLButtonElement;
  private readonly settingsPanel: HTMLElement;
  private readonly physicsEnable: HTMLInputElement;
  private readonly physicsFields: HTMLElement;
  private readonly physicsPanel: EditorPhysicsPanel;
  private readonly nameInput: HTMLInputElement;
  private stroke: Stroke | null = null;
  private wallDrag: WallDrag | null = null;
  private readonly gateStroke = new Set<string>();
  private tileDrag: TileDrag | null = null;
  private pendingHold: PendingHold | null = null;
  private holdMoveTimer = 0;
  private pairingMode: "switch" | "warp" | null = null;
  private brushHover: { c: number; r: number } | null = null;
  private toolPeek: PaletteKind | null = null;
  private boostMenuAt: { c: number; r: number } | null = null;
  private boostGesture: "rotate" | "paint" | null = null;
  private pointerId: number | null = null;
  private noticeTimer = 0;
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;
  private readonly history: EditorHistory;
  /** Campaign draft currently open (separate localStorage from Saved levels). */
  private draftId: string | null = null;
  private readonly draftsRoot: HTMLElement;
  private readonly draftsList: HTMLElement;
  private readonly draftsPanel: EditorDraftsPanel;
  private readonly guideRoot: HTMLElement;
  private readonly guidePanel: EditorGuidePanel;
  private readonly tips: TooltipController;

  constructor(root: HTMLElement, callbacks: EditorCallbacks) {
    installTilePreviewCss();
    this.root = root;
    this.callbacks = callbacks;
    this.root.className = styles.root;
    this.root.dataset.mode = "share";
    this.root.innerHTML = `
      <div class="${styles.scrim}" data-scrim></div>
      <div class="${styles.card}" role="dialog" aria-modal="true" aria-labelledby="editor-level-name">
        <div class="${styles.body}">
          <aside class="${styles.side}">
            <div class="${styles.sideHead}">
              <input
                class="${styles.levelName}"
                id="editor-level-name"
                data-level-name
                type="text"
                maxlength="${LEVEL_NAME_MAX}"
                spellcheck="false"
                autocomplete="off"
                aria-label="Level name"
                value="${DEFAULT_LEVEL_NAME}"
              />
              <div class="${styles.heartsField}" data-share-only data-tip="${tipAttr(EDITOR_TIPS.hearts)}">
                <span class="${styles.heartsIcon}" aria-hidden="true">${iconSvg("heart", 16)}</span>
                <div class="${styles.stepper} ${styles.heartsStepper}">
                  <button type="button" class="${buttonClassAttr("icon", "default", styles.step)}" data-hearts-delta="-1" aria-label="Fewer hearts" data-tip="${tipAttr(EDITOR_TIPS.heartsLess)}">${iconSvg("minus")}</button>
                  <span class="${styles.count}" data-heart-need>${DEFAULT_MAX_HEARTS}</span>
                  <button type="button" class="${buttonClassAttr("icon", "default", styles.step)}" data-hearts-delta="1" aria-label="More hearts" data-tip="${tipAttr(EDITOR_TIPS.heartsMore)}">${iconSvg("plus")}</button>
                </div>
              </div>
            </div>
            <div class="${styles.sideCols}">
              <section class="${styles.panel} ${styles.floorsPanel}" data-share-only>
                <h2 class="${styles.panelTitle}">Floors</h2>
                <nav class="${styles.floorNav}" data-floors role="tablist" aria-label="Floors"></nav>
              </section>
              <section class="${styles.panel} ${styles.toolsPanel}">
                <h2 class="${styles.panelTitle}">Tools</h2>
                <div class="${styles.palette}" role="list" aria-label="Tools" data-palette></div>
                <h3 class="${styles.paletteSection}">Build</h3>
                <div class="${styles.palette}" role="list" aria-label="Build tools" data-palette-build></div>
                <h3 class="${styles.paletteSection}">Power up</h3>
                <div class="${styles.palette}" role="list" aria-label="Power ups" data-palette-power></div>
              </section>
            </div>
          </aside>
          <div class="${styles.stage}">
            <header class="${styles.stageBar}">
              <div class="${styles.stageHistory}">
                <button type="button" class="${buttonClassAttr("pill", "default", styles.headBtn)}" data-undo data-tip="${tipAttr(EDITOR_TIPS.undo)}" disabled>Undo</button>
                <button type="button" class="${buttonClassAttr("pill", "default", styles.headBtn)}" data-redo data-tip="${tipAttr(EDITOR_TIPS.redo)}" disabled>Redo</button>
              </div>
              <div class="${styles.stageActions}">
                <button type="button" class="${buttonClassAttr("icon", "default", styles.infoBtn)}" data-guide aria-label="How the editor works" data-tip="${tipAttr(EDITOR_TIPS.guide)}">i</button>
                <button type="button" class="${buttonClassAttr("pill", "default", styles.headBtn)}" data-copy data-campaign-only data-tip="${tipAttr(EDITOR_TIPS.copy)}">${iconSvg("copy")}Copy model</button>
                <button type="button" class="${buttonClassAttr("pill", "default", styles.headBtn)}" data-drafts data-campaign-only data-tip="${tipAttr(EDITOR_TIPS.drafts)}">${iconSvg("saved")}Drafts</button>
                <button type="button" class="${buttonClassAttr("pill", "default", styles.headBtn)}" data-save data-tip="${tipAttr(EDITOR_TIPS.saveShare)}">${iconSvg("save")}Save</button>
                <button type="button" class="${buttonClassAttr("pill", "default", styles.headBtn)}" data-share data-share-only data-tip="${tipAttr(EDITOR_TIPS.share)}">${iconSvg("share")}Share</button>
                <button type="button" class="${buttonClassAttr("pill", "accent", styles.play)}" data-play data-tip="${tipAttr(EDITOR_TIPS.play)}">Play</button>
                <button type="button" class="${buttonClassAttr("icon", "default", styles.close)}" data-close aria-label="Close editor" data-tip="${tipAttr(EDITOR_TIPS.close)}">${iconSvg("close")}</button>
              </div>
            </header>
            <div class="${styles.stageBody}">
              <div class="${styles.stageTop}">
                <div class="${styles.stageTopGroup}">
                  <label class="${styles.themeField}">
                    <select class="${styles.themeSelect}" data-theme-select aria-label="Floor theme" data-tip="${tipAttr(EDITOR_TIPS.theme)}"></select>
                  </label>
                  <label class="${styles.themeField}">
                    <select class="${styles.themeSelect}" data-sky-select aria-label="Floor sky" data-tip="${tipAttr(EDITOR_TIPS.sky)}"></select>
                  </label>
                  <div class="${styles.settingsField}" data-settings>
                    <button
                      type="button"
                      class="${styles.stageIconBtn}"
                      data-settings-open
                      aria-haspopup="dialog"
                      aria-expanded="false"
                      aria-controls="editor-floor-settings"
                      aria-label="Floor settings"
                      data-tip="${tipAttr(EDITOR_TIPS.settings)}"
                    >${iconSvg("settings")}</button>
                    <div
                      class="${styles.settingsPanel}"
                      id="editor-floor-settings"
                      data-settings-panel
                      hidden
                      role="dialog"
                      aria-label="Floor settings"
                    >
                      <label class="${styles.settingsToggle}" data-tip="${tipAttr(EDITOR_TIPS.physics)}">
                        <span>Custom physics</span>
                        <input type="checkbox" data-physics-enable aria-label="Custom physics for this floor" />
                        <span class="${styles.switch}" aria-hidden="true"></span>
                      </label>
                      <div class="${styles.physicsFields}" data-physics-fields></div>
                    </div>
                  </div>
                  <div class="${styles.sizes}" data-sizes>
                    <div class="${styles.size}">
                      <span class="${styles.label}">Cols</span>
                      <div class="${styles.stepper}">
                        <button type="button" class="${buttonClassAttr("icon", "default", styles.step)}" data-axis="cols" data-delta="-1" aria-label="Fewer columns" data-tip="${tipAttr(EDITOR_TIPS.colsLess)}">${iconSvg("minus")}</button>
                        <span class="${styles.count}" data-cols>7</span>
                        <button type="button" class="${buttonClassAttr("icon", "default", styles.step)}" data-axis="cols" data-delta="1" aria-label="More columns" data-tip="${tipAttr(EDITOR_TIPS.colsMore)}">${iconSvg("plus")}</button>
                      </div>
                    </div>
                    <div class="${styles.size}">
                      <span class="${styles.label}">Rows</span>
                      <div class="${styles.stepper}">
                        <button type="button" class="${buttonClassAttr("icon", "default", styles.step)}" data-axis="rows" data-delta="-1" aria-label="Fewer rows" data-tip="${tipAttr(EDITOR_TIPS.rowsLess)}">${iconSvg("minus")}</button>
                        <span class="${styles.count}" data-rows>7</span>
                        <button type="button" class="${buttonClassAttr("icon", "default", styles.step)}" data-axis="rows" data-delta="1" aria-label="More rows" data-tip="${tipAttr(EDITOR_TIPS.rowsMore)}">${iconSvg("plus")}</button>
                      </div>
                    </div>
                  </div>
                </div>
                <div class="${styles.stageTopGroup}">
                  <button type="button" class="${styles.stageBtn}" data-random data-tip="${tipAttr(EDITOR_TIPS.random)}">Random</button>
                  <button type="button" class="${styles.stageBtn}" data-clear data-tip="${tipAttr(EDITOR_TIPS.clear)}">Clear</button>
                </div>
              </div>
              <div class="${styles.boardWrap}" data-board-wrap>
                <div class="${styles.sheet}" data-sheet data-theme="${DEFAULT_FLOOR_THEME}">
                  <div class="${styles.board}" data-board data-theme="${DEFAULT_FLOOR_THEME}" role="group" aria-label="Maze grid"></div>
                  <div class="${styles.playFrame}" data-play-frame aria-hidden="true"></div>
                  <div class="${styles.chrome}" data-chrome>
                    <div class="${styles.colRail}" data-col-rail role="toolbar" aria-label="Columns"></div>
                    <div class="${styles.rowRail}" data-row-rail role="toolbar" aria-label="Rows"></div>
                    <div class="${styles.selectBox}" data-select-box hidden></div>
                    <div class="${styles.gapLine}" data-gap-line hidden></div>
                    <button type="button" class="${styles.gapBtn}" data-gap-btn hidden data-tip="${tipAttr(EDITOR_TIPS.gapInsert)}" data-tip-side="top" aria-label="Insert">${iconSvg("plus")}</button>
                    <button type="button" class="${styles.edgePill} ${styles.edgeSouth}" data-append="row" data-tip="${tipAttr(EDITOR_TIPS.edgeRow)}" data-tip-side="top" aria-label="Add a row below">${iconSvg("plus")}</button>
                    <button type="button" class="${styles.edgePill} ${styles.edgeEast}" data-append="col" data-tip="${tipAttr(EDITOR_TIPS.edgeCol)}" data-tip-side="left" aria-label="Add a column right">${iconSvg("plus")}</button>
                    <button type="button" class="${styles.deleteBtn}" data-delete-line hidden data-tip="${tipAttr(EDITOR_TIPS.deleteLine)}" data-tip-side="top" aria-label="Delete">${iconSvg("minus")}</button>
                  </div>
                </div>
                <div class="${styles.tileMenu}" data-tile-menu hidden role="menu" aria-label="Tile options"></div>
              </div>
              <div class="${styles.toast}" data-hint hidden aria-live="polite">
                <p class="${styles.toastTitle}" data-hint-title></p>
                <p class="${styles.toastBody}" data-hint-body></p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="${styles.drafts}" data-drafts-panel data-campaign-only hidden>
        <div class="${styles.draftsScrim}" data-drafts-scrim></div>
        <div class="${styles.draftsCard}" role="dialog" aria-modal="true" aria-labelledby="editor-drafts-title">
          <header class="${styles.draftsHead}">
            <h2 class="${styles.draftsTitle}" id="editor-drafts-title">Tower drafts</h2>
            <button type="button" class="${buttonClassAttr("icon", "default", styles.close)}" data-drafts-close aria-label="Close drafts">${iconSvg("close")}</button>
          </header>
          <p class="${styles.draftsNote}">Saved separately from player Saved levels — for tower authoring tests.</p>
          <div class="${styles.draftsList}" data-drafts-list></div>
        </div>
      </div>
      <div class="${styles.guide}" data-guide-panel hidden>
        <div class="${styles.guideScrim}" data-guide-scrim></div>
        <div class="${styles.guideCard}" role="dialog" aria-modal="true" aria-labelledby="editor-guide-title">
          <header class="${styles.guideHead}">
            <h2 class="${styles.guideTitle}" id="editor-guide-title" data-guide-title>Level editor</h2>
            <button type="button" class="${buttonClassAttr("icon", "default", styles.close)}" data-guide-close aria-label="Close guide">${iconSvg("close")}</button>
          </header>
          <div class="${styles.guideBodySlot}" data-guide-body></div>
          <div class="${styles.guideActions}">
                <button type="button" class="${buttonClassAttr("pill", "default", styles.guideNavBtn)}" data-guide-back>Back</button>
            <div class="${styles.guideDots}" data-guide-dots role="tablist" aria-label="Guide pages"></div>
            <button type="button" class="${buttonClassAttr("pill", "default", styles.guideNavBtn)}" data-guide-next>Next</button>
          </div>
        </div>
      </div>
    `;

    this.board = this.require("[data-board]");
    this.draftsRoot = this.require("[data-drafts-panel]");
    this.draftsList = this.require("[data-drafts-list]");
    this.guideRoot = this.require("[data-guide-panel]");
    this.hint = this.require("[data-hint]");
    this.hintTitle = this.require("[data-hint-title]");
    this.hintBody = this.require("[data-hint-body]");
    this.themeSelect = this.require("[data-theme-select]");
    this.skySelect = this.require("[data-sky-select]");
    this.settingsField = this.require("[data-settings]");
    this.settingsOpen = this.require("[data-settings-open]");
    this.settingsPanel = this.require("[data-settings-panel]");
    this.physicsEnable = this.require("[data-physics-enable]");
    this.physicsFields = this.require("[data-physics-fields]");
    this.nameInput = this.require("[data-level-name]");
    this.colReadout = this.require("[data-cols]");
    this.rowReadout = this.require("[data-rows]");
    this.heartNeedReadout = this.require("[data-heart-need]");
    this.sheet = this.require("[data-sheet]");
    this.colRail = this.require("[data-col-rail]");
    this.rowRail = this.require("[data-row-rail]");
    this.gridChrome = new EditorGridChrome(
      {
        board: this.board,
        sheet: this.sheet,
        playFrame: this.require("[data-play-frame]"),
        chrome: this.require("[data-chrome]"),
        colRail: this.colRail,
        rowRail: this.rowRail,
        gapBtn: this.require("[data-gap-btn]"),
        gapLine: this.require("[data-gap-line]"),
        edgeSouth: this.require("[data-append='row']"),
        edgeEast: this.require("[data-append='col']"),
        deleteBtn: this.require("[data-delete-line]"),
        selectBox: this.require("[data-select-box]"),
      },
      this.cells,
      {
        draft: () => this.draft,
        isBusy: () => this.pointerId !== null || this.tileDrag !== null || this.pendingHold !== null,
        isPairing: () => this.pairing() !== null,
        hideTileMenu: () => this.hideTileMenu(),
        onInsert: (kind, at) => this.insertAt(kind, at),
        onRemove: (kind, index) => {
          if (kind === "col") this.removeColumn(index);
          else this.removeRow(index);
        },
        onMove: (kind, from, to) => {
          this.snapshot();
          if (kind === "col") this.tower = moveFloorColumn(this.tower, this.floorIndex, from, to);
          else this.tower = moveFloorRow(this.tower, this.floorIndex, from, to);
          this.renderBoard();
        },
      },
    );
    this.tileMenu = new EditorTileMenu({
      menu: this.require("[data-tile-menu]"),
      boardWrap: this.require("[data-board-wrap]"),
      cells: this.cells,
      onPlace: (point, kind) => this.placeTileAt(point, kind),
      onRemovePickup: (point) => this.removePickupAt(point),
      onPickBoostDir: (point, dir) => this.setBoostDirAt(point, dir),
      onLinkSwitch: (point) => this.startRelinkSwitch(point),
      onUnlinkSwitch: (point) => this.clearSwitchLink(point),
      onLinkWarp: (point) => this.startRelinkWarp(point),
      onSelectTool: (tool) => this.setBrush(tool),
      onMoveMarker: (point, marker) => this.moveMarkerTo(point, marker),
      onSwapEnds: () => this.swapFloorEnds(),
    });
    this.undoBtn = this.require("[data-undo]");
    this.redoBtn = this.require("[data-redo]");
    this.history = new EditorHistory({ undo: this.undoBtn, redo: this.redoBtn });
    this.physicsPanel = new EditorPhysicsPanel(
      { fields: this.physicsFields, enable: this.physicsEnable },
      { onValue: (key, value) => this.setPhysicsValue(key, value) },
    );
    this.draftsPanel = new EditorDraftsPanel(
      { root: this.draftsRoot, list: this.draftsList },
      {
        draftId: () => this.draftId,
        setDraftId: (id) => { this.draftId = id; },
        onLoad: (tower, id) => this.applyLoadedDraft(tower, id),
        onFlash: (message) => this.flash(message),
      },
    );
    this.guidePanel = new EditorGuidePanel({
      root: this.guideRoot,
      title: this.require("[data-guide-title]"),
      body: this.require("[data-guide-body]"),
      back: this.require("[data-guide-back]"),
      next: this.require("[data-guide-next]"),
      dots: this.require("[data-guide-dots]"),
    });
    this.tips = installTooltips(this.root);
    this.mountPalette();
    this.mountThemes();
    this.mountSkies();
    this.physicsPanel.mount();
    this.syncPhysics();
    this.require("[data-scrim]").addEventListener("click", this.requestClose);
    this.require("[data-close]").addEventListener("click", this.requestClose);
    this.require("[data-clear]").addEventListener("click", () => {
      this.clearBoard();
    });
    this.require("[data-random]").addEventListener("click", () => {
      this.randomizeBoard();
    });
    this.undoBtn.addEventListener("click", () => {
      this.undo();
    });
    this.redoBtn.addEventListener("click", () => {
      this.redo();
    });
    this.require("[data-copy]").addEventListener("click", () => {
      void this.copyModel();
    });
    this.require("[data-guide]").addEventListener("click", () => {
      this.showGuide();
    });
    this.require("[data-guide-close]").addEventListener("click", () => {
      this.guidePanel.hide();
    });
    this.require("[data-guide-scrim]").addEventListener("click", () => {
      this.guidePanel.hide();
    });
    this.require("[data-share]").addEventListener("click", () => {
      void this.share();
    });
    this.require("[data-save]").addEventListener("click", () => {
      this.save();
    });
    this.require("[data-drafts]").addEventListener("click", () => {
      this.showDrafts();
    });
    this.require("[data-drafts-close]").addEventListener("click", () => {
      this.draftsPanel.hide();
    });
    this.require("[data-drafts-scrim]").addEventListener("click", () => {
      this.draftsPanel.hide();
    });
    this.require("[data-play]").addEventListener("click", () => {
      this.commitName();
      // Persist before leaving the editor — same path as Save, best-effort.
      if (this.mode === "campaign") this.persistAuthoredDraft();
      else saveLevel(this.tower);
      const tower = cloneTower(this.tower);
      this.hide();
      this.callbacks.onPlay(tower);
    });
    this.nameInput.addEventListener("input", () => {
      setLevelName(this.tower, this.nameInput.value);
    });
    this.nameInput.addEventListener("blur", () => {
      this.syncName();
    });
    this.nameInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.nameInput.blur();
    });
    this.require("[data-floors]").addEventListener("click", (event) => {
      const button = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-floor]");
      if (!button || button.disabled) return;
      const index = button.dataset.floor;
      if (index === "add") {
        this.changeFloors(1);
        return;
      }
      if (index === "remove") {
        this.removeFloorAt(Number(button.dataset.index));
        return;
      }
      this.selectFloor(Number(index));
    });
    this.require("[data-sizes]").addEventListener("click", (event) => {
      const button = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-delta]");
      if (!button || button.disabled) return;
      const axis = button.dataset.axis === "rows" ? "rows" : "cols";
      this.changeSize(axis, Number(button.dataset.delta));
    });
    this.root.querySelector(`.${styles.heartsField}`)?.addEventListener("click", (event) => {
      const heartsBtn = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-hearts-delta]");
      if (!heartsBtn || heartsBtn.disabled) return;
      this.changeMaxHearts(Number(heartsBtn.dataset.heartsDelta));
    });
    this.themeSelect.addEventListener("change", () => {
      this.setTheme(parseFloorTheme(this.themeSelect.value));
    });
    this.skySelect.addEventListener("change", () => {
      this.setSkyTheme(this.skySelect.value);
    });
    this.settingsOpen.addEventListener("click", () => {
      this.toggleSettingsPanel();
    });
    this.physicsEnable.addEventListener("change", () => {
      this.setPhysicsEnabled(this.physicsEnable.checked);
    });
    this.root.addEventListener("pointerdown", this.onRootPointerDown);
    this.board.addEventListener("pointerdown", this.onPointerDown);
    this.board.addEventListener("pointermove", this.onPointerMove);
    this.board.addEventListener("pointerup", this.onPointerUp);
    this.board.addEventListener("pointercancel", this.onPointerUp);
    this.board.addEventListener("lostpointercapture", this.onLostPointerCapture);
    this.board.addEventListener("pointerleave", this.onPairHoverLeave);
    this.board.addEventListener("contextmenu", this.onBoardContextMenu);
    window.addEventListener("keydown", this.onKey, true);
    this.syncPalette();
  }

  isOpen(): boolean {
    return !this.root.hidden;
  }

  modeOf(): EditorMode {
    return this.mode;
  }

  open(tower: Tower, mode: EditorMode = "share"): void {
    this.mode = mode;
    this.root.dataset.mode = mode;
    this.draftId = null;
    this.draftsPanel.hide();
    this.guidePanel.hide(false);
    this.tips.hide();
    const saveBtn = this.require<HTMLButtonElement>("[data-save]");
    setTip(saveBtn, mode === "campaign" ? EDITOR_TIPS.saveCampaign : EDITOR_TIPS.saveShare);
    this.tower = cloneTower(tower);
    if (mode === "share" && maxHeartsOf(this.tower) <= 0) {
      setMaxHearts(this.tower, DEFAULT_MAX_HEARTS);
    }
    if (mode === "campaign") {
      const name = this.tower.name;
      const lives = this.tower.maxHearts;
      if (this.tower.floors.length > 1) this.tower = { floors: [cloneTower(this.tower).floors[0]!] };
      if (name !== undefined) this.tower.name = name;
      if (lives !== undefined) this.tower.maxHearts = lives;
      const floor = this.tower.floors[0];
      if (floor?.hatch) {
        floor.goal = { ...floor.hatch };
        floor.hatch = null;
      }
    }
    this.floorIndex = 0;
    this.brush = "move";
    this.pairingMode = null;
    this.resetHistory();
    this.syncName();
    this.syncSize();
    this.syncFloors();
    this.syncPalette();
    this.syncThemes();
    this.syncSky();
    this.syncPhysics();
    this.renderBoard();
    this.root.hidden = false;
    this.root.dataset.phase = "out";
    requestAnimationFrame(() => {
      this.root.dataset.phase = "in";
      if (!hasSeenEditorGuide()) this.showGuide();
    });
  }

  hide(): void {
    this.pointerId = null;
    this.stroke = null;
    this.wallDrag = null;
    this.pairingMode = null;
    this.clearPendingHold();
    this.clearTileDrag();
    this.gridChrome.reset();
    this.hideTileMenu();
    this.hideSettingsPanel();
    this.draftsPanel.hide();
    this.guidePanel.hide(false);
    this.tips.hide();
    this.hideToast();
    delete this.root.dataset.phase;
    this.root.hidden = true;
  }

  private requestClose = (): void => {
    if (!this.isOpen()) return;
    this.hide();
    this.callbacks.onClose();
  };

  private resetHistory(): void {
    this.history.reset();
  }

  /** Snapshot before a one-shot mutation (always starts a new undo step). */
  private snapshot(): void {
    this.history.snapshot(this.tower, this.floorIndex);
  }

  /** Snapshot once for a continuous gesture (paint stroke, wall drag, slider). */
  private beginEdit(): void {
    this.history.beginEdit(this.tower, this.floorIndex);
  }

  private endEdit(): void {
    this.history.endEdit();
  }

  private syncHistoryButtons(): void {
    this.history.syncButtons();
  }

  private undo(): void {
    if (!this.isOpen()) return;
    const entry = this.history.undo({ tower: this.tower, floorIndex: this.floorIndex });
    if (!entry) return;
    this.restoreHistory(entry);
  }

  private redo(): void {
    if (!this.isOpen()) return;
    const entry = this.history.redo({ tower: this.tower, floorIndex: this.floorIndex });
    if (!entry) return;
    this.restoreHistory(entry);
  }

  private restoreHistory(entry: { tower: Tower; floorIndex: number }): void {
    this.tower = cloneTower(entry.tower);
    this.floorIndex = Math.min(entry.floorIndex, this.tower.floors.length - 1);
    this.stroke = null;
    this.wallDrag = null;
    this.pairingMode = null;
    this.clearPendingHold();
    this.clearTileDrag();
    this.hideTileMenu();
    this.hideSettingsPanel();
    this.clearLineSelect();
    this.hideGap();
    this.brushHover = null;
    this.boostMenuAt = null;
    this.boostGesture = null;
    const pair = this.pairing();
    if (pair) this.brush = pair;
    else if (this.brush === "warp" || this.brush === "switch") this.brush = "move";
    this.syncName();
    this.syncSize();
    this.syncFloors();
    this.syncPalette();
    this.syncThemes();
    this.syncSky();
    this.syncPhysics();
    this.renderBoard();
    this.refreshHint();
    this.syncHistoryButtons();
  }

  private clearBoard(): void {
    if (this.pairing()) return;
    this.snapshot();
    clearInterior(this.draft);
    this.pairingMode = null;
    this.hideTileMenu();
    this.clearLineSelect();
    this.renderBoard();
  }

  private randomizeBoard(): void {
    if (this.pairing()) return;
    this.snapshot();
    const draft = this.draft;
    const theme = draft.theme;
    const physics = cloneFloorPhysics(draft.physics);
    const skyTheme = typeof draft.skyTheme === "number"
      ? clampSkyThemeIndex(draft.skyTheme)
      : undefined;
    const seed = Math.floor(Math.random() * 0x7fffffff);
    const generated = carveFloor(seed, draft.cols, draft.rows, { ...draft.start });
    generated.theme = theme;
    if (physics) generated.physics = physics;
    if (typeof skyTheme === "number") generated.skyTheme = skyTheme;
    decorateMaze(generated, seed ^ 0x9e3779b9, 0.55 + (this.floorIndex / Math.max(1, this.tower.floors.length)) * 0.35);
    this.tower.floors[this.floorIndex] = generated;
    repairTower(this.tower);
    this.stroke = null;
    this.wallDrag = null;
    this.pairingMode = null;
    this.clearPendingHold();
    this.clearTileDrag();
    this.hideTileMenu();
    this.clearLineSelect();
    this.brush = "move";
    this.syncSize();
    this.syncFloors();
    this.syncPalette();
    this.syncThemes();
    this.syncSky();
    this.syncPhysics();
    this.renderBoard();
    this.refreshHint();
  }

  private mountPalette(): void {
    const main = this.require("[data-palette]");
    const build = this.require("[data-palette-build]");
    const power = this.require("[data-palette-power]");
    const mount = (host: HTMLElement, tools: readonly { id: EditorTool; label: string; icon: IconName }[]): void => {
      for (const tool of tools) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = styles.swatch;
        button.dataset.palette = tool.id;
        button.dataset.kind = tool.id;
        button.setAttribute("role", "radio");
        setTip(button, toolTip(tool.id));
        const glyph = isCollectibleKind(tool.icon)
          ? `<span class="${styles.pickupGlyph}" data-icon="${tool.icon}" aria-hidden="true"></span>`
          : iconSvg(tool.icon);
        button.innerHTML = `${glyph}<span>${tool.label}</span>`;
        button.addEventListener("click", () => this.setBrush(tool.id));
        this.paletteButtons.set(tool.id, button);
        host.append(button);
      }
    };
    mount(main, MAIN_TOOLS);
    mount(build, BUILD_TOOLS);
    mount(power, POWER_UP_TOOLS);
  }

  private openTileMenu(point: { c: number; r: number }): void {
    if (this.pairing()) return;
    this.tileMenu.openTile({
      maze: this.draft,
      point,
      floorIndex: this.floorIndex,
      floorCount: this.tower.floors.length,
      activeBrush: this.brush,
    });
  }

  private openBoostDirMenu(point: { c: number; r: number }): void {
    if (this.pairing()) return;
    const tile = tileAt(this.draft, point.c, point.r);
    const current = tile?.kind === "boost" ? tile.dir : this.boostDir;
    this.tileMenu.openBoostDir(point, current);
  }

  private hideTileMenu(): void {
    this.tileMenu.hide();
  }

  private pairing(): "switch" | "warp" | null {
    if (this.pairingMode === "switch" && pendingSwitch(this.draft)) return "switch";
    if (this.pairingMode === "warp" && loneWarpPair(this.draft) !== null) return "warp";
    this.pairingMode = null;
    return null;
  }

  private enterPairing(kind: "switch" | "warp"): void {
    this.pairingMode = kind;
    this.brush = kind;
    this.hideTileMenu();
    this.syncFloors();
    this.syncPalette();
    this.syncCells();
    this.syncWalls();
    this.refreshHint();
  }

  private cancelPairing(): boolean {
    if (!this.pairing()) return false;
    this.pairingMode = null;
    if (this.history.canUndo) {
      this.undo();
      return true;
    }
    cancelPendingPair(this.draft);
    this.brush = "move";
    this.stroke = null;
    this.brushHover = null;
    this.syncFloors();
    this.syncPalette();
    this.syncCells();
    this.syncWalls();
    this.refreshHint();
    return true;
  }

  private placeTileAt(point: GridPoint, kind: PaletteKind | "clear"): void {
    const wasBoost = tileAt(this.draft, point.c, point.r)?.kind === "boost";
    this.snapshot();
    const outcome = applyPalettePlacement(this.draft, point, kind, this.boostDir);
    if (outcome === "switch") this.enterPairing("switch");
    else if (outcome === "warp") this.enterPairing("warp");
    else if (kind === "warp") this.brushHover = null;
    this.syncCells();
    this.syncWalls();
    this.syncHeartNeed();
    this.refreshHint();
    if (outcome === "boost" && !wasBoost) this.openBoostDirMenu(point);
  }

  private removePickupAt(point: GridPoint): void {
    this.snapshot();
    if (!removeCellPickup(this.draft, point)) return;
    this.syncCells();
    this.syncWalls();
    this.syncHeartNeed();
    this.refreshHint();
  }

  private setBoostDirAt(point: GridPoint, dir: Direction): void {
    this.snapshot();
    this.boostDir = dir;
    setBoost(this.draft, point, dir);
    this.syncCells();
    this.syncWalls();
  }

  private startRelinkSwitch(point: GridPoint): void {
    this.snapshot();
    if (relinkSwitchAt(this.draft, point)) this.enterPairing("switch");
  }

  private clearSwitchLink(point: GridPoint): void {
    this.snapshot();
    if (!unlinkSwitchAt(this.draft, point)) return;
    this.syncCells();
    this.syncWalls();
    this.refreshHint();
  }

  private startRelinkWarp(point: GridPoint): void {
    const tile = tileAt(this.draft, point.c, point.r);
    if (tile?.kind === "warp" && loneWarpPair(this.draft) === tile.pair) this.enterPairing("warp");
  }

  private moveMarkerTo(point: GridPoint, marker: "start" | "goal" | "hatch"): void {
    this.snapshot();
    if (!moveFloorMarker(this.tower, this.floorIndex, point, marker)) return;
    this.syncCells();
    this.syncWalls();
    this.syncHeartNeed();
  }

  private swapFloorEnds(): void {
    this.snapshot();
    if (!swapFloorMarkers(this.tower, this.floorIndex)) return;
    this.syncCells();
    this.syncWalls();
    this.syncHeartNeed();
  }

  private mountThemes(): void {
    this.themeSelect.replaceChildren();
    for (const id of FLOOR_THEMES) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = FLOOR_THEME_META[id].label;
      this.themeSelect.append(option);
    }
    this.syncThemes();
  }

  private setTheme(theme: FloorThemeId): void {
    if (this.draft.theme === theme) return;
    this.snapshot();
    this.draft.theme = theme;
    this.syncThemes();
  }

  private syncThemes(): void {
    const theme = parseFloorTheme(this.draft.theme);
    this.board.dataset.theme = theme;
    this.sheet.dataset.theme = theme;
    this.themeSelect.value = theme;
  }

  private mountSkies(): void {
    this.skySelect.replaceChildren();
    const fallback = document.createElement("option");
    fallback.value = "";
    fallback.textContent = "Player sky";
    this.skySelect.append(fallback);
    for (const [index, theme] of SKY_THEMES.entries()) {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = theme.label;
      this.skySelect.append(option);
    }
    this.syncSky();
  }

  private setSkyTheme(raw: string): void {
    const next = raw === "" ? undefined : clampSkyThemeIndex(Number(raw));
    const current = typeof this.draft.skyTheme === "number"
      ? clampSkyThemeIndex(this.draft.skyTheme)
      : undefined;
    if (current === next) return;
    this.snapshot();
    if (typeof next === "number") this.draft.skyTheme = next;
    else delete this.draft.skyTheme;
    this.syncSky();
  }

  private syncSky(): void {
    const value = typeof this.draft.skyTheme === "number"
      ? String(clampSkyThemeIndex(this.draft.skyTheme))
      : "";
    this.skySelect.value = value;
  }

  private toggleSettingsPanel(): void {
    if (this.settingsPanel.hidden) this.showSettingsPanel();
    else this.hideSettingsPanel();
  }

  private showSettingsPanel(): void {
    this.settingsPanel.hidden = false;
    this.settingsOpen.setAttribute("aria-expanded", "true");
    this.settingsOpen.dataset.open = "true";
    this.syncPhysics();
  }

  private hideSettingsPanel(): void {
    this.settingsPanel.hidden = true;
    this.settingsOpen.setAttribute("aria-expanded", "false");
    delete this.settingsOpen.dataset.open;
    this.endEdit();
  }

  private onRootPointerDown = (event: PointerEvent): void => {
    const target = event.target as Node | null;
    if (!this.settingsPanel.hidden && !(target && this.settingsField.contains(target))) {
      this.hideSettingsPanel();
    }
    if (this.tileMenu.at && !this.tileMenu.contains(target)) {
      this.hideTileMenu();
    }
  };

  private setPhysicsEnabled(enabled: boolean): void {
    this.snapshot();
    const next = this.physicsPanel.applyEnabled(this.draft.physics, enabled);
    if (next) this.draft.physics = next;
    else delete this.draft.physics;
    this.syncPhysics();
  }

  private setPhysicsValue(key: PhysicsSettingKey, value: number): void {
    this.beginEdit();
    this.draft.physics = this.physicsPanel.writeValue(this.draft.physics, key, value);
    this.syncPhysics();
  }

  private syncPhysics(): void {
    this.physicsPanel.sync(this.draft.physics);
  }

  private setBrush(kind: EditorTool): void {
    const pair = this.pairing();
    if (pair && kind !== pair) return;
    const changed = this.brush !== kind;
    this.brush = kind;
    if (pair && this.brush !== pair) this.brush = pair;
    if (!this.hoverBrush()) this.brushHover = null;
    this.hideTileMenu();
    this.syncPalette();
    this.syncCells();
    if (changed && !this.pairing()) this.toastTool();
    else this.refreshHint();
  }

  private commitName(): void {
    setLevelName(this.tower, this.nameInput.value);
    this.syncName();
  }

  private async share(): Promise<void> {
    this.commitName();
    const result = await this.callbacks.onShare(cloneTower(this.tower));
    if (!this.isOpen()) return;
    if (result === null) this.flash("This level is too big to fit in a link.");
    else if (result) this.flash("Link copied.");
    else this.flash("Couldn't copy. The address bar has the link.");
  }

  private save(): void {
    this.commitName();
    if (this.mode === "campaign") {
      const saved = this.persistAuthoredDraft();
      if (!saved) {
        this.callbacks.onToast("This level is too big to save.");
        return;
      }
      this.callbacks.onToast("Saved tower draft on this device.");
      return;
    }
    const saved = saveLevel(this.tower);
    if (!saved) {
      this.callbacks.onToast("This level is too big to save.");
      return;
    }
    this.callbacks.onToast("Saved to this device.");
  }

  private persistAuthoredDraft(): AuthoredLevel | null {
    if (this.draftId) {
      const replaced = replaceAuthoredLevel(this.draftId, this.tower);
      if (replaced) this.draftId = replaced.id;
      return replaced;
    }
    const saved = saveAuthoredLevel(this.tower);
    if (saved) this.draftId = saved.id;
    return saved;
  }

  private showDrafts(): void {
    if (this.mode !== "campaign") return;
    this.draftsPanel.show();
  }

  private applyLoadedDraft(tower: Tower, id: string): void {
    this.draftId = id;
    this.tower = tower;
    if (this.tower.floors.length > 1) this.tower = { floors: [cloneTower(this.tower).floors[0]!] };
    this.floorIndex = 0;
    this.brush = "move";
    this.pairingMode = null;
    this.resetHistory();
    this.syncName();
    this.syncSize();
    this.syncFloors();
    this.syncPalette();
    this.syncThemes();
    this.syncSky();
    this.syncPhysics();
    this.renderBoard();
    this.flash("Loaded tower draft.");
  }

  private async copyModel(): Promise<void> {
    if (this.mode !== "campaign") return;
    const line = formatAuthoredFloorLine(this.tower);
    if (!line) {
      this.flash("This level is too big to copy.");
      return;
    }
    const ok = await copyText(line);
    if (!this.isOpen()) return;
    if (ok) this.flash("Copied model. Paste it into authoredFloors.ts.");
    else this.flash("Couldn't copy. Try again or check clipboard permission.");
  }

  private showGuide(): void {
    this.guidePanel.show();
  }

  private syncName(): void {
    this.nameInput.value = levelNameOf(this.tower);
  }

  private flash(message: string): void {
    this.showToast("", message, 1600);
  }

  private toastTool(): void {
    this.showToast(HINT_TITLE[this.brush], HINT_BRUSH[this.brush], 2400);
  }

  private showToast(title: string, body: string, duration: number | "sticky" = 2400): void {
    this.hintTitle.textContent = title;
    this.hintTitle.hidden = !title;
    this.hintBody.textContent = body;
    this.hint.hidden = false;
    this.hint.dataset.phase = "out";
    requestAnimationFrame(() => {
      if (!this.isOpen() || this.hint.hidden) return;
      this.hint.dataset.phase = "in";
    });
    window.clearTimeout(this.noticeTimer);
    if (duration === "sticky") {
      this.noticeTimer = 0;
      return;
    }
    this.noticeTimer = window.setTimeout(() => {
      this.noticeTimer = 0;
      this.hideToast();
    }, duration);
  }

  private hideToast(): void {
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = 0;
    delete this.hint.dataset.phase;
    this.hint.hidden = true;
  }

  private refreshHint(): void {
    const pair = this.pairing();
    if (pair === "warp") {
      this.showToast(
        HINT_TITLE["warp-pair"],
        "Click two cells to link a warp. Click a warp to remove that end.",
        "sticky",
      );
      return;
    }
    if (pair === "switch") {
      this.showToast(HINT_TITLE["switch-pair"], "Click a wall or open edge to link. Esc cancels.", "sticky");
      return;
    }
    if (this.noticeTimer === 0) this.hideToast();
  }

  private get draft(): Maze {
    const floor = this.tower.floors[this.floorIndex];
    if (!floor) throw new Error("Missing floor");
    return floor;
  }

  private changeSize(axis: "cols" | "rows", delta: number): void {
    if (this.pairing()) return;
    if (delta > 0) {
      this.insertAt(axis === "cols" ? "col" : "row", axis === "cols" ? this.draft.cols : this.draft.rows);
      return;
    }
    if (axis === "cols") this.removeColumn(this.draft.cols - 1);
    else this.removeRow(this.draft.rows - 1);
  }

  private insertAt(kind: "col" | "row", at: number): void {
    if (this.pairing()) return;
    if (kind === "col") {
      if (this.draft.cols >= MAZE_MAX) return;
      this.snapshot();
      this.tower = insertFloorColumn(this.tower, this.floorIndex, at);
    } else {
      if (this.draft.rows >= MAZE_MAX) return;
      this.snapshot();
      this.tower = insertFloorRow(this.tower, this.floorIndex, at);
    }
    this.gridChrome.clearSelection();
    this.gridChrome.hideGap();
    this.hideTileMenu();
    this.syncSize();
    this.renderBoard();
  }

  private removeColumn(index: number): void {
    if (this.draft.cols <= MAZE_MIN) return;
    this.snapshot();
    this.tower = deleteFloorColumn(this.tower, this.floorIndex, index);
    this.gridChrome.clearSelection();
    this.gridChrome.hideGap();
    this.hideTileMenu();
    this.syncSize();
    this.renderBoard();
  }

  private removeRow(index: number): void {
    if (this.draft.rows <= MAZE_MIN) return;
    this.snapshot();
    this.tower = deleteFloorRow(this.tower, this.floorIndex, index);
    this.gridChrome.clearSelection();
    this.gridChrome.hideGap();
    this.hideTileMenu();
    this.syncSize();
    this.renderBoard();
  }

  private clearLineSelect(): void {
    this.gridChrome.clearSelection();
  }

  private hideGap(): void {
    this.gridChrome.hideGap();
  }

  private syncChrome(): void {
    this.gridChrome.sync();
  }

  private selectFloor(index: number): void {
    if (this.pairing()) return;
    if (!Number.isInteger(index) || index < 0 || index >= this.tower.floors.length) return;
    if (index === this.floorIndex) return;
    this.floorIndex = index;
    this.stroke = null;
    this.wallDrag = null;
    this.pairingMode = null;
    this.clearPendingHold();
    this.clearTileDrag();
    this.hideTileMenu();
    this.hideSettingsPanel();
    this.syncFloors();
    this.syncPalette();
    this.syncThemes();
    this.syncSky();
    this.syncPhysics();
    this.renderBoard();
    this.refreshHint();
  }

  private changeFloors(delta: number): void {
    if (this.mode === "campaign" || this.pairing()) return;
    this.snapshot();
    if (delta > 0) {
      this.tower = addFloor(this.tower);
      this.floorIndex = this.tower.floors.length - 1;
    } else {
      this.tower = removeFloor(this.tower, this.floorIndex);
      this.floorIndex = Math.min(this.floorIndex, this.tower.floors.length - 1);
    }
    this.stroke = null;
    this.wallDrag = null;
    this.pairingMode = null;
    this.clearPendingHold();
    this.clearTileDrag();
    this.hideTileMenu();
    this.syncFloors();
    this.syncPalette();
    this.syncThemes();
    this.syncSky();
    this.syncPhysics();
    this.renderBoard();
    this.refreshHint();
  }

  private syncFloors(): void {
    const host = this.require("[data-floors]");
    host.replaceChildren();
    const count = this.tower.floors.length;
    const busy = this.pairing() !== null;
    const canRemove = count > FLOOR_MIN && !busy;
    this.tower.floors.forEach((_, index) => {
      const row = document.createElement("div");
      row.className = styles.floorRow;

      const button = document.createElement("button");
      button.type = "button";
      button.className = styles.floorTab;
      button.dataset.floor = String(index);
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", String(index === this.floorIndex));
      button.textContent = floorName(index);
      button.disabled = busy;
      if (index === this.floorIndex) button.classList.add(styles.floorTabActive);
      setTip(button, `${floorName(index)}\nEdit this floor of the tower.`);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = styles.floorRemove;
      remove.dataset.floor = "remove";
      remove.dataset.index = String(index);
      remove.disabled = !canRemove;
      remove.setAttribute("aria-label", `Remove ${floorName(index)}`);
      setTip(remove, `Remove ${floorName(index)}\nDelete this floor from the tower.`);
      remove.innerHTML = iconSvg("minus");

      row.append(button, remove);
      host.append(row);
    });
    const add = document.createElement("button");
    add.type = "button";
    add.className = styles.floorAdd;
    add.dataset.floor = "add";
    add.disabled = count >= FLOOR_MAX || busy;
    setTip(add, "Add floor\nStack another floor onto this tower.");
    add.innerHTML = `${iconSvg("plus")}Add floor`;
    host.append(add);
  }

  private removeFloorAt(index: number): void {
    if (this.mode === "campaign" || this.pairing()) return;
    if (!Number.isInteger(index) || this.tower.floors.length <= FLOOR_MIN) return;
    this.snapshot();
    this.tower = removeFloor(this.tower, index);
    this.floorIndex = Math.min(this.floorIndex, this.tower.floors.length - 1);
    this.clearLineSelect();
    this.stroke = null;
    this.wallDrag = null;
    this.pairingMode = null;
    this.clearPendingHold();
    this.clearTileDrag();
    this.hideTileMenu();
    this.syncFloors();
    this.syncPalette();
    this.syncThemes();
    this.syncSky();
    this.syncPhysics();
    this.renderBoard();
    this.refreshHint();
  }

  private syncFloorLocks(busy: boolean): void {
    const host = this.require("[data-floors]");
    const canRemove = this.tower.floors.length > FLOOR_MIN && !busy;
    for (const button of host.querySelectorAll<HTMLButtonElement>("[data-floor]")) {
      if (button.dataset.floor === "add") {
        button.disabled = this.tower.floors.length >= FLOOR_MAX || busy;
      } else if (button.dataset.floor === "remove") {
        button.disabled = !canRemove;
      } else {
        button.disabled = busy;
      }
    }
  }

  private syncPalette(): void {
    const pairing = this.pairing();
    for (const [id, button] of this.paletteButtons) {
      const on = this.brush === id;
      const peek = this.toolPeek === id;
      button.hidden = false;
      button.disabled = pairing !== null;
      button.classList.toggle("selected", on);
      button.classList.toggle("peek", peek);
      button.setAttribute("aria-checked", String(on));
    }
    this.syncFloorLocks(pairing !== null);
    this.syncHistoryButtons();
    this.board.dataset.brush = this.brush;
    if (pairing) this.board.dataset.pairing = pairing;
    else delete this.board.dataset.pairing;
    if (pairing === "switch") {
      const tone = lastPendingSwitchTone(this.draft);
      this.board.style.setProperty("--switch-link", `var(--maze-switch-${tone})`);
    } else {
      this.board.style.removeProperty("--switch-link");
    }
    if (pairing === "warp") {
      const pair = loneWarpPair(this.draft) ?? 0;
      this.board.style.setProperty("--warp-link", `var(--maze-warp-${pair % WARP_COLOR_COUNT})`);
    } else {
      this.board.style.removeProperty("--warp-link");
    }
  }

  private syncSize(): void {
    this.colReadout.textContent = String(this.draft.cols);
    this.rowReadout.textContent = String(this.draft.rows);
    for (const button of this.root.querySelectorAll<HTMLButtonElement>("[data-sizes] [data-delta]")) {
      const axis = button.dataset.axis === "rows" ? "rows" : "cols";
      const value = axis === "rows" ? this.draft.rows : this.draft.cols;
      const delta = Number(button.dataset.delta);
      button.disabled = delta < 0 ? value <= MAZE_MIN : value >= MAZE_MAX;
    }
    this.syncHeartNeed();
    this.syncChrome();
  }

  private syncHeartNeed(): void {
    const lives = maxHeartsOf(this.tower);
    this.heartNeedReadout.textContent = String(lives);
    for (const button of this.root.querySelectorAll<HTMLButtonElement>("[data-hearts-delta]")) {
      const delta = Number(button.dataset.heartsDelta);
      button.disabled = delta < 0 ? lives <= 0 : lives >= MAX_HEARTS_CAP;
    }
  }

  private changeMaxHearts(delta: number): void {
    if (!Number.isFinite(delta) || delta === 0) return;
    this.snapshot();
    setMaxHearts(this.tower, maxHeartsOf(this.tower) + delta);
    this.syncHeartNeed();
  }

  private renderBoard(): void {
    const { cols, rows } = this.draft;
    renderBoardDom({
      board: this.board,
      sheet: this.sheet,
      colRail: this.colRail,
      rowRail: this.rowRail,
      cells: this.cells,
      walls: this.walls,
    }, cols, rows);
    this.syncSize();
    this.syncCells();
    this.syncWalls();
  }

  private syncCells(): void {
    const openPairs = openWarpPairs(this.draft);
    for (const id of this.cells.keys()) {
      const [c, r] = id.split(",").map(Number);
      if (c === undefined || r === undefined) continue;
      this.syncCell(c, r, openPairs);
    }
  }

  private syncCell(c: number, r: number, openPairs?: ReadonlySet<number>): void {
    const cell = this.cells.get(`${c},${r}`);
    if (!cell) return;
    const resolvedOpenPairs = openPairs instanceof Set
      ? openPairs
      : openPairs
        ? new Set(openPairs)
        : openWarpPairs(this.draft);
    const drag = this.tileDrag;
    const hoverBrush = this.hoverBrush();
    const selectHover = this.selectHoverActive() ? this.brushHover : null;
    const hoverAt = hoverBrush && this.brushHover ? this.brushHover : null;
    const loneWarp = this.pairing() === "warp" ? loneWarpPair(this.draft) : null;
    const last = this.tower.floors.length - 1;
    let paint = describeCell(this.draft, c, r, resolvedOpenPairs, this.floorIndex === last, this.floorIndex > 0);
    const isSource = !!drag && (!drag.held || drag.moved) && drag.from.c === c && drag.from.r === r;
    const isHeld = !!drag && drag.held && !drag.moved && drag.from.c === c && drag.from.r === r;
    const isOver = !!drag && drag.moved && drag.over.c === c && drag.over.r === r;
    const here = tileAt(this.draft, c, r);
    const isPairSource = loneWarp !== null && here?.kind === "warp" && here.pair === loneWarp;
    const isBrushHover = !!hoverAt && hoverAt.c === c && hoverAt.r === r && !isPairSource;
    const isSelectHover = !!selectHover && selectHover.c === c && selectHover.r === r && !isSource;
    const matchHover = isBrushHover && hoverBrush && !drag ? cellMatchesBrush(this.draft, c, r, hoverBrush) : false;
    const ghost = isBrushHover && hoverBrush && !matchHover ? this.describeBrushGhost(hoverBrush, c, r) : null;
    if (isOver && this.canDropAt(drag.over, drag.lift)) {
      paint = describeLift(drag.lift, c, r, this.floorIndex > 0);
    } else if (ghost?.ok) {
      paint = ghost.paint;
    }
    cell.dataset.kind = paint.kind;
    if (paint.dir) cell.dataset.dir = paint.dir;
    else delete cell.dataset.dir;
    if (paint.pair !== undefined) cell.dataset.pair = String(paint.pair);
    else delete cell.dataset.pair;
    if (paint.open) cell.dataset.open = "true";
    else delete cell.dataset.open;
    const spot = { c, r };
    let pickupKind: (typeof COLLECTIBLE_KINDS)[number] | null = null;
    for (const kind of COLLECTIBLE_KINDS) {
      const dropMatch = isOver && drag.lift.kind === kind;
      const active = dropMatch
        ? this.canDropAt(drag.over, drag.lift)
        : paint.kind === kind
          || (hasCollectible(this.draft, kind, spot)
            && !COLLECTIBLE_KINDS.some((other) => other !== kind && paint.kind === other));
      if (active) {
        cell.dataset[kind] = "true";
        pickupKind ??= kind;
      } else {
        delete cell.dataset[kind];
      }
    }
    const pickup = cell.firstElementChild as HTMLElement | null;
    if (pickup) setPickupIcon(pickup, pickupKind);
    if (isSource || isPairSource) cell.dataset.dragging = "true";
    else delete cell.dataset.dragging;
    if (isOver) {
      cell.dataset.drop = this.canDropAt(drag.over, drag.lift) ? "ok" : "no";
      delete cell.dataset.preview;
    } else if (isHeld) {
      cell.dataset.drop = "ok";
      delete cell.dataset.preview;
    } else if (ghost) {
      cell.dataset.preview = ghost.ok ? "ok" : "no";
      delete cell.dataset.drop;
    } else {
      delete cell.dataset.drop;
      delete cell.dataset.preview;
    }
    const menuOn = this.tileMenu.isOpenAt(c, r);
    if (menuOn) cell.dataset.menu = "true";
    else delete cell.dataset.menu;
    if ((isSelectHover || matchHover) && !menuOn) cell.dataset.hover = "true";
    else delete cell.dataset.hover;
    if (this.pairing() === "warp" && !isPairSource) {
      const linkOk = loneWarp !== null
        && tileAt(this.draft, c, r)?.kind !== "warp"
        && this.canBrushAt({ c, r }, { kind: "warp", pair: loneWarp });
      if (linkOk) cell.dataset.link = "true";
      else delete cell.dataset.link;
    } else {
      delete cell.dataset.link;
    }
    cell.setAttribute("aria-label", paint.label);
  }

  private syncWalls(): void {
    for (const [id, wall] of this.walls) {
      const axis: WallAxis = id.startsWith("h:") ? "h" : "v";
      const c = Number(wall.dataset.c);
      const r = Number(wall.dataset.r);
      this.paintWall(wall, axis, c, r);
    }
  }

  private paintWall(wall: HTMLElement, axis: WallAxis, c: number, r: number): void {
    const open = !interiorClosed(this.draft, axis, c, r);
    wall.dataset.open = String(open);
    const tone = switchTone(this.draft, axis, c, r);
    if (tone === null) delete wall.dataset.pair;
    else wall.dataset.pair = String(tone);
    if (this.pairing() === "switch") wall.dataset.link = "true";
    else delete wall.dataset.link;
    if (axis === "v") {
      const joinN = !open && r > 0
        && (interiorClosed(this.draft, "h", c, r - 1) || interiorClosed(this.draft, "h", c + 1, r - 1));
      const joinS = !open
        && (interiorClosed(this.draft, "h", c, r) || interiorClosed(this.draft, "h", c + 1, r));
      if (joinN) wall.dataset.joinN = "true";
      else delete wall.dataset.joinN;
      if (joinS) wall.dataset.joinS = "true";
      else delete wall.dataset.joinS;
      delete wall.dataset.joinW;
      delete wall.dataset.joinE;
    } else {
      const joinW = !open && c > 0
        && (interiorClosed(this.draft, "v", c - 1, r) || interiorClosed(this.draft, "v", c - 1, r + 1));
      const joinE = !open
        && (interiorClosed(this.draft, "v", c, r) || interiorClosed(this.draft, "v", c, r + 1));
      if (joinW) wall.dataset.joinW = "true";
      else delete wall.dataset.joinW;
      if (joinE) wall.dataset.joinE = "true";
      else delete wall.dataset.joinE;
      delete wall.dataset.joinN;
      delete wall.dataset.joinS;
    }
    const gate = open ? undefined : oneWayAt(this.draft, { axis, c, r });
    if (gate) wall.dataset.oneWay = gate.dir;
    else delete wall.dataset.oneWay;
    const direction = axis === "v" ? "Vertical" : "Horizontal";
    const linked = tone === null ? "" : ", linked to a switch";
    const passage = gate ? `, one-way ${DIR_WORD[gate.dir]}` : "";
    wall.setAttribute("aria-label", `${direction} wall, ${open ? "open" : "closed"}${linked}${passage}`);
  }

  private onBoardContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (this.pointerId !== null || this.tileDrag || this.pendingHold) return;
    if (this.pairing()) this.cancelPairing();
    const point = this.cellAt(event.clientX, event.clientY);
    if (!point) {
      this.hideTileMenu();
      return;
    }
    this.openTileMenu(point);
  };

  private onLostPointerCapture = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.stroke = null;
    this.wallDrag = null;
    this.gateStroke.clear();
    this.boostMenuAt = null;
    this.boostGesture = null;
    this.clearPendingHold();
    this.clearTileDrag();
    this.endEdit();
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.pointerId !== null) return;
    event.preventDefault();
    this.pointerId = event.pointerId;
    this.stroke = null;
    this.wallDrag = null;
    this.gateStroke.clear();
    this.boostMenuAt = null;
    this.boostGesture = null;
    this.clearPendingHold();
    this.clearTileDrag();
    if (this.gridChrome.selectedLine) this.clearLineSelect();
    this.hideGap();
    if (!this.tileMenu.contains(event.target as Node)) this.hideTileMenu();
    this.board.setPointerCapture?.(event.pointerId);

    const pair = this.pairing();
    if (pair === "switch") {
      const wall = elementAt(event.clientX, event.clientY, "data-wall");
      if (wall?.dataset.link === "true") {
        this.snapshot();
        this.stroke = "close";
        this.bindSwitch(wall);
        if (!pendingSwitch(this.draft)) {
          this.pairingMode = null;
          this.brush = "move";
        }
        this.syncPalette();
        this.syncCells();
        this.syncWalls();
        this.refreshHint();
      }
      return;
    }
    if (pair === "warp") {
      const point = this.cellAt(event.clientX, event.clientY);
      const lone = loneWarpPair(this.draft);
      if (
        point
        && lone !== null
        && tileAt(this.draft, point.c, point.r)?.kind !== "warp"
        && this.canBrushAt(point, { kind: "warp", pair: lone })
      ) {
        this.brush = "warp";
        this.applyPaint(event.clientX, event.clientY);
      }
      return;
    }

    if (this.brush === "move" && this.beginTileDrag(event.clientX, event.clientY)) return;

    const point = this.cellAt(event.clientX, event.clientY);
    const lift = point ? this.liftableAt(point) : null;
    const wall = elementAt(event.clientX, event.clientY, "data-wall");
    const wallAction = wall !== null
      && (this.brush === "wall" || this.brush === "gate" || (this.brush === "erase" && wall.dataset.open !== "true"))
      && (!lift || this.nearWallEdge(wall, event.clientX, event.clientY));

    if (!wallAction && point && lift) {
      this.startPendingHold(event.pointerId, point, lift, event.clientX, event.clientY);
      return;
    }

    if (this.brush === "wall") {
      this.beginWallDrag(event.clientX, event.clientY);
      if (this.wallDrag) return;
    }

    this.applyPaint(event.clientX, event.clientY);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) {
      this.updateBrushHover(event.clientX, event.clientY);
      return;
    }
    if (this.pendingHold) {
      const hold = this.pendingHold;
      const dist = Math.hypot(event.clientX - hold.downX, event.clientY - hold.downY);
      const nowCell = this.cellAt(event.clientX, event.clientY);
      if (dist < HOLD_MOVE_SLOP_PX && nowCell && samePoint(nowCell, hold.point)) {
        return;
      }
      this.clearPendingHold();
      const fixedEnd = hold.lift.kind === "start" || hold.lift.kind === "goal" || hold.lift.kind === "hatch";
      if (fixedEnd || this.brush === "wall" || this.brush === "gate") {
        this.beginTileDragAt(hold.point, hold.lift, false);
        this.extendTileDrag(event.clientX, event.clientY);
        return;
      }
      if (!cellMatchesBrush(this.draft, hold.point.c, hold.point.r, this.brush)) {
        if (this.brush === "erase") {
          this.beginEdit();
          clearFloor(this.draft, hold.point);
          this.syncCells();
          this.syncWalls();
          this.syncHeartNeed();
        } else {
          this.applyPaint(hold.downX, hold.downY);
        }
      }
    }
    if (this.tileDrag) {
      this.extendTileDrag(event.clientX, event.clientY);
      return;
    }
    if (this.wallDrag) {
      this.extendWallDrag(event.clientX, event.clientY);
      return;
    }
    this.applyPaint(event.clientX, event.clientY);
  };

  private onPairHoverLeave = (): void => {
    this.setToolPeek(null);
    const prev = this.brushHover;
    if (!prev) return;
    this.brushHover = null;
    if (this.hoverBrush() || this.selectHoverActive()) this.syncCell(prev.c, prev.r);
  };

  private hoverBrush(): PaletteKind | null {
    if (this.pairing() === "switch") return null;
    if (this.pairing() === "warp") return "warp";
    if (this.brush === "move" || this.brush === "erase" || this.brush === "wall" || this.brush === "gate") return null;
    return this.brush;
  }

  private selectHoverActive(): boolean {
    return this.brush === "move" && !this.pairing() && !this.tileDrag;
  }

  private setToolPeek(kind: PaletteKind | null): void {
    if (this.toolPeek === kind) return;
    this.toolPeek = kind;
    this.syncPalette();
  }

  private paletteKindAt(c: number, r: number): PaletteKind | null {
    const pickup = collectibleAt(this.draft, { c, r });
    if (pickup) return pickup;
    if (this.draft.holes.some((hole) => hole.c === c && hole.r === r)) return "pit";
    const tile = tileAt(this.draft, c, r);
    if (
      tile?.kind === "boost"
      || tile?.kind === "warp"
      || tile?.kind === "ice"
      || tile?.kind === "crumble"
      || tile?.kind === "block"
      || tile?.kind === "switch"
    ) {
      return tile.kind;
    }
    return null;
  }

  private updateBrushHover(x: number, y: number): void {
    const point = this.cellAt(x, y);
    this.setToolPeek(point ? this.paletteKindAt(point.c, point.r) : null);
    if (!this.hoverBrush() && !this.selectHoverActive()) {
      const prev = this.brushHover;
      if (prev) {
        this.brushHover = null;
        this.syncCell(prev.c, prev.r);
      }
      return;
    }
    if (point && this.brushHover && samePoint(point, this.brushHover)) return;
    if (!point && !this.brushHover) return;
    const prev = this.brushHover;
    this.brushHover = point;
    const openPairs = openWarpPairs(this.draft);
    if (prev) this.syncCell(prev.c, prev.r, openPairs);
    if (point) this.syncCell(point.c, point.r, openPairs);
  }

  private describeBrushGhost(brush: PaletteKind, c: number, r: number): { paint: CellPaint; ok: boolean } {
    const where = `column ${c + 1}, row ${r + 1}`;
    const point = { c, r };
    if (brush === "pit") {
      return {
        paint: { kind: "pit", label: `Place pit, ${where}` },
        ok: this.canBrushAt(point, { kind: "pit" }),
      };
    }
    if (brush === "boost") {
      return {
        paint: { kind: "boost", dir: this.boostDir, label: `Place boost ${DIR_WORD[this.boostDir]}, ${where}` },
        ok: this.canBrushAt(point, { kind: "boost", dir: this.boostDir }),
      };
    }
    if (brush === "ice") {
      return {
        paint: { kind: "ice", label: `Place ice, ${where}` },
        ok: this.canBrushAt(point, { kind: "ice" }),
      };
    }
    if (brush === "crumble") {
      return {
        paint: { kind: "crumble", label: `Place crumble, ${where}` },
        ok: this.canBrushAt(point, { kind: "crumble" }),
      };
    }
    if (brush === "block") {
      return {
        paint: { kind: "block", label: `Place block, ${where}` },
        ok: this.canBrushAt(point, { kind: "block" }),
      };
    }
    if (isCollectibleKind(brush)) {
      return {
        paint: { kind: brush, label: `Place ${brush}, ${where}` },
        ok: this.canBrushAt(point, { kind: brush }),
      };
    }
    if (brush === "warp") {
      const pair = loneWarpPair(this.draft) ?? previewWarpPair(this.draft);
      const color = pair % WARP_COLOR_COUNT;
      const ok = tileAt(this.draft, c, r)?.kind !== "warp"
        && this.canBrushAt(point, { kind: "warp", pair });
      return {
        paint: {
          kind: "warp",
          pair: color,
          open: true,
          label: `Place warp ${color + 1}, ${where}`,
        },
        ok,
      };
    }
    const tone = previewSwitchTone(this.draft);
    return {
      paint: {
        kind: "switch",
        pair: tone % 6,
        open: true,
        label: `Place switch, ${where}`,
      },
      ok: this.canBrushAt(point, { kind: "switch", tone, wall: null }),
    };
  }

  private canBrushAt(point: { c: number; r: number }, lift: LiftedTile): boolean {
    return canDropLifted(this.draft, { c: -1, r: -1 }, point, lift);
  }

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    const hold = this.pendingHold;
    this.clearPendingHold();
    const drag = this.tileDrag;
    const hadWallDrag = this.wallDrag !== null;
    const hadStroke = this.stroke !== null;
    const boostMenuAt = this.boostMenuAt;
    const boostGesture = this.boostGesture;
    this.pointerId = null;
    this.stroke = null;
    this.wallDrag = null;
    this.gateStroke.clear();
    this.boostMenuAt = null;
    this.boostGesture = null;
    if (hold) {
      if (!this.pairing() && cellMatchesBrush(this.draft, hold.point.c, hold.point.r, this.brush)) {
        this.openTileMenu(hold.point);
        return;
      }
      if (this.brush === "erase") {
        this.beginEdit();
        clearFloor(this.draft, hold.point);
        this.syncCells();
        this.syncWalls();
        this.syncHeartNeed();
        this.endEdit();
        return;
      }
      this.applyPaint(hold.downX, hold.downY);
      const afterMenuAt = this.boostMenuAt;
      const afterGesture = this.boostGesture;
      this.stroke = null;
      this.boostMenuAt = null;
      this.boostGesture = null;
      this.endEdit();
      if (afterGesture === "paint" && afterMenuAt && this.brush === "boost" && !this.pairing()) {
        this.openBoostDirMenu(afterMenuAt);
      }
      return;
    }
    if (drag && drag.moved) {
      if (this.canDropAt(drag.over, drag.lift)) {
        this.snapshot();
        this.commitLift(drag.from, drag.over, drag.lift);
      }
      this.clearTileDrag();
      this.syncCells();
      this.syncWalls();
      this.syncHeartNeed();
      this.endEdit();
      return;
    }
    const clickAt = drag?.from ?? (!hadWallDrag && !hadStroke ? this.cellAt(event.clientX, event.clientY) : null);
    const wasHeld = drag?.held === true;
    this.clearTileDrag();
    this.endEdit();
    if (boostGesture === "paint" && boostMenuAt && this.brush === "boost" && !this.pairing()) {
      this.openBoostDirMenu(boostMenuAt);
      return;
    }
    if (!this.pairing() && this.brush === "move" && !wasHeld && !hadWallDrag && !hadStroke && clickAt) {
      this.openTileMenu(clickAt);
    }
  };

  private clearTileDrag(): void {
    if (this.holdMoveTimer !== 0) {
      window.clearTimeout(this.holdMoveTimer);
      this.holdMoveTimer = 0;
    }
    this.tileDrag = null;
    this.board.classList.remove(styles.dragging);
    for (const cell of this.cells.values()) {
      delete cell.dataset.dragging;
      delete cell.dataset.drop;
    }
    if (this.hoverBrush() && this.brushHover) this.syncCells();
  }

  private clearPendingHold(): void {
    if (!this.pendingHold) return;
    window.clearTimeout(this.pendingHold.timer);
    this.pendingHold = null;
  }

  private startPendingHold(
    pointerId: number,
    point: GridPoint,
    lift: LiftedTile,
    downX: number,
    downY: number,
  ): void {
    this.clearPendingHold();
    const timer = window.setTimeout(() => {
      const active = this.pendingHold;
      if (!active || active.pointerId !== pointerId) return;
      this.pendingHold = null;
      this.beginTileDragAt(active.point, active.lift, true);
    }, HOLD_PICKUP_MS);
    this.pendingHold = { pointerId, point, lift, downX, downY, timer };
  }

  private nearWallEdge(wall: HTMLElement, x: number, y: number): boolean {
    return isNearWallSeam(this.board, this.draft, wall, x, y);
  }

  private applyPaint(x: number, y: number): void {
    if (this.pairing() === "switch") return;
    if (this.brush === "erase") {
      const wall = elementAt(x, y, "data-wall");
      if (wall) {
        const axis: WallAxis = wall.dataset.axis === "h" ? "h" : "v";
        const c = Number(wall.dataset.c);
        const r = Number(wall.dataset.r);
        if (Number.isInteger(c) && Number.isInteger(r) && interiorClosed(this.draft, axis, c, r)) {
          this.beginEdit();
          setInteriorWall(this.draft, axis, c, r, false);
          this.syncCells();
          this.syncWalls();
        }
        return;
      }
      const point = this.cellAt(x, y);
      if (!point) return;
      this.beginEdit();
      clearFloor(this.draft, point);
      this.syncCells();
      this.syncWalls();
      this.syncHeartNeed();
      return;
    }

    const brush = this.brush;
    if (brush === "gate") {
      this.paintGate(x, y);
      return;
    }
    if (brush === "move" || brush === "wall") return;
    if ((brush === "warp" || brush === "switch") && this.stroke !== null) return;
    if (this.pairing() === "warp" && brush !== "warp") return;

    if (brush === "switch") {
      const wall = elementAt(x, y, "data-wall");
      if (wall) {
        this.beginEdit();
        this.stroke = "close";
        this.bindSwitch(wall);
        this.syncCells();
        this.syncWalls();
        this.refreshHint();
        return;
      }
    }

    const point = this.cellAt(x, y);
    if (!point) return;
    if (brush === "boost") {
      const existing = tileAt(this.draft, point.c, point.r);
      if (this.boostGesture === "rotate" && existing?.kind === "boost") {
        this.stroke = "close";
        return;
      }
      this.beginEdit();
      if (this.boostGesture === null && existing?.kind === "boost") {
        const next = NEXT_DIR[existing.dir];
        this.boostDir = next;
        setBoost(this.draft, point, next);
        this.boostGesture = "rotate";
        this.stroke = "close";
      } else {
        setBoost(this.draft, point, this.boostDir);
        this.boostGesture = "paint";
        this.boostMenuAt = point;
        this.stroke = "close";
      }
      this.syncCells();
      this.syncWalls();
      return;
    }
    this.beginEdit();
    if (brush === "warp" || brush === "switch") this.stroke = "close";
    if (brush === "pit") setPit(this.draft, point, true);
    else if (brush === "ice") setIce(this.draft, point);
    else if (brush === "crumble") setCrumble(this.draft, point);
    else if (brush === "block") setBlock(this.draft, point);
    else if (isCollectibleKind(brush)) {
      if (this.stroke === null) toggleCollectible(this.draft, brush, point);
      this.stroke = "close";
    } else if (brush === "switch") {
      paintSwitch(this.draft, point);
      if (pendingSwitch(this.draft)) this.enterPairing("switch");
    } else if (brush === "warp") {
      paintWarp(this.draft, point);
      if (loneWarpPair(this.draft) !== null) this.enterPairing("warp");
      else this.brushHover = null;
    }
    this.syncPalette();
    this.syncCells();
    this.syncWalls();
    this.syncHeartNeed();
    if (brush === "warp" || brush === "switch") this.refreshHint();
  }

  private liftableAt(point: GridPoint): LiftedTile | null {
    const last = this.tower.floors.length - 1;
    return liftAt(this.draft, point, {
      start: true,
      goal: this.floorIndex === last,
      hatch: this.floorIndex !== last,
    });
  }

  private beginTileDrag(x: number, y: number): boolean {
    const point = this.cellAt(x, y);
    if (!point) return false;
    const lift = this.liftableAt(point);
    if (!lift) return false;
    this.beginTileDragAt(point, lift, false);
    this.holdMoveTimer = window.setTimeout(() => {
      this.holdMoveTimer = 0;
      if (!this.tileDrag || this.tileDrag.moved) return;
      this.tileDrag.held = true;
      this.syncCell(this.tileDrag.from.c, this.tileDrag.from.r);
    }, HOLD_PICKUP_MS);
    return true;
  }

  private beginTileDragAt(point: GridPoint, lift: LiftedTile, held: boolean): void {
    this.tileDrag = { lift, from: point, over: point, moved: false, held };
    this.board.classList.add(styles.dragging);
    this.syncCells();
  }

  private extendTileDrag(x: number, y: number): void {
    const drag = this.tileDrag;
    if (!drag) return;
    const point = this.cellAt(x, y);
    if (!point) return;
    if (drag.over.c === point.c && drag.over.r === point.r) return;
    const wasMoved = drag.moved;
    const prev = drag.over;
    drag.over = point;
    drag.moved = drag.moved || !samePoint(point, drag.from);
    const openPairs = openWarpPairs(this.draft);
    if (!wasMoved && drag.moved && !samePoint(prev, drag.from)) {
      this.syncCell(drag.from.c, drag.from.r, openPairs);
    }
    this.syncCell(prev.c, prev.r, openPairs);
    this.syncCell(point.c, point.r, openPairs);
  }

  private canDropAt(to: { c: number; r: number }, lift: LiftedTile): boolean {
    if (lift.kind === "hatch") return !samePoint(to, this.draft.start);
    return canDropLifted(this.draft, this.tileDrag?.from ?? to, to, lift);
  }

  private commitLift(from: { c: number; r: number }, to: { c: number; r: number }, lift: LiftedTile): boolean {
    if (lift.kind === "hatch") {
      if (samePoint(to, this.draft.start)) return false;
      setHatch(this.tower, this.floorIndex, to);
      return !!this.draft.hatch && samePoint(this.draft.hatch, to);
    }
    const moved = moveLifted(this.draft, from, to, lift);
    if (moved && lift.kind === "start") repairTower(this.tower);
    return moved;
  }

  private cellAt(x: number, y: number): { c: number; r: number } | null {
    return this.gridChrome.cellAt(x, y);
  }

  private bindSwitch(wall: HTMLElement): void {
    const axis: WallAxis = wall.dataset.axis === "h" ? "h" : "v";
    const c = Number(wall.dataset.c);
    const r = Number(wall.dataset.r);
    if (!Number.isInteger(c) || !Number.isInteger(r)) return;
    bindSwitchWall(this.draft, { axis, c, r });
  }

  private paintGate(x: number, y: number): void {
    const wall = elementAt(x, y, "data-wall");
    if (!wall) return;
    const axis: WallAxis = wall.dataset.axis === "h" ? "h" : "v";
    const c = Number(wall.dataset.c);
    const r = Number(wall.dataset.r);
    if (!Number.isInteger(c) || !Number.isInteger(r)) return;
    const id = `${axis}:${c},${r}`;
    if (this.gateStroke.has(id)) return;
    this.gateStroke.add(id);
    this.beginEdit();
    this.stroke = "close";
    paintOneWay(this.draft, { axis, c, r });
    this.syncCells();
    this.syncWalls();
  }

  private beginWallDrag(x: number, y: number): void {
    const wall = elementAt(x, y, "data-wall");
    if (!wall) return;
    const axis: WallAxis = wall.dataset.axis === "h" ? "h" : "v";
    const c = Number(wall.dataset.c);
    const r = Number(wall.dataset.r);
    if (!Number.isInteger(c) || !Number.isInteger(r)) return;
    this.beginEdit();
    this.stroke = interiorClosed(this.draft, axis, c, r) ? "open" : "close";
    this.wallDrag = {
      axis,
      anchor: axis === "v" ? c : r,
      origin: axis === "v" ? r : c,
      dir: 0,
    };
    this.commitWall(axis, c, r);
  }

  private extendWallDrag(x: number, y: number): void {
    const drag = this.wallDrag;
    if (!drag) return;
    const along = this.alongIndex(x, y, drag.axis);
    if (drag.dir === 0) {
      if (along === drag.origin) return;
      drag.dir = along > drag.origin ? 1 : -1;
    }
    const reach = Math.max(0, (along - drag.origin) * drag.dir);
    for (let step = 0; step <= reach; step += 1) {
      const index = drag.origin + step * drag.dir;
      const c = drag.axis === "v" ? drag.anchor : index;
      const r = drag.axis === "v" ? index : drag.anchor;
      this.commitWall(drag.axis, c, r);
    }
  }

  private commitWall(axis: WallAxis, c: number, r: number): void {
    if (this.stroke === null) return;
    setInteriorWall(this.draft, axis, c, r, this.stroke === "close");
    this.syncWalls();
    this.syncCells();
  }

  private alongIndex(x: number, y: number, axis: WallAxis): number {
    return this.gridChrome.alongIndex(x, y, axis);
  }

  private onKey = (event: KeyboardEvent): void => {
    if (!this.isOpen()) return;
    if (event.target === this.nameInput || this.nameInput.contains(event.target as Node)) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.nameInput.blur();
      }
      return;
    }
    if (this.guidePanel.isOpen()) {
      if (this.guidePanel.handleKey(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.guidePanel.hide();
        return;
      }
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (this.cancelPairing()) return;
      if (this.tileMenu.at) {
        this.hideTileMenu();
        return;
      }
      if (!this.settingsPanel.hidden) {
        this.hideSettingsPanel();
        return;
      }
      if (this.gridChrome.selectedLine) {
        this.clearLineSelect();
        return;
      }
      this.requestClose();
      return;
    }
    const line = this.gridChrome.selectedLine;
    if ((event.key === "Backspace" || event.key === "Delete") && line && !this.gridChrome.deleteDisabled) {
      event.preventDefault();
      event.stopPropagation();
      if (line.kind === "col") this.removeColumn(line.index);
      else this.removeRow(line.index);
      return;
    }
    const meta = event.metaKey || event.ctrlKey;
    if (!meta || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (key === "y" && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      this.redo();
      return;
    }
    if (event.shiftKey) return;
    if (key === "c") {
      event.preventDefault();
      event.stopPropagation();
      if (this.mode === "campaign") void this.copyModel();
      else void this.share();
    }
  };

  private require<T extends HTMLElement = HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`Missing ${selector}`);
    return el;
  }
}
