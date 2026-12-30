import { CHAIN_NAME } from "../app/env";
import { PRIVATE, useRouteState } from "../app/route";

/** The chain's public node does not answer: what that means for the money, and a way to ask again. */
export function ChainDown({ retry }: { retry(): void }) {
  const { phase } = useRouteState();
  if (PRIVATE && phase !== "ready")
    return (
      <section className="chain-down" role="alert" data-testid="chain-down">
        <h2>This page has no working private connection</h2>
        <p>
          Without it nothing can be read or sent, and the page does not switch to a direct connection by itself. Your money is not
          affected: the contracts on the chain hold it, not this page.
        </p>
      </section>
    );
  return (
    <section className="chain-down" role="alert" data-testid="chain-down">
      <h2>This page cannot reach {CHAIN_NAME}</h2>
      <p>
        Its connection to the chain's node failed. Your money is not affected: the contracts on the chain hold it, not this page. Until
        the connection is back, figures here may be old and nothing can be sent.
      </p>
      <p className="buttons">
        <button className="button secondary" data-testid="chain-retry" onClick={retry}>Try again now</button>
        <span>The page also keeps trying by itself.</span>
      </p>
    </section>
  );
}
