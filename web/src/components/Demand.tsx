// Who needs this, in their own words. Every quote is copied from the linked page. Nothing here says that anybody uses Float.
import { Fold } from "./Fold";

const SAID = [
  {
    text: "I get paid in crypto. My colleagues don't know how much I earn. If any of them discovered the address I'm paid into, they'd know my salary by looking up my address.",
    who: "nevi-me on Hacker News, 12 September 2022",
    href: "https://news.ycombinator.com/item?id=32816517",
  },
  {
    text: "Their remuneration being on-chain and visible is a problem when negotiating salary in the next job.",
    who: "exo762 on Hacker News, 24 February 2023",
    href: "https://news.ycombinator.com/item?id=34926521",
  },
  {
    text: "With the current state of crypto, you can pretty much see how much everyone in the company is paid…",
    who: "CZ, co-founder of Binance, quoted by Cointelegraph, 15 February 2026",
    href: "https://cointelegraph.com/news/cz-privacy-holding-back-crypto-payments",
  },
];

/** Folded away: the heading is the line to press. */
export function Demand() {
  return (
    <section className="demand" data-testid="demand">
      <Fold title="For people who are paid, or pay others, in dollars on a public chain">
      <div className="quotes">
        {SAID.map((q) => (
          <figure key={q.href} data-testid="user-quote">
            <blockquote>“{q.text}”</blockquote>
            <figcaption><a href={q.href} target="_blank" rel="noreferrer">{q.who}</a></figcaption>
          </figure>
        ))}
      </div>
      <p>
        On BNB Chain's mainnet, Venus held about $50 million of USDT at 2.47% a year on 25 December 2026 (
        <a href="https://defillama.com/yields/pool/9f3a6015-5045-4471-ba65-ad3dc7c38269" target="_blank" rel="noreferrer">DefiLlama</a>). That is Venus's money, not ours. These
        people want private pay; we found no BNB user asking for private yield, and know of no outside Float user.
      </p>
      </Fold>
    </section>
  );
}
