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
type Step = { who: string; title: string; clips: Clip[] }
type Yard = Pick<Ctx, 'stage' | 'tip' | 'meter'> & { bodies: Map<string, Person>; locals: Person[] }
export type HowGame = 'cricket' | 'bowling' | 'tennis' | 'golf' | 'crokinole'

const ARM = 330 // how long the phone in the corner takes to get to the moment that matters
const even: Timing = { bias: () => 0, learn() {} } as any // nobody's habits are learned from a demo
const level = () => .5

/** a ball bowled, hit e ms off perfect; lead is how much of the run-up to show */
function shot(text: string, move: Move, e: number, power: number, rise: number, lead: number, hold = 1300): Clip {
  return { text, run(h, t) {
    const v = h.show(new CricketView(h.ctx(1), t)), C = h.rules<Cricket>(v), id = h.people[0].id; C.until = t; let begun = false, moved = false, swung = 0
    return now => {
      if (C.phase === 'runup' && !begun) { begun = true; C.tr = now + lead }
      if (C.phase === 'flight') { const T = C.tc + e; if (!moved && now >= T - ARM) { moved = true; h.move(move) } if (!swung && now >= T - 85) { swung = 1; v.swing(id, T, 1, now) } }
      if (swung === 1 && now >= C.tc + e + 10) { swung = 2; v.confirm(id, 1, C.tc + e, power, rise) }
      return swung > 0 && C.phase !== 'flight' && now > C.hitAt + hold
    }
  } }
}
/** from beside the bowler, so it's plain who is doing what */
function bowl(text: string, ball: Ball, lead: number, power: number): Clip {
  return { text, run(h, t) {
    const v = h.show(new CricketView(h.ctx(2), t)), C = h.rules<Cricket>(v), id = h.people[1].id, S = h.y.stage; C.pick(id, ball); C.until = t; let begun = false, moved = false, swung = false, from = 0; if (ball !== 'quick') h.move('tap')
    return now => {
      if (C.phase === 'runup') { if (!begun) { begun = true; C.tr = now + lead } if (!moved && now >= C.tr - ARM) { moved = true; h.move('over') } if (!swung && now >= C.tr - 60) { swung = true; v.swing(id, C.tr, 1, now); v.confirm(id, 1, C.tr, power, 0) } }
      if (C.phase === 'break' || C.phase === 'runup' || C.phase === 'flight' && now < C.bowledAt + 420) { S.shot([2.9, 1.9, .4], [-.2, 1.25, -5.6], 40, from ? 300 : 0); from = 1 } else if (from === 1) { from = 2; S.shot([-1.25, 3.3, 10.7], [.35, .55, -1.2], 37, 0) }
      return C.phase === 'dead' && now > C.hitAt + 1100
    }
  } }
}
function grab(text: string): Clip {
  return { text, run(h, t) {
    const v = h.show(new CricketView(h.ctx(2), t)), C = h.rules<Cricket>(v), [a, b] = h.people; C.until = t; let begun = false, armed = false, swung = 0, moved = false, caught = false
    return now => {
      if (C.phase === 'runup') { if (!begun) { begun = true; C.tr = now + 350 } if (!armed && now >= C.tr - 60) { armed = true; v.swing(b.id, C.tr, 1, now); v.confirm(b.id, 1, C.tr, .5, 0) } }
      if (C.phase === 'flight' && !swung && now >= C.tc - 85) { swung = 1; v.swing(a.id, C.tc, 2, now) } if (swung === 1 && now >= C.tc + 10) { swung = 2; v.confirm(a.id, 2, C.tc, .3, .8) }
      const c = C.chance; if (c) { if (!moved && now >= c.t - ARM + 90) { moved = true; h.move('tap') } if (!caught && now >= c.t - 20) { caught = true; v.press(b.id, now) } }
      return swung > 0 && C.phase === 'dead' && now > C.hitAt + 2700
    }
  } }
}
/** x: where to line up; twist: degrees the wrist rolls on the way through */
function roll(text: string, after: string, x: number, twist: number): Clip {
  return { text, run(h, t) {
    const v = h.show(new BowlingView(h.ctx(1), t)), B = v.B as any, id = h.people[0].id; B.until = t + 350; let at = 0, moved = false, thrown = 0, slid = false
    return now => {
      if (B.phase === 'aim') {
        at ||= now; const u = now - at, k = Math.min(1, u / 900), want = k < 1 ? x + Math.sin(k * Math.PI * 2) * .22 * (1 - k * .4) : x; if (!slid) { slid = true; h.move('slide') } v.aim(id, (want - B.x) / .62, now)
        if (!moved && u > 1350 - ARM) { moved = true; h.say(after); h.move(twist ? 'twist' : 'roll') } if (u > 1350) { v.swing(id, now, 1, now); v.confirm(id, 1, now, .5, 0, twist); thrown = now }
      }
      return thrown > 0 && B.phase === 'show' && now > B.shownAt + 1100
    }
  } }
}
const serve: Clip = { text: 'Press the screen to toss it up. Swing when the circle goes green.', run(h, t) {
  const v = h.show(new TennisView(h.ctx(1), t)), G = h.rules<any>(v), id = h.people[0].id; let up = false, moved = false, hit = 0
  return now => {
    if (G.phase === 'serve' && now > G.server.m1 + 250 && !up) { up = true; h.move('tap'); v.press(id, 0, now) }
    if (up && G.tossAt && !hit) { const T = G.tossAt + WINDOW.top; if (!moved && now >= T - ARM) { moved = true; h.move('over') } if (now >= T - 85) { hit = now; v.swing(id, T, 1, now); v.confirm(id, 1, T, .6, 0) } }
    return hit > 0 && now > hit + 1000
  }
} }
const rally: Clip = { text: 'You run by yourself. Swing when the ball goes green.', run(h, t) {
  const v = h.show(new TennisView(h.ctx(1), t)), G = h.rules<any>(v), id = h.people[0].id; G.from = -1; G.setup(t); G.serveBy = t + 750; const off = [0, -120, 120], said = ['', 'Swing early and it goes left.', 'Swing late and it goes right.']; let n = 0, done = 0, moved = false, sure: null | (() => void) = null
  return now => {
    const c = G.contacts.find((c: any) => c.b.owner && now < c.t + 100)
    if (c && done !== c.t) { const T = c.t + (off[n] ?? 0); if (said[n] && now > c.t - 700) h.say(said[n]); if (!moved && now >= T - ARM) { moved = true; h.move('hit') } if (now >= T - 85) { done = c.t; moved = false; const k = ++n; v.swing(id, T, k, now); sure = () => { if (now >= 0 && performance.now() >= T + 10) { v.confirm(id, k, T, .5, 0); sure = null } } } }
    sure?.(); return n >= 3 && now > done + 1300 || now > t + 16000
  }
} }

/** near: how far out to start, for a putt; aim: slide about first; real: a thumb is on the screen, so it counts */
function club(text: string, after: string, o: { near?: number; aim?: boolean; real?: boolean }): Clip {
  const { near = 0, aim = false, real = true } = o; return { text, run(h, t) {
    const v = h.show(new GolfView(h.ctx(1), t)), G = h.rules<GolfView['links']>(v), id = h.people[0].id, g = G.who; if (near) { const [cx, cz] = G.hole.cup; g.p = [cx + near * .34, BALL, cz + near * .94]; g.strokes = 1 } G.until = t; h.y.stage.cut(); let t0 = 0, moved = false, hit = 0, sure = false, slid = false; const begin = aim ? 1500 : 650, D = near ? 430 : 520, B = near ? 520 : 620
    return now => {
      if (G.phase === 'aim') {
        t0 ||= now; const u = now - t0, C = CLUBS[g.club], back = reach(g.club, real ? G.need.p : .5), k = u - begin, home = B + D * .56
        if (aim && u < 1150) { if (!slid) { slid = true; h.move('slide') } const want = G.face(g.p) + Math.sin(u / 1150 * Math.PI * 2) * .24 * (1 - u / 1150); G.turn(id, (want - g.aim) / C.turn) } else if (aim && slid) { slid = false; h.say(after) }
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
    const v = h.show(new CrokinoleView(h.ctx(1), t)), G = h.rules<Crokinole>(v), id = h.people[0].id; (o.lay ?? []).forEach(([side, x, z], i) => G.board.discs.push({ id: 900 + i, side, x, z, vx: 0, vz: 0, on: true, end: '' } as Disc)); G.until = t; let t0 = 0, aim = 0, place = 0, slid = false, moved = false, shot = 0; const D = 1250
    return now => {
      if (G.phase === 'aim' && !shot) {
        if (!t0) { t0 = now; aim = G.aim; place = G.place } const u = now - t0, k = Math.min(1, u / 1000); if (!slid) { slid = true; h.move(o.rail ? 'rail' : 'slide') }
        if (k < 1) { if (o.rail) v.slide(id, (place + o.rail * (k * k * (3 - 2 * k)) - G.place) / 1.3); else v.aim(id, (aim + (o.off ?? .2) * Math.sin(k * Math.PI * 2) * (1 - k * .5) - G.aim) / .62) } else if (!o.rail && Math.abs(G.aim - aim) > .001) v.aim(id, (aim - G.aim) / .62)
        if (!moved && u > D) { moved = true; if (after) h.say(after); h.move('flick') } if (u > D + ARM) { shot = now; v.flick(id, G.need.p, 0, now) }
      }
      return shot > 0 && G.phase === 'show' && now > shot + (o.hold ?? 2300)
    }
  } }
}

const steps = (g: HowGame, sides: number): Step[] => g === 'cricket' ? [
  { who: sides > 1 ? 'When it’s your turn to bat' : 'You bat first', title: 'Bat', clips: [
    shot('Swing when the ball goes green.', 'hit', 0, .5, .15, 900), shot('Swing early and it goes left.', 'hit', -110, .95, 0, 300), shot('Swing late and it goes right.', 'hit', 110, .95, 0, 300), shot('Swing upwards to hit it in the air. On the full into the fence is six.', 'up', 0, .95, .15, 300, 1500)] },
  ...sides > 1 ? [
    { who: 'When someone else is batting, your side bowls', title: 'Bowl', clips: [bowl('The run-up happens by itself. Swing your arm over when the bar goes green.', 'quick', 1500, .7), bowl('Pick quick, spin or slow on your phone before each ball.', 'spin', 1150, .5)] },
    { who: sides > 2 ? 'Everyone who isn’t batting catches' : 'The bowler catches too', title: 'Catch', clips: [grab('Ball in the air? Tap the screen when the circle goes green.')] }] : []]
  : g === 'bowling' ? [
    { who: 'Your turn', title: 'Aim and bowl', clips: [roll('Hold the screen and slide your thumb to line up.', 'Keep holding and swing your arm through.', .06, 0)] },
    { who: 'Showing off', title: 'Curve it', clips: [roll('Start out to one side.', 'Twist your wrist as you swing and the ball bends that way.', .24, -60)] }]
  : g === 'golf' ? [
    { who: 'Your turn', title: 'Chip it', clips: [club('Hold the screen and slide your thumb to aim.', 'Point the phone at the ground. Swing back until the ring is on the bucket, then through.', { aim: true })] },
    { who: 'Not sure how hard?', title: 'Have a practice', clips: [club('Let go of the screen and swing as much as you like. The ball stays put.', '', { real: false })] },
    { who: 'Close to the bucket', title: 'Putt it', clips: [club('Up close you get the putter. Just rock it back and through.', '', { near: 2.7 })] }]
  : g === 'crokinole' ? [
    { who: 'Your turn', title: 'Flick it', clips: [flick('Slide your thumb to aim. Quicker swings it further round.', 'Then flick up the screen. Quicker goes harder. In the hole is 20.', { hold: 3300 })] },
    { who: 'When they have a disc on the board', title: 'Hit one of theirs', clips: [flick('Slide to any of theirs, or tap Next target. You have to touch one.', 'Knock them into the ditch and they lose the points.', { lay: [[1, 1.5, 6.2], [1, -5.5, -3]], off: .16 })] },
    { who: 'Can’t get a clear shot?', title: 'Move along the line', clips: [flick('Slide the bar at the bottom to shift your disc.', 'Closer in is worth more: 5, 10, then 15.', { lay: [[1, 0, -2.2], [0, 0, 5.2]], rail: .42 })] }]
  : [{ who: 'When it’s your serve', title: 'Serve', clips: [serve] }, { who: 'Once it’s going', title: 'Hit it back', clips: [rally] }]

export class HowTo {
  step = 0; done = false; people: Who[]; private clip = 0; private view: Sport | null = null; private run: Run | null = null; private auto = true; private wait = 0; readonly steps: Step[]; private el: HTMLElement
  /** people: who's playing, so the clips can star them. sides: how many phones. */
  constructor(readonly y: Yard, readonly game: HowGame, people: Who[], sides: number, el: HTMLElement, name: string, private pressed: (k: 'back' | 'next' | 'go') => void) {
    const first = people[0], other = people.find(p => p.phone !== first.phone); this.people = other ? [first, other] : [first]; this.steps = steps(game, sides); this.el = el; el.dataset.how = game
    this.cast = new Map(this.people.map(p => [p.id, y.bodies.get(p.id)!]))
    el.innerHTML = `<p class="game">${name}</p><div class="card"><div class="hand"><svg viewBox="-22 -8 164 144"><g class="arm"><path d="M46 126c-4-20-3-34 2-44l26 0c5 12 5 26 2 44z" fill="#e9b48c"/><rect x="42" y="22" width="36" height="68" rx="7" fill="#2b1d14"/><rect class="lit" x="46" y="27" width="28" height="58" rx="3.500"/><path d="M40 60c-5 1-6 7-3 11l8 13 8-3-6-19c-1-2-4-3-7-2z" fill="#e9b48c"/><g fill="#dda37a"><rect x="75" y="54" width="9" height="8" rx="4"/><rect x="75" y="64" width="9" height="8" rx="4"/><rect x="75" y="74" width="8" height="8" rx="4"/></g><path class="thumb" d="M44 84c2-9 7-16 14-20 5-3 10 3 6 8-4 4-6 9-7 15z" fill="#f3c5a0"/><circle class="ring" cx="61" cy="67" r="9" fill="none" stroke-width="3"/></g></svg></div>
<div class="words"><small></small><h2></h2><p></p></div><div class="keys"><button data-h="back">Back</button><span></span><button data-h="next">Next</button><button data-h="go"></button></div></div>`
    el.querySelectorAll<HTMLElement>('[data-h]').forEach(b => b.onclick = () => { this.pressed(b.dataset.h as any); b.blur() }); this.begin(performance.now())
  }
  private cast: Map<string, Person>
  /** what the phone in a golf clip is doing */ feel: Feel | null = null
  get last() { return this.step === this.steps.length - 1 }
  get now() { return this.steps[this.step] }
  /** the game's own rules, with the luck taken out */
  rules<X>(v: Sport): X { const r = (v as any).C ?? (v as any).G ?? (v as any).links ?? (v as any).crok; r.rnd = level; return r }
  show<V extends Sport>(v: V): V { this.view = v; if (v instanceof BowlingView) (v.B as any).rnd = level; return v }
  ctx(n: number): Ctx {
    const { stage, tip, meter, locals } = this.y, none = () => {}; for (const p of this.people.slice(0, n)) this.cast.get(p.id)!.show(true)
    return { stage, tip, meter, timing: even, people: this.people.slice(0, n), quick: false, versus: true, together: false, guides: true, body: id => this.cast.get(id)!, local: i => locals[i], live: () => null, feel: () => this.feel, away: () => false, say: none, wipe: none, reply: none, log: none }
  }
  private $(q: string) { return this.el.querySelector<HTMLElement>(q)! }
  say(text: string) { const p = this.$('.words p'); if (p.textContent !== text) { p.textContent = text; p.animate([{ opacity: 0, transform: 'translateY(.4em)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' }) } }
  move(m: Move) { const h = this.$('.hand'); h.className = 'hand'; void h.offsetWidth; h.className = 'hand ' + m }
  private begin(t: number) {
    this.stop(); const s = this.now, c = s.clips[this.clip]; this.$('.words small').textContent = s.who; this.$('.words h2').textContent = s.title; this.say(c.text); this.$('.hand').className = 'hand'
    this.$('.keys span').innerHTML = this.steps.length > 1 ? this.steps.map((_, i) => `<i class="${i === this.step ? 'on' : ''}"></i>`).join('') : ''; this.$('[data-h=back]').hidden = this.steps.length < 2; (this.$('[data-h=back]') as HTMLButtonElement).disabled = !this.step; this.$('[data-h=next]').hidden = this.last; this.$('[data-h=go]').innerHTML = `${this.last ? 'Play' : 'Skip'}<kbd>Enter</kbd>`
    for (const p of [...this.cast.values(), ...this.y.locals]) p.show(false); this.y.stage.tidy(); this.run = c.run(this, t); this.wait = 0
  }
  private stop() { this.feel = null; this.view?.dispose(); this.view = null; this.run = null; this.y.meter(null) }
  /** flick to another step. After that nothing moves on by itself, so there's time to look. */
  go(d: number) { const n = this.step + d; if (n < 0 || n >= this.steps.length) return; this.step = n; this.clip = 0; this.auto = false; this.begin(performance.now()) }
  tick(t: number, dt: number) {
    if (!this.run || !this.view || this.done) return; this.view.tick(t, dt); if (!this.run(t)) return
    if (++this.clip < this.now.clips.length) { this.begin(t); return } this.clip = 0
    if (this.auto) { if (this.last) { this.done = true; return } this.step++ } this.begin(t)
  }
  dispose() { this.stop() }
}
