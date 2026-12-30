import { Link, useSearchParams } from "react-router-dom";
import { getAddress, isAddress } from "viem";
import { paths } from "../app/paths";
import { Pay } from "../features/actions/pay";
import { BalanceCard } from "../features/balance/lead";
import { Page } from "../ui";
import { WithForms, WithWallet } from "./WithWallet";

/** `?to=0x…` fills the field. Nothing is sent for it. */
export function PayPage() {
  const asked = useSearchParams()[0].get("to")?.trim() ?? "";
  const to = isAddress(asked) ? getAddress(asked) : undefined;
  return (
    <Page title="Pay">
      <WithWallet>
        <BalanceCard second />
        <WithForms needs="hasPool">
          {({ d, me, worth, start }) => (
            <>
              <Pay key={to} d={d} me={me} worth={worth} start={start} to={to} />
              <p className="buttons"><Link to={paths.add}>Add to the pool</Link> <Link to={paths.takeOut}>Leave the pool</Link></p>
            </>
          )}
        </WithForms>
      </WithWallet>
    </Page>
  );
}
