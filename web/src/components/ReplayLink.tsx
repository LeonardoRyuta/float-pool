// The way to a recorded round, wherever someone may have to wait. While none is recorded it says so instead of leading
// to an empty page.
import { Link } from "react-router-dom";
import { bundledRuns } from "../app/cast";
import { LOCAL } from "../app/env";

export const hasReplay = bundledRuns.length > 0;

/** The button on the home page. Not the main one: that is "Try it". */
export function ReplayButton() {
  return (
    <span data-testid="replay-button">
      {hasReplay ? (
        <Link className="button secondary" data-testid="watch-replay" to="/replay">Watch a real round (no wallet)</Link>
      ) : (
        <button className="button secondary" data-testid="watch-replay" disabled>{LOCAL ? "No real rounds on the mock chain" : "No real round recorded yet"}</button>
      )}
    </span>
  );
}

/** A sentence elsewhere: nothing at all while there is nothing to watch. */
export function ReplayHint({ after }: { after: string }) {
  if (!hasReplay) return null;
  return <p data-testid="replay-button"><Link to="/replay">Watch a real round (no wallet)</Link> {after}</p>;
}
