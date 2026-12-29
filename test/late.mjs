// How hard a swing was is only known once the arm slows down, often after the ball has gone. It has to count all the same, also on a TV with 30 pictures a second.
// Arms made up in the shape of real ones, through the real detector, a link and the real rules: node test/late.mjs
import assert from 'assert'; import R from '@dimforge/rapier3d-compat'; import { Detector, LEAD, power } from '../src/detect.ts'; import { Timing } from '../src/sports/timing.ts'
import { Cricket } from '../src/sports/cricket-rules.ts'; import { Tennis } from '../src/sports/tennis-rules.ts'; import { Bowling } from '../src/sports/bowling-rules.ts'; import { Golf } from '../src/sports/golf-rules.ts'
await R.init({}); const FRAME = 1000 / 30, seeded = s => () => (s = s * 16807 % 2147483647) / 2147483647
/** an arm that gets up to speed in a tenth of a second, stays near it as long as a bat does, then slows down */
const arm = (top, hold = 90) => t => t < 0 ? 0 : t < 130 ? top * .97 * Math.sin(t / 130 * Math.PI / 2) : t < 130 + hold ? top * (.97 + .03 * Math.sin((t - 130) / hold * Math.PI)) : Math.max(0, top * (.97 - (t - 130 - hold) / 150))
/** what the phone sends for it, counted from when the swing is noticed */
function swing(d, top, at, hold) { const f = arm(top, hold); let sw, pk; for (let t = -100; t < 1200; t += 16.7) { const e = d.push(at + t, [f(t), 0, 0], 20 + f(t) / 20); if (e?.type === 'swing') sw = e.t; if (e?.type === 'confirm') pk = { after: e.t - sw, peak: e.peak, power: power(e.peak, d.ref) } } return { sw, ...pk } }
const usual = () => { const d = new Detector(); for (let i = 0; i < 5; i++) swing(d, 1200, i * 3000); return d }
const ARMS = [['soft', 980], ['medium', 1200], ['hard', 1420]].map(([name, top]) => ({ name, ...swing(usual(), top, 2e4) }))
console.log('what the phone says', ARMS.map(a => `${a.name} ${a.power.toFixed(2)}, ${Math.round(a.after)} ms after the swing`).join(' · '))
assert(ARMS[0].power < .25 && Math.abs(ARMS[1].power - .52) < .06 && ARMS[2].power > .8); for (const a of ARMS) assert(a.after > 140 && a.after < 220)

/** Plays one swing. phase: where in a picture it falls. link: ms each message takes. more: ms the peak takes on top of that. lost: the peak never comes. Gives where the ball is, picture by picture, from the moment it's hit */
const GAMES = {
  cricket(o) { const ev = [], T0 = new Timing(), G = new Cricket([{ id: 'a', name: 'a', phone: 'a' }], 12, T0, e => ev.push(e), 0, seeded(o.seed)); let t = 0; while (G.phase !== 'flight') G.tick(t += FRAME); return { G, t, ev, T: () => G.tc, at: t => G.ballAt(t), gone: () => ev.find(e => e.type === 'shot'), power: () => G.hit.b.power, swing: (T, t) => G.swing('a', T, 7, t), confirm: (T, p) => G.confirm('a', 7, T, p, .15) } },
  tennis(o) { const ev = [], G = new Tennis(Tennis.teams(['a'], false), new Timing(), 2, e => ev.push(e), 0, seeded(o.seed)); let t = 0; while (t < 1500) G.tick(t += FRAME); G.press('a', t); let T = t + 520; G.swing('a', T, 1, T - 85); G.confirm('a', 1, T, .5, 0); const mine = () => G.phase === 'rally' && G.contacts.find(c => c.b.owner && !c.out); for (let k = 0; k < 900 && !(mine() && G.rally > 1); k++) { G.tick(t += FRAME); if (G.phase === 'serve' && !G.tossAt && t > G.server.m1 && G.server.owner) { G.press('a', t); T = t + 520; G.swing('a', T, 1 , T - 85); G.confirm('a', 1, T, .5, 0) } } const was = ev.length; return { G, t, ev, T: () => mine().t, at: t => G.ball(t), gone: () => ev.slice(was).find(e => e.type === 'hit'), power: () => G.sent.h.power, swing: (T, t) => G.swing('a', T, 7, t), confirm: (T, p) => G.confirm('a', 7, T, p, 0) } },
  bowling(o) { const ev = [], G = new Bowling(R, [{ id: 'a', name: 'a' }], 5, null, e => ev.push(e), 0, seeded(o.seed)); let t = 0; while (G.phase !== 'aim') G.tick(t += FRAME); return { G, t, ev, T: () => t + 400, at: () => [...G.ball.p], gone: () => ev.find(e => e.type === 'release'), power: () => G.power, swing: (T, t) => G.swing('a', 7, t, t - T), confirm: (T, p) => G.confirm('a', 7, p, 0) } },
  golf(o) { const ev = [], G = new Golf([{ id: 'a', name: 'a' }], [0], e => ev.push(e), 0, seeded(o.seed)); let t = 0; while (G.phase !== 'aim') G.tick(t += FRAME); return { G, t, ev, T: () => t + 400, at: () => [...(G.ball?.p ?? G.who.p)], gone: () => ev.find(e => e.type === 'strike'), power: () => G.power, swing: (T, t) => G.swing('a', 7, T, t), confirm: (T, p) => G.confirm('a', 7, 6 + p * 102, 0) } } }
function play(game, a, { seed = 11, phase = 0, link = 10, more = 0, lost = false } = {}) {
  const g = GAMES[game]({ seed }), sw = g.T() - LEAD + phase, arrives = sw + link, sure = sw + a.after + link + more; let t = g.t, sent = false, told = false, hit = 0; const ball = []
  while (!hit || t < hit + 320) { t += FRAME // messages are dealt with as they come, between two pictures
    if (!sent && arrives <= t) { sent = true; g.swing(sw + LEAD, arrives) } if (sent && !told && !lost && sure <= t) { told = true; g.confirm(sw + LEAD + 40, a.power) }
    g.G.tick(t); if (!hit && g.gone()) hit = t; if (hit) ball.push(g.at(t)); assert(t < g.t + 6000, game + ': never hit') }
  return { after: hit - sw, late: sure > hit, used: g.power(), ball, ev: g.ev }
}
const len = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), table = {}
for (const game of Object.keys(GAMES)) { let late = 0, n = 0; const went = {}
  for (const [link, more] of [[10, 0], [60, 0], [110, 0], [10, 140]]) for (const phase of [0, 11, 22]) for (const seed of [11, 12, 13]) { const got = {}
    for (const a of ARMS) { const r = play(game, a, { link, more, phase, seed }); n++; late += r.late; const ok = Math.abs(r.used - a.power) < .001; assert(ok, `${game}, ${a.name}, link ${link} + ${more}: ${r.used} for ${a.power}`)
      const steps = r.ball.slice(1).map((p, i) => len(p, r.ball[i])); got[a.name] = steps.slice(0, 9).reduce((x, y) => x + y); (went[a.name] ??= []).push(got[a.name]); if (game !== 'golf') assert(Math.max(...steps.slice(0, 8)) < 2.1, `${game}: the ball jumped ${Math.max(...steps)}`)
      if (game === 'cricket') assert(r.after < 190 + link + FRAME, 'it waits no longer: ' + r.after); assert.equal(r.ev.filter(e => ['shot', 'strike', 'release', 'throw'].includes(e.type) && !(game === 'cricket' && e.type === 'release')).length, { cricket: 1, tennis: 0, bowling: 2, golf: 1 }[game], 'said once') }
    assert(got.soft < got.medium && got.medium < got.hard, `${game}, link ${link}, seed ${seed}: ${JSON.stringify(got)}`) }
  const gone = play(game, ARMS[2], { lost: true }); assert.equal(+gone.used.toFixed(2), .5, 'one that is never heard is a usual one')
  const m = k => +(went[k].reduce((x, y) => x + y) / went[k].length).toFixed(1); table[game] = { swings: n, 'peak after the ball went': late, 'soft, m in .3 s': m('soft'), medium: m('medium'), hard: m('hard') } }
console.table(table); for (const k in table) assert(table[k]['peak after the ball went'] > 10, k + ': this tests nothing')

// A bowler's arm counts too, and so does a hard ball that word came late of.
{ const time = p => { const G = new Cricket([{ id: 'a', name: 'a', phone: 'a' }, { id: 'b', name: 'b', phone: 'b' }], 12, new Timing(), () => {}, 0, seeded(5)); let t = 0, told = false; while (G.phase !== 'runup') G.tick(t += FRAME); const T = G.tr; while (G.phase !== 'flight') { t += FRAME; if (!G.arm && t > T - 75) G.swing('b', T, 3, T - 75); G.tick(t) } G.tick(t += FRAME); G.confirm('b', 3, T, p, 0); return G.tc - G.bowledAt }, a = [.1, .5, .95].map(time); console.log('ball takes, soft to hard', a.map(Math.round)); assert(a[0] > a[1] + 100 && a[1] > a[2] + 100) }

// One wild whip of the wrist is no new usual: the swings after it are as hard as they were. The same for somebody weaker who is handed the phone, after a few.
{ const d = usual(); const wild = swing(d, 2400, 3e4).power, next = Array.from({ length: 6 }, (_, i) => swing(d, 1200, 33000 + i * 3000).power), child = Array.from({ length: 6 }, (_, i) => swing(d, 700, 6e4 + i * 3000).power); console.log('a wild one', wild, 'then', next.map(v => +v.toFixed(2)), 'then a child', child.map(v => +v.toFixed(2))); assert(wild === 1 && next.every(v => v > .4 && v < .6)); assert(child.at(-1) > .4) }

// Slower balls draw a swing out early. That's the ball, not a habit: the next quick one is judged as before. Somebody who really is early is still met.
{ const T = new Timing(), seen = [], balls = [[-40, 0], [-20, 0], [10, 0], [-90, 0], [-140, 250], [-120, 250], [-80, 0], [-340, 250], [-230, 250], [-250, 250], [-290, 250]]; for (const [raw, fooled] of balls) { T.learn('a', raw, fooled); seen.push(Math.round(T.bias('a'))) }
  const step = Math.max(...seen.slice(1).map((v, i) => Math.abs(v - seen[i]))); console.log('bias, ball by ball', seen); assert(step < 25 && Math.min(...seen) > -90, 'it chases slow balls'); const E = new Timing(); for (let i = 0; i < 12; i++) E.learn('b', -300 + (i % 3 - 1) * 60, i % 2 * 250); assert(E.bias('b') < -200, 'never met: ' + E.bias('b')) }
// Whole matches of cricket with word coming whenever it likes, twice, or for a swing that never was: still one shot, one chance and one result a ball, and the runs add up.
{ const rnd = seeded(3), g = () => (rnd() + rnd() + rnd() - 1.5) * 2; let late = 0
  for (let m = 0; m < 120; m++) { const P = ['a', 'b', 'c', 'd'].slice(0, 1 + m % 4).map(id => ({ id, name: id, phone: id })), sum = new Map(); let t = 0, n = 0, q = [], shots = 0, chances = 0, results = 0; const swing = (id, T) => id && q.push({ id, T, n: ++n, lag: rnd() * 60, more: rnd() < .1 ? 300 : rnd() * 70 })
    const G = new Cricket(P, 6, new Timing(), e => { if (e.type === 'runup') { shots = chances = results = 0; swing(G.bowler, () => G.tr + g() * 80) } if (e.type === 'release') swing(G.batter.id, () => G.tc + g() * 110); if (e.type === 'shot') assert.equal(++shots, 1); if (e.type === 'chance') { assert.equal(++chances, 1); if (rnd() < .6) q.push({ id: e.f.owner, tap: e.t + g() * 100 }) } if (e.type === 'result') { assert.equal(++results, 1); sum.set(G.batter, (sum.get(G.batter) ?? 0) + e.runs); assert.equal(sum.get(G.batter), G.batter.runs) } }, 0, rnd)
    for (; G.phase !== 'over'; t += FRAME) { assert(t < 1e6, 'stuck'); q = q.filter(s => { if (s.tap) { if (t < s.tap) return true; G.tap(s.id, s.tap); return false } s.at ??= s.T(); if (!s.sent && t >= s.at - LEAD + s.lag) { s.sent = 1; G.swing(s.id, s.at, s.n, t) } if (!s.sent || t < s.at + 65 + s.lag + s.more) return true; if (G.phase === 'play' && G.hit?.b.n === s.n && !G.hit.b.sure && t - G.hitAt < 200) late++; for (const [n, p] of [[s.n + 5, 1], [s.n, rnd()], [s.n, 1]]) G.confirm(s.id, n, s.at, p, g() * .4); return false }); G.tick(t); assert((G.ballAt(t) ?? [0]).every(Number.isFinite)) } }
  console.log('matches with late word', 120, 'shots put right', late); assert(late > 500) }
console.log('ok')
