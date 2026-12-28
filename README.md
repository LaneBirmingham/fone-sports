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

Without one there is no Cast button and nothing is loaded from Google.

To try it on a TV first, without registering anything, put `VITE_CAST_VIA=dashcast` in `.env` instead. The Cast button then uses [DashCast](https://github.com/madmod/dashcast), a public page for TVs that goes to the address it is sent. It is somebody else's page, so take the setting out again afterwards. Another phone may have to stop the game on the TV before it can start its own.

Some devices go back to their screen saver after ten minutes without a film. `&hold` after `?cast` plays a tiny silent one; in the trial, open the phone's page with `?hold` and it goes along to the TV, and so does `?fps`.

## How it looks on a TV

With `?cast` a TV device draws the game itself. It starts simpler (720 lines, 30 pictures a second, kept shadows, less grass), finds out within seconds what the device can do, and lets people take turns where a split screen would be too much. `?fps` shows the frame rate, the level and what holds it back; the same goes into the recording once a minute.

Some devices never show what their graphics draw, and don't say so. There are three ways to get the picture on the screen (`src/tv/show.ts`): `direct`, for any computer; `mixed`, where the canvas is kept in the page instead of becoming a layer of its own, which is what `?cast` starts with; and `copy`, where every picture is fetched back and put up by hand, which the page takes by itself when a short test finds that nothing comes out. `?show=direct`, `?show=mixed` and `?show=copy` settle it by hand, and `?fps` says which one is on, what copying costs and how much later it's seen. That delay is taken off every swing.

## Host it

`compose.yaml` runs the page and the relay in one container, behind a proxy such as Caddy that ends HTTPS and passes WebSockets on.

```sh
cp .env.example .env     # then fill it in: address, port, data folder, app ID
docker compose up -d --build
```

- The data folder has to exist and belong to user **10001**. It holds the recordings and is all the container can write to; the oldest go when they pass a size or an age.
- Visitors are limited one by one, by the address the proxy gives in `X-Forwarded-For`. That counts only from `TRUSTED_PROXIES`, so let nothing but the proxy reach the port.
- To update, copy the new source and run the last command again. Open pages find the new server by themselves.
- `node test/public.mjs https://your.address/` plays a game there and compares its files with `dist/`, so build with the same app ID first. `python3 dev/pull_rec.py --host` fetches the recordings, if `REC_KEY` is set.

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
- `src/tv/` draws it all with three.js. Everything is built in code; there are no model files. `level.ts` decides how good a picture the machine can manage, from what `clock.ts` measures, and `show.ts` gets the picture on the screen.
- `server/` is a small Go relay that introduces phones to the screen.

## Licence

[MIT](LICENSE)
