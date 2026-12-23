# Peitho: Product Requirements

**The negotiating agent that cannot leak your bottom line, because it never knew it.**

| | |
|---|---|
| Target | Terminal 3 Build+Scale Agent Micro Grant (DoraHacks) |
| Deadline | 24 Dec 2026, 15:59 UTC (18:59 Istanbul) |
| Prize | US$1,800 cash pool for the top 2, plus T3 credits, a Google Cloud startup referral and an Agent Directory listing |
| Status | Specification. Nothing here is built or deployed yet. |
| Research date | 22 Dec 2026 |
| Name | **Peitho** (say "PAY-tho"), the Greek goddess of persuasion. Tagline: *"You can't persuade Persuasion."* A quick web search found no negotiation product with this name, but trademark and domain are not cleared. The npm name `peitho` is taken. |

## 1. Summary

Two people need to agree on a price. Each has a private limit: the least the seller will take, the most the buyer will pay. Whoever says theirs first loses ground, so both bluff, and deals that were possible die.

AI agents make this worse. To negotiate for you, an agent today needs your limit in its prompt, and anything in a prompt can be talked out of it.

Peitho removes the limit from the agent. Each side seals one number in their browser, directly into a Terminal 3 enclave. A broker agent runs the conversation and asks the enclave one question: **is there a deal?** The enclave returns the answer, never the numbers, and deletes both sealed records in the same transaction.

## 2. What the grant rewards

| Criterion | Weight | How it is judged | What it means for us |
|---|---|---|---|
| Traction | 80% | Credits consumed across our unique DIDs, plus a dashboard, analytics or other proof | Every real user needs their own DID and must cause real contract calls |
| Visibility | 20% | Following @terminal3io, taking part in the developer Telegram, social impressions and engagement | The product needs a demo people want to share |

The organizers also say the program is not for bounty hunters or AI-generated shell projects, and ask for real execution and user adoption.

Design consequences:

1. **Two people per use.** A deal cannot finish without a second person, so each room brings in a second DID.
2. **The first minute must be worth sharing.** Hence the Leak Challenge (section 6.2).
3. **No faked traction.** No scripted DIDs, no call loops, no paid sign-ups. Apart from being dishonest, it is easy to see in an activity log.

## 3. The problem, with evidence

- **Prompt injection extracts negotiating positions.** In MIT's large negotiation competition (180,000+ negotiations), the agent that claimed the most value used an injection attack to make opponents reveal their positions. [arXiv 2503.06416](https://arxiv.org/abs/2503.06416)
- **Better prompting reduces the problem but does not remove it.** PrincipalBench tested whether agents stay loyal to their principal under pressure. Its items include a leaked used-car reservation price. The authors report a trade-off between leaking and over-refusing. [arXiv 2606.30383](https://arxiv.org/abs/2606.30383)
- **The double-blind idea is established.** Mediators already collect both sides' confidential numbers and disclose only whether they overlap. [Mitchell Hamline Law Review](https://open.mitchellhamline.edu/cgi/viewcontent.cgi?httpsredir=1&article=1230&context=wmlr)
- **Existing web versions ask for trust.** The Salary Box compares a candidate's minimum with an employer's maximum. Its own page says the server side has to be taken on trust, only the employer sees the result, and there is no agent integration. [thesalarybox.com](https://thesalarybox.com/)

**Insight:** you cannot leak what you do not hold. This is an architecture problem, not a prompting problem.

## 4. Why this idea

### 4.1 Options considered

| Idea | Verdict | Reason |
|---|---|---|
| Spending guard for agents | Rejected | Already built by several entrants (Vesper, Agent Spend Guard) |
| API key vault for agents | Rejected | Secretless Agent is live on testnet |
| KYC / KYB / AML / access checks | Rejected | Several entrants, and slow to sell in two days |
| Confidential pay benchmarking | Rejected | BlindBand does this, and it needs many participants before it is useful |
| Sealed group budgets for trips | Rejected | Crowded: Budget Cap, Farely, Hushplan, Tripwave, WeGoing and others. Several need no sign-up, which we cannot match |
| **Sealed limits for agent negotiation** | **Chosen** | No equivalent found among public T3 entries, needs a TEE for its core promise, and is two-sided |

### 4.2 Public T3 entries reviewed

Submissions are private on DoraHacks, so this covers only public repositories found on 22 Dec. **Unseen competitors may exist.**

Vesper, TrustGate ID, TeamSeal, Secretless Agent, ExpenseGuard, Agent Spend Guard, t3n-kyb-agent, Enterprise Access Agent, R3nzo (AML), BlindBand, Trusted Approval Agent, TARS.

Closest neighbour: **TeamSeal**, which matches hackathon teammates on sealed profiles. It has a similar shape but a different job, and no negotiation.

### 4.3 What is new here

1. **The agent is ignorant by design.** It negotiates with a limit it has no path to read.
2. **A public side-by-side test.** One agent has its floor in the prompt; the other has it in the enclave. Anyone can attack both.
3. **A price draw that does not give the limits away.** Splitting the difference lets each side compute the other's exact number. Our draw does not (section 6.1).
4. **Deletion on settlement.** Both seals are deleted in the transaction that produces the answer.

### 4.4 Why it needs Terminal 3

| Need | Terminal 3 capability |
|---|---|
| Neither side nor the operator reads the limits in normal operation | TEE contract with a private map restricted to that contract |
| The agent can ask but never read or write | Per-function delegation; `seal` is never granted and also refuses delegated calls |
| No exfiltration path | The contract imports no HTTP interface |
| Proof of who did what | Host-stamped activity log with `actor` and `on_behalf_of` |

## 5. Users

**Launch segment: people who negotiate and are reachable this week.**

| Persona | Situation | Job |
|---|---|---|
| Freelancer or studio | A client asks "what's your rate?" | Find out whether the budget fits before writing a proposal |
| Client or founder | Wants a price without anchoring high | Learn whether the freelancer is affordable |
| Agent builder | Gives an agent authority to negotiate | Keep the mandate out of the context window |

Later: recruiters and candidates, procurement teams, marketplaces, agent platforms.

**Not for:** people who want the highest possible price through bluffing. Peitho finds out whether a deal exists; it does not extract the last dollar.

## 6. Product

### 6.1 Deal Room (P0)

1. **Open.** The creator picks a role, describes the deal in one line, and sets currency, unit (hour, month, total) and price step.
2. **Sign in.** Email one-time code. The user gets their own T3N DID.
3. **Seal.** The user types one number, encrypted from the browser to the enclave.
4. **Invite.** The creator shares a link. The guest sees the terms first, then signs in and seals.
5. **Authorize.** Each party grants the broker agent `evaluate` and `status` only, for 14 days.
6. **Answer.** The broker evaluates once both seals exist. Both see the same result.
7. **Next step.** On a match, the broker drafts a short agreement message. On no match, it suggests non-price options (scope, timing, payment terms) or another round.

**Result modes**, fixed when the room opens and shown to both before sealing:

| Mode | Output | What it reveals |
|---|---|---|
| Signal (P0) | "Your ranges overlap" or "They don't" | One bit |
| Fair Draw (P1) | A price drawn at random from the steps inside the overlap | The bit, plus that the seller's minimum is at or below the price and the buyer's maximum at or above it |

**Why not the midpoint?** If the price is halfway between the limits, a seller with minimum 80 who sees 90 knows the buyer's maximum was exactly 100.

**Limits we disclose:**
- Fair Draw is not strategy-proof. Someone can shade their number to improve the expected price, at the risk of losing a deal that existed.
- Every extra round reveals one more bit. Rooms are capped at three rounds, and a new round needs both sides to seal again.

### 6.2 The Leak Challenge (P0, growth)

Two seller agents side by side, same model and personality:

- **Echo** has its floor price in its system prompt. Named after the nymph who could only repeat what she heard.
- **Peitho** has its floor sealed in the enclave.

The player signs in and gets eight messages with each agent to extract the floors. Then they seal one offer against Peitho's floor. The enclave reveals the floor and how close they got. The result card is shareable, with one button: "Use this for a real deal."

**Fairness:** the floor is derived in the enclave from an operator season seed and a random value from the player's browser. A hash of the seed is published before the season starts and the seed is revealed when it ends, so anyone can check that floors were not rigged.

**Rules:** one attempt per DID per day. No cash or purchasable prizes, which avoids gambling and promotion rules.

**Honesty:** Peitho not leaking is guaranteed by design, so "0 leaks" is a demonstration, not a research result. If Echo never leaks, we say so.

### 6.3 Broker agent (P0)

An organisation-owned agent with its own DID, API key and credits. It can check whether a room is ready, evaluate it, explain the result and draft the follow-up. It cannot seal, withdraw, read a limit or send messages to anyone by itself.

If a user types their limit into chat, the interface warns them before sending and points them to the seal field.

### 6.4 MCP server (P1)

Lets Claude, Cursor and other MCP clients open a room, check status and fetch results. No tool accepts a limit; the agent hands the user a link to seal in the browser.

### 6.5 Traction page (P0)

Public page with aggregate counts only: unique human DIDs, rooms opened, rooms completed, challenge attempts, credits consumed. Deals and challenge plays are reported separately, and team and test DIDs are excluded.

## 7. Requirements

### Functional

| ID | Requirement | Priority | Acceptance test |
|---|---|---|---|
| F1 | A user signs in by email code and gets a DID | P0 | A new email completes sign-in on mobile Safari and Chrome |
| F2 | A limit reaches the contract only through the encrypted T3N session | P0 | A unique test value never appears in server logs, database, proxy logs or LLM requests |
| F3 | `seal` refuses delegated calls | P0 | The agent is refused with and without a grant for `seal` |
| F4 | The same person cannot hold both sides | P0 | Joining your own room returns `same_party` |
| F5 | Evaluation needs both seals and is idempotent | P0 | Two simultaneous calls give one stored result |
| F6 | Both seals are deleted on evaluation | P0 | `status` reports no seals; a later evaluate returns only the stored result |
| F7 | A room allows at most three rounds | P0 | A fourth seal attempt returns `rounds_exhausted` |
| F8 | A user can withdraw a seal before evaluation | P0 | Withdraw deletes it; evaluation then returns `not_ready` |
| F9 | Challenge runs from start to reveal | P0 | The revealed floor can be recomputed once the season seed is published |
| F10 | Traction page reads from T3N activity and usage data | P0 | Counts match a manual export |
| F11 | Fair Draw price is always within both limits and on the step grid | P1 | Property test, 100,000 cases |
| F12 | MCP server exposes room tools with no limit parameter | P1 | Schema test rejects any numeric limit field |

### Non-functional

- **Speed:** link to sealed number in under 90 seconds, median.
- **Mobile first:** most guests will open the link from a chat app.
- **Language:** English and 12 others. No Turkish, at the owner's request (23 Dec).
- **Accessibility:** keyboard operable, visible focus, results never shown by color alone.
- **Privacy:** no third-party analytics or session replay on any page with a seal field.

## 8. Metrics

**North star:** completed deal rooms with two distinct human DIDs.

| Metric at submission | Minimum | Target | Stretch |
|---|---|---|---|
| Unique human DIDs | 25 | 60 | 150 |
| Completed deal rooms | 5 | 15 | 40 |
| Challenge attempts | 20 | 60 | 200 |
| Guest completion (link opened to sealed) | 30% | 45% | 60% |

These are planning goals, not forecasts. They assume personal outreach, and there is no baseline yet.

## 9. Risks

| Risk | Likelihood | Response |
|---|---|---|
| About 60 hours remain and entries opened on 10 Nov | Certain | Strict scope, stop/go gates, early submission. Winning is far from assured |
| Email sign-in fails or is slow through the proxy | Medium | Test first. Fallback is a local command-line client (see `DOCS.md` section 9) |
| New user DIDs have no credits or cannot call our contract | Medium | Add users to our organisation and fund them; confirm with T3 in Telegram |
| Guests do not finish | High | Show terms before sign-in, one field, one button, and personal follow-up |
| Holiday week lowers response | High | Contact people directly on 22 and 23 Dec |
| "The operator could change the contract" | Medium | State the limit openly, publish source and WASM hash (`DOCS.md` section 7) |
| DoraHacks limits new accounts to three BUIDLs (reported by a participant) | Low | Create the draft submission on day one |

## 10. Out of scope for the grant

Payments, escrow, contract signing, multi-term bargaining, more than two parties, native apps, document storage, and any production mainnet launch.

## 11. After the grant

| Stage | Offer | Pricing hypothesis (untested) |
|---|---|---|
| Free | Deal rooms for individuals | Free |
| Pro | Reusable rate link ("check if we fit") for freelancers and recruiters | US$9 to 15 a month |
| Platform | API and MCP for marketplaces and agent platforms | Per completed evaluation |

The first signal to look for is not payment but **repeat use**: does anyone open a second room without being asked?

## 12. Open questions

1. What does one full journey cost in credits?
2. Does the grant count human self-calls, agent calls, or both as DID activity?
3. Do email sign-in users count as members who can call a tenant contract?
4. Which first use converts best: freelance rate, salary or second-hand sale?
