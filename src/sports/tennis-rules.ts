// Doubles, the way Wii Sports played it: everyone runs themselves, you time the swing. One person can work both
// players on a side, so a missed volley at the net still leaves the player at the back. No rendering in here.
import { Timing, lerp, clamp, meet, type P3 } from './timing.ts'
export type Side = 1 | -1
export type Body = { owner: string | null; side: Side; net: boolean; x: number; z: number; fx: number; fz: number; gx: number; gz: number; m0: number; m1: number; swingAt: number }
type Seg = { t0: number; p: P3; v: P3; g: number }
type Contact = { b: Body; t: number; p: P3 }
type Pending = { b: Body; at: number; e: number; power: number; rise: number; sure: boolean; n: number; p: P3 }
export type TennisEvent =
  | { type: 'hit'; b: Body; e: number; q: number; power: number; n: number; serve: boolean; fast: boolean; volley: boolean; lob: boolean }
  | { type: 'whiff'; b: Body; e: number; n: number } | { type: 'toss'; b: Body } | { type: 'bounce'; p: P3 }
  | { type: 'point'; side: Side; rally: number; call: string } | { type: 'game'; side: Side } | { type: 'match'; side: Side } | { type: 'serve'; b: Body; call: string }

export const COURT = { W: 3.6, L: 6.6, back: 7, net: 2.7 }
export const WINDOW = { early: 270, late: 240, serve: 300, top: 520 }
const EARLY = WINDOW.early, LATE = WINDOW.late, SIDE = 1.12, FRONT = .5, TOSS = 1020, APEX = 520
const CALL = ['Love', '15', '30', '40']

export class Tennis {
  phase: 'serve' | 'rally' | 'point' | 'game' | 'over' = 'serve'
  score = { 1: 0, [-1]: 0 } as Record<Side, number>; games = { 1: 0, [-1]: 0 } as Record<Side, number>
  server!: Body; contacts: Contact[] = []; rally = 0; best = 0; tossAt = 0
  private segs: Seg[] = []; /** a swing on its way: at is when it meets the ball, at p */ pend: Pending | null = null; private until = 0; private bounced = false; private from: Side = 1; private served = 0
  private bot: { b: Body; at: number; e: number; power: number; rise: number } | null = null; private serveBy = 0
  bodies: Body[]; private emit: (e: TennisEvent) => void; private timing: Timing; private rnd: () => number; readonly toWin: number
  constructor(bodies: Body[], timing: Timing, toWin: number, emit: (e: TennisEvent) => void, t: number, rnd = Math.random) { this.bodies = bodies; this.timing = timing; this.toWin = toWin; this.emit = emit; this.rnd = rnd; this.setup(t) }
  /** owners in joining order; versus splits people across the net */
  static teams(owners: string[], versus: boolean): Body[] {
    const near = owners.filter((_, i) => owners.length < 2 || !versus || i % 2 === 0), far = owners.filter(o => !near.includes(o)), mk = (o: string[], side: Side) => [false, true].map((net, i): Body => ({ owner: o.length ? o[Math.min(i, o.length - 1)] : null, side, net, x: 0, z: side * COURT.back, fx: 0, fz: 0, gx: 0, gz: 0, m0: 0, m1: 0, swingAt: -1e9 }))
    return [...mk(near, 1), ...mk(far, -1)]
  }
  team(s: Side) { return this.bodies.filter(b => b.side === s) }
  private go(b: Body, x: number, z: number, t: number, T: number) { this.pos(b, t); b.fx = b.x; b.fz = b.z; b.gx = x; b.gz = z; b.m0 = t; b.m1 = t + T }
  private pos(b: Body, t: number) { if (b.m1 <= b.m0) return; const k = clamp((t - b.m0) / (b.m1 - b.m0), 0, 1), s = k * k * (3 - 2 * k); b.x = lerp(b.fx, b.gx, s); b.z = lerp(b.fz, b.gz, s) }
  moving(b: Body, t: number) { return t > b.m0 && t < b.m1 ? Math.hypot(b.gx - b.fx, b.gz - b.fz) / (b.m1 - b.m0) * 1000 : 0 }
  /** long rallies ask for better timing, so every point ends */
  get tight() { return clamp(1 - .045 * (this.rally - 4), .28, 1) }

  private setup(t: number) {
    this.phase = 'serve'; this.rally = 0; this.contacts = []; this.pend = null; this.segs = []; this.tossAt = 0
    const s = this.from, box = (this.score[1] + this.score[-1]) % 2 ? -1 : 1 // deuce court first
    this.server = this.team(s).find(b => b.net === (this.served % 2 === 1))!
    for (const b of this.bodies) {
      const back = b.side === s ? b === this.server : b.net === (box < 0), right = b.side * box
      this.go(b, back ? right * 1.5 : -right * 1.55, b.side * (back ? COURT.back : COURT.net), t, 700)
    }
    this.bot = null; this.serveBy = this.server.owner ? 0 : t + 2100; this.emit({ type: 'serve', b: this.server, call: this.call() })
  }
  call() {
    const a = this.score[this.from], b = this.score[-this.from as Side]; if (!a && !b) return ''
    return a >= 3 && b >= 3 ? a === b ? 'Deuce' : `Advantage` : a === b ? `${CALL[a]} all` : `${CALL[Math.min(3, a)]} – ${CALL[Math.min(3, b)]}`
  }
  label(s: Side) { const a = this.score[s], b = this.score[-s as Side]; return a >= 3 && b >= 3 ? a > b ? 'Ad' : '40' : ['0', '15', '30', '40'][Math.min(3, a)] }

  private lent = new Map<Body, string>()
  /** a phone that drops out is played by the bot until it's back */
  lend(id: string, away: boolean, t: number) {
    for (const b of this.bodies) if (away && b.owner === id) { this.lent.set(b, id); b.owner = null; if (this.phase === 'serve' && b === this.server && !this.tossAt) this.serveBy = t + 900 } else if (!away && this.lent.get(b) === id) { b.owner = id; this.lent.delete(b); if (b === this.server) this.serveBy = 0 }
  }
  /** thumb down: the server tosses the ball up */
  press(id: string, t: number) { if (this.phase === 'serve' && this.server.owner === id && !this.tossAt && !this.pend && t > this.server.m1) this.toss(t) }
  private toss(t: number) { this.tossAt = t; this.emit({ type: 'toss', b: this.server }) }

  swing(id: string, T: number, n: number, t: number) {
    const mine = this.bodies.filter(b => b.owner === id); if (!mine.length) return
    if (this.pend && mine.includes(this.pend.b)) return
    if (this.phase === 'serve') { if (mine.includes(this.server)) { this.server.swingAt = t; if (this.tossAt) this.serveHit(T - this.timing.bias(id), n, t, .5, false) } return }
    for (const b of mine) if (t - b.swingAt > 400) b.swingAt = t // both your players swing together
    if (this.phase !== 'rally' || this.pend) return
    const bias = this.timing.bias(id), c = this.contacts.filter(c => c.b.owner === id && T - bias - c.t < LATE * this.tight).sort((a, b) => Math.abs(T - bias - a.t) - Math.abs(T - bias - b.t))[0]
    const any = c ?? this.contacts.filter(c => c.b.owner === id).at(-1); if (!any) return
    const raw = T - any.t, e = raw - bias; if (!any.b.net || Math.abs(raw) < 200) this.timing.learn(id, raw)
    if (!c || e < -EARLY * this.tight) { this.emit({ type: 'whiff', b: any.b, e, n }); return }
    this.pend = { b: c.b, at: meet(T, t), e, power: .5, rise: 0, sure: false, n, p: c.p }; c.b.swingAt = Math.max(t, this.pend.at - 80)
  }
  private serveHit(T: number, n: number, t: number, power: number, sure: boolean) {
    this.pend = { b: this.server, at: Math.max(meet(T, t), this.tossAt + 180), e: T - (this.tossAt + APEX), power, rise: 0, sure, n, p: [this.server.x + this.server.side * .3, 2.25, this.server.z - this.server.side * .35] }
  }
  /** the true peak lands a moment after the swing fires, with its exact time, strength and direction */
  confirm(id: string, n: number, T: number, power: number, rise: number) {
    const p = this.pend; if (!p || p.n !== n || p.b.owner !== id || p.sure) return
    p.power = power; p.rise = rise; p.sure = true; const c = this.contacts.find(c => c.b === p.b)
    const e = T - this.timing.bias(id) - (this.phase === 'serve' ? this.tossAt + APEX : c!.t); if (Math.abs(e) < Math.abs(p.e) || Math.abs(e - p.e) < 60) p.e = e
  }

  private launch(h: Pending, t: number) {
    const { b } = h, s = b.side, o = -s as Side, serve = this.phase === 'serve', c = h.p, q = serve ? clamp(1 - Math.abs(h.e) / 300, 0, 1) : clamp(1 - Math.abs(h.e) / 260, 0, 1)
    const fast = serve && Math.abs(h.e) < 75, volley = !serve && b.net, lob = !serve && h.rise > .72 && h.power < .85
    let tx = clamp(s * h.e / 200 * 2.9 + (this.rnd() - .5) * .8, -3.15, 3.15), tz = o * (lob ? 5.6 : lerp(3.5, 5.6, h.power)), total = lerp(1720, 1080, h.power * lerp(.6, 1, q)) * Math.max(.7, 1 - .012 * this.rally)
    if (volley) { total *= .86; tz = o * lerp(3.4, 5.2, h.power) } if (lob) total = 2150
    if (serve) { const d = -Math.sign(b.x || 1); tx = clamp(d * 1.7 + (this.rnd() - .5) * 1.3, -3.1, 3.1); tz = o * 3; total = fast ? 1030 : lerp(1700, 1480, h.power) }
    const T1 = total * .6, T2 = total * .4, a = T1 / 1000, dz = Math.abs(c[2]) + Math.abs(tz), n = a * Math.abs(c[2]) / dz, hn = lob ? 4.1 : fast ? 1.62 : Math.max(lerp(2.35, 1.6, h.power), 1.55)
    const A = (hn - c[1]) / n, B = (.09 - c[1]) / a, g = 2 * (A - B) / (a - n), vy = A + g * n / 2, vx = (tx - c[0]) / a, vz = (tz - c[2]) / a, cz = o * (COURT.back - .1), T2s = T2 / 1000, cx = clamp(tx + vx * Math.abs((cz - tz) / vz) * .7, -4.4, 4.4)
    this.segs = [{ t0: t, p: c, v: [vx, vy, vz], g }, { t0: t + T1, p: [tx, .09, tz], v: [(cx - tx) / T2s, (.96 + 4.9 * T2s * T2s) / T2s, (cz - tz) / T2s], g: 9.8 }]
    this.bounced = false; this.phase = 'rally'; this.rally++; this.best = Math.max(this.best, this.rally); this.contacts = []; this.bot = null
    // who can reach it: the net player if it passes close enough and low enough, then whoever is back
    const them = this.team(o), up = them.find(m => Math.abs(m.gz) < 4), deep = them.find(m => m !== up) ?? them[0]
    if (up && !serve && !lob) { const tv = Math.abs(o * (COURT.net - FRONT) - c[2]) / Math.abs(vz) * 1000, p = this.at(t + tv), off = p[0] - (up.gx + o * SIDE); if (Math.abs(off) < 1.5 && p[1] < 2.1 && tv > 380) { this.contacts.push({ b: up, t: t + tv, p }); this.go(up, p[0] - o * SIDE, o * COURT.net, t + 90, tv * .75) } }
    this.contacts.push({ b: deep, t: t + total, p: [cx, 1.05, cz] }); this.go(deep, cx - o * SIDE, cz + o * FRONT, t + 130, total * .7)
    if (up && !this.contacts.some(k => k.b === up)) this.go(up, cx > 0 ? -1.5 : 1.5, o * COURT.net, t + 150, 700)
    if (serve) this.go(b, b.x * .8, s * COURT.back, t + 300, 700)
    const k = this.contacts.length > 1 && !this.contacts[0].b.owner && this.rnd() < .45 ? this.contacts[0] : this.contacts.at(-1)!
    if (!k.b.owner) { // bots miss more when the ball is hard, wide or the rally is long
      const wide = Math.abs(tx) / 3.1, miss = .04 + .3 * Math.max(0, h.power - .45) + .2 * wide * h.power + .014 * this.rally + (fast ? .22 : 0) + (volley ? .12 : 0)
      this.bot = { b: k.b, at: k.t - 85, e: this.rnd() < miss ? 999 : (this.rnd() + this.rnd() - 1) * 190, power: .15 + this.rnd() * .5, rise: this.rnd() < .08 ? .9 : 0 }
    }
    this.emit({ type: 'hit', b, e: h.e, q, power: h.power, n: h.n, serve, fast, volley, lob })
  }

  tick(t: number) {
    for (const b of this.bodies) this.pos(b, t)
    if (this.phase === 'serve') {
      if (this.serveBy && t >= this.serveBy) { this.serveBy = 0; this.toss(t); const e = this.rnd() < .3 ? 0 : 150; this.bot = { b: this.server, at: t + APEX + e - 85, e, power: .4, rise: 0 } }
      if (this.tossAt && !this.pend && t > this.tossAt + TOSS) this.tossAt = 0 // caught it, go again
    }
    if (this.bot && t >= this.bot.at && !this.pend) {
      const k = this.bot; this.bot = null; k.b.swingAt = t
      if (this.phase === 'serve') this.serveHit(t + 85, 0, t, k.power, true)
      else { const c = this.contacts.find(c => c.b === k.b); if (c && k.e < 900) this.pend = { b: k.b, at: t + 85, e: k.e, power: k.power, rise: k.rise, sure: true, n: 0, p: c.p } }
    }
    const h = this.pend; if (h && t >= h.at && (h.sure || t >= h.at + 85)) { this.pend = null; this.launch(h, t) }
    if (this.segs[1] && !this.bounced && t >= this.segs[1].t0) { this.bounced = true; this.emit({ type: 'bounce', p: this.segs[1].p }) }
    // Wait a little past the window: a swing made in time may still be on its way.
    if (this.phase === 'rally' && !this.pend && t > this.contacts.at(-1)!.t + LATE * this.tight + Math.max(0, this.timing.bias(this.contacts.at(-1)!.b.owner)) + 60) this.point(-this.contacts.at(-1)!.b.side as Side, t)
    if ((this.phase === 'point' || this.phase === 'game') && t > this.until) { if (this.phase === 'game') { this.score = { 1: 0, [-1]: 0 } as any; this.from = -this.from as Side; if (this.from === 1) this.served++ } this.setup(t) }
  }
  private point(s: Side, t: number) {
    const o = -s as Side; this.score[s]++; this.phase = 'point'; this.until = t + 1900
    if (this.score[s] >= 4 && this.score[s] - this.score[o] >= 2) {
      this.games[s]++; const over = this.games[s] >= this.toWin; this.phase = over ? 'over' : 'game'; this.until = t + 3400
      this.emit({ type: 'point', side: s, rally: this.rally, call: '' }); this.emit({ type: over ? 'match' : 'game', side: s })
    } else this.emit({ type: 'point', side: s, rally: this.rally, call: this.call() })
  }

  ball(t: number): P3 {
    const b = this.server
    if (this.phase === 'serve' && !this.segs.length) {
      const rest: P3 = [b.x - b.side * .22, 1.02, b.z - b.side * .48]; if (!this.tossAt) return rest
      const u = (Math.min(t, this.pend ? this.pend.at : t) - this.tossAt) / 1000, top = APEX / 1000, y = 1.02 + 9.4 * (u * top - u * u / 2), p: P3 = [lerp(rest[0], b.x + b.side * .3, clamp(u * 3, 0, 1)), Math.max(1.02, y), rest[2]]
      return this.pend ? this.toward(p, t) : p
    }
    const f = this.at(t); return this.pend ? this.toward(f, t) : f
  }
  private toward(f: P3, t: number): P3 { const h = this.pend!, k = clamp(1 - (h.at - t) / 80, 0, 1); return [lerp(f[0], h.p[0], k), lerp(f[1], h.p[1], k), lerp(f[2], h.p[2], k)] }
  at(t: number): P3 {
    const s = this.segs[1] && t >= this.segs[1].t0 ? this.segs[1] : this.segs[0], d = (t - s.t0) / 1000; let y = s.p[1] + s.v[1] * d - s.g * d * d / 2
    if (s === this.segs[1] && y < .09) { const T = 2 * s.v[1] / s.g, u = d - T, v = s.v[1] * .5; y = Math.max(.09, .09 + v * u - s.g * u * u / 2) }
    return [s.p[0] + s.v[0] * d, y, s.p[2] + s.v[2] * d]
  }
}
