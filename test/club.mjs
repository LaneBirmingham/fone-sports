// The golf swing reader: gentle putts to full swings, any grip, practice swings, waggles and pauses.
import assert from 'assert'; import { ClubSwing, LEAD, TAP } from '../src/detect.ts'
let s = 5; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd()), unit = v => { const m = Math.hypot(...v); return v.map(x => x / m) }
/** angle over time as smooth moves: [ms, degrees to be at by then] */
const path = keys => t => { let a = 0, t0 = 0; for (const [ms, d] of keys) { if (t < t0 + ms) { const k = (t - t0) / ms; return a + (d - a) * k * k * k * (10 - 15 * k + 6 * k * k) } a = d; t0 += ms } return a }
function play(keys, { held = () => true, min = 60, noise = 4, roll = 0, end = 900 } = {}) { const f = path(keys), ax = unit([g(), g(), g()]), ax2 = unit([g(), g(), g()]), c = new ClubSwing(), ev = [], T = keys.reduce((a, k) => a + k[0], 0); let peak = 0
  for (let t = 0; t < T + end; t += 16.7) { const w = (f(t + 8) - f(t - 8)) / .016; peak = Math.max(peak, w * -1); const e = c.push(t, ax.map((v, i) => v * w + ax2[i] * w * roll + g() * noise), held(t), min); if (e) ev.push(e) } return { ev, peak, c, wide: Math.hypot(...ax.map((v, i) => v + ax2[i] * roll)) } }
// back 'a' degrees then through to -b
const swing = (a, back, down, b = a) => [[600, 0], [back, a], [down, -b], [500, -b * .6]]
const R = {}; for (const [name, a, back, down, min] of [['tap-in', 16, 450, 520, 35], ['putt', 32, 550, 600, 35], ['chip', 55, 650, 520, 80], ['pitch', 95, 750, 480, 80], ['full', 150, 850, 420, 80]]) {
  let ok = 0, extra = 0; const off = [], pk = [], far = []; for (let i = 0; i < 80; i++) { const k = 1 + g() * .1, r = play(swing(a * k, back, down * (1 + g() * .08)), { min, roll: .3 * rnd() }), sw = r.ev.filter(e => e.type === 'swing'), cf = r.ev.filter(e => e.type === 'confirm'); if (sw.length && cf.length) ok++; if (sw.length > 1) extra++; if (sw[0]) { off.push(sw[0].t + LEAD - (600 + back + down / 2)); pk.push(cf[0]?.peak ?? 0); far.push((cf[0]?.back ?? 0) / (a * k * r.wide)) } }
  off.sort((x, y) => x - y); pk.sort((x, y) => x - y); R[name] = { ok, extra, offMs: [off[8], off[40], off[72]].map(Math.round), far: [far.sort((x, y) => x - y)[8], far[40], far[72]].map(v => +v.toFixed(2)), degPerSec: [pk[8], pk[40], pk[72]].map(Math.round) }; assert(ok >= 79 && !extra, name + JSON.stringify(R[name])); assert(Math.abs(off[off.length >> 1]) < 45, name); assert(Math.max(1 - far[8], far[72] - 1) * a < Math.max(5, a * .12), name + ': how far back is what counts')
}
console.log(R)
const none = (n, r) => assert.equal(r.ev.length, 0, n + JSON.stringify(r.ev)), many = f => { for (let i = 0; i < 60; i++) f() }
many(() => none('practice swing', play(swing(60, 600, 500), { held: () => false, min: 80 })))
many(() => none('waggle', play([[600, 0], [250, 8], [250, -8], [250, 7], [250, 0]], { min: 35 })))
many(() => none('changing stance', play([[600, 0], [900, 40], [1300, 40]], { min: 35 })))
many(() => none('lift and lower slowly', play([[600, 0], [1600, 45], [500, 45], [2600, 0]], { min: 80 })))
many(() => none('breathing', play([[8000, 0]], { min: 35, noise: 5 })))
let paused = 0, lost = 0, whack = 0; for (let i = 0; i < 60; i++) { paused += play([[600, 0], [700, 80], [500, 80], [450, -70], [400, -50]], { min: 80 }).ev.length === 2; lost += play(swing(60, 600, 500), { held: t => t < 1150, min: 80 }).ev.length === 2; whack += play([[600, 0], [260, -150], [500, -150]], { min: 80 }).ev.length === 2 }
{ let ok = 0; for (let i = 0; i < 40; i++) { const r = play([[600, 0], [700, 95], [1500, 95], [900, 60], [450, 60], [420, -60], [400, -40]], { min: 80 }); ok += r.ev.length === 2 && Math.abs(r.ev[1].back - 60) < 7 } console.log('held at the top, then eased back down:', ok); assert(ok >= 39) }
console.log({ paused, lost, whack }); assert(paused === 60 && lost === 60 && whack === 60)
{ // whatever buzzes counts when it's swung through: just past the least it ever asks for, at a normal and a slow tempo
  const rate = (ms, thru) => { let ok = 0; for (let i = 0; i < 200; i++) { const b = TAP + 1 + 3 * rnd(), r = play([[600, 0], [ms, b], [ms * (1 + thru) / 2, -b * thru], [400, -b * thru * .5]], { min: 35, noise: 3 }); ok += r.ev.length === 2 } return ok / 200 }, R = { normal: rate(450, 1), slow: rate(800, 1), short: rate(450, .4) }; console.log('tap-ins read:', R); assert(Object.values(R).every(v => v >= .98), 'tap-ins') }
{ // too small to count is too small to buzz, on the way through as well
  let far = 0; for (let i = 0; i < 100; i++) { const c = new ClubSwing(), f = path([[600, 0], [500, 9.5], [500, -9.5], [400, 0]]); for (let t = 0; t < 2500; t += 16.7) { const e = c.push(t, [(f(t + 8) - f(t - 8)) / .016, g() * 3, g() * 3], true, 35); assert(!e); if (c.phase !== 'thru' && c.phase !== 'done') far = Math.max(far, c.far) } } console.log('9.5 degrees each way, furthest it thought:', far.toFixed(1)); assert(far < TAP) }
{ // thinking better of it: put down gently it's no shot, let go of the screen it's no shot, and there's a word about it either way
  const none = (n, note, f) => { let said = 0; for (let i = 0; i < 100; i++) { const r = f(); assert.equal(r.ev.length, 0, n + JSON.stringify(r.ev)); said += r.c.note === note } console.log(n + ': no shot, said so', said + '/100'); return said }
  for (const deg of [30, 70, 100]) for (const ms of [1000, 1200, 1600]) none(`back ${deg}, put down in ${ms} ms`, 'put down', () => play([[600, 0], [700, deg], [ms, 0], [800, 0]], { min: 80 }))
  assert(none('let go at the top, then swung', 'let go', () => play([[600, 0], [700, 70], [800, 70], [450, -60], [400, -40]], { min: 80, held: t => t < 1400 })) === 100)
  let ok = 0; for (let i = 0; i < 60; i++) { const r = play([[600, 0], [700, 70], [6000, 70], [450, -60], [400, -40]], { min: 80 }); ok += r.ev.length === 2 && Math.abs(r.ev[1].back - 70) < 10 } console.log('held at the top for 6 s, then hit:', ok + '/60'); assert(ok >= 59) }
{ // the thumb goes down while it's easing back from a practice swing: only what comes after that counts
  let ok = 0; for (let i = 0; i < 40; i++) { const r = play([[600, 0], [700, 45], [900, 14], [450, 40], [420, -30], [400, -20]], { min: 80, held: t => t > 1900 }), b = r.ev[1]?.back; ok += r.ev.length === 2 && Math.abs(b - 26) < 8 } console.log('thumb down on the way back:', ok); assert(ok >= 38) }
{ const c = new ClubSwing(); let n = 0; for (let t = 0; t < 3e5; t += 16.7) { const x = t / 1000; if (c.push(t, [45 * Math.sin(x * 6) + g() * 5, 30 * Math.sin(x * 4.1), g() * 5], true, 80)) n++ } console.log('walking about holding it, 5 min:', n); assert(n < 3) }
