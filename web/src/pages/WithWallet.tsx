// For the pages that are about the wallet in use: without one they offer the ways to choose it, in place.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { paths } from "../app/paths";
import { useSigner } from "../app/signer";
import { Reading } from "../components/Reading";
import { useForms, type Forms } from "../features/actions/forms";
import { Unfinished } from "../features/actions/unfinished";
import { SignerLine } from "../features/wallets/signer-line";
import "./app.css";

export function WithWallet({ children }: { children: ReactNode }) {
  return <div className="you">{useSigner().signer ? children : <SignerLine />}</div>;
}

/** `needs`: what the form works with. Without it the page leads to where it comes from. */
export function WithForms({ needs, children }: { needs?: "hasPool" | "hasDollars"; children(forms: Forms): ReactNode }) {
  const forms = useForms();
  if (!forms) return <p><Reading /></p>;
  return (
    <section className="actions" key={forms.me}>
      <Unfinished d={forms.d} me={forms.me} />
      {!needs || forms[needs] ? children(forms)
        : needs === "hasPool" ? <p><Link className="button" to={paths.add}>Add to the pool</Link></p>
        : <p><Link className="button" to={paths.takeOut}>Leave the pool</Link></p>}
    </section>
  );
}
