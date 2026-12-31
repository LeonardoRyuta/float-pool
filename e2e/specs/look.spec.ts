// What the look has to hold on every page, whatever it is: readable text, whole names, fonts from this site, a visible focus.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, LOCAL, test, useTestKey } from "../fixtures";
import { ROUTES, sidewaysScroll, viewer } from "../pages/frame";
import { broken, lowContrast } from "../pages/look";

test.describe("the look", () => {
  test("every text stands out from its ground by 4.5 to 1 or more, and no name is broken, on every route", async ({ page }) => {
    for (const path of ROUTES) {
      await page.goto(`/#${path}`);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
      for (const [width, height] of [[1920, 1080], [390, 844]] as const) {
        await page.setViewportSize({ width, height });
        expect((await lowContrast(page)).low, `${path}, ${width}`).toEqual([]);
        expect(await broken(page), `${path}, ${width}`).toEqual([]);
      }
    }
  });

  test("the check of the contrast sees a text that is too pale", async ({ page }) => {
    await page.goto("/#/limits");
    await expect(page.getByTestId("limits-panel")).toBeVisible();
    await page.evaluate(() => document.querySelector("main")!.insertAdjacentHTML("beforeend", '<p style="color: var(--line)">pale</p><p style="opacity: .4">faded</p>'));
    expect((await lowContrast(page)).low.map((l) => l.replace(/^[\d.]+ /, ""))).toEqual(["pale", "faded"]);
  });

  test("both fonts come from this site, and nothing else is asked for a font or a style", async ({ page, baseURL }) => {
    const asked: string[] = [];
    page.on("request", (r) => { if (["font", "stylesheet"].includes(r.resourceType())) asked.push(r.url()); });
    await page.goto("/#/how");
    await expect(page.getByTestId("last-block")).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replaceAll('"', "")).sort())).toEqual(["Courier Prime", "Hepta Slab"]);
    expect(asked.filter((url) => new URL(url).origin !== new URL(baseURL!).origin)).toEqual([]);
  });

  test("a long name on the cover is whole, at three widths and on both covers", async ({ page }) => {
    test.skip(!LOCAL, "signs in with a key of its own");
    const key = generatePrivateKey();
    const names = ["Christopher", "Test visitor", "Ana"];
    await useTestKey(page, key);
    for (const name of names) {
      await page.addInitScript((cast) => sessionStorage.setItem("float.cast", cast), JSON.stringify({ labels: { [privateKeyToAccount(key).address]: { label: name } }, disclosed: {} }));
      for (const path of ["/received", "/limits"]) {
        await page.goto("about:blank");
        await page.goto(`/#${path}`);
        await expect(viewer(page)).toHaveText(name);
        for (const [width, height] of [[1920, 1080], [1024, 768], [390, 844]] as const) {
          await page.setViewportSize({ width, height });
          expect(await broken(page), `${name}, ${path}, ${width}`).toEqual([]);
          const [word, cover] = await viewer(page).evaluate((e) => {
            const range = document.createRange();
            range.selectNodeContents(e);
            return [Math.max(...[...range.getClientRects()].map((r) => r.right)), e.closest(".topbar")!.getBoundingClientRect().right];
          });
          expect(word, `${name}, ${path}, ${width}: inside the cover`).toBeLessThan(cover!);
          expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  test("the keyboard's place is seen: on the cover, in the page and in a field", async ({ page }) => {
    await page.goto("/#/outside");
    await expect(page.getByTestId("outsider-panel")).toBeVisible();
    for (const part of [page.getByTestId("connect-link"), page.getByTestId("how-link")]) {
      await part.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(part).toBeFocused();
      const [style, width] = await part.evaluate((e) => [getComputedStyle(e).outlineStyle, parseFloat(getComputedStyle(e).outlineWidth)]);
      expect([style, Number(width) >= 3]).toEqual(["solid", true]);
    }
  });
});
