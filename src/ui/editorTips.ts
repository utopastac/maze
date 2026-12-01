import { HINT_BRUSH, HINT_TITLE, type EditorTool } from "./editorTools.ts";

/** Escape a tip for a quoted HTML `data-tip` attribute (preserves newlines). */
export function tipAttr(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "&#10;");
}

/** Multiline tips for chrome / stage controls (`data-tip`). */
export const EDITOR_TIPS = {
  undo: "Undo\nRevert the last edit (Ctrl+Z).",
  redo: "Redo\nRestore an undone edit (Ctrl+Shift+Z).",
  guide: "Help\nOpen the short tour of the level editor.",
  copy: "Copy model\nCopy a paste-ready line for authoredFloors.ts.",
  drafts: "Drafts\nLoad tower drafts saved on this device.",
  saveShare: "Save\nKeep this level on this device.",
  saveCampaign: "Save draft\nKeep this tower draft on this device (separate from Saved levels).",
  share: "Share\nCopy a link that opens this level.",
  play: "Play\nSave if needed, then test this level.",
  close: "Close\nLeave the editor without starting a playtest.",
  theme: "Floor theme\nLook of walls and floor for this floor.",
  sky: "Sky\nBackground sky for this floor.",
  settings: "Floor settings\nToggle custom physics for this floor.",
  physics: "Custom physics\nOverride tilt strength and friction for this floor.",
  colsLess: "Fewer columns\nShrink the board by one column (min size applies).",
  colsMore: "More columns\nGrow the board by one column (max size applies).",
  rowsLess: "Fewer rows\nShrink the board by one row (min size applies).",
  rowsMore: "More rows\nGrow the board by one row (max size applies).",
  random: "Random\nCarve a fresh maze layout on this floor.",
  clear: "Clear\nRemove interior walls and painted tiles. Start and goal stay.",
  hearts: "Starting hearts\nHow many lives play begins with for this level.",
  heartsLess: "Fewer hearts\nLower the starting-heart budget.",
  heartsMore: "More hearts\nRaise the starting-heart budget.",
  edgeRow: "Add a row\nAppend a new row along the bottom edge.",
  edgeCol: "Add a column\nAppend a new column along the right edge.",
  gapInsert: "Insert\nAdd a row or column at this gap.",
  deleteLine: "Delete\nRemove the selected row or column.",
  menuClear: "Clear tile\nRemove floor paint and pickups from this cell.",
} as const;

export function toolTip(id: EditorTool): string {
  return `${HINT_TITLE[id]}\n${HINT_BRUSH[id]}`;
}
