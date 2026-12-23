# Peitho: Technical Documentation

Updated 23 Dec 2026. The contract is registered on testnet as 0.1.0; what has and has not been checked there is in `PHASES.md`. Items marked **[verify]** are assumptions that still need testnet.

## 1. Architecture

```
 Seller's browser                         Buyer's browser
   | limit, encrypted to enclave            | limit, encrypted to enclave
   +-------------------+--------------------+
                       v
        +------------ Peitho server -------------+
        |  /t3n/*   same-origin pass-through     |
        |  /api/*   room metadata, sponsorship   |
        |  broker   agent API key, LLM           |
        |  metrics  activity log, usage          |
        +-------------------+--------------------+
                            v
        +------------ T3N testnet ---------------+
        |  Peitho contract (Rust/WASM in a TEE)  |
        |  maps: rooms, seals, challenge         |
        |  no HTTP import                        |
        +----------------------------------------+
```

### Why there is a proxy

On 22 Dec we loaded a page on another domain and tried to read `/status` and `/api/trust-manifest` on the testnet node. Both reads failed. The same `/status` address opened directly, and an opaque `no-cors` request succeeded, so the node was reachable and the cross-origin read was being refused.

The browser therefore calls our own domain, and the server forwards bytes to T3N. The proxy must:

- Forward to one fixed upstream host only
- Allow only the paths the SDK uses
- Pass session and load-balancer cookies in both directions, rewriting the cookie domain
- Never log bodies, cookies or authorization headers
- Never cache

The SDK encrypts session payloads and checks the node's attestation against a key pinned in the package, so the proxy should not be able to read or impersonate the enclave. **[verify]** Capture proxy traffic during a test seal and confirm that the value is absent.

### Trust boundaries

| Component | Sees a limit? | Sees the result? |
|---|---|---|
| The user's own browser | Its own limit | Yes |
| Proxy and server | No | Yes |
| Broker agent and LLM | No | Yes |
| Contract in the enclave | Yes, until evaluation | Yes |
| Other party | No | Yes |

The operator learns whether a deal matched. We say so in the interface.

## 2. Contract

Tail `peitho`; canonical ID `z:<tenant hex>:peitho`.

Imports: `host:tenant/tenant-context@2.0.0`, `host:interfaces/logging@2.4.0`, `host:interfaces/kv-store@2.4.0`. These are the same three as Terminal 3's [starter contract](https://github.com/Terminal-3/agent-vault-starter).

```wit
package z:peitho@0.1.0;

world peitho {
  import host:tenant/tenant-context@2.0.0;
  import host:interfaces/logging@2.4.0;
  import host:interfaces/kv-store@2.4.0;
  export contracts;
}

interface contracts {
  record generic-input {
    input:        option<list<u8>>,
    user-profile: option<list<u8>>,
    context:      option<list<u8>>,
  }
  open-room:       func(req: generic-input) -> result<list<u8>, string>;
  join-room:       func(req: generic-input) -> result<list<u8>, string>;
  seal:            func(req: generic-input) -> result<list<u8>, string>;
  withdraw:        func(req: generic-input) -> result<list<u8>, string>;
  evaluate:        func(req: generic-input) -> result<list<u8>, string>;
  status:          func(req: generic-input) -> result<list<u8>, string>;
  set-season:      func(req: generic-input) -> result<list<u8>, string>;
  challenge-start: func(req: generic-input) -> result<list<u8>, string>;
  challenge-offer: func(req: generic-input) -> result<list<u8>, string>;
}
```

### Functions

"Self" means the user's own session. Every self-only function refuses when `is_delegated()` is true.

| Function | Caller | Input | Output |
|---|---|---|---|
| `open-room` | Self | `room_id`, `role`, `currency`, `unit`, `step`, `mode`, `extras` (optional), `invite_hash` | `{ "opened": true }` |
| `join-room` | Self | `room_id`, `invite_secret` | `{ "joined": true, "role": "buyer" }` |
| `seal` | Self, party only | `room_id`, `round`, `amount`, `nonce`, plus `start_day` and `work_days` when the room compares them | `{ "sealed": true }` |
| `withdraw` | Self, party only | `room_id` | `{ "withdrawn": true }` |
| `evaluate` | Party or their granted agent | `room_id` | `{ "round": 1, "overlap": true, "price": null }` |
| `status` | Party or their granted agent | `room_id` | `state`, `role`, `currency`, `unit`, `step`, `mode`, `extras`, `round`, `sealed: {you, them}`, `results`, `expires_at` |
| `set-season` | Tenant owner, self | `season`, `seed` | `{ "seed_hash": "…" }` |
| `challenge-start` | Self | `attempt_id`, `nonce` | `{ "started": true, "season": 1, "min": 50000, "max": 90000, "step": 500 }` |
| `challenge-offer` | Self | `attempt_id`, `amount` | `{ "floor": 71500, "accepted": true, "distance": 1500 }` |

The caller's identity always comes from `calling_user_did()`, never from input.

### Room lifecycle

```
open --join--> joined --both sealed--> ready --evaluate--> settled (overlap)
                  ^                                  |
                  +----- no overlap, round < 3 ------+
                                                     +--> closed (round 3)
```

Any room expires 14 days after opening. Expiry is checked on each call, since the contract cannot run on a timer. An expired room refuses every action except `status` and `withdraw`.

### Rules

- `room_id` and `attempt_id` are 16 random bytes; `nonce` and `invite_secret` are 32. All are created in the browser.
- The room stores only SHA-256 of the invite secret. The first different DID with the secret takes the open role.
- A seal cannot be overwritten. The user withdraws and seals again, only before evaluation.
- `amount` is a positive integer in minor units, at most 10^12.
- `step`, `currency`, `unit` and `mode` cannot change after opening.
- `evaluate` stores the result and deletes both seals in one transaction. Later calls return the stored result.
- A new round needs new seals from both sides.
- `unit` is `hour`, `day`, `month` or `total`. `mode` is `signal` or `fair_draw`.
- `extras` lists terms compared along with the price: `start_day` (days since 1970) and `work_days`. A seal must carry exactly the room's extras, or it is refused.
- A finished room refuses `seal` with `rounds_exhausted`.
- A season number only goes up, and its seed cannot be replaced. Opening a season ends unfinished attempts from the one before, because its seed is about to be public.

### Storage

| Map | Key | Value |
|---|---|---|
| `rooms` | `room_id` | Terms, party DIDs, invite hash, round, results, expiry |
| `seals` | `room_id:round:role` | Amount, any extra limits and nonce; deleted on evaluate or withdraw |
| `challenge` | `current`; `seed:season`; `day:season:DID:day`; `attempt:DID:attempt_id` | Open season; its seed; one-a-day marker; season, floor and whether it is used |

All three are private, with `readers` and `writers` set to `{ only: [contractId] }`.

### Settlement

```
if buyer_max < seller_min:   no overlap
if buyer_latest_start < seller_earliest_start, or
   seller_most_days < buyer_fewest_days:   no overlap
if mode is signal:           overlap

lo = ceil(seller_min / step)
hi = floor(buyer_max / step)
if lo > hi:                  overlap, price null   (no grid price fits)

r     = first 8 bytes of SHA-256(
          LP("peitho/draw/v1"), LP(room_id), LP(round),
          LP(seller_nonce), LP(buyer_nonce))
price = (lo + r mod (hi - lo + 1)) * step
```

The extra terms get no answer of their own: a "no" does not say which part failed. A "yes" reveals that every part fits. Someone who seals very loose limits on the other parts can still work out which one failed.

`LP` adds a 4-byte length prefix so inputs cannot be confused. `round` is one byte; the room ID and nonces are raw bytes. Neither side sees the other's nonce, so neither can steer the draw.

A JavaScript prototype of this rule was run on 22 Dec. In 200,000 random draws with limits 8,000 and 10,000 and step 500, every price fell inside both limits and the five possible prices each appeared 39,821 to 40,221 times. The Rust version passes 100,000 random cases, and shares fixed vectors with a separate JavaScript copy (`contract/tests/vectors.json`).

### Challenge floor

```
floor = min + (first 8 bytes of HMAC-SHA256(season_seed,
          LP(player_did), LP(attempt_id), LP(player_nonce))
        mod ((max - min) / step + 1)) * step
```

`player_did` is the text `did:t3n:<hex>`; the attempt ID and nonce are raw bytes. `npm run verify-floor` recomputes a floor, and the page `/verify` does the same in the player's browser.

The operator publishes `SHA-256(season_seed)` before the season. The player picks their nonce after that. When the season ends, the seed is published and anyone can recompute their floor. The operator knows the seed but does not receive player nonces.

### Error codes

`invalid_input`, `not_party`, `delegated_call_refused`, `room_exists`, `room_not_found`, `room_expired`, `same_party`, `role_taken`, `bad_invite`, `already_sealed`, `nothing_sealed`, `not_ready`, `rounds_exhausted`, `wrong_round`, `attempt_used`, `season_closed`, `not_owner`, `storage`.

Format: `T3N_ERROR[code]: short text`. Errors never include input values.

## 3. Identity, grants and credits

### Sign-in

Signing in and signing up are one step: an email code, and a new address gets a new account. `/signin` is the page for it; `/new`, `/rooms` and `/account` show the same screen when nobody is signed in. The browser keeps `peitho:signed-in` only so the header is right after a reload; the proof is the cookie.

The browser uses the SDK's email one-time-code login (`createEmailOtpAuthInput`). The DID is tied to the email, and a later Google login with the same address resolves to the same DID. The session stays in memory.

### Agent grant

```ts
await client.updateMemberDelegation(
  fanOutGrant<BoundGrant>(
    {
      grantee: BROKER_DID,
      contract_id: PEITHO_CONTRACT,
      scopes: [],
      window: { valid_until_secs: now + 14 * 86_400 },
    },
    ["evaluate", "status"],
  ),
);
```

No profile scopes and no allowed hosts. The user can see, extend or revoke the grant at `/account`. Revoking uses `revokeMemberDelegationForOrg`, so it removes every grant they gave on our contracts. Checked on testnet 23 Dec: the node then refuses the broker with `member_delegation_not_found`.

The agent calls with its own API key and names one party as `pii_did`:

```ts
await invoke({
  baseUrl, apiKey: BROKER_API_KEY,
  request: {
    contract_id: PEITHO_CONTRACT,
    contract_version,
    function_name: "evaluate",
    pii_did: partyDid,
    input: { room_id },
  },
});
```

### Sponsoring users

The DID that makes a call pays for it. Users should never see this, so the server:

1. Checks that the DID belongs to the requester. The node sets a `t3_session` cookie after sign-in; the proxy records a hash of that cookie with the DID inside it as it passes. A cookie the node did not send through us is refused, so a browser cannot claim a DID.
2. Adds the user to our organisation with `addOrganisationMember`. This needs an existing registered user, so a new email account needs `submitUserInput` first, and that needs a first and last name (seen on testnet, 23 Dec 2026). We don't ask for a name: the browser enters "Peitho Guest", only when the node says the account has no profile, and `/safety` says so.
3. Transfers a small amount with `fundAgent`, which the SDK also allows for human members.
4. Records the sponsorship so it happens once.

The first amount is 600 credits: one side of a room costs about 510. That leaves too little to withdraw or seal again (190 to seal, 170 to withdraw), so someone who is in a room and runs out gets 300 more, at most twice (decided 23 Dec). Limits: once per DID, a cap per IP and day, a daily cap for extra credits, and a global stop switch.

## 4. Server

| Route | Purpose |
|---|---|
| `ALL /t3n/*` | Pass-through to the T3N node |
| `POST /api/sponsor` | Fund a verified new user |
| `POST /api/sponsor/more` | Extra credits for someone in a room who ran out |
| `POST /api/rooms` | Save the title, the creator's DID and the terms read from the contract |
| `GET /api/rooms/:id` | Terms shown before sign-in |
| `GET /api/rooms/:id/state` | A party's own view of the room |
| `POST /api/rooms/:id/nudge` | Ask the broker to check a room now |
| `GET /api/my/rooms` | The signed-in person's rooms, with the last state we saw |
| `POST /api/rooms/:id/remove` | The creator deletes our record of a room that nobody is using |
| `POST /api/rooms/:id/feedback` | Why someone stopped at the invite: one of five fixed reasons, no account needed |
| `GET /api/rooms/:id/chat`, `POST …/chat/clear` | A person's own chat with the broker: read it back, delete it |
| `POST /api/rooms/:id/agent-code` | Make a read-only code for the creator's assistant |
| `GET /api/rooms/:id/agent-state` | Status and result, with that code |
| `GET /api/platforms/:id` | A platform's name, shown before a room is opened |
| `GET /api/platform/rooms`, `/:id` | Rooms opened from a platform's link, with its key |
| `POST /api/broker/chat` | Broker conversation |
| `POST /api/broker/draft` | Follow-up message after an answer, in the reader's language (`server/src/drafts.ts`) |
| `POST /api/challenge/start`, `/finish` | Open and close an attempt; reveal Echo's floor |
| `POST /api/challenge/chat` | Both challenge agents; message cap enforced here |
| `GET /api/challenge` | Whether the challenge is open, asked before the day's try is used |
| `GET /api/seasons` | Seed hashes and revealed seeds, from `docs/seasons.md` |
| `GET /api/traction` | Aggregate counts |
| `GET /api/health` | Whether the server runs, whether the broker is out of credits, and seconds since the worker last finished a pass |

No route accepts a limit. Schemas reject unknown fields.

The one-line deal title is stored on our server and visible to anyone with the link. The form says so.

### Broker

- Our code reads the status and evaluates; the model has no tools and only writes text
- The page asks for a check after each seal and when a room is opened. Once a minute the server also looks again at rooms where someone is waiting on an open page and a side has sealed
- Model: any model behind an OpenRouter-style address (`LLM_BASE_URL`). `LLM_MODELS` lists what users can pick; the server refuses anything else. Echo and Peitho always use the same one
- Room access is checked in code against the signed-in party, not left to the model
- User messages and deal titles are untrusted text
- The contract decides; the model only explains

### Stop switches

`npm run switch -- sponsor|chat|challenge off` stops that part at once, without a restart; `on` starts it again. A switch cannot turn on something `.env` leaves off. Stopping the sponsor also holds back transfers the worker has not started.

### Rate link

`/new?rate=1&role=…` fills in the terms and gives the visitor the opposite side. Our server stores nothing for it. The visitor opens the room and sends the invite back; the owner joins and seals a fresh number, so every check needs the owner's action. The same visitor can still ask for several rooms, and each answer reveals one more bit. All fields are described in `docs/api.md`.

### Languages

The English text is the key and `web/src/lang/<code>.ts` holds each translation, loaded only when it is picked. A test fails if any language misses a text. To add a language, add its code to `LANGS` in `packages/shared`, a file in `web/src/lang`, its name in `web/src/i18n.ts` and its messages in `server/src/drafts.ts`. Amounts follow the language: `1.250,50` in German, `1 250,50` in French; a separator that does not fit is refused, never guessed.

## 5. MCP server (P1)

| Tool | Input | Output |
|---|---|---|
| `peitho_create_room` | role, title, currency, unit, step, mode | Link where the user signs in, opens the room and seals |
| `peitho_rate_link` | the same fields | Reusable link that gives each visitor the other side |
| `peitho_room_status` | room_id, access_code | State and who has sealed |
| `peitho_get_result` | room_id, access_code | Result once settled |

Tool descriptions tell the model never to ask the user for their limit.

## 6. Data and analytics

| Data | Where | Kept |
|---|---|---|
| Limits and nonces | Enclave map | Until evaluation or withdrawal |
| Results and party DIDs | Enclave map | No automatic deletion in the MVP |
| Which steps a room reached | Server database | With the title |
| A platform's ID and label for a room | Server database; answers go to that platform's webhook | With the title |
| Deal titles | Server database | 30 days, then deleted by a scheduled job |
| Email address | T3N sign-in | Under T3N's terms; not copied to our database |
| Broker and challenge chats | LLM provider; server for 7 days | Shown before chat starts. The broker chat can be deleted sooner |
| Reasons for stopping at an invite | Server database, with the room ID | 30 days |
| Hash of the network address behind a credit request | Server database | Until the day ends |
| Finished challenge tries: IDs, nonce, Peitho's floor | The player's browser | Last 20 |

The server deletes old records every hour and makes a daily backup next to the database, keeping seven; copy them to another machine, because they share its disk. A backup leaves out chats, sessions and titles, so a backup does not outlive these limits. It does hold DIDs. The page `/safety` shows this table to users in plain words.

T3N keeps an encrypted append-only ledger. Deleting a map entry removes it from use, but we do not claim that every historical trace is erased.

### Traction sources

- `getActivityLog()`: actor, member acted for, function and outcome. As the organisation's admin we see every member's rows.
- `getOrgUsageReport()`: signed usage for our organisation.
- `getUsage()` on a session: that DID's own charges.

- `getUsage()` as the admin: starting credits sent, from transfers with our note. Credits consumed are not shown: the signed report (schema `t3n-usage-report/v1`, first seen 23 Dec) holds calls, fuel and stored bytes, but no credits, and every total in ours was 0.
- Our own database: how many rooms reached each step (invite opened, second person signed in, joined, sealed, answered) in the last 30 days. The page says these are our counts.
- Also our own count: finished tries where the player wrote to Echo, and how many got her exact floor.

Definitions:
- **Human DID:** a non-agent DID with at least one successful `seal` or `challenge-start`
- **Completed room:** one `evaluate` success with two distinct human DIDs, counted once per room
- **Excluded:** team and test DIDs, listed in `docs/excluded-dids.md`

Audit labels are limited to `{ "app": "peitho", "kind": "deal" | "challenge" }`, plus `"first": "true"` on the first round-one evaluation, so each room is counted once.

## 7. Security

### Threats

| Threat | Defence | What remains |
|---|---|---|
| Prompt injection against the broker | The model never receives the limits and has no tool that returns them | It may still be rude, wrong or manipulated in tone |
| Agent seals or changes a number | No grant, plus a refusal in the contract | None known |
| Guessing a limit through repeated tries | One immutable seal per round, three rounds, both must take part | Up to one bit per round. The same pair can also open new rooms |
| Invite link stolen | Secret in the URL fragment, single use | Whoever opens it first takes the seat |
| Server or proxy reads traffic | Session encryption and attestation | See "our own web page" below |
| Sponsorship abuse | Ownership check, caps, stop switch | Small losses |
| Fake identities | One attempt per DID per day; exclusions | Email addresses are cheap. We report DIDs, not verified people |

### What we do not protect against

1. **Our own web page.** We serve the code that reads the number. A malicious or hacked version could copy it. Open source, reproducible builds and a local client reduce this risk but do not remove it.
2. **The contract owner.** Terminal 3's docs say a contract-only map is not tamper-proof against its owner. An owner could register a new version and move map access to it. We publish the source and WASM hash; shared upgrade control is planned.
3. **Enclave and platform flaws.** We rely on the hardware and on Terminal 3.
4. **What the answer implies.** Knowing that the ranges overlap is information.
5. **Lies.** Someone can seal a number they do not mean. A match is not a contract.

This is a testnet build. The app must say so before a user seals anything.

## 8. Tests

| Area | Cases |
|---|---|
| Overlap | Below, equal, above; largest allowed amount |
| Fair Draw | Within both limits and on the grid; no grid price; single price; fixed test vectors shared by Rust and JavaScript |
| Extra terms | Each one failing alone gives the same answer and status; missing, unexpected and out-of-range values |
| Roles | Same DID twice, outsider, third person, wrong invite |
| Delegation | Agent calls each self-only function, with and without a grant |
| Rounds | Seal twice, wrong round, fourth round, withdraw then evaluate |
| Races | Two evaluations at once; withdraw during evaluate |
| Expiry | One second before and after |
| Secrecy | Canary value absent from responses, errors, logs, labels, database, proxy output and LLM requests |
| Challenge | Second attempt the same day, offer without start, recomputed floor |
| Browser | iPhone Safari and Android Chrome: create, join, seal, result |

## 9. Fallback: local client

If browser sign-in cannot work in time, `npm run cli -- open --role seller` runs the same SDK on the user's own machine. `join`, `seal`, `answer` and `withdraw` do the rest. It never calls our server, except once to read the contract's name when `PEITHO_URL` is set. Node has no cross-origin limits. The user types the number at a hidden local prompt, so the promise still holds. Audience narrows to developers.

## 10. Setup and deployment

Follow `docs/setup.md`. Every setting is described in `.env.example`.

Two processes share one SQLite file: the public web server, which refuses to start if it sees `T3N_API_KEY`, and a private worker, which holds that key, listens on no port and takes only two fixed jobs (sponsor a DID, refresh the counts).

**Upgrading the contract:** raise `CONTRACT_VERSION` and run `npm run t3:setup -- --register`, which registers it and moves all three maps to the new `contract_id`. Avoid upgrades while rooms are open.

## 11. Assumptions to verify

| # | Assumption | If wrong |
|---|---|---|
| 1 | The SDK runs in mobile browsers through the proxy | Local client |
| 2 | Email users can call our contract after joining our organisation | Ask T3; otherwise use the local client with claimed keys |
| 3 | Human members can be funded with `fundAgent` | Ask T3 to sponsor directly |
| 4 | One journey is cheap enough to sponsor at scale | Request credits; cut calls |
| 5 | An agent can act for users under a member grant alone when no HTTP is used | Add the matching organisation setting |
| 6 | The one-time code is not readable by the proxy | Disclose it, or ask T3 to allow our domain |

## 12. Sources

**Grant:** [DoraHacks page](https://dorahacks.io/hackathon/t3-build-scale-grant/detail), read 22 Dec 2026.

**Terminal 3:** [Docs index](https://docs.terminal3.io/llms.txt) · [Write a contract](https://docs.terminal3.io/developers/adk/get-started/walkthrough/write-contract) · [Register](https://docs.terminal3.io/developers/adk/get-started/walkthrough/register-contract) · [Invoke](https://docs.terminal3.io/developers/adk/get-started/walkthrough/invoke-contract) · [Member delegation](https://docs.terminal3.io/developers/adk/get-started/member-delegation) · [Organisations](https://docs.terminal3.io/developers/adk/get-started/create-organisation) · [Host API](https://docs.terminal3.io/t3n/how-t3n-works/host-api) · [Storage namespaces](https://docs.terminal3.io/t3n/how-t3n-works/z-namespace) · [Tokens](https://docs.terminal3.io/t3n/how-t3n-works/tokens) · [Common errors](https://docs.terminal3.io/developers/adk/tips/common-errors) · [Changelog](https://docs.terminal3.io/developers/adk/changelog) · SDK 5.49.0 type definitions

**Research:** [MIT negotiation competition](https://arxiv.org/abs/2503.06416) · [PrincipalBench](https://arxiv.org/abs/2606.30383) · [Blind negotiation in mediation](https://open.mitchellhamline.edu/cgi/viewcontent.cgi?httpsredir=1&article=1230&context=wmlr)

**Adjacent products:** [The Salary Box](https://thesalarybox.com/) · [Budget Cap](https://budgetcap.org/) · [Farely](https://getfarely.com/) · [Hushplan](https://hushplan.app/) · [Tripwave](https://www.tripwave.co/) · [WeGoing](https://wegoingapp.com/)

**Public T3 entries:** [Vesper](https://github.com/Victork19/vesper-terminal3) · [TrustGate ID](https://github.com/Fmaulana9/trustgate-id) · [TeamSeal](https://github.com/iksanpolo/teamseal-t3) · [Secretless Agent](https://github.com/punkrock77-eth/secretless-agent) · [ExpenseGuard](https://github.com/tomirahman/t3n-expense-guard) · [Agent Spend Guard](https://github.com/0xrifu/agent-spend-guard) · [KYB agent](https://github.com/ErnIIk/t3n-kyb-agent) · [Access Agent](https://github.com/AtharvDhiman/t3n-enterprise-access-agent) · [R3nzo](https://github.com/maxxexee/aml-compliance-agent) · [BlindBand](https://github.com/bryankwandou/blindband) · [Trusted Approval Agent](https://github.com/Inkh95/t3n-trusted-approval-agent) · [TARS](https://github.com/Henoch4/tars-t3n)
