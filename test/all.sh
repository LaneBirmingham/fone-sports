#!/bin/sh
# Everything, side by side: rules and physics first, then the real pages. Run `npm run build` before this. ONE=1 runs them one after another, for a busy machine.
cd "$(dirname "$0")/.." || exit 1; mkdir -p test/out; bad=0
go build -o bin/relay ./server || exit 1
VITE_CAST_APP_ID=TESTCAST npx vite build --outDir test/out/dist-cast --emptyOutDir --logLevel error || exit 1 # the page as it is with Google Cast on
VITE_CAST_VIA=dashcast npx vite build --outDir test/out/dist-via --emptyOutDir --logLevel error || exit 1 # and by way of DashCast
batch() { pids=""; for c in "$@"; do n=$(echo "$c" | tr -c "a-z0-9\n" "-"); (sh -c "$c" > "test/out/$n.log" 2>&1 || { echo "FAILED: $c"; tail -5 "test/out/$n.log"; exit 1; }) & if [ -n "$ONE" ]; then wait "$!" || bad=1; else pids="$pids $!"; fi; done; for p in $pids; do wait "$p" || bad=1; done; }
batch "node test/detect.mjs" "node test/late.mjs" "node test/level.mjs" "node test/frames.mjs" "node test/tennis.mjs" "node test/club.mjs" "node test/golf.mjs --check" "node test/cricket.mjs --check balance timing" "node test/cricket.mjs --check catching gone words" "node test/bowling.mjs --check" "node test/crokinole.mjs" "node test/clip.mjs" "go test ./server" "node test/wear.mjs" "node test/costumes.mjs" "node test/howto.mjs bowling 1" "node test/split.mjs tennis 2 60000 end"
batch "node test/howto.mjs cricket 2" "node test/e2e.mjs check" "node test/e2e.mjs golf" "node test/e2e.mjs cricket" "node test/e2e.mjs bowling" "node test/e2e.mjs tennis" "node test/replay.mjs" "node test/link.mjs"
batch "node test/options.mjs guides" "node test/options.mjs turns" "node test/options.mjs gone" "node test/howto.mjs tennis 1" "node test/split.mjs bowling 2 60000 end" "node test/split.mjs tennis 3 20000" "node test/split.mjs bowling 4 30000"
batch "node test/minutes.mjs idle keys" "node test/minutes.mjs asleep" "node test/minutes.mjs away" "node test/minutes.mjs down" "node test/minutes.mjs small" "node test/minutes.mjs full links" "node test/minutes.mjs leave hints"
batch "node test/cast.mjs flow" "node test/cast.mjs fail" "node test/cast.mjs quiet" "node test/cast.mjs empty" "node test/cast.mjs via" "node test/alone.mjs" "node test/flat.mjs"
batch "node test/show.mjs pick" "node test/show.mjs same" "node test/show.mjs play cricket" "node test/show.mjs play bowling" "node test/show.mjs play tennis" "node test/show.mjs play golf" "node test/show.mjs play crokinole"
batch "node test/ends.mjs 4" "node test/tennisshots.mjs 2 idle" "node test/howto.mjs crokinole 2" "node test/e2e.mjs crokinole" "node test/options.mjs crokinole" "node test/howto.mjs golf 2" "node test/options.mjs golf" "node test/split.mjs golf 2 60000 end" "node test/split.mjs golf 3 30000"
batch "node test/motion.mjs lobby cricket" "node test/motion.mjs bowling tennis" "node test/motion.mjs golf crokinole" "LATE=1 node test/motion.mjs cricket tennis" "HZ=60 node test/motion.mjs cricket" # how people move, at 30 a second, with late pictures and at 60
[ $bad = 0 ] && echo "all passed"; exit $bad
