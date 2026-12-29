// Phone-side swing detector, tuned on recorded play: real swings peak at 1,150-1,500 deg/s whatever way the
// phone is held, backswings and follow-throughs stay under 550. So speed decides, and direction only vetoes.
export type Vec = [number, number, number]
export type SwingEvent = { type: 'swing'; t: number; w: number } | { type: 'confirm'; t: number; tPeak: number; peak: number; /** golf: how far back it went, degrees */ back?: number }
/** detection fires about this long before the arm is at full speed */
export const LEAD = 85

const len = (v: Vec) => Math.hypot(v[0], v[1], v[2])
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), n = s.length; return (s[n >> 1] + s[n - 1 >> 1]) / 2 }

export class Detector {
  /** this player's usual top speed, deg/s */
  ref = 1000
  /** the last few, starting from what's usual for people, so one faint or furious practice swing doesn't decide how hard the next is */ private peaks = [1000]; /** how fast their real swings are, without that start: what tells a backswing from a swing */ private own = 1000; private seen = 0; private dir: Vec = [0, 0, 0]
  /** a movement like a swing but too small to count has just ended: when it was fastest, else 0 */ weak = 0; private low = 0; private tLow = 0
  private live = false; private peak = 0; private tFire = -1e9; private tPeak = 0; private at: Vec = [0, 0, 0]; private prev = 0
  get on() { return Math.min(620, Math.max(400, this.own * .45)) }

  /** t ms, gyro deg/s, |acceleration without gravity| m/s². held: a thumb is on the screen */
  push(t: number, g: Vec, a: number, held = true): SwingEvent | null {
    const m = len(g), was = this.prev; this.prev = m
    this.weak = 0
    if (!this.live) {
      if (held && m > this.low) { this.low = m; this.tLow = t } else if (m < this.low * .6) { if (this.low > 220 && this.tLow - this.tFire > 600) this.weak = this.tLow; this.low = 0 }
      // Without a thumb down nothing is consumed, so a stray wave can't swallow the real swing after it.
      if (!held || m < this.on || m <= was || a < 14 || t - this.tFire < 380) return null
      const along = (g[0] * this.dir[0] + g[1] * this.dir[1] + g[2] * this.dir[2]) / (m * (len(this.dir) || 1))
      if (this.peaks.length > 1 && along < -.45 && m < this.own * .7) return null // a big backswing
      this.live = true; this.low = 0; this.tFire = t; this.peak = m; this.tPeak = t; this.at = g
      return { type: 'swing', t, w: m }
    }
    if (m > this.peak) { this.peak = m; this.tPeak = t; this.at = g }
    else if (m < this.peak * .88 || t - this.tPeak > 30 && t - this.tFire > 150 /* an arm can stay fast for a while after its peak, and the ball is waiting to hear how hard it was */ || t - this.tFire > 320) {
      this.live = false; this.learn()
      return { type: 'confirm', t, tPeak: this.tPeak, peak: this.peak }
    }
    return null
  }
  private learn() {
    if (this.peak < 480) return
    this.peaks.push(this.peak); this.seen++; if (this.peaks.length > 7) this.peaks.shift()
    const mid = median(this.peaks); this.ref = median(this.peaks.filter(p => p > mid * .62)) // a backswing that slipped in early isn't a swing. Not measured from the fastest: one wild whip would leave every usual swing after it with no power at all
    const mine = this.peaks.slice(this.seen < 7 ? 1 : 0), top = Math.max(...mine); this.own = median(mine.filter(p => p > top * .62))
    for (let i = 0; i < 3; i++) this.dir[i] = this.dir[i] * .7 + this.at[i] / this.peak * .3
  }
}

/* ---------- bowling: throws too gentle for the detector above ---------- */
type Lobe = { g: Vec; peak: number; t: number; a: number; /** how fast the arm came the other way just before, deg/s */ back: number }
/** Someone sitting down, or small, or handed the phone by a hard swinger, throws no faster than others swing back. Speed can't tell those
 *  apart. The way their last throw went can, so then it goes at once; until there's been one, it waits to see that nothing faster follows. */
export class Gentle {
  private low = 250; private jolt = 5; private dir: Vec = [0, 0, 0]; private now: Lobe | null = null; private best: Lobe | null = null; private loud = 0; private until = 0; private said = -1e9
  /** a real throw went: this is the way it goes, and what follows it means nothing */
  threw(t: number, g: Vec) { this.dir = g; this.now = this.best = null; this.until = t + 1300 }
  /** the peak of a gentle throw, or 'weak' for one too soft even for that, which then counts next time. rise: whether the phone's far end was going up or down then, -1 to 1 */
  push(t: number, g: Vec, a: number, held: boolean, rise: (t: number) => number = () => 0): Lobe | 'weak' | null {
    const m = len(g), like = (p: Vec, q: Vec) => (p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / ((len(p) * len(q)) || 1); if (!held || t < this.until) { this.now = this.best = null; return null }
    if (m > 60) {
      if (!this.now || like(g, this.now.g) < -.3) this.now = { g, peak: m, t, a, back: this.now?.peak ?? 0 }
      else { if (m > this.now.peak) { this.now.peak = m; this.now.g = g; this.now.t = t } this.now.a = Math.max(this.now.a, a) }
      if (!this.best || this.now.peak > this.best.peak * .75) this.best = this.now
    }
    const b = this.best; if (!b) return null; const known = like(b.g, this.dir), sure = known > .6 && b.peak >= this.low && b.a >= this.jolt; if (m > b.peak * (sure ? .7 : .4)) this.loud = t
    const wait = sure ? 25 : b.back && known > -.3 ? 220 : 900; if (t - this.loud < wait && t - b.t < wait + 600) return null
    this.now = this.best = null; if (b.a < 2.5 || b.peak < (b.back || known > .6 ? 150 : 220)) return null // only fiddling with it, or a look at it
    const down = rise(b.t) < -.6, turned = known < -.3; if (!sure && (down || turned) && b.peak < b.back * 2 || down && !b.back) { if (turned && !down) this.dir = [0, 0, 0] /* or somebody else has it, the other way up */; return null } // an arm being lowered, or put back where it was
    if (b.peak >= this.low && b.a >= this.jolt && (sure || b.peak > b.back * 1.15 && b.back && !down)) { this.threw(t, b.g); return b }
    this.low = Math.min(this.low, b.peak * .8); this.jolt = Math.min(this.jolt, b.a * .8); this.dir = b.g; if (t - this.said < 2500) return null; this.said = t; return 'weak'
  }
}

/* ---------- golf: gentle swings, so speed can't decide ---------- */
/** as little as a tap-in needs, degrees back. Anything less could be a shaky hand, so nothing on the screen or in the hand asks for less. */
export const TAP = 13
/** A swing comes down at 4 to 11 times its backswing a second, going by real ones; a club being put down manages 2.3 at most. */
const BRISK = 3
/** People let go up to a second before they hit, so a club that's back stays live this long after, ms. */
const SLIP = 1500
/** A club goes back, then comes through. The ball is struck as the phone gets back to where it started, however slowly it's moving,
 *  so a tap-in and a full swing are the same movement. Only the gyro is used, so any grip works. */
export class ClubSwing {
  /** degrees taken back from where it was resting, and how fast it's turning */
  back = 0; speed = 0
  /** how far back this swing went, which is how hard it hits. It stays put on the way down. */ get far() { return this.phase === 'down' || this.phase === 'thru' ? this.top : this.back }
  /** the last one that came to nothing: why, how far back it had been and how fast it came down. Whoever has said so clears it. */ lost: { why: 'let go' | 'put down' | 'no thumb'; back: number; peak: number } | null = null
  private thumb = false; private low = 0; private off = -1e9; private from = 0
  private v: Vec = [0, 0, 0]; private u: Vec = [0, 0, 0]; private top = 0; private last = 0; private still = 0; private stall = 0; private peak = 0; private tPeak = 0; private tFire = -1e9; private real = false
  phase: 'set' | 'back' | 'down' | 'thru' | 'done' = 'set'
  private zero() { this.v = [0, 0, 0]; this.top = this.back = this.still = this.stall = this.peak = 0; this.phase = 'set'; this.real = false }
  /** min: the slowest swing that counts, deg/s. touch: a thumb is down. Without one it's a practice swing, and nothing is returned. Letting go calls the swing off, but only once it's clear no swing is coming. */
  push(t: number, g: Vec, touch: boolean, min = 60): SwingEvent | null {
    if (touch) this.off = t; const gone = t - this.off, held = gone < 320, dt = Math.min(50, Math.max(0, t - this.last)) / 1000, m = len(g)
    if (this.real && gone > SLIP && (this.phase === 'back' || this.phase === 'down' && this.peak < min)) { this.no('let go'); this.real = false }
    if (held && !this.thumb && m < 90 && (this.phase === 'set' || this.phase === 'back' || this.phase === 'down' && this.peak < min)) this.zero(); this.thumb = held // the thumb goes down: this is where the swing starts from, even if it was easing back from a practice one
    this.last = t; this.speed = m; this.still = m < 13 ? this.still + dt : 0
    for (let i = 0; i < 3; i++) this.v[i] += g[i] * dt
    const ext = len(this.v), rate = g[0] * this.u[0] + g[1] * this.u[1] + g[2] * this.u[2]
    if (this.phase === 'set') { // at rest: small shuffles don't add up to a backswing
      this.back = ext; if (this.still > .2) this.zero(); if (ext > 9) { this.phase = 'back'; this.real = held; this.top = 0 } else return null
    }
    if (this.phase === 'back') {
      if (ext > this.top) { this.top = ext; this.u = this.v.map(x => x / ext) as Vec } this.back = ext; if (m > this.peak) { this.peak = m; this.tPeak = t }
      if (this.still > ((this.real || held) && this.top >= TAP ? 8 : .9)) { this.zero(); return null } // a new way of standing. With a thumb down it's someone judging it at the top, so they get longer.
      if (this.peak > 700 && m < this.peak * .8) { this.top = Math.min(118, this.peak / 9); return this.fire(t, held, min) } // straight through with no backswing: a whack is a whack
      if (rate < -20 && ext < this.top * .96) { if (this.top < 11) { if (ext < 6) this.phase = 'set' /* still measured from the same place, or going on through would pass for a backswing */; return null } this.phase = 'down'; this.from = this.top; this.peak = 0; this.stall = this.low = 0; this.real ||= held }
      return null
    }
    if (this.phase === 'down') {
      const s = this.back = Math.max(0, this.v[0] * this.u[0] + this.v[1] * this.u[1] + this.v[2] * this.u[2]); if (m > this.peak) { this.peak = m; this.tPeak = t }
      this.low += dt; if (this.peak < min && this.low > .3) this.top = s // easing it back down, having gone too far
      this.stall = -rate < 8 ? this.stall + dt : 0; if (this.stall > .15) { if (s > this.top * .3) { this.phase = 'back'; this.top = s; this.peak = 0 } else this.zero(); return null }
      return s + rate * LEAD / 1000 <= this.top * .05 ? this.fire(t, held, Math.max(min, this.from * BRISK)) : null
    }
    if (this.phase === 'thru') {
      this.back = 0; if (m > this.peak) { this.peak = m; this.tPeak = t } if (m > this.peak * .85 && t - this.tFire < 150) return null
      this.phase = 'done'; this.still = 0; return this.real ? { type: 'confirm', t, tPeak: this.tPeak, peak: this.peak, back: this.top } : null
    }
    this.back = 0; if (this.still > .22 || t - this.tFire > 1500) this.zero(); return null
  }
  private no(why: 'let go' | 'put down' | 'no thumb') { const back = Math.max(this.top, this.phase === 'down' ? this.from : 0); if (back >= TAP) this.lost = { why, back, peak: this.peak } }
  private fire(t: number, held: boolean, min: number): SwingEvent | null { if (this.peak < min) { if (this.real) this.no(t - this.off < 320 ? 'put down' : 'let go'); this.zero(); return null } this.real ||= held; if (!this.real) this.no('no thumb'); this.phase = 'thru'; this.tFire = t; this.back = 0; return this.real ? { type: 'swing', t, w: this.peak } : null }
}

/** 0 to 1, where .5 is this player's usual swing. Real peaks only vary by about 10%, so spread them out. */
export const power = (peak: number, ref: number) => Math.min(1, Math.max(0, .52 + (peak / ref - 1) * 2.1))

/* ---------- what the phone did through the swing, from its orientation ---------- */
export type Quat = [number, number, number, number]
const rot = (q: Quat, v: Vec): Vec => { // rotate v by q
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0])
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]
}
export class Path {
  private h: { t: number; q: Quat }[] = []
  push(t: number, q: Quat) { this.h.push({ t, q }); if (this.h.length > 90) this.h.shift() }
  private near(t: number) { return this.h.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a).q }
  /** -1 swinging straight down, 0 level, 1 straight up */
  rise(t: number) {
    if (this.h.length < 4) return 0
    const a = rot(this.near(t - 45), [0, 1, 0]), b = rot(this.near(t + 30), [0, 1, 0]), d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    return d < .05 ? 0 : (b[2] - a[2]) / d
  }
  /** Degrees the wrist rolled around the phone's long side during the swing. An arm goes most of half way round, where one big turn can't
   *  be told from another, so it adds up the small ones between readings. It stops just past the peak, which has always arrived by then. */
  twist(t: number) {
    let sum = 0; for (let i = 1; i < this.h.length; i++) {
      const p = this.h[i - 1], n = this.h[i], a = p.q, b = n.q, k = Math.min(n.t, t + 15) - Math.max(p.t, t - 180); if (k <= 0) continue
      const y = a[3] * b[1] - a[1] * b[3] - a[2] * b[0] + a[0] * b[2], w = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; sum += 2 * Math.atan2(w < 0 ? -y : y, Math.abs(w)) * k / (n.t - p.t)
    }
    return sum * 180 / Math.PI
  }
}
