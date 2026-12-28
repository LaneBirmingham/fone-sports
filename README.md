# Fone Sports

Backyard sports on the big screen, with phones as the bat, ball, club and racket. Open the page on a PC or TV, scan the code with an Android phone and swing. Nothing to install.

Five games: backyard cricket, bowling, tennis, backyard golf and crate crokinole.

## Run it

You need Node, Go and, for real phones, [Tailscale](https://tailscale.com) with HTTPS certificates on: browsers only share motion with pages served over HTTPS.

```sh
npm ci
./play.sh        # builds, then prints the address to open on the big screen
```

`play.sh` keeps each game's swings and touches in `recordings/` on your machine, to tune the feel from. Hosted another way, the server records when `DATA_DIR` is set; `RECORD=0` turns that off.

## Test it

```sh
npx playwright install chromium
npm run build && npm test      # about four minutes
```

## How it fits together

- `src/phone/` reads the phone's motion and touch, `src/link.ts` carries it (WebRTC, or a WebSocket when that fails).
- `src/detect.ts` and `src/flick.ts` turn motion into swings and flicks.
- `src/sports/` holds each game's rules, with no graphics, so tests run them directly.
- `src/tv/` draws it all with three.js. Everything is built in code; there are no model files.
- `server/` is a small Go relay that introduces phones to the screen.

## Licence

[MIT](LICENSE)
