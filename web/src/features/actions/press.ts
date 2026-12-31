// A press that cannot be taken back. It sends only as a click on its own button (never by Enter in a field, which submits
// nothing), once what the page says about this exact amount has stood for a moment, and not as the rest of a double click
// or of a key held down.
import { useEffect, useState, type KeyboardEvent, type MouseEvent } from "react";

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
      if (ready && e.detail <= 1) send();
    },
    onKeyDown: (e: KeyboardEvent) => void (e.repeat && e.preventDefault()),
  };
}
