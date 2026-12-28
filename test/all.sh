#!/bin/sh
# Everything, side by side: rules and physics first, then the real pages. Run `npm run build` before this.
cd "$(dirname "$0")/.." || exit 1; mkdir -p test/out; bad=0
go build -o bin/relay ./server || exit 1
batch() { pids=""; for c in "$@"; do n=$(echo "$c" | tr -c "a-z0-9\n" "-"); (sh -c "$c" > "test/out/$n.log" 2>&1 || { echo "FAILED: $c"; tail -5 "test/out/$n.log"; exit 1; }) & pids="$pids $!"; done; for p in $pids; do wait "$p" || bad=1; done; }
batch "node test/detect.mjs" "node test/tennis.mjs" "node test/club.mjs" "node test/golf.mjs --check" "node test/cricket.mjs --check balance timing" "node test/cricket.mjs --check catching gone words" "node test/bowling.mjs --check" "node test/crokinole.mjs" "node test/clip.mjs" "go test ./server" "node test/wear.mjs" "node test/howto.mjs bowling 1" "node test/split.mjs tennis 2 60000 end"
batch "node test/howto.mjs cricket 2" "node test/e2e.mjs check" "node test/e2e.mjs golf" "node test/e2e.mjs cricket" "node test/e2e.mjs bowling" "node test/e2e.mjs tennis" "node test/replay.mjs" "node test/link.mjs"
batch "node test/options.mjs guides" "node test/options.mjs turns" "node test/options.mjs gone" "node test/howto.mjs tennis 1" "node test/split.mjs bowling 2 60000 end" "node test/split.mjs tennis 3 20000" "node test/split.mjs bowling 4 30000"
batch "node test/ends.mjs 4" "node test/tennisshots.mjs 2 idle" "node test/howto.mjs crokinole 2" "node test/e2e.mjs crokinole" "node test/options.mjs crokinole" "node test/howto.mjs golf 2" "node test/options.mjs golf" "node test/split.mjs golf 2 60000 end" "node test/split.mjs golf 3 30000"
[ $bad = 0 ] && echo "all passed"; exit $bad
