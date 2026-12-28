const STEPS = ["Get test dollars", "Add to the pool", "Finish the round, then pay anyone"];

/** `current` is the next thing to do (1 to 3); 0 while there is no wallet. A phone shows only that one, as "Step 2 of 3". */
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
