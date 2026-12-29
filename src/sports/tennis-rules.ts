// Doubles, the way Wii Sports played it: everyone runs themselves, you time the swing. One person can work both
// players on a side, so a missed volley at the net still leaves the player at the back. No rendering in here.
import { STILL, Timing, lerp, clamp, meet, type P3 } from './timing.ts'
export type Side = 1 | -1
export type Body = { owner: string | null; side: Side; net: boolean; x: number; z: number; fx: number; fz: number; gx: number; gz: number; m0: number; m1: number; swingAt: number }
type Seg = { t0: number; p: P3; v: P3; g: number }
/** stretch: how good the ball is to get back, 0 easy to 1 only just; well past 1 it's out of reach. w: how much of the usual window there is, all of it for anybody who's there in good time. */
type Contact = { b: Body; t: number; p: P3; stretch: number; w: number; out: boolean }
type Pending = { b: Body; at: number; e: number; power: number; rise: number; sure: boolean; n: number; p: P3 }
export type TennisEvent =
  | { type: 'hit'; b: Body; e: number; q: number; power: number; n: number; serve: boolean; fast: boolean; volley: boolean; lob: boolean; auto: boolean }
  | { type: 'whiff'; b: Body; e: number; n: number; out: boolean } | { type: 'toss'; b: Body } | { type: 'remind'; b: Body } | { type: 'swap'; b: Body; on: string; off: string } | { type: 'bounce'; p: P3 }
  | { type: 'point'; side: Side; rally: number; call: string; /** won with a good shot, not given away */ good: boolean } | { type: 'game'; side: Side } | { type: 'match'; side: Side } | { type: 'serve'; b: Body; call: string }

export const COURT = { W: 3.6, L: 6.6, back: 7, net: 2.7 }
export const WINDOW = { early: 270, late: 240, serve: 300, top: 520 }
const EARLY = WINDOW.early, LATE = WINDOW.late, SIDE = 1.12, FRONT = .5, TOSS = 1020, APEX = 520
/** a server who does nothing is reminded, and in the end the ball is served for them */
export const WAIT = { remind: 5000, serve: 12000 }
/** three on one team: somebody swaps in after this many points */
export const SWAP = 2
const EASY = 1.6, FLAT_OUT = 5.5 // m/s: a stroll, and as fast as anybody here can run
const CALL = ['Love', '15', '30', '40']

export class Tennis {
  phase: 'serve' | 'rally' | 'point' | 'game' | 'over' = 'serve'
  score = { 1: 0, [-1]: 0 } as Record<Side, number>; games = { 1: 0, [-1]: 0 } as Record<Side, number>
  server!: Body; contacts: Contact[] = []; rally = 0; best = 0; tossAt = 0
  private segs: Seg[] = []; /** a swing on its way: at is when it meets the ball, at p */ pend: Pending | null = null; private until = 0; private bounced = false; private from: Side = 1; private served = 0
  private bot: { b: Body; at: number; e: number; power: number; rise: number } | null = null; private serveBy = 0; private remindBy = 0; private auto = false; private played = 0; private cheap: Side | null = null; /** how much a side is struggling: up with every easy ball swung at and lost, down with every one timed well */ private slips = { 1: 0, [-1]: 0 } as Record<Side, number>; /** who's been on court longest comes off first */ private turn: string[]; private last = { 1: null, [-1]: null } as Record<Side, { x: number; power: number } | null>; /** the pace each side usually hits at */ private pace = { 1: .5, [-1]: .5 } as Record<Side, number>
  bodies: Body[]; private emit: (e: TennisEvent) => void; private timing: Timing; private rnd: () => number; readonly toWin: number; bench: string[]
  constructor(bodies: Body[], timing: Timing, toWin: number, emit: (e: TennisEvent) => void, t: number, rnd = Math.random, bench: string[] = []) { this.bodies = bodies; this.timing = timing; this.toWin = toWin; this.emit = emit; this.rnd = rnd; this.bench = [...bench]; this.turn = [...new Set(bodies.flatMap(b => b.owner && bench.length ? [b.owner] : []))]; this.setup(t) }
  /** owners in joining order; versus splits people across the net. Four always play two against two, and versus only changes who's with whom. */
  static teams(owners: string[], versus: boolean): Body[] {
    const near = owners.filter((_, i) => owners.length < 2 || (versus ? i % 2 === 0 : owners.length < 4 || i < 2)), far = owners.filter(o => !near.includes(o)), mk = (o: string[], side: Side) => [false, true].map((net, i): Body => ({ owner: o.length ? o[Math.min(i, o.length - 1)] : null, side, net, x: 0, z: side * COURT.back, fx: 0, fz: 0, gx: 0, gz: 0, m0: 0, m1: 0, swingAt: -1e9 }))
    return [...mk(near, 1), ...mk(far, -1)]
  }
  /** three on one team is one too many, so they take turns */
  static bench(owners: string[], versus: boolean) { return !versus && owners.length === 3 ? owners.slice(2) : [] }
  team(s: Side) { return this.bodies.filter(b => b.side === s) }
  private go(b: Body, x: number, z: number, t: number, T: number) { this.pos(b, t); b.fx = b.x; b.fz = b.z; b.gx = x; b.gz = z; b.m0 = t; b.m1 = t + T }
  private pos(b: Body, t: number) { if (b.m1 <= b.m0) return; const k = clamp((t - b.m0) / (b.m1 - b.m0), 0, 1), s = k * k * (3 - 2 * k); b.x = lerp(b.fx, b.gx, s); b.z = lerp(b.fz, b.gz, s) }
  /** at the net just now; after a serve to the left court that isn't who started there */
  private up(b: Body) { return Math.abs(b.gz) < 4 }
  moving(b: Body, t: number) { return t > b.m0 && t < b.m1 ? Math.hypot(b.gx - b.fx, b.gz - b.fz) / (b.m1 - b.m0) * 1000 : 0 }
  /** The longer a rally goes on, the quicker and wider the ball: 0 to 1. Whoever receives gets there half a step sooner, or serving would be an advantage. */
  private get heat() { return clamp((this.rally + this.rally % 2 / 3 - 6) / 14, 0, 1) }
  /** How steady the locals are on this side of the net. They take a point or two to warm up, try harder as they fall behind, and go easy on somebody who struggles to time it. */
  private level(b: Body) { const s = b.side, o = -s as Side; return this.lent.has(b) ? .6 : clamp(1.05 - .4 * Math.max(0, 2 - this.played) + .1 * (this.score[o] - this.score[s] + this.games[o] - this.games[s]) - .5 * Math.min(4, this.slips[o]), -.6, 1) }

  private setup(t: number) {
    this.phase = 'serve'; this.rally = 0; this.contacts = []; this.pend = null; this.segs = []; this.tossAt = 0; this.last = { 1: null, [-1]: null }
    this.swap()
    const s = this.from, box = (this.score[1] + this.score[-1]) % 2 ? -1 : 1 // deuce court first
    this.server = this.team(s).find(b => b.net === (this.served % 2 === 1))!
    for (const b of this.bodies) {
      const back = b.side === s ? b === this.server : b.net === (box < 0), right = b.side * box
      this.go(b, back ? right * 1.5 : -right * 1.55, b.side * (back ? COURT.back : COURT.net), t, Math.abs(b.x) > 5 ? 1100 : 700)
    }
    this.bot = null; this.await(t); this.emit({ type: 'serve', b: this.server, call: this.call() })
  }
  /** a local serves in a moment; a person gets all the time they need, up to a point */
  private await(t: number, bot = 2100) { const p = !!this.server.owner, m = Math.max(t, this.server.m1); this.serveBy = p ? m + WAIT.serve : t + bot; this.remindBy = p ? m + WAIT.remind : 0 }
  /** whoever sat out runs on for whoever has been on longest, or for a phone that dropped out */
  private swap() {
    const on = this.bench.find(p => !this.gone.has(p)), left = this.turn.find(p => this.gone.has(p)); if (!on || !left && (!this.played || this.played % SWAP)) return
    const off = left ?? this.turn[0], b = this.bodies.find(b => (b.owner ?? this.lent.get(b)) === off)!; this.bench = [...this.bench.filter(p => p !== on), off]; this.turn = [...this.turn.filter(p => p !== off), on]
    this.lent.delete(b); b.owner = on; b.x = 5.5; b.z = 1; b.m1 = b.m0; this.emit({ type: 'swap', b, on, off })
  }
  /** points until the next swap; 0 while it's about to happen */
  get swapIn() { const n = this.played % SWAP; return this.played && !n && this.phase !== 'serve' && this.phase !== 'rally' ? 0 : SWAP - n }
  call() {
    const a = this.score[this.from], b = this.score[-this.from as Side]; if (!a && !b) return ''
    return a >= 3 && b >= 3 ? a === b ? 'Deuce' : `Advantage` : a === b ? `${CALL[a]} all` : `${CALL[Math.min(3, a)]} – ${CALL[Math.min(3, b)]}`
  }
  label(s: Side) { const a = this.score[s], b = this.score[-s as Side]; return a >= 3 && b >= 3 ? a > b ? 'Ad' : '40' : ['0', '15', '30', '40'][Math.min(3, a)] }

  private lent = new Map<Body, string>(); private gone = new Set<string>()
  /** a phone that drops out is played by the bot until it's back */
  lend(id: string, away: boolean, t: number) {
    away ? this.gone.add(id) : this.gone.delete(id)
    for (const b of this.bodies) if (away && b.owner === id) { this.lent.set(b, id); b.owner = null; if (this.phase === 'serve' && b === this.server && !this.tossAt) this.await(t, 900) } else if (!away && this.lent.get(b) === id) { b.owner = id; this.lent.delete(b); if (b === this.server && this.phase === 'serve' && !this.tossAt) this.await(t) }
  }
  /** thumb down: the server tosses the ball up */
  press(id: string, t: number) {
    if (this.phase !== 'serve' || this.server.owner !== id || this.pend) return
    if (!this.tossAt) { if (t > this.server.m1) this.toss(t) } else if (this.auto) { this.auto = false; this.bot = null } // tossed for them just as they were about to: it's theirs
  }
  private toss(t: number) { this.tossAt = t; this.serveBy = this.remindBy = 0; this.auto = false; this.emit({ type: 'toss', b: this.server }) }

  swing(id: string, T: number, n: number, t: number) {
    const mine = this.bodies.filter(b => b.owner === id); if (!mine.length) return
    if (this.pend && mine.includes(this.pend.b)) return
    if (this.phase === 'serve') { if (mine.includes(this.server)) { this.server.swingAt = t; if (this.tossAt) { this.auto = false; this.serveHit(T - this.timing.bias(id), n, t, .5, false) } else this.press(id, t) } return }
    for (const b of mine) if (t - b.swingAt > 400) b.swingAt = t // both your players swing together
    if (this.phase !== 'rally' || this.pend) return
    const bias = this.timing.bias(id), c = this.contacts.filter(c => c.b.owner === id && !c.out && T - bias - c.t < LATE * c.w).sort((a, b) => Math.abs(T - bias - a.t) - Math.abs(T - bias - b.t))[0]
    const own = this.contacts.filter(c => c.b.owner === id), any = c ?? own.find(c => c.out && Math.abs(T - bias - c.t) < 150) ?? own.filter(c => !c.out).at(-1) ?? own.at(-1); if (!any) return
    if (any.out) { this.emit({ type: 'whiff', b: any.b, e: 0, n, out: true }); return } // nothing the swing could have done
    const raw = T - any.t, e = raw - bias; if (!this.up(any.b) || Math.abs(e) < 200) this.timing.learn(id, raw)
    if (!c || e < -EARLY * c.w) { this.emit({ type: 'whiff', b: any.b, e, n, out: false }); return }
    this.pend = { b: c.b, at: meet(T, t), e, power: .5, rise: 0, sure: false, n, p: c.p }; c.b.swingAt = Math.max(t, this.pend.at - 80)
  }
  private serveHit(T: number, n: number, t: number, power: number, sure: boolean) {
    this.pend = { b: this.server, at: Math.max(meet(T, t), this.tossAt + 180), e: T - (this.tossAt + APEX), power, rise: 0, sure, n, p: [this.server.x + this.server.side * .3, 2.25, this.server.z - this.server.side * .35] }
  }
  /** the true peak lands a moment after the swing fires, with its exact time, strength and direction */
  confirm(id: string, n: number, T: number, power: number, rise: number) {
    const g = this.sent; if (g && g.h.n === n && !g.h.sure && g.h.b.owner === id && this.phase === 'rally' && !this.pend && this.now - g.t < STILL) { g.h.power = power; g.h.rise = rise; g.h.sure = true; this.again(); return }
    const p = this.pend; if (!p || p.n !== n || p.b.owner !== id || p.sure) return
    p.power = power; p.rise = rise; p.sure = true; const c = this.contacts.find(c => c.b === p.b)
    const e = T - this.timing.bias(id) - (this.phase === 'serve' ? this.tossAt + APEX : c!.t); if (Math.abs(e) < Math.abs(p.e) || Math.abs(e - p.e) < 60) p.e = e
  }

  /** the ball last hit, and everything as it was just before */ private sent: { h: Pending; t: number; luck: number[]; i: number; was: ReturnType<Tennis['keep']> } | null = null; /** where the ball was going until it was known how hard it was hit, and when that was */ private fixed: { segs: Seg[]; t: number } | null = null; private now = 0
  private keep() { const { segs, bounced, phase, rally, best, contacts, bot } = this; return { now: { segs, bounced, phase, rally, best, contacts, bot, slips: { ...this.slips }, last: { ...this.last }, pace: { ...this.pace } }, bodies: this.bodies.map(({ x, z, fx, fz, gx, gz, m0, m1 }) => ({ x, z, fx, fz, gx, gz, m0, m1 })) } }
  /** Word of how hard it was hit came just after the ball went: it's hit again from the same moment, with the same luck, and nobody hears it twice. */
  private again() { const s = this.sent!; this.fixed = { segs: this.segs, t: this.now }; Object.assign(this, s.was.now); this.bodies.forEach((b, i) => Object.assign(b, s.was.bodies[i])); s.i = 0; this.launch(s.h, s.t, true); for (const b of this.bodies) this.pos(b, this.now) }
  private chance() { const s = this.sent!; return s.luck[s.i++] ??= this.rnd() }

  private launch(h: Pending, t: number, again = false) {
    if (!again) { this.sent = { h, t, luck: [], i: 0, was: this.keep() }; this.fixed = null }
    if (h.n && this.phase === 'rally' && Math.abs(h.e) < 60) this.slips[h.b.side] *= .8
    const { b } = h, s = b.side, o = -s as Side, serve = this.phase === 'serve', c = h.p, q = serve ? clamp(1 - Math.abs(h.e) / 300, 0, 1) : clamp(1 - Math.abs(h.e) / 260, 0, 1)
    const fast = serve && Math.abs(h.e) < 75, volley = !serve && this.up(b), lob = !serve && h.rise > .72 && h.power < .85, was = this.contacts.find(k => k.b === b)?.stretch ?? 0, heat = this.heat
    // a ball they only just got to comes back softer, and that's the chance to put it away
    const power = h.power * (1 - .5 * clamp(was, 0, 1)), wild = (this.chance() - .5) * (.8 + 4.5 * heat)
    // a clean hit finds the gap: away from whoever is at the back
    const rear = this.team(o).find(m => !this.up(m)) ?? b, clean = h.n && !serve ? clamp((q - .65) / .25, 0, 1) : 0, gap = (rear.gx + o * SIDE > 0 ? -1 : 1) * clean * (this.chance() + .3) * 2.5 * (.3 + .7 * heat)
    let tx = clamp(s * h.e / 200 * 2.9 * (1 + .35 * heat) + wild + gap, -3.15, 3.15), tz = o * (lob ? 5.6 : lerp(3.5, 5.6, power)), total = lerp(1720, 1080, power * lerp(.6, 1, q)) * (1 - .3 * heat) * (1 - .1 * clean)
    if (volley) { total *= .86; tz = o * lerp(3.4, 5.2, power) } if (lob) total = 2000
    if (serve) { const d = -Math.sign(b.x || 1); tx = clamp(d * 1.7 + o * .4 + (this.chance() - .5) * 1.3, -3.1, 3.1); tz = o * 3; total = fast ? 1150 : lerp(1700, 1480, h.power) }
    const T1 = total * .6, T2 = total * .4, a = T1 / 1000, dz = Math.abs(c[2]) + Math.abs(tz), n = a * Math.abs(c[2]) / dz, hn = lob ? 4.1 : fast ? 1.62 : Math.max(lerp(2.35, 1.6, power), 1.55)
    const A = (hn - c[1]) / n, B = (.09 - c[1]) / a, g = 2 * (A - B) / (a - n), vy = A + g * n / 2, vx = (tx - c[0]) / a, vz = (tz - c[2]) / a, cz = o * (COURT.back - .1), T2s = T2 / 1000, cx = clamp(tx + vx * Math.abs((cz - tz) / vz) * .7, -4.4, 4.4)
    this.segs = [{ t0: t, p: c, v: [vx, vy, vz], g }, { t0: t + T1, p: [tx, .09, tz], v: [(cx - tx) / T2s, (.96 + 4.9 * T2s * T2s) / T2s, (cz - tz) / T2s], g: 9.8 }]
    this.bounced = false; this.phase = 'rally'; this.rally++; this.best = Math.max(this.best, this.rally); this.contacts = []; this.bot = null
    // who can reach it: the net player if it passes close enough and low enough, then whoever is back
    const them = this.team(o), up = them.find(m => this.up(m)), deep = them.find(m => m !== up) ?? them[0]
    // The same ball twice is easy to read. One somewhere else, or at another pace, isn't.
    const l = this.last[s], read = l ? clamp(1 - Math.abs(tx - l.x) / 2.4, 0, 1) * clamp(1 - Math.abs(power - l.power) / .5, 0, 1) : .3; if (!serve) this.last[s] = { x: tx, power }
    const used = serve ? 0 : clamp(1 - Math.abs(h.power - this.pace[s]) / .3, 0, 1) * 300 - 100; if (!serve) this.pace[s] += (h.power - this.pace[s]) * .3 // hit everything hard and they stand ready for it
    if (up && !serve && !lob) { const tv = Math.abs(o * (COURT.net - FRONT) - c[2]) / Math.abs(vz) * 1000, p = this.at(t + tv), off = p[0] - (up.gx + o * SIDE); if (Math.abs(off) < 1.5 && p[1] < 2.1 && tv > 380) { this.contacts.push({ b: up, t: t + tv, p, stretch: Math.abs(off) / 3 + .3 * heat, w: 1 - .35 * heat, out: false }); this.go(up, p[0] - o * SIDE, o * COURT.net, t + 90, tv * .75) } }
    const gx = cx - o * SIDE, far = gx - deep.x, run = Math.abs(far) / ((total * .7 + used) / 1000), stretch = Math.max(0, (run - EASY) / (FLAT_OUT - EASY)) * (1.15 - .5 * read) + (fast ? .1 : lob ? .25 : .25 * clean), cross = far * o < 0, out = stretch > 1.35 - .35 * heat && (!cross || Math.abs(far) > 4) // hardly ever early on, and never a ball that would go past close to them
    const kind = b.owner ? 0 : 1 - clamp(this.level(b), 0, 1) // a local who's going easy hits one that's easier to time
    this.contacts.push({ b: deep, t: t + total, p: [cx, 1.05, cz], stretch, w: clamp(1 - .3 * (1 - kind) * clamp((stretch - .4) / .6, 0, 1) - .35 * heat + .3 * kind, .5, 1.25), out }); this.go(deep, out ? gx - Math.sign(far) * (cross ? 2.9 : clamp(Math.abs(far) * .35, .9, 1.8)) : gx, cz + o * FRONT, t + 130, total * .7)
    if (up && !this.contacts.some(k => k.b === up)) this.go(up, cx > 0 ? -1.5 : 1.5, o * COURT.net, t + 150, 700)
    if (serve) this.go(b, lerp(-s * SIDE, b.x, .3), s * COURT.back, t + 300, 700); else if (!volley) this.go(b, lerp(-s * SIDE, b.x, .5), s * (COURT.back + .2), t + 260, 800)
    const k = this.contacts.length > 1 && !this.contacts[0].b.owner && this.chance() < .45 ? this.contacts[0] : this.contacts.at(-1)!
    if (!k.b.owner && !k.out) { // the harder the ball is to reach, the more they miss
      const L = this.level(k.b), miss = (lerp(.14, .008, L) + k.stretch * lerp(.4, .04, L)) * (1 - .85 * clamp(1 - this.rally / 8, 0, 1)), foe = this.team(s).find(m => !this.up(m)) ?? b, open = foe.gx + s * SIDE > 0 ? -1 : 1
      const aim = this.chance() < .31 + .49 * L ? open * o * Math.max(0, 10 + 124 * L) : 0 // into the space, once they mean it
      this.bot = { b: k.b, at: k.t - 85, e: this.chance() < miss ? 999 : clamp(aim + (this.chance() + this.chance() - 1) * 130, -190, 190), power: Math.max(0, .05 + .38 * L) + this.chance() * .5, rise: this.chance() < .08 ? .9 : 0 }
    }
    if (!again) this.emit({ type: 'hit', b, e: h.e, q, power: h.power, n: h.n, serve, fast, volley, lob, auto: serve && this.auto })
  }

  tick(t: number) {
    this.now = t
    for (const b of this.bodies) this.pos(b, t)
    if (this.phase === 'serve') {
      if (this.remindBy && t >= this.remindBy) { this.remindBy = 0; this.emit({ type: 'remind', b: this.server }) }
      if (this.serveBy && t >= this.serveBy) { this.toss(t); this.auto = !!this.server.owner; const e = !this.auto && this.rnd() < .3 ? 0 : 150; this.bot = { b: this.server, at: t + APEX + e - 85, e, power: .4, rise: 0 } }
      if (this.tossAt && !this.pend && t > this.tossAt + TOSS) { this.tossAt = 0; this.await(t, 900) } // caught it, go again
    }
    if (this.bot && t >= this.bot.at && !this.pend) {
      const k = this.bot; this.bot = null; k.b.swingAt = t
      if (this.phase === 'serve') this.serveHit(t + 85, 0, t, k.power, true)
      else { const c = this.contacts.find(c => c.b === k.b); if (c && k.e < 900) this.pend = { b: k.b, at: t + 85, e: k.e, power: k.power, rise: k.rise, sure: true, n: 0, p: c.p } }
    }
    const h = this.pend; if (h && t >= h.at && (h.sure || t >= h.at + 85)) { this.pend = null; this.launch(h, t) }
    if (this.segs[1] && !this.bounced && t >= this.segs[1].t0) { this.bounced = true; this.emit({ type: 'bounce', p: this.segs[1].p }) }
    // Wait a little past the window: a swing made in time may still be on its way.
    if (this.phase === 'rally' && !this.pend && t > this.contacts.at(-1)!.t + LATE * this.contacts.at(-1)!.w + Math.max(0, this.timing.bias(this.contacts.at(-1)!.b.owner)) + 60) this.point(-this.contacts.at(-1)!.b.side as Side, t)
    if ((this.phase === 'point' || this.phase === 'game') && t > this.until) { const c = this.cheap; if (c && this.team(c).some(b => b.swingAt > this.segs[0].t0)) this.slips[c]++; /* not swinging at all is no reason to go easy */ if (this.phase === 'game') { this.score = { 1: 0, [-1]: 0 } as any; this.slips[1] /= 2; this.slips[-1] /= 2; this.from = -this.from as Side; if (this.from === 1) this.served++ } this.setup(t) }
  }
  private point(s: Side, t: number) {
    const o = -s as Side, good = this.contacts.some(c => c.out || c.stretch > .5); this.score[s]++; this.played++; this.cheap = good ? null : o; this.phase = 'point'; this.until = t + 1900
    if (this.score[s] >= 4 && this.score[s] - this.score[o] >= 2) {
      this.games[s]++; const over = this.games[s] >= this.toWin; this.phase = over ? 'over' : 'game'; this.until = t + 3400
      this.emit({ type: 'point', side: s, rally: this.rally, call: '', good }); this.emit({ type: over ? 'match' : 'game', side: s })
    } else this.emit({ type: 'point', side: s, rally: this.rally, call: this.call(), good })
  }

  ball(t: number): P3 {
    const b = this.server
    if (this.phase === 'serve' && !this.segs.length) {
      const rest: P3 = [b.x - b.side * .22, 1.02, b.z - b.side * .48]; if (!this.tossAt) return rest
      const u = (Math.min(t, this.pend ? this.pend.at : t) - this.tossAt) / 1000, top = APEX / 1000, y = 1.02 + 9.4 * (u * top - u * u / 2), p: P3 = [lerp(rest[0], b.x + b.side * .3, clamp(u * 3, 0, 1)), Math.max(1.02, y), rest[2]]
      return this.pend ? this.toward(p, t) : p
    }
    let f = this.at(t); const x = this.fixed; if (x && t < x.t + 100) { const w = this.at(t, x.segs), k = clamp((t - x.t) / 100, 0, 1); f = [lerp(w[0], f[0], k), lerp(w[1], f[1], k), lerp(w[2], f[2], k)] } return this.pend ? this.toward(f, t) : f // no jump
  }
  private toward(f: P3, t: number): P3 { const h = this.pend!, k = clamp(1 - (h.at - t) / 80, 0, 1); return [lerp(f[0], h.p[0], k), lerp(f[1], h.p[1], k), lerp(f[2], h.p[2], k)] }
  at(t: number, segs = this.segs): P3 {
    const s = segs[1] && t >= segs[1].t0 ? segs[1] : segs[0], d = (t - s.t0) / 1000; let y = s.p[1] + s.v[1] * d - s.g * d * d / 2
    if (s === segs[1] && y < .09) { const T = 2 * s.v[1] / s.g, u = d - T, v = s.v[1] * .5; y = Math.max(.09, .09 + v * u - s.g * u * u / 2) }
    return [s.p[0] + s.v[0] * d, y, s.p[2] + s.v[2] * d]
  }
}
