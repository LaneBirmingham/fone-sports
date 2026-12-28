// What does a TV's browser do with the game? Serves a built page to it with one script added ahead of everything, and writes down all it sends back.
//
//   node dev/tvprobe/serve.mjs [dist]
//
// Open the address it prints on the TV and touch nothing for about 80 seconds. The TV says in large letters what it is doing and ends on a summary worth a photo.
// Everything also goes, line by line as it happens, to test/out/tvprobe/<time>.jsonl with the pictures beside it, so a TV that dies half way still leaves what came before.
//
// 1 browser, 2 kinds of WebGL, 3 a triangle, 4 a small three.js scene without and with shadows, 5 sound, 6 the game as ?as=tv&low, 7 the same at 720p without smoothing, 8 the same on an opaque canvas, then the summary.
// ?games= on the first address picks other ones: a comma between games, inside each the game's own switches joined by dots, plus 720 or 540 (lines), noaa (no smoothing), opaque, s28 (seconds). Default: low.s28,low.720.noaa.s12,low.opaque.s12
// ?secs=6 makes every game that short. ?die=webgl2|webgl|lost|lost-late|shaders|throw|throw-shadow|noaa|hidden makes that go wrong on purpose, to see what it looks like.
//
// PORT (8955), HOST (this machine's home network address), OUT, TLS_CERT and TLS_KEY for https. All its addresses are relative, so it also works behind an https proxy.
// The page must come from here either way: a page on https may not report to plain http. No part of the probe page itself needs WebGL.
import http from 'http'; import https from 'https'; import net from 'net'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawn, spawnSync } from 'child_process'; import { fileURLToPath } from 'url'
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..'), dist = path.resolve(process.argv[2] ?? path.join(root, 'dist')), port = +(process.env.PORT ?? 8955), out = path.resolve(process.env.OUT ?? path.join(root, 'test/out/tvprobe')), { TLS_CERT: cert, TLS_KEY: key } = process.env
if (!fs.existsSync(dist + '/index.html')) { console.error(`No index.html in ${dist}. Build the page first: sh dev/b.sh`); process.exit(1) }
const three = path.join(root, 'node_modules/three/build'), homeNet = () => Object.entries(os.networkInterfaces()).sort(([a], [b]) => a.localeCompare(b)).flatMap(([, l]) => l).find(a => a.family === 'IPv4' && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address))?.address
const hosts = (process.env.HOST ?? [homeNet(), '127.0.0.1'].filter(Boolean).join(',')).split(',')
fs.mkdirSync(out, { recursive: true }); const stamp = new Date().toLocaleString('sv').replace(/\D/g, '-'), file = path.join(out, stamp + '.jsonl'), runs = new Map(); let pics = 0

// the game's own relay behind it, so the page finds everything it expects
let relay = 0; const exe = path.join(out, 'relay'), built = spawnSync('go', ['build', '-o', exe, './server'], { cwd: root, encoding: 'utf8' })
if (built.status === 0) { relay = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) }); const env = { ...process.env, HOST: '127.0.0.1', PORT: String(relay), RECORD: '0' }; for (const k of ['TLS_CERT', 'TLS_KEY', 'WEB_ROOT', 'HOME_TEST', 'DATA_DIR']) delete env[k]; const c = spawn(exe, { env, stdio: 'ignore' }); process.on('exit', () => c.kill()); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0)) }
else console.log('The relay could not be built, so the game will complain that it has none:', (built.stderr ?? built.error?.message ?? '').trim().split('\n')[0])

const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', wasm: 'application/wasm', woff2: 'font/woff2', woff: 'font/woff', png: 'image/png', svg: 'image/svg+xml' }
const send = (res, code, body, type = 'text/plain') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body) }
const inside = (dir, p) => { const f = path.resolve(dir, '.' + path.posix.normalize('/' + p)); return f.startsWith(dir + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null }
const give = (res, f) => f ? send(res, 200, fs.readFileSync(f), TYPE[f.split('.').pop()] ?? 'application/octet-stream') : send(res, 404, 'not found')
function line(o) {
  if (typeof o.jpg === 'string' && o.jpg.startsWith('data:image/jpeg;base64,')) { const n = `${stamp}-${String(++pics).padStart(2, '0')}.jpg`; fs.writeFileSync(path.join(out, n), Buffer.from(o.jpg.slice(23), 'base64')); o.jpg = n }
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n'); const r = String(o.run ?? ''); if (!runs.has(r)) runs.set(r, []); const l = runs.get(r); if (l.length < 3000) l.push(o)
  const { run, step, t, k, ...rest } = o; if (r && r !== 'loose') console.log(`${String(((t ?? 0) / 1000).toFixed(1)).padStart(6)}  ${String(step ?? '').padEnd(9)} ${String(k).padEnd(9)} ${JSON.stringify(rest).slice(0, /error|rejected|console|shader$/.test(k) ? 200 : 420)}`)
}
function handle(req, res) {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname) } catch { return send(res, 400, 'bad address') } const q = new URL(req.url, 'http://x').searchParams
  if (p.startsWith('/api/')) { if (!relay) return send(res, 404, 'no relay'); const f = http.request({ port: relay, host: '127.0.0.1', path: req.url, method: req.method, headers: req.headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res) }); f.on('error', () => send(res, 502, 'relay')); return void req.pipe(f) }
  if (p === '/tvprobe/log' && req.method === 'POST') { let b = '', n = 0; req.on('data', d => { n += d.length; if (n < 2e6) b += d; else req.destroy() }); return void req.on('end', () => { try { const l = JSON.parse(b); for (const o of Array.isArray(l) ? l : [l]) if (o && typeof o === 'object') line(o) } catch {} send(res, 204, '') }) }
  if (p === '/tvprobe/run') return send(res, 200, JSON.stringify((runs.get(q.get('run')) ?? [])), TYPE.json)
  if (p === '/tvprobe') { res.writeHead(302, { Location: 'tvprobe/' }); return res.end() }
  if (p === '/tvprobe/') return give(res, path.join(here, 'page.html'))
  if (p.startsWith('/tvprobe/three/')) return give(res, inside(three, p.slice(15)))
  if (p.startsWith('/tvprobe/')) return give(res, /\.js$/.test(p) ? inside(here, p.slice(9)) : null)
  if (p === '/' || p === '/index.html') return send(res, 200, fs.readFileSync(dist + '/index.html', 'utf8').replace(/<head[^>]*>/i, m => m + '<script src="tvprobe/in.js"></script>'), TYPE.html)
  give(res, inside(dist, p))
}
for (const h of hosts) {
  const tls = cert && !/^127\./.test(h), s = tls ? https.createServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(key), ALPNProtocols: ['http/1.1'] }, handle) : http.createServer(handle)
  s.on('upgrade', (req, sock, head) => { if (!relay || !req.url.startsWith('/api/')) return sock.destroy(); const c = net.connect(relay, '127.0.0.1', () => { c.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}\r\n`).join('') + '\r\n'); if (head.length) c.write(head); sock.pipe(c).pipe(sock) }); c.on('error', () => sock.destroy()); sock.on('error', () => c.destroy()) })
  s.on('error', e => { console.error(`${h}:${port}: ${e.message}`); process.exit(1) }); s.listen(port, h, () => console.log(`Open on the TV:  ${tls ? 'https' : 'http'}://${h}:${port}/tvprobe/`))
}
console.log(`Page: ${dist}\nLog:  ${file}`)
