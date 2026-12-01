import { afterEach, describe, expect, it, vi } from "vitest";
import { installTooltips, resolveTipPlacement, setTip } from "./tooltip.ts";

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("setTip", () => {
  it("stores multiline tip and clears title", () => {
    const el = document.createElement("button");
    el.title = "native";
    setTip(el, "Line one\nLine two", "bottom");
    expect(el.dataset.tip).toBe("Line one\nLine two");
    expect(el.dataset.tipSide).toBe("bottom");
    expect(el.getAttribute("title")).toBeNull();
  });
});

describe("resolveTipPlacement", () => {
  const viewport = { width: 800, height: 600 };
  const tipSize = { width: 160, height: 48 };

  it("flips below when there is no room above a top-bar control", () => {
    const anchor = new DOMRect(600, 12, 72, 36);
    const placement = resolveTipPlacement(anchor, tipSize, "top", viewport);
    expect(placement.side).toBe("bottom");
    expect(placement.top).toBeGreaterThanOrEqual(anchor.bottom);
  });

  it("keeps preferred side when it fits", () => {
    const anchor = new DOMRect(200, 200, 72, 36);
    const placement = resolveTipPlacement(anchor, tipSize, "top", viewport);
    expect(placement.side).toBe("top");
    expect(placement.top + tipSize.height).toBeLessThanOrEqual(anchor.top);
  });
});

describe("installTooltips", () => {
  it("shows multiline tip after delay", () => {
    vi.useFakeTimers();
    const root = document.createElement("div");
    document.body.append(root);
    const button = document.createElement("button");
    setTip(button, "Save\nKeeps this level on device");
    root.append(button);

    const tips = installTooltips(root, { delayMs: 100 });
    button.dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
    expect(document.querySelector<HTMLElement>(".kit-tooltip")?.hidden).toBe(true);

    vi.advanceTimersByTime(100);
    const tip = document.querySelector<HTMLElement>(".kit-tooltip");
    expect(tip?.hidden).toBe(false);
    expect(tip?.querySelector(".kit-tooltip-title")?.textContent).toBe("Save");
    expect(tip?.querySelector(".kit-tooltip-body")?.textContent).toBe("Keeps this level on device");

    tips.destroy();
    expect(document.querySelector(".kit-tooltip")).toBeNull();
  });
});
