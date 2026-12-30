// What every page has around it, and what holds for every page.
import type { Page } from "@playwright/test";

export const viewer = (page: Page) => page.getByTestId("viewer");
export const foot = (page: Page) => page.getByTestId("foot");
export const menu = (page: Page) => page.getByTestId("menu");

/** The whole frame; its left side is drawn behind it, so its look is in `::before`. */
export const cover = (page: Page) => page.locator(".frame");
export const account = (page: Page) => page.getByTestId("account");
export const lastBlock = async (page: Page) => Number((await page.getByTestId("last-block").innerText()).replace(/\D/g, ""));
/** The steps that are over; the running one is `pending-state`. */
export const steps = (page: Page) => page.getByTestId("step");

/** Every route of the app, `/tx` and `/round` apart, which need something that exists. */
export const ROUTES = [
  "/", "/app", "/pay", "/received", "/round", "/add", "/take-out", "/cash-out", "/wallet", "/network", "/network/details",
  "/outside", "/how", "/limits", "/replay", "/reader", "/selftest",
];

export const sidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Text, controls and every box one can see that reach into the camera's corner (x 1440 to 1920, y 0 to 300 of the window). */
export const inCorner = (page: Page) =>
  page.evaluate(() => {
    const hits: string[] = [];
    const inBox = (r: DOMRect) => r.width > 0 && r.height > 0 && r.right > 1440 && r.left < 1920 && r.top < 300 && r.bottom > 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim() || !node.parentElement?.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some(inBox)) hits.push(node.textContent.trim().slice(0, 60));
    }
    const always = "button, a, img, svg, canvas, video, iframe, input, table, summary, header, footer, section, .panel, .seal";
    const seen = (colour: string) => !/^transparent$|^rgba\(.*, 0\)$|\/ 0\)$/.test(colour);
    // A box shows without any text by its background, its picture or a border. The ground of the whole page is not a box.
    const drawn = (el: Element) => {
      const [r, s] = [el.getBoundingClientRect(), getComputedStyle(el)];
      if (inBox(r) && (seen(s.backgroundColor) || s.backgroundImage !== "none")) return true;
      const [top, right, bottom, left] = (["Top", "Right", "Bottom", "Left"] as const).map((side) => (seen(s[`border${side}Color`]) ? parseFloat(s[`border${side}Width`]) : 0));
      return [
        new DOMRect(r.left, r.top, r.width, top), new DOMRect(r.right - right!, r.top, right, r.height),
        new DOMRect(r.left, r.bottom - bottom!, r.width, bottom), new DOMRect(r.left, r.top, left, r.height),
      ].some(inBox);
    };
    for (const el of document.querySelectorAll("body *"))
      if (el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && (el.matches(always) ? inBox(el.getBoundingClientRect()) : !el.matches("#root, .frame") && drawn(el)))
        hits.push(`${el.tagName} ${el.getAttribute("class") ?? ""}`);
    return hits;
  });

/** At the top, a little down, and at the end. */
export async function cornerAfterScrolling(page: Page): Promise<string[]> {
  const hits: string[] = [];
  for (const y of [0, 200, 600, 1e6]) {
    await page.evaluate(async (top) => {
      scrollTo(0, top);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, y);
    hits.push(...(await inCorner(page)).map((hit) => `scrolled to ${y}: ${hit}`));
  }
  await page.evaluate(() => scrollTo(0, 0));
  return hits;
}
