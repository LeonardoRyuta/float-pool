// The one visual for an amount. Sealed (someone else's), decrypting, or opened (your own, or public).
import { SealShape } from "../skin/marks";
import "../ui/ui.css";

type Props =
  | { state?: "sealed"; size?: Size }
  | { state: "decrypting"; size?: Size }
  | { state: "open"; text: string; size?: Size };
type Size = "small" | "large";

export function SealedAmount(props: Props) {
  const state = props.state ?? "sealed";
  return (
    <span className={`seal seal-${state} ${props.size === "large" ? "seal-large" : ""}`} data-testid="sealed-amount" data-state={state}>
      {props.state === "open" ? (
        <b>{props.text}</b>
      ) : (
        <span className="seal-face">
          <SealShape /> {state === "decrypting" ? "decrypting" : "sealed"}
        </span>
      )}
    </span>
  );
}
