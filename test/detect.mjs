// The shipping detector against (1) real recorded play and (2) simulated arms and everyday movement.
import assert from 'assert'; import fs from 'fs'; import { Detector, Path, power, LEAD } from '../src/detect.ts'
const mag = r => Math.hypot(r[1], r[2], r[3]), q = (a, p) => Math.round([...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))])
// Motion only, no identifiers: every swing in it was made by a person playing tennis.
const real = JSON.parse(fs.readFileSync(new URL('./swings.json', import.meta.url)))
{ const truth = []; for (let i = 0; i < real.length;) { if (mag(real[i]) < 1000) { i++; continue } let b = i, j = i; while (j < real.length && real[j][0] - real[b][0] < 250) { if (mag(real[j]) > mag(real[b])) b = j; j++ } truth.push(real[b][0]); i = j }
  const d = new Detector(), fires = [], conf = [], lead = [], pw = []
  for (const r of real) { const e = d.push(r[0], [r[1], r[2], r[3]], r[4]); if (e?.type === 'swing') fires.push(e.t); if (e?.type === 'confirm' && e.peak > 1000) { conf.push(e.t - e.tPeak); pw.push(power(e.peak, d.ref)) } }
  const hit = truth.filter(t => fires.some(f => f <= t && t - f < 200)); for (const t of hit) lead.push(t - Math.max(...fires.filter(f => f <= t)))
  const extra = fires.filter(f => !truth.some(t => Math.abs(t - f) < 260))
  console.log('real play', { swings: truth.length, caught: hit.length, extra: extra.length, leadMs: [q(lead, .1), q(lead, .5), q(lead, .9)], confirmAfterPeak: q(conf, .9), power: [q(pw.map(v => v * 100), 0), q(pw.map(v => v * 100), .5), q(pw.map(v => v * 100), 1)] })
  assert.equal(hit.length, truth.length); assert(extra.length <= 2); assert(Math.abs(q(lead, .5) - LEAD) < 25) }

let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd()), unit = v => { const m = Math.hypot(...v); return v.map(x => x / m) }
const mj = x => x <= 0 || x >= 1 ? 0 : 16 * x * x * (1 - x) * (1 - x), R = {}
for (const [nm, A, back] of [['gentle', 700, .5], ['normal', 1250, .35], ['hard', 1700, .3], ['hard, from far back', 1700, .5]]) { R[nm] = { n: 0, miss: 0, wrong: 0 }
  for (let u = 0; u < 60; u++) { const ax = unit([g(), g(), g()]), d = new Detector(); let t0 = 0
    for (let i = 0; i < 20; i++) { const a = unit(ax.map(v => v + g() * .35)), pk = A * (1 + g() * .08), at = t0 + 1100, f = []; for (let t = t0; t < t0 + 2200; t += 16.7) { const w = mj((t - at + 170) / 340) * pk - mj((t - at + 700) / 480) * pk * back; const e = d.push(t, a.map(v => v * w + g() * 6), 3 + Math.abs(w) / 13); if (e?.type === 'swing') f.push(e.t - at) } t0 += 2200
      if (!i) continue; // the practice swing, which nothing in a game depends on
      R[nm].n++; const ok = f.filter(x => Math.abs(x) < 180); if (!ok.length) R[nm].miss++; if (f.length > 1 || f.length > ok.length) R[nm].wrong++ } } }
console.log(R); for (const k in R) assert((R[k].miss + R[k].wrong) / R[k].n < (/far/.test(k) ? .05 : .02), k)
for (const [k, f] of Object.entries({ walking: x => [60 + 50 * Math.sin(x * 9), 2.5], wristroll: x => [260 * Math.sin(x * 3), 4], lift: x => [x % 1 < .12 ? 300 : 20, x % 1 < .12 ? 9 : 1] })) { const d = new Detector(); let n = 0; for (let t = 0; t < 6e5; t += 16.7) { const [w, a] = f(t / 1000); if (d.push(t, [w, g() * 8, g() * 8], a)?.type === 'swing') n++ } console.log(k, 'false swings in 10 min', n); assert.equal(n, 0) }
{ const p = new Path(), up = new Path(), tw = new Path(); for (let t = 0; t <= 300; t += 16) { const a = t / 300 * 2, h = a / 2; p.push(t, [0, 0, Math.sin(h), Math.cos(h)]); up.push(t, [Math.sin(h - .5), 0, 0, Math.cos(h - .5)]); tw.push(t, [0, Math.sin(h / 2), 0, Math.cos(h / 2)]) }
  console.log('rise level/up', p.rise(150).toFixed(2), up.rise(150).toFixed(2), 'twist', tw.twist(200).toFixed(0)); assert(Math.abs(p.rise(150)) < .1 && up.rise(150) > .9 && Math.abs(tw.twist(200)) > 25) }
