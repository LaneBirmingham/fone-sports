#!/bin/sh
# types, then a build; says nothing when both are fine
cd "$(dirname "$0")/.." || exit 1; if npx tsc --noEmit 2>/dev/null | grep error; then exit 1; fi; npx vite build > /tmp/fb.log 2>&1 || { grep -i error /tmp/fb.log; exit 1; }
