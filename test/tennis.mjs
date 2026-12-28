// Simulated people play the real rules. Every flight must clear the sheets, land in and arrive where someone can hit it.
import assert from 'assert'; import { Tennis, COURT } from '../src/sports/tennis-rules.ts'; import { Timing } from '../src/sports/timing.ts'
let s = 5; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd()), avg = a => a.reduce((x, y) => x + y, 0) / a.length
function play({ people, versus = true, sd = 90, lag = 0, minutes = 40 }) {
  const ids = ['a', 'b', 'c', 'd'].slice(0, people), tm = new Timing(), st = { hit: 0, vol: 0, whiff: 0, fast: 0, lob: 0, pts: 0, near: 0, rally: [], net: 9, out: 0, games: 0, matches: 0, reach: 0 }
  let t = 0, n = 0, plan = [], key = '', G
  const start = () => new Tennis(Tennis.teams(ids, versus), tm, 2, e => { if (e.type === 'hit') { st.hit++; st.vol += e.volley; st.fast += e.fast; st.lob += e.lob } if (e.type === 'whiff') st.whiff++; if (e.type === 'point') { st.pts++; st.near += e.side === 1; st.rally.push(e.rally) } if (e.type === 'game') st.games++; if (e.type === 'match') st.matches++ }, t, rnd); G = start()
  for (; t < minutes * 6e4; t += 16.7) {
    G.tick(t); if (G.phase === 'over') { G = start(); key = ''; continue }
    assert(G.ball(t).every(Number.isFinite)); const k = G.phase + G.rally + G.score[1] + G.score[-1] + G.games[1] + G.games[-1]
    if (k !== key) { key = k; plan = []
      if (G.phase === 'serve' && G.server.owner) { const id = G.server.owner; plan.push({ id, press: t + 1000, at: t + 1000 + 520 + lag + g() * sd, n: ++n }) }
      if (G.phase === 'rally') { const c = G.contacts; let last = null, land = null; for (let u = G.segs[0].t0; u <= c.at(-1).t; u += 4) { const p = G.at(u); if (last && Math.sign(p[2]) !== Math.sign(last[2])) st.net = Math.min(st.net, p[1]); if (!land && u >= G.segs[1].t0) land = p; last = p } if (Math.abs(land[0]) > COURT.W || Math.abs(land[2]) > COURT.L) st.out++
        for (const x of c) { assert(x.p[1] > .6 && x.p[1] < 2.2, 'contact height ' + x.p); st.reach = Math.max(st.reach, Math.hypot(x.b.gx + x.b.side * 1.12 - x.p[0], x.b.gz - x.b.side * .5 - x.p[2])) }
        for (const x of c) if (x.b.owner && (x === c.at(-1) || rnd() < .6)) plan.push({ id: x.b.owner, at: x.t + lag + g() * sd, n: ++n }) } }
    for (const p of plan) { if (p.press && t >= p.press) { G.press(p.id, t); p.press = 0 } if (!p.sent && t >= p.at - 60) { p.sent = 1; G.swing(p.id, p.at + g() * 25, p.n, t) } if (p.sent === 1 && t >= p.at + 60) { p.sent = 2; G.confirm(p.id, p.n, p.at, .3 + rnd() * .5, rnd() < .1 ? .9 : .1) } }
  }
  const r = { people, versus, sd, lag, points: st.pts, nearWins: +(st.near / st.pts).toFixed(2), rally: +avg(st.rally).toFixed(1), longest: Math.max(...st.rally), whiffs: st.whiff, volleys: +(st.vol / st.hit).toFixed(2), power: st.fast, lobs: st.lob, matches: st.matches, net: +st.net.toFixed(2), out: st.out, lagLearned: Math.round(tm.bias('a')) }
  console.log(JSON.stringify(r)); assert(r.net > 1.3 && !r.out && st.reach < .25 && r.points > 60 && r.rally < 24 && r.matches > 0, JSON.stringify([r, st.reach])); return r
}
play({ people: 1 }); play({ people: 1, sd: 140 }); assert(Math.abs(play({ people: 1, lag: 120, sd: 70 }).lagLearned - 120) < 55); play({ people: 2 }); play({ people: 2, versus: false }); play({ people: 3 }); play({ people: 4 })
