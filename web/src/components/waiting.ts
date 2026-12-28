// What stands in for a figure that is not there yet, and why. A pure function, so that every case can be tested
// (scripts/test/waiting.test.ts). In private network mode the usual cause is the page's own connection, not the chain.

/** Of the private connection (app/route.ts). */
export type Phase = "loading" | "connecting" | "checking" | "ready" | "failed" | "silent";

/** How long an answer may take before the page calls the chain silent. */
export const PATIENCE_MS = 8_000;
/**
 * The same through the Nym mixnet, counted from the moment the connection stands. In the 25 visits with the final connection
 * check (evidence/nym/visits-20261227.json) the first figure came at most 34 s after the tunnel was set up when one try was enough.
 */
export const PRIVATE_PATIENCE_MS = 45_000;

export type Waiting = {
  /** In place of the figure, inside a sentence. */
  inline: string;
  /** In place of the figure, on a line of its own. */
  line: string;
  /** Ends "Our record of 2026-12-26: …", beside a recorded figure. */
  record: string;
  /** The chain itself is late. */
  silent: boolean;
};

/** `phase`: of the private connection; undefined in the default, direct mode. `late`: the patience is over, or the read failed. */
export function waitingFor(phase: Phase | undefined, late: boolean): Waiting {
  const reading = { inline: "being read now", line: "Reading the chain…", silent: false };
  switch (phase) {
    case undefined:
      return late
        ? { inline: "not known, because the chain is not answering", line: "The chain is not answering. Still trying.", record: "the chain is not answering now", silent: true }
        : { ...reading, record: "the chain is not answering now" };
    case "ready":
      return late
        ? {
            inline: "not known, because the chain is not answering through the private connection",
            line: "The chain is not answering through the private connection. Still trying.",
            record: "the chain is not answering through the private connection now",
            silent: true,
          }
        : { ...reading, record: "waiting for the chain's answer through the private connection" };
    case "failed":
      return { inline: "not known, because there is no private connection", line: "There is no private connection, so the chain cannot be read.", record: "there is no private connection, so the chain could not be read", silent: false };
    case "silent":
      return { inline: "not known, because the private connection has stopped", line: "The private connection has stopped, so the chain cannot be read.", record: "the private connection has stopped", silent: false };
    default:
      return { inline: "not read yet: waiting for the private connection", line: "Waiting for the private connection. The chain is read once it stands.", record: "waiting for the private connection", silent: false };
  }
}

/** After a read that failed and is not repeated. `who` did not answer, unless the private connection was missing. */
export function noAnswer(phase: Phase | undefined, who: string): string {
  if (phase === undefined || phase === "ready") return `${who} did not answer.`;
  if (phase === "failed" || phase === "silent") return waitingFor(phase, true).line;
  return "Waiting for the private connection. Try again once it stands.";
}
