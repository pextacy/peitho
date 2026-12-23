#!/bin/sh
# The whole app in one container with one disk, for a host such as Railway. Start it as root.
# Two users: the public server can't read the worker's memory or environment, where the organisation key is.
set -eu
cd "$(dirname "$0")/.."
web=1000 worker=1001 shared=1002
data=/app/data
export DB_PATH="$data/peitho.sqlite"
chmod 2770 "$data"
[ -e "$DB_PATH" ] || : > "$DB_PATH"
# SQLite gives its side files the same mode as this one.
chown -R "$web:$shared" "$data"
chmod 660 "$DB_PATH"*
umask 007

# serve.sh passes on only the names it lists, and the organisation key is not one of them.
env -u T3N_API_KEY HOME=/tmp setpriv --reuid=$web --regid=$shared --clear-groups --no-new-privs scripts/serve.sh &
server=$!
stop() { kill -TERM "$server" ${jobs:-} 2>/dev/null || true; wait "$server" || true; exit "${1:-0}"; }
trap 'stop 0' TERM INT
sleep 3 # The server creates the tables first.
# Unset by name: a value on a command line could be read by the other user.
env -u BROKER_API_KEY -u LLM_API_KEY HOME=/tmp setpriv --reuid=$worker --regid=$shared --clear-groups --no-new-privs \
  node_modules/.bin/tsx server/src/worker.ts &
jobs=$!
sleep 2
for p in 1 $$ "$jobs"; do
  if setpriv --reuid=$web --regid=$shared --clear-groups cat "/proc/$p/environ" >/dev/null 2>&1; then
    echo "Refusing to run: the public server's user can read the organisation key"
    stop 1
  fi
done
echo "The public server's user can't read the organisation key"
# If either one ends, end both, and the host starts a fresh container.
while kill -0 "$server" 2>/dev/null && kill -0 "$jobs" 2>/dev/null; do sleep 2 & wait $! || true; done
echo "A process ended; stopping"
stop 1
