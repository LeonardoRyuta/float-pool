# What the page says about a round, in every state

Written from the code by `npx tsx scripts/test/states.ts`; do not edit by hand. The words are in [`status.ts`](../web/src/features/round/status.ts), and [`status.test.ts`](../scripts/test/status.test.ts) fails when this file and the code differ, and checks every cell.

**What can be observed.** The pool stores each round's state, the times of its close and settlement, its members and what is not paid out yet. `close()` marks the net as decryptable in its own transaction. Asking Zama's key network for the net, waiting for it and having it all happen off chain: BNB Smart Chain has no event for them. A settlement that a node refuses before it is sent leaves no trace, and one that fails on chain writes no event; the page does not search blocks for one. So of the states "requested and pending", "decrypted, not settled" and "refused", the page knows only what it did itself. When somebody else is at that point, the page says "closed and not settled", which is true, and offers the button.

**"Lately"** means that the round's last step on the chain (its close or its settlement; for an open round the close of the one before) is less than 60 s old by the chain's clock. It is the only sign of somebody else at work, and the page says no more than that they may go on.

**Our keeper** cannot be seen on the chain, so the page never says that it is on or off, and gives no reason or date. An open round that has had enough members for more than 30 min says for how long nobody has closed it; the time is counted from the newest `lastActionBlock` of its members, so the round may have been ready for longer. If one of the members is not a house wallet, the fold "What if it gets stuck?" says what the keeper usually does while it runs, that the page cannot see whether it runs, and not to wait for it. Until the time is read, nothing is said about the keeper, so no sentence about it is replaced by another. A closed round that has waited for more than 30 min gets only "do not wait for our keeper": Venus may be refusing the settlement, or Zama's network not answering, and the page cannot see either. Both sentences about the keeper are left out on the rescue demo pool, where our keeper takes no part, and while the notice about its test BNB is there.

**Finishing can fail.** After the close a round needs Zama's key network for the net, and Venus for the settlement. Whether either will do its part is not on the chain. So no sentence promises that a closed round can be finished or will be paid out: it can be tried, and what follows if it is not settled by the deadline is said beside it. Closing ends the taking back, and a round that can close says so in view; what can be done if it is then not settled is in the fold below.

Examples: round 46, three members needed, 12 s since the last step or much longer, rescue from 15:02. A page without a wallet can be at work when "Disconnect" was pressed meanwhile; it has no button then.

**Where it stands.** A round has a page of its own, `#/round/46`. `#/round` opens the one that comes first for whoever looks: the second table from the end, and where that names none, the round before the open one while it waits, otherwise the open one. It is picked once and stays until the page is left; the others are links at its foot. The headline is the first line of the page and the rest of the sentence stands under it. Of a round that can close the rest stands beside the button instead: what cannot be undone, then what the press goes on to do, and how long it has waited once that is half an hour. That it has enough members is in the line above the names. The fold is open on the details page, `#/round/46/details`, which has no buttons. Every other page has the headline and a link while a round of the wallet in use waits for a press.

While we record a film (`?capture=1`) only this wallet's own rounds count, and there is no pay-out button.

Two things come on top of any row. A browser wallet on another network is asked to switch when a button is pressed; the sentence stays as it is. When the chain cannot be reached, a panel at the top says so, and that the figures may be old.

The page looks at the last 62 rounds. One that has waited for longer than that is not offered or counted.

## Open, nobody in it

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet; wallet, not in the round; came to see a payment | either | **Round 46 has 0 of 3 members.** It cannot close with fewer, so what you add waits until 2 more members join besides you. | none | chain: rounds(id).state is 0 and it has fewer members than minMembers; close() reverts with RoundHeld |

## Open, one member

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet; wallet, not in the round; came to see a payment | either | **Round 46 has 1 of 3 members.** It cannot close with fewer, so what you add waits until 1 more member joins besides you. | none | chain: rounds(id).state is 0 and it has fewer members than minMembers; close() reverts with RoundHeld |
| in the round | either | **You are in round 46.** It needs 2 more members to close, and nothing happens until then. You can take your part back until it closes. | Close the round, which says how many are missing and closes nothing while they are; Take it back | chain: rounds(id).state is 0 and it has fewer members than minMembers; close() reverts with RoundHeld; chain: membersOf(id) lists this wallet; withdrawPending() is open to it |

## Open, below the minimum

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet; wallet, not in the round; came to see a payment | either | **Round 46 has 2 of 3 members.** One more member and it can close. Once it closes, nobody can take their part back. | none | chain: rounds(id).state is 0 and it has fewer members than minMembers; close() reverts with RoundHeld |
| in the round | either | **You are in round 46.** It needs 1 more member to close, and nothing happens until then. You can take your part back until it closes. | Close the round, which says how many are missing and closes nothing while they are; Take it back | chain: rounds(id).state is 0 and it has fewer members than minMembers; close() reverts with RoundHeld; chain: membersOf(id) lists this wallet; withdrawPending() is open to it |

## Open, minimum reached

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. Choose a wallet to press the button. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Choose a wallet | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |
| in the round | either | **You are in round 46. Next: finish it.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |
| wallet, not in the round; came to see a payment | either | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |

## Open, minimum reached, both house wallets in it

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. Choose a wallet to press the button. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Choose a wallet | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |
| in the round | either | **You are in round 46. Next: finish it.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |
| wallet, not in the round; came to see a payment | either | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |

## Open, minimum reached, both house wallets and another in it, and since when is not read yet

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. Choose a wallet to press the button. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Choose a wallet | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |
| in the round | either | **You are in round 46. Next: finish it.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |
| wallet, not in the round; came to see a payment | either | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then |

## Open, minimum reached 5 min ago, both house wallets and another in it

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. Choose a wallet to press the button. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Choose a wallet | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |
| in the round | either | **You are in round 46. Next: finish it.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |
| wallet, not in the round; came to see a payment | either | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |

## Open, minimum reached at least 40 min ago, both house wallets and another in it

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. Choose a wallet to press the button. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Choose a wallet | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |
| in the round | either | **You are in round 46. Next: finish it.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |
| wallet, not in the round; came to see a payment | either | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |

## Open, minimum reached at least 40 min ago, no house wallet in it

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. Choose a wallet to press the button. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Choose a wallet | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |
| in the round | either | **You are in round 46. Next: finish it.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |
| wallet, not in the round; came to see a payment | either | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it. If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block; chain: a member is not a house wallet, and our keeper closes no round without one; not observable: whether the keeper runs, or why nobody has closed the round; so neither is said |

## Open, minimum reached at least 40 min ago, only house wallets in it

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. Choose a wallet to press the button. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Choose a wallet | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block |
| in the round | either | **You are in round 46. Next: finish it.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block |
| wallet, not in the round; came to see a payment | either | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block |

## Open, minimum reached at least 40 min ago, and the keeper's wallet is out of test BNB, which a notice at the top says

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. Choose a wallet to press the button. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Choose a wallet | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block |
| in the round | either | **You are in round 46. Next: finish it.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block |
| wallet, not in the round; came to see a payment | either | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. <br>Folded under "What if it gets stuck?": If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back. | Close the round | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; chain: withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then; chain: the newest lastActionBlock in memberInfo(id, member) is more than 30 min older than the latest block |

## Open, minimum reached, this page is closing it

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **This page is finishing round 46.** It is closing it now. | none (greyed: at work) | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; this page: it has started close() |
| in the round; wallet, not in the round; came to see a payment | either | **This page is finishing round 46.** It is closing it now. | Close the round (greyed: at work) | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; this page: it has started close() |

## Closed, not settled

Off chain, unseen by the page, any of these can be so: nobody has asked for the net; somebody else has asked and waits; somebody else has the net and has not settled; somebody else's settlement was refused. The rows hold in each.

Net line: "Net: not on the chain yet. Whoever finishes the round asks Zama's key network for it.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Next: work out the difference", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| no wallet | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | yes | **Round 46 is closed. Next: try to finish it.** It closed 12 s ago and is not settled. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | no | **Round 46 is closed. Next: try to finish it.** It closed 20 min ago and is not settled. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |

## Closed, not settled, and one newer round has closed since

Off chain, unseen by the page, any of these can be so: nobody has asked for the net; somebody else has asked and waits; somebody else has the net and has not settled; somebody else's settlement was refused, while later rounds went through. The rows hold in each.

Net line: "Net: not on the chain yet. Whoever finishes the round asks Zama's key network for it.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Next: work out the difference", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled, though a newer round has closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| no wallet | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled, though a newer round has closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | yes | **Round 46 is closed. Next: try to finish it.** It closed 12 s ago and is not settled, though a newer round has closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | no | **Round 46 is closed. Next: try to finish it.** It closed 20 min ago and is not settled, though a newer round has closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled, though a newer round has closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled, though a newer round has closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |

## Closed, not settled, and two newer rounds have closed since

Off chain, unseen by the page, any of these can be so: nobody has asked for the net; somebody else has asked and waits; somebody else has the net and has not settled; somebody else's settlement was refused, while later rounds went through. The rows hold in each.

Net line: "Net: not on the chain yet. Whoever finishes the round asks Zama's key network for it.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Next: work out the difference", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled, though newer rounds have closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 3 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| no wallet | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled, though newer rounds have closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 3 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | yes | **Round 46 is closed. Next: try to finish it.** It closed 12 s ago and is not settled, though newer rounds have closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 3 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | no | **Round 46 is closed. Next: try to finish it.** It closed 20 min ago and is not settled, though newer rounds have closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 3 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled, though newer rounds have closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 3 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled, though newer rounds have closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 3 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |

## Closed, not settled, one newer round closed since, both house wallets in it

Net line: "Net: not on the chain yet. Whoever finishes the round asks Zama's key network for it.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Next: work out the difference", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled, though a newer round has closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| no wallet | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled, though a newer round has closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | yes | **Round 46 is closed. Next: try to finish it.** It closed 12 s ago and is not settled, though a newer round has closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | no | **Round 46 is closed. Next: try to finish it.** It closed 20 min ago and is not settled, though a newer round has closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled, though a newer round has closed since. Whoever closed it may go on and try to settle it; anyone else can try as well. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled, though a newer round has closed since. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: currentRound is 2 ahead of it; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |

## Closed, not settled, both house wallets in it

Net line: "Net: not on the chain yet. Whoever finishes the round asks Zama's key network for it.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Next: work out the difference", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled. Whoever closed it may go on and try to settle it; anyone else can try as well. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| no wallet | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | yes | **Round 46 is closed. Next: try to finish it.** It closed 12 s ago and is not settled. Whoever closed it may go on and try to settle it; anyone else can try as well. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | no | **Round 46 is closed. Next: try to finish it.** It closed 20 min ago and is not settled. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | yes | **Round 46 is closed and not finished yet.** It closed 12 s ago and is not settled. Whoever closed it may go on and try to settle it; anyone else can try as well. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | no | **Round 46 is closed and not finished yet.** It closed 20 min ago and is not settled. Anyone can try to finish it. Once it is settled, everyone in it can be paid out. Our keeper usually tries too, but only while it runs. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |

## Closed 40 min ago, not settled

Off chain, unseen by the page, any of these can be so: nobody has asked for the net; our keeper does not run; our keeper runs, and Venus refuses the settlement; our keeper runs, and Zama's network does not answer. The rows hold in each.

Net line: "Net: not on the chain yet. Whoever finishes the round asks Zama's key network for it.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Next: work out the difference", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 is closed and not finished yet.** It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | either | **Round 46 is closed. Next: try to finish it.** It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | either | **Round 46 is closed and not finished yet.** It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |

## Closed 40 min ago, not settled, both house wallets in it

Net line: "Net: not on the chain yet. Whoever finishes the round asks Zama's key network for it.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Next: work out the difference", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 is closed and not finished yet.** It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| in the round | either | **Round 46 is closed. Next: try to finish it.** It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |
| wallet, not in the round; came to see a payment | either | **Round 46 is closed and not finished yet.** It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round | chain: rounds(id).state is 1, closedAt against the latest block, deadline ahead; chain: the net's two handles are marked decryptable by close(), and settle() is open to anyone; not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said |

## Read as open, and this page's run has gone past the close already

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **This page is finishing round 46.** The round is closed now, and this page goes on. | none (greyed: at work) | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; this page: its run has read that the round is no longer open, and goes on |
| in the round; wallet, not in the round; came to see a payment | either | **This page is finishing round 46.** The round is closed now, and this page goes on. | Close the round (greyed: at work) | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; this page: its run has read that the round is no longer open, and goes on |

## Read as open, and this page's run is paying out already

Net line: "Nothing is decrypted until the round closes.". Outsider's column: "open, nothing decrypted". Steps done: 0 of 4, then "Open", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **This page is finishing round 46.** The round is closed now, and this page goes on. | none (greyed: at work) | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; this page: its run has read that the round is no longer open, and goes on |
| in the round; wallet, not in the round; came to see a payment | either | **This page is finishing round 46.** The round is closed now, and this page goes on. | Close the round (greyed: at work) | chain: rounds(id).state is 0 and it has at least minMembers; close() has no owner; this page: its run has read that the round is no longer open, and goes on |

## Read as closed, and this page's run is paying out already

Net line: "Net: not on the chain when this page last read the round.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Finishing it", with a spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **This page is finishing round 46.** The round is closed now, and this page goes on. | none (greyed: at work) | chain: rounds(id).state was 1 when it was last read; this page: its run has read that the round is no longer open, and goes on |
| in the round; wallet, not in the round; came to see a payment | either | **This page is finishing round 46.** The round is closed now, and this page goes on. | Finish this round (greyed: at work) | chain: rounds(id).state was 1 when it was last read; this page: its run has read that the round is no longer open, and goes on |

## Closed, this page has asked for the net

Net line: "Net: this page has asked for it and has no answer yet.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Working out the difference", with a spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **This page is finishing round 46.** It has been asking for the difference for 8 s; Zama's key network has to answer. | none (greyed: at work) | chain: rounds(id).state is 1; this page: its own request for the two handles is open, for the time shown |
| in the round; wallet, not in the round; came to see a payment | either | **This page is finishing round 46.** It has been asking for the difference for 8 s; Zama's key network has to answer. | Finish this round (greyed: at work) | chain: rounds(id).state is 1; this page: its own request for the two handles is open, for the time shown |

## Closed, this page has asked and has had no answer for 120 s

Net line: "Net: this page has asked for it and has no answer yet.". Outsider's column: "closed, not settled yet". Steps done: 2 of 4, then "Working out the difference", with a spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **This page is finishing round 46.** It has been asking for the difference for 2 min; Zama's key network has to answer. There is no answer yet, and the median from closing to settling has been 18 s lately. The members' money stays in the pool. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | none (greyed: at work) | chain: rounds(id).state is 1; this page: its own request for the two handles is open, for the time shown; this page: its request has had no answer for 120 s or more; chain: closedBlock and settledBlock of the last rounds, and deadline |
| in the round; wallet, not in the round; came to see a payment | either | **This page is finishing round 46.** It has been asking for the difference for 2 min; Zama's key network has to answer. There is no answer yet, and the median from closing to settling has been 18 s lately. The members' money stays in the pool. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. | Finish this round (greyed: at work) | chain: rounds(id).state is 1; this page: its own request for the two handles is open, for the time shown; this page: its request has had no answer for 120 s or more; chain: closedBlock and settledBlock of the last rounds, and deadline |

## Closed, this page has the net and is settling

Net line: "Net: this page has it from Zama's key network. It is not on the chain yet.". Outsider's column: "closed, not settled yet". Steps done: 3 of 4, then "Settling with Venus", with a spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **This page is finishing round 46.** It has the difference, with the signatures of Zama's key network. Next it tries the settlement, which moves the difference between the pool and Venus. | none (greyed: at work) | chain: rounds(id).state is 1; this page: its request was answered with a value and a proof |
| in the round; wallet, not in the round; came to see a payment | either | **This page is finishing round 46.** It has the difference, with the signatures of Zama's key network. Next it tries the settlement, which moves the difference between the pool and Venus. | Finish this round (greyed: at work) | chain: rounds(id).state is 1; this page: its request was answered with a value and a proof |

## Closed, this page's settlement was refused: VenusError

Net line: "Net: opened by Zama's key network, but not settled with Venus.". Outsider's column: "closed, not settled yet". Steps done: 3 of 4, then "Settlement refused so far", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 is closed, and its settlement was refused.** When this page tried at 14:05, Venus refused the transfer. Nothing moved, and the round waits. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Until then the settlement can be tried again. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is still 1, deadline ahead; this page: settle() reverted with VenusError at the time shown; a revert undoes every transfer in it |
| in the round; wallet, not in the round; came to see a payment | either | **Round 46 is closed, and its settlement was refused.** When this page tried at 14:05, Venus refused the transfer. Nothing moved, and the round waits. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Until then the settlement can be tried again. | Try to settle it again | chain: rounds(id).state is still 1, deadline ahead; this page: settle() reverted with VenusError at the time shown; a revert undoes every transfer in it |

## Closed, this page's settlement was refused: VenusShortfall

Net line: "Net: opened by Zama's key network, but not settled with Venus.". Outsider's column: "closed, not settled yet". Steps done: 3 of 4, then "Settlement refused so far", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 is closed, and its settlement was refused.** When this page tried at 14:05, Venus would have paid too little, so the pool refused the settlement. Nothing moved, and the round waits. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Until then the settlement can be tried again. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is still 1, deadline ahead; this page: settle() reverted with VenusShortfall at the time shown; a revert undoes every transfer in it |
| in the round; wallet, not in the round; came to see a payment | either | **Round 46 is closed, and its settlement was refused.** When this page tried at 14:05, Venus would have paid too little, so the pool refused the settlement. Nothing moved, and the round waits. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Until then the settlement can be tried again. | Try to settle it again | chain: rounds(id).state is still 1, deadline ahead; this page: settle() reverted with VenusShortfall at the time shown; a revert undoes every transfer in it |

## Closed, this page's settlement was refused: RateMoved

Net line: "Net: opened by Zama's key network, but not settled with Venus.". Outsider's column: "closed, not settled yet". Steps done: 3 of 4, then "Settlement refused so far", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 is closed, and its settlement was refused.** When this page tried at 14:05, Venus's rate had moved further than the pool allows since the round closed. Nothing moved, and the round waits. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Until then the settlement can be tried again. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is still 1, deadline ahead; this page: settle() reverted with RateMoved at the time shown; a revert undoes every transfer in it |
| in the round; wallet, not in the round; came to see a payment | either | **Round 46 is closed, and its settlement was refused.** When this page tried at 14:05, Venus's rate had moved further than the pool allows since the round closed. Nothing moved, and the round waits. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Until then the settlement can be tried again. | Try to settle it again | chain: rounds(id).state is still 1, deadline ahead; this page: settle() reverted with RateMoved at the time shown; a revert undoes every transfer in it |

## The same, and one newer round has closed since

Net line: "Net: opened by Zama's key network, but not settled with Venus.". Outsider's column: "closed, not settled yet". Steps done: 3 of 4, then "Settlement refused so far", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 is closed, and its settlement was refused.** When this page tried at 14:05, Venus's rate had moved further than the pool allows since the round closed. Nothing moved, and the round waits. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Until then the settlement can be tried again. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is still 1, deadline ahead; this page: settle() reverted with RateMoved at the time shown; a revert undoes every transfer in it |
| in the round; wallet, not in the round; came to see a payment | either | **Round 46 is closed, and its settlement was refused.** When this page tried at 14:05, Venus's rate had moved further than the pool allows since the round closed. Nothing moved, and the round waits. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back. Until then the settlement can be tried again. | Try to settle it again | chain: rounds(id).state is still 1, deadline ahead; this page: settle() reverted with RateMoved at the time shown; a revert undoes every transfer in it |

## Closed, past the deadline

Net line: "Net: not settled in time, so nothing goes to Venus.". Outsider's column: "closed, not settled in time". Steps done: 2 of 4, then "Not settled in time", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 was not settled in time.** Rescue returns every member's exact amount. Anyone can press it. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1 and the latest block is past its deadline: settle() reverts, rescue() is open |
| in the round; wallet, not in the round; came to see a payment | either | **Round 46 was not settled in time.** Rescue returns every member's exact amount. Anyone can press it. | Rescue round 46 | chain: rounds(id).state is 1 and the latest block is past its deadline: settle() reverts, rescue() is open |

## Closed, past the deadline, and one newer round has closed since

Net line: "Net: not settled in time, so nothing goes to Venus.". Outsider's column: "closed, not settled in time". Steps done: 2 of 4, then "Not settled in time", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 was not settled in time.** Rescue returns every member's exact amount. Anyone can press it. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 1 and the latest block is past its deadline: settle() reverts, rescue() is open |
| in the round; wallet, not in the round; came to see a payment | either | **Round 46 was not settled in time.** Rescue returns every member's exact amount. Anyone can press it. | Rescue round 46 | chain: rounds(id).state is 1 and the latest block is past its deadline: settle() reverts, rescue() is open |

## Closed, past the deadline, this page is rescuing it

Net line: "Net: not settled in time, so nothing goes to Venus.". Outsider's column: "closed, not settled in time". Steps done: 2 of 4, then "Not settled in time", no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 was not settled in time.** This page is returning the money now. | none (greyed: at work) | chain: rounds(id).state is 1 and the latest block is past its deadline: settle() reverts, rescue() is open; this page: it has started rescue() |
| in the round; wallet, not in the round; came to see a payment | either | **Round 46 was not settled in time.** This page is returning the money now. | Rescue round 46 (greyed: at work) | chain: rounds(id).state is 1 and the latest block is past its deadline: settle() reverts, rescue() is open; this page: it has started rescue() |

## Rescued

Net line: "Net: nothing went to Venus, and every member got their exact amount back. The net itself stays publicly readable.". Outsider's column: "rescued, nothing went to Venus". Steps done: 4 of 4, no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet; in the round; wallet, not in the round; came to see a payment | either | **Round 46 was rescued.** Every member got their exact amount back. | none | chain: rounds(id).state is 1, past its deadline, and pendingOf(id, member) is empty for every member |

## Settled, who has been paid is not read yet

Net line: the net and where it went. Outsider's column: the net. Steps done: 4 of 4, no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet; in the round; wallet, not in the round; came to see a payment | either | **Round 46 is settled.**  | none | chain: rounds(id).state is 2; not read yet: who has been paid, so nothing is said about it |

## Settled, two members not paid

Net line: the net and where it went. Outsider's column: the net. Steps done: 4 of 4, no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | yes | **Round 46 is settled.** 1 of 3 members paid out. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| no wallet | no | **Round 46 is settled.** 1 of 3 members paid out. The rest waits until someone pays it out, and anyone can: one press pays everyone. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |
| in the round | yes | **Round 46 is settled.** 1 of 3 members paid out; yours is still to come. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| in the round | no | **Round 46 is settled.** 1 of 3 members paid out; yours is still to come. The rest waits until someone pays it out, and anyone can: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |
| wallet, not in the round; came to see a payment | yes | **Round 46 is settled.** 1 of 3 members paid out. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| wallet, not in the round; came to see a payment | no | **Round 46 is settled.** 1 of 3 members paid out. The rest waits until someone pays it out, and anyone can: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |

## Settled, two members not paid, and one newer round has closed since

Net line: the net and where it went. Outsider's column: the net. Steps done: 4 of 4, no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | yes | **Round 46 is settled.** 1 of 3 members paid out. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| no wallet | no | **Round 46 is settled.** 1 of 3 members paid out. The rest waits until someone pays it out, and anyone can: one press pays everyone. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |
| in the round | yes | **Round 46 is settled.** 1 of 3 members paid out; yours is still to come. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| in the round | no | **Round 46 is settled.** 1 of 3 members paid out; yours is still to come. The rest waits until someone pays it out, and anyone can: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |
| wallet, not in the round; came to see a payment | yes | **Round 46 is settled.** 1 of 3 members paid out. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| wallet, not in the round; came to see a payment | no | **Round 46 is settled.** 1 of 3 members paid out. The rest waits until someone pays it out, and anyone can: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |

## Settled, this member paid and another not

Net line: the net and where it went. Outsider's column: the net. Steps done: 4 of 4, no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | yes | **Round 46 is settled.** 2 of 3 members paid out. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| no wallet | no | **Round 46 is settled.** 2 of 3 members paid out. The rest waits until someone pays it out, and anyone can: one press pays everyone. Choose a wallet to press the button. | Choose a wallet | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |
| in the round | yes | **Round 46 is settled.** 2 of 3 members paid out, you among them. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| in the round | no | **Round 46 is settled.** 2 of 3 members paid out, you among them. The rest waits until someone pays it out, and anyone can: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |
| wallet, not in the round; came to see a payment | yes | **Round 46 is settled.** 2 of 3 members paid out. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block |
| wallet, not in the round; came to see a payment | no | **Round 46 is settled.** 2 of 3 members paid out. The rest waits until someone pays it out, and anyone can: one press pays everyone. | Pay out this round | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone |

## Settled, this page is paying out

Net line: the net and where it went. Outsider's column: the net. Steps done: 4 of 4, no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet | either | **Round 46 is settled.** 1 of 3 members paid out. This page is paying out the rest now. | none (greyed: at work) | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block; this page: it has started claim() |
| in the round | either | **Round 46 is settled.** 1 of 3 members paid out; yours is still to come. This page is paying out the rest now. | Pay out this round (greyed: at work) | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block; this page: it has started claim() |
| wallet, not in the round; came to see a payment | either | **Round 46 is settled.** 1 of 3 members paid out. This page is paying out the rest now. | Pay out this round (greyed: at work) | chain: rounds(id).state is 2; chain: pendingOf(id, member) is not empty for the members counted; claim() is open to anyone; chain: time of settledBlock against the latest block; this page: it has started claim() |

## Settled, everyone paid

Net line: the net and where it went. Outsider's column: the net. Steps done: 4 of 4, no spinner.

| Who looks | Lately | Sentence | Button | Why it is true |
|---|---|---|---|---|
| no wallet; wallet, not in the round; came to see a payment | either | **Round 46 is settled and paid out.**  | none | chain: rounds(id).state is 2; chain: pendingOf(id, member) is empty for every member |
| in the round | either | **Round 46 is settled and paid out.** See what you hold now. | Open my balance | chain: rounds(id).state is 2; chain: pendingOf(id, member) is empty for every member |

## Also on the page of a round

| When | Sentence | Why it is true |
|---|---|---|
| It can close; beside the button, for whoever has a wallet | **Once it closes, nobody can take their part back.** This page then asks for the settlement and the payouts too. | `withdrawPending()` reaches only the open round. The press runs `finishRound()` (finish.ts): close, ask for the net, settle, pay out, each unless somebody else has done it |
| Beside each name, while the round is not over | "putting in", "taking out", "putting in and taking out" | `memberInfo(id, member)`, and until it is read the sealed amounts of `pendingOf(id, member)` |
| The first line for a member who goes one way | "You are putting in" or "You are taking out", with the amount, or "sealed" until this wallet has opened it | the same, and the wallet's own decryption |
| Above the names | "All of these are ours", "2 of these 3 are ours", "1 of these 3 is ours", "This one is ours" | names in `evidence/`, the published guest wallets and the staged cast. The page cannot tell whether a wallet without a name is ours; it only does not count it |
| Settled, and only one side was used | "Nobody left in this round, so the net is the join total: public. Each person's own amount stays sealed." or "Nobody joined in this round, so the net is the exit total: public. Each person's own amount stays sealed." | `memberInfo` of every member |
| Settled, for a member, and on the details page for everybody: every amount is known here, they add up to the net, and Zama's access list shows neither total as opened; every wallet is ours, and the wallet in use has opened nothing | "300 and 80 add up amounts we chose and gave to this page; it did not read them from the chain. It has checked only that they add up to the net the chain shows, to within 0.05 U." | every amount shown was given to the page by us. The net is `rounds(id)`. The details page says "amounts we chose (not readable on chain)" |
| The same, and the wallet in use has opened its own amount. The first where it is the whole of one side; the second where others are on its side | "80 is this wallet's own amount, read here. 300 adds up amounts we chose and gave to this page; it did not read them from the chain. It has checked only that they add up to the net the chain shows, to within 0.05 U." or "300 and 80 are made of amounts we chose. This wallet's own amount, 200, was read here; we gave the others to this page, and it did not read them from the chain. It has checked only that they add up to the net the chain shows, to within 0.05 U." | its own decryption in this browser, and what we gave to the page of the others |
| Every amount is known here and they add up, but a wallet is not ours, or is one that visitors use; the wallet in use has opened nothing | "300 and 80 add up amounts disclosed by us, not readable on chain. This page has checked only that they add up to the net the chain shows, to within 0.05 U." | every amount shown is one that we published |
| The same, and the wallet in use has opened its own amount | "300 and 80 add up 3 members' amounts, 1 read by this browser's own wallet and 2 disclosed by us, not readable on chain. This page has checked only that they add up to the net the chain shows, to within 0.05 U." | its own decryption in this browser, and what we published of the others. What another wallet has opened in the same browser is not used, and without a wallet only what we published is |
| Settled, for a member who has opened their own amount in this browser, where no sentence above names it | one row: their name, "joined" or "left" or "joined and left", and their own amount. In and out stay sealed as long as one amount is unknown | its own decryption, kept in this browser. No other wallet's kept amount is used |
| The same on the details page, always | a row for every member: "Your 80.00 out" for this one, "sealed" for the others | the same |
| Settled, for whoever is not in the round or has no wallet | in and out "sealed", and the net. No word on what we published: that is on the details page, one link away | the chain publishes the net and no more |
| Settled, every amount is known here, and they do not add up to the net | in and out stay "sealed", and "The amounts disclosed by us for this round do not add up to the net the chain shows, so this page does not show them." or "With what this browser's own wallet read, the amounts disclosed by us for this round do not add up to the net the chain shows, so this page does not show them." | the sums against `rounds(id)`. Two sums that are both wrong by as much cannot be told from right ones |
| Beside "Venus saw" | "into Venus", "out of Venus"; if both nets are zero "nothing went to Venus" | `netSupply` and `netRedeem` of `rounds(id)`. An amount below half a cent is shown in full |

## Several rounds at once: which one comes first?

Round 47 is open, 46 closed last, 44 and 45 before that. "Waits" means closed and not settled, past its deadline, or settled and not paid out. Own rounds that wait come first: those with this wallet's money still in them before one that owes only others, one that can go on before one whose settlement was refused this page, the oldest before the newer. Then the open round this wallet is in, then its result, then anybody's round, unless its last step was lately. Every other round that waits has its own page, and is named and linked.

| Who looks | Rounds | First | Said besides |
|---|---|---|---|
| in the round | in 45, which waits; 46 is settled | round 45: **Round 45 is closed. Next: try to finish it.** | nothing |
| no wallet | 45 waits; 46 is settled | round 45: **Round 45 is closed and not finished yet.** | nothing |
| wallet, not in the round | 45 waits; 46 is settled | round 45: **Round 45 is closed and not finished yet.** | nothing |
| wallet, not in the round | 45 is past its deadline; 46 is settled | round 45: **Round 45 was not settled in time.** | nothing |
| in the round | in 45, which waits, and in the open round | round 45: **Round 45 is closed. Next: try to finish it.** | nothing |
| in the round | in 45, which waits, and in the open round, which can close | round 45: **Round 45 is closed. Next: try to finish it.** | Round 47 waits to be finished as well, further down. |
| in the round | in 45, which Venus refused this page, and in the open round, which can close | round 47: **You are in round 47. Next: finish it.** | Round 45 waits to be finished as well, further down. |
| in the round | in the open round only; 45 waits | round 47: **You are in round 47.** | Round 45 waits to be finished as well, further down. |
| in the round | in 46, settled and paid, balance not opened yet; 45 waits | round 46: **Round 46 is settled and paid out.** | Round 45 waits to be finished as well, further down. |
| in the round | in 46; 44, 45 and 46 wait | round 46: **Round 46 is closed. Next: try to finish it.** | Rounds 44 and 45 wait to be finished as well, further down. |
| in the round | in 45 and 46, both wait | round 45: **Round 45 is closed. Next: try to finish it.** | Round 46 waits to be finished as well, further down. |
| in the round | in 45 and 46, both wait, and this page is finishing 46 | round 46: **This page is finishing round 46.** | Round 45 waits to be finished as well, further down. |
| in the round | in 44, settled and paid to this wallet but not to another, and in 45, which waits | round 45: **Round 45 is closed. Next: try to finish it.** | Round 44 waits to be finished as well, further down. |
| in the round | in 44 as above, and in 45, which Venus refused this page | round 45: **Round 45 is closed, and its settlement was refused.** | Round 44 waits to be finished as well, further down. |
| no wallet | 44, 45 and 46 wait | round 44: **Round 44 is closed and not finished yet.** | Rounds 45 and 46 wait to be finished as well, further down. |
| wallet, not in the round | 45 waits; 46 closed seconds ago | round 45: **Round 45 is closed and not finished yet.** | nothing |
| wallet, not in the round | 46 closed seconds ago | none | nothing |
| wallet, not in the round | the open round can close | none | nothing |
| came to see a payment | 45 waits | none | nothing |
| no wallet | nothing waits | none | nothing |

## The note above everything: could a new round be finished?

Round 47 is open and round 46 is the one before. The note never shows while an earlier round waits to be finished, whoever is in it: that one comes first. A round that is settled and only not paid out to everybody counts so for whoever is still owed, and for everybody in the first minute after its settlement; later it is offered in its box or panel, and the note can stand above it.

| In round 47 | This visitor in it | House could come back | Earlier round comes first | Was in the last round, came to see a payment, or has a guest wallet with a pool balance | Note |
|---|---|---|---|---|---|
| 0 | no | if the keeper runs | no | no | **You could not finish a round here right now.** A round closes with 3 members, and nobody is in the open one. Round 46 has just closed with two house wallets of ours in it. If our keeper is running, they take seats in round 47 about a minute later and this note goes away. If it is not, they do not come. What you add waits in the round until 2 more members join besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 0 | no | if the keeper runs | no | yes | Round 47 cannot be finished right now: it has 0 of 3 members. If our keeper is running, our two house wallets take seats about a minute after a close. Paying someone needs no round. |
| 0 | no | if the keeper runs | yes | no | none |
| 0 | no | if the keeper runs | yes | yes | none |
| 0 | no | no sign | no | no | **You could not finish a round here right now.** A round closes with 3 members, and nobody is in the open one. Two house wallets of ours take seats only while our keeper runs, and they are not there now. What you add waits in the round until 2 more members join besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 0 | no | no sign | no | yes | Round 47 cannot be finished right now: it has 0 of 3 members. Paying someone needs no round. |
| 0 | no | no sign | yes | no | none |
| 0 | no | no sign | yes | yes | none |
| 1 (not a house wallet) | no | if the keeper runs | no | no | **You could not finish a round here right now.** A round closes with 3 members, and one is in the open one. Round 46 has just closed with two house wallets of ours in it. If our keeper is running, they take seats in round 47 about a minute later and this note goes away. If it is not, they do not come. What you add waits in the round until 1 more member joins besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 1 (a house wallet) | no | if the keeper runs | no | no | **You could not finish a round here right now.** A round closes with 3 members, and one is in the open one. Round 46 has just closed with two house wallets of ours in it. If our keeper is running, they take seats in round 47 about a minute later and this note goes away. If it is not, they do not come. What you add waits in the round until 1 more member joins besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 1 (not a house wallet) | no | if the keeper runs | no | yes | Round 47 cannot be finished right now: it has 1 of 3 members. If our keeper is running, our two house wallets take seats about a minute after a close. Paying someone needs no round. |
| 1 (a house wallet) | no | if the keeper runs | no | yes | Round 47 cannot be finished right now: it has 1 of 3 members. If our keeper is running, our two house wallets take seats about a minute after a close. Paying someone needs no round. |
| 1 | yes | if the keeper runs | no | no | **You could not finish a round here right now.** A round closes with 3 members, and only you are in the open one. Round 46 has just closed with two house wallets of ours in it. If our keeper is running, they take seats in round 47 about a minute later and this note goes away. If it is not, they do not come. What you add waits in the round until 2 more members join besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 1 | yes | if the keeper runs | no | yes | Round 47 cannot be finished right now: it has 1 of 3 members. If our keeper is running, our two house wallets take seats about a minute after a close. Paying someone needs no round. |
| 1 (not a house wallet) | no | if the keeper runs | yes | no | none |
| 1 (a house wallet) | no | if the keeper runs | yes | no | none |
| 1 (not a house wallet) | no | if the keeper runs | yes | yes | none |
| 1 (a house wallet) | no | if the keeper runs | yes | yes | none |
| 1 | yes | if the keeper runs | yes | no | none |
| 1 | yes | if the keeper runs | yes | yes | none |
| 1 (not a house wallet) | no | no sign | no | no | **You could not finish a round here right now.** A round closes with 3 members, and one is in the open one. Two house wallets of ours take seats only while our keeper runs, and they are not there now. What you add waits in the round until 1 more member joins besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 1 (a house wallet) | no | no sign | no | no | **You could not finish a round here right now.** A round closes with 3 members, and one is in the open one. Two house wallets of ours take seats only while our keeper runs, and they are not both there now. What you add waits in the round until 1 more member joins besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 1 (not a house wallet) | no | no sign | no | yes | Round 47 cannot be finished right now: it has 1 of 3 members. Paying someone needs no round. |
| 1 (a house wallet) | no | no sign | no | yes | Round 47 cannot be finished right now: it has 1 of 3 members. Paying someone needs no round. |
| 1 | yes | no sign | no | no | **You could not finish a round here right now.** A round closes with 3 members, and only you are in the open one. Two house wallets of ours take seats only while our keeper runs, and they are not there now. What you add waits in the round until 2 more members join besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 1 | yes | no sign | no | yes | Round 47 cannot be finished right now: it has 1 of 3 members. Paying someone needs no round. |
| 1 (not a house wallet) | no | no sign | yes | no | none |
| 1 (a house wallet) | no | no sign | yes | no | none |
| 1 (not a house wallet) | no | no sign | yes | yes | none |
| 1 (a house wallet) | no | no sign | yes | yes | none |
| 1 | yes | no sign | yes | no | none |
| 1 | yes | no sign | yes | yes | none |
| 2 | no | not needed | no | no | none |
| 2 | no | not needed | no | yes | none |
| 2 | no | not needed | yes | no | none |
| 2 | no | not needed | yes | yes | none |
| 2 | yes | if the keeper runs | no | no | **You could not finish a round here right now.** A round closes with 3 members, and 2 are in the open one. Round 46 has just closed with two house wallets of ours in it. If our keeper is running, they take seats in round 47 about a minute later and this note goes away. If it is not, they do not come. What you add waits in the round until 1 more member joins besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 2 | yes | if the keeper runs | no | yes | Round 47 cannot be finished right now: it has 2 of 3 members. If our keeper is running, our two house wallets take seats about a minute after a close. Paying someone needs no round. |
| 2 | yes | if the keeper runs | yes | no | none |
| 2 | yes | if the keeper runs | yes | yes | none |
| 2 | yes | no sign | no | no | **You could not finish a round here right now.** A round closes with 3 members, and 2 are in the open one. Two house wallets of ours take seats only while our keeper runs, and they are not there now. What you add waits in the round until 1 more member joins besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round. |
| 2 | yes | no sign | no | yes | Round 47 cannot be finished right now: it has 2 of 3 members. Paying someone needs no round. |
| 2 | yes | no sign | yes | no | none |
| 2 | yes | no sign | yes | yes | none |

Why it is true: the members are `membersOf(47)`; a round with fewer than `minMembers` cannot close (`RoundHeld`); "has just closed" is `closedAt` of round 46 less than 180 s before the latest block, with both house wallets in `membersOf(46)`. Whether the keeper runs is not on the chain, so it is a condition in the sentence.

## In the form for joining, for a guest wallet

From which this browser has sent nothing, and which nobody has left in the open round. With a pool balance the page opens on paying and this is one tab away; without one it opens here. When too few are in the round to finish it with this visitor, the form says that a join would only wait.

| Open round | Has a pool balance | Sentence |
|---|---|---|
| Open, below the minimum | yes | **Join the open round with 100.** Any other amount will do as well. One more member and it can close. Once it closes, nobody can take their part back. |
| Open, below the minimum | no | **Start here: join the open round with 100.** Any other amount will do as well. One more member and it can close. Once it closes, nobody can take their part back. |
| Open, minimum reached | yes | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. You can join it first. |
| Open, minimum reached | no | **Round 46 can close.** It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back. You can join it first. |
| Open, minimum reached at least 40 min ago, both house wallets and another in it | yes | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. You can join it first. |
| Open, minimum reached at least 40 min ago, both house wallets and another in it | no | **Round 46 can close.** It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. You can join it first. |

Why it is true: the words about the round are those of its row above. `join()` takes anyone into the open round, and `close()` has no owner; the button is on the card of every round that can close, for whoever has a wallet.

## The line under the three steps, after a rescue

**Round 46 was rescued: nothing is left to finish in it.** For a wallet that was in round 46, is not in round 47 and has nothing in the pool. The marked step is then "Join a round" again, not "Finish the round". It goes away once this wallet joins round 47. A guest wallet has no three steps; it gets the line only if this browser took it into a round.

Why it is true: `rounds(46).state` is 1, past its deadline, and `pendingOf(46, member)` is empty for every member, so neither `settle()` nor `rescue()` has anything left to do.
