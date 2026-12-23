# Setup

Needs Node 22.13+, Rust with `rustup target add wasm32-wasip2`, and gitleaks. Run `npm install`, then copy `.env.example` to `.env` if it does not exist.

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
4. Copy the printed costs to `measurements.md`. Set `SPONSOR_AMOUNT_BASE_UNITS=600000000`, `SPONSOR_TOPUP_BASE_UNITS=300000000` and `SPONSOR_ENABLED=1`. The first covers one seal; the second lets someone take a number back or play another round. `SPONSOR_DAILY_CAP` limits new accounts a day: at 600 credits each, 12 people use 7,200.
5. Put an [OpenRouter](https://openrouter.ai/keys) key in `LLM_API_KEY` and the models users can pick in `LLM_MODELS`. A Gemini key from Google also works; `.env.example` shows its address. Set the two price lines to the dearest model in the list. Without a key, deal rooms work and both chats are off.
6. Open the challenge: `npm run t3:season -- 1`, then **publish `docs/seasons.md` before anyone plays**. Back up `SEASON_1_SEED`; without it nobody can check the season.
7. Run the two processes: `npm start` and `npm run worker`.
8. Add your own and your team's DIDs to `excluded-dids.md`.

## Host it

On a machine with Docker, ports 80 and 443 open and a domain that points to it, copy the repository and `.env` there and run:

```bash
DOMAIN=peitho.example docker compose up -d --build
docker compose exec web node_modules/.bin/tsx scripts/switch.ts chat off   # npm run switch, inside the container
```

`compose.yaml` starts Caddy (which gets the certificate), the public server and the worker, with one shared disk. Only the worker is given `T3N_API_KEY`. `docs/` is read from the folder, so a new season or excluded account needs no rebuild. Tried on 23 Dec on one Mac with a local certificate and no keys: the server, HTTPS, the T3N pass-through, a clean stop and saved data worked. This compose setup has not run on a public host; the live site uses Railway, below.

**Railway** (how the live site runs since 23 Dec): one service, one volume at `/app/data`, one replica.

```bash
railway up --detach      # from this folder; .gitignore keeps .env out
```

The variables are the ones in `.env.example` that the server and the worker use, plus `RAILWAY_RUN_UID=0`, `HOST=0.0.0.0`, `PORT=8787` and `TRUST_PROXY=real-ip`. Don't upload the test keys or a season's seed. A volume belongs to one service, so `scripts/host.sh` runs both processes in one container as two users, and stops if the public server's user can read the organisation key. That is weaker than two containers. A change to `docs/excluded-dids.md` or `docs/seasons.md` needs a new deploy.

Without compose: use one machine with a persistent disk and HTTPS; `t3_session` is a secure cookie. The `Dockerfile` runs the web server; run the same image with `npx tsx server/src/worker.ts` for the worker, sharing `/app/data`. Give `T3N_API_KEY` to the worker only. Set `TRUST_PROXY=1` if the host sets `X-Forwarded-For`. The image was built and started on 22 Dec with no keys; it has not run on a real host.

Cloudflare quick tunnels failed three times on 22 Dec: they connected, but their DNS names never appeared.

## While it runs

```bash
curl https://your-address/api/health   # worker_seen_secs over about 180: the worker is stuck. broker_out_of_credit true: fund the broker
npm run switch -- sponsor off          # stop switch: sponsor, chat or challenge; on starts it again
npm run feedback                       # where guests stop, and the reasons they gave
npm run backup                         # by hand; the server also makes one a day in data/backups and keeps seven: copies the database to data/backups, without chats or titles
```

## Gate G0

Someone on another phone and network opens the public address, signs in and seals a number.

## Before submitting

`npm run t3:proof` writes the activity log, T3N's signed usage report and the counts to `proof/`. Compare them with `/traction`. The folder is git-ignored because it lists users' DIDs.
