/** The home headline, in one place. */
export const HEADLINE = "Pay from money still earning on Venus. BscScan can't read the payment amount.";
/** Directly under it. "Inside the pool": a public exit or a cash-out is on BscScan. */
export const SUBHEAD = "Inside the pool, what each person holds or pays is sealed. Addresses, each round's net and cash-outs are public.";
/** Has to hold when something fails: `publicExit` needs no other member and no keeper, but Zama opens the amount and Venus pays it out. */
export const LEAVING_NEEDS = "Leaving still needs Zama's network and Venus.";
export const TRUST_LINE = `Testnet only. Not real money. Unaudited. You can leave without the other members or us; alone, your amount is public. ${LEAVING_NEEDS}`;
/** The one sentence beside the two recorded cards (components/AloneOrRound.tsx). The whole paragraph is behind "How". */
export const WHY_A_ROUND_SHORT =
  "Venus is public: whoever goes there alone shows their amount. From a round it sees only the difference between everyone's ins and outs.";
/** Why there are rounds at all. Shown on the home page and in the replay; the README and docs/PRIVACY.md say the same. */
export const WHY_A_ROUND =
  "Paying inside the pool needs no round. Rounds are for moving money into or out of Venus: Venus is public, so whoever goes alone shows their amount. In a round everyone's ins and outs are offset while still encrypted, and only the difference goes to Venus.";
export const HOW_ENCRYPTED = "The contract does that on encrypted amounts with Zama's FHE (fully homomorphic encryption). Only the difference is decrypted.";
