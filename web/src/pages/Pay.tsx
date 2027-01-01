// Paying somebody: the form, then the steps while it runs, then what was paid. One of them at a time.
import { explainTx, type Address, type Deployment } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getAddress, isAddress } from "viem";
import { useOpenCard } from "../app/card";
import { EVERY, LOCAL, pc, shownDeployment } from "../app/env";
import { paths } from "../app/paths";
import { useSigner } from "../app/signer";
import { Reading } from "../components/Reading";
import { useHandles } from "../features/actions/figures";
import { useForms } from "../features/actions/forms";
import type { Payment } from "../features/actions/member";
import { NotSeen, Progress, stepsOf } from "../features/actions/parts";
import { PayForm, useNameOf, usePayment, type Asked } from "../features/actions/pay";
import { failedInBlock, shows, useTask, useTaskError, useTrail } from "../features/actions/session";
import { MoreBalance, ShowBalance, usePoolBalance, YouHave } from "../features/balance/lead";
import { Button, Handle, Money, Page, Quiet, Row, Rows, Sealed, Sentence, Steps, TxLine } from "../ui";
import { WithWallet } from "./WithWallet";
import "./pay.css";

const Said = ({ children }: { children: ReactNode }) => <div className="task-said"><Sentence>{children}</Sentence></div>;

/** The receipt, read once and kept: the block, and the payment's sealed amount as the event names it. */
const useReceipt = (d: Deployment, { hash }: Pick<Payment, "hash">) =>
  useQuery({
    queryKey: ["payment", d.pool, hash],
    staleTime: Infinity,
    refetchInterval: (q) => (q.state.data ? false : EVERY),
    queryFn: () => explainTx(pc, d, hash),
  }).data ?? undefined;

/** The order is fixed in the code (money.ts, pay), so the page can name what comes next. A step that is over may have another name in the list. */
function useOrder() {
  const { signer } = useSigner();
  const sending = signer?.kind === "injected" ? "Confirm it in your wallet" : "Sending"; // only a browser wallet asks its owner
  const steps = ["Checking your pool balance", "Encrypting on your device", sending, "Waiting for a block", "Reading back what it moved"];
  const over = ["Checking your pool balance", "Encrypted on your device", "Sent", "In a block", "Reading back what it moved"];
  return { steps, over, sending: 2 };
}

function Paying({ ask }: { ask: Asked }) {
  useEffect(() => shows("pay"), []);
  const { name } = useNameOf(ask.to);
  const task = useTask();
  const trail = useTrail("pay");
  const order = useOrder();
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const tick = setInterval(() => setClock(Date.now()), 1_000);
    return () => clearInterval(tick);
  }, []);
  const last = trail?.steps.at(-1);
  const now = last?.state === "now" ? last.text : undefined;
  // Since when: only for a step that began while this page was looking.
  const step = useRef<{ text?: string; from?: number } | null>(null);
  if (step.current?.text !== now) step.current = { text: now, from: step.current ? Date.now() : undefined };
  const seconds = (from: number) => Math.max(0, Math.floor((clock - from) / 1_000));
  const at = now ? order.steps.indexOf(now) : last ? order.over.indexOf(last.text) : -1;
  const again = task && /asking again$/.test(task.step) ? task.step : undefined;
  return (
    <>
      <Said>You are paying <span className="task-who">{name}</span> <Money units={ask.units} size="figure" mine unit /></Said>
      <div className="ui-wide" data-testid="pay-steps">
        <Steps
          reported={stepsOf(trail)}
          now={now && <>{now}{again && <small> {again}</small>}{task?.usual && <small> (usually {task.usual})</small>}</>}
          seconds={!trail?.sentAt && now === "Encrypting on your device" && step.current?.from ? seconds(step.current.from) : undefined}
          next={order.steps.slice(at + 1)}
        />
      </div>
      {/* From the moment the wallet is asked nobody here knows, until there is a hash. */}
      {trail?.sentAt ? <p data-testid="since-sent">{seconds(trail.sentAt)} s since it was sent</p> : at < order.sending && <p data-testid="not-sent">Nothing is sent yet.</p>}
    </>
  );
}

/** In a block. "You paid" and the way to the person paid only with an amount that was read back: without one it may have moved nothing. */
function Paid({ d, me, ask, paid, listed, back }: { d: Deployment; me: Address; ask: Asked; paid: Pick<Payment, "hash" | "to" | "moved">; listed: boolean; back(): void }) {
  const { name } = useNameOf(paid.to);
  const { guestTab } = useSigner();
  const openCard = useOpenCard();
  const receipt = useReceipt(d, paid);
  const { units, opening } = usePoolBalance();
  // The balance from before the payment may still be the newest that was read.
  const left = useHandles(d, me)?.share !== ask.handle ? units : undefined;
  const asPayee = paid.moved && guestTab(paid.to)?.replace("#/app", `#${paths.received}`);
  return (
    <>
      <div className="task-said" data-testid="sent-amount">
        <Sentence>{paid.moved ? <>You paid <span className="task-who">{name}</span> <Money units={BigInt(paid.moved)} size="figure" mine unit /></> : <>Your transaction to <span className="task-who">{name}</span> is in a block</>}</Sentence>
      </div>
      {!paid.moved && !listed && receipt?.block !== undefined && <p className="ui-warn">It is in block {receipt.block.toLocaleString("en-US")}. Its amount was not read.</p>}
      {!paid.moved && listed && <p className="ui-warn">Its amount could not be read back yet: check it in <Link to={paths.wallet}>your payments</Link>.</p>}
      <div className="ui-wide">
        <Rows>
          <Row label="What BscScan shows" aside={<Handle value={receipt?.payment?.handle} />} value={<Sealed size="row" />} />
          <Row
            label={!left ? "You have left in the pool" : LOCAL ? "You have left, on Venus" : "You have left, earning on Venus"}
            value={left === undefined ? <Sealed size="row" state={opening || units !== undefined ? "decrypting" : "sealed"} /> : <span data-testid="left"><Money units={left} size="row" mine /></span>}
          />
        </Rows>
      </div>
      <TxLine hash={paid.hash} block={receipt?.block} />
      <p className="buttons">
        <Button main data-testid="paid-who" onClick={() => openCard(paid.hash, true)}>Who can open this?</Button>
        <Quiet data-testid="pay-more" onClick={back}>Pay someone else</Quiet>
        <Link data-testid="paid-add" to={paths.add}>Add to the pool</Link>
        {asPayee && <a href={asPayee} target="_blank" rel="noopener" data-testid="see-as-payee">See it as the person you paid</a>}
      </p>
      <ShowBalance />
    </>
  );
}

const NOTHING = "Nothing moved.";
function MovedNothing({ d, paid, back }: { d: Deployment; paid: Payment; back(): void }) {
  const why = useTaskError("pay");
  return (
    <>
      <Said>{NOTHING}</Said>
      {why && <p className="task-lead" role="alert" data-testid="action-error">{why.replace(NOTHING, "").trim()}</p>}
      <TxLine hash={paid.hash} block={useReceipt(d, paid)?.block} />
      <p className="buttons"><Button main data-testid="back-to-form" onClick={back}>Back to the form</Button></p>
    </>
  );
}

/** Sent, but no payment that this page could read: failed in its block, or without a receipt so far. */
function NotPaid({ failed, block, ask, back }: { failed: boolean; block?: number; ask: Asked; back(): void }) {
  const { name } = useNameOf(ask.to);
  return (
    <>
      <Said>{failed ? "The payment failed." : ask.reloaded ? "A payment was not seen in a block so far." : <>You are paying <span className="task-who">{name}</span> <Money units={ask.units} size="figure" mine unit /></>}</Said>
      {/* After a reload the steps are gone, but not the transaction. */}
      {ask.reloaded ? (
        <>
          <p>{failed && block !== undefined ? failedInBlock(block) : <>It was sent to <span className="task-who">{name}</span> before this page was loaded again.</>}</p>
          <TxLine hash={ask.hash} block={block} />
        </>
      ) : <div className="ui-wide"><Progress of="pay" /></div>}
      {!failed && <NotSeen />}
      <p className="buttons"><Button main={failed} data-testid="back-to-form" onClick={back}>Back to the form</Button></p>
    </>
  );
}

function Task({ me, to }: { me: Address; to?: Address }) {
  const d = shownDeployment();
  const forms = useForms();
  const view = usePayment(d, me, to);
  // Another view begins at its top; the page itself is left where the visitor opened it.
  const first = useRef(view.at);
  useLayoutEffect(() => {
    if (first.current !== view.at) window.scrollTo(0, 0);
    first.current = view.at;
  }, [view.at]);
  if (d && view.at === "paying") return <Paying ask={view.ask} />;
  if (d && view.at === "paid") return <Paid d={d} me={me} ask={view.ask} paid={view.paid} listed={view.listed} back={view.back} />;
  if (d && view.at === "nothing") return <MovedNothing d={d} paid={view.paid} back={view.back} />;
  if (view.at === "failed" || view.at === "unknown") return <NotPaid failed={view.at === "failed"} block={view.at === "failed" ? view.block : undefined} ask={view.ask} back={view.back} />;
  if (!forms) return <><Said>Pay</Said><p><Reading /></p></>;
  if (!forms.hasPool) return <><Said>Pay</Said><p className="buttons"><Link className="button" to={paths.add}>Add to the pool</Link></p></>;
  return (
    <>
      <YouHave />
      <PayForm key={to} d={forms.d} me={me} worth={forms.worth} start={forms.start} to={to} again={view.at === "form" ? view.again : undefined} why={view.at === "form" && view.why} />
      <ShowBalance />
      <MoreBalance />
      <p className="buttons"><Link to={paths.add}>Add to the pool</Link> <Link to={paths.takeOut}>Leave the pool</Link></p>
    </>
  );
}

/** `?to=0x…` fills the field. Nothing is sent for it. */
export function PayPage() {
  const { signer } = useSigner();
  const given = useSearchParams()[0].get("to")?.trim() ?? "";
  const to = isAddress(given) ? getAddress(given) : undefined;
  if (!signer) return <Page title="Pay"><WithWallet>{null}</WithWallet></Page>;
  return <Page><Task key={signer.address} me={signer.address} to={to} /></Page>;
}
