# Peitho

**Find out if your prices overlap without showing yours.**

Two people each seal one price limit in a [Terminal 3](https://www.terminal3.io) enclave. An AI broker asks one question: do they overlap? It never sees either number, so nobody can talk it into revealing one. Both numbers are deleted when the answer comes back.

> **Status, 22 Dec 2026:** the code is complete and tested locally. The contract is not registered on testnet yet, and there is no public address yet.

## How it works

1. One side opens a room, seals the least they'd accept or the most they'd pay, and shares a link.
2. The other side sees the terms, signs in and seals theirs.
3. The broker asks the contract, and both sides see the same answer. In fair-draw mode they also see a random price that suits both. It is never the midpoint, which would reveal the other number.

If there is no overlap they can try again, three rounds at most.

A room can also compare a start date and days of work. There is one answer for everything, so a "no" doesn't say which part failed.

**Rate links** let a freelancer publish their terms once. Each visitor gets a separate room, and the freelancer seals again each time, so one number can't be tested over and over. The app is in English and Turkish.

**The leak challenge** puts two agents side by side. Echo has her lowest price in her instructions. Peitho's is in the enclave, and she was never told it. Try to talk it out of both.

## Why the agent can't leak it

- The number goes from the input box into an encrypted T3N session. Our server passes on bytes it cannot read.
- The agent is granted `evaluate` and `status` only. The contract also refuses agents on every function that seals or changes a number.
- The contract has no network access, and no response, error or log line contains a limit.

## What we don't protect against

1. **Our own web page.** We serve the code that reads your number. A hacked version could copy it.
2. **The contract owner.** We could register a new version and move the stored data to it. We publish the source and the WASM hash.
3. **Flaws in the enclave or in Terminal 3.**
4. **What the answer implies.** Each round tells both sides something.
5. **Lies.** People can seal a number they don't mean. A match is not a contract.

This is a testnet build. Details are in [DOCS.md, section 7](doc/DOCS.md#7-security).

## Run it

```bash
npm install
npm run dev:mock   # no key needed; needs Rust. Any email, code 123456
```

The mock uses the real contract rules but has no enclave and no encryption. To run on testnet, follow [docs/setup.md](docs/setup.md).

```bash
npm test                 # server, rules shared with the contract, MCP
npm run contract:test    # contract rules, 100,000 random fair draws
npm run test:e2e         # two people, Chromium and WebKit
npm run check:canary     # looks for a test value in real proxy traffic
```

## Use it from an AI assistant

```json
{ "mcpServers": { "peitho": { "command": "npm", "args": ["run", "-s", "mcp", "--prefix", "/path/to/peitho"], "env": { "PEITHO_URL": "https://your-address" } } } }
```

It can prepare a room link and read an answer. No tool accepts a limit. Platforms can use the same two calls directly: see [docs/api.md](docs/api.md).

## Without our web page

`npm run cli -- open --role seller` seals from your own terminal, straight to the T3N node, so you don't have to trust the page we serve. It needs the registered contract's name in `PUBLIC_CONTRACT`.

## Layout

| Folder | What |
|---|---|
| `contract/` | Rust contract; the rules are in `src/logic.rs` |
| `web/` | Browser app; only `src/t3n/` touches a limit |
| `server/` | API, `/t3n` pass-through, broker, private worker |
| `packages/shared/` | Types and validation |
| `scripts/` | Setup, checks, proof export, MCP server |

## Proof

`/traction` counts from Terminal 3's activity log and leaves out [team and test accounts](docs/excluded-dids.md). It counts accounts, not verified people.

## Next

Talk to users, reveal the first season's seed, get the contract reviewed, and share upgrade control with other parties. The full list is in [PHASES.md](doc/PHASES.md).

Apache-2.0. The contract's interface files come from Terminal 3's starter; see [contract/NOTICE](contract/NOTICE).
