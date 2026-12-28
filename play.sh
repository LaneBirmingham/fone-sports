#!/bin/sh
# Run Fone Sports on this Mac. Phones reach it over Tailscale with a real certificate, which motion sensors need.
# Nothing is left running or configured once this stops.
set -e
cd "$(dirname "$0")"
PORT=${PORT:-8944}
NAME=$(tailscale status --json 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
IP=$(tailscale ip -4 2>/dev/null)
umask 077; mkdir -p certs
PEM=$(tailscale cert --cert-file - --key-file - "$NAME" 2>/dev/null)
printf '%s\n' "$PEM" | sed -n '/BEGIN CERTIFICATE/,/END CERTIFICATE/p' > certs/cert.pem
printf '%s\n' "$PEM" | sed -n '/BEGIN.*PRIVATE KEY/,/END.*PRIVATE KEY/p' > certs/key.pem
[ -d node_modules ] || npm ci
npm run -s build >/dev/null
go build -o bin/play ./server
rm -rf .play && cp -R dist .play # its own copy, so building and testing never disturbs a game in progress
echo "Big screen:  https://$NAME:$PORT/?as=tv"
exec env HOME_TEST=1 HOST="$IP,127.0.0.1" PORT="$PORT" PUBLIC_URL="https://$NAME:$PORT/" TLS_CERT=certs/cert.pem TLS_KEY=certs/key.pem WEB_ROOT=.play DATA_DIR=. bin/play
