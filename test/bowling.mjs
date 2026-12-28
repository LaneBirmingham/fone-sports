// Scoring against known games, then hundreds of real physics throws to check the averages feel like a decent night out.
import assert from 'assert'; import R from '@dimforge/rapier3d-compat'; import { Bowling, card, running } from '../src/sports/bowling-rules.ts'
await R.init({}); const last = (r, f = 10) => card(r, f).at(-1).total
assert.equal(last(Array(12).fill(10)), 300); assert.equal(last(Array(21).fill(5)), 150); assert.equal(last(Array(20).fill(4)), 80); assert.equal(last([10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1]), 167); assert.equal(last(Array(7).fill(10), 5), 150)
assert.deepEqual(card([10, 10], 10).slice(0, 2).map(f => f.total), [null, null]); assert.deepEqual(card([10, 3, 7], 10)[1].marks, ['3', '/']); assert.equal(running([10, 3], 10), 16); assert.deepEqual(card([1, 1, 1, 1, 1, 1, 1, 1, 10, 4, 6], 5).at(-1).marks, ['X', '4', '/'])
let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd())
function run(tag, aim, spread, twist, games = 12) {
  const tot = [], st = { strikes: 0, spares: 0, gutters: 0, firsts: 0, first: 0, splits: 0, slow: 0 }; let worst = 0
  for (let k = 0; k < games; k++) {
    let t = 0, n = 0, G, turn = true, phase = '', p0 = 0, i0 = 0; const evs = []; G = new Bowling(R, [{ id: 'a', name: 'a' }], 10, null, e => evs.push(e), 0, rnd)
    while (G.phase !== 'over' && t < 2e6) {
      G.tick(t); if (G.phase !== phase) { worst = Math.max(worst, t - p0); p0 = t; phase = G.phase }
      if (G.phase === 'aim') { let x = aim; if (G.second) { const up = G.pins.filter(p => p.up); x = up.reduce((a, p) => a + p.p[0], 0) / up.length * .95 } G.aim('a', (x + g() * spread - G.x) / .62, t); G.swing('a', ++n, t + 300); G.confirm('a', n, Math.min(1, Math.max(0, .52 + g() * .2)), twist + g() * 8) }
      assert(G.ball.p.every(Number.isFinite)); t += 16.7
      if (G.phase === 'show' && t > G.shownAt + 850 && t < G.shownAt + 900) for (const p of G.pins) if (p.up) assert.equal(p.down, G.isDown(p), 'a pin that was knocked over is standing again')
    }
    for (const e of evs) if (e.type === 'result') { st.strikes += e.strike; st.spares += e.spare; st.gutters += e.gutter; st.splits += e.split } st.firsts += evs.filter(e => e.type === 'turn' && !e.second).length; tot.push(card(G.who.rolls, 10).at(-1).total); st.min = +(t / 6e4).toFixed(1); G.free()
  }
  const avg = tot.reduce((a, b) => a + b) / games; console.log(JSON.stringify({ tag, avg: Math.round(avg), low: Math.min(...tot), high: Math.max(...tot), strike: +(st.strikes / st.firsts).toFixed(2), spares: +(st.spares / st.firsts).toFixed(2), gutters: st.gutters, splits: st.splits, minutes: st.min, longestPhase: Math.round(worst) })); return { avg, worst }
}
// each kind of bowler runs in its own process, side by side
const kinds = { mid: ['straight down the middle', 0, .05, 0], new: ['new, all over the place', 0, .16, 0], pocket: ['pocket', .055, .025, 0], hook: ['hook into the pocket', .24, .03, -75] }
if (kinds[process.argv[2]]) { process.send(run(...kinds[process.argv[2]])); process.disconnect() } else {
  const { fork } = await import('child_process'), r = Object.fromEntries(await Promise.all(Object.keys(kinds).map(k => new Promise((ok, no) => { const c = fork(new URL(import.meta.url).pathname, [k]); let m; c.on('message', x => m = x); c.on('exit', e => m ? ok([k, m]) : no(new Error(k + ' failed ' + e))) }))))
  if (process.argv.includes('--check')) { assert(r.mid.avg > 105 && r.mid.avg < 175); assert(r.new.avg > 75 && r.new.avg < r.mid.avg); assert(r.pocket.avg > r.mid.avg - 5); assert(r.hook.avg > 100); for (const k in r) assert(r[k].worst < 5500, k) }
}
