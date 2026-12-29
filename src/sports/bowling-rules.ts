// Tenpin on the garden path. Real pin physics in real metres, foul line at z = 0 and pins down the -z end; no rendering in here.
import { STILL, Timing, lerp, clamp, curve } from './timing.ts'
export type Bowler = { id: string; name: string; rolls: number[] }
export type BowlingEvent =
  | { type: 'turn'; b: Bowler; frame: number; second: boolean } | { type: 'throw'; n: number } | { type: 'release'; kmh: number; hook: number } | { type: 'hit'; speed: number; x: number } | { type: 'clatter'; n: number }
  | { type: 'gutter'; side: number } | { type: 'result'; pins: number; left: number; strike: boolean; spare: boolean; streak: number; split: boolean; gutter: boolean } | { type: 'end' }

/** back is the face of the boards behind the pins: far enough that a pin sent flying doesn't come straight back */
export const LANE_M = { half: .53, head: -5.58, r: .108, back: -7.3 }
const ROW: [number, number][] = [[0, 0], [-.1524, -.264], [.1524, -.264], [-.3048, -.528], [0, -.528], [.3048, -.528], [-.4572, -.792], [-.1524, -.792], [.1524, -.792], [.4572, -.792]]
// Everything is drawn at 2.2 times life size, so it plays back slower for the pins to carry the right weight.
const PACE = .67, STEP = 1 / 120, THROW = 270, BEND = 1.3
/** Steps in one go at most, a tenth of a second or so. A machine that needs more plays the roll a little slower instead of standing still to catch up, and the pins fall just the same. */
const CATCH = 9

export type Box = { marks: string[]; total: number | null; done: boolean }
/** Tenpin scoring for a game of any length; the last frame gets its bonus balls. */
export function card(rolls: number[], frames: number): Box[] {
  const out: Box[] = []; let i = 0, sum = 0, open = true; const m = (n: number) => n === 10 ? 'X' : n ? String(n) : '–'
  for (let f = 0; f < frames; f++) {
    const a = rolls[i], b = rolls[i + 1], c = rolls[i + 2], last = f === frames - 1; let marks: string[] = [], add: number | null = null, done = false
    if (last) {
      const r = rolls.slice(i, i + 3); marks = r.map((n, k) => k === 1 && r[0] !== 10 && r[0] + n === 10 || k === 2 && r[0] === 10 && r[1] !== 10 && r[1] + n === 10 ? '/' : m(n))
      done = r.length === 3 || r.length === 2 && r[0] + r[1] < 10; if (done) add = r.reduce((x, y) => x + y, 0)
    } else if (a === 10) { marks = ['X']; done = true; if (c !== undefined) add = 10 + b + c; i++ }
    else { if (a !== undefined) marks.push(m(a)); if (b !== undefined) { marks.push(a + b === 10 ? '/' : m(b)); done = true; if (a + b < 10) add = a + b; else if (c !== undefined) add = 10 + c } i += 2 }
    if (add === null) open = false; if (add !== null && open) sum += add; out.push({ marks, total: open && add !== null ? sum : null, done })
  }
  return out
}
/** What the scoreboard shows as it stands: every pin so far, with whatever bonuses have come in. */
export function running(rolls: number[], frames: number) { let s = 0, i = 0; for (let f = 0; f < frames && i < rolls.length; f++) { const a = rolls[i] ?? 0, b = rolls[i + 1] ?? 0, c = rolls[i + 2] ?? 0; if (f === frames - 1) { s += a + b + c; break } if (a === 10) { s += 10 + b + c; i++ } else { s += a + b + (a + b === 10 ? c : 0); i += 2 } } return s }

export class Bowling {
  /** gate: with several lanes going at once, stop after each frame until resume() so nobody races ahead */ gate = false
  phase: 'walk' | 'aim' | 'throw' | 'roll' | 'show' | 'wait' | 'over' = 'walk'
  at = 0; bowlers: Bowler[]; readonly frames: number; x = 0; second = false; power = .5; hook = 0; /** what the wrist did, degrees */ turned = 0; thrownAt = -1e9; releasedAt = -1e9; shownAt = -1e9; count = 0; hits = 0
  pins: { p: number[]; q: number[]; up: boolean; down: boolean; body: any }[] = []; ball = { p: [0, LANE_M.r, .3], q: [0, 0, 0, 1] }
  private w: any; private b: any; private R: any; private t0 = 0; private acc = 0; private sim = 0; private until = 0; private hist: { t: number; x: number }[] = []; private n = 0; private gut = 0; private hitAt = 0; private fell = 0; private standing = ROW.map(() => true)
  private emit: (e: BowlingEvent) => void; private rnd: () => number
  constructor(R: any, people: { id: string; name: string }[], frames: number, _t: Timing, emit: (e: BowlingEvent) => void, t: number, rnd = Math.random) { this.R = R; this.bowlers = people.map(p => ({ id: p.id, name: p.name, rolls: [] })); this.frames = frames; this.emit = emit; this.rnd = rnd; this.turn(t) }
  /** people waiting for a go: less of what isn't bowling */ private get turns() { return this.bowlers.length > 1 }
  /** ms from the back of the path up to the line */ get walking() { return this.turns ? 550 : 850 }
  get who() { return this.bowlers[this.at] }
  get frame() { return card(this.who.rolls, this.frames).findIndex(f => !f.done) }
  get standingCount() { return this.standing.filter(Boolean).length }

  private turn(t: number) { this.standing = ROW.map(() => true); this.second = false; this.rack(); this.x = 0; this.phase = 'walk'; this.until = t + this.walking; this.emit({ type: 'turn', b: this.who, frame: this.frame, second: false }) }
  private rack() {
    const R = this.R; this.w?.free(); const w = this.w = new R.World({ x: 0, y: -9.81, z: 0 }); w.timestep = STEP; w.integrationParameters.numSolverIterations = 8
    w.createCollider(R.ColliderDesc.cuboid(4, .1, 12).setTranslation(0, -.1, -5).setFriction(.12).setRestitution(.1))
    w.createCollider(R.ColliderDesc.cuboid(1.2, .8, .3).setTranslation(0, .8, LANE_M.back - .3).setFriction(.5).setRestitution(.02)) // boards behind the pins
    this.pins = ROW.map(([x, z], i) => {
      const p = { p: [x, .001, LANE_M.head + z], q: [0, 0, 0, 1], up: this.standing[i], down: false, body: null as any }; if (!p.up) return p
      p.body = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.p[0], p.p[1], p.p[2]).setAngularDamping(.25))
      for (const [r, h, y, m] of [[.032, .03, .03, .25], [.058, .05, .115, .75], [.03, .045, .235, .25], [.032, .03, .335, .25]]) w.createCollider(R.ColliderDesc.roundCylinder(h - .005, r - .005, .005).setTranslation(0, y, 0).setMass(m).setFriction(.3).setRestitution(.45), p.body)
      return p
    }); this.b = null; this.ball = { p: [this.x, LANE_M.r, .3], q: [0, 0, 0, 1] }; this.gut = 0; this.hits = 0; this.fell = 0; this.hitAt = 0
  }

  /** d is how far the thumb slid, as a fraction of the phone's width */
  aim(id: string, d: number, t: number) { if (id !== this.who.id || this.phase !== 'aim' && this.phase !== 'walk') return; this.x = clamp(this.x + d * .62, -.42, .42); this.hist.push({ t, x: this.x }); if (this.hist.length > 60) this.hist.shift() }
  /** late: ms since the arm was at full speed, which a gentle throw only tells afterwards. The bowler makes most of it up; a hard one on a slow network isn't touched. */
  swing(id: string, n: number, t: number, late = 0) {
    if (id !== this.who.id || this.phase !== 'aim') return
    const h = this.hist.filter(h => h.t < t - 180).at(-1); if (h) this.x = h.x; else if (this.hist.length) this.x = this.hist[0].x // the thumb drags as the arm goes, so aim is where it was just before
    this.n = n; this.power = .5; this.hook = this.turned = 0; this.sure = false; this.phase = 'throw'; this.thrownAt = t - clamp(late - 50, 0, 170); this.emit({ type: 'throw', n })
  }
  confirm(id: string, n: number, power: number, twist: number) {
    if (id !== this.who.id || n !== this.n || this.phase !== 'throw' && (this.phase !== 'roll' || this.sure || this.hitAt || this.sim / PACE * 1000 > STILL)) return; this.power = power; this.turned = twist; this.hook = curve(twist); this.sure = true
    if (this.phase === 'roll') { const [, a, v] = this.send(), was = this.b.linvel(); this.b.setLinvel({ x: Math.sin(a) * v, y: was.y, z: -Math.cos(a) * v }, true); this.b.setAngvel({ x: -v / LANE_M.r, y: 0, z: 0 }, true); this.b.collider(0).setMass(this.heavy) } // word came just after the ball went: it takes its real speed from there
  }
  /** how far a curve takes it sideways by the pins */
  private drift(v: number) { const T = (-LANE_M.head - .3) / v - .45; return this.hook * BEND * (T * T / 2 + .45 * T / 2 + .034) }
  /** A ball that would only just miss everything still clips one. */
  private kind(x: number, a: number, v: number) {
    const L = -LANE_M.head - .1, end = x + Math.tan(a) * L + this.drift(v), off = this.pins.filter(p => p.up).map(p => p.p[0] - end).sort((p, q) => Math.abs(p) - Math.abs(q))[0] ?? 0, gap = Math.abs(off) - .14
    return gap > 0 && gap < .13 ? a + Math.sign(off) * gap / L : a
  }
  private luck = [0, 0]; /** how hard it was is known */ private sure = false
  /** a curling ball drives on through */ private get heavy() { return 3 + 3.3 * Math.abs(this.hook) }
  /** where it leaves from, which way and how fast */
  private send() { const wild = 1 + Math.max(0, this.power - .82) * 4, v = lerp(4.9, 7.2, this.power), x = this.x + this.luck[0] * .012 * wild; return [x, this.kind(x, this.luck[1] * .02 * wild, v), v] }
  private release(t: number) {
    const R = this.R, g = () => this.rnd() + this.rnd() + this.rnd() - 1.5; this.luck = [g(), g()]; const [x, a, v] = this.send()
    this.b = this.w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, LANE_M.r, -.1).setLinvel(Math.sin(a) * v, 0, -Math.cos(a) * v).setAngvel({ x: -v / LANE_M.r, y: 0, z: 0 }).setCcdEnabled(true))
    this.w.createCollider(R.ColliderDesc.ball(LANE_M.r).setMass(this.heavy).setFriction(.12).setRestitution(.2), this.b); this.phase = 'roll'; this.releasedAt = this.t0 = t; this.acc = 0; this.sim = 0; this.emit({ type: 'release', kmh: Math.round(v * 3.6), hook: this.hook })
  }
  private step() {
    const b = this.b; this.sim += STEP; let p = b.translation(), v = b.linvel()
    if (!this.hitAt) {
      if (this.gut) { const x = this.gut * .73; b.setLinvel({ x: clamp((x - p.x) * 7, -1.4, 1.4), y: v.y, z: v.z }, true) }
      else { b.setLinvel({ x: v.x + this.hook * BEND * STEP * clamp(this.sim / .45, 0, 1), y: v.y, z: v.z }, true); if (Math.abs(p.x) > LANE_M.half - .01 && p.z > LANE_M.head + .2) { this.gut = Math.sign(p.x); this.emit({ type: 'gutter', side: this.gut }) } }
    }
    this.w.step()
    for (const q of this.pins) if (q.body) { const r = q.body.rotation(), a = q.body.translation(); q.p = [a.x, a.y, a.z]; q.q = [r.x, r.y, r.z, r.w] }
    this.settle(); p = b.translation(); const r = b.rotation(); this.ball = { p: [p.x, p.y, p.z], q: [r.x, r.y, r.z, r.w] }
    if (!this.hitAt && !this.gut && this.pins.some(q => q.body && Math.hypot(q.body.linvel().x, q.body.linvel().z) > .25)) { this.hitAt = this.sim; this.emit({ type: 'hit', speed: Math.hypot(v.x, v.z), x: p.x }) }
    const down = this.pins.filter(q => q.down).length; if (down > this.fell) { this.emit({ type: 'clatter', n: down - this.fell }); this.fell = down }
  }
  /** A pin that has gone over, or been knocked well off its spot, is down for good. If it lands back on its feet it gets pushed over. */
  private settle() {
    this.pins.forEach((q, i) => {
      if (!q.body) return; const dx = q.p[0] - ROW[i][0], dz = q.p[2] - LANE_M.head - ROW[i][1], d = Math.hypot(dx, dz), over = this.isDown(q); q.down ||= over || d > .11
      if (q.down && !over) { const w = q.body.angvel(), a = d > .01 ? [dz / d, -dx / d] : [1, 0]; if (w.x * a[0] + w.z * a[1] < 4) q.body.applyTorqueImpulse({ x: a[0] * 1.3 * STEP, y: 0, z: a[1] * 1.3 * STEP }, true) }
    })
  }
  private isDown(q: { q: number[]; p: number[] }) { return 1 - 2 * (q.q[0] ** 2 + q.q[2] ** 2) < .8 || q.p[1] < -.05 }
  private still() { return this.pins.every(q => !q.body || this.isDown(q) || !q.down && Math.hypot(q.body.linvel().x, q.body.linvel().y, q.body.linvel().z) < .04 && Math.hypot(q.body.angvel().x, q.body.angvel().z) < .25) }

  tick(t: number) {
    if (this.phase === 'walk' && t >= this.until) { this.phase = 'aim'; this.hist = [{ t: t - 1e4, x: this.x }] }
    if (this.phase === 'walk' || this.phase === 'aim' || this.phase === 'throw') this.ball.p = [this.x, LANE_M.r, .3]
    if (this.phase === 'throw' && t >= this.thrownAt + THROW) this.release(t)
    if (this.phase === 'roll' || this.phase === 'show' && t < this.shownAt + 900 && this.b) {
      const want = (t - this.t0) / 1000 * PACE; let k = 0; while (this.sim < want && k++ < CATCH) this.step(); if (k >= CATCH) this.t0 = t - this.sim / PACE * 1000
      if (this.phase === 'roll' && (this.hitAt ? this.sim > this.hitAt + (this.turns ? .5 : .75) && (this.fell === this.standingCount && this.pins.every(q => !q.body || this.isDown(q)) || this.still()) || this.sim > this.hitAt + 2 : this.ball.p[2] < -6.6 || this.sim > 3)) this.result(t)
    }
    if (this.phase === 'show' && t >= this.until) this.next(t)
  }
  private result(t: number) {
    const was = this.standingCount, pins = this.fell; this.standing = this.standing.map((s, i) => s && !this.pins[i].down); const left = this.standingCount, me = this.who, first = was === 10; me.rolls.push(pins); this.count = pins
    const strike = first && !left && !this.second, spare = !strike && !left; let streak = 0; for (let i = me.rolls.length - 1; strike && i >= 0 && me.rolls[i] === 10; i--) streak++
    const up = this.standing.map((s, i) => s ? i : -1).filter(i => i >= 0), split = first && !this.standing[0] && up.length > 1 && up.length < 5 && this.gap(up)
    this.phase = 'show'; this.shownAt = t; this.until = t + (this.turns ? strike || spare ? 1900 : 950 : strike || spare ? 2600 : 1700); this.emit({ type: 'result', pins, left, strike, spare, streak, split, gutter: !!this.gut && !pins })
  }
  private gap(up: number[]) { const seen = [up[0]]; for (const i of seen) for (const j of up) if (!seen.includes(j) && Math.hypot(ROW[i][0] - ROW[j][0], ROW[i][1] - ROW[j][1]) < .32) seen.push(j); return seen.length < up.length }
  private next(t: number) {
    const me = this.who, f = card(me.rolls, this.frames), before = f.findIndex(x => !x.done), mid = before >= 0 && f[before].marks.length > 0
    if (mid) { // same person again: second ball, or a bonus ball in the last frame
      const fresh = !this.standingCount; if (fresh) this.standing = ROW.map(() => true); this.second = !fresh; this.rack(); this.phase = 'walk'; this.until = t + (this.turns ? 400 : 650); this.emit({ type: 'turn', b: me, frame: before, second: this.second }); return
    }
    if (this.at === this.bowlers.length - 1 && before < 0) { this.phase = 'over'; this.emit({ type: 'end' }); return }
    if (this.gate && this.at === this.bowlers.length - 1) { this.phase = 'wait'; return }
    this.at = (this.at + 1) % this.bowlers.length; this.turn(t)
  }
  /** everyone's done: next frame */
  resume(t: number) { if (this.phase === 'wait') { this.at = 0; this.turn(t) } }
  free() { this.w?.free(); this.w = null }
}
