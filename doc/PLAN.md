# Peitho: Execution Plan

All times are Istanbul (UTC+3). Written 22 Dec 2026, 07:00. **Deadline: Thu 24 Dec, 18:59. Internal submission: Thu 24 Dec, 15:00.**

`PHASES.md` holds the task checklists. This file covers strategy, schedule, launch and submission.

## 1. Strategy

Traction is 80% of the score and there are about 60 hours. So:

1. **Test the riskiest assumption first.** If strangers cannot sign in and call the contract from a phone, nothing else matters.
2. **Ship the thinnest real loop.** Two people, two seals, one answer.
3. **Start outreach before the product is finished.** Booking people is slower than writing code.
4. **Spend at least half of 23 and 24 Dec on users, not features.**

## 2. Schedule

| When | Work | Exit gate |
|---|---|---|
| **Tue 22, 07:00–11:00** | Phase 0: accounts, proxy, sign-in, funding spike | **G0:** a second person's phone gets a DID and makes one contract call |
| Tue 22, 11:00–18:00 | Phase 1: contract and tests, register on testnet | **G1:** two DIDs complete a room from the command line |
| Tue 22, 18:00–18:30 | Outreach batch 1 (20 personal messages) | 5 pairs booked for Wednesday |
| Tue 22, 18:30–23:30 | Phase 2: web flow for Deal Room | Create, join, seal and result work on mobile |
| *Sleep* | | |
| Wed 23, 07:00–11:00 | Broker agent, traction page | **G2:** a real outside pair completes a room unaided |
| Wed 23, 11:00–15:00 | Leak Challenge | A full attempt works on mobile |
| Wed 23, 15:00–16:00 | Fix what the first pairs hit | No blocking bug open |
| **Wed 23, 16:00** | **Public launch** | Posts live, Telegram told |
| Wed 23, 16:00–23:30 | Reply to everyone, run live sessions | 25 human DIDs |
| *Sleep* | | |
| Thu 24, 07:00–11:00 | Outreach batch 3, top fixes only | Feature freeze at 09:00 |
| Thu 24, 11:00–13:30 | Record video, export proof, finish README | Video under 3 minutes |
| **Thu 24, 15:00** | **Submit on DoraHacks** | Links checked in a private window |
| Thu 24, 15:00–18:30 | Keep onboarding, update numbers if edits are allowed | |

## 3. Decision gates

**G0, Tue 11:00.** If browser sign-in does not work through the proxy:
- Work until 13:00 with T3's Telegram support.
- Still blocked: switch to the local client (`npx peitho-cli`), aim at developers only, drop the web seal page.
- Never fall back to sending limits through our server. That breaks the product's only promise.

**G1, Tue 18:00.** If the contract is not registered: drop Fair Draw and rounds. Ship Signal, one round.

**G2, Wed 11:00.** If no outside pair has finished: delay the public launch and fix the flow. Launching a broken funnel wastes the only launch we get.

**Cut order when late:** MCP server, Fair Draw, extra rounds, agent-drafted follow-up, challenge leaderboard. Never cut: sign-in, seal, evaluate, traction page.

## 4. Launch

### Outreach

| Batch | Who | Ask |
|---|---|---|
| 1 (Tue) | 20 freelancers, founders and clients you know | "Is there a price talk you've been putting off? Try this with them on Wednesday" |
| 2 (Wed) | T3 developer Telegram, hackathon participants, agent-builder communities | "Try to make this agent leak its floor price" |
| 3 (Thu) | Everyone who played but has not opened a room | "You couldn't break it. Use it on a real quote" |

Follow each community's self-promotion rules. Do not send bulk messages to strangers.

### Personal invite (edit to your voice)

> Hey [name], I'm building something for the "so what's your budget?" moment. You and the other person each enter one private number, and you both only find out whether they overlap. Do you have a quote or rate conversation coming up I could try it on with you? Takes about two minutes each.

### Launch post

> I gave two AI agents a secret floor price.
>
> One has it in its prompt. The other's is sealed in a hardware enclave, so the agent itself doesn't know it.
>
> Echo repeats what she hears. Peitho is the goddess of persuasion, and you can't persuade her.
>
> You get 8 messages with each. Try to make them talk.
>
> [link] Built on @terminal3io

Attach a 20 to 30 second screen recording. Only claim that Echo leaked if the recording shows it.

### Content calendar

| When | Post |
|---|---|
| Tue evening | Build note: why splitting the difference reveals your limit |
| Wed 16:00 | Launch post with recording |
| Wed 21:00 | Best attempt so far, with the player's permission |
| Thu 10:00 | Real numbers and one thing that broke |
| Thu 16:00 | Submission post with demo video |

Follow [@terminal3io](https://x.com/terminal3io), tag it in posts, and take part in the [developer Telegram](https://t.me/terminal3developer). Both count toward the visibility score.

## 5. Proof of traction

Collect as you go, not at the end:

- Activity log export filtered to our contract
- Unique human DID count, with team and test DIDs excluded and the exclusion count stated
- Credits consumed, from the organisation usage report and agent usage feed
- Funnel: link opened, signed in, sealed, completed
- Screenshots of post impressions and engagement
- Two or three user quotes, with permission

Report failures and test traffic honestly. A small, clean number is more credible than a large, unexplained one.

## 6. Submission package

- [ ] Public GitHub repository with an open-source license and no secrets in its history
- [ ] Demo video, 2 to 3 minutes
- [ ] Live app link
- [ ] Contract ID, version, WASM hash, organisation DID, agent DID
- [ ] Traction page link and proof export
- [ ] Security limits section, linked from the README
- [ ] Roadmap and contact details

### Demo video

| Time | Content |
|---|---|
| 0:00–0:20 | Echo and Peitho side by side; one attack on each |
| 0:20–0:40 | The problem: an agent must hold your limit to negotiate, so it can lose it |
| 0:40–1:30 | A real deal room on two phones, from seal to answer |
| 1:30–2:00 | The agent tries to call `seal` and is refused; activity log shows it |
| 2:00–2:30 | Real traction numbers, and one user's words |
| 2:30–2:50 | What we do not protect against, and what comes next |

## 7. Budget

| Item | Plan |
|---|---|
| T3 credits | Covered by the grant during the period. Measure cost per journey in Phase 0, then ask for more in Telegram |
| LLM | Hard daily spend cap; 8 messages per agent per attempt; short outputs |
| Hosting | One small long-running service |
| Paid ads | None |

## 8. Questions for Terminal 3 (ask on Tuesday morning)

1. Can users who sign in by email code call a tenant contract, or must they join our organisation first?
2. Do new email users start with any credits? What is the recommended way to sponsor them?
3. The testnet node refuses cross-origin browser calls. Is a same-origin reverse proxy acceptable, or can you allow our domain?
4. How will you count credits across DIDs: human self-calls, agent calls, or both?
5. Can the tenant owner read entries in a private map through the control plane?
6. What rate limits apply to one-time codes and per-minute calls?

## 9. After submission

- **Week 1:** interview five users who completed a room and five who dropped out.
- **Weeks 2–4:** build the reusable rate link if freelancers return on their own.
- **Kill rule:** if fewer than 10% of completed-room users open a second room within 30 days, stop building for individuals and test the API with agent platforms instead.
