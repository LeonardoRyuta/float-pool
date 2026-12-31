# Privacy

Who can read which value, and what can be worked out without reading any. This is about the code in this repository on BSC testnet. Where people are in the way of a claim (three addresses are not three people), it says so.

What can go wrong with money is in [SAFETY.md](SAFETY.md). The limits in one list are in [LIMITS.md](LIMITS.md).

## Who can read what

The site shows the short form of this table under "Who can read what", on the pages "What an outsider sees" (`#/outside`), "How this works" (`#/how`) and `#/limits` ([`DecryptTable.tsx`](../web/src/components/DecryptTable.tsx)).

| Value | Where it is | Who can read it |
|---|---|---|
| A member's pending join or exit | `FloatPool.pendingOf` | That member, and for an exit whoever they [let read](#a-second-reader). The pool contract computes on it |
| A member's balances: private dollars and pool share | `confidentialBalanceOf` on each `FloatWrapper` | That member, and for the pool share whoever they let read. The contract computes on them |
| The amount of a payment | the transfer in the share wrapper | The two sides of the payment, and whoever either of them lets read |
| A round's join total and exit total | `FloatPool.totalsOf` | The pool computes on them and never publishes them. A member alone on a side can publish that side's total, which is their own amount |
| A round's net and its direction | `FloatPool.rounds` | Everyone, once the round is closed. The key network's signatures are checked on chain in `settle` |
| Pool total, addresses, who joined or left which round, amounts made private or public, who paid whom and when | contract storage and events | Everyone, always |
| A second reader, such as your accountant | a permission on Zama's access list | A wallet you give one to and, for a payment, one that the other side gave one to ([below](#a-second-reader)) |

Opening your own balance takes one signature, the first time, and no transaction. That signature covers both balances and your amounts in the rounds for 30 days in that browser. The amounts are decrypted by Zama's key network for the wallet that signed. The page asks for it again when the balance changes.

You can check the row about payments yourself, without a wallet: open the page of a sealed payment ("Check this payment yourself" on the home page) and press **Who can open this?**. After a payment of your own the same button stands beside the result. It asks Zama's access list, a contract on BSC testnet, about that amount (`readAccessList` in [`acl.ts`](../packages/core/src/acl.ts)): the payer, the payee, anyone (publicly decryptable) and any address you type, and behind "The contract that holds it, and the others we asked about" that contract, somebody else, our keeper and our deployer. For each of them it also asks whether the payer or the payee lets it read this amount, and then says "yes" and by whom. The answers in the table are from one block; an address you type is asked separately, and its answer names its own block. A read that fails is shown as "no answer", never as "no", and an answer from before the payment's block as "not read yet".

What those answers do not cover: what can be worked out from public figures (next section); other wallets that the payer or the payee lets read, because the panel knows only the addresses it asked about; and who holds a key. We hold the keys of our test wallets, Ana and Ben among them, and the guest keys are published. The contract is on the list so that it can compute with the amount; it has no key to open it with, and Zama's library does not let a contract open an amount by asking for itself (`isUserDecryptable` in `FHE.sol`). An address you type goes to the BSC node the page asks, like every read.

You can check the row about totals yourself: the details page of each round (`#/round/47/details`, say; a link under the round, "Receipts and sealed totals" once it is settled, leads to it) asks Zama's access control contract, at that moment, who may read the two totals (`readSealProof` in [`acl.ts`](../packages/core/src/acl.ts)).

### A second reader

On the page `#/reader`, linked under "Who can read what" and on the wallet's own page ("Let somebody read"), a wallet can let another one read its pool balance for 7 or 30 days, and stop it. It is one transaction to Zama's access list (`delegateForUserDecryption`); our contracts take no part and did not change. The reader opens the balance with a signature of their own and cannot move anything. The code is [`reader.ts`](../packages/core/src/reader.ts).

- **It opens every sealed amount of the pool balance,** from before the permission and until it ends: each balance, each payment sent or received, what you leave with, also while that waits in a round, and what a round pays you in shares. So also what the other side of a payment sent or got, without asking them. The page shows the reader the balance only, but they could open the rest with other software.
- **It does not open your private dollars, or a join while it waits.** Those are in other contracts. But the rate of every round is public, so the reader can work out what you joined with once it is paid out in shares, and what leaving paid you. With your amount they also know what you know about the others in that round (next section).
- It cannot be made narrower. Zama's access list takes a date only for a whole contract. A wallet can add another one to the list of a single amount, but that cannot be taken back, and every new balance is a new amount, so the site does not offer it.
- **A reader whose key is published is everyone.** When the address is one of the site's guest wallets the page says so, and asks for a second press unless the giver is a guest wallet too.
- **It is public.** Anyone can see who may read for whom, and until when.
- **Stopping it does not undo what was read.** In our one run on BSC testnet Zama's network refused from the first request after the stop (last row below).
- A guest wallet can try it. That protects nothing: its key is published, so anyone can already open everything in it, and give or stop permissions from it.
- The page remembers in your browser whom you let read there, and asks the chain whether they still may. From another browser you need the address to stop them. If Zama pauses its access list, a stop fails too; the end date still counts (from the contract's source, not tried).
- It is not offered while the private network is on. We have not tried it through the mixnet.

What was shown, and where:

| Where | What |
|---|---|
| BSC testnet, first contracts (not the pool on the site) | On 26 December Gus let Hal read ([transaction](https://testnet.bscscan.com/tx/0x40aee93a3e3f5c905b0fb3c32fb1d3cc72b04b3430cc04e6453d47fdff2d051f)). Hal's wallet opened Gus's balance then ([`results.json`](../evidence/first-proofs/results.json)), and on 29 December the balance and the amount of a transfer to Gus ([`delegated-read-20261229.json`](../evidence/first-proofs/delegated-read-20261229.json)) |
| Mock chain, the contracts of the site | What a permission opens and what it does not, over every amount of one wallet; both directions of a payment; a stop, an end date, and the refusals after them ([`chain.test.ts`](../packages/core/test/chain.test.ts), [`reader.spec.ts`](../e2e/specs/reader.spec.ts)) |
| BSC testnet, the pool on the site | One run on 29 December 2026 between two guest wallets of ours, whose keys are published: Guest 1 [let Guest 2 read](https://testnet.bscscan.com/tx/0xdb66ebd010e334a8ea3642e3e3221981edd31f353d9617a6eb642db2f27fee9a), Guest 2 opened the balance and an older payment and was refused the private dollars, Guest 1 [stopped it](https://testnet.bscscan.com/tx/0x0e265437217a730734b9d3bc7e0b5bcecbba9671f0c8665300ca828c4dea41ca), and Zama's relayer refused our first request after that, sent 1.5 s and answered 5.2 s after the time of the stop's block ([`second-reader-20261229.json`](../evidence/reader/second-reader-20261229.json), with pictures) |

## What can be worked out

Encryption hides the numbers, not the arithmetic around them. The app computes these from public data and shows them on the page "What an outsider sees" (`#/outside`), under "What can be worked out" ([`inference.ts`](../packages/core/src/inference.ts)).

| Who | What they can work out |
|---|---|
| Anyone | A wallet that made nothing private and cashed out 30 was paid at least 30. Cashing out everything it was paid shows the payment |
| Anyone | The amount of someone who leaves alone, in public. It is paid out in clear |
| Any member of a round | What the others in it put in or took out together: the net less their own amount |
| A member who also knows another member's amount | That amount too can be subtracted. In a round of two joiners and one leaver, a joiner who paid the leaver 80 and assumes that all of it is taken out has the other joiner's amount exactly: the net, less their own amount, plus 80. This needs no second seat |
| Whoever holds all seats of a round but one | The last member's amount, exactly. Closing is open to anyone, so anyone can seat two wallets beside a target ([what it costs](#what-it-costs-to-single-out-one-member)) |
| Us, in a round where our keeper has seated both house wallets, as it does while it runs for [the live site](https://leonardoryuta.github.io/float-pool/) | A lone visitor's amount, because both house wallets are ours |
| Anyone, about a guest wallet of the live site | Everything in it: every amount it holds, was paid or joined with. Its key is [published](SAFETY.md#keys-that-are-public-or-hosted) |
| Anyone, about a member seated with two house wallets | A range, from the net and the published house amounts: joins and exits of 40 to 120 |

Three members means three addresses, not three independent people.

The second joiner of the recorded round `netted-01` is not hidden from the first: 220 less Ana's 200 plus the 80 she paid Ben is Cy's 100. The staged round for the film therefore has a fourth member (Cy 60 and Dee 40): Ana can work out only their sum. More members make the sum longer; they do not make it secret from somebody who knows all but one of its parts.

### What it costs to single out one member

A round does not protect a member from somebody who fills all the other seats. Nothing in the contract prevents it, and nothing on the page can tell: "Members not known to be ours" counts addresses, not people, and an address can sit there with an encrypted zero ([`contracts/LIMITS.md`](../contracts/LIMITS.md), items 2 and 3).

- **When it works.** Every seat but the target's belongs to the attacker when the round closes. Three seats are enough to close, so two wallets will do, whether they sit there before the target or come after. The attacker closes the round, the net becomes public, and the net with the attacker's own two amounts taken out is the target's amount. Safety test "two seats work out the third" does the sum, on the mock chain.
- **What it costs.** Two joins and a close: 3,014,521 gas, 0.0003 test BNB at 0.1 gwei, the price paid in both runs. That is a sum of recorded transactions, not an attack we ran: the dearest join in our recorded runs, twice ([1,223,583 gas](https://testnet.bscscan.com/tx/0x7d60270e02f295875d8cfc9a32bb0e5e1ec16551e0960ab209e61105f2c262f7)), and the dearest close ([567,355 gas](https://testnet.bscscan.com/tx/0x40435e1429fe61968f4da89aac3eb6c376f880fe08e5e975ccca2d68eea80313)). Test BNB for wallets that first have to make dollars private is not in it. Joining with an encrypted zero is enough, so no money of the attacker's has to go into the round. On this testnet it can cost less: the guest wallets' keys are published, so anyone can fill seats with them while they hold test BNB.
- **When it does not.** If somebody else is in the round too, the attacker gets only what the target and that person put in or took out together, unless one of the two is known in another way. More seats of the attacker's do not change that. But anyone can close as soon as three seats are taken, so an attacker with two seats does not have to wait until such a person comes.

We are in that position ourselves whenever both house wallets sit beside one visitor.

### What the house wallets do

`houseMoves` in [`rules.ts`](../keeper/rules.ts) decides it, and it is published so that nobody has to guess. In every round that our keeper seats while one of them has at least 40 in the pool, one house wallet joins and the other leaves with part of its position, so a round with one visitor in it has money on both sides and Venus sees only the difference. The one with more in the pool leaves. Joins and exits are drawn from the same range, 40 to 120, every cent as likely as another. Only while the two hold less than 400 U together are small leaves and large joins much more likely, so that the house does not run dry: that is so in the first few rounds of a new pool and in about one round in thirteen after that. So the range on screen is at most 80 above or below the net for a visitor who joined. It holds if both house wallets kept to this rule, which the chain cannot show. As with the sum of two dice, the middle is likelier than the ends: in a simulation of the rule (100,000 rounds) the amount was between the net less 31 and the net plus 21 in half of them. When neither has that much, as on a new pool, both join: the two house wallets and the keeper then run one round of their own (rounds 6, 25, 34, 40 and 44). When we retire a recording cast, our script takes both house wallets out with everything they hold (rounds 13, 28, 37 and 41). No range is shown for those four.

This is netting among our own wallets and one visitor. It shows how a round works; it does not hide a lone visitor from us.

A visitor who joined beside the house gets a payment of 2 to 6 U from a house wallet once the round has settled, at most once in 24 hours for each address. It is a demo payment of ours, so that a judge alone sees what being paid looks like. That it was made is public, like every payment; its amount is sealed.

Where guest wallets are offered, the house also keeps about 50 U of pool balance in each, sent as sealed payments, so that a visitor can pay somebody at once. The guest keys are published, so anyone can open those amounts.

## Can you do without a round?

For paying, yes: a payment is a transfer of pool shares and involves no round. For getting into Venus, also yes, at a price. Anyone can supply to Venus alone, wrap the vU they receive in our share contract (`FloatWrapper.wrap`, open to everyone) and pay with it, sealed, while it earns. The amount supplied and the amount wrapped are then public, at that address. Taking the money out again alone is public too: unwrapping the share shows the amount. A round hides these amounts from people outside it: Venus sees only the difference between all joins and all exits. It does not hide yours from somebody who holds all the other seats ([above](#what-it-costs-to-single-out-one-member)).

What a round does not hide: that you took part, the round's net, what you made private beforehand, and what you cash out afterwards. And it needs three members, so it can take longer than going alone.

The site has no form for the way without a round. A test shows that it works: "vU supplied at Venus alone can be wrapped and paid with sealed" in [`members.test.ts`](../test/unit/members.test.ts), on the mock chain. We have not done it on BSC testnet.

## What the app does about it

- It warns before a cash-out or a public exit that would give a payment, a join or an exit away, suggests a smaller amount and asks for a second click ([`reveal.ts`](../packages/core/src/reveal.ts)).
- It refuses to join with everything you made private, because that figure is public.
- It says which members of a round are house wallets of ours.
- It keeps your payment list and the amounts you opened in your browser only. There is no server.

## Your internet address

The chain never shows who is behind a wallet address. But the BSC nodes the app asks, and Zama's relayer, get your internet (IP) address together with your wallet address and with what you read, open and send.

The app has a page **Private network** (`#/network`, in the menu and linked where a wallet is chosen), off by default. When it is on, all of those requests of this app go through the [Nym mixnet](https://nym.com/docs) or fail.

| | |
|---|---|
| Hides | Your IP address, from the BSC nodes and from Zama's relayer. They see the address of a mixnet exit |
| Does not hide | Wallet addresses, who pays whom, times and each round's net: as public as before. The nodes and the relayer still see which wallet asks for what |
| Still see your IP address | GitHub, which serves the site; Nym's directory and entry gateway; any link you open. The faucet gets it with the wallet address you type there |
| Not covered | MetaMask and other browser wallets, which send through servers of their own. They cannot be connected while it is on |
| Too late for | What a wallet asked for over the direct connection before. Opening the site with `?route=nym`, in a new tab, starts with it on. Typed over a page that is already open, up to 56 requests of that page still ended directly in our runs, some with the wallet address ([figures](NYM.md#if-you-type-the-address-over-an-open-page)) |
| Undone by | Using the same wallet over the direct connection afterwards: the nodes and the relayer then get its address with your IP address. The page warns, asks, and signs the wallet out when you turn it off |
| Holds for | The tab. Another tab, a link or a reload cannot turn it off |

Amounts are sealed by Zama's encryption with it or without it. It is slower: figures, every kind of request, how it is enforced and how to check it are in [NYM.md](NYM.md).

## On the local mock chain

`pnpm local` uses Zama's cleartext mock. Nothing there is confidential, and every page says so at its foot.
