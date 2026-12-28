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

## Start it on the TV from a phone

With Google Cast the TV opens the page by itself. It needs an app ID from the [Google Cast SDK Developer Console](https://cast.google.com/publish): add a **Custom Receiver** whose address is the page's own with `?cast` on the end, and, until it is published, the serial number of each TV or Chromecast to try it on.

Put the ID in a file called `.env`, which git ignores, and build again:

```sh
echo VITE_CAST_APP_ID=XXXXXXXX > .env
```

Without one there is no Cast button and nothing is loaded from Google. Some devices go back to their screen saver after ten minutes without a film: `?cast&awake` plays a tiny silent one.

## Test it

```sh
npx playwright install chromium
npm run build && npm test      # about six minutes
```

## How it fits together

- `src/phone/` reads the phone's motion and touch, `src/link.ts` carries it (WebRTC, or a WebSocket when that fails).
- `src/detect.ts` and `src/flick.ts` turn motion into swings and flicks.
- `src/sports/` holds each game's rules, with no graphics, so tests run them directly.
- `src/phone/cast.ts` starts the page on a TV and `src/tv/cast.ts` is what differs there.
- `src/tv/` draws it all with three.js. Everything is built in code; there are no model files.
- `server/` is a small Go relay that introduces phones to the screen.

## Licence

[MIT](LICENSE)
