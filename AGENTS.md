# Notes for agents

Read `README.md` first for what lives where. The phone target is **Android only**.

## Code
- Match the dense TypeScript style around you. Files in `src/sports/`, `src/flick.ts` and `src/detect.ts` run directly in Node, so no parameter properties, enums or other syntax that needs compiling.
- Rules know nothing of graphics; views read rules. Everything on screen is built in code, and strength bars share `src/tv/gauge.ts`.
- It should feel like swinging, not like hitting a perfect moment: windows of opportunity, clear guides, forgiving results.
- Phones on the public page are strangers: the server limits and checks what they send.

## Testing
- `sh dev/b.sh` checks types and builds the page. After a change in `server/`, also run `go build -o bin/relay ./server`, or the page tests use the old relay.
- While working run the tests of what you touched; run all of `npm test` once before handing back. On a busy machine `ONE=1 npm test` runs them one by one: slower, but nothing fails for want of time.
- Look at screenshots of anything that shows (`test/ui.mjs`, `test/look.mjs`, `test/howto.mjs`, `test/clipshots.mjs`), measure `test/perf.mjs` after changing what is drawn, and after touching how people move run `test/motion.mjs` and look at a strip or two (`FILM=cricket:bowl`).
- Several agents share the machine: work in your own worktree, set `PORT_SHIFT` (1000, 2000, …) so your tests get ports of their own, stop only processes you started and never kill the relay by name.
- Emulated phones prove the flow, not the feel. Say plainly what no real phone has tried.

## Working
- This repository is public. No addresses, home folders, links to a running game, recordings or anything about a person in files or commit messages.
- One task, one branch. Commits carry only the configured git user: no co-author or "generated with" lines.
