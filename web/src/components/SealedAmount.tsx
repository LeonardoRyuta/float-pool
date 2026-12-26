// The one visual for an amount. Sealed (someone else's), decrypting, or opened (your own, or public).
type Props =
  | { state?: "sealed"; size?: Size }
  | { state: "decrypting"; size?: Size }
  | { state: "open"; text: string; size?: Size };
type Size = "small" | "large";

const Lock = () => (
  <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true">
    <path fill="currentColor" d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7h1Zm2 0h4V5a2 2 0 0 0-4 0v2Z" />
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
          <Lock /> {state === "decrypting" ? "decrypting" : "sealed"}
        </span>
      )}
    </span>
  );
}
