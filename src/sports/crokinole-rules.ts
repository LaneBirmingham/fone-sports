// Crokinole: flick discs across a round board. Everything here is in inches, like a real board, with the middle at 0, 0.
// Seat 0 is at +z and the seats go round toward +x. A view scales it up; tests play it with no view at all.
export const LINE = 12, EDGE = 13, RIM = 15, DISC = .625, PEG = .2, IN15 = 4, IN10 = 8, HOLE = .7, SLOW = 42, HZ = 300
export const PEGS = Array.from({ length: 8 }, (_, i) => { const a = (i + .5) * Math.PI / 4; return [Math.sin(a) * IN15, Math.cos(a) * IN15] as const })
/** half of a quarter of the board, less room for the disc */ export const REACH = .71
export const TURN = .62, SLIDE = 1.3
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** how fast a flick sends it, inches a second. The soft end is stretched out, since that's where the touch is. */
export const speed = (p: number) => 14 + 104 * Math.pow(clamp(p, 0, 1), 1.5)

export type Disc = { id: number; side: number; x: number; z: number; vx: number; vz: number; on: boolean; end: '' | 'in' | 'out' | 'off' }
export type Bump = { t: 'disc' | 'peg' | 'in' | 'out'; v: number; x: number; z: number; id: number; other?: number }
export const worth = (d: { x: number; z: number }) => { const r = Math.hypot(d.x, d.z) + DISC; return r <= IN15 ? 15 : r <= IN10 ? 10 : r <= LINE ? 5 : 0 } // touching a line counts as outside it

export class Board {
  discs: Disc[] = []; hit = new Set<number>(); time = 0; hear?: (b: Bump) => void
  copy() { const b = new Board(); b.discs = this.discs.filter(d => d.on).map(d => ({ ...d })); return b }
  get still() { return this.discs.every(d => !d.on || !d.vx && !d.vz) }
  step(dt = 1 / HZ) {
    this.time += dt; const L = this.discs
    for (const d of L) {
      if (!d.on || !d.vx && !d.vz) continue; const v = Math.hypot(d.vx, d.vz), n = Math.max(0, v - SLOW * dt), k = v ? n / v : 0; d.vx *= k; d.vz *= k; d.x += d.vx * dt; d.z += d.vz * dt
      const r = Math.hypot(d.x, d.z)
      if (r > EDGE) { d.on = false; d.end = 'out'; this.hear?.({ t: 'out', v: n, x: d.x, z: d.z, id: d.id }); continue }
      if (r < .48 && n < 25 * (1 - r)) { d.on = false; d.end = 'in'; d.vx = d.vz = 0; this.hear?.({ t: 'in', v: n, x: d.x, z: d.z, id: d.id }); continue } // slow enough and square enough, and it drops
      if (r < IN15 + 1 && r > IN15 - 1) for (const [px, pz] of PEGS) { const dx = d.x - px, dz = d.z - pz, q = Math.hypot(dx, dz), gap = q - DISC - PEG; if (gap >= 0 || !q) continue; const nx = dx / q, nz = dz / q, w = d.vx * nx + d.vz * nz; d.x -= nx * gap; d.z -= nz * gap; if (w < 0) { d.vx -= nx * w * 1.72; d.vz -= nz * w * 1.72; this.hear?.({ t: 'peg', v: -w, x: px, z: pz, id: d.id }) } }
    }
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (!a.on) continue; for (let j = i + 1; j < L.length; j++) { const b = L[j]; if (!b.on || !a.vx && !a.vz && !b.vx && !b.vz) continue
      const dx = b.x - a.x, dz = b.z - a.z; if (dx > 1.25 || dx < -1.25 || dz > 1.25 || dz < -1.25) continue; const q = Math.hypot(dx, dz); if (q >= DISC * 2 || !q) continue; const nx = dx / q, nz = dz / q, gap = (DISC * 2 - q) / 2 + 1e-4, w = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz
      a.x -= nx * gap; a.z -= nz * gap; b.x += nx * gap; b.z += nz * gap; this.hit.add(a.id); this.hit.add(b.id); if (w > 0) { const f = w * .95; a.vx -= nx * f; a.vz -= nz * f; b.vx += nx * f; b.vz += nz * f; this.hear?.({ t: 'disc', v: w, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, id: a.id, other: b.id }) } } }
  }
  run() { let k = 0; while (!this.still && k++ < HZ * 6) this.step(); return this }
}

export type Player = { id: string; name: string; side: number; seat: number; bot: boolean; left: number }
export type Side = { twenties: number; past: number[] }
export type Shot = { place: number; aim: number; power: number }
export type Verdict = 'twenty' | 'good' | 'miss' | 'short' | 'gone' | 'line'
export type CrokEvent = { type: 'round'; n: number } | { type: 'turn'; p: Player } | { type: 'flick'; p: Player; power: number } | { type: 'bump'; b: Bump } | { type: 'done'; p: Player; how: Verdict; gain: number; loss: number; twenties: number; /** what it did for anybody else: n more points, or a disc of theirs down the hole */ gave: { side: number; n: number; sunk: boolean }[]; x: number; z: number; power: number } | { type: 'count'; n: number } | { type: 'end' }
/** what a line across the board runs into first, and where the disc is when it does */
export type Trace = { x: number; z: number; far: number; disc: Disc | null; peg: boolean; /** which way the disc it hits will go */ nx: number; nz: number }
export type Need = { p: number; lo: number; hi: number; value: number; /** it would drop in the hole */ in: boolean }

export class Crokinole {
  phase: 'deal' | 'walk' | 'aim' | 'flick' | 'slide' | 'show' | 'count' | 'over' = 'deal'
  players: Player[]; sides: Side[]; at = 0; round = 0; board = new Board(); shot: Disc | null = null; place = 0; aim = 0; power = 0; until = 0; how: Verdict = 'good'; before: number[] = []; must = false; readonly rounds: number; readonly each: number; readonly first: number
  rnd: () => number; private emit: (e: CrokEvent) => void; private ids = 0; private t0 = 0; private focus: [number, number] = [0, 0]; private mull: Generator<undefined, Shot> | null = null; private plan: Shot | null = null; private planT = 0; private cache = { k: '', v: null as Need | null }; private sunk = false; /** how hard the last flick should have been */ want: Need | null = null
  constructor(people: { id: string; name: string }[], rounds: number, quick: boolean, emit: (e: CrokEvent) => void, t: number, rnd = Math.random, mate = 'Nan', /** who starts the first round; it goes round from there */ first = 0) {
    const all = people.length > 1 ? people.map(p => ({ ...p, bot: false })) : [{ ...people[0], bot: false }, { id: '', name: mate, bot: true }], n = all.length, seats = n === 2 ? [0, 2] : [0, 1, 2, 3]
    this.rounds = rounds; this.first = first; this.each = quick ? n === 2 ? 6 : n === 3 ? 5 : 4 : n === 2 ? 10 : n === 3 ? 8 : 6; this.emit = emit; this.rnd = rnd
    this.players = all.map((p, i) => ({ ...p, side: n === 4 ? i % 2 : i, seat: seats[i], left: 0 })); this.sides = Array.from({ length: n === 4 ? 2 : n }, () => ({ twenties: 0, past: [] })); this.deal(t)
  }
  get who() { return this.players[this.at] }
  private deal(t: number) { this.board = new Board(); this.shot = null; for (const p of this.players) p.left = this.each; for (const s of this.sides) s.twenties = 0; this.at = (this.first + this.round) % this.players.length; this.phase = 'deal'; this.until = t + 1500; this.emit({ type: 'round', n: this.round }) }
  /** this round so far, as if it stopped now */
  score(side: number) { return this.sides[side].twenties * 20 + this.board.discs.reduce((a, d) => a + (d.on && d !== this.shot && d.side === side ? worth(d) : 0), 0) }
  total(side: number) { return this.sides[side].past.reduce((a, b) => a + b, 0) + (this.phase === 'count' || this.phase === 'over' ? 0 : this.score(side)) }

  // ---- lining up
  spot(place = this.place, seat = this.who.seat): [number, number] { const a = seat * Math.PI / 2 + place; return [Math.sin(a) * LINE, Math.cos(a) * LINE] }
  heading(place = this.place, aim = this.aim, seat = this.who.seat): [number, number] { const h = -(seat * Math.PI / 2 + place) + aim; return [Math.sin(h), -Math.cos(h)] }
  /** the aim that sends a disc from here through a point */
  toward(x: number, z: number, place = this.place, seat = this.who.seat) { const [a, b] = this.spot(place, seat), h = Math.atan2(x - a, -(z - b)), d = h + seat * Math.PI / 2 + place; return clamp(Math.atan2(Math.sin(d), Math.cos(d)), -1.25, 1.25) }
  private clear(place: number, seat = this.who.seat) { const [x, z] = this.spot(place, seat); return this.board.discs.every(d => !d.on || Math.hypot(d.x - x, d.z - z) > DISC * 2 + .02) }
  /** d is how far the thumb slid, as a part of the phone's width */
  turn(id: string, d: number) { if (id !== this.who.id || this.phase !== 'aim' && this.phase !== 'walk') return; this.aim = clamp(this.aim + d * TURN, -1.25, 1.25); this.pick = null; this.look() }
  /** moves the disc along the line, still pointing at the same spot */
  slide(id: string, d: number) { if (id !== this.who.id || this.phase !== 'aim' && this.phase !== 'walk') return; let p = clamp(this.place + d * SLIDE, -REACH, REACH); const s = Math.sign(d) * .02; while (!this.clear(p) && Math.abs(p + s) <= REACH) p += s; if (!this.clear(p)) return; this.place = p; this.aim = this.toward(...this.focus) }
  private look() { const h = this.trace(), [a, b] = this.spot(), [x, z] = this.heading(), far = h.disc ? h.far + DISC * 2 : Math.max(LINE * Math.cos(this.aim), 4); this.focus = h.disc ? [h.disc.x, h.disc.z] : [a + x * far, b + z * far] }
  trace(place = this.place, aim = this.aim, seat = this.who.seat): Trace {
    const [a, b] = this.spot(place, seat), [x, z] = this.heading(place, aim, seat); let far = 60, disc: Disc | null = null, peg = false
    const near = (px: number, pz: number, r: number) => { const dx = px - a, dz = pz - b, along = dx * x + dz * z, off = Math.abs(dx * z - dz * x); return along <= 0 || off >= r ? 99 : along - Math.sqrt(r * r - off * off) }
    for (const [px, pz] of PEGS) { const f = near(px, pz, DISC + PEG); if (f < far) { far = f; peg = true } } for (const d of this.board.discs) { if (!d.on || d === this.shot) continue; const f = near(d.x, d.z, DISC * 2); if (f < far) { far = f; disc = d; peg = false } }
    if (far > 59) { const m = a * x + b * z; far = -m + Math.sqrt(Math.max(0, m * m - LINE * LINE + EDGE * EDGE)) } const q = [a + x * far, b + z * far], L = disc ? Math.hypot(disc.x - q[0], disc.z - q[1]) || 1 : 1
    return { x: q[0], z: q[1], far, disc, peg, nx: disc ? (disc.x - q[0]) / L : 0, nz: disc ? (disc.z - q[1]) / L : 0 }
  }
  private get foes() { return this.board.discs.filter(d => d.on && d.side !== this.who.side && d !== this.shot) }
  /** Play it out on a copy. The answer is how far ahead it leaves you, compared with now. */
  private guess(s: Shot) {
    const side = this.who.side, b = this.board.copy(), foes = b.discs.filter(d => d.side !== side), [x, z] = this.spot(s.place), [a, c] = this.heading(s.place, s.aim), v = speed(s.power), me: Disc = { id: -1, side, x, z, vx: a * v, vz: c * v, on: true, end: '' }; const was = this.lead(b.discs, side); b.discs.push(me); b.run()
    const ok = this.counts(me, b, foes.length > 0, side); if (!ok) { me.on = false; me.end = 'off' } const now = this.lead(b.discs, side); this.sunk = me.end === 'in' || b.discs.some(d => d.side === side && d.end === 'in'); return now - was - (ok ? 0 : 6)
  }
  private lead(D: Disc[], side: number) { const s = this.sides.map((_, i) => D.reduce((a, d) => a + (d.side !== i ? 0 : d.end === 'in' ? 20 : d.on ? worth(d) : 0), 0)); return s[side] - Math.max(...s.filter((_, i) => i !== side)) }
  /** With theirs on the board you have to hit one. With none, you have to reach the middle ring. */
  private counts(me: Disc, b: Board, must: boolean, side: number) { return must ? b.discs.some(d => d.side !== side && b.hit.has(d.id)) : me.end === 'in' || me.on && Math.hypot(me.x, me.z) - DISC <= IN15 }
  /** how hard to flick along this line: the best, and how far either side of it still does you good */
  get need(): Need {
    const k = `${this.round}|${this.at}|${this.who.left}|${this.place.toFixed(3)}|${this.aim.toFixed(3)}`; if (this.cache.k === k) return this.cache.v!
    const N = 22, drop: boolean[] = [], v = Array.from({ length: N }, (_, i) => { const g = this.guess({ place: this.place, aim: this.aim, power: (i + 1) / N }); drop.push(this.sunk); return g }), top = Math.max(...v); let best = 0, len = 0; for (let i = 0; i < N; i++) { let j = i; while (j < N && v[j] >= top - .5) j++; if (j - i > len) { len = j - i; best = (i + j - 1) / 2 } if (j > i) i = j }
    const ok = Math.max(1, top > 15 ? top - 10 : top * .6); let a = Math.round(best), z = a; while (a > 0 && v[a - 1] >= ok) a--; while (z < N - 1 && v[z + 1] >= ok) z++; const at = (i: number) => (i + 1) / N; this.cache = { k, v: { p: at(best), lo: at(a) - .5 / N, hi: at(z) + .5 / N, value: top, in: drop[Math.round(best)] } }; return this.cache.v!
  }
  /** lines that run straight into one of theirs */
  private lines(places: number[], offs: number[], only?: Disc) { const out: { place: number; aim: number; rank: number; on: Disc }[] = []; for (const d of only ? [only] : this.foes) for (const place of places) { if (!this.clear(place)) continue; const [a, b] = this.spot(place), L = Math.hypot(d.x - a, d.z - b), x = -(d.z - b) / L, z = (d.x - a) / L; for (const o of offs) { const aim = this.toward(d.x + x * o, d.z + z * o, place), h = this.trace(place, aim); if (h.disc === d) out.push({ place, aim, on: d, rank: worth(d) * 1.2 - h.far * .5 - Math.abs(place) * 3 - Math.abs(o) * 2 }) } } return out.sort((a, b) => b.rank - a.rank) }
  /** every one of theirs that a disc can get to from somewhere, going round to the right, with a line to each: settled once a turn, so stepping through them can't go in circles */
  private ring: { on: Disc; place: number; aim: number }[] = []; private seen = new Set<number>()
  private survey() {
    const wide = Array.from({ length: 29 }, (_, i) => (i + 1 >> 1) * (i % 2 ? .05 : -.05)), offs = [0, .5, -.5, .9, -.9, .25, -.25, .7, -.7, 1.1, -1.1]; this.seen.clear()
    this.ring = this.foes.flatMap(d => { const L = this.lines([0, .15, -.15, .3, -.3, .45, -.45, .6, -.6], offs.slice(0, 5), d)[0] ?? this.lines(wide, offs, d)[0]; return L ? [L] : [] }).map(l => ({ l, a: this.toward(l.on.x, l.on.z, 0) })).sort((p, q) => p.a - q.a || p.l.on.id - q.l.on.id).map(p => p.l)
  }
  /** how many of theirs there are to go for */ get marks() { return this.ring.length }
  /** point at the next of theirs that hasn't had a turn, going round to the right, shifting the disc if there's no way through from here */
  another(id: string) {
    if (id !== this.who.id || this.phase !== 'aim' && this.phase !== 'walk') return; const L = this.ring; if (!L.length) return
    const now = this.pick ?? this.trace().disc?.id, i = L.findIndex(l => l.on.id === now); if (i >= 0) this.seen.add(now!); if (L.every(l => this.seen.has(l.on.id))) { this.seen.clear(); if (i >= 0 && L.length > 1) this.seen.add(now!) }
    let k = i; do k = (k + 1) % L.length; while (this.seen.has(L[k].on.id)); const to = L[k], s = this.lines([this.place], [0, .5, -.5, .9, -.9], to.on)[0] ?? to; this.place = s.place; this.aim = s.aim; this.look(); this.pick = to.on.id
  }
  private pick: number | null = null
  /** somewhere sensible to start from, so a beginner can just flick */
  private ready() { this.pick = null; this.survey(); this.place = this.clear(0) ? 0 : [.1, -.1, .2, -.2, .35, -.35, .5, -.5].find(p => this.clear(p)) ?? 0; this.aim = this.toward(0, 0); const F = this.foes; if (F.length) { const L = this.lines([0, .2, -.2, .4, -.4, .6, -.6], [0]).concat(this.lines([0, .3, -.3, .6, -.6], [.6, -.6]))[0]; if (L) { this.place = L.place; this.aim = L.aim } else if (this.ring.length) { this.place = this.ring[0].place; this.aim = this.ring[0].aim } else { const d = F.sort((a, b) => worth(b) - worth(a))[0]; this.aim = this.toward(d.x, d.z) } } this.look() }

  /** Nan, and anyone whose phone has gone quiet. Tries a few dozen shots in her head, a handful each frame. */
  private *think(): Generator<undefined, Shot> {
    let best: Shot = { place: this.place, aim: this.aim, power: this.need.p }, top = -99; const kind = Math.max(0, this.mood) * Crokinole.CLOSE.kind, sharp = this.mood < -.5; const L = this.foes.length ? this.lines([0, .15, -.15, .3, -.3, .45, -.45, .6, -.6], sharp ? [0, .25, -.25, .5, -.5, .8, -.8] : [0, .45, -.45]).slice(0, sharp ? 45 : 22) : [0, .12, -.12].filter(p => this.clear(p)).map(place => ({ place, aim: this.toward(0, 0, place) })); let k = 0
    for (const l of L) for (const power of this.foes.length ? sharp ? [.3, .36, .43, .5, .58, .66, .75, .85] : [.36, .5, .66, .85] : [.34, .38, .42]) { const v = this.guess({ ...l, power }) - (kind && this.rnd() * kind); if (v > top) { top = v; best = { ...l, power } } if (++k % (sharp ? 12 : 5) === 0) yield }
    return best
  }
  /** how shaky she is */ static WOBBLE = { aim: .042, power: .115 }
  /** Nan likes a close one. This many points behind and she steadies her hand, a bit less so for the very last disc; ahead, she's looser and plays the first thing she sees. Anyone whose phone has gone quiet is just played for. */
  static CLOSE = { behind: 15, by: 5, steady: .75, last: .5, ahead: -7, over: 9, loose: 4, heavy: .9, easy: .3, kind: 40 }
  /** -1 well behind, 1 well ahead */
  private get mood() { if (!this.who.bot) return 0; const C = Crokinole.CLOSE, me = this.who, s = this.sides.map((_, i) => this.score(i)), gap = s[me.side] - Math.max(...s.filter((_, i) => i !== me.side)), last = this.players.every(p => p.left === +(p === me)); return gap < C.ahead ? -clamp((-gap - C.behind) / C.by, 0, 1) * (last ? C.last : 1) : clamp((gap - C.ahead) / C.over, 0, 1) }
  private wobble() { return this.rnd() + this.rnd() + this.rnd() - 1.5 }
  auto(t: number) { this.mull ??= this.think(); if (!this.plan) { const r = this.mull.next(); if (r.done) { const W = Crokinole.WOBBLE, s = r.value, C = Crokinole.CLOSE, k = this.mood * (this.foes.length || this.mood < 0 ? 1 : C.easy), m = 1.4 * (1 + k * (k < 0 ? C.steady : C.loose)); this.plan = { place: s.place, aim: s.aim + this.wobble() * W.aim * m, power: clamp(s.power + this.wobble() * W.power * (k > 0 ? 1.4 * (1 + k * C.heavy) : m), .1, 1) }; this.planT = t } return false } const k = clamp((t - this.planT) / 650, 0, 1), e = k * k * (3 - 2 * k), P = this.plan; this.place += (P.place - this.place) * e * .3; this.aim += (P.aim - this.aim) * e * .3; if (k < 1 || t < this.planT + 900) return false; this.place = P.place; this.aim = P.aim; this.flick(this.who.id, P.power, 0, t); return true }

  // ---- shooting
  /** undo: how much of the last bit of aiming was really the flick starting */
  flick(id: string, power: number, undo: number, t: number) {
    if (id !== this.who.id || this.phase !== 'aim' && !(this.phase === 'walk' && t > this.until - 250)) return; this.aim = clamp(this.aim - undo * TURN, -1.25, 1.25); this.want = this.who.bot ? null : this.need; this.power = clamp(power, 0, 1); this.phase = 'flick'; this.until = t + 70; this.plan = null; this.mull = null
  }
  private go(t: number) {
    const p = this.who, [x, z] = this.spot(), [a, b] = this.heading(), v = speed(this.power); this.must = this.foes.length > 0; this.before = this.sides.map((_, i) => this.score(i)); p.left--; const h = this.wobble() * .004, d: Disc = { id: ++this.ids, side: p.side, x, z, vx: (a + b * h) * v, vz: (b - a * h) * v, on: true, end: '' }
    this.board.hit.clear(); this.board.time = 0; this.board.discs.push(d); this.shot = d; this.board.hear = b => this.emit({ type: 'bump', b }); this.phase = 'slide'; this.t0 = t; this.emit({ type: 'flick', p, power: this.power })
  }
  tick(t: number) {
    if (this.phase === 'deal' && t >= this.until) this.next(t)
    if (this.phase === 'walk' && t >= this.until) this.phase = 'aim'
    if (this.phase === 'aim' && this.who.bot) this.auto(t)
    if (this.phase === 'flick' && t >= this.until) this.go(t)
    if (this.phase === 'slide') { const want = (t - this.t0) / 1000; let k = 0; while (this.board.time < want && !this.board.still && k++ < 60) this.board.step(); if (k >= 60) this.t0 = t - this.board.time * 1000; if (this.board.still) this.settle(t) }
    if (this.phase === 'show' && t >= this.until) { const p = this.players; if (p.every(q => !q.left)) this.count(t); else { do this.at = (this.at + 1) % p.length; while (!this.who.left); this.next(t) } }
    if (this.phase === 'count' && t >= this.until) { if (this.round + 1 >= this.rounds) { this.phase = 'over'; this.emit({ type: 'end' }) } else { this.round++; this.deal(t) } }
  }
  private next(t: number) { this.shot = null; this.phase = 'walk'; this.until = t + 750; this.plan = null; this.mull = null; this.ready(); this.emit({ type: 'turn', p: this.who }) }
  private settle(t: number) {
    const b = this.board, me = this.shot!, p = this.who, ok = this.counts(me, b, this.must, p.side), far = Math.hypot(me.x, me.z), sunk = new Set<number>(); let how: Verdict = 'good', got = 0
    if (!ok) { how = this.must ? 'miss' : me.end === 'out' ? 'gone' : 'short'; if (me.on || me.end === 'in') { me.on = false; me.end = 'off' } }
    for (const d of b.discs) { if (d.end === 'in') { this.sides[d.side].twenties++; if (d.side === p.side) got++; else sunk.add(d.side); d.end = 'off' } if (d.on && Math.hypot(d.x, d.z) + DISC > LINE) { d.on = false; d.end = 'off'; if (d === me) how = 'line' } }
    if (got) how = 'twenty'; else if (ok && me.end === 'out') how = 'good'; this.shot = null; this.how = how; const now = this.sides.map((_, i) => this.score(i)), gain = now[p.side] - this.before[p.side], loss = now.reduce((a, s, i) => i === p.side ? a : a + this.before[i] - s, 0)
    this.phase = 'show'; this.until = t + (how === 'twenty' ? 2300 : how === 'good' ? 950 : 1500); this.emit({ type: 'done', p, how, gain, loss, twenties: got, gave: now.flatMap((s, i) => i !== p.side && (sunk.has(i) || s > this.before[i]) ? [{ side: i, n: s - this.before[i], sunk: sunk.has(i) }] : []), x: far ? me.x : 0, z: me.z, power: this.power })
  }
  private count(t: number) { this.sides.forEach((s, i) => s.past.push(this.score(i))); this.phase = 'count'; this.until = t + 3600; this.emit({ type: 'count', n: this.round }) }
}
