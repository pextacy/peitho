#!/bin/sh
# Starts the public server with only the values it may see. The organisation key is never passed on.
set -eu
cd "$(dirname "$0")/.."
set --
for name in PORT HOST DB_PATH TRUST_PROXY PUBLIC_CONTRACT CONTRACT_VERSION BROKER_DID BROKER_API_KEY \
  LLM_API_KEY LLM_BASE_URL LLM_MODELS LLM_DAILY_SPEND_CAP_USD LLM_INPUT_USD_PER_MTOK LLM_OUTPUT_USD_PER_MTOK \
  SPONSOR_ENABLED SPONSOR_IP_DAILY_CAP SPONSOR_DAILY_CAP; do
  value="$(printenv "$name" || sed -n "s/^$name=//p" .env 2>/dev/null | tail -1)"
  [ -z "$value" ] || set -- "$@" "$name=$value"
done
exec env -i PATH="$PATH" HOME="$HOME" "$@" node_modules/.bin/tsx server/src/index.ts
