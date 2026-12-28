// Simulated people play the real rules. Every flight must clear the sheets, land in and arrive where someone can hit it; and the game must be a game for all sorts of people.
import assert from 'assert'; import { Tennis, COURT, WAIT, SWAP } from '../src/sports/tennis-rules.ts'; import { Timing } from '../src/sports/timing.ts'; import { rnd, g, avg, KINDS, match, many } from './tennis-people.mjs'
const { usual, keen, beginner, wild, gone } = KINDS, show = (what, r) => (console.log(what.padEnd(26), JSON.stringify(r)), r), within = (v, a, b, what) => assert(v >= a && v <= b, `${what}: ${v}, not ${a} to ${b}`)
function flights({ people, versus = true, sd = 90, lag = 0, minutes = 40 }) {
  const ids = ['a', 'b', 'c', 'd'].slice(0, people), tm = new Timing(), st = { hit: 0, vol: 0, whiff: 0, fast: 0, lob: 0, pts: 0, near: 0, rally: [], net: 9, out: 0, matches: 0, reach: 0, far: 0 }
  let t = 0, n = 0, plan = [], key = '', G
  const start = () => new Tennis(Tennis.teams(ids, versus), tm, 2, e => { if (e.type === 'hit') { st.hit++; st.vol += e.volley; st.fast += e.fast; st.lob += e.lob } if (e.type === 'whiff') st.whiff++; if (e.type === 'point') { st.pts++; st.near += e.side === 1; st.rally.push(e.rally) } if (e.type === 'match') st.matches++ }, t, rnd, Tennis.bench(ids, versus)); G = start()
  for (; t < minutes * 6e4; t += 16.7) {
    G.tick(t); if (G.phase === 'over') { G = start(); key = ''; continue }
    assert(G.ball(t).every(Number.isFinite)); const k = G.phase + G.rally + G.score[1] + G.score[-1] + G.games[1] + G.games[-1]
    if (k !== key) { key = k; plan = []
      if (G.phase === 'serve' && G.server.owner) { const id = G.server.owner; plan.push({ id, press: t + 1000, at: t + 1000 + 520 + lag + g() * sd, n: ++n }) }
      if (G.phase === 'rally') { const c = G.contacts; let last = null, land = null; for (let u = G.segs[0].t0; u <= c.at(-1).t; u += 4) { const p = G.at(u); if (last && Math.sign(p[2]) !== Math.sign(last[2])) st.net = Math.min(st.net, p[1]); if (!land && u >= G.segs[1].t0) land = p; last = p } if (Math.abs(land[0]) > COURT.W || Math.abs(land[2]) > COURT.L) st.out++
        for (const x of c) { assert(x.p[1] > .6 && x.p[1] < 2.2, 'contact height ' + x.p); const d = Math.hypot(x.b.gx + x.b.side * 1.12 - x.p[0], x.b.gz - x.b.side * .5 - x.p[2]); if (x.out) { st.far++; const d = Math.abs(x.p[0] - x.b.gx); assert(d > 1.7, 'out of reach, but it goes right past them: ' + d) } else { st.reach = Math.max(st.reach, d); assert(x.w >= .5 && (x.stretch > .4 || G.rally > 6 || x.w >= 1), 'hardly a window left: ' + x.w) } }
        for (const x of c) if (x.b.owner && (x === c.at(-1) || rnd() < .6)) plan.push({ id: x.b.owner, at: x.t + lag + g() * sd, n: ++n }) } }
    for (const p of plan) { if (p.press && t >= p.press) { G.press(p.id, t); p.press = 0 } if (!p.sent && t >= p.at - 60) { p.sent = 1; G.swing(p.id, p.at + g() * 25, p.n, t) } if (p.sent === 1 && t >= p.at + 60) { p.sent = 2; G.confirm(p.id, p.n, p.at, .3 + rnd() * .5, rnd() < .1 ? .9 : .1) } }
  }
  const r = show(`flights ${people}${versus ? '' : ' same'} ±${sd}${lag ? ' late ' + lag : ''}`, { points: st.pts, nearWins: +(st.near / st.pts).toFixed(2), rally: +avg(st.rally).toFixed(1), longest: Math.max(...st.rally), whiffs: st.whiff, outOfReach: st.far, volleys: +(st.vol / st.hit).toFixed(2), power: st.fast, lobs: st.lob, matches: st.matches, net: +st.net.toFixed(2), out: st.out, lagLearned: Math.round(tm.bias('a')) })
  assert(r.net > 1.3 && !r.out && st.reach < .25 && r.points > 60 && r.rally < 18 && r.matches > 0, JSON.stringify([r, st.reach])); return r
}
flights({ people: 1 }); flights({ people: 1, sd: 140 }); assert(Math.abs(flights({ people: 1, lag: 120, sd: 70 }).lagLearned - 120) < 55); flights({ people: 2 }); flights({ people: 2, versus: false }); flights({ people: 3 }); flights({ people: 3, versus: false }); flights({ people: 4 })

// ---- a server who does nothing: reminded, then served for; and thinking a while costs nothing
{
  const fresh = ids => { const ev = [], G = new Tennis(Tennis.teams(ids, true), new Timing(), 1, e => ev.push(e), 0, rnd); let t = 0; return { G, ev, run: to => { for (; t < to; t += 16) G.tick(t); return t }, saw: k => ev.filter(e => e.type === k).length } }
  for (const ids of [['a'], ['a', 'b']]) {
    const a = fresh(ids); a.run(4500); assert(!a.saw('remind') && !a.saw('toss'), 'hurried after 4.5 s'); a.run(6200); assert(a.saw('remind') === 1 && !a.saw('toss'), 'no reminder after 6 s'); a.run(11500); assert(a.saw('remind') === 1 && !a.saw('toss'), 'served too soon'); a.run(14500); assert(a.saw('toss') === 1 && a.ev.some(e => e.type === 'hit' && e.serve && e.auto), 'never served')
    const b = fresh(ids); let t = b.run(11000); b.G.press('a', t); assert(b.saw('toss') === 1); t = b.run(t + 500); b.G.swing('a', t + 20, 1, t); b.G.confirm('a', 1, t + 20, .5, 0); b.run(t + 300); assert(b.ev.some(e => e.type === 'hit' && e.serve && !e.auto && e.n === 1), 'a late press is still theirs')
    const c = fresh(ids); t = c.run(7000); c.G.swing('a', t, 1, t); assert(c.saw('toss') === 1, 'a swing without a press tosses it up'); c.run(t + 3000); assert(!c.saw('hit'), 'letting the toss drop costs nothing'); assert(c.G.score[1] + c.G.score[-1] === 0 && c.G.phase === 'serve')
    const d = fresh(ids); t = d.run(12000 + 1000); assert(d.saw('toss') === 1 && !d.saw('hit')); d.G.swing('a', t, 1, t); d.G.confirm('a', 1, t, .5, 0); d.run(t + 300); assert(d.ev.some(e => e.type === 'hit' && e.serve && !e.auto), 'swinging at the ball tossed for them is their serve')
  }
  for (const swing of [true, false]) { const a = fresh(['a']); let t = a.run(12800); assert(a.saw('toss') === 1); a.G.press('a', t); t = a.run(t + 650); assert(!a.saw('hit'), 'served for somebody who pressed just then'); if (swing) { a.G.swing('a', t, 1, t); a.G.confirm('a', 1, t, .5, 0) } a.run(t + 400); assert(a.ev.some(e => e.type === 'hit' && !e.auto) === swing) }
  const slow = match(Tennis, [{ ...usual, think: 4500 }]); assert(slow.over && !slow.ev.some(e => e.type === 'remind' || e.type === 'hit' && e.auto), 'thinking 4.5 s each time is fine')
  const none = show('nobody there', many(Tennis, [gone], {}, 60)); assert(none.stuck === 0 && none.min < 4, 'the match ends without anybody'); assert(show('second one gone', many(Tennis, [usual, gone], {}, 60)).stuck === 0)
}

// ---- alone against the locals: everybody gets a game, and it's lost to good shots more often than cheap ones
{
  const N = 900, solo = {}; for (const [k, a, b] of [['usual', 62, 82], ['keen', 75, 93], ['beginner', 45, 68], ['wild', 25, 55]]) { const r = solo[k] = show('solo ' + k, many(Tennis, [KINDS[k]], {}, N)); within(r.wins, a, b, k + ' wins'); assert(!r.stuck) }
  for (const k of ['usual', 'keen', 'beginner']) { within(solo[k].min, 1.6, 3, k + ' minutes'); within(solo[k].rally, 6, 15, k + ' rally'); assert(solo[k].lostToGood > 55 && solo[k].first2 > 90, k + JSON.stringify(solo[k])) } assert(solo.wild.first2 > 75)
  for (const k in solo) assert(solo[k].wonByGood > 50, 'the locals give too much away')
  const full = show('solo usual, full', many(Tennis, [usual], { toWin: 2 }, 120)); within(full.wins, 60, 88, 'full match')
  // soft one time and hard the next beats the same shot every time
  const mix = many(Tennis, [{ ...usual, pw: () => rnd() < .5 ? .25 : .95, psd: .08 }], {}, N).wins, same = { left: { aim: -110 }, right: { aim: 110 }, straight: { aim: 0, pw: .5, psd: .05 }, hard: { pw: .95, psd: .05 }, soft: { pw: .1, psd: .05 }, lob: { lob: 1, pw: .5 } }, won = {}
  for (const k in same) won[k] = many(Tennis, [{ ...usual, ...same[k] }], {}, N).wins; show('always the same', { mix, ...won }); for (const k in won) assert(won[k] < mix, `${k} every time wins ${won[k]}, mixing ${mix}`)
}

// ---- the contest comes from how the locals play, not from a tighter window: what people hit before there was one is what they hit now
for (const [k, p, o, hit, soon] of [['usual', usual, 0, 97, 98], ['beginner', beginner, 0, 91, 93], ['wild', wild, 0, 81, 82], ['two usual', usual, 1, 94, 98], ['two beginners', beginner, 1, 89, 92], ['late 200', { ...usual, lag: 200 }, 0, 92, 92], ['early 200', { ...usual, lag: -200 }, 0, 91, 92], ['late 300', { ...usual, lag: 300 }, 0, 70, 68], ['early 300', { ...usual, lag: -300 }, 0, 65, 66]]) {
  const r = show(k, many(Tennis, o ? [p, p] : [p], {}, 150)); assert(r.hit >= hit && r.soon >= soon, `${k} hit less than they used to: ${r.hit}, ${r.soon}`); assert(r.out < 11, k + ' out of reach'); if (Math.abs(p.lag) === 300) assert(r.wins >= 30, k + ' get no game')
}
// losing the first points on purpose, by standing still or by swinging at nothing, wins no more than playing does
{
  const lazy = fake => class extends Tennis { swing(id, T, n, t) { if (this.phase === 'rally' && !this.score[1] && this.score[-1] < 3) { if (fake) for (const b of this.bodies) if (b.owner) b.swingAt = t; return } super.swing(id, T, n, t) } }
  const play = many(Tennis, [usual], {}, 200).wins, still = many(lazy(false), [usual], {}, 200).wins, fake = many(lazy(true), [usual], {}, 200).wins; show('three points thrown', { play, still, fake }); assert(still < play - 15 && fake < play)
}
// a net player's ball missed by a moment is late, even when nobody could have got to it behind them
{
  const ev = [], G = new Tennis(Tennis.teams(['a'], true), new Timing(), 1, e => ev.push(e), 0, rnd), [back, net] = G.team(1), p = [0, 1, 0], far = { b: back, t: 1500, p, stretch: 2, w: 1, out: true }
  G.phase = 'rally'; G.contacts = [{ b: net, t: 1000, p, stretch: 0, w: 1, out: false }, far]; G.swing('a', 1260, 1, 1260); assert(!ev.at(-1).out && ev.at(-1).e > 0, 'late, not out of reach'); G.swing('a', 1480, 2, 1480); assert(ev.at(-1).out, 'swung at the one behind'); G.contacts = [far]; G.swing('a', 1200, 3, 1200); assert(ev.at(-1).out)
}

// ---- two people, across the net from each other
{
  for (const [k, p, lo, hi] of [['usual', usual, 7, 17], ['keen', keen, 8, 18]]) { const r = show(`two ${k}`, many(Tennis, [p, p], {}, 200)); within(r.rally, lo, hi, k + ' rally'); assert(r.longest < 60); within(r.wins, 38, 62, 'which side of the net') }
  within(show('keen v beginner', many(Tennis, [keen, beginner], {}, 200)).wins, 65, 95, 'keen beats beginner')
}

// ---- same team: three take turns, four are two against two, and nobody only watches
{
  for (const [n, people] of [[3, [usual, beginner, keen]], [3, [wild, wild, wild]], [4, [usual, beginner, keen, usual]], [4, [wild, wild, wild, wild]]]) for (const toWin of [1, 2]) {
    const r = show(`same team ${n}${toWin > 1 ? ', full' : ''}`, many(Tennis, people, { versus: false, toWin }, 80, m => {
      assert(m.on.size === n, `only ${[...m.on]} played`); const sw = m.ev.filter(e => e.type === 'swap'); if (n === 4) { assert(!sw.length && new Set(m.G.team(1).map(b => b.owner)).size === 2 && new Set(m.G.team(-1).map(b => b.owner)).size === 2); return }
      const at = sw.map(e => m.points.filter(p => p.t < e.t).length); assert(at.every((k, i) => k === SWAP * (i + 1)), 'swaps after ' + at); assert(m.G.team(-1).every(b => !b.owner) && new Set(m.G.team(1).map(b => b.owner)).size === 2)
    })); assert(!r.stuck)
  }
  for (const v of [true, false]) { const T = Tennis.teams(['a', 'b', 'c', 'd'], v).map(b => b.owner).join(''); assert.equal(T, v ? 'acbd' : 'abcd') } assert.deepEqual(Tennis.bench(['a', 'b', 'c'], false), ['c']); assert.deepEqual(Tennis.bench(['a', 'b', 'c'], true), [])
  // a phone that drops out is off at the next point, and doesn't come back on until it's back
  const ev = [], G = new Tennis(Tennis.teams(['a', 'b', 'c'], false), new Timing(), 2, e => ev.push(e), 0, rnd, ['c']); let t = 0; const until = f => { for (const e = t + 6e4; !f() && t < e; t += 16) G.tick(t); assert(f()) }, swaps = () => ev.filter(e => e.type === 'swap')
  G.lend('b', true, t); until(() => swaps().length === 1); assert(swaps()[0].on === 'c' && swaps()[0].off === 'b'); for (let i = 0; i < 6 && G.phase !== 'over'; i++) { const k = ev.filter(e => e.type === 'point').length; until(() => ev.filter(e => e.type === 'point').length > k || G.phase === 'over') } assert(swaps().length === 1, 'a gone phone came on'); G.lend('b', false, t); if (G.phase !== 'over') until(() => swaps().length === 2 || G.phase === 'over')
}
console.log(`ok: reminded after ${WAIT.remind / 1000} s, served after ${WAIT.serve / 1000} s`)
