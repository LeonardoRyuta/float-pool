# What the contracts do not protect against

Source text for `docs/PRIVACY.md`, the README and the app. Each item is a property of the deployed code, not a plan.
Items marked "sim" are reproduced by a named case in `sim/sim.ts`.

1. **A refused round still shows its net (sim).** The net becomes public at `close`, and that cannot be undone. If Venus
   refuses, the rate moves too far or decryption is down, everyone gets their exact amount back through `rescue`, but the
   net stays readable forever. If the same people then join again with the same amounts and one more person joins,
   anyone can work out the newcomer's amount by subtracting the two nets.
   There is no contract fix: Venus can only be asked for a clear amount, so the net is public before a refusal can happen.
   *For the app:* after a rescue, suggest a different amount before joining again. *For the keeper:* house members change
   their amounts after a rescue.
2. **The minimum is three addresses, not three depositors (sim).** An address can take a seat with an encrypted zero, on
   purpose or by asking for more than it holds. If only one member put money in, the public net is that member's amount.
   The contract cannot see a zero without revealing it. Say "three addresses", never "three depositors".
3. **Anyone can close a round once three addresses are in**, also while Zama's network is down. Take-back then ends, and
   members wait for the deadline and `rescue`. The keeper checks health before it closes; it cannot stop others.
4. **One member can make a round fail (sim).** Test U is free, so somebody can join with more than Venus's supply cap
   allows. `settle` then reverts and everyone is rescued, with nothing lost except the time and item 1. The limit of
   1,000,000 per wrap makes this slower, not impossible. The same happens without any member doing anything, if other
   users of Venus have filled the cap: every round that would supply is refused and rescued until there is room again, so
   no new money reaches Venus through the pool meanwhile. Rounds that redeem, and `publicExit`, supply nothing and are
   not stopped by the cap.
5. **The pool address is set in a second transaction.** Each wrapper's deployer calls `setPool` once, right after
   deployment. Until then the deployer could have named any address, and the wrapper trusts it. Say "set once by the
   deployer, then fixed", not "immutable", and link both `PoolSet` transactions. A deploy script must check that
   `dollars.pool() == shares.pool() == pool`, `pool.dollars() == dollars` and `pool.shares() == shares` before use.
6. **Incoming payments can be padded with empty ones (sim).** Anyone can send an encrypted zero, which adds an entry to
   `receivedAt`. Entries are never erased. The app decrypts its own entries, newest first, hides zeros and gives up
   after 25 entries, so 25 or more empty payments hide an earlier real one from the "Received from" line. The list on
   chain is complete and the balance is right; nothing is lost.
7. **Tokens sent straight to the wrong contract are lost.** A plain transfer of U or vU to a wrapper or to the pool is
   credited to nobody and cannot be recovered. The same holds for private transfers: each wrapper refuses only itself and
   the pool, so cU or cvU sent to the other wrapper, to U, to Venus or to any contract that cannot send it on stays there.
   *For the app:* refuse the known Float, U and Venus addresses in the pay form.
8. **A member alone on a side can publish that round total (sim).** The pool never allows a total to anyone or publishes
   it. But a member who is the whole of a side can compute the same ciphertext in the same block (a member that is a
   contract can do it in the joining transaction) and mark it publicly decryptable or allow others to read it. The value
   is that member's own amount, and the next join or leave on that side makes a new total. If nobody else uses that side,
   the mark stays through `close`. Say "the pool never publishes a total", not "a total is never public".
   *For the app:* when the live seal check finds a public total on a side with one member, explain this instead of
   raising an alarm.
9. **Who, when and how much was wrapped are public.** Every join, leave, take-back, claim, rescue and private payment
   shows its addresses and block, and `publicIn` and `publicOut` show the exact dollars each address wrapped and cashed
   out. Only the amounts inside Float are encrypted. A new address that wraps 140 and joins right away has probably joined
   with 140. *For the app:* suggest not joining with the whole amount wrapped.
