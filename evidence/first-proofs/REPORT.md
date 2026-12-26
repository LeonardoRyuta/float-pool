# First proofs on BSC testnet

Written by `pnpm first-proofs`. Hashes of every step: `first-proofs.json` beside this file.

- Own ciphertext: user decryption 7080 ms, public decryption 2498 ms after making it public (0x7320e7372bfa1296b73a72b8ca5f8d535879d8eb)
- Spike round: settled in [0x5f19d66603859c2fcad02cc883222bdd65c01e12759757600414ed185279ae82](https://testnet.bscscan.com/tx/0x5f19d66603859c2fcad02cc883222bdd65c01e12759757600414ed185279ae82): 200.00 U from the pool to Venus
- Encoding `checkSignatures` accepted: abi.encode(uint64 netSupply, uint64 netRedeem), identical to the SDK's own; proof 489 bytes. C1 confirmed.
- Balances read by their owners in Node: fay 100.00, gus 60.00, hal 40.00
- Times in Node: net decrypted 13056 ms after the close; encrypt 9814, 9307, 9579 ms; user decryption 6326, 6065, 6031, 6085, 2571, 6052, 2596, 6077, 2602 ms
- In a browser: session key: 100.00 U in 5268 ms; injected wallet: 100.00 U in 7972 ms
- Delegated decryption (Gus lets Hal read): GREEN: Hal read 60.00 U of Gus's in 20549 ms; permission given in 0x40aee93a3e3f5c905b0fb3c32fb1d3cc72b04b3430cc04e6453d47fdff2d051f
