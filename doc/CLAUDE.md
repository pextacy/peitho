# CLAUDE.md

Instructions for coding agents working on Peitho.

> Claude Code loads `CLAUDE.md` from the project root at startup. Copy this file there, or import it from a root `CLAUDE.md` with `@mdocs/CLAUDE.md`.

## Project

Peitho lets two parties each seal one private price limit in a Terminal 3 enclave. A broker agent asks whether they overlap and never sees the numbers. Built for the Terminal 3 Build+Scale grant, **due 24 Dec 2026, 15:59 UTC**.

Read before working:
- `mdocs/PHASES.md`: what to do now
- `mdocs/DOCS.md`: architecture, contract interface, security
- `mdocs/PRD.md`: what and why
- `mdocs/PLAN.md`: schedule, gates, cut order

## Rules that must never break

1. **A limit never touches our server.** Not in an API body, URL, log, database, analytics event, error report or LLM message. It goes from the browser input to the encrypted T3N session.
2. **The agent never gets `seal` or `withdraw`.** Do not grant them, and keep the contract's `is_delegated()` refusal too.
3. **The contract imports no HTTP interface.**
4. **Never return, log or label a limit, nonce, invite secret or season seed.** This includes error text and the `custom` field.
5. **Never use `unsafe_trust_server`**.
6. **Never compute a midpoint price.** It reveals the other side's limit.
7. **Never create fake traction.** No scripted DIDs or call loops against the live contract. Test DIDs go in the exclusion list.
8. **Never commit secrets.** T3 keys and agent keys are shown once; ask the user to store them.

If a task seems to need one of these broken, stop and ask.

## Stack

| Part | Choice |
|---|---|
| Contract | Rust 2021, `wit-bindgen` 0.49, target `wasm32-wasip2` |
| T3 SDK | `@terminal3/t3n-sdk`, pinned to 5.49.0 |
| Server | Node 22, TypeScript strict, Hono, SQLite |
| Web | Vite, React, TypeScript strict |
| Tests | `cargo test`, Vitest, Playwright |

## Layout

```
contract/        Rust contract
  src/logic.rs     pure rules, no host calls
  src/lib.rs       host bindings and exports
  tests/logic.rs
  wit/
server/          API, /t3n proxy, broker agent, metrics
web/             Browser app
  src/t3n/         the only code that touches a limit
packages/shared/ Public types and validation; no limit type
scripts/         Setup and testnet checks
mdocs/
docs/            Measurements and proof
```

## Commands

`dev` uses the real testnet through the proxy.

```bash
npm run dev               # web and server, testnet
npm test                  # server, shared rules, MCP
npm run typecheck
npm run contract:test
npm run contract:build    # cargo build --release --target wasm32-wasip2
npm run worker            # sponsorship and traction; the only service with T3N_API_KEY
npm run t3:setup          # org and agent; --fund and --register spend credits
npm run t3:smoke          # two-party flow and refusals on testnet, test DIDs
npm run t3:deal           # a whole deal through the real pages; about 900 credits plus the broker's
npm run t3:season -- 1    # open a challenge season, record its seed hash
npm run t3:proof          # activity log and signed usage report to proof/
npm run t3:fund -- <did>  # add a tester to the organisation and fund them
npm run check:canary      # searches proxy traffic and logs for a test value
npm run check:browser     # Chromium and WebKit against testnet
npm run check:secrets
npm run cli -- open --role seller   # local client, no web page
npm run platform -- list  # platform keys: add, list, remove
npm run switch -- chat off  # stop or start sponsor, chat or challenge while live
npm run feedback          # where guests stop, and why
npm run backup            # database copy without chats, sessions or titles
npm run mcp               # MCP server; PEITHO_URL sets the app address
```

## Terminal 3 facts that cause bugs

Checked 22 Dec 2026 against the docs and SDK 5.49.0 types.

- **Browser calls to the testnet node fail cross-origin.** Use our `/t3n` proxy and pass cookies through, because sessions are tied to one node.
- The node returns contract and node **error text unencrypted**, so our proxy can read it. An error must never contain a limit.
- The `t3_session` cookie contains the user's DID in readable form. Never log cookies.
- In the browser use `fetchTrustedManifest`, not `resolveTrustAnchor`, which can fall back to an unchecked server.
- `Did` is an object. Use `.value`.
- Hex-encode `tenant_did()` before building a map name.
- Pass `baseUrl` to `TenantClient`.
- Set map `readers` explicitly, or the contract cannot read its own map.
- Registering a new version creates a **new `contract_id`**. Update every map's access list, or reads fail.
- A version can only go up.
- One grant row covers one function. Use `fanOutGrant`, and `updateMemberDelegation` to merge. The raw update call replaces everything.
- `"*"` as a grant's contract does not cover our own contract. Name it exactly.
- `createOrganisation` is not idempotent. Save the DID.
- New agents and organisations start with zero credit. 1 credit = 1,000,000 base units.
- `invoke()` returns a bare 403 for both a missing grant and an empty balance. Check both.
- The docs say a failed contract call still costs credits. A `status` refused by our contract cost 0 on 23 Dec 2026.
- Calls cost about 10 credits plus 60 for each storage operation: `status` 70, `open-room` 130, `seal` 190, a grant 190. One side of a room needs about 510.
- The node removes our `T3N_ERROR[code]` marker from the text and sends `reason: "contract:<code>"`. Use `errorCode(e)`, never the message.
- A refusal for want of credits has `reason: "insufficient_credit"`; an agent without a grant gets `member_delegation_not_found` in the error text.
- A key-based DID without a verified email cannot join an organisation or be funded. Use an organisation agent as a test party.
- A new email account has no profile, so `addOrganisationMember` says "does not exist" until `submitUserInput` has run with `first_name` and `last_name`. An empty profile is refused.
- Reading your own grants (`getMemberDelegation`) costs 10 credits, so it fails for an account with none.
- An emailed sign-in code expires in one minute.
- The top-level `custom` field in a response is removed and stored as audit labels.
- A caller in more than one organisation cannot read the activity log. Keep the admin in exactly one.
- Page the activity log until `next_seq` is `null`; short pages are normal.
- Do not import `outbox`, `time` or `ap2/mandate`. Use `cluster_timestamp_secs()` for time.
- Function names with hyphens in WIT become underscores in Rust.
- Older examples use `getAgentAuth` or `functions: []` in grants. Both were removed.

Current docs: https://docs.terminal3.io/llms.txt. If the docs and this file disagree, trust the docs and update this file.

## Conventions

- Money is an integer in minor units, plus an ISO 4217 currency. Never use floats.
- Keep rules in `logic.rs` with no host calls, so they run under plain `cargo test`.
- No `unwrap`, `expect` or unchecked indexing in contract code. Return an error code.
- Contract errors use `T3N_ERROR[code]: short text`. Codes are listed in `DOCS.md`.
- Validate input on both sides and reject unknown fields.
- In the browser, keep the limit in one component, clear it after sealing, and never put it in global state or storage.
- Interface copy: say "sealed" and "the agent cannot see your number". Do not say "unhackable", "zero-knowledge", "anonymous" or "guaranteed".

## Definition of done

- [ ] Tests cover success and refusal
- [ ] Type check and lint pass
- [ ] Canary check passes if the seal path changed
- [ ] Works at 375 px width
- [ ] Verified on testnet if the contract or SDK code changed
- [ ] `PHASES.md` updated

## Working style

- Follow the current phase. Do not build later items early.
- Choose the smaller change. The deadline is close.
- Say plainly when something is mocked, untested or failing.
- Ask before registering a contract version, spending credits in bulk, deleting an agent or posting publicly.
