# Peitho: Phases

> The local mock and its two end-to-end tests were removed on 23 Dec at the owner's request. Items below that say "on the mock" were checked there before that and can no longer be re-checked that way; they still need testnet.

Work top to bottom. Do not start a phase until the previous gate passes. Tick items only when verified, not when written. Schedule and cut order are in `PLAN.md`.

## Phase 0: Prove the path (Tue 22 Dec, 07:00–11:00)

**Goal:** a stranger's phone can get a DID and call a contract.

- [x] Register on DoraHacks and create a draft submission (checks the reported new-account limit)
- [x] Claim a T3 developer key; store it in a password manager, since it is shown once
- [ ] Join the developer Telegram and post the questions from `PLAN.md` section 8
- [ ] Follow @terminal3io
- [x] Create the repository, `.gitignore`, `.env.example`, license and secret scanning
- [ ] ~~Register the official starter~~ Dropped: registering Peitho itself proves the same path and saves about 3,000 credits
- [x] Create one organisation and one agent; save both DIDs so reruns do not create duplicates
- [x] Deploy the same-origin `/t3n` proxy with cookie pass-through (built and tested locally; `compose.yaml` runs the app with HTTPS on any Docker host, tried locally 23 Dec; not public yet: Cloudflare quick tunnels returned addresses that do not resolve, 22 Dec 17:55); live on Railway since 23 Dec
- [x] Run handshake and email sign-in in a browser through the proxy, with real attestation checks on (handshake passes in Chromium and WebKit; email code not tried yet); done on the live site 23 Dec
- [ ] Record a fresh user's starting balance, and whether they can call the contract before and after joining the organisation
- [x] Fund the user and make one self-call; new email accounts funded and played on the live site 23 Dec
- [ ] Record credit cost and delay for each step in `docs/measurements.md` (done 23 Dec except `join-room`, `evaluate` and a challenge attempt)

Remaining steps are in `docs/setup.md`.

**Gate G0:** someone else, on their own phone and network, completes sign-in and one call.
**If it fails:** follow the G0 path in `PLAN.md`.

## Phase 1: Contract (Tue 22 Dec, 11:00–18:00)

**Goal:** two DIDs complete a room from the command line.

Status, 22 Dec evening: code complete, tested locally. Changed after review at 23:00: opening a season now ends unfinished attempts from the one before. Registered on testnet as 0.1.0 on 23 Dec. `t3:smoke` finished a full Fair Draw deal there: both sides sealed, two simultaneous evaluations gave one price, and the seals were gone. In that run two checks (agent `seal` and `withdraw`) failed only because the script could not see why the node refused; the script was fixed and those two passed when run again.

- [x] Pure Rust logic: room rules, overlap, rounds, challenge floor
- [x] WIT world with tenant context, logging and key-value store only; no HTTP
- [x] `open-room`, `join-room`, `seal`, `withdraw`, `evaluate`, `status`
- [x] `set-season`, `challenge-start`, `challenge-offer`
- [x] Unit tests for every row in `DOCS.md` section 8 (real simultaneous calls are checked by `t3:smoke` on testnet)
- [x] Error and log review: no numbers, invite secrets or nonces
- [x] Build, validate, register; create the `rooms`, `seals` and `challenge` maps restricted to the contract
- [x] Script: two accounts seal, agent evaluates, seals are gone
- [x] Negative script: agent `seal` refused, outsider `status` refused, same person joining refused
- [x] P1: Fair Draw with property tests

**Gate G1:** both scripts pass on testnet.

## Phase 2: Deal Room (Tue 22 Dec, 18:30–23:30)

**Goal:** the whole flow works on a phone.

Status: ticked items were checked in Chromium and WebKit at 375 px on the mock, not on T3N. Not tried: real email codes, real grants, real phones.

- [x] Landing page: one sentence, one example, two buttons
- [ ] Create room, sign in, seal, share link (testnet 23 Dec through the real pages, with a key instead of an email code: open, seal, withdraw, seal again, answer. The broker ran out of credits before the answer, so the seller's own session asked for it)
- [x] Guest page shows terms before asking for sign-in
- [x] Invite secret stays in the URL fragment and is removed from the address bar after reading
- [x] Grant step in plain words: "Let the broker check for a match. It cannot see your number."
- [x] Waiting, result, no-match, expired and error states
- [x] Withdraw button
- [x] My rooms, the room's end date, a new room with the same terms, and an invite message (checked on the mock, 23 Dec)
- [x] Account page: see and take back the broker's permission (testnet, 23 Dec)
- [x] Delete a chat, or our record of a finished room (checked on the mock)
- [x] Safety and data page: what we keep, for how long, and what we can't protect against
- [ ] (passes on the mock, and on testnet for a call input; a real seal is not tested) Canary test: seal a unique value, then search all logs, the database and outbound requests for it
- [ ] Test on iPhone Safari and Android Chrome

**Gate:** two phones finish a room in under five minutes.

## Phase 3: Agent, proof and challenge (Wed 23 Dec, 07:00–16:00)

Status: code complete. Real model replies checked with Gemini on 23 Dec. One side of a room costs about 510 credits and the broker's part about 700 (estimate), so a deal needs about 1,700; the balance on 23 Dec was 14,812, or about eight deals. Ask Terminal 3 for more.

- [ ] Broker watches ready rooms, evaluates, explains, drafts the follow-up (passes on the mock, also after a broker outage; needs a real agent and LLM key)
- [x] Warning when a chat message looks like a limit
- [ ] Traction page from the activity log and usage reports (counting is tested on sample rows; credits used is not shown: the report we got on 23 Dec has calls, fuel and bytes but no credits, all 0; ask Terminal 3)
- [x] Team and test DID exclusion list
- [x] Sponsorship limits: per DID, per IP, per day, plus a global stop switch (tested; no real transfer yet); real transfers on the live site 23 Dec
- [ ] **Gate G2:** an outside pair completes a real room without help
- [x] Echo and Peitho chats with message and spend caps (tested; real model replies checked outside the page); played on the live site 23 Dec
- [x] Publish the season seed hash before the first attempt (season 1 opened on testnet 23 Dec; the hash is in `docs/seasons.md`, which is not public yet); public on GitHub
- [x] Challenge offer, reveal and share card (passes on the mock, also after a reload); done on the live site 23 Dec with an excluded test account
- [x] "Use this for a real deal" link from every result
- [x] Result as a picture, and chats that survive a reload (checked on the mock)
- [x] Echo's leak rate on the traction page, counted by our server
- [x] Stop switches for credits, chat and challenge that work without a restart

**Gate:** a new user finishes the challenge on mobile, and it appears correctly on the traction page.

## Phase 4: Launch and submit (Wed 23 Dec, 16:00 – Thu 24 Dec, 18:59)

- [x] Publish the launch post and tell the Telegram group; 24 Dec
- [ ] Sit with at least five pairs, live or by message
- [ ] Log every drop-off with a reason (guests can now pick one on the invite page; `npm run feedback` counts them)
- [ ] Feature freeze: Thu 09:00
- [ ] Collect quotes with written permission
- [ ] Export proof and compare it with the traction page
- [x] Record the video: https://youtu.be/ZBoCTY5S0c0, 23 Dec, with test accounts
- [ ] Fresh-clone test of the README (passed on a clean copy, 22 Dec; repeat on the public repository)
- [ ] Search the full git history for secrets
- [x] **Submit by 15:00**; submitted 24 Dec, under review: https://dorahacks.io/build/56175
- [ ] Open every submitted link in a private window

**Gate:** submission confirmed on DoraHacks before 18:59.

## Phase 5: Learn (weeks 1–2)

- [ ] Ten user interviews
- [ ] Reveal the season seed and publish a verifier (code ready: `t3:season` publishes the earlier seeds; `verify-floor` and the page `/verify` check a floor)
- [ ] Fix the largest drop-off
- [x] ~~Turkish version~~ Removed at the owner's request, 23 Dec. It followed the browser language, with a switch in the header; amounts are read as `1.250,50`. Built early at the owner's request, 22 Dec. Not yet read by a second Turkish speaker
- [x] Twelve languages besides English with a picker in the footer, Arabic right to left, and a new look (a contract with the prices blacked out; green only for a deal). Asked for by the owner, 23 Dec. Checked in Chromium at 320 to 1440 px with made-up room data, not on testnet. The translations are machine-made and no native speaker has read them
- [x] Sign-in page, and sign-in before the form when opening a room (links with terms filled in, and invites, still show the terms first). Also fixed: signed-in state survives a reload, terms are shown again before a room is opened, no "join" offer without the invite, the creator is not greeted as the guest, a closed challenge says so before sign-in, a new code can be sent. Checked in Chromium with a stand-in session, 23 Dec; a real email code is still untried
- [x] Second scan, 23 Dec: the price filter for titles and chat now knows the money and number words of all 13 languages (before, "5 mil" or "5万" got through); an invite to a full or expired room says so before sign-in; a sign-in that runs out brings the sign-in form back on every page; Echo leaks written in Arabic or Hindi digits are counted
- [x] Sign-in page redesigned, 23 Dec: form beside what happens to the email and the number, a larger code field, a wait before a new code. Also fixed: "Sign in" in the header returns to the page it was pressed on; a second person can join on the creator's device; a broker failure is no longer shown as "you are not in this room"; a sign-out that didn't reach our server says so; changing account in one tab ends the old account in the others; a limit on codes says how long to wait. Checked in Chromium, 320 to 1440 px, with a stand-in for Terminal 3's client and the broker; a real email code is still untried
- [x] Page layout, 23 Dec: every page uses one grid, title on the left and work on the right, in line with the header and footer (it was a loose centred column). "Check now" sits under the answer, the next step comes before a new room, the challenge's message fields are level, the new-room button is above the list of rooms. 34 screens checked in headless Chromium with stand-in data at 375, 768 and 1440 px, and most of them in five other languages from 320 to 1920 px. A real email code was requested on 23 Dec and the email arrived, in the spam folder. A later code signed in through the real page, in headless Chromium, the same day; the same account then got its 600 credits and opened a room (351 credits spent). This found two faults, now fixed: a new account has no profile on Terminal 3, so it could never receive credits; and the account page failed for an account with no credits. The fixed code has unit tests but has not yet run with a second new account. The email says the code expires in one minute, so the page now says so too
- [x] Live since 23 Dec at https://peitho-production-2b0693a7.up.railway.app (Railway, one container, two users, one disk). Checked there: seven pages in Chromium and WebKit at 375 and 1440 px, an enclave session with a test key, the worker, the daily backup, separate limits for two visitors, and data kept across a deploy. Not yet done there: an email sign-in or a deal
- [x] Fault pass, 23 Dec: old records are deleted hourly by the public server too, not only by the worker, and leave no trace in the database files; a daily backup, seven kept; server and worker can start at the same moment; a request for extra credits is refused at once while `SPONSOR_TOPUP_BASE_UNITS` is 0, instead of a 90-second wait; after an update a browser no longer opens an old page that names missing files; a fault in one page shows a message, not a blank screen; an ended secure session brings the sign-in form back in place (the node's real wording for this is not known, so it is checked with a stand-in only)
- [x] Ready to run, 23 Dec: starting and extra credits switched on in `.env` (600 and 300, 12 new accounts a day), server and worker ran together on testnet, a clean copy installs, tests and builds, submission text and video script are in `docs/submission.md`. No real transfer to a user yet
- [ ] Decide on one segment

## Phase 6: Retain (weeks 3–8)

- [x] Reusable rate link (checked on the mock). The link carries terms only. Each visitor opens their own room and sends the invite back, and the owner seals again each time. "Seal once" was dropped on purpose: repeated checks against one limit reveal it by elimination
- [ ] MCP server release (written and tested; not released)
- [ ] Independent review of the contract

**Gate:** at least 10% of completed-room users return within 30 days.

## Phase 7: Platform (months 3–6)

- [x] API for marketplaces and agent platforms: links, platform keys and signed webhooks, in `docs/api.md` (tests and the mock; no real platform has used it)
- [x] Multi-term deals: price, start date and days of work, one combined answer (contract tests and the mock; built early at the owner's request, 22 Dec)
- [ ] Contract upgrade control by more than one party (checked 22 Dec: no multi-party approval found in the T3 docs or SDK 5.49.0; ask Terminal 3)
- [ ] Production network launch after security and legal review
