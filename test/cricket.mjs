// Thousands of balls through the real rules with simulated batters, bowlers and catchers, checking the balance feels like a backyard.
// Name some of balance, timing, catching, gone and words to run only those.
import assert from 'assert'; import { Cricket } from '../src/sports/cricket-rules.ts'; import { Timing } from '../src/sports/timing.ts'
let s = +process.argv[2] || 9; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd())
const check = process.argv.includes('--check'), parts = process.argv.filter(a => ['balance', 'timing', 'catching', 'gone', 'words'].includes(a)), on = p => !parts.length || parts.includes(p)
/** lag: how late somebody always is · fresh: strangers every match, with nothing learned yet · taps: when a catcher taps, given the catch and the hit · gone: whose phone is away, now */
function run({ people, sd, lag = 0, matches = 150, rise = .25, tag, fresh = false, taps = c => [c.t + lag + g() * 130], gone }) {
  const how = {}, st = { balls: 0, inn: 0, runs: 0, outs: 0, bot: 0, botInn: 0, wins: 0, chances: 0, held: 0, ms: 0, each: Array(people).fill(0), won: Array(people).fill(0) }; let tm = new Timing(), n = 0, longest = 0
  for (let m = 0; m < matches; m++) {
    const P = ['a', 'b', 'c', 'd'].slice(0, people).map(id => ({ id, name: id, phone: id })); let plan = [], G, t = 0, phase = '', ph0 = 0, who = ''; if (fresh) tm = new Timing()
    const away = new Set(), here = id => !away.has(id)
    G = new Cricket(P, people > 2 ? 6 : 12, tm, e => {
      if (e.type === 'result') { if (who && e.out) assert.equal(e.how.split(/ by |bounce, /)[1], who, 'the catch belongs to who made it'); who = ''; st.balls++; const k = e.how.replace(/ by .*|, [A-Z a-z]+$/, m => m.startsWith(', auto') || m.startsWith(', three') ? m : ''); how[k + (e.saved ? ' (saved)' : '')] = (how[k + (e.saved ? ' (saved)' : '')] ?? 0) + 1 }
      if (e.type === 'chance' && e.f.owner) { st.chances++; for (const at of taps({ t: e.t, hit: G.hitAt })) plan.push({ tap: e.f.owner, at }) } if (e.type === 'mark' && e.kind === 'caught') { const o = G.fielders.find(f => f.name === e.who)?.owner; if (o && !away.has(o)) { st.held++; who = o } }
      if (e.type === 'runup') plan.push({ id: G.bowler, at: G.tr + lag + g() * 70, n: ++n }); if (e.type === 'release' && G.batter.id && Math.abs(G.lx) < .85) plan.push({ id: G.batter.id, at: 0, n: ++n, bat: 1 }) }, 0, rnd)
    for (; t < 12 * 6e4 && G.phase !== 'over'; t += 16.7) {
      if (gone) for (const p of P) { const a = gone(p.id, G); if (a) away.add(p.id); else away.delete(p.id); G.lend(p.id, a, t) }
      G.tick(t); if (G.phase !== phase) { longest = Math.max(longest, t - ph0); phase = G.phase; ph0 = t }
      const b = G.ballAt(t); if (b) assert(b.every(Number.isFinite), 'ball ' + b); for (const f of G.fielders) assert(Math.abs(f.x) < 14 && f.z > -16 && f.z < 16, 'fielder ' + [f.x, f.z])
      for (const p of plan) { if (!here(p.id ?? p.tap)) { p.done = 2; continue } if (p.bat && !p.at) p.at = G.tc + lag + g() * sd * (G.ball === 'slow' ? 1.25 : 1); if (p.tap) { if (t >= p.at && !p.done) { p.done = 1; G.tap(p.tap, p.at) } continue } if (!p.id || p.done === 2) continue; if (!p.done && t >= p.at - 60) { p.done = 1; G.swing(p.id, p.at + g() * 25, p.n, t) } if (p.done === 1 && t >= p.at + 60) { p.done = 2; G.confirm(p.id, p.n, p.at, Math.min(1, Math.max(0, .52 + g() * .2)), rise + g() * .3) } }
      if (plan.length > 40) plan = plan.slice(-30)
    }
    assert.equal(G.phase, 'over', 'match never ended'); st.ms += t; for (const b of G.order) { if (b.id) { st.inn++; st.runs += b.runs; st.outs += b.outs } else { st.botInn++; st.bot += b.runs } } if (people === 1 && G.order[0].runs > G.order[1].runs) st.wins++
    G.order.slice(0, people).forEach((b, i, all) => { st.each[i] += b.runs / matches; if (all.every(o => o === b || o.runs < b.runs)) st.won[i] += 1 / matches })
  }
  const r = { tag, sd, minutes: +(st.ms / matches / 6e4).toFixed(1), perInnings: +(st.runs / st.inn).toFixed(1), outs: +(st.outs / st.inn).toFixed(2), baz: st.botInn ? +(st.bot / st.botInn).toFixed(1) : undefined, beatBaz: people === 1 ? +(st.wins / matches).toFixed(2) : undefined, chances: +(st.chances / matches).toFixed(1), held: +(st.held / Math.max(1, st.chances)).toFixed(2), longestPhase: Math.round(longest), each: people > 1 ? st.each.map(v => +v.toFixed(1)) : undefined, won: people > 1 ? st.won.map(v => +v.toFixed(2)) : undefined }
  console.log(JSON.stringify(r)); console.log('  ', Object.entries(how).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / st.balls).toFixed(1)}%`).join(' · ')); return r
}
if (on('balance')) {
  const a = run({ people: 1, sd: 100, tag: 'solo' }), b = run({ people: 1, sd: 140, tag: 'solo, new' }), c = run({ people: 2, sd: 100, tag: 'two' }), d = run({ people: 4, sd: 110, tag: 'four' }), e = run({ people: 1, sd: 45, tag: 'solo, sharp' }), f = run({ people: 1, sd: 100, rise: .8, tag: 'slogger' })
  if (check) { assert(a.perInnings > 14 && a.perInnings < 34); assert(a.outs > .7 && a.outs < 1.8); assert(e.perInnings > a.perInnings && a.perInnings > b.perInnings); assert(a.beatBaz > .5 && a.beatBaz < .9); for (const r of [a, b, c, d]) assert(r.longestPhase < 12500, r.tag) }
}
// Somebody who is always late or early is met halfway within a few balls; the players who already did well do no better for it.
if (on('timing')) {
  const solo = (tag, sd, lag = 0) => run({ people: 1, sd, lag, matches: 300, fresh: true, tag }), late = solo('300 late', 80, 300), early = solo('300 early', 80, -300), keen = solo('keen', 45), usual = solo('usual', 80), fresh = solo('beginner', 140)
  /** what is learned from somebody who is off by lag, give or take sd: how far it is from the truth after a few swings, and how much it moves from one to the next */
  const learned = (lag, sd) => { let off = 0, move = 0, k = 0; for (let i = 0; i < 500; i++) { const T = new Timing(); let was = 0; for (let j = 0; j < 20; j++) { T.learn('a', lag + g() * sd); const b = T.bias('a'); if (j > 3) { off += (b - lag) ** 2; move += (b - was) ** 2; k++ } was = b } } return [Math.sqrt(off / k), Math.sqrt(move / k)].map(Math.round) }
  const steady = [80, 140, 220].map(sd => learned(0, sd)), habit = [300, -300].map(l => learned(l, 80)); 
  /** the same, for swings that change along the way: how far from the truth it ends up */
  const ends = (n, swing, truth) => { let off = 0; for (let i = 0; i < 300; i++) { const T = new Timing(); for (let j = 0; j < n; j++) T.learn('a', swing(j)); off += (T.bias('a') - truth) ** 2 } return Math.round(Math.sqrt(off / 300)) }
  const wild = ends(4, j => j === 1 || j === 2 ? 400 : g() * 80, 0), once = ends(3, j => j ? g() * 80 : 450, 0), passed = ends(14, j => (j < 8 ? 0 : 300) + g() * 80, 300), back = ends(14, j => (j < 8 ? 300 : 0) + g() * 80, 0); console.log('after two wild swings', wild, 'one', once, 'passed to somebody late', passed, 'and back', back)
  console.log('learned from scatter alone (off, step)', JSON.stringify(steady), 'from 300 ms off', JSON.stringify(habit))
  if (check) {
    for (const r of [late, early]) assert(r.perInnings >= 12 && r.beatBaz >= .3 && r.beatBaz < usual.beatBaz, r.tag); assert(keen.beatBaz > .8 && keen.beatBaz < .95); assert(usual.beatBaz > .68 && usual.beatBaz < .9); assert(fresh.beatBaz > .33 && fresh.beatBaz < .6)
    steady.forEach(([off, step], i) => assert(off < [28, 50, 69][i] && step < [14, 28, 42][i], 'learned from nothing')); for (const [off] of habit) assert(off < 70, 'slow to learn'); assert(wild < 90 && once < 50, 'fooled by a wild swing'); assert(passed < 60 && back < 60, 'stuck with whoever had the phone before')
  }
}
// The tap nearest the green counts, one at the buzz is forgiven, and drumming on the phone holds some but far from all.
if (on('catching')) {
  const every = ms => c => Array.from({ length: Math.ceil((c.t + 300 - c.hit - 350) / ms) }, (_, i) => c.hit + 350 + i * ms), hands = (tag, taps) => run({ people: 2, sd: 90, matches: 100, tag, taps }).held
  const well = hands('taps on green', c => [c.t + g() * 100]), twice = hands('taps at the buzz, then on green', c => [c.hit + 350 + rnd() * 150, c.t + g() * 100]), buzz = hands('taps at the buzz only', c => [c.hit + 350 + rnd() * 150]), drum = [150, 250, 400].map(ms => hands(`taps every ${ms} ms`, every(ms)))
  if (check) { assert(well > .85 && twice > .75 && buzz < .15); for (const d of drum) assert(d > .25 && d < .56 && d < well - .35, 'drumming ' + d) }
}
// A phone that drops out: a local plays for it, so the match stays a match, and whoever comes back has the bat at once.
if (on('gone')) {
  const two = (tag, gone) => run({ people: 2, sd: 90, matches: 150, fresh: true, tag, gone }), both = two('both here'), noB = two('second gone', id => id === 'b'), noA = two('first gone', id => id === 'a'), some = two('first gone for four balls', (id, G) => id === 'a' && G.at === 0 && G.left < 9 && G.left > 4)
  if (check) { assert(noB.each[1] > 10 && noA.each[0] > 10 && some.each[0] > both.each[0] * .75, 'nobody bats for them'); assert(noB.won[1] > .1 && noA.won[0] > .1 && some.won[0] > .3, 'no match left') }
  // everybody leaves at some moment of a full house, for good or for a while
  for (let m = 0; m < 40; m++) { let t = 0, off = false; const P = ['Ann', 'Bob', 'Cat', 'Dan'].map(name => ({ id: name, name, phone: name })), G = new Cricket(P, 6, new Timing(), () => {}, 0, rnd); for (; t < 6e5 && G.phase !== 'over'; t += 16.7) { off = t > 4000 + m * 230 && (m % 2 || t < 24000 + m * 230); for (const p of P) G.lend(p.id, off, t); G.tick(t) } assert.equal(G.phase, 'over', 'it plays on by itself') }
  const said = []; let shot = 0, t = 0; const G = new Cricket([{ id: 'a', name: 'Ann', phone: 'a' }, { id: 'b', name: 'Bob', phone: 'b' }], 12, new Timing(), e => { if (e.type === 'sub') said.push(`${e.id} ${e.job} ${e.name}`); if (e.type === 'shot') shot++ }, 0, rnd), to = f => { while (!f() && t < 1e5) G.tick(t += 16.7); assert(f(), 'never came') }
  G.lend('a', true, t); assert.match(said.at(-1), /^a bat (?!null)/, 'somebody bats for them'); to(() => G.phase === 'runup'); G.swing('b', G.tr, 1, G.tr - 60); G.confirm('b', 1, G.tr, .5, 0); G.lend('a', false, t); to(() => G.phase === 'flight'); assert(!shot)
  to(() => t > G.tc - 60); G.swing('a', G.tc, 1, t); G.confirm('a', 1, G.tc, .5, .2); assert.equal(G.bat?.n, 1, 'back with the bat in the same ball'); to(() => G.phase === 'break'); assert.match(said.at(-1), /^a bat null/, 'and the body is theirs again for the next')
}
// What it says about a swing is true, also for a ball that has gone; and "swing bigger" is only for somebody who is really trying.
if (on('words')) {
  /** a match for one: at each ball act gets the moment to hit it. Gives what was said and how often bigger was asked for */
  const said = (lag, act) => { let big = 0, late = 0, early = 0, n = 0, todo = [], t = 0, G; const tm = new Timing(), P = [{ id: 'a', name: 'a', phone: 'a' }]; G = new Cricket(P, 12, tm, e => { if (e.type === 'bigger') big++; if (e.type === 'release' && G.batter.id) todo.push(...act(G)); if (e.type === 'miss' && e.swung && G.batter.id) { const off = G.swungFor - G.tc - G.wasBias; assert(Math.abs(off) > 180 && Math.sign(off) === Math.sign(e.e), `said ${e.e}, was ${off}`); e.e > 0 ? late++ : early++ } }, 0, rnd)
    for (; t < 3e5 && !G.at; t += 16.7) { G.tick(t); todo = todo.filter(q => { q.T ??= G.tc + q.off + lag; if (t < q.T - 20) return true; if (q.small) { G.small('a', q.T); G.small('a', q.T) /* it comes by both routes */ } else { G.swungFor = q.T; G.wasBias = tm.bias('a'); G.swing('a', q.T, ++n, t); G.confirm('a', n, q.T, .5, .1) } return false }) } return { big, late, early } }
  const many = (lag, act) => { const r = { big: 0, late: 0, early: 0 }; for (let i = 0; i < 60; i++) { const q = said(lag, act); for (const k in r) r[k] += q[k] } return r }
  const slow = many(300, () => [{ off: g() * 90 }]), hasty = many(-300, () => [{ off: g() * 90 }]), wild = many(0, () => [{ off: g() * 260 }]), small = many(0, () => [{ off: -420, small: 1 }, { off: g() * 80, small: 1 }]), walk = many(0, G => Array.from({ length: 7 }, (_, i) => ({ T: G.bowledAt + i * 450 + rnd() * 90, small: 1 }))), early = many(0, G => [{ T: G.bowledAt + 60, small: 1 }]), fine = many(0, () => [{ off: -420, small: 1 }, { off: g() * 80 }])
  console.log('words', JSON.stringify({ slow, hasty, wild, small, walk, early, fine })); if (check) { assert(slow.late > slow.early && hasty.early > hasty.late); assert(small.big >= 55 && small.big <= 65, 'asked once'); assert(!walk.big && !early.big && !fine.big, 'nagged') }
}
