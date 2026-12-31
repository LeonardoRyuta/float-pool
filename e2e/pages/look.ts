// What the look has to hold on any page, measured in the browser.
import type { Page } from "@playwright/test";

/** Every visible text whose contrast with what lies behind it is below `least`, and the lowest there is. */
export const lowContrast = (page: Page, least = 4.5) =>
  page.evaluate((least) => {
    type Rgba = [number, number, number, number];
    const read = (colour: string): Rgba => {
      const v = colour.match(/[\d.]+/g)!.map(Number);
      return [v[0]!, v[1]!, v[2]!, v[3] ?? 1];
    };
    const over = (top: Rgba, under: Rgba): Rgba => [0, 1, 2].map((i) => top[i]! * top[3] + under[i]! * (1 - top[3])).concat(1) as Rgba;
    const light = (c: Rgba) => {
      const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05;
    };
    const behind = (el: Element | null): Rgba => {
      if (!el) return read(getComputedStyle(document.documentElement).backgroundColor);
      // Two grounds are drawn, not set: the ink of a sealed amount, and the cover.
      const ink = el.matches(".seal-face") && el.querySelector("svg");
      if (ink) return read(getComputedStyle(ink).color);
      const own = read(el.matches(".topbar, .menu, .cover-foot") ? getComputedStyle(el.closest(".frame")!, "::before").backgroundColor : getComputedStyle(el).backgroundColor);
      return own[3] === 1 ? own : over(own, behind(el.parentElement));
    };
    const seen: { text: string; ratio: number }[] = [];
    const add = (el: Element, colour: string, text: string) => {
      let opacity = 1;
      for (let e: Element | null = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
      const ground = behind(el);
      const own = read(colour);
      const [a, b] = [light(over([own[0], own[1], own[2], own[3] * opacity], ground)), light(ground)];
      seen.push({ text: text.trim().slice(0, 50), ratio: Math.max(a, b) / Math.min(a, b) });
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || !node.textContent?.trim() || !el.checkVisibility({ visibilityProperty: true }) || el.matches("script, style, .wordmark-text")) continue;
      add(el, getComputedStyle(el).color, node.textContent);
    }
    for (const input of document.querySelectorAll("input"))
      if (input.checkVisibility()) add(input, getComputedStyle(input, input.value ? null : "::placeholder").color, input.value || input.placeholder);
    return { lowest: Math.min(...seen.map((s) => s.ratio)), low: seen.filter((s) => s.ratio < least).map((s) => `${s.ratio.toFixed(2)} ${s.text}`) };
  }, least);

/** Names and figures that are broken over two lines. */
export const broken = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".viewer-name, .task-who, .said, .ui-money, .seal, .network-line code, .account code, .ui-label strong, .who-name")]
      .filter((e) => e.checkVisibility())
      .filter((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const size = parseFloat(getComputedStyle(e).fontSize);
        const text = e.textContent!.trim();
        // "Guest 12" may stand on two lines on a cover, "Outsider" may not; a narrow cover has "last block read" above its number.
        const words = e.matches(".viewer-name") ? text.split(/\s+/).length : e.closest(".network-line") && (innerWidth < 1440 || e.closest(".frame-slim")) ? 2 : 1;
        const tops = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > size * 0.5).map((r) => r.top);
        const lines = tops.sort((a, b) => a - b).filter((t, i) => !i || t - tops[i - 1]! > size * 0.6).length;
        return lines > words;
      })
      .map((e) => e.textContent!.trim().slice(0, 50)));

export const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
