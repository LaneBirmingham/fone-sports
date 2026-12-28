#!/bin/sh
# types, then a build; says nothing when both are fine
cd "$(dirname "$0")/.." || exit 1; if npx tsc --noEmit 2>/dev/null | grep error; then exit 1; fi; mkdir -p test/out; npx vite build > test/out/build.log 2>&1 || { grep -i error test/out/build.log; exit 1; }
