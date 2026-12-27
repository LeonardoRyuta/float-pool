// The one visual for an amount. Sealed (someone else's), decrypting, or opened (your own, or public).
type Props =
  | { state?: "sealed"; size?: Size }
  | { state: "decrypting"; size?: Size }
  | { state: "open"; text: string; size?: Size };
type Size = "small" | "large";

/** A security envelope: the flap, and the window that would show what is inside. */
const WindowEnvelope = () => (
  <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true">
    <path fill="currentColor" fillRule="evenodd" d="M.6 2h14.8L8 7ZM0 3.5l8 5.4 8-5.4V14H0ZM2 9.6v2.4h5.5V9.6Z" />
  </svg>
);

export function SealedAmount(props: Props) {
  const state = props.state ?? "sealed";
  return (
    <span className={`seal seal-${state} ${props.size === "large" ? "seal-large" : ""}`} data-testid="sealed-amount" data-state={state}>
      {props.state === "open" ? (
        <b>{props.text}</b>
      ) : (
        <span className="seal-face">
          <WindowEnvelope /> {state === "decrypting" ? "decrypting" : "sealed"}
        </span>
      )}
    </span>
  );
}
