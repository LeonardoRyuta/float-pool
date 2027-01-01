// A press that cannot be taken back. It sends only as a click on its own button (never by Enter in a field, which submits
// nothing), once what the page says about this exact amount has stood for a moment, and not as the rest of a double click
// or of a key held down.
import { useEffect, useState, type KeyboardEvent, type MouseEvent } from "react";

/**
 * Where the pointer last pressed some other control and has rested since. A button that comes to lie under it there, because
 * the page moved, takes no press until the pointer has: the click was meant for what stood there before.
 */
let rest: { x: number; y: number; on: string | Element } | null = null;
/** The same button, also after its form was away while it ran. */
const known = (e: Element) => e.getAttribute("data-testid") ?? e;
const moved = (e: globalThis.MouseEvent) => !!rest && Math.hypot(e.clientX - rest.x, e.clientY - rest.y) > 8;
addEventListener("pointermove", (e) => void (moved(e) && (rest = null)), { capture: true, passive: true });
addEventListener("wheel", () => void (rest = null), { capture: true, passive: true });
addEventListener("click", (e) => {
  const on = (e.target as Element).closest?.("button, a, input, summary");
  if (on && e.detail > 0 && (!rest || moved(e))) rest = { x: e.clientX, y: e.clientY, on: known(on) };
}, { capture: true });
const meantForAnother = (e: MouseEvent) => e.detail > 0 && !!rest && !moved(e.nativeEvent) && rest.on !== known(e.currentTarget as Element);

export const SETTLE_MS = 600;

/**
 * For the button that sends. `shows`: what stands beside it now (amount and warnings); `null` while there is nothing to
 * press. Every change starts the moment again. `aria-disabled`, not `disabled`: the button keeps the keyboard's focus.
 */
export function usePress(shows: string | null, send: () => void) {
  const [seen, setSeen] = useState(shows);
  const [settled, setSettled] = useState(false);
  if (seen !== shows) {
    setSeen(shows);
    setSettled(false);
  }
  useEffect(() => {
    setSettled(false);
    if (shows === null) return;
    const wait = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(wait);
  }, [shows]);
  const ready = settled && seen === shows && shows !== null;
  return {
    type: "button" as const,
    "aria-disabled": !ready || undefined,
    onClick: (e: MouseEvent) => {
      if (ready && e.detail <= 1 && !meantForAnother(e)) send();
    },
    onKeyDown: (e: KeyboardEvent) => void (e.repeat && e.preventDefault()),
  };
}

/**
 * `usePress` for a form from which something may have gone out already (`twice`), or whose warning wants a second word: then the
 * first press only asks, and the next one sends. Any change of `shows` asks again, and so does `calm`, also for one that leads back.
 */
export function useSecondPress(shows: string | null, twice: boolean, send: () => void) {
  const [asked, setAsked] = useState<string | null>(null);
  const armed = twice && !!shows && asked === shows;
  const press = usePress(shows && `${shows}|${twice}|${armed}`, () => {
    if (twice && !armed) return setAsked(shows);
    setAsked(null); // one send for one confirmation
    send();
  });
  return { press, armed, calm: () => setAsked(null) };
}
