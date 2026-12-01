export type TipSide = "top" | "bottom" | "left" | "right";

const TIP_GAP = 8;
const VIEW_PAD = 8;
const DEFAULT_DELAY_MS = 450;

const OPPOSITE: Record<TipSide, TipSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

export type TooltipOptions = {
  /** Delay before showing (ms). Default 450. */
  delayMs?: number;
};

export type TooltipController = {
  hide: () => void;
  destroy: () => void;
};

export type TipPlacement = {
  side: TipSide;
  left: number;
  top: number;
};

/** Set a multiline tip on an element. Clears native `title` to avoid double tips. */
export function setTip(el: HTMLElement, text: string, side?: TipSide): void {
  el.dataset.tip = text;
  if (side) el.dataset.tipSide = side;
  else delete el.dataset.tipSide;
  el.removeAttribute("title");
}

function tipSideOf(el: HTMLElement): TipSide {
  const side = el.dataset.tipSide;
  if (side === "top" || side === "bottom" || side === "left" || side === "right") return side;
  return "top";
}

function rawOffset(
  side: TipSide,
  anchor: DOMRect,
  tw: number,
  th: number,
): { left: number; top: number } {
  switch (side) {
    case "bottom":
      return {
        left: anchor.left + anchor.width / 2 - tw / 2,
        top: anchor.bottom + TIP_GAP,
      };
    case "left":
      return {
        left: anchor.left - tw - TIP_GAP,
        top: anchor.top + anchor.height / 2 - th / 2,
      };
    case "right":
      return {
        left: anchor.right + TIP_GAP,
        top: anchor.top + anchor.height / 2 - th / 2,
      };
    default:
      return {
        left: anchor.left + anchor.width / 2 - tw / 2,
        top: anchor.top - th - TIP_GAP,
      };
  }
}

function clampToViewport(
  left: number,
  top: number,
  tw: number,
  th: number,
  vw: number,
  vh: number,
): { left: number; top: number } {
  return {
    left: Math.min(vw - tw - VIEW_PAD, Math.max(VIEW_PAD, left)),
    top: Math.min(vh - th - VIEW_PAD, Math.max(VIEW_PAD, top)),
  };
}

function inViewport(
  left: number,
  top: number,
  tw: number,
  th: number,
  vw: number,
  vh: number,
): boolean {
  return (
    left >= VIEW_PAD
    && top >= VIEW_PAD
    && left + tw <= vw - VIEW_PAD
    && top + th <= vh - VIEW_PAD
  );
}

function overlapArea(
  left: number,
  top: number,
  tw: number,
  th: number,
  anchor: DOMRect,
): number {
  const x = Math.max(0, Math.min(left + tw, anchor.right) - Math.max(left, anchor.left));
  const y = Math.max(0, Math.min(top + th, anchor.bottom) - Math.max(top, anchor.top));
  return x * y;
}

function candidateSides(preferred: TipSide): TipSide[] {
  const rest: TipSide[] = ["top", "bottom", "left", "right"].filter(
    (side): side is TipSide => side !== preferred && side !== OPPOSITE[preferred],
  );
  return [preferred, OPPOSITE[preferred], ...rest];
}

/**
 * Pick a tip side that fits in the viewport without covering the anchor.
 * Falls back to the least-overlapping clamped placement when nothing fits cleanly.
 */
export function resolveTipPlacement(
  anchor: DOMRect,
  tipSize: { width: number; height: number },
  preferred: TipSide,
  viewport: { width: number; height: number } = {
    width: window.innerWidth,
    height: window.innerHeight,
  },
): TipPlacement {
  const { width: tw, height: th } = tipSize;
  const { width: vw, height: vh } = viewport;

  for (const side of candidateSides(preferred)) {
    const raw = rawOffset(side, anchor, tw, th);
    if (!inViewport(raw.left, raw.top, tw, th, vw, vh)) continue;
    if (overlapArea(raw.left, raw.top, tw, th, anchor) > 0) continue;
    return { side, left: raw.left, top: raw.top };
  }

  let best: TipPlacement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const side of candidateSides(preferred)) {
    const raw = rawOffset(side, anchor, tw, th);
    const clamped = clampToViewport(raw.left, raw.top, tw, th, vw, vh);
    const overlap = overlapArea(clamped.left, clamped.top, tw, th, anchor);
    const drift =
      Math.abs(clamped.left - raw.left) + Math.abs(clamped.top - raw.top);
    const score = overlap * 1000 + drift + (side === preferred ? 0 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = { side, left: clamped.left, top: clamped.top };
    }
  }
  return best ?? { side: preferred, ...clampToViewport(0, 0, tw, th, vw, vh) };
}

function placeTip(tip: HTMLElement, anchor: DOMRect, preferred: TipSide): void {
  const size = tip.getBoundingClientRect();
  const placement = resolveTipPlacement(anchor, size, preferred);
  tip.dataset.side = placement.side;
  tip.style.left = `${placement.left}px`;
  tip.style.top = `${placement.top}px`;
}

/**
 * Floating multiline tooltips for `[data-tip]` inside `root`.
 * Prefer this over native `title` — supports newlines and avoids overflow clipping.
 */
export function installTooltips(root: HTMLElement, opts: TooltipOptions = {}): TooltipController {
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const tip = document.createElement("div");
  tip.className = "kit-tooltip";
  tip.hidden = true;
  tip.setAttribute("role", "tooltip");
  document.body.append(tip);

  let anchor: HTMLElement | null = null;
  let showTimer = 0;
  let visible = false;

  const clearTimer = (): void => {
    if (showTimer) {
      window.clearTimeout(showTimer);
      showTimer = 0;
    }
  };

  const hide = (): void => {
    clearTimer();
    anchor = null;
    visible = false;
    tip.hidden = true;
    tip.replaceChildren();
  };

  const fillTip = (text: string): void => {
    tip.replaceChildren();
    const breakAt = text.indexOf("\n");
    const titleText = breakAt === -1 ? text : text.slice(0, breakAt).trim();
    const bodyText = breakAt === -1 ? "" : text.slice(breakAt + 1).trim();
    const title = document.createElement("span");
    title.className = "kit-tooltip-title";
    title.textContent = titleText;
    tip.append(title);
    if (bodyText) {
      const body = document.createElement("span");
      body.className = "kit-tooltip-body";
      body.textContent = bodyText;
      tip.append(body);
    }
  };

  const showNow = (el: HTMLElement): void => {
    const text = el.dataset.tip?.trim();
    if (!text || el.closest("[hidden]")) {
      hide();
      return;
    }
    anchor = el;
    fillTip(text);
    tip.hidden = false;
    placeTip(tip, el.getBoundingClientRect(), tipSideOf(el));
    visible = true;
  };

  const scheduleShow = (el: HTMLElement): void => {
    clearTimer();
    if (visible && anchor === el) return;
    showTimer = window.setTimeout(() => {
      showTimer = 0;
      showNow(el);
    }, delayMs);
  };

  const tipTarget = (event: Event): HTMLElement | null => {
    const node = event.target;
    if (!(node instanceof Element)) return null;
    const el = node.closest<HTMLElement>("[data-tip]");
    if (!el || !root.contains(el)) return null;
    return el;
  };

  const onEnter = (event: Event): void => {
    const el = tipTarget(event);
    if (!el) return;
    if (event instanceof FocusEvent && event.target !== el) return;
    scheduleShow(el);
  };

  const onLeave = (event: Event): void => {
    const el = tipTarget(event);
    if (!el) return;
    if (event instanceof FocusEvent && event.target !== el) return;
    const next = event instanceof PointerEvent
      ? (event.relatedTarget instanceof Element ? event.relatedTarget.closest<HTMLElement>("[data-tip]") : null)
      : null;
    if (next && next === el) return;
    if (anchor === el || showTimer) hide();
  };

  const onScrollOrResize = (): void => {
    if (!visible || !anchor) return;
    if (!anchor.isConnected || anchor.closest("[hidden]")) {
      hide();
      return;
    }
    placeTip(tip, anchor.getBoundingClientRect(), tipSideOf(anchor));
  };

  root.addEventListener("pointerenter", onEnter, true);
  root.addEventListener("pointerleave", onLeave, true);
  root.addEventListener("focusin", onEnter, true);
  root.addEventListener("focusout", onLeave, true);
  window.addEventListener("scroll", onScrollOrResize, true);
  window.addEventListener("resize", onScrollOrResize);

  return {
    hide,
    destroy: () => {
      hide();
      root.removeEventListener("pointerenter", onEnter, true);
      root.removeEventListener("pointerleave", onLeave, true);
      root.removeEventListener("focusin", onEnter, true);
      root.removeEventListener("focusout", onLeave, true);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      tip.remove();
    },
  };
}
