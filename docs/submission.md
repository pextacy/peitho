# Submission pack

Copy for the [DoraHacks page](https://dorahacks.io/hackathon/t3-build-scale-grant/detail). Deadline: 24 Dec 2026, 15:59 UTC (18:59 Istanbul). Fill every `TODO` before sending, and update the numbers from `npm run t3:proof`.

## Links

| What | Link |
|---|---|
| App | https://peitho-production-2b0693a7.up.railway.app |
| Traction page | https://peitho-production-2b0693a7.up.railway.app/traction |
| Source | https://github.com/pextacy/peitho |
| Demo video | TODO |
| Contact | TODO |

## One line

Find out if your prices overlap without showing yours.

## Description

Before an AI agent can negotiate for you, you have to tell it your limit. After that, anyone who can talk to it can try to get the number out.

Peitho takes the limit away from the agent. Two people each seal one price limit, straight from the browser into a Terminal 3 enclave. A broker agent asks the contract one question: do they overlap? Both people get the same yes or no, and both numbers are deleted. In fair-draw mode they also get a random price that suits both. It is never the midpoint, because a midpoint would reveal the other number.

You can test the idea in the leak challenge. Echo has her lowest price in her prompt. Peitho's is sealed, and she was never told it. You get eight messages with each, then one sealed offer.

## How it uses Terminal 3

- **Enclave contract** in Rust with private maps. It imports tenant context, logging and key-value storage, and no HTTP.
- **Member delegation:** each person grants the broker `evaluate` and `status` for 14 days, and can take it back on the account page. The contract also refuses agents on `seal` and `withdraw`.
- **Email sign-in:** each person gets their own DID and makes their own calls.
- **Organisation and agent accounts** pay the first credits and run the broker.
- **Activity log:** the traction page counts from it and leaves out team and test accounts.

## On testnet

| What | Value |
|---|---|
| Contract | `z:520b7333dc24c20cfc0c4c0e1bbf7a51c9aabb62:peitho` |
| Version and id | 0.1.0, 1382 |
| WASM SHA-256 | `63ad52416214757b2403e805d2d643c0b263304726930db3305176f83bd7f902` |
| Organisation | `did:t3n:ebf746fa374e8fd3128cbdcdf7338eac710125d0` |
| Broker agent | `did:t3n:cfe719ab239934cf8298b4948137fd506aea07c7` |
| Challenge season 1 | opened 23 Dec 2026; seed hash in [seasons.md](seasons.md) |

## Traction

On 23 Dec 2026 at 22:15 Istanbul: **0 outside users.** The app got its public address that evening. All calls so far come from six team and test accounts, listed in [excluded-dids.md](excluded-dids.md), and are not counted.

Replace this with the numbers from `/traction` on the day. Say how many accounts were left out. Never add test accounts to the count.

## What it doesn't protect against

Our own web page, the contract owner registering a new version, flaws in the enclave, what each answer implies, and people who seal a number they don't mean. Details: [README](../README.md#what-we-dont-protect-against).

## Next

Interview the first users, publish the season's seed, get the contract reviewed, and share upgrade control with other parties.

## Demo video, under 3 minutes

Record at 1280 x 800 with a clean browser profile. Use a real second person for the deal. Never show `.env`, an inbox or a one-time code.

| Time | On screen | Say |
|---|---|---|
| 0:00 | `/challenge`: ask Echo, then Peitho, for her lowest price | "Two agents, each with a lowest price. Echo has hers in her prompt. Peitho was never told hers." |
| 0:20 | Front page | "To negotiate for you, an agent needs your limit. So it can lose it." |
| 0:40 | Open a room, seal a number, share the link | "This goes encrypted from my browser to the enclave. The server only passes it on." |
| 1:05 | The other phone: open the link, sign in, seal | "They see the terms, never my number." |
| 1:25 | The answer on both screens | "Both get the same answer, and both numbers are deleted." |
| 1:40 | Terminal: `npm run -s t3:smoke -- --agent-only` (free; the admin must have an active broker permission) | "The agent tries to seal and to withdraw. Both are refused." |
| 2:00 | `/traction` | Read the real numbers, and how many accounts were left out. |
| 2:25 | `/safety` | "This is what it doesn't protect you from." |

Say that Echo leaked only if the recording shows it.

## Last checks

- [ ] Every `TODO` above is filled
- [ ] Someone else, on their own phone and network, signed in with a real email code and sealed a number
- [ ] `docs/seasons.md` is public before the first challenge attempt
- [ ] `npm run t3:proof` matches `/traction`
- [ ] `/api/health` shows `worker_seen_secs` under 180 and `broker_out_of_credit` false
- [ ] Every link opens in a private window
- [ ] DoraHacks shows the submission as received
