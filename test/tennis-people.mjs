// Made-up people for the tennis rules: late or early by habit (lag), and never twice the same (sd). They swing at every ball they could reach.
import { Timing } from '../src/sports/timing.ts'
let s = 5; export const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd()), avg = a => a.reduce((x, y) => x + y, 0) / a.length
const unit = v => Math.min(1, Math.max(0, v)), P = { lag: 0, sd: 80, pw: .52, psd: .2, lob: .08, aim: 0 }
export const KINDS = { usual: P, keen: { ...P, sd: 40 }, beginner: { ...P, sd: 140 }, wild: { ...P, sd: 220 }, gone: { ...P, gone: true } }
/** One match. aim: ms off the middle on purpose, or a function of the shot number. gone: the phone is lying on the couch. */
export function match(Tennis, people, { versus = true, toWin = 1, tm = new Timing(), start = 0, limit = 20 } = {}) {
  const ids = ['a', 'b', 'c', 'd'].slice(0, people.length), who = id => people[ids.indexOf(id)], ev = [], on = new Set(), balls = []; let t = start, n = 0, plan = [], key = '', due = null
  const G = new Tennis(Tennis.teams(ids, versus), tm, toWin, e => ev.push({ t, ...e, owner: e.b?.owner }), t, rnd, Tennis.bench?.(ids, versus) ?? [])
  for (; t < start + limit * 6e4 && G.phase !== 'over'; t += 16.7) {
    G.tick(t); for (const b of G.bodies) if (b.owner && G.phase === 'rally') on.add(b.owner)
    const k = G.phase + G.rally + G.score[1] + G.score[-1] + G.games[1] + G.games[-1] + (G.phase === 'serve' ? !!G.tossAt : '')
    if (k !== key) { key = k; if (due && G.phase === 'rally' && G.rally === due.r + 1) due.hit = true; const c = G.phase === 'rally' && G.contacts.at(-1); if (c) { due = { r: G.rally, out: c.out, hit: false }; if (c.b.owner) balls.push(due) } else if (G.phase !== 'rally') due = null; plan = plan.filter(p => p.sent === 1); const p = who(G.server.owner), add = (id, T) => { const p = who(id); plan.push({ id, T, n: ++n, pw: unit((typeof p.pw === 'function' ? p.pw(n) : p.pw) + g() * p.psd), rise: rnd() < p.lob ? .9 : .1 }) }
      if (G.phase === 'serve' && p && !p.gone) G.tossAt ? add(G.server.owner, G.tossAt + 520 + p.lag + g() * p.sd) : plan.push({ id: G.server.owner, press: t + (p.think ?? 1200 + rnd() * 500) })
      if (G.phase === 'rally') for (const c of G.contacts) { const p = who(c.b.owner); if (p && !p.gone) add(c.b.owner, c.t + p.lag + (typeof p.aim === 'function' ? p.aim(n) : p.aim) + g() * p.sd) } }
    for (const p of plan) { if (p.press) { if (t >= p.press) { p.press = 0; p.sent = 3; G.press(p.id, t) } continue } if (!p.sent && t >= p.T - 65) { p.sent = 1; G.swing(p.id, p.T + g() * 20, p.n, t) } if (p.sent === 1 && t >= p.T + 50) { p.sent = 2; G.confirm(p.id, p.n, p.T, p.pw, p.rise) } }
  }
  return { G, ev, on, balls, min: (t - start) / 6e4, over: G.phase === 'over', won: G.games[1] > G.games[-1], points: ev.filter(e => e.type === 'point') }
}
/** Many matches, everybody new to it each time. Percentages are for the side nearest the camera. hit: of the balls people could reach, soon: in the first six shots, out: balls out of reach. */
export function many(Tennis, people, o = {}, N = 200, each = () => {}) {
  const M = Array.from({ length: N }, () => match(Tennis, people, o)).map(m => (each(m), m)), pts = M.flatMap(m => m.points), pc = (a, b) => Math.round(100 * a / Math.max(1, b)), B = M.flatMap(m => m.balls), near = B.filter(b => !b.out), soon = near.filter(b => b.r <= 6), lost = pts.filter(p => p.side < 0), got = pts.filter(p => p.side > 0), R = pts.map(p => p.rally).sort((a, b) => a - b)
  return { wins: pc(M.filter(m => m.won).length, N), points: pc(got.length, pts.length), first2: pc(M.filter(m => m.points.slice(0, 2).some(p => p.side > 0)).length, N), rally: +avg(R).toFixed(1), top: R[Math.floor(R.length * .95)], longest: R.at(-1), min: +avg(M.map(m => m.min)).toFixed(1), each: +(pts.length / N).toFixed(1), lostToGood: pc(lost.filter(p => p.good).length, lost.length), wonByGood: pc(got.filter(p => p.good).length, got.length), hit: pc(near.filter(b => b.hit).length, near.length), soon: pc(soon.filter(b => b.hit).length, soon.length), out: pc(B.length - near.length, B.length), whiffs: +(M.reduce((a, m) => a + m.ev.filter(e => e.type === 'whiff').length, 0) / N).toFixed(1), stuck: M.filter(m => !m.over).length }
}
