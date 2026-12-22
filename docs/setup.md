# Setup

Needs Node 22.13+, Rust with `rustup target add wasm32-wasip2`, and gitleaks. Run `npm install`, then copy `.env.example` to `.env` if it does not exist.

## Try it without a key

`npm run dev:mock`, then open the address Vite prints. Any email works; the code is `123456`. The contract rules are real. The encryption and the enclave are not.

## Go live on testnet

1. **Test email sign-in first; it is the riskiest assumption.** Run `npm run build && npm start`, open http://localhost:8787/new, continue to the email form and sign in. "Peitho isn't connected to the network yet" or "sponsorship" after that is expected at this point: sign-in worked if **Sign out** appears.
2. Claim a developer key at https://www.terminal3.io/claim-page. It is shown once: save it in a password manager, then put it after `T3N_API_KEY=` in `.env`. Do not paste it into a chat.
3. Create the organisation, agent, contract and maps. This spends about 3,000 credits:

   ```bash
   npm run contract:build
   npm run t3:setup                          # organisation and broker agent
   npm run t3:setup -- --fund=900 --register # 900 credits to the agent; contract and maps
   npm run t3:smoke                          # two test accounts and every refusal; moves 10 more credits
   ```

   Copy `BROKER_API_KEY` from `.env` to the password manager. Each run with `--fund` moves credits again. One deal uses about 700 of the agent's.
4. Copy the printed costs to `measurements.md`. Set `SPONSOR_AMOUNT_BASE_UNITS` to about three times one user's total, and `SPONSOR_ENABLED=1`.
5. Put an [OpenRouter](https://openrouter.ai/keys) key in `LLM_API_KEY` and the models users can pick in `LLM_MODELS`. A Gemini key from Google also works; `.env.example` shows its address. Set the two price lines to the dearest model in the list. Without a key, deal rooms work and both chats are off.
6. Open the challenge: `npm run t3:season -- 1`, then **publish `docs/seasons.md` before anyone plays**. Back up `SEASON_1_SEED`; without it nobody can check the season.
7. Run the two processes: `npm start` and `npm run worker`.
8. Add your own and your team's DIDs to `excluded-dids.md`.

## Host it

Use one machine with a persistent disk and HTTPS; `t3_session` is a secure cookie. The `Dockerfile` runs the web server; run the same image with `npx tsx server/src/worker.ts` for the worker, sharing `/app/data`. Give `T3N_API_KEY` to the worker only. Set `TRUST_PROXY=1` if the host sets `X-Forwarded-For`. The image was built and started on 22 Dec with no keys; it has not run on a real host.

Cloudflare quick tunnels failed three times on 22 Dec: they connected, but their DNS names never appeared.

## Gate G0

Someone on another phone and network opens the public address, signs in and seals a number.

## Before submitting

`npm run t3:proof` writes the activity log, T3N's signed usage report and the counts to `proof/`. Compare them with `/traction`. The folder is git-ignored because it lists users' DIDs.
