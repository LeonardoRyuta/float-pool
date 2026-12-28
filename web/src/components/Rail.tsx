/** For a wallet of the visitor's own that holds nothing yet. A guest wallet can already pay, and paying needs no round. */
const STEPS = ["Get test dollars", "Join a round", "Finish the round"];

/** `current` is the next thing to do (1 to 3). A phone shows only that one, as "Step 2 of 3". */
export function Rail({ current }: { current: number }) {
  return (
    <ol className="rail">
      {STEPS.map((label, i) => (
        <li
          key={label}
          data-testid={`rail-step-${i + 1}`}
          className={i + 1 === current ? "now" : i + 1 < current ? "done" : ""}
          aria-current={i + 1 === current ? "step" : undefined}
        >
          <span className="num"><span className="phone">Step </span>{i + 1}<span className="phone"> of {STEPS.length}</span></span>
          {label}
        </li>
      ))}
    </ol>
  );
}
