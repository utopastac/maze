import {
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  NearestFilter,
  SRGBColorSpace,
} from "three";
import {
  token,
} from "./boardMaterials.ts";

type VoidBlob = {
  x: number;
  y: number;
  r: number;
  rgb: [number, number, number];
  weight: number;
  phase: number;
  speed: number;
  amp: number;
};

const IS_LITTLE_ENDIAN = (() => {
  const buffer = new ArrayBuffer(4);
  new DataView(buffer).setUint32(0, 0x0a0b0c0d, true);
  return new Uint8Array(buffer)[0] === 0x0d;
})();

export class VoidSky {
  // 2× base so skyPixels 0.5 can paint at true half-block fineness.
  private static readonly WIDTH = 320;
  private static readonly HEIGHT = 180;
  /** Cool lightning wash mixed into the painted sky on home-tower strikes. */
  private static readonly FLASH_RGB: [number, number, number] = [228, 238, 255];

  readonly texture: CanvasTexture;
  readonly image: ImageData;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly pixels32: Uint32Array;
  private deep: [number, number, number] = [0, 0, 0];
  private readonly blobs: VoidBlob[];
  private readonly blobX: Float32Array;
  private readonly blobY: Float32Array;
  private readonly blobInvR: Float32Array;
  private readonly blobWeight: Float32Array;
  private readonly blobR: Float32Array;
  private readonly blobG: Float32Array;
  private readonly blobB: Float32Array;
  private chunk = 4;
  private steps = 6;
  private themeId = "";
  private zoom = 1;
  private lastTime = Number.NaN;
  private lastDeepCss = "";
  /** 0 = current theme, 1 = tropical beach blend (home free-enter). */
  private mood = 0;
  private moodDeep: [number, number, number] = [0, 0, 0];
  private readonly moodBlobRgb: [number, number, number][] = [];
  private moodReady = false;
  /** 0 = calm sky, ~1 = full lightning bleach. */
  private flash = 0;

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = VoidSky.WIDTH;
    this.canvas.height = VoidSky.HEIGHT;
    const ctx = this.canvas.getContext("2d");
    this.ctx = ctx;
    if (ctx) {
      this.image = ctx.createImageData(VoidSky.WIDTH, VoidSky.HEIGHT);
    } else if (typeof ImageData !== "undefined") {
      this.image = new ImageData(VoidSky.WIDTH, VoidSky.HEIGHT);
    } else {
      this.image = {
        data: new Uint8ClampedArray(VoidSky.WIDTH * VoidSky.HEIGHT * 4),
        width: VoidSky.WIDTH,
        height: VoidSky.HEIGHT,
      } as ImageData;
    }
    this.pixels32 = new Uint32Array(
      this.image.data.buffer,
      this.image.data.byteOffset,
      VoidSky.WIDTH * VoidSky.HEIGHT,
    );
    this.blobs = [
      { x: 0.12, y: 0.18, r: 0.58, rgb: [0, 0, 0], weight: 1.15, phase: 0.2, speed: 0.28, amp: 0.11 },
      { x: 0.78, y: 0.12, r: 0.52, rgb: [0, 0, 0], weight: 1.05, phase: 1.1, speed: 0.22, amp: 0.1 },
      { x: 0.58, y: 0.48, r: 0.62, rgb: [0, 0, 0], weight: 0.95, phase: 2.4, speed: 0.31, amp: 0.12 },
      { x: 0.18, y: 0.78, r: 0.55, rgb: [0, 0, 0], weight: 1, phase: 3.7, speed: 0.25, amp: 0.11 },
      { x: 0.88, y: 0.72, r: 0.48, rgb: [0, 0, 0], weight: 1.1, phase: 5.1, speed: 0.27, amp: 0.1 },
      { x: 0.42, y: 0.28, r: 0.42, rgb: [0, 0, 0], weight: 0.7, phase: 0.8, speed: 0.35, amp: 0.09 },
      { x: 0.5, y: 0.88, r: 0.5, rgb: [0, 0, 0], weight: 1.2, phase: 4.2, speed: 0.19, amp: 0.08 },
    ];
    const blobCount = this.blobs.length;
    this.blobX = new Float32Array(blobCount);
    this.blobY = new Float32Array(blobCount);
    this.blobInvR = new Float32Array(blobCount);
    this.blobWeight = new Float32Array(blobCount);
    this.blobR = new Float32Array(blobCount);
    this.blobG = new Float32Array(blobCount);
    this.blobB = new Float32Array(blobCount);
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.magFilter = NearestFilter;
    this.texture.minFilter = NearestFilter;
    this.texture.wrapS = ClampToEdgeWrapping;
    this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.generateMipmaps = false;
    this.configure(4, 6, "neon");
    this.paint(0, true);
  }

  configure(chunk: number, steps: number, themeId: string): boolean {
    const nextChunk = Math.max(0.5, Math.round(chunk * 2) / 2);
    const nextSteps = Math.max(6, Math.round(steps));
    let changed = false;
    if (themeId !== this.themeId) {
      this.applyTheme(themeId);
      changed = true;
    }
    if (nextChunk !== this.chunk || nextSteps !== this.steps) {
      this.chunk = nextChunk;
      this.steps = nextSteps;
      changed = true;
    }
    return changed;
  }

  /** Zoom into the gradient (1 = normal). Used for enter-play parallax. */
  setZoom(zoom: number): void {
    const next = Math.max(1, Math.min(2.2, zoom));
    if (Math.abs(next - this.zoom) < 0.002) return;
    this.zoom = next;
    this.paint(Number.isFinite(this.lastTime) ? this.lastTime : 0, true);
  }

  /**
   * Soft-blend the painted sky toward beach colours (0 stormy → 1 tropical).
   * Keeps the home theme id as "sad" while the free-enter camera rises.
   */
  setTropicalMood(t: number): void {
    const next = Math.max(0, Math.min(1, t));
    if (Math.abs(next - this.mood) < 0.002) return;
    this.ensureMoodTheme();
    this.mood = next;
    this.syncDeepCss();
    this.paint(Number.isFinite(this.lastTime) ? this.lastTime : 0, true);
  }

  /**
   * Brief cool wash over the void sky during home-tower lightning.
   * Amount ~0–1.2 (matches tower emissive flash intensity).
   */
  setLightningFlash(amount: number): void {
    const next = Math.max(0, Math.min(1.25, amount));
    if (Math.abs(next - this.flash) < 0.008) return;
    this.flash = next;
    this.syncDeepCss();
    this.paint(Number.isFinite(this.lastTime) ? this.lastTime : 0, true);
  }

  private ensureMoodTheme(): void {
    if (this.moodReady) return;
    this.moodDeep = srgbBytes(token("--sky-beach-deep"));
    this.moodBlobRgb.length = 0;
    for (let i = 0; i < this.blobs.length; i += 1) {
      this.moodBlobRgb.push(srgbBytes(token(`--sky-beach-${i}`)));
    }
    this.moodReady = true;
  }

  private applyTheme(id: string): void {
    this.themeId = id;
    const prefix = `--sky-${id}`;
    this.deep = srgbBytes(token(`${prefix}-deep`));
    for (const [i, blob] of this.blobs.entries()) {
      blob.rgb = srgbBytes(token(`${prefix}-${i}`));
    }
    this.syncDeepCss();
  }

  private syncDeepCss(): void {
    let deepHex = this.mood > 0.001
      ? mixHex(token(`--sky-${this.themeId}-deep`), token("--sky-beach-deep"), this.mood)
      : token(`--sky-${this.themeId}-deep`);
    if (this.flash > 0.001) {
      deepHex = mixHex(deepHex, "#e4eeff", Math.min(1, this.flash * 0.9));
    }
    if (deepHex === this.lastDeepCss) return;
    this.lastDeepCss = deepHex;
    document.documentElement.style.setProperty("--maze-void-deep", deepHex);
  }

  paint(time: number, force = false): void {
    if (!force && Number.isFinite(this.lastTime) && Math.abs(time - this.lastTime) < 1 / 30) return;
    this.lastTime = time;
    const width = VoidSky.WIDTH;
    const height = VoidSky.HEIGHT;
    const block = Math.max(1, Math.round(this.chunk * 2));
    const cols = Math.ceil(width / block);
    const rows = Math.ceil(height / block);
    const mood = this.mood;
    const hasMood = mood > 0.001;
    const flash = this.flash;
    const hasFlash = flash > 0.001;
    const flashRgb = VoidSky.FLASH_RGB;
    if (hasMood) this.ensureMoodTheme();

    let deepR = hasMood ? this.deep[0] + (this.moodDeep[0] - this.deep[0]) * mood : this.deep[0];
    let deepG = hasMood ? this.deep[1] + (this.moodDeep[1] - this.deep[1]) * mood : this.deep[1];
    let deepB = hasMood ? this.deep[2] + (this.moodDeep[2] - this.deep[2]) * mood : this.deep[2];
    if (hasFlash) {
      const flashDeepT = Math.min(1, flash * 0.95);
      deepR += (flashRgb[0] - deepR) * flashDeepT;
      deepG += (flashRgb[1] - deepG) * flashDeepT;
      deepB += (flashRgb[2] - deepB) * flashDeepT;
    }
    // Lift the deep fill so a strike washes the whole dome, not just blobs.
    const deepWeight = 0.35 + Math.min(1, flash) * 0.55;
    const baseR = deepR * deepWeight;
    const baseG = deepG * deepWeight;
    const baseB = deepB * deepWeight;

    const blobCount = this.blobs.length;
    const blobX = this.blobX;
    const blobY = this.blobY;
    const blobInvR = this.blobInvR;
    const blobWeight = this.blobWeight;
    const blobR = this.blobR;
    const blobG = this.blobG;
    const blobB = this.blobB;
    const flashBlobT = hasFlash ? Math.min(1, flash * 0.8) : 0;

    for (let bi = 0; bi < blobCount; bi += 1) {
      const blob = this.blobs[bi]!;
      const baseRgb = blob.rgb;
      const moodRgb = hasMood ? (this.moodBlobRgb[bi] ?? baseRgb) : baseRgb;
      let br = hasMood ? baseRgb[0] + (moodRgb[0] - baseRgb[0]) * mood : baseRgb[0];
      let bg = hasMood ? baseRgb[1] + (moodRgb[1] - baseRgb[1]) * mood : baseRgb[1];
      let bb = hasMood ? baseRgb[2] + (moodRgb[2] - baseRgb[2]) * mood : baseRgb[2];
      if (hasFlash) {
        br += (flashRgb[0] - br) * flashBlobT;
        bg += (flashRgb[1] - bg) * flashBlobT;
        bb += (flashRgb[2] - bb) * flashBlobT;
      }
      blobR[bi] = br;
      blobG[bi] = bg;
      blobB[bi] = bb;
      blobX[bi] = blob.x + Math.sin(time * blob.speed + blob.phase) * blob.amp;
      blobY[bi] = blob.y + Math.cos(time * blob.speed * 0.85 + blob.phase * 1.3) * blob.amp;
      const radius = blob.r * (0.92 + Math.sin(time * blob.speed * 1.4 + blob.phase) * 0.08);
      blobInvR[bi] = 1 / radius;
      blobWeight[bi] = blob.weight;
    }

    const steps = this.steps;
    const invZoom = 1 / this.zoom;
    const uStart = 0.5 + (0.5 / cols - 0.5) * invZoom;
    const uStep = invZoom / cols;
    const vStart = 0.5 + (0.5 / rows - 0.5) * invZoom;
    const vStep = invZoom / rows;
    const pixels32 = this.pixels32;

    for (let row = 0; row < rows; row += 1) {
      const v = vStart + row * vStep;
      const y0 = row * block;
      const y1 = Math.min(height, y0 + block);
      for (let col = 0; col < cols; col += 1) {
        const u = uStart + col * uStep;
        let r = baseR;
        let g = baseG;
        let b = baseB;
        let mass = deepWeight;
        for (let bi = 0; bi < blobCount; bi += 1) {
          const invR = blobInvR[bi]!;
          const dx = (u - blobX[bi]!) * invR;
          if (dx <= -1 || dx >= 1) continue;
          const dy = (v - blobY[bi]!) * invR;
          if (dy <= -1 || dy >= 1) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= 1) continue;
          const falloff = 1 - Math.sqrt(d2);
          const w = falloff * falloff * blobWeight[bi]!;
          r += blobR[bi]! * w;
          g += blobG[bi]! * w;
          b += blobB[bi]! * w;
          mass += w;
        }
        const inv = 1 / mass;
        const pr = quantizeByte(r * inv, steps);
        const pg = quantizeByte(g * inv, steps);
        const pb = quantizeByte(b * inv, steps);
        const packed = IS_LITTLE_ENDIAN
          ? (255 << 24) | (pb << 16) | (pg << 8) | pr
          : (pr << 24) | (pg << 16) | (pb << 8) | 255;
        const x0 = col * block;
        const x1 = Math.min(width, x0 + block);
        for (let y = y0; y < y1; y += 1) {
          let idx = y * width + x0;
          for (let x = x0; x < x1; x += 1) {
            pixels32[idx] = packed;
            idx += 1;
          }
        }
      }
    }
    this.ctx?.putImageData(this.image, 0, 0);
    this.texture.needsUpdate = true;
  }
}

function quantizeByte(value: number, steps: number): number {
  return Math.round((Math.round((value / 255) * steps) / steps) * 255);
}

function srgbBytes(hex: string): [number, number, number] {
  const value = new Color(hex).getHex();
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mixHex(a: string, b: string, t: number): string {
  const ca = new Color(a);
  const cb = new Color(b);
  return `#${ca.lerp(cb, t).getHexString()}`;
}
