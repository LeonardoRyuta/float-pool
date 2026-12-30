import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { shownDeployment } from "../app/env";
import { useLastBlock, usePendingHandles, usePool, useRound } from "../app/queries";
import { Who } from "../components/Who";
import { runSelftest } from "../selftest";
import { Button, Handle, Page, Row, Rows, Sealed } from "../ui";
import "./limits.css";

function Measure() {
  const ref = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void runSelftest(ref.current!);
  }, []);
  return <div className="selftest" ref={ref} />;
}

/** `/selftest?round=N`: the parts that read the chain, by themselves. The handles of that round, and the last block on request. */
function Parts({ id }: { id: number }) {
  const d = shownDeployment();
  const pool = usePool(d).data;
  const missing = !!pool && id > pool.currentRound;
  const round = useRound(d, pool && !missing ? id : undefined).data;
  const handles = usePendingHandles(d, round);
  const { askAgain } = useLastBlock();
  const [answered, setAnswered] = useState<number>();
  return (
    <div className="selftest">
      <h1>Round {id}{missing && " does not exist"}</h1>
      <Rows>
        {round && handles && round.members.map((who) => (
          <Row
            key={who} label={<Who address={who} />} value={handles[who] ? <Sealed size="row" /> : <span>none</span>}
            aside={<span data-testid="round-handles" data-member={who}><Handle value={handles[who]?.join} label /> <Handle value={handles[who]?.exit} label /></span>}
          />
        ))}
      </Rows>
      <p className="buttons">
        <Button data-testid="ask-again" onClick={() => void askAgain().then(setAnswered)}>Ask again</Button>
        {answered !== undefined && <span data-testid="block-answered">Block {answered.toLocaleString("en-US")} answered</span>}
      </p>
    </div>
  );
}

export function Selftest() {
  const id = Number(useSearchParams()[0].get("round"));
  return <Page cover="slim">{Number.isInteger(id) && id > 0 ? <Parts id={id} /> : <Measure />}</Page>;
}
