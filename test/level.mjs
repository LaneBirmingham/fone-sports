// Finding how good a picture a machine can draw, on made-up machines: it has to settle within seconds, blame the right half of the machine, and then leave the picture alone.
import assert from 'assert'; import { Level, HOME, TV } from '../src/tv/level.ts'
let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647
/** cpu: ms of work a frame. gpu: ms for the best picture there is (the share of each step is not quite what the finder expects). sync: ms between two pictures of the screen. stuck: ms lost to something the page can't see. timer: whether the graphics time can be read. calm: when a change goes unnoticed. */
function machine({ tv = true, cpu = 5, gpu = 10, sync = 1000 / 60, timer = true, noise = .12, secs = 60, screen = 1080, fake /* what the driver says instead of the truth */, slowly = 0 /* s: how long everything takes three times as long, as while the page loads */, calm = () => true, shadows = 3, wrong = 1, stuck = 0, copy = 0 /* the picture is copied by hand: ms to fetch and put up 1080 lines once the graphics are done */, round = 0 /* ms more to fetch it later than at once */, later }) {
  const L = new Level(tv, screen), log = []; let t = 0, n = 0, late = 0, frames = 0
  while (t < secs * 1000) {
    if (later && t > later.at * 1000) { ({ cpu = cpu, gpu = gpu } = later) }
    const load = t < slowly * 1000 ? 3 : 1, c = load * (cpu + (L.step.sun === 2 ? shadows : 0)) * (1 + (rnd() - .5) * noise), k = L.step.cost, top = L.steps.at(-1).cost, g = load * gpu * (k / top) ** wrong * (1 + (rnd() - .5) * noise) * (rnd() < .01 ? 2 : 1), aim = L.aim(sync), size = (Math.min(k_(L), screen) / 1080) ** 2, still = !copy ? 0 : L.beats ? Math.max(0, c + g - Math.max(c, L.beats * sync)) * .5 : g + 3, took = copy && copy * size + 1 + still + (L.beats ? round : 0), gap = Math.ceil(Math.max(c + took, g, stuck, aim - sync * .5) / sync - 1e-6) * sync; t += gap; frames++; if (t > (secs - 15) * 1000 && gap > aim * 1.3) late++
    if (L.feed({ gap, busy: c + took, copy: took, gpu: timer && n++ % 3 === 0 ? fake ?? g : null }, sync, calm(t))) log.push({ t: +(t / 1000).toFixed(1), at: L.step.name, half: L.half, beats: L.beats, why: L.why })
  }
  return { L, log, last: log.at(-1)?.t ?? 0, late: late / frames, name: L.step.name }
}
const k_ = L => L.step.tall > 1 ? L.step.tall : L.step.tall * 1080
const see = (name, o) => { const r = machine(o); console.log(name.padEnd(44), `${r.name}${r.L.half ? ', every other' : ''}`.padEnd(24), `held back by ${r.L.limit || 'nothing'}`.padEnd(26), r.log.map(l => `${l.t}s ${l.at}${l.half ? '/2' : ''}${o.copy ? '+' + l.beats : ''}`).join(' > ')); return r }

// ---- TVs. gpu is for 1080p with the simple set
let r = see('TV: Chromecast, graphics too slow', { cpu: 20, gpu: 85 }); assert(r.L.step.tall < 720); assert(r.log[0].t < 4, 'down before the first ball'); assert.equal(r.log.length, 1, 'in one go'); assert(r.L.half)
r = see('TV: just fits as it starts', { cpu: 18, gpu: 55 }); assert.equal(r.name, '720p'); assert.equal(r.log.length, 0, 'nothing to change')
r = see('TV: SHIELD, room to spare', { cpu: 9, gpu: 14 }); assert.equal(r.name, '1080p'); assert(r.log[0].t < 6); assert(r.log.length <= 3)
r = see('TV: strong, room for every frame', { cpu: 4, gpu: 6 }); assert.equal(r.name, '1080p'); assert(!r.L.half, '60 a second'); assert(r.last < 25)
r = see('TV: processor too slow, graphics fine', { cpu: 45, gpu: 40 }); assert.equal(r.name, '720p', 'not blurred for nothing'); assert.equal(r.L.limit, 'processor')
r = see('TV: the same, graphics time unknown', { cpu: 45, gpu: 40, timer: false }); assert.equal(r.name, '720p'); assert.equal(r.L.limit, 'processor')
r = see('TV: slow graphics, time unknown', { cpu: 15, gpu: 110, timer: false }); assert(r.L.step.tall < 720); assert.equal(r.L.limit === 'processor', false)
r = see('TV: slow somewhere it can’t see', { cpu: 12, gpu: 20, timer: false, stuck: 48 }); assert.equal(r.name, '720p', 'a smaller picture that didn’t help is undone'); assert(r.log.length <= 2)
r = see('TV: a screen of 50 a second', { cpu: 15, gpu: 45, sync: 20 }); assert.equal(r.name, '720p'); assert(Math.abs(r.L.aim(20) - 40) < .1); assert.equal(r.log.length, 0)
r = see('TV: a screen of 720 lines', { cpu: 9, gpu: 14, screen: 720 }); assert.equal(r.name, '720p'); assert.equal(r.L.steps.at(-1).name, '720p')
r = see('TV: gets hot after half a minute', { cpu: 15, gpu: 26, secs: 120, later: { at: 30, gpu: 90 } }); assert(r.L.step.tall < 720); assert(r.log.length <= 4)

r = see('TV: slow graphics, time unknown, in play', { cpu: 15, gpu: 110, timer: false, calm: t => t % 9000 > 7500 }); assert(r.L.step.tall < 720, 'a change that has to wait for a quiet moment still comes')
r = see('TV: slow graphics, timer says next to nothing', { cpu: 12, gpu: 110, fake: .02 }); assert(r.L.step.tall < 720, 'not believed'); assert(r.late < .1)
r = see('TV: fast, timer says nonsense', { cpu: 9, gpu: 14, fake: 400 }); assert(r.L.step.tall >= 720)
r = see('TV: less than three pictures a second', { cpu: 30, gpu: 1700 }); assert.equal(r.name, '432p bare', 'that slow is still a frame')
r = see('TV: a slow start, then fine', { cpu: 9, gpu: 14, slowly: 1.5, timer: false }); assert(r.L.step.tall >= 720, 'not judged by how it loaded')
r = see('TV: a slower start', { cpu: 14, gpu: 26, slowly: 6, timer: false, secs: 120 }); assert(r.L.step.tall >= 720, 'gets another chance')

// ---- pictures copied by hand: fetching at once is seen soonest, and what copying costs goes with the size of the picture
r = see('copied: SHIELD', { cpu: 9, gpu: 14, copy: 16.5 }); assert.equal(r.name, '900p', 'copying 1080 lines leaves too little for the game'); assert(r.L.half && r.L.beats === 1 && r.late < .02 && r.log.length <= 4)
r = see('copied: SHIELD, a busy game', { cpu: 16, gpu: 20, copy: 16.5 }); assert(/720|540/.test(r.name) && r.L.half && r.late < .02)
r = see('copied: SHIELD, graphics time unknown', { cpu: 9, gpu: 14, copy: 16.5, timer: false }); assert.equal(r.name, '900p'); assert(r.L.half && r.late < .02 && r.log.length <= 4)
r = see('copied: a strong machine', { cpu: 3, gpu: 3, copy: 3 }); assert.equal(r.L.beats, 0, 'fetched at once'); assert.equal(r.name, '1080p'); assert(r.late < .02)
r = see('copied: slow to copy', { cpu: 14, gpu: 14, copy: 50 }); assert(r.L.step.tall < 720, 'a smaller picture, as that is what costs'); assert(r.late < .05)
r = see('copied: a slow page, whatever the picture', { cpu: 45, gpu: 14, copy: 4 }); assert.equal(r.L.limit, 'processor'); assert.equal(r.name, '720p', 'not blurred for nothing'); assert.equal(r.L.beats, 1, 'nor later for nothing')
r = see('copied: fetching later is dearer', { cpu: 20, gpu: 3, copy: 12, round: 14 }); assert.equal(r.L.beats, 0); assert(r.late < .02)
r = see('copied: slow graphics', { cpu: 12, gpu: 85, copy: 10 }); assert(r.L.step.tall < 720); assert(r.late < .1)

// ---- A SHIELD as it told of itself, where nothing times the graphics: only the wait for them is known, and that is 17 ms however little they do.
{ /** ms of page time without copying, the wait for the graphics, how many seconds, how unlike a steady game: stops, or everything slow */
  const L = new Level(true, 1078), log = [], play = (js, fence, secs, gap = 0, copy = 0) => { for (let t = 0, n = 0; t < secs * 1000; n++) { const mp = Math.min(L.step.tall, 1078) ** 2 * 16 / 9 / 1e6, c = copy || .6 + mp * 7.2 + Math.max(0, mp - 1) * 1.2, busy = (js + c) * (1 + (rnd() - .5) * .2), g = Math.max(Math.ceil(busy / 16.67) * 16.67, 33.33, gap * rnd() * 2); t += g; if (L.feed({ gap: g, busy, copy: c, gpu: n % 6 ? null : fence * (1 + (rnd() - .5) * .2), rough: true }, 16.67, true)) log.push(L.step.name) } return L.step.name }
  L.feed({ gap: 3353, busy: 6, gpu: 42, rough: true, copy: 33 }, 16.67, true); const loaded = play(6, 42, 5, 120, 25), lobby = play(6, 17, 25); L.fresh(); const begin = play(10, 87, 3, 0, 28); L.fresh(); const bowling = play(4.5, 16, 60), cricket = play(6.4, 17, 60)
  console.log('a SHIELD: loading', loaded, '| lobby', lobby, '| a game begins', begin, '| bowling', bowling, '| cricket', cricket, '|', log.join(' > ')); assert(+lobby.slice(0, -1) >= 900 && +bowling.slice(0, -1) >= 900 && +cricket.slice(0, -1) >= 900, 'sharp once it’s steady, whatever loading was like'); assert(log.length < 12) }

// ---- what the page knows of the picture's delay is taken off every swing at once, and never learned as somebody's habit
{ const { Timing } = await import('../src/sports/timing.ts'), A = new Timing(), B = new Timing(); B.late = 33; for (let i = 0; i < 12; i++) { const raw = 60 + (rnd() - .5) * 80; A.learn('a', raw); B.learn('a', raw + 33) } assert(Math.abs(B.bias('a') - 33 - A.bias('a')) < 1e-9, 'the habit is the same'); B.late = 0; assert(Math.abs(B.bias('a') - A.bias('a')) < 1e-9, 'a change counts from the next swing'); assert.equal(B.bias(null), 0) }

// ---- the graphics gave up
{ const L = new Level(true), at = L.at; L.fail(); assert(L.at === at - 1 && L.half, 'a TV device comes back lower'); for (let i = 0; i < 9000; i++) L.feed({ gap: 33.3, busy: 3, gpu: 2 }, 16.67, true); assert.equal(L.at, at - 1, 'and stays there'); L.fail(); assert.equal(L.at, 0); const H = new Level(false), full = H.at; H.fail(); assert.equal(H.at, full, 'a computer that slept comes back as it was'); H.fail(); assert.equal(H.at, 0) }

// ---- the screen's beat, which everything above takes as given
{ const { Clock } = await import('../src/tv/clock.ts'), real = performance.now; let T = 0; performance.now = () => T
  /** js: ms of work a frame. jit: how unevenly the browser tells the time */
  const beat = (hz, js, jit = 0) => { const c = new Clock({ getExtension: () => null }), v = 1000 / hz; c.bell.port1.close(); let free = 0; for (let t = 0; t < 12000;) { t = Math.ceil(Math.max(t + .001, free) / v) * v; T = t; free = t + .3; if (c.due(t + (rnd() - .5) * jit, new Level(true).aim(c.sync))) c.js = js, free = t + js } return c.sync }
  const aim = s => new Level(true).aim(s); for (const hz of [24, 30, 50, 60, 120]) for (const js of [4, 12, 22]) { const want = aim(1000 / hz), got = aim(beat(hz, js)); assert(Math.abs(got - want) < 1.5, `a screen of ${hz} with ${js} ms of work: every ${got}, not ${want}`) }
  for (const hz of [50, 60]) for (const js of [6, 12, 22]) for (let i = 0; i < 20; i++) { const want = aim(1000 / hz), got = aim(beat(hz, js, 5)); assert(Math.abs(got - want) < 3, `unevenly told, ${hz} with ${js}: every ${got}, not ${want}`) } 
  { const c = new Clock({ getExtension: () => null }); c.bell.port1.close(); T = 0; c.js = 4; c.more = 28; for (let i = 0, t = 0; i < 400; i++) { t += i % 2 ? 33.3 : 50; T = t; c.due(t, 33.3); c.js = 4 } assert(Math.abs(c.sync - 16.67) < 1, `copying makes it late, now two beats and now three: that’s no slow screen: ${c.sync}`) }
  performance.now = real; console.log('screens of 24, 30, 50, 60 and 120 a second are told apart, also by a busy machine') }

// ---- computers. gpu is for today's full picture
r = see('computer: strong', { tv: false, cpu: 4, gpu: 6 }); assert.equal(r.name, 'full'); assert.equal(r.log.length, 0)
r = see('computer: graphics too slow', { tv: false, cpu: 5, gpu: 34 }); assert.notEqual(r.name, 'full'); assert(r.last < 5 || r.log.length < 4); assert.equal(r.L.half, false)
r = see('computer: very slow graphics', { tv: false, cpu: 6, gpu: 160 }); assert.equal(r.L.half, true); assert(r.log.length < 5)
r = see('computer: processor too slow', { tv: false, cpu: 24, gpu: 8 }); assert.equal(r.L.steps[r.L.at].tall, 1, 'the picture stays sharp'); assert.equal(r.L.half, true); assert.equal(r.L.limit === 'graphics', false)
r = see('computer: 144 pictures a second', { tv: false, cpu: 4, gpu: 6, sync: 1000 / 144 }); assert.equal(r.name, 'full'); assert.equal(r.log.length, 0)

// ---- never while somebody might notice, and never back and forth
{ const calm = t => t % 9000 < 1500; const L = machine({ cpu: 20, gpu: 85, calm }); for (const l of L.log) assert(calm(l.t * 1000) || calm(l.t * 1000 - 60), 'only when it’s quiet'); assert(L.log.length) }
let most = 0; for (let i = 0; i < 400; i++) { const tv = rnd() < .6, o = { tv, cpu: 3 + rnd() * 40, gpu: 4 + rnd() ** 2 * (tv ? 110 : 90), sync: [16.67, 16.67, 20, 33.3, 8.33][Math.floor(rnd() * 5)], timer: rnd() < .7, noise: .05 + rnd() * .5, wrong: .7 + rnd() * .6, secs: 240, copy: rnd() < .4 ? 2 + rnd() * 40 : 0 }, m = machine(o), flips = m.log.filter((l, i) => i > 1 && l.at === m.log[i - 2].at && l.half === m.log[i - 2].half).length
  most = Math.max(most, m.log.length); assert(m.log.length <= 12 && flips <= (tv ? 6 : 4), `goes back and forth: ${JSON.stringify(o)} ${JSON.stringify(m.log)}`) } console.log('400 machines for four minutes each: at most', most, 'changes')

// ---- everyone at once, or taking turns
{ const weak = machine({ cpu: 20, gpu: 85 }).L, strong = machine({ cpu: 7, gpu: 14 }).L, home = new Level(false); assert(!weak.can(4) && !weak.can(2), 'too heavy: they take turns'); assert(strong.can(4) && strong.can(2)); assert(home.can(4), 'a computer keeps the split'); assert(!new Level(true).can(2), 'nothing known yet') }
for (const S of [TV, HOME]) assert(S.every((s, i) => !i || s.cost > S[i - 1].cost), 'each step costs more than the one below')
console.log('ok'); process.exit(0)
