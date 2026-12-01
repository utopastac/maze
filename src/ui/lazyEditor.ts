import type { Tower } from "../core/tower.ts";
import type { EditorCallbacks, EditorMode, LevelEditor } from "./editor.ts";

export type { EditorCallbacks, EditorMode };

/** Minimal editor controller surface consumed by App and ShellMenus. */
export interface EditorController {
  isOpen(): boolean;
  modeOf(): EditorMode;
  open(tower: Tower, mode?: EditorMode): void;
  hide(): void;
}

/**
 * Splits `LevelEditor` (and all `editor*.ts` + CSS modules) into an async chunk
 * loaded only when entering `#create` or opening the pause/play editor.
 */
export class LazyLevelEditor implements EditorController {
  private readonly root: HTMLElement;
  private readonly callbacks: EditorCallbacks;
  private inner: LevelEditor | null = null;
  private loading: Promise<LevelEditor> | null = null;
  private pending: { tower: Tower; mode: EditorMode } | null = null;
  private currentMode: EditorMode = "share";

  constructor(root: HTMLElement, callbacks: EditorCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  isOpen(): boolean {
    return this.inner ? this.inner.isOpen() : this.pending !== null;
  }

  modeOf(): EditorMode {
    return this.inner ? this.inner.modeOf() : this.currentMode;
  }

  open(tower: Tower, mode: EditorMode = "share"): void {
    this.currentMode = mode;
    if (this.inner) {
      this.pending = null;
      this.inner.open(tower, mode);
      return;
    }
    this.pending = { tower, mode };
    void this.ensureLoaded().then((editor) => {
      const queued = this.pending;
      if (!queued) return;
      this.pending = null;
      this.currentMode = queued.mode;
      editor.open(queued.tower, queued.mode);
    });
  }

  hide(): void {
    this.pending = null;
    this.inner?.hide();
  }

  private ensureLoaded(): Promise<LevelEditor> {
    if (this.inner) return Promise.resolve(this.inner);
    if (!this.loading) {
      this.loading = import("./editor.ts").then((mod) => {
        const instance = new mod.LevelEditor(this.root, this.callbacks);
        this.inner = instance;
        return instance;
      });
    }
    return this.loading;
  }
}
