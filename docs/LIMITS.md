# Limits

What Float does not do. The app shows the short form on the page `#/limits` ([`LimitsPanel.tsx`](../web/src/components/LimitsPanel.tsx)). The contract-level list, each item tied to a simulation case, is [`contracts/LIMITS.md`](../contracts/LIMITS.md); failures and their tests are in [SAFETY.md](SAFETY.md).

## Money

- Testnet only. The dollars are test dollars and are worth nothing.
- The contracts are not audited.
- Float is not deployed on BNB Chain's mainnet. It cannot hold real money.
- Money in the pool is lent out through Venus. A loss there is a loss for every member.
- If Zama's network stops, balances cannot be read or cashed out until it returns. Money can be stuck. Leaving alone also needs it, and needs Venus to pay out.
- If Venus's supply cap is full, rounds that would supply are refused and rescued. No new money gets in until there is room.
- Each join and each leave costs about 0.002%, kept in the pool against rounding.
- Everyone needs a little BNB for fees, also the person being paid.

## Privacy

- Addresses, round membership, times and who paid whom are public.
- The BSC nodes and Zama's relayer see your internet address with your wallet address, unless you turn the private network on before you choose a wallet. It is slow and does not cover MetaMask. Typing `?route=nym` over a page that is already open lets requests of that page still end directly ([NYM.md](NYM.md#if-you-type-the-address-over-an-open-page)).
- Making dollars private or public shows that amount.
- The pool total and each round's net are public. With one team in the pool, the total is that team's cash.
- Three members means three addresses. Whoever controls two seats of three can work out the third amount. Where our keeper has seated house wallets, as it does while it runs for [the live site](https://leonardoryuta.github.io/float-pool/), two of the seats are ours.
- The guest wallets of the live site are ours and their keys are published, so nothing in them is private and anyone can empty them.
- A member can subtract what they know. In a round with two joiners and one leaver, a joiner who paid the leaver, and assumes that the leaver takes all of it out, works out the other joiner's amount exactly from their own and the public net. The recorded run `netted-01` is such a round: Ana knows her 200, the 80 she paid Ben and the net of 220, so she knows that Cy put in 100. With a fourth member she knows only what the two others put in together: `netted-02` is such a round (Cy 60 and Dee 40). That is so because she knows neither of them; in a round of any size, whoever knows every amount but one has the last one exactly.
- Cashing out everything you were paid shows what you were paid.
- Leaving alone shows the amount.
- A round nets your amount with the other members': outsiders see only the net. What you make private before and cash out after stays public. It does not protect you from someone who fills all the other seats or knows those amounts: they learn yours. Paying needs no round. Whoever supplies at Venus alone and wraps the vU can pay sealed without any round, but what they brought in is public ([PRIVACY.md](PRIVACY.md#can-you-do-without-a-round)).
- After a rescue the round's net stays public. Joining again with the same amount can give someone's amount away.

More on this, with who can work out what: [PRIVACY.md](PRIVACY.md).

## Not there yet

- The recorded runs on BSC testnet ([`evidence/runs/`](../evidence/runs)) use only wallets of ours, with amounts we chose. On 28 December 2026 every member of rounds 1 to 47 was a test wallet of ours. The keys of the guest wallets are public, so the chain cannot show who used one.
- A second reader, such as an accountant, can open every sealed amount of your pool balance, old and new, payments and exits included, not one figure, and the permission is public. For a payment the other side can let somebody read without you. Not in private mode. Tried once on BSC testnet with the pool on the site, between two guest wallets of ours ([PRIVACY.md](PRIVACY.md#a-second-reader)). A payer can download their own payment list.
- The short-delay pool meant for trying out a rescue (`?pool=rescue-demo` before the `#`) exists on the local mock chain only. Our keeper and house wallets do not take part in it.
- Our keeper, which closes rounds and seats the house, runs only in the judging window (planned from 13 January 2027 to about 22 January) and during the team's own test sessions. It is a convenience. Without it anyone can press the same buttons, and a round still needs three members.
