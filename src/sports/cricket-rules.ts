// Backyard cricket. House rules: fence on the full is six, along the ground is four, over the fence is six and out,
// you can't get out first ball, the wickie is automatic, and one hand one bounce is out. No rendering in here.
import { STILL, Timing, lerp, clamp, meet, type P3 } from './timing.ts'
import { YARD } from './yard-size.ts'
export type Ball = 'quick' | 'spin' | 'slow'
export type Batter = { id: string | null; name: string; runs: number; faced: number; outs: number; fours: number; sixes: number; done: boolean }
export type Fielder = { owner: string | null; name: string; hx: number; hz: number; x: number; z: number; job: 'home' | 'chase' | 'catch' | 'throw'; tx: number; tz: number; from: number; by: number; fx: number; fz: number; /** the way round the pool, if it's in the way */ via: Spot | null; wet?: boolean }
type Spot = [number, number]
type Seg = { t0: number; p: P3; v: P3; g: number }
type Sample = { t: number; p: P3; b: number; v: number }
type Bat = { n: number; at: number; e: number; power: number; rise: number; sure: boolean; p: P3 }
type Mark = 'six' | 'four' | 'over' | 'glass' | 'house' | 'pool' | 'hoist' | 'bounce' | 'dog' | 'field' | 'throw' | 'drop' | 'caught' | 'edge' | 'wade'
export type CricketEvent =
  | { type: 'innings'; b: Batter } | { type: 'runup' } | { type: 'release'; ball: Ball; kmh: number; full: boolean; acc: number; /** how far the arm was off, or null if it never came */ e: number | null }
  | { type: 'shot'; e: number; q: number; power: number; edge: boolean; loft: number; n: number; p: P3 } | { type: 'miss'; e: number; n: number; swung: boolean; /** the ball had already gone when it came */ after?: boolean }
  | { type: 'mark'; kind: Mark; p: P3; who?: string; pane?: number } | { type: 'chance'; f: Fielder; t: number; bounce: boolean }
  | { type: 'result'; runs: number; out: boolean; how: string; saved: boolean } | { type: 'end' }
  | { type: 'sub'; id: string; /** who plays for them now, or null: they're back */ name: string | null; job: 'bat' | 'bowl' | 'field' } | { type: 'bigger'; id: string }

export const PITCH = { bat: 5.1, bin: 6.4, crease: -4.3, release: -4.0 }
/** how far from the perfect moment still counts: letting go, hitting, catching. A swing before SOON is a practice one. */
export const WINDOW = { bowl: 234, bat: 250, tap: 190 }
const SOON = 520, RUN = 1650, CONTACT: P3 = [.12, .74, PITCH.bat], CATCH = WINDOW.tap, LOCALS = ['Davo', 'Nan', 'Shaz', 'Uncle Baz']
/** taps this long before a catch or less count as hammering */ const BUSY = 1000
/** who keeps missing gets longer to hit it: how much, after none, one, two and three misses */ const KIND = [1, 1, 1.35, 1.7]
/** From a to b on foot, round the paddling pool unless that's where they're going. Gives the corner to run by. */
const round = (ax: number, az: number, bx: number, bz: number): Spot | null => {
  const { x, z, r } = YARD.pool, R = r + .3, dx = bx - ax, dz = bz - az, k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), nx = ax + dx * k - x, nz = az + dz * k - z, d = Math.hypot(nx, nz)
  if (d >= R || Math.hypot(ax - x, az - z) < R || Math.hypot(bx - x, bz - z) < R) return null
  const l = Math.hypot(dx, dz), [ux, uz] = d > .05 ? [nx / d, nz / d] : [dz / l, -dx / l]; return [x + ux * R * 1.3, z + uz * R * 1.3]
}
const far = (ax: number, az: number, bx: number, bz: number, v = round(ax, az, bx, bz)) => v ? Math.hypot(v[0] - ax, v[1] - az) + Math.hypot(bx - v[0], bz - v[1]) : Math.hypot(bx - ax, bz - az)
/** where they are, k of the way along */
const along = (ax: number, az: number, bx: number, bz: number, v: Spot | null, k: number): Spot => { if (!v) return [lerp(ax, bx, k), lerp(az, bz, k)]; const a = Math.hypot(v[0] - ax, v[1] - az), s = k * far(ax, az, bx, bz, v), b = Math.hypot(bx - v[0], bz - v[1]); return s < a ? [lerp(ax, v[0], s / a), lerp(az, v[1], s / a)] : [lerp(v[0], bx, (s - a) / b), lerp(v[1], bz, (s - a) / b)] }
export const BALLS: Record<Ball, { label: string; sub: string }> = { quick: { label: 'Quick', sub: 'Harder swing, faster ball' }, spin: { label: 'Spinner', sub: 'Turns off the pitch' }, slow: { label: 'Slower one', sub: 'Looks quick, isn’t' } }

export class Cricket {
  phase: 'break' | 'runup' | 'flight' | 'play' | 'dead' | 'over' = 'break'
  order: Batter[]; at = 0; left = 0; lives = 3; bowler: string | null = null; bowlerName = ''
  fielders: Fielder[] = []; ball: Ball = 'quick'; picks = new Map<string, Ball>()
  /** when the bowler's arm should come over, and when the ball should be hit */
  tr = 0; tc = 0; swungAt = -1e9; bowledAt = -1e9; shotAngle = 0; hitAt = 0; runs = 0; runT = 0; chance: { f: Fielder; t: number; bounce: boolean; /** the tap nearest the moment, ms from it */ tap: number | null; /** taps in the last moments: who hammers away has to be luckier */ taps: number } | null = null
  dog = { x: 9.4, z: 3.2, awake: false, chase: null as null | { fx: number; fz: number; x: number; z: number; t0: number; t1: number; via: Spot | null }, has: 0 }
  until = 0; /** how fast this ball was bowled */ kmh = 0; private segs: Seg[] = []; private path: Sample[] = []; private queue: { t: number; f: () => void }[] = []; /** the bowler's swing, once it has come in */ arm: { n: number; at: number; e: number; power: number; sure: boolean } | null = null; private lx = 0; /** how forgiving the timing is, for newcomers */ easy = 1; private last: Ball[] = []; private carrier: { from: number; f?: Fielder; dog?: boolean } | null = null; private thrown: { t0: number; t1: number; a: P3 } | null = null
  /** the swing on its way: at is when it meets the ball, at p */ bat: Bat | null = null; private bot: { at: number; e: number; power: number; rise: number } | null = null; /** when a ball left alone reaches the bin */ binAt = 0; private resolved = false; private bounced = false; private rises = new Map<string, number[]>()
  /** people whose phone has gone, and the local each one's body is lent to until the ball after it's back */ private gone = new Set<string>(); subs = new Map<string, string>(); private recast = false; private auto = false
  /** somebody with a phone is bowling this one, not a local in their place */ get bowls() { return !!this.bowler && (!this.auto || !!this.arm) }
  private misses = new Map<string, number>(); /** this ball: a swing came, or a movement too small to be one */ private heard = false; private weak = false; private waves = 0; private waveT = 0; private smalls = 0; /** the ball just bowled, until it's known how hard */ private sent: { n: number; go: (p: number) => void } | null = null; /** ms this ball may draw a swing out early, being slower than a quick one */ private fooled = 0
  readonly balls: number; private people: { id: string; name: string; phone: string }[]; private timing: Timing; private emit: (e: CricketEvent) => void; private rnd: () => number

  constructor(people: { id: string; name: string; phone: string }[], balls: number, timing: Timing, emit: (e: CricketEvent) => void, t: number, rnd = Math.random) {
    this.people = people; this.balls = balls; this.timing = timing; this.emit = emit; this.rnd = rnd
    const mk = (id: string | null, name: string): Batter => ({ id, name, runs: 0, faced: 0, outs: 0, fours: 0, sixes: 0, done: false })
    this.order = people.map(p => mk(p.id, p.name)); if (people.length === 1) this.order.push(mk(null, 'Uncle Baz')); this.innings(t)
  }
  get batter() { return this.order[this.at] }
  /** runs needed to take the lead, once someone has set a score */
  get target() { const b = this.order.slice(0, this.at).map(o => o.runs); return b.length ? Math.max(...b) + 1 : 0 }
  get firstBall() { return this.batter.faced === 0 }

  private innings(t: number) {
    this.left = this.balls; this.lives = 3; this.last = []; this.smalls = 0; this.fielders = []; this.newBowler(); this.field(); this.phase = 'break'; this.until = t + 3600; this.emit({ type: 'innings', b: this.batter })
  }
  private others() { const me = this.people.find(p => p.id === this.batter.id); return this.people.filter(p => p.id !== me?.id && p.phone !== me?.phone) }
  private newBowler() { const o = this.others(), n = Math.floor((this.balls - this.left) / Math.max(2, Math.ceil(this.balls / Math.max(1, o.length)))); const b = o[n % Math.max(1, o.length)]; this.bowler = b?.id ?? null; this.bowlerName = b?.name ?? 'Davo' }
  /** is there somebody with a phone behind this player */
  private human(id: string | null) { return !!id && !this.gone.has(id) }
  private field() {
    const o = this.others(), B = this.batter, spots: Spot[] = [[1.1, PITCH.crease - .2], [-6.2, -1.6], [6, -1.4], [-2.6, -11.2]], names = LOCALS.filter(n => n !== B.name), rest = o.filter(p => p.id !== this.bowler), was = this.fielders, had = this.subs
    // Everyone who isn't batting gets someone to be. A lone bowler takes every catch going.
    const f = spots.map(([hx, hz], i) => { const p = i === 0 ? o.find(q => q.id === this.bowler) : rest[i - 1] ?? (o.length === 1 ? o[0] : o.length ? o[i % o.length] : undefined), own = !!p && (i === 0 || !!rest[i - 1]); return { owner: p?.id ?? null, own, name: own ? p!.name : names[i % names.length], hx, hz } })
    this.subs = new Map(); this.recast = false
    for (const id of [B.id, ...f.filter(q => q.own).map(q => q.owner)]) if (id && this.gone.has(id)) { // a local with nothing to do, or else one from the field
      let n = names.find(n => !f.some(q => q.name === n) && ![...this.subs.values()].includes(n)); if (!n) { const k = [2, 3, 1].find(k => f[k] && !f[k].own)!; n = f[k].name; f.splice(k, 1) }
      this.subs.set(id, n); for (const q of f) if (q.own && q.owner === id) q.name = n
    }
    this.fielders = f.map(({ owner, name, hx, hz }) => { const w = was.find(q => q.name === name), x = w?.x ?? hx, z = w?.z ?? hz; return { owner, name, hx, hz, x, z, job: w ? 'chase' : 'home', tx: hx, tz: hz, from: this.now, by: this.now + (w ? 1100 : 0), fx: x, fz: z, via: round(x, z, hx, hz) } })
    for (const id of new Set([...had.keys(), ...this.subs.keys()])) if (had.get(id) !== this.subs.get(id)) this.emit({ type: 'sub', id, name: this.subs.get(id) ?? null, job: id === B.id ? 'bat' : id === this.bowler ? 'bowl' : 'field' })
  }
  /** A phone that drops out is played by a local until it's back. Whoever comes back has the bat, the ball or the catch at once; the bodies change between balls. */
  lend(id: string, away: boolean, t: number) {
    if (away === this.gone.has(id)) return; if (away) this.gone.add(id); else this.gone.delete(id)
    if (this.phase === 'break') { this.now = t; this.field() } else this.recast = true
    if (away && id === this.bowler && this.phase === 'runup' && !this.arm) this.auto = true
    if (away && id === this.batter.id && this.phase === 'flight' && !this.bat && !this.bot && t < this.tc - 400) this.guess(.5)
  }
  /** no new ball just yet */ hold(t: number) { if (this.phase === 'break') this.until = Math.max(this.until, t + 900) }
  pick(id: string, b: Ball) { this.picks.set(id, b) }

  /* ---------- inputs ---------- */
  swing(id: string, T: number, n: number, t: number) {
    if (this.gone.has(id)) this.lend(id, false, t)
    const bias = this.timing.bias(id)
    if (id === this.bowler && this.phase === 'runup' && !this.arm) { if (T - bias - this.tr < -SOON) return /* only warming up: they still get to bowl */; this.timing.learn(id, T - this.tr); this.arm = { n, at: Math.max(this.tr - 60, meet(T, t)), e: T - bias - this.tr, power: .5, sure: false }; return }
    if (id !== this.batter.id) return
    if (this.phase === 'dead' && !this.heard) { // the ball has gone, but it still shows how late this player is
      const raw = T - this.tc; if (raw > 0 && raw < 520 && this.binAt < T) { this.heard = true; this.timing.learn(id, raw, this.fooled); this.emit({ type: 'miss', e: raw - bias, n, swung: true, after: true }) } }
    if (this.phase !== 'flight' || this.bat) { this.swungAt = t; return }
    const raw = T - this.tc, e = raw - bias; if (e < -560) { this.swungAt = t; return } // a loosener
    this.heard = true; this.bot = null; this.timing.learn(id, raw, this.fooled); this.play(e, T, n, t, .5, 0, false)
  }
  private play(e: number, T: number, n: number, t: number, power: number, rise: number, sure: boolean) {
    // who swings well before the ball still meets it near the stumps, not halfway down the pitch
    const at = sure || Math.abs(e) > WINDOW.bat * this.easy ? meet(T, t) : Math.max(meet(T, t), this.tc - 180), f = this.flight(at); this.swungAt = Math.max(t, at - 80)
    this.bat = { n, at, e, power, rise, sure, p: [lerp(f[0], CONTACT[0], .5), lerp(clamp(f[1], .35, 1.1), CONTACT[1], .5), lerp(clamp(f[2], 3.6, 5.8), CONTACT[2], .5)] }
  }
  confirm(id: string, n: number, _T: number, power: number, rise: number) {
    // T is no better a time than the swing's own: an arm stays near its peak for a while. And it's the swing's that habits are learned from, so only that one is judged.
    if (this.arm?.n === n && id === this.bowler) { this.arm.power = power; this.arm.sure = true; return }
    if (this.sent?.n === n && id === this.bowler) { const s = this.sent, was = this.tc; this.sent = null; if (this.phase === 'flight' && this.now - this.bowledAt < STILL && !this.bat) { s.go(power); if (this.bot) this.bot.at += this.tc - was } return }
    const h = this.hit, late = !this.bat && h?.b.n === n && this.phase === 'play' && this.now - this.hitAt < STILL, b = late ? h!.b : this.bat; if (!b || b.n !== n || b.sure || id !== this.batter.id) return
    // "Swing up" is judged against how this person usually swings, so nobody is stuck hitting everything in the air.
    const r = this.rises.get(id) ?? []; const usual = r.length > 2 ? [...r].sort((a, c) => a - c)[r.length >> 1] : .15; r.push(rise); if (r.length > 9) r.shift(); this.rises.set(id, r)
    b.power = power; b.rise = .15 + (rise - usual) * .8 + (usual - .15) * .35; b.sure = true; if (late) this.again()
  }
  /** The tap nearest the moment is the one that counts, so an early one costs nothing. */
  tap(id: string, T: number) {
    if (this.gone.has(id)) this.lend(id, false, this.now)
    const c = this.chance; if (!c || c.f.owner !== id) return; const e = T - this.timing.bias(id) - c.t; if (e > -BUSY) c.taps++; if (c.tap === null || Math.abs(e) < Math.abs(c.tap)) c.tap = e
  }
  /** Hammering away always lands near the moment, so it has to land nearer. */
  private get reach() { const n = this.chance!.taps; return n < 2 ? CATCH : n < 3 ? 115 : 130 / n }
  get caughtIt() { const c = this.chance; return !!c && c.tap !== null && Math.abs(c.tap) <= this.reach }
  /** A movement like a swing, but too small to be one. Only near the ball is it a try, and who is walking about makes one after another. */
  small(id: string, T: number) { if (id !== this.batter.id || this.phase !== 'flight' && this.phase !== 'dead') return; const e = T - this.timing.bias(id) - this.tc; if (T <= this.waveT || e > 400) return /* the same one can come by both routes */; this.waveT = T; this.waves++; if (Math.abs(e) < 350) this.weak = true }

  /* ---------- the delivery ---------- */
  private release(t: number) {
    const arm = this.arm, bot = !this.bowler || this.auto && !arm, p = bot ? .3 + this.rnd() * .6 : arm?.power ?? .1, e = arm?.e ?? null, acc = bot ? .55 + this.rnd() * .45 : arm ? clamp(1.12 - Math.abs(arm.e) / 260, 0, 1) : 0
    let ball: Ball = bot ? (this.batter.faced < 2 ? 'quick' : (['quick', 'quick', 'spin', 'slow'] as Ball[])[Math.floor(this.rnd() * 4)]) : this.picks.get(this.bowler!) ?? 'quick'; const full = acc < .22
    this.ball = ball; this.last.push(ball); if (this.last.length > 3) this.last.shift()
    const off = (1 - acc) * (this.rnd() - .5) * 1.5, turn = ball === 'spin' && !full ? (this.rnd() < .5 ? -1 : 1) * lerp(.3, .75, acc) : 0
    this.lx = clamp((this.rnd() - .5) * .5 + off, -1.15, 1.15); this.easy = Math.min(1.75, (full ? 1.45 : ball === 'spin' ? 1.2 : ball === 'slow' ? 1.25 : 1) /* a slower ball draws the swing out early, which nobody's habits make up for */ * KIND[this.misses.get(this.batter.id ?? '') ?? 0])
    const h = full ? .85 : ball === 'quick' ? lerp(.62, .82, this.rnd()) : .66, a: P3 = [-.5, 2.1, PITCH.release], dz = PITCH.bat - a[2]
    const go = (p: number) => { if (ball === 'quick' && !full) this.kmh = Math.round(lerp(92, 138, p))
      const total = full ? 1500 : ball === 'quick' ? lerp(1330, 900, p) : ball === 'spin' ? 1480 : 1690
      if (full) this.segs = [this.arc(t, a, [this.lx, h, PITCH.bat], total, 2.35)]
      else { const k = ball === 'quick' ? .68 : .6, bx: P3 = [this.lx - turn, .07, a[2] + dz * k], T1 = total * k; this.segs = [this.arc(t, a, bx, T1, ball === 'quick' ? 2.0 : 2.6), this.arc(t + T1, bx, [this.lx, h, PITCH.bat], total - T1, h * .8)] }
      this.tc = t + total; const s = this.segs.at(-1)!; this.binAt = this.tc + (PITCH.bin - PITCH.bat) / s.v[2] * 1000
    }
    go(p); this.sent = arm && !arm.sure ? { n: arm.n, go } : null; this.fooled = full || ball !== 'quick' ? 250 : 0; this.phase = 'flight'; this.bat = null; this.bounced = false; this.bowledAt = t; this.arm = null
    if (full || ball !== 'quick') this.kmh = Math.round(full ? 58 : ball === 'spin' ? 68 + this.rnd() * 10 : 74 + this.rnd() * 6); this.emit({ type: 'release', ball, kmh: this.kmh, full, acc, e })
    if (!this.human(this.batter.id)) this.guess(bot ? p : arm?.power ?? .1, full)
  }
  /** Uncle Baz, or whoever bats for an absent friend, reads the same ball better every time he sees it */
  private guess(p: number, full = false) {
    const ball = this.ball, same = this.last.length > 1 && this.last.at(-2) === ball, sd = (ball === 'slow' ? 150 : ball === 'spin' ? 125 : 85 + 70 * p) * (same ? .7 : 1.2) * (full ? .5 : 1), g = this.rnd() + this.rnd() + this.rnd() - 1.5
    this.bot = Math.abs(this.lx) > .75 && this.rnd() < .7 ? null : { at: this.tc - 85, e: g * sd * 2 + (ball === 'slow' && !same ? -70 : 0), power: .12 + this.rnd() * .68, rise: this.rnd() * .75 - .1 }; if (this.bot) this.bot.at += Math.min(0, this.bot.e)
  }
  /** ballistic arc from a to b in T ms, passing height mid halfway */
  private arc(t0: number, a: P3, b: P3, T: number, mid: number): Seg { const s = T / 1000, g = 4 * (2 * mid - a[1] - b[1]) / (s * s) ; return { t0, p: a, v: [(b[0] - a[0]) / s, (b[1] - a[1]) / s + g * s / 2, (b[2] - a[2]) / s], g } }
  private flight(t: number): P3 { const s = this.segs[1] && t >= this.segs[1].t0 ? this.segs[1] : this.segs[0], d = (t - s.t0) / 1000; return [s.p[0] + s.v[0] * d, Math.max(.07, s.p[1] + s.v[1] * d - s.g * d * d / 2), s.p[2] + s.v[2] * d] }

  /* ---------- off the bat ---------- */
  private strike(t: number) {
    const b = this.bat!, W = WINDOW.bat * this.easy, x = Math.abs(b.e) / W, id = this.batter.id; this.bat = null; if (id && x <= 1) this.misses.set(id, Math.max(0, (this.misses.get(id) ?? 0) - 1))
    if (x > 1) { this.emit({ type: 'miss', e: b.e, n: b.n, swung: true }); this.missed = true; return }
    const q = clamp(1.12 - x * 1.12, 0, 1), edge = x > .74, first = this.firstBall; let deg = b.e / (W * .74) * 66 + this.lx * 10 + (this.rnd() - .5) * 12 * x; const luck = (this.rnd() - .5) * 8; let [loft, v] = this.off(b, q, luck)
    if (edge) { if (b.e < 0) { deg = -40 + (this.rnd() - .5) * 110; loft = 66 + this.rnd() * 8; v = 13 + this.rnd() * 2.5 } else { deg = 158 + this.rnd() * 22; loft = 6 + this.rnd() * 14; v = 11 } } // skied, or a nick behind
    this.shotAngle = deg; this.phase = 'play'; this.hitAt = t; this.runs = 0; this.runT = 0; this.resolved = false; this.queue = []; this.carrier = null; this.thrown = null; this.chance = null
    this.emit({ type: 'shot', e: b.e, q, power: b.power, edge, loft, n: b.n, p: b.p })
    this.hit = edge ? null /* that goes no harder for a harder swing */ : { b, q, luck, was: this.fielders.map(f => ({ ...f })) }; this.fixed = null; this.fly(b.p, deg, loft, v)
    if (edge && b.e >= 0) { // automatic wickie: a nick carries or it doesn't
      const out = this.rnd() < .55; this.at_(420, () => { this.mark('edge', [0, .8, 8]); out ? this.result(0, true, 'Nicked it, auto wickie') : this.result(1, false, 'Edged past the bin') }); void first; return
    }
    this.plan(0, null)
  }
  /** how high and how fast it leaves the bat */
  private off(b: Bat, q: number, luck: number): [number, number] { return [clamp(6 + b.rise * 42 + (b.power - .5) * 12 + luck, -5, 58), lerp(9.5, 23.5, b.power) * lerp(.6, 1, q)] }
  private fly(p: P3, deg: number, loft: number, v: number) { const r = deg * Math.PI / 180, l = loft * Math.PI / 180; this.path = this.roll(p, [Math.sin(r) * Math.cos(l) * v, Math.sin(l) * v, -Math.cos(r) * Math.cos(l) * v], 0, 0); this.peak = Math.max(...this.path.map(s => s.b ? 0 : s.p[1])) }
  /** the shot just played, how it was and where everyone stood */ private hit: { b: Bat; q: number; luck: number; was: Fielder[] } | null = null; /** where the ball was going until it was known how hard it was hit, and when that was */ private fixed: { path: Sample[]; t: number } | null = null
  /** The ball had only just left when word came of how hard it was hit: it goes the same way, but as hard as that. Nobody has moved yet, and the first of its sounds are only made once. */
  private again() {
    const { b, q, luck, was } = this.hit!; this.fixed = { path: this.path, t: this.now }; this.fielders.forEach((f, i) => Object.assign(f, was[i])); this.dog.chase = null; this.runs = this.runT = 0; this.chance = this.wait = null
    this.fly(b.p, this.shotAngle, ...this.off(b, q, luck)); this.plan(0, null); this.queue = this.queue.filter(e => e.t > this.now)
  }
  private missed = false
  private at_(ms: number, f: () => void) { this.queue.push({ t: this.hitAt + ms, f }); this.queue.sort((a, b) => a.t - b.t) }
  private mark(kind: Mark, p: P3, who?: string, pane?: number) { this.emit({ type: 'mark', kind, p, who, pane }) }

  /** Where the ball goes if nobody touches it. Boundaries and backyard hazards are found on the way. */
  private fate: { t: number; kind: 'six' | 'four' | 'over' | 'pool' } | null = null
  private roll(p0: P3, v0: P3, t0: number, bounces: number): Sample[] {
    const o: Sample[] = [], p = [...p0] as P3, v = [...v0] as P3, dt = 1 / 120; let b = bounces, over = false, hoist = false; this.fate = null; this.marks = []
    for (let i = 0; i < 120 * 9; i++) {
      const s = Math.hypot(...v), t = t0 + i * dt * 1000; if (i % 2 === 0) o.push({ t, p: [...p], b, v: s }); if (s < .15 && p[1] < .1) break
      const d = 1 - .012 * s * dt; v[0] *= d; v[1] = v[1] * d - 9.8 * dt; v[2] *= d; const was = [...p] as P3; for (let k = 0; k < 3; k++) p[k] += v[k] * dt
      if (p[1] < .07) { p[1] = .07; if (v[1] < -1.1) { if (!over) this.marks.push({ t, kind: 'bounce', p: [...p] }); v[1] *= -.52; v[0] *= .74; v[2] *= .74; b++ } else { v[1] = 0; const f = Math.max(0, 1 - 2.6 * dt / Math.max(.01, Math.hypot(v[0], v[2]))); v[0] *= f; v[2] *= f; if (!b) b = 1 } }
      const { hoist: h, pool: w } = YARD, hd = Math.hypot(p[0] - h.x, p[2] - h.z)
      if (!hoist && !over && (hd < h.r && p[1] > h.y && p[1] < h.y + .55 || hd < .16 && p[1] < 2.6)) { hoist = true; this.marks.push({ t, kind: 'hoist', p: [...p] }); const a = this.rnd() * 6.28; v[0] = Math.cos(a) * 2.6; v[2] = Math.sin(a) * 2.6; v[1] = 1.5 }
      if (!over && Math.hypot(p[0] - w.x, p[2] - w.z) < w.r && p[1] < .5) { this.marks.push({ t, kind: 'pool', p: [...p] }); if (!this.fate) this.fate = { t, kind: 'pool' }; for (let k = 0; k < 90; k++) o.push({ t: t + k * 16.7, p: [p[0], .42, p[2]], b, v: 0 }); break }
      const hit = Math.abs(p[0]) > YARD.side ? 0 : p[2] < YARD.back || p[2] > YARD.near - 1 ? 2 : -1
      if (hit >= 0 && !over) {
        if (p[1] > YARD.clip) { over = true; this.marks.push({ t, kind: 'over', p: [...p] }); if (!this.fate) this.fate = { t, kind: 'over' } }
        else { if (!this.fate) { this.fate = { t, kind: b ? 'four' : 'six' }; this.marks.push({ t, kind: b ? 'four' : 'six', p: [...p] }) } const h = hit as 0 | 2; p[h] = was[h]; v[h] *= -.42; v[h === 0 ? 2 : 0] *= .7 }
      }
      const H = YARD.house, hz = H.z + 2.6; if (over && was[2] > hz && p[2] <= hz && Math.abs(p[0] - H.x) < 4.7 && p[1] < 4.6) { const pane = [-2.9, -.7, 3.2].findIndex(x => Math.abs(p[0] - H.x - x) < .95 && p[1] > 2.6 && p[1] < 4.3); this.marks.push({ t, kind: pane < 0 ? 'house' : 'glass', p: [...p], pane }); if (pane >= 0) break; p[2] = hz; v[2] *= -.35 }
      if (over && t - this.fate!.t > 1900) break
    }
    return o
  }
  /** how high it goes before it first comes down */ peak = 0
  private marks: { t: number; kind: Mark; p: P3; pane?: number }[] = []

  private plan(from: number, late: Fielder | null) {
    this.queue = []; for (const m of this.marks) if (m.t >= from) this.at_(m.t, () => this.mark(m.kind, m.p, undefined, m.pane))
    const fate = this.fate, end = fate?.t ?? 1e9, need = (f: Fielder, p: P3, r: number, sp = 5.3) => (f === late ? from + 750 : from ? from + 100 : f === this.fielders[0] ? 620 : 430) + Math.max(0, far(f.x, f.z, p[0], p[2]) - r) / sp * 1000
    let air: { f: Fielder; s: Sample; m: number } | null = null, one: { f: Fielder; s: Sample } | null = null, gnd: { f: Fielder; s: Sample } | null = null, dog: Sample | null = null
    for (const s of this.path) {
      if (s.t < from || s.t >= end) continue
      for (const f of this.fielders) {
        if (!late && !s.b && s.t > 640 && s.p[1] > .4 && s.p[1] < 2.05 && s.p[2] < 9) { const m = s.t - need(f, s.p, .5, 3.7); if (m > 0 && (!air || air.f === f && s.p[1] > 1.35)) air = { f, s, m } }
        if (!late && s.b === 1 && this.human(f.owner) && !one && s.t > 850 && s.p[1] > .55 && s.p[1] < 1.9 && s.t > need(f, s.p, .8)) one = { f, s }
        if (!gnd && s.b && s.p[1] < 1.2 && s.t > need(f, s.p, .6)) gnd = { f, s }
      }
      if (!dog && this.dog.awake && s.b && s.p[1] < .7 && s.v < 9 && s.t > 550 + Math.hypot(s.p[0] - this.dog.x, s.p[2] - this.dog.z) / 8.2 * 1000) dog = s
    }
    const go = (f: Fielder, p: P3, t: number, job: Fielder['job']) => { f.fx = f.x; f.fz = f.z; f.job = job; const d = Math.hypot(p[0] - f.x, p[2] - f.z) || 1, k = Math.max(0, 1 - .45 / d); f.tx = f.x + (p[0] - f.x) * k; f.tz = f.z + (p[2] - f.z) * k; if (job === 'chase') { const w = YARD.pool, a = Math.hypot(f.tx - w.x, f.tz - w.z), R = w.r + .4; if (a < R) { const b = Math.hypot(f.x - w.x, f.z - w.z) || 1; f.tx = w.x + (f.x - w.x) / b * R; f.tz = w.z + (f.z - w.z) / b * R } } f.via = round(f.x, f.z, f.tx, f.tz); f.from = this.hitAt + from + (f === late ? 700 : 200); f.by = Math.max(f.from + 60, this.hitAt + t - 60) }
    if (air) {
      const { f, s, m } = air; go(f, s.p, s.t, 'catch')
      if (this.human(f.owner)) { this.offer(f, s, false); return }
      const hard = this.path[0].v > 17 && s.t < 900 ? .3 : 0, ok = this.rnd() < clamp(.24 + .4 * Math.min(1, m / 900) - hard, .08, .6)
      this.at_(s.t, () => ok ? this.caught(f, s, false) : this.dropped(f, s)); return
    }
    const g = gnd as { f: Fielder; s: Sample } | null, d = dog as Sample | null, o = one as { f: Fielder; s: Sample } | null
    if (o && (!g || o.s.t < g.s.t + 250)) { go(o.f, o.s.p, o.s.t, 'catch'); this.offer(o.f, o.s, true); return }
    if (d && (!g || d.t < g.s.t)) {
      this.dog.chase = { fx: this.dog.x, fz: this.dog.z, x: d.p[0], z: d.p[2], t0: this.hitAt + 550, t1: this.hitAt + d.t, via: round(this.dog.x, this.dog.z, d.p[0], d.p[2]) }; const near = [...this.fielders].sort((a, b) => Math.hypot(a.x - d.p[0], a.z - d.p[2]) - Math.hypot(b.x - d.p[0], b.z - d.p[2]))[0]; go(near, d.p, d.t + 1500, 'chase')
      this.at_(d.t, () => { this.dog.has = this.hitAt + d.t; this.carrier = { from: this.hitAt + d.t, dog: true }; this.mark('dog', d.p) }); this.finish(near, d.t + 1750, this.path.at(-1)!.p, true); return
    }
    if (fate) { const s = this.path.find(s => s.t >= fate.t)!, f = [...this.fielders].sort((a, b) => Math.hypot(a.x - s.p[0], a.z - s.p[2]) - Math.hypot(b.x - s.p[0], b.z - s.p[2]))[0]; go(f, s.p, Math.max(fate.t, need(f, s.p, 1)), 'chase'); this.boundary(fate); return }
    if (g) { go(g.f, g.s.p, g.s.t, 'chase'); this.finish(g.f, g.s.t, g.s.p, false) } else { const s = this.path.at(-1)!, f = this.fielders[1]; go(f, s.p, s.t + 600, 'chase'); this.finish(f, s.t + 700, s.p, false) }
  }
  private boundary(f: { t: number; kind: string }) {
    const B = this.batter; if (f.kind === 'pool') { this.at_(f.t + 350, () => this.result(3, false, 'In the pool, three')); return }
    if (f.kind === 'four') this.at_(f.t + 60, () => { B.fours++; this.result(4, false, 'Four') }); else if (f.kind === 'six') this.at_(f.t + 60, () => { B.sixes++; this.result(6, false, 'Six on the full') })
    else { const g = this.marks.find(m => m.kind === 'glass'); this.at_((g?.t ?? f.t) + (g ? 250 : 650), () => { B.sixes++; this.result(6, true, g ? 'Six, out and a window' : 'Six and out') }) }
  }
  private finish(f: Fielder, t: number, p: P3, dog: boolean) {
    const D = Math.hypot(p[0], p[2] - 6), done = t + 430 + D / 17 * 1000, n = clamp(Math.floor((done - 300) / 1500), 0, 3); this.runs = n; this.runT = this.hitAt + done
    this.at_(t, () => { if (dog) { this.carrier = null; this.dog.chase = null } this.carrier = { from: this.hitAt + t, f }; f.job = 'throw'; this.mark('field', p, f.name) })
    this.at_(t + 430, () => { this.carrier = null; this.thrown = { t0: this.hitAt + t + 430, t1: this.hitAt + done, a: [f.x, 1.5, f.z] }; this.mark('throw', p) })
    this.at_(done, () => this.result(n, false, n ? ['', 'One run', 'Two runs', 'Three runs'][n] : 'No run'))
  }
  private offer(f: Fielder, s: Sample, bounce: boolean) {
    const call = () => { this.chance = { f, t: this.hitAt + s.t, bounce, tap: null, taps: 0 }; this.wait = s; this.emit({ type: 'chance', f, t: this.chance.t, bounce }) }
    if (this.hit && !this.hit.b.sure && this.now - this.hitAt < STILL) this.at_(STILL, call) /* it may yet turn out to go somewhere else */; else call()
    this.at_(s.t + CATCH + 60 + Math.max(0, this.timing.bias(f.owner)), () => { if (this.chance) this.settle(s) })
  }
  private wait: Sample | null = null
  /** Whoever tapped took the catch, even when it's Nan's hands it lands in. */
  credit(f: Fielder) { return this.human(f.owner) && this.people.find(p => p.id === f.owner)?.name || f.name }
  private settle(s: Sample) { const c = this.chance!, ok = this.caughtIt || !this.human(c.f.owner) && this.rnd() < .45; this.chance = null; this.wait = null; if (ok) this.caught(c.f, s, c.bounce); else this.dropped(c.f, s) }
  private caught(f: Fielder, s: Sample, bounce: boolean) { this.queue = []; this.carrier = { from: this.hitAt + s.t, f }; this.mark('caught', s.p, f.name); this.result(0, true, bounce ? `One hand, one bounce, ${this.credit(f)}` : `Caught by ${this.credit(f)}`) }
  private dropped(f: Fielder, s: Sample) { this.mark('drop', s.p, f.name); f.x = f.tx; f.z = f.tz; const a = this.rnd() * 6.28, t = Math.max(s.t, 1); this.path = [...this.path.filter(q => q.t < t), ...this.roll([s.p[0], s.p[1], s.p[2]], [Math.cos(a) * 1.6, .6, Math.sin(a) * 1.6], t, Math.max(1, s.b))]; this.plan(t, f) }

  private result(runs: number, out: boolean, how: string) {
    if (this.resolved) return; this.resolved = true; this.missed = false; const saved = out && this.firstBall, B = this.batter; this.runs = Math.min(this.runs, runs); if (saved) { out = false; if (!/^Six/.test(how)) runs = 0 }
    if (/^Bowled|^Missed/.test(how) && B.id) this.misses.set(B.id, Math.min(3, (this.misses.get(B.id) ?? 0) + 1)); B.runs += runs; B.faced++; this.left--; if (out) { B.outs++; this.lives-- } this.phase = 'dead'; this.until = this.now + (out || runs > 3 || saved ? 2500 : 1500); this.emit({ type: 'result', runs, out, how, saved })
  }
  private now = 0
  tick(t: number) {
    this.now = t; for (const f of this.fielders) { if (f.job !== 'home' && f.by > f.from) { const k = clamp((t - f.from) / (f.by - f.from), 0, 1); [f.x, f.z] = along(f.fx, f.fz, f.tx, f.tz, f.via, k); const wet = Math.hypot(f.x - YARD.pool.x, f.z - YARD.pool.z) < YARD.pool.r; if (wet && !f.wet) this.mark('wade', [f.x, .4, f.z], f.name); f.wet = wet } }
    const D = this.dog; if (D.chase) { const k = clamp((t - D.chase.t0) / (D.chase.t1 - D.chase.t0), 0, 1); [D.x, D.z] = along(D.chase.fx, D.chase.fz, D.chase.x, D.chase.z, D.chase.via, k) } if (this.carrier?.dog) { const a = (t - this.carrier.from) / 420; D.x = clamp(D.chase!.x + Math.sin(a * 2) * 2.2, -12, 12); D.z = clamp(D.chase!.z + (1 - Math.cos(a * 2)) * 1.6, -13, 9) }
    if (this.phase === 'break' && t >= this.until) { this.phase = 'runup'; this.tr = t + RUN; this.arm = null; this.resolved = this.missed = this.heard = this.weak = false; this.waves = 0; this.bot = null; this.auto = !this.human(this.bowler); this.segs = []; this.emit({ type: 'runup' }) }
    if (this.phase === 'runup' && (!this.auto || this.arm ? this.arm ? t >= Math.max(this.arm.at, this.tr) && (this.arm.sure || t >= this.arm.at + 120) /* how hard it was is only known just after the arm comes over: without waiting for it, that would be up to when the picture was drawn */ : t >= this.tr + 340 + Math.max(0, this.timing.bias(this.bowler)) : t >= this.tr)) this.release(t)
    if (this.phase === 'flight') {
      if (this.segs[1] && !this.bounced && t >= this.segs[1].t0) { this.bounced = true; this.mark('bounce', this.segs[1].p) }
      if (this.bot && t >= this.bot.at && !this.bat) { const b = this.bot; this.bot = null; this.play(b.e, t + 85, 0, t, b.power, b.rise, true) }
      if (this.bat && t >= this.bat.at && (this.bat.sure || t >= this.bat.at + 85)) this.strike(t)
      else if (!this.bat && t >= (this.missed || !this.human(this.batter.id) ? this.binAt : Math.max(this.binAt + 95, this.tc + WINDOW.bat * this.easy + this.timing.bias(this.batter.id) - 20))) { // give a late swing a moment to arrive before calling it
        const swung = this.missed; if (!swung) this.emit({ type: 'miss', e: 0, n: 0, swung: false }); this.hitAt = t
        const on = Math.abs(this.flight(this.binAt)[0]) < .43; if (Math.abs(this.lx) > .95 && !swung) { this.left++; this.batter.faced--; this.result(1, false, 'Wide') } else on ? this.result(0, true, 'Bowled him'.replace(' him', '')) : this.result(0, false, swung ? 'Missed it' : 'Left alone')
      }
    }
    if (this.phase === 'play') { if (this.chance && this.caughtIt && t >= this.chance.t && this.wait) this.settle(this.wait); while (this.queue.length && t >= this.queue[0].t && this.phase === 'play') this.queue.shift()!.f() }
    else if (this.phase === 'dead') { while (this.queue.length && t >= this.queue[0].t) this.queue.shift()!.f(); if (t >= this.until) this.next(t) }
  }
  private next(t: number) {
    const last = this.at === this.order.length - 1; this.queue = []; this.path = []; this.segs = []; this.carrier = null; this.thrown = null; this.runs = 0; this.chance = null
    for (const f of this.fielders) { f.fx = f.x; f.fz = f.z; f.tx = f.hx; f.tz = f.hz; f.from = t; f.by = t + 1100; f.job = 'chase'; f.via = round(f.x, f.z, f.hx, f.hz) } const d = this.dog; d.chase = null; d.has = 0; d.awake = this.rnd() < .5; if (!d.awake) { d.x = 9.4; d.z = 3.2 }
    if (this.left <= 0 || this.lives <= 0 || last && this.batter.runs >= this.target) { this.batter.done = true; if (last) { this.phase = 'over'; this.emit({ type: 'end' }); return } this.at++; this.innings(t); return }
    if (this.human(this.batter.id)) { this.smalls = this.weak && !this.heard && this.waves < 3 ? this.smalls + 1 : 0; if (this.smalls === 2) this.emit({ type: 'bigger', id: this.batter.id! }) }
    const was = this.bowler; this.newBowler(); if (was !== this.bowler || this.recast) this.field(); this.phase = 'break'; this.until = t + (this.bowler ? 1900 : 1000)
  }

  /** null while nobody should see it */
  ballAt(t: number): P3 | null {
    if (this.phase === 'break' || this.phase === 'runup' || this.phase === 'over') return null
    if (this.phase === 'flight' || !this.path.length) { if (!this.segs.length) return null; const s = Math.min(t, this.binAt + (this.phase === 'dead' || Math.abs(this.flight(this.binAt)[0]) < .43 ? 0 : 200)), f = this.flight(s); if (this.phase === 'dead') return [f[0], Math.max(.07, f[1] - (t - this.binAt) / 1000 * 2), f[2]]; if (this.bat && t > this.bat.at - 70) { const k = clamp(1 - (this.bat.at - t) / 70, 0, 1); return [lerp(f[0], this.bat.p[0], k), lerp(f[1], this.bat.p[1], k), lerp(f[2], this.bat.p[2], k)] } return f }
    if (this.carrier) return null
    if (this.thrown) { const { t0, t1, a } = this.thrown, k = clamp((t - t0) / (t1 - t0), 0, 1); return [lerp(a[0], .2, k), lerp(a[1], .9, k) + Math.sin(k * Math.PI) * 1.1, lerp(a[2], 6, k)] }
    const f = this.fixed, p = this.on(this.path, t); if (!f || t >= f.t + 100) return p
    const w = this.on(f.path, t), k = clamp((t - f.t) / 100, 0, 1); return [lerp(w[0], p[0], k), lerp(w[1], p[1], k), lerp(w[2], p[2], k)] // no jump
  }
  private on(p: Sample[], t: number): P3 {
    const u = t - this.hitAt; let i = Math.min(p.length - 1, Math.max(0, Math.floor(u / 16.7))); while (i > 0 && p[i].t > u) i--; while (i < p.length - 1 && p[i + 1].t <= u) i++
    const a = p[i], b = p[Math.min(p.length - 1, i + 1)], k = b.t > a.t ? clamp((u - a.t) / (b.t - a.t), 0, 1) : 0; return [lerp(a.p[0], b.p[0], k), lerp(a.p[1], b.p[1], k), lerp(a.p[2], b.p[2], k)]
  }
  get holder(): Fielder | 'dog' | null { return this.carrier ? this.carrier.dog ? 'dog' : this.carrier.f! : null }
}
