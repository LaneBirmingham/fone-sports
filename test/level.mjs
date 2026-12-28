// Finding how good a picture a machine can draw, on made-up machines: it has to settle within seconds, blame the right half of the machine, and then leave the picture alone.
import assert from 'assert'; import { Level, HOME, TV } from '../src/tv/level.ts'
let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647
/** cpu: ms of work a frame. gpu: ms for the best picture there is (the share of each step is not quite what the finder expects). sync: ms between two pictures of the screen. stuck: ms lost to something the page can't see. timer: whether the graphics time can be read. calm: when a change goes unnoticed. */
function machine({ tv = true, cpu = 5, gpu = 10, sync = 1000 / 60, timer = true, noise = .12, secs = 60, screen = 1080, calm = () => true, shadows = 3, wrong = 1, stuck = 0, later }) {
  const L = new Level(tv, screen), log = []; let t = 0, n = 0, late = 0, frames = 0
  while (t < secs * 1000) {
    if (later && t > later.at * 1000) { ({ cpu = cpu, gpu = gpu } = later) }
    const c = (cpu + (L.step.sun === 2 ? shadows : 0)) * (1 + (rnd() - .5) * noise), k = L.step.cost, top = L.steps.at(-1).cost, g = gpu * (k / top) ** wrong * (1 + (rnd() - .5) * noise) * (rnd() < .01 ? 2 : 1), aim = L.aim(sync), gap = Math.ceil(Math.max(c, g, stuck, aim - sync * .5) / sync - 1e-6) * sync; t += gap; frames++; if (t > (secs - 15) * 1000 && gap > aim * 1.3) late++
    if (L.feed({ gap, busy: c, gpu: timer && n++ % 3 === 0 ? g : null }, sync, calm(t))) log.push({ t: +(t / 1000).toFixed(1), at: L.step.name, half: L.half, why: L.why })
  }
  return { L, log, last: log.at(-1)?.t ?? 0, late: late / frames, name: L.step.name }
}
const see = (name, o) => { const r = machine(o); console.log(name.padEnd(44), `${r.name}${r.L.half ? ', every other' : ''}`.padEnd(24), `held back by ${r.L.limit || 'nothing'}`.padEnd(26), r.log.map(l => `${l.t}s ${l.at}${l.half ? '/2' : ''}`).join(' > ')); return r }

// ---- TVs. gpu is for 1080p with the simple set
let r = see('TV: Chromecast, graphics too slow', { cpu: 20, gpu: 85 }); assert(r.name.startsWith('540p')); assert(r.log[0].t < 4, 'down before the first ball'); assert.equal(r.log.length, 1, 'in one go'); assert(r.L.half)
r = see('TV: just fits as it starts', { cpu: 18, gpu: 55 }); assert.equal(r.name, '720p'); assert.equal(r.log.length, 0, 'nothing to change')
r = see('TV: SHIELD, room to spare', { cpu: 9, gpu: 14 }); assert.equal(r.name, '1080p'); assert(r.log[0].t < 6); assert(r.log.length <= 3)
r = see('TV: strong, room for every frame', { cpu: 4, gpu: 6 }); assert.equal(r.name, '1080p'); assert(!r.L.half, '60 a second'); assert(r.last < 25)
r = see('TV: processor too slow, graphics fine', { cpu: 45, gpu: 40 }); assert.equal(r.name, '720p', 'not blurred for nothing'); assert.equal(r.L.limit, 'processor')
r = see('TV: the same, graphics time unknown', { cpu: 45, gpu: 40, timer: false }); assert.equal(r.name, '720p'); assert.equal(r.L.limit, 'processor')
r = see('TV: slow graphics, time unknown', { cpu: 15, gpu: 110, timer: false }); assert(TV.findIndex(s => s.name === r.name) < 3); assert.equal(r.L.limit === 'processor', false)
r = see('TV: slow somewhere it can’t see', { cpu: 12, gpu: 20, timer: false, stuck: 48 }); assert.equal(r.name, '720p', 'a smaller picture that didn’t help is undone'); assert(r.log.length <= 2)
r = see('TV: a screen of 50 a second', { cpu: 15, gpu: 45, sync: 20 }); assert.equal(r.name, '720p'); assert(Math.abs(r.L.aim(20) - 40) < .1); assert.equal(r.log.length, 0)
r = see('TV: a screen of 720 lines', { cpu: 9, gpu: 14, screen: 720 }); assert.equal(r.name, '720p'); assert.equal(r.L.steps.length, 4)
r = see('TV: gets hot after half a minute', { cpu: 15, gpu: 26, secs: 120, later: { at: 30, gpu: 90 } }); assert(TV.findIndex(s => s.name === r.name) < 3); assert(r.log.length <= 4)

// ---- computers. gpu is for today's full picture
r = see('computer: strong', { tv: false, cpu: 4, gpu: 6 }); assert.equal(r.name, 'full'); assert.equal(r.log.length, 0)
r = see('computer: graphics too slow', { tv: false, cpu: 5, gpu: 34 }); assert.notEqual(r.name, 'full'); assert(r.last < 5 || r.log.length < 4); assert.equal(r.L.half, false)
r = see('computer: very slow graphics', { tv: false, cpu: 6, gpu: 160 }); assert.equal(r.L.half, true); assert(r.log.length < 5)
r = see('computer: processor too slow', { tv: false, cpu: 24, gpu: 8 }); assert.equal(r.L.steps[r.L.at].tall, 1, 'the picture stays sharp'); assert.equal(r.L.half, true); assert.equal(r.L.limit === 'graphics', false)
r = see('computer: 144 pictures a second', { tv: false, cpu: 4, gpu: 6, sync: 1000 / 144 }); assert.equal(r.name, 'full'); assert.equal(r.log.length, 0)

// ---- never while somebody might notice, and never back and forth
{ const calm = t => t % 9000 < 1500; const L = machine({ cpu: 20, gpu: 85, calm }); for (const l of L.log) assert(calm(l.t * 1000) || calm(l.t * 1000 - 60), 'only when it’s quiet'); assert(L.log.length) }
let most = 0; for (let i = 0; i < 400; i++) { const tv = rnd() < .6, o = { tv, cpu: 3 + rnd() * 40, gpu: 4 + rnd() ** 2 * (tv ? 110 : 90), sync: [16.67, 16.67, 20, 33.3, 8.33][Math.floor(rnd() * 5)], timer: rnd() < .7, noise: .05 + rnd() * .5, wrong: .7 + rnd() * .6, secs: 240 }, m = machine(o), flips = m.log.filter((l, i) => i > 1 && l.at === m.log[i - 2].at && l.half === m.log[i - 2].half).length
  most = Math.max(most, m.log.length); assert(m.log.length <= 9 && flips <= 4, `goes back and forth: ${JSON.stringify(o)} ${JSON.stringify(m.log)}`) } console.log('400 machines for four minutes each: at most', most, 'changes')

// ---- everyone at once, or taking turns
{ const weak = machine({ cpu: 20, gpu: 85 }).L, strong = machine({ cpu: 7, gpu: 14 }).L, home = new Level(false); assert(!weak.can(4) && !weak.can(2), 'too heavy: they take turns'); assert(strong.can(4) && strong.can(2)); assert(home.can(4), 'a computer keeps the split'); assert(!new Level(true).can(2), 'nothing known yet') }
for (const S of [TV, HOME]) assert(S.every((s, i) => !i || s.cost > S[i - 1].cost), 'each step costs more than the one below')
console.log('ok')
