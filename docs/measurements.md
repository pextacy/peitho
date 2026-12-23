# Measurements

Testnet, SDK 5.49.0, 22 Dec 2026, from one Mac in Turkey. Single runs, not averages.

## Measured

| Step | Delay | Cost |
|---|---|---|
| Handshake with attestation check, Node, direct | 2.0 s | none seen (balance was 0) |
| Key sign-in, Node, direct | 1.2 s | none seen (balance was 0) |
| `getBalance` | 0.3 s | none seen (balance was 0) |
| Page load to email form, Chromium, local proxy | 4.2 to 4.7 s | |
| Page load to email form, WebKit, local proxy | 5.3 to 6.9 s | |

- A new key-based DID starts with **0** credits and no organisation.
- The SDK uses four paths: `GET /status`, `GET /api/trust-manifest`, `GET /api/contracts/current`, `POST /api/rpc`.
- Sign-in and call input are encrypted before the proxy. The proxy can still read the RPC method name, the DID (inside the `t3_session` cookie) and the text of node errors such as "not registered".

## Credits, measured 23 Dec 2026

| Step | Credits |
|---|---|
| Register the contract | 1,390 |
| Create the three maps, organisation and agent | about 490 |
| `open-room` | 130 |
| Allow the broker (`updateMemberDelegation`) | 190 |
| `status` | 70 |
| `seal` | 190 |
| `withdraw` | 170 |
| Take back the broker's permission (`revokeMemberDelegationForOrg`) | 30 |
| Open a challenge season (`set-season`), from the balance before and after | about 220 |
| A refused call to our contract (`status`, no such room) | 0 |

This fits about 10 credits a call plus 60 for each storage operation; that rule is our inference, not documented.
`withdraw` and the revoke were measured through the real pages with `npm run t3:deal`, where opening a room and allowing the broker together took 6.6 s, a seal 1.8 to 2.3 s, a withdrawal 2.6 s and a revoke 3.1 s.
One side of a room therefore needs about 510 credits. `join-room` and `evaluate` ran on or await agent accounts, whose balance cannot be read, so they are not measured.
A key-based DID with no verified email is not a user on T3N: it cannot join an organisation or be funded.

## Not measured yet

| Step | Needs |
|---|---|
| Email sign-in delay, and an email user's starting balance | A person with an inbox |
| Contract call before and after joining the organisation | Developer key |
| Cost of `join-room`, `evaluate` and a challenge attempt | More credits |
| Real phone on mobile data | A second person |

## Contract build

SHA-256 of the current WASM (cargo 1.96, one Mac): `63ad52416214757b2403e805d2d643c0b263304726930db3305176f83bd7f902`. Registered on testnet as version 0.1.0, contract id 1382, on 23 Dec 2026. An earlier version gave the same hash from two folders; this one has not been compared across folders or machines.
