// A TV that draws 30 pictures a second, or uneven ones, must play the same game as a computer that draws 144: same hits, same flights, same scores.
// The same people make the same movements at the same moments, and only how often the rules get their turn is different.
import assert from 'assert'; import R from '@dimforge/rapier3d-compat'
import { Cricket } from '../src/sports/cricket-rules.ts'; import { Tennis } from '../src/sports/tennis-rules.ts'; import { Bowling } from '../src/sports/bowling-rules.ts'; import { Golf } from '../src/sports/golf-rules.ts'; import { Crokinole } from '../src/sports/crokinole-rules.ts'; import { Timing } from '../src/sports/timing.ts'
await R.init({}); /** where a runner had got to when the ball was hit may differ by a hair, and so may what follows from it */ const same = (a, b) => Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i])) : typeof a === 'number' ? Math.abs(a - b) <= Math.max(.02, Math.abs(a) * .005) : a === b
const seeded = s => () => (s = s * 16807 % 2147483647) / 2147483647, r2 = v => typeof v === 'number' ? +v.toFixed(3) : Array.isArray(v) ? v : v
/** when the pictures come */ const PACES = { 60: () => 1000 / 60, 30: () => 1000 / 30, 144: () => 1000 / 144, 50: () => 20, uneven: r => 12 + r() * 60 }
/** hands arrive when they arrive, whatever is being drawn; pictures come at their own pace */
function clock(pace, seed) { const Q = [], r = seeded(seed); let t = 0; return { get t() { return t }, at: (when, f) => { Q.push([when, f]); Q.sort((a, b) => a[0] - b[0]) }, run(tick, over, most = 4e6) { while (!over() && t < most) { const next = t + pace(r); while (Q.length && Q[0][0] <= next) { const [w, f] = Q.shift(); t = Math.max(t, w); f(t) } t = next; tick(t) } assert(over(), 'it finishes') } } }
const P = n => ['a', 'b', 'c', 'd'].slice(0, n).map(id => ({ id, name: id, phone: id }))

const PLAY = {
  cricket(pace, seed) {
    const C = clock(pace, seed + 5), hand = seeded(seed + 9), log = []; let n = 0, due = 0
    const G = new Cricket(P(2), 6, new Timing(), e => { if (e.type === 'runup') { if (G.bowler) swing(G.bowler, G.tr + hand() * 120 - 60, hand(), .2) }
      if (e.type === 'release') { log.push(['ball', e.ball, e.kmh, e.full, G.tc - G.bowledAt]); if (G.human(G.batter.id)) swing(G.batter.id, G.tc + hand() * 260 - 130, hand(), hand()) }
      if (e.type === 'shot') log.push(['shot', e.e, e.q, e.edge, e.loft, e.p[1], G.path.length]); if (e.type === 'miss' && !e.after) log.push(['miss', e.e, e.swung]); if (e.type === 'chance') { const id = e.f.owner, T = e.t + hand() * 300 - 150; C.at(T + 40, () => G.tap(id, T)) } if (e.type === 'result') log.push(['result', e.runs, e.out, e.how]) }, 0, seeded(seed))
    const swing = (id, T, power, rise) => { const k = ++n; C.at(T - 60, t => { G.swing(id, T, k, t); C.at(T + 45, () => G.confirm(id, k, T + 4, power, rise)) }) }
    C.run(t => G.tick(t), () => G.phase === 'over'); return log
  },
  tennis(pace, seed) {
    const C = clock(pace, seed + 5), hand = seeded(seed + 9), log = []; let n = 0; const swing = (id, T) => { const k = ++n, p = hand(), r = hand() * .6; C.at(T - 60, t => { G.swing(id, T, k, t); C.at(T + 45, () => G.confirm(id, k, T + 3, p, r)) }) }
    const G = new Tennis(Tennis.teams(['a', 'b'], true), new Timing(), 1, e => { if (e.type === 'serve' && e.b.owner) { const id = e.b.owner, go = () => C.at(C.t + 1500, t => { G.press(id, t); if (G.tossAt) swing(id, G.tossAt + 560 + hand() * 160 - 80) }); go() }
      if (e.type === 'hit') { log.push(['hit', e.e, e.q, e.power, e.serve, G.segs[1].t0 - G.segs[0].t0, G.contacts.map(c => [c.t - G.segs[0].t0, c.w, c.out])]); const c = G.contacts.at(-1); if (c.b.owner) swing(c.b.owner, c.t + hand() * 380 - 190) } if (e.type === 'point') log.push(['point', e.side, e.rally, e.call]) }, 0, seeded(seed))
    C.run(t => G.tick(t), () => G.phase === 'over'); return log
  },
  bowling(pace, seed) {
    const C = clock(pace, seed + 5), hand = seeded(seed + 9), log = []; let n = 0
    const throwIt = () => C.at(C.t + 1300, t => { const id = G.who.id, k = ++n, p = .35 + hand() * .6, w = hand() * 160 - 80; G.aim(id, hand() * .4 - .2, t - 400); G.swing(id, k, t, 30); C.at(t + 90, () => G.confirm(id, k, p, w)) })
    const G = new Bowling(R, P(2), 5, new Timing(), e => { if (e.type === 'turn') throwIt(); if (e.type === 'release') log.push(['throw', e.kmh, e.hook]); if (e.type === 'result') log.push(['pins', e.pins, e.left]) }, 0, seeded(seed))
    C.run(t => G.tick(t), () => G.phase === 'over'); G.free?.(); return log
  },
  golf(pace, seed) {
    const C = clock(pace, seed + 5), hand = seeded(seed + 9), log = []; let n = 0
    const G = new Golf(P(2), [0, 1], e => { if (e.type === 'turn') { const id = e.g.id; C.at(C.t + 1500, t => { const k = ++n, T = t + 120, deg = 20 + hand() * 90, w = hand() * 120 - 60; G.turn(id, hand() * .3 - .15); G.swing(id, k, T, t); C.at(T + 70, () => G.confirm(id, k, deg, w)) }) } if (e.type === 'strike') log.push(['strike', e.club, e.power, e.bend]); if (e.type === 'rest') log.push(['rest', e.how, e.left, e.went]) }, 0, seeded(seed))
    C.run(t => G.tick(t), () => G.phase === 'over'); return log
  },
  crokinole(pace, seed) {
    const C = clock(pace, seed + 5), hand = seeded(seed + 9), log = []
    const G = new Crokinole(P(1), 1, true, e => { if (e.type === 'turn' && !e.p.bot) C.at(C.t + 1200, t => { G.turn('a', hand() * .1 - .05); G.flick('a', G.need.p * (.8 + hand() * .4), 0, t) }); if (e.type === 'flick') log.push(['flick', e.p.name, e.power]); if (e.type === 'done') log.push(['done', e.how, e.gain, e.loss, e.x, e.z]) }, 0, seeded(seed))
    C.run(t => G.tick(t), () => G.phase === 'over'); return log
  },
}
const only = process.argv.slice(2).filter(a => PLAY[a]); let bad = 0
for (const g of only.length ? only : Object.keys(PLAY)) {
  const N = { cricket: 40, tennis: 25, bowling: 5, golf: 6, crokinole: 3 }[g]; let all = 0; const off = {}
  for (let s = 1; s <= N; s++) { const base = PLAY[g](PACES[60], s * 77); all += base.length; for (const p in PACES) { const L = PLAY[g](PACES[p], s * 77), i = base.findIndex((x, i) => !same(x, L[i])); if (i >= 0 || L.length !== base.length) { (off[p] ??= []).push([s, i, JSON.stringify(base[i]), JSON.stringify(L[i])]) } } }
  console.log(g.padEnd(10), N, 'matches,', all, 'things that happened;', Object.keys(PACES).slice(1).map(p => `${p}: ${off[p] ? off[p].length + ' came out differently' : 'the same'}`).join(', ')); for (const p in off) { bad++; console.log('   ', p, ...off[p].slice(0, 3).flat()) }
}
assert.equal(bad, 0, 'how often the picture is drawn changes nothing')
