// Short clips before a game. They aren't recordings: each one is the real game, played by a script, so what they show is
// what happens. The phone in the corner makes the move the player should.
import { Cricket, type Ball } from '../sports/cricket-rules'
import { WINDOW } from '../sports/tennis-rules'
import type { Timing } from '../sports/timing'
import { CricketView } from './cricket'
import { BowlingView } from './bowling'
import { TennisView } from './tennis'
import { GolfView } from './golf'
import { CrokinoleView } from './crokinole'
import type { Crokinole, Disc } from '../sports/crokinole-rules'
import { BALL, CLUBS, reach } from '../sports/golf-rules'
import type { Person } from './person'
import type { Stage } from './stage'
import type { Ctx, Feel, Sport, Who } from './sport'

type Move = 'hit' | 'over' | 'tap' | 'slide' | 'roll' | 'twist' | 'up' | 'chip' | 'putt' | 'flick' | 'rail'
/** runs every frame until it says it's done */
type Run = (t: number) => boolean
type Clip = { text: string; run(h: HowTo, t: number): Run }
/** one thing to learn, in a clip or two. They play over and over until somebody presses Next. */
type Step = { who: string; title: string; clips: Clip[] }
type Yard = Pick<Ctx, 'stage' | 'tip' | 'meter'> & { bodies: Map<string, Person>; locals: Person[] }
export type HowGame = 'cricket' | 'bowling' | 'tennis' | 'golf' | 'crokinole'

const ARM = 330 // how long the phone in the corner takes to get to the moment that matters
const SLOW = .5, REST = 2600, STILL = .04, TWICE = 600 // how fast the moment that matters plays; ms of quiet before a clip starts again, and how fast that is; a second press this soon is the same press
/** ms to take in the words before anything they're about happens */
const read = (text: string) => Math.min(4600, 900 + 250 * text.split(' ').length)
const even: Timing = { bias: () => 0, learn() {} } as any // nobody's habits are learned from a demo
const level = () => .5

/** a ball bowled, hit e ms off perfect; after is said once it's on its way */
function shot(text: string, move: Move, e: number, power: number, rise: number, after = '', hold = 1700): Clip {
  return { text, run(h, t) {
    const v = h.show(new CricketView(h.ctx(1), t)), C = h.rules<Cricket>(v), id = h.people[0].id; C.until = t + read(text); C.batter.faced = 1 /* straight to where you bat from */; let begun = false, moved = false, swung = 0
    return now => {
      if (C.phase === 'runup' && !begun) { begun = true; C.tr = now + 900 }
      if (C.phase === 'flight') { const T = C.tc + e; h.slow(T - 620, T + 130); if (!moved && now >= T - ARM) { moved = true; h.move(move) } if (!swung && now >= T - 85) { swung = 1; v.swing(id, T, 1, now) } }
      if (swung === 1 && now >= C.tc + e + 10) { swung = 2; v.confirm(id, 1, C.tc + e, power, rise) }
      if (after && swung > 1 && C.phase !== 'flight' && now > C.hitAt + 250) h.say(after)
      return swung > 0 && C.phase !== 'flight' && now > C.hitAt + hold
    }
  } }
}
/** from beside the bowler, so it's plain who is doing what. after: said once a ball has been picked, before it's bowled */
function bowl(text: string, after: string, ball: Ball, power: number): Clip {
  return { text, run(h, t) {
    const v = h.show(new CricketView(h.ctx(2), t)), C = h.rules<Cricket>(v), id = h.people[1].id, S = h.y.stage, picks = t + read(text); C.pick(id, ball); C.until = picks + 900 + read(after); let begun = false, picked = false, told = false, moved = false, swung = false, from = 0
    return now => {
      if (!picked && now > picks) { picked = true; h.move('tap') } if (!told && now > picks + 900) { told = true; h.say(after) }
      if (C.phase === 'runup') { if (!begun) { begun = true; C.tr = now + 1500 } h.slow(C.tr - 620, C.tr + 120); if (!moved && now >= C.tr - ARM) { moved = true; h.move('over') } if (!swung && now >= C.tr - 60) { swung = true; v.swing(id, C.tr, 1, now); v.confirm(id, 1, C.tr, power, 0) } }
      if (C.phase === 'break' || C.phase === 'runup' || C.phase === 'flight' && now < C.bowledAt + 420) { S.shot([2.9, 1.9, .4], [-.2, 1.25, -5.6], 40, from ? 300 : 0); from = 1 } else if (from === 1) { from = 2; S.shot([-1.25, 3.3, 10.7], [.35, .55, -1.2], 37, 0) }
      return C.phase === 'dead' && now > C.hitAt + 1100
    }
  } }
}
function grab(text: string): Clip {
  return { text, run(h, t) {
    const v = h.show(new CricketView(h.ctx(2), t)), C = h.rules<Cricket>(v), [a, b] = h.people; C.until = t + read(text); C.batter.faced = 1; let begun = false, armed = false, swung = 0, moved = false, caught = false, spot = [0, 0]
    return now => {
      if (C.phase === 'runup') { if (!begun) { begun = true; C.tr = now + 900 } if (!armed && now >= C.tr - 60) { armed = true; v.swing(b.id, C.tr, 1, now); v.confirm(b.id, 1, C.tr, .5, 0) } }
      if (C.phase === 'flight' && !swung && now >= C.tc - 85) { swung = 1; v.swing(a.id, C.tc, 2, now) } if (swung === 1 && now >= C.tc + 10) { swung = 2; v.confirm(a.id, 2, C.tc, .3, .8) }
      const c = C.chance; if (c) { spot = [c.f.tx, c.f.tz]; h.slow(c.t - 800, c.t + 150); if (!moved && now >= c.t - ARM + 90) { moved = true; h.move('tap') } if (!caught && now >= c.t - 20) { caught = true; v.press(b.id, now) } }
      if (caught && !c) h.y.stage.shot([spot[0] - 1.9, 1.9, spot[1] + 4.4], [spot[0], 1.35, spot[1]], 38, 450) // round the bowler, who would be in the way
      return swung > 0 && C.phase === 'dead' && now > C.hitAt + 1900
    }
  } }
}
/** x: where to line up; twist: degrees the wrist rolls on the way through */
function roll(text: string, after: string, x: number, twist: number): Clip {
  return { text, run(h, t) {
    const v = h.show(new BowlingView(h.ctx(1), t)), B = v.B as any, id = h.people[0].id, a = t + read(text), b = a + 1500, go = b + read(after); let moved = false, thrown = 0, slid = false
    return now => {
      if (B.phase === 'aim') {
        const k = Math.min(1, Math.max(0, (now - a) / 1100)), want = k < 1 ? x * k + Math.sin(k * Math.PI * 2) * .22 * (1 - k * .4) : x; if (!slid && now > a) { slid = true; h.move('slide') } v.aim(id, (want - B.x) / .62, now)
        if (now > b) h.say(after); h.slow(go - ARM - 60, go + 420); if (!moved && now > go - ARM) { moved = true; h.move(twist ? 'twist' : 'roll') } if (now > go) { v.swing(id, now, 1, now); v.confirm(id, 1, now, .5, 0, twist); thrown = now }
      }
      return thrown > 0 && B.phase === 'show' && now > B.shownAt + 1100
    }
  } }
}
const TOSS = 'Press the screen to toss it up. Swing when the circle goes green.'
const serve: Clip = { text: TOSS, run(h, t) {
  const v = h.show(new TennisView(h.ctx(1), t)), G = h.rules<any>(v), id = h.people[0].id; G.setup(t - 700) /* everyone's in place already */; let up = false, moved = false, hit = 0
  return now => {
    if (G.phase === 'serve' && now > Math.max(G.server.m1 + 250, t + read(TOSS)) && !up) { up = true; h.move('tap'); v.press(id, 0, now) }
    if (up && G.tossAt && !hit) { const T = G.tossAt + WINDOW.top; h.slow(G.tossAt - 50, T + 130); if (!moved && now >= T - ARM * .6) { moved = true; h.move('over', ARM * .4) } if (now >= T - 85) { hit = now; v.swing(id, T, 1, now); v.confirm(id, 1, T, .6, 0) } }
    return hit > 0 && now > hit + 1000
  }
} }
/** they serve and you hit it back, off ms from perfect */
function rally(text: string, off: number): Clip {
  return { text, run(h, t) {
    const v = h.show(new TennisView(h.ctx(1), t)), G = h.rules<any>(v), id = h.people[0].id; G.from = -1; G.setup(t - 700); G.serveBy = t + read(text); let T = 0, moved = false, swung = 0
    return now => {
      const c = !swung && G.contacts.find((c: any) => c.b.owner && now < c.t + 100)
      if (c) { T = c.t + off; h.slow(T - 620, T + 130); if (!moved && now >= T - ARM) { moved = true; h.move('hit') } if (now >= T - 85) { swung = 1; v.swing(id, T, 1, now) } }
      if (swung === 1 && now >= T + 10) { swung = 2; v.confirm(id, 1, T, .5, 0) }
      return swung > 0 && now > T + 1050 || now > t + 16000
    }
  } }
}

/** near: how far out to start, for a putt; aim: slide about first; real: a thumb is on the screen, so it counts */
function club(text: string, after: string, o: { near?: number; aim?: boolean; real?: boolean }): Clip {
  const { near = 0, aim = false, real = true } = o; return { text, run(h, t) {
    const v = h.show(new GolfView(h.ctx(1), t)), G = h.rules<GolfView['links']>(v), id = h.people[0].id, g = G.who; if (near) { const [cx, cz] = G.hole.cup; g.p = [cx + near * .34, BALL, cz + near * .94]; g.strokes = 1 } G.until = t; let moved = false, hit = 0, sure = false, slid = false; const a = t + read(text), begin = aim ? a + 1700 + read(after) : a, D = near ? 430 : 520, B = near ? 520 : 620
    return now => {
      if (G.phase === 'aim') {
        const u = now - a, C = CLUBS[g.club], back = reach(g.club, real ? G.need.p : .5), k = now - begin, home = B + D * .56; h.slow(begin, begin + home + 120, .6)
        if (aim && u > 0 && u < 1400) { if (!slid) { slid = true; h.move('slide') } const want = G.face(g.p) + Math.sin(u / 1400 * Math.PI * 2) * .24 * (1 - u / 1400); G.turn(id, (want - g.aim) / C.turn) } else if (aim && u > 1700) h.say(after)
        if (!moved && k > home - ARM) { moved = true; h.move(near ? 'putt' : 'chip') }
        const x = k < 0 ? 0 : k < B ? back * (1 - Math.cos(k / B * Math.PI)) / 2 : back * Math.max(0, 1 - Math.pow((k - B) / (home - B), 1.7)); h.feel = { back: x, far: k > B && k < home ? back : x, speed: k > 0 ? 80 : 5, held: real }
        if (real && !hit && k >= home - 85) { hit = now; v.swing(id, now + 85, 1, now) } if (!real && k > home + 1250) return true
      }
      if (hit && !sure && now > hit + 90) { sure = true; v.confirm(id, 1, now, reach(g.club, G.need.p), 0, 0) }
      return hit > 0 && (G.phase === 'show' || G.phase === 'card') && now > G.shownAt + (G.how === 'in' ? 1500 : 700)
    }
  } }
}

/** lay: discs already out, [side, x, z]; from: where to start pointing, before sliding round to the right spot; rail: move along the line first */
function flick(text: string, after: string, o: { lay?: [number, number, number][]; off?: number; rail?: number; hold?: number } = {}): Clip {
  return { text, run(h, t) {
    const v = h.show(new CrokinoleView(h.ctx(1), t)), G = h.rules<Crokinole>(v), id = h.people[0].id; (o.lay ?? []).forEach(([side, x, z], i) => G.board.discs.push({ id: 900 + i, side, x, z, vx: 0, vz: 0, on: true, end: '' } as Disc)); G.until = t; let aim = 0, place = 0, set = false, slid = false, moved = false, shot = 0; const a = t + read(text), b = a + 1700, go = b + read(after)
    return now => {
      if (G.phase === 'aim' && !shot) {
        if (!set) { set = true; aim = G.aim; place = G.place } const k = Math.min(1, Math.max(0, (now - a) / 1300)); if (!slid && now > a) { slid = true; h.move(o.rail ? 'rail' : 'slide') }
        if (k < 1) { if (o.rail) v.slide(id, (place + o.rail * (k * k * (3 - 2 * k)) - G.place) / 1.3); else v.aim(id, (aim + (o.off ?? .2) * Math.sin(k * Math.PI * 2) * (1 - k * .5) - G.aim) / .62) } else if (!o.rail && Math.abs(G.aim - aim) > .001) v.aim(id, (aim - G.aim) / .62)
        if (now > b) h.say(after); h.slow(go - 60, go + ARM + 260); if (!moved && now > go) { moved = true; h.move('flick') } if (now > go + ARM) { shot = now; v.flick(id, G.need.p, 0, now) }
      }
      return shot > 0 && G.phase === 'show' && now > shot + (o.hold ?? 2300)
    }
  } }
}

const steps = (g: HowGame, sides: number): Step[] => g === 'cricket' ? [
  { who: sides > 1 ? 'When it’s your turn to bat' : 'You bat first', title: 'Bat', clips: [shot('Swing when the ball goes green.', 'hit', 0, .5, .15)] },
  { who: 'Where it goes is up to you', title: 'Left or right', clips: [shot('Swing early and it goes left.', 'hit', -110, .95, 0), shot('Swing late and it goes right.', 'hit', 110, .95, 0)] },
  { who: 'Feeling lucky?', title: 'Hit it high', clips: [shot('Swing upwards to hit it in the air.', 'up', 0, .95, .15, 'On the full into the fence is six.', 3000)] },
  ...sides > 1 ? [
    { who: 'When someone else is batting, your side bowls', title: 'Bowl', clips: [bowl('Pick quick, spin or slow on your phone.', 'The run-up happens by itself. Swing your arm over when the bar goes green.', 'quick', .7)] },
    { who: sides > 2 ? 'Everyone who isn’t batting catches' : 'The bowler catches too', title: 'Catch', clips: [grab('Ball in the air? Tap the screen when the circle goes green.')] }] : []]
  : g === 'bowling' ? [
    { who: 'Your turn', title: 'Aim and bowl', clips: [roll('Hold the screen and slide your thumb to line up.', 'Keep holding and swing your arm through.', .06, 0)] },
    { who: 'Showing off', title: 'Curve it', clips: [roll('Start out to one side.', 'Turn your wrist right over as you swing and the ball bends that way.', .24, -75)] }]
  : g === 'golf' ? [
    { who: 'Your turn', title: 'Chip it', clips: [club('Hold the screen and slide your thumb to aim.', 'Point the phone at the ground. Swing back until the ring is on the bucket, then through.', { aim: true })] },
    { who: 'Not sure how hard?', title: 'Have a practice', clips: [club('Let go of the screen and swing as much as you like. The ball stays put.', '', { real: false })] },
    { who: 'Close to the bucket', title: 'Putt it', clips: [club('Up close you get the putter. Just rock it back and through.', '', { near: 2.7 })] }]
  : g === 'crokinole' ? [
    { who: 'Your turn', title: 'Flick it', clips: [flick('Slide your thumb to aim. Quicker swings it further round.', 'Then flick up the screen. Quicker goes harder. In the hole is 20.', { hold: 3300 })] },
    { who: 'When they have a disc on the board', title: 'Hit one of theirs', clips: [flick('Slide to line up one of theirs. You have to touch one.', 'Knock them into the ditch and they lose the points.', { lay: [[1, 1.5, 6.2], [1, -5.5, -3]], off: .16 })] },
    { who: 'Can’t get a clear shot?', title: 'Move along the line', clips: [flick('Slide the bar at the bottom to shift your disc.', 'Then flick. Closer in is worth more: 5, 10, then 15.', { lay: [[1, 0, -2.2], [0, 0, 5.2]], rail: .42 })] }]
  : [
    { who: 'When it’s your serve', title: 'Serve', clips: [serve] },
    { who: 'Once it’s going', title: 'Hit it back', clips: [rally('You run by yourself. Swing when the ball goes green.', 0)] },
    { who: 'Where it goes is up to you', title: 'Left or right', clips: [rally('Swing early and it goes left.', -120), rally('Swing late and it goes right.', 120)] }]

export class HowTo {
  step = 0; /** times this section has been right through */ seen = 0; people: Who[]; private view: Sport | null = null; private run: Run | null = null; steps: Step[] = []; private part = 0; private sides = 0; private el: HTMLElement
  /** the clips' own clock, in ms, and how fast it's going: slower for the moment that matters, all but stopped at the end */ clock = performance.now(); rate = 1; private from = 0; private to = 0; private pace = SLOW; private rest = 0; private since = performance.now()
  /** people: who's playing, so the clips can star them */
  constructor(readonly y: Yard, readonly game: HowGame, people: Who[], el: HTMLElement, name: string, private start: () => void) {
    this.people = [people[0]]; this.el = el; el.dataset.how = game
    el.innerHTML = `<p class="game">${name}</p><div class="card"><div class="hand"><svg viewBox="-22 -8 164 144"><g class="arm"><path d="M46 126c-4-20-3-34 2-44l26 0c5 12 5 26 2 44z" fill="#e9b48c"/><rect x="42" y="22" width="36" height="68" rx="7" fill="#2b1d14"/><rect class="lit" x="46" y="27" width="28" height="58" rx="3.500"/><path d="M40 60c-5 1-6 7-3 11l8 13 8-3-6-19c-1-2-4-3-7-2z" fill="#e9b48c"/><g fill="#dda37a"><rect x="75" y="54" width="9" height="8" rx="4"/><rect x="75" y="64" width="9" height="8" rx="4"/><rect x="75" y="74" width="8" height="8" rx="4"/></g><path class="thumb" d="M44 84c2-9 7-16 14-20 5-3 10 3 6 8-4 4-6 9-7 15z" fill="#f3c5a0"/><circle class="ring" cx="61" cy="67" r="9" fill="none" stroke-width="3"/></g></svg></div>
<div class="words"><small></small><h2></h2><p></p></div><div class="keys"><p><b></b><span></span></p><button data-h="next"></button><button data-h="back">Back</button><button data-h="go">Skip to the game<kbd>S</kbd></button></div></div><p class="wait" hidden></p>`
    el.querySelectorAll<HTMLElement>('[data-h]').forEach(b => b.onclick = () => { this.press(b.dataset.h!); b.blur() }); this.meet(people); this.begin()
  }
  private cast = new Map<string, Person>()
  /** who's here now. With a second phone there's bowling and catching to show too, even if it joins in the middle. */
  meet(all: Who[]) {
    const n = new Set(all.map(p => p.phone)).size, P = this.people; if (n <= this.sides) return; this.sides = n; this.steps = steps(this.game, n)
    const other = all.find(p => p.phone !== P[0].phone); if (other && P.length < 2) P.push(other); for (const p of P) if (!this.cast.has(p.id)) this.cast.set(p.id, this.y.bodies.get(p.id)!); this.label()
  }
  /** what the phone in a golf clip is doing */ feel: Feel | null = null
  get last() { return this.step === this.steps.length - 1 }
  get now() { return this.steps[this.step] }
  /** the game's own rules, with the luck taken out */
  rules<X>(v: Sport): X { const r = (v as any).C ?? (v as any).G ?? (v as any).links ?? (v as any).crok; r.rnd = level; return r }
  show<V extends Sport>(v: V): V { this.view = v; if (v instanceof BowlingView) (v.B as any).rnd = level; return v }
  ctx(n: number): Ctx {
    const { stage, tip, meter, locals } = this.y, none = () => {}; for (const p of this.people.slice(0, n)) this.cast.get(p.id)!.show(true)
    return { stage, tip, meter, timing: even, now: () => this.clock, people: this.people.slice(0, n), quick: false, versus: true, together: false, guides: true, body: id => this.cast.get(id)!, local: i => locals[i], live: () => null, feel: () => this.feel, away: () => false, say: none, wipe: none, reply: none, log: none }
  }
  private $(q: string) { return this.el.querySelector<HTMLElement>(q)! }
  say(text: string) { const p = this.$('.words p'); if (p.textContent !== text) { p.textContent = text; p.animate([{ opacity: 0, transform: 'translateY(.4em)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' }) } }
  /** in: how far through it to start, for a move with no room for a backswing */
  move(m: Move, at = 0) { const h = this.$('.hand'); h.className = 'hand'; void h.offsetWidth; h.className = 'hand ' + m; for (const a of h.getAnimations({ subtree: true })) { a.playbackRate = this.rate; if (at) a.currentTime = at } }
  /** play from here to there slowly, so there's time to see it */
  slow(from: number, to: number, pace = SLOW) { this.from = from; this.to = to; this.pace = pace }
  /** the words and buttons that say where you are */
  private label() {
    const s = this.now, n = this.steps.length, last = this.last, b = this.$('[data-h=next]'); this.$('.words small').textContent = s.who; this.$('.words h2').textContent = s.title
    this.$('.keys p b').textContent = `${this.step + 1} of ${n}`; this.$('.keys span').innerHTML = this.steps.map((_, i) => `<i class="${i === this.step ? 'on' : i < this.step ? 'was' : ''}"></i>`).join(''); this.$('[data-h=back]').hidden = !this.step; this.$('[data-h=go]').hidden = last
    b.innerHTML = `${last ? 'Play' : 'Next'}<kbd>Enter</kbd>`; b.className = this.seen ? 'ready' : ''; this.$('.wait').innerHTML = `<span>${last ? 'Ready? Press <b>Play</b>' : 'Got it? Press <b>Next</b>'}</span>`
  }
  private begin(part = 0) {
    this.stop(); this.part = part; const c = this.now.clips[part], S = this.y.stage; if (!part) this.label(); this.say(c.text); this.$('.hand').className = 'hand'; this.$('.wait').hidden = true
    for (const p of [...this.cast.values(), ...this.y.locals]) p.show(false); S.tidy(); this.run = c.run(this, this.clock); this.view!.tick(this.clock, 1); this.run(this.clock); S.cut() // start where the clip starts, not on the way there from the last one
  }
  private stop() { this.feel = null; this.view?.dispose(); this.view = null; this.run = null; this.y.meter(null); this.rest = this.from = this.to = 0; this.rate = this.y.stage.pace = 1 }
  /** Nothing moves on but by this. on: the section it was meant for, so two people pressing together, or one twice, still move it by one. Says whether it did anything. */
  press(k: string, on = this.step): boolean {
    const t = performance.now(), n = this.step + (k === 'back' ? -1 : 1); if (on !== this.step || t - this.since < TWICE || n < 0) return false; this.since = t
    if (k === 'go' || n >= this.steps.length) this.start(); else { this.step = n; this.seen = 0; this.begin() } return true
  }
  tick(t: number, dt: number) {
    if (!this.run || !this.view) return; if (this.rest && t > this.rest) { this.begin(); return }
    const c = this.clock, want = this.rest ? STILL : c > this.from && c < this.to ? this.pace : 1, was = this.rate; this.rate += (want - was) * (1 - Math.exp(-dt / (this.rest ? 200 : 70))); if (Math.abs(this.rate - want) < .01) this.rate = want
    if (this.rate !== was) { this.y.stage.pace = this.rate; for (const a of this.$('.hand').getAnimations({ subtree: true })) a.playbackRate = this.rate }
    const d = dt * this.rate; this.clock += d; this.view.tick(this.clock, d); if (!this.run(this.clock) || this.rest) return; if (this.part < this.now.clips.length - 1) { this.begin(this.part + 1); return }
    this.seen++; this.rest = t + REST; this.label(); this.$('.wait').hidden = false
  }
  dispose() { this.stop() }
}
