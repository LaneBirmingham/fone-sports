// Scoring against known games, then hundreds of real physics throws to check the averages feel like a decent night out.
import assert from 'assert'; import R from '@dimforge/rapier3d-compat'; import { Bowling, card, curve, running } from '../src/sports/bowling-rules.ts'; import { Detector, Gentle, Path } from '../src/detect.ts'
await R.init({}); const last = (r, f = 10) => card(r, f).at(-1).total
assert.equal(last(Array(12).fill(10)), 300); assert.equal(last(Array(21).fill(5)), 150); assert.equal(last(Array(20).fill(4)), 80); assert.equal(last([10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1]), 167); assert.equal(last(Array(7).fill(10), 5), 150)
assert.deepEqual(card([10, 10], 10).slice(0, 2).map(f => f.total), [null, null]); assert.deepEqual(card([10, 3, 7], 10)[1].marks, ['3', '/']); assert.equal(running([10, 3], 10), 16); assert.deepEqual(card([1, 1, 1, 1, 1, 1, 1, 1, 10, 4, 6], 5).at(-1).marks, ['X', '4', '/'])
let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd())
function run(tag, aim, spread, twist, games = 14, spares = true) {
  const tot = [], st = { strikes: 0, spares: 0, gutters: 0, firsts: 0, first: 0, splits: 0, slow: 0 }; let worst = 0
  for (let k = 0; k < games; k++) {
    let t = 0, n = 0, G, turn = true, phase = '', p0 = 0, i0 = 0; const evs = []; G = new Bowling(R, [{ id: 'a', name: 'a' }], 10, null, e => evs.push(e), 0, rnd)
    while (G.phase !== 'over' && t < 2e6) {
      G.tick(t); if (G.phase !== phase) { worst = Math.max(worst, t - p0); p0 = t; phase = G.phase }
      if (G.phase === 'aim') { let x = aim; if (G.second && spares) { const up = G.pins.filter(p => p.up); x = up.reduce((a, p) => a + p.p[0], 0) / up.length * .95 } G.aim('a', (x + g() * spread - G.x) / .62, t); G.swing('a', ++n, t + 300); G.confirm('a', n, Math.min(1, Math.max(0, .52 + g() * .2)), (G.second ? 0 : twist) + g() * 8) }
      assert(G.ball.p.every(Number.isFinite)); t += 16.7
      if (G.phase === 'show' && t > G.shownAt + 850 && t < G.shownAt + 900) for (const p of G.pins) if (p.up) assert.equal(p.down, G.isDown(p), 'a pin that was knocked over is standing again')
    }
    for (const e of evs) if (e.type === 'result') { st.strikes += e.strike; st.spares += e.spare; st.gutters += e.gutter; st.splits += e.split } st.firsts += evs.filter(e => e.type === 'turn' && !e.second).length; tot.push(card(G.who.rolls, 10).at(-1).total); st.min = +(t / 6e4).toFixed(1); G.free()
  }
  const avg = tot.reduce((a, b) => a + b) / games; console.log(JSON.stringify({ tag, avg: Math.round(avg), low: Math.min(...tot), high: Math.max(...tot), strike: +(st.strikes / st.firsts).toFixed(2), spares: +(st.spares / st.firsts).toFixed(2), gutters: st.gutters, splits: st.splits, minutes: st.min, longestPhase: Math.round(worst) })); return { avg, worst }
}
/** The same turn of the wrist is the same curve, on the first ball and the twentieth, however big or quick the arm swings and whatever came before; a straight one goes straight. */
function wrist() {
  const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]], turn = (x, y, z, d) => { const h = d / 114.59, l = Math.hypot(x, y, z); return [x / l * Math.sin(h), y / l * Math.sin(h), z / l * Math.sin(h), Math.cos(h)] }, ease = k => { k = Math.min(1, Math.max(0, k)); return k * k * k * (10 - 15 * k + 6 * k * k) }
  const path = new Path(); let at = 0; const G = new Bowling(R, [{ id: 'a', name: 'a' }], 10, null, () => {}, 0, rnd); G.phase = 'throw'; let n = 0
  const ball = deg => { const arm = 110 + rnd() * 90, ms = 260 + rnd() * 120, tilt = g() * 5, dir = rnd() * 6.283; for (let t = 0; t < 1300; t += 16 + rnd() * 2) { const a = -60 * ease(t / 450) + (arm + 60) * ease((t - 500) / ms), w = deg * ease((t - 500 - ms / 2 + 150) / 300); path.push(at + t, mul(mul(turn(Math.cos(dir), .03, Math.sin(dir), a), turn(0, 1, 0, tilt)), turn(0, 1, 0, w))) } const d = path.twist(at + 500 + ms / 2); at += 3000; G.n = ++n; G.confirm('a', n, .5, d); assert.equal(G.hook, curve(d)); return G.hook }
  const mean = a => a.reduce((x, y) => x + y) / a.length, out = {}; for (const deg of [60, -60, 80]) { const a = Array.from({ length: 20 }, () => ball(deg)), f = mean(a.slice(0, 5)), l = mean(a.slice(-5)); out[deg] = [Math.min(...a), f, l, Math.max(...a)].map(v => +v.toFixed(2)); assert(a.every(v => v * deg > 0) && Math.max(...a) - Math.min(...a) < .45, `${deg} degrees: ${out[deg]}`); assert(Math.abs(f - l) < .15 && Math.abs(l) > .3, 'it fades: ' + out[deg]); for (let i = 0; i < 5; i++) assert.equal(ball(0), 0, 'straight goes straight, after any number of curves') }
  assert.equal(curve(12), 0); assert.equal(curve(-12), 0); assert(curve(90) === 1 && curve(-90) === -1); console.log('wrist turn to curve: least, first five, last five, most', JSON.stringify(out)); G.free()
}
/** After any practice swing a soft throw is bowled, or called too weak and then the next one goes; never nothing. A hard one is still read as before. */
function soft() {
  const out = {}; for (const [practice, peak] of [[1200, 180], [1200, 250], [1200, 300], [1200, 450], [500, 300], [1200, 1100]]) { const c = out[`${practice}, then ${peak}`] = { bowled: 0, weak: 0, nothing: 0, twice: 0 }
    for (let k = 0; k < 25; k++) { const d = new Detector(), G = new Gentle(), ax = [g(), g(), g()], L = Math.hypot(...ax), bump = x => x <= 0 || x >= 1 ? 0 : 16 * x * x * (1 - x) * (1 - x); let at = 0, was = 0
      const swing = (top, play) => { let hits = 0, weak = 0; const ms = top > 700 ? 300 : 450; for (let t = 0; t < 3200; t += 16.7) { const w = -top * .4 * bump((t - 200) / 480) + top * bump((t - 700) / ms) - top * .3 * bump((t - 750 - ms) / 500), r = w / 57.3, a = Math.hypot(r * r * .4, (r - was) / .0167 * .24) + rnd(); was = r; const v = ax.map(x => x / L * w + g() * 4), e = d.push(at + t, v, a, true); if (e) { G.threw(at + t, v); if (e.type === 'swing') hits++ } else if (play) { const s = G.push(at + t, v, a, true); if (s === 'weak') weak++; else if (s) hits++ } } at += 3200; return [hits, weak] }
      swing(practice, false); let said = false; for (let i = 0; i < 4; i++) { const [h, w] = swing(peak, true); c[h ? 'bowled' : w ? 'weak' : 'nothing']++; if (h > 1) c.twice++; assert(h || !said, 'the limit comes down after "A bit harder"'); said = !h && !!w && peak >= 180 } }
    assert.equal(c.nothing, 0, 'silence: ' + JSON.stringify(out)); assert(c.twice <= 1); if (peak >= 300) assert(c.bowled >= 97, JSON.stringify(out)) }
  console.log('practice, then throw, deg/s', JSON.stringify(out))
}
// each kind of bowler runs in its own process, side by side
const kinds = { mid: ['straight down the middle', 0, .05, 0], new: ['new, all over the place', 0, .16, 0], pocket: ['pocket', .055, .025, 0], hook: ['hook into the pocket', .28, .03, -75], lazy: ['never aims', 0, 0, 0, 14, false] }
if (kinds[process.argv[2]]) { process.send(run(...kinds[process.argv[2]])); process.disconnect() } else {
  wrist(); soft()
  const { fork } = await import('child_process'), r = Object.fromEntries(await Promise.all(Object.keys(kinds).map(k => new Promise((ok, no) => { const c = fork(new URL(import.meta.url).pathname, [k]); let m; c.on('message', x => m = x); c.on('exit', e => m ? ok([k, m]) : no(new Error(k + ' failed ' + e))) }))))
  if (process.argv.includes('--check')) { assert(r.mid.avg > 120 && r.mid.avg < 205); assert(r.new.avg > 100 && r.new.avg < r.mid.avg); assert(r.pocket.avg > r.mid.avg - 15); assert(r.hook.avg > r.pocket.avg - 5, 'a good curve pays'); assert(r.pocket.avg > r.lazy.avg + 15 && r.hook.avg > r.lazy.avg + 15, 'aiming pays'); for (const k in r) assert(r[k].worst < 5500, k) }
}
