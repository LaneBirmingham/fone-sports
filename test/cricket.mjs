// Thousands of balls through the real rules with simulated batters, bowlers and catchers, checking the balance feels like a backyard.
import assert from 'assert'; import { Cricket } from '../src/sports/cricket-rules.ts'; import { Timing } from '../src/sports/timing.ts'
let s = +process.argv[2] || 9; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd())
function run({ people, sd, lag = 0, matches = 150, rise = .25, tag }) {
  const how = {}, st = { balls: 0, inn: 0, runs: 0, outs: 0, bot: 0, botInn: 0, wins: 0, chances: 0, held: 0, ms: 0 }, tm = new Timing(); let n = 0, longest = 0
  for (let m = 0; m < matches; m++) {
    const P = ['a', 'b', 'c', 'd'].slice(0, people).map(id => ({ id, name: id, phone: id })); let plan = [], G, t = 0, phase = '', ph0 = 0
    G = new Cricket(P, people > 2 ? 6 : 12, tm, e => {
      if (e.type === 'result') { st.balls++; const k = e.how.replace(/ by .*|, [A-Z a-z]+$/, m => m.startsWith(', auto') || m.startsWith(', three') ? m : ''); how[k + (e.saved ? ' (saved)' : '')] = (how[k + (e.saved ? ' (saved)' : '')] ?? 0) + 1 }
      if (e.type === 'chance' && e.f.owner) { st.chances++; plan.push({ tap: e.f.owner, at: e.t + lag + g() * 130 }) } if (e.type === 'mark' && e.kind === 'caught' && G.fielders.find(f => f.name === e.who)?.owner) st.held++
      if (e.type === 'runup') plan.push({ id: G.bowler, at: G.tr + lag + g() * 70, n: ++n }); if (e.type === 'release' && G.batter.id && Math.abs(G.lx) < .85) plan.push({ id: G.batter.id, at: 0, n: ++n, bat: 1 }) }, 0, rnd)
    for (; t < 12 * 6e4 && G.phase !== 'over'; t += 16.7) {
      G.tick(t); if (G.phase !== phase) { longest = Math.max(longest, t - ph0); phase = G.phase; ph0 = t }
      const b = G.ballAt(t); if (b) assert(b.every(Number.isFinite), 'ball ' + b); for (const f of G.fielders) assert(Math.abs(f.x) < 14 && f.z > -16 && f.z < 16, 'fielder ' + [f.x, f.z])
      for (const p of plan) { if (p.bat && !p.at) p.at = G.tc + lag + g() * sd * (G.ball === 'slow' ? 1.25 : 1); if (p.tap) { if (t >= p.at && !p.done) { p.done = 1; G.tap(p.tap, p.at) } continue } if (!p.id || p.done === 2) continue; if (!p.done && t >= p.at - 60) { p.done = 1; G.swing(p.id, p.at + g() * 25, p.n, t) } if (p.done === 1 && t >= p.at + 60) { p.done = 2; G.confirm(p.id, p.n, p.at, Math.min(1, Math.max(0, .52 + g() * .2)), rise + g() * .3) } }
      if (plan.length > 8) plan = plan.slice(-6)
    }
    assert.equal(G.phase, 'over', 'match never ended'); st.ms += t; for (const b of G.order) { if (b.id) { st.inn++; st.runs += b.runs; st.outs += b.outs } else { st.botInn++; st.bot += b.runs } } if (people === 1 && G.order[0].runs > G.order[1].runs) st.wins++
  }
  const r = { tag, sd, minutes: +(st.ms / matches / 6e4).toFixed(1), perInnings: +(st.runs / st.inn).toFixed(1), outs: +(st.outs / st.inn).toFixed(2), baz: st.botInn ? +(st.bot / st.botInn).toFixed(1) : undefined, beatBaz: people === 1 ? +(st.wins / matches).toFixed(2) : undefined, chances: +(st.chances / matches).toFixed(1), held: +(st.held / Math.max(1, st.chances)).toFixed(2), longestPhase: Math.round(longest) }
  console.log(JSON.stringify(r)); console.log('  ', Object.entries(how).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / st.balls).toFixed(1)}%`).join(' · ')); return r
}
const a = run({ people: 1, sd: 100, tag: 'solo' }), b = run({ people: 1, sd: 140, tag: 'solo, new' }), c = run({ people: 2, sd: 100, tag: 'two' }), d = run({ people: 4, sd: 110, tag: 'four' }), e = run({ people: 1, sd: 45, tag: 'solo, sharp' }), f = run({ people: 1, sd: 100, rise: .8, tag: 'slogger' })
if (process.argv.includes('--check')) { assert(a.perInnings > 14 && a.perInnings < 34); assert(a.outs > .7 && a.outs < 1.8); assert(e.perInnings > a.perInnings && a.perInnings > b.perInnings); assert(a.beatBaz > .5 && a.beatBaz < .9); for (const r of [a, b, c, d]) assert(r.longestPhase < 12500, r.tag) }
