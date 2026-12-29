// Backyard golf: nine short holes into sunken buckets. Real metres, real gravity, one ball at a time; no rendering in here.
import { YARD, WASHING } from './yard-size.ts'
import { STILL, clamp, curve, type P3 } from './timing.ts'

export type Club = 'iron' | 'wedge' | 'putter'
/** loft in radians; v is ball speed off a full swing; from and full are how far back the club goes for nothing and for everything, in degrees; min is the slowest swing that counts, deg/s */
export const CLUBS: Record<Club, { name: string; short: string; loft: number; v: number; from: number; full: number; min: number; turn: number; line: string }> = {
  iron: { name: 'Seven iron', short: 'Iron', loft: .37, v: 14.6, from: 6, full: 112, min: 80, turn: 1.05, line: 'Low, and it runs' },
  wedge: { name: 'Wedge', short: 'Wedge', loft: .95, v: 12, from: 6, full: 108, min: 80, turn: 1.05, line: 'Up and over' },
  putter: { name: 'Putter', short: 'Putter', loft: 0, v: 0, from: 5, full: 56, min: 35, turn: .55, line: 'Along the ground' },
}
/** how hard a swing was, from how far back it went, so the big screen can show it before you hit. 1 is all the club has; past that it goes anywhere. */
export const strength = (c: Club, deg: number) => clamp((deg - CLUBS[c].from) / (CLUBS[c].full - CLUBS[c].from), .02, 1.3)
/** how far back to go for that */ export const reach = (c: Club, p: number) => CLUBS[c].from + p * (CLUBS[c].full - CLUBS[c].from)
export const BALL = .115, CUP = .3, GREEN = 2.5, PUTT = 8.5

/* ---------- what's lying around ---------- */
export type Kind = 'gnome' | 'mower' | 'barrow' | 'sleeper' | 'tramp' | 'pool' | 'clam' | 'slide' | 'dog'
/** a is its turn; n its length, where that varies */
export type Thing = { k: Kind; x: number; z: number; a?: number; n?: number }
export type Hole = { name: string; par: number; tee: [number, number]; cup: [number, number]; things: Thing[]; tip: string }
const { hoist, side: SIDE } = YARD
export const HOLES: Hole[] = [
  { name: 'Straight Up the Guts', par: 2, tee: [0, 8.6], cup: [0, -2.4], things: [{ k: 'gnome', x: 2.7, z: -3.4, a: -.5 }], tip: 'Swing back till the ring’s on the bucket' },
  { name: 'Mind the Gnomes', par: 2, tee: [-9, 9.6], cup: [-9.4, -.6], things: [{ k: 'gnome', x: -9.2, z: 2.6, a: .1 }, { k: 'gnome', x: -8.4, z: 2.2, a: -.2 }, { k: 'gnome', x: -10.1, z: 2.2, a: .3 }, { k: 'clam', x: -11.3, z: -2.6 }], tip: 'They won’t move for you' },
  { name: 'Over the Pool', par: 3, tee: [6.4, 6.4], cup: [6.9, -8.4], things: [{ k: 'pool', x: 6.8, z: -3.6 }, { k: 'clam', x: 9.6, z: -8 }], tip: 'Get it up, or go around' },
  { name: 'Under the Washing', par: 2, tee: [-6.9, 5.6], cup: [-7, -12], things: [{ k: 'barrow', x: -3.9, z: -8.6, a: .6 }], tip: 'Low with the iron, or over the lot' },
  { name: 'Slip and Slide', par: 2, tee: [2.6, 10.2], cup: [2.6, -10.6], things: [{ k: 'slide', x: 2.6, z: -2.4, n: 9.5 }, { k: 'clam', x: 5.2, z: -9.4 }], tip: 'Land it on the yellow' },
  { name: 'The Trampoline', par: 3, tee: [-8.3, 8.6], cup: [9.4, 7.2], things: [{ k: 'tramp', x: 0, z: 8 }, { k: 'sleeper', x: 4, z: 7.6, a: Math.PI / 2, n: 3.6 }], tip: 'Boing' },
  { name: 'Let Sleeping Dogs Lie', par: 2, tee: [8.4, -9.6], cup: [-3, -11], things: [{ k: 'dog', x: -.3, z: -10.7 }, { k: 'mower', x: -2, z: -8.2, a: .8 }], tip: 'Don’t wake her' },
  { name: 'The Woodpile', par: 2, tee: [-1, 9.6], cup: [1.2, -7.4], things: [{ k: 'sleeper', x: -1.2, z: 1.6, a: .12, n: 3.8 }, { k: 'sleeper', x: 2.6, z: -2.2, a: -.12, n: 3.8 }, { k: 'mower', x: -2.4, z: -5, a: -.5 }], tip: 'Over, around, or off the wood' },
  { name: 'The Long Way Home', par: 3, tee: [9.4, 11.1], cup: [-10.6, -11.4], things: [{ k: 'pool', x: 2.2, z: -1.1 }, { k: 'gnome', x: -8.6, z: -10.2, a: .8 }, { k: 'clam', x: -4.4, z: -10.6 }, { k: 'tramp', x: -7.4, z: 2.4 }], tip: 'Corner to corner. Best score wins.' },
]
/** which holes make a quick game */
export const QUICK = [0, 2, 4]

type Solid = { n: string; x: number; z: number; r?: number; w?: number; d?: number; c?: number; s?: number; y0: number; y1: number; e: number; /** nothing further off than this can touch it */ b: number }
type Patch = { t: 'green' | 'sand' | 'slide'; x: number; z: number; r?: number; w?: number; d?: number; a?: number }
const round = (n: string, x: number, z: number, r: number, y1: number, e = .4, y0 = -1): Solid => ({ n, x, z, r, y0, y1, e, b: r + BALL }), slab = (n: string, x: number, z: number, w: number, d: number, a: number, y1: number, e = .4, y0 = -1): Solid => ({ n, x, z, w, d, c: Math.cos(a), s: Math.sin(a), y0, y1, e, b: Math.hypot(w, d) / 2 + BALL * 1.5 })
const FIXED: Solid[] = [round('hoist', hoist.x, hoist.z, .07, 2.6, .55), ...WASHING.map(([a, r, w, h]) => slab('washing', hoist.x + Math.cos(a) * r, hoist.z + Math.sin(a) * r, w, .06, Math.PI / 2 - a, 2.2 + r * .2, .05, 2.2 + r * .2 - h)), slab('esky', 10.6, 1.4, .88, .53, -.5, .62), round('bin', 11, -13.4, .45, 1.16), round('bin', 12, -13.3, .45, 1.16)]
function solids(h: Hole): Solid[] { return [...FIXED, round('flag', h.cup[0], h.cup[1], .03, 1.9, .45, .42), ...h.things.flatMap((t): Solid[] => { const a = t.a ?? 0; switch (t.k) {
  case 'gnome': return [round('gnome', t.x, t.z, .2, .78, .5)]; case 'dog': return [round('dog', t.x, t.z, .36, .5, .3)]; case 'mower': return [slab('mower', t.x, t.z, .58, .8, a, .5, .45)]; case 'barrow': return [slab('barrow', t.x, t.z, .75, 1.15, a, .62, .5)]
  case 'sleeper': return [slab('sleeper', t.x, t.z, t.n!, .24, a, .26, .62)]; case 'tramp': return [round('tramp', t.x, t.z, 1.5, .8, .9, .7)]; case 'pool': return [round('pool', t.x, t.z, 1.7, .52, .3)]; default: return [] } })] }
const patches = (h: Hole): Patch[] => [...h.things.flatMap((t): Patch[] => t.k === 'clam' ? [{ t: 'sand', x: t.x, z: t.z, r: 1.12 }] : t.k === 'slide' ? [{ t: 'slide', x: t.x, z: t.z, w: 1.5, d: t.n! }] : []), { t: 'green', x: h.cup[0], z: h.cup[1], r: GREEN }]
export type Ground = 'lawn' | 'green' | 'sand' | 'slide'
const DRAG: Record<Ground, number> = { lawn: 2.3, green: 1.35, sand: 15, slide: .45 }

/* ---------- one ball, from the club to wherever it ends up ---------- */
export type Bump = { t: 'land'; on: Ground; v: number } | { t: 'clunk'; n: string; v: number; p: P3 } | { t: 'in'; air: boolean } | { t: 'splash'; p: P3 } | { t: 'gone'; p: P3 } | { t: 'lip' }
const STEP = 1 / 120, G = 9.8
export class Course {
  readonly S: Solid[]; readonly Z: Patch[]; readonly hole: Hole
  constructor(hole: Hole) { this.hole = hole; this.S = solids(hole); this.Z = patches(hole) }
  on(x: number, z: number): Ground { for (const q of this.Z) { const dx = x - q.x, dz = z - q.z; if (q.r ? dx * dx + dz * dz < q.r * q.r : Math.abs(dx) < q.w! / 2 && Math.abs(dz) < q.d! / 2) return q.t } return 'lawn' }
  dist(p: readonly number[]) { return Math.hypot(p[0] - this.hole.cup[0], p[p.length - 1] - this.hole.cup[1]) }
  /** nowhere a club couldn't swing: clear of the fence and anything solid */
  clear(p: P3): P3 { let [x, , z] = p; for (let k = 0; k < 3; k++) for (const s of this.S) { if (s.y0 > .3 || s.n === 'flag') continue; const r = (s.r ?? Math.hypot(s.w!, s.d!) / 2 * .8) + .4, dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (s.r || !this.gap(s, x, z, .4)) { if (d < r) { const q = d || 1; x = s.x + (d ? dx / q : 1) * r; z = s.z + dz / q * r } } } return [clamp(x, -SIDE + .7, SIDE - .7), BALL, clamp(z, YARD.back + .8, 14)] }
  private gap(s: Solid, x: number, z: number, r: number) { const dx = x - s.x, dz = z - s.z, a = Math.abs(dx * s.c! - dz * s.s!) - s.w! / 2, b = Math.abs(dx * s.s! + dz * s.c!) - s.d! / 2; return Math.max(a, b) > r }
}
export class Flight {
  p: P3; v: P3; air: boolean; sim = 0; done: '' | 'in' | 'rest' | 'splash' | 'gone' = ''; private slow = 0; private out = false; private lipped = false; readonly c: Course; readonly club: Club; readonly bend: number; private hear?: (b: Bump) => void
  constructor(c: Course, from: P3, club: Club, power: number, dir: number, bend = 0, hear?: (b: Bump) => void) {
    this.c = c; this.club = club; this.bend = bend; this.hear = hear; const C = CLUBS[club], lie = c.on(from[0], from[2]), k = lie === 'sand' ? club === 'putter' ? .45 : .8 : 1, v = club === 'putter' ? Math.sqrt(2 * Math.min(DRAG[lie], 2.4) * PUTT * power) * k : Math.sqrt(power) * C.v * k
    this.p = [from[0], BALL, from[2]]; this.air = club !== 'putter'; this.v = [Math.sin(dir) * Math.cos(C.loft) * v, Math.sin(C.loft) * v, -Math.cos(dir) * Math.cos(C.loft) * v]
  }
  step() {
    const p = this.p, v = this.v, was = p[1]; this.sim += STEP; let h = Math.hypot(v[0], v[2])
    if (this.bend && h > .5) { const a = this.bend * (this.air ? 2 : .5) * STEP / h, x = v[0]; v[0] -= v[2] * a; v[2] += x * a }
    if (this.air) v[1] -= G * STEP; else { const on = this.c.on(p[0], p[2]), k = Math.max(0, h - DRAG[on] * STEP) / (h || 1); v[0] *= k; v[2] *= k; v[1] = 0; h *= k }
    for (let i = 0; i < 3; i++) p[i] += v[i] * STEP
    if (this.out) { if (p[1] < BALL || this.sim > 12) this.done = 'gone'; return }
    // ---- the bucket: roll in, or drop in from above. Too fast and it skips across the top.
    const [cx, cz] = this.c.hole.cup, dx = p[0] - cx, dz = p[2] - cz, d = Math.hypot(dx, dz)
    if (d < CUP - .03 && (this.air ? v[1] < 0 && d < CUP - .08 && p[1] < .3 && (h < 1.9 || !this.lipped && -v[1] > h * .6) : h < 2.2)) { this.hear?.({ t: 'in', air: this.air }); this.done = 'in'; p[0] = cx; p[2] = cz; return }
    if (!this.air && d < CUP - .03 && !this.lipped) { this.lipped = true; v[0] *= .82; v[2] *= .82; v[1] = .9; this.air = true; this.hear?.({ t: 'lip' }) } if (d > CUP + .2) this.lipped = false
    this.walls(h); this.bumps(was); if (this.done) return
    if (this.air && p[1] <= BALL) {
      const on = this.c.on(p[0], p[2]), down = -v[1]; p[1] = BALL; if (down > .9) this.hear?.({ t: 'land', on, v: down })
      if (on === 'sand') { v[0] *= .12; v[2] *= .12; v[1] = 0; this.air = false } else { const grip = on === 'slide' ? .97 : this.club === 'wedge' ? .5 : this.club === 'iron' ? .66 : .9, bounce = on === 'slide' ? .25 : this.club === 'wedge' ? .33 : .36; v[0] *= grip; v[2] *= grip; v[1] = down * bounce; if (v[1] < .75) { v[1] = 0; this.air = false } }
    }
    h = Math.hypot(v[0], v[2]); this.slow = !this.air && h < .06 ? this.slow + STEP : 0; if (this.slow > .12 || this.sim > 14) { this.done = 'rest'; v[0] = v[1] = v[2] = 0 }
  }
  private walls(h: number) {
    const p = this.p, v = this.v, E = .42; if (Math.abs(p[0]) < SIDE - .16 && p[2] > YARD.back + .16 && p[2] < 14.7) return; for (const [i, at, s] of [[0, SIDE - .16, 1], [0, SIDE - .16, -1], [2, -YARD.back - .16, -1], [2, 14.7, 1]] as const) if (p[i] * s > at && v[i] * s > 0) {
      if (p[1] > (i === 2 && s > 0 ? 3.9 : YARD.fence)) { this.out = true; this.hear?.({ t: 'gone', p: [...p] }); return } p[i] = at * s; v[i] *= -E; for (const j of [0, 2]) if (j !== i) v[j] *= .8; if (h > .8) this.hear?.({ t: 'clunk', n: 'fence', v: h, p: [...p] }) }
  }
  private bumps(was: number) {
    const p = this.p, v = this.v; for (const s of this.c.S) {
      const dx = p[0] - s.x, dz = p[2] - s.z; if (Math.abs(dx) > s.b || Math.abs(dz) > s.b || p[1] - BALL >= s.y1 || p[1] + BALL <= s.y0) continue; let nx: number, nz: number, deep: number
      if (s.r) { const d = Math.hypot(dx, dz); deep = s.r + BALL - d; if (deep <= 0) continue; nx = d ? dx / d : 1; nz = d ? dz / d : 0 }
      else { const a = dx * s.c! - dz * s.s!, b = dx * s.s! + dz * s.c!, ea = s.w! / 2 + BALL - Math.abs(a), eb = s.d! / 2 + BALL - Math.abs(b); if (ea <= 0 || eb <= 0) continue; if (ea < eb) { const q = Math.sign(a) || 1; nx = s.c! * q; nz = -s.s! * q; deep = ea } else { const q = Math.sign(b) || 1; nx = s.s! * q; nz = s.c! * q; deep = eb } }
      const sp = Math.hypot(v[0], v[1], v[2])
      if (was - BALL >= s.y1 - .03 && v[1] < 0) { // came down on top of it
        if (s.n === 'pool') { this.done = 'splash'; this.hear?.({ t: 'splash', p: [...p] }); return }
        p[1] = s.y1 + BALL; const T = s.n === 'tramp'; v[1] = T ? Math.max(4.4, Math.min(8.2, -v[1] * .94)) : Math.max(1.3, -v[1] * s.e); let h = Math.hypot(v[0], v[2]); if (T) { if (h < 1.4) { const q = h > .05 ? 1.4 / h : 0; if (q) { v[0] *= q; v[2] *= q } else v[0] = 1.4 } } else { v[0] = v[0] * .7 + nx * .5; v[2] = v[2] * .7 + nz * .5 } this.air = true; this.hear?.({ t: 'clunk', n: s.n, v: sp, p: [...p] }); continue }
      if (was + BALL <= s.y0 + .03 && v[1] > 0) { p[1] = s.y0 - BALL; v[1] *= -.3; this.hear?.({ t: 'clunk', n: s.n, v: sp, p: [...p] }); continue }
      p[0] += nx * deep; p[2] += nz * deep; const q = v[0] * nx + v[2] * nz; if (q >= 0) continue
      if (s.n === 'washing') { v[0] *= .1; v[2] *= .1; v[1] = Math.min(v[1], 0) * .3 } else { v[0] -= (1 + s.e) * q * nx; v[2] -= (1 + s.e) * q * nz } if (-q > .35) this.hear?.({ t: 'clunk', n: s.n, v: -q, p: [...p] })
    }
  }
}
/** what a clean hit would do */
export function shoot(c: Course, from: P3, club: Club, power: number, dir: number) { const f = new Flight(c, from, club, power, dir); while (!f.done) f.step(); return f }
export type Need = { p: number; lo: number; hi: number; miss: number; /** where each strength ends up, softest first */ ends: { p: P3; how: Flight['done'] }[] }
/** How hard to swing along this line: the best there is, and how far either side of it still turns out all right. */
export function need(c: Course, from: P3, club: Club, dir: number): Need {
  const N = 34, m: number[] = [], ends: Need['ends'] = []; for (let i = 0; i < N; i++) { const f = shoot(c, from, club, .03 + i * .03, dir); ends.push({ p: [...f.p], how: f.done }); m.push(f.done === 'in' ? 0 : f.done === 'rest' ? c.dist(f.p) : 20 + c.dist(f.p)) }
  const lo = Math.min(...m); let best = 0, len = 0; for (let i = 0; i < N; i++) { let j = i; while (j < N && m[j] <= lo + .02) j++; if (j - i > len) { len = j - i; best = i + (j - i - 1) / 2 } if (j > i) i = j }
  const ok = lo ? lo + Math.max(.45, c.dist(from) * .05) : club === 'putter' ? .02 : 1, b = Math.round(best); let a = b, z = b; while (a > 0 && m[a - 1] <= ok) a--; while (z < N - 1 && m[z + 1] <= ok) z++; const at = (i: number) => .03 + i * .03; const L = at(a) - .015, H = at(z) + .015; return { p: club === 'putter' && !lo ? L + (H - L) * .38 /* dies in the front, rather than hopping off the back */ : at(best), lo: L, hi: H, miss: lo, ends }
}

/* ---------- the game ---------- */
export type Golfer = { id: string; name: string; p: P3; strokes: number; card: (number | null)[]; done: boolean; aim: number; club: Club }
export type GolfEvent =
  | { type: 'hole'; n: number; hole: Hole } | { type: 'turn'; g: Golfer; first: boolean } | { type: 'club'; club: Club } | { type: 'strike'; club: Club; power: number; bend: number } | { type: 'bump'; b: Bump }
  | { type: 'rest'; g: Golfer; how: 'in' | 'rest' | 'splash' | 'gone' | 'pick'; left: number; went: number; under: number } | { type: 'card'; n: number } | { type: 'end' }
export const under = (s: number, par: number) => s === 1 ? 'Hole in one!' : ({ [-3]: 'Albatross!', [-2]: 'Eagle!', [-1]: 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' } as Record<number, string>)[s - par] ?? `${s} shots`

export class Golf {
  /** with several balls going at once: wait after each hole until resume() */ gate = false
  phase: 'tour' | 'walk' | 'aim' | 'hit' | 'roll' | 'show' | 'card' | 'wait' | 'over' = 'tour'
  players: Golfer[]; who: Golfer; n = 0; course!: Course; ball: Flight | null = null; shownAt = -1e9; hitAt = -1e9; until = 0; how: 'in' | 'rest' | 'splash' | 'gone' | 'pick' = 'rest'; power = 0; from: P3 = [0, 0, 0]; bend = 0; /** what the wrist did, degrees */ turned = 0; heard = false
  private swingN = -1; private t0 = 0; private cache = { k: '', v: null as Need | null }; readonly holes: number[]; private emit: (e: GolfEvent) => void; private rnd: () => number; private off: number; private tour: number
  /** off: how far to the side of the tee, so people can stand next to each other */
  constructor(people: { id: string; name: string }[], holes: number[], emit: (e: GolfEvent) => void, t: number, rnd = Math.random, off = 0, tour = 3000) { this.holes = holes; this.emit = emit; this.rnd = rnd; this.off = off; this.tour = tour; this.players = people.map(p => ({ id: p.id, name: p.name, p: [0, 0, 0], strokes: 0, card: holes.map(() => null), done: false, aim: 0, club: 'wedge' })); this.who = this.players[0]; this.start(t) }
  get hole() { return this.course.hole }
  get max() { return this.hole.par + 4 }
  private start(t: number) {
    const h = HOLES[this.holes[this.n]]; this.course = new Course(h); const a = this.face([h.tee[0], 0, h.tee[1]]); for (const g of this.players) { g.p = [h.tee[0] + Math.cos(a) * this.off, BALL, h.tee[1] + Math.sin(a) * this.off]; g.strokes = 0; g.done = false }
    this.phase = 'tour'; this.until = t + this.tour; this.ball = null; this.who = this.players[0]; this.ready(this.who); this.emit({ type: 'hole', n: this.n, hole: h })
  }
  face(p: P3) { const [x, z] = this.hole.cup; return Math.atan2(x - p[0], -(z - p[2])) }
  private ready(g: Golfer) { g.aim = this.face(g.p); g.club = this.pick(g) }
  /** the club that gets closest from here, and the gentlest one if there's nothing in it */
  private pick(g: Golfer): Club { const d = this.course.dist(g.p), on = this.course.on(g.p[0], g.p[2]); let best: Club = 'wedge', m = 1e9; for (const c of ['putter', 'wedge', 'iron'] as Club[]) { if (c === 'putter' && (on === 'sand' || d > 6)) continue; const n = need(this.course, g.p, c, g.aim), s = n.miss + (c === 'putter' ? 0 : .5) + (c === 'iron' ? .8 : 0); if (s < m) { m = s; best = c } } return best }
  /** how hard to swing right now */
  get need(): Need { const g = this.who, k = `${this.n}|${g.p.map(v => v.toFixed(2))}|${g.club}|${g.aim.toFixed(2)}`; if (this.cache.k !== k) this.cache = { k, v: need(this.course, g.p, g.club, +g.aim.toFixed(2)) }; return this.cache.v! }

  /** d is how far the thumb slid, as a fraction of the phone's width */
  turn(id: string, d: number) { if (id !== this.who.id || this.phase !== 'aim' && this.phase !== 'walk') return; const f = this.face(this.who.p); let a = this.who.aim + d * CLUBS[this.who.club].turn - f; a = Math.atan2(Math.sin(a), Math.cos(a)); this.who.aim = f + clamp(a, -1.5, 1.5) }
  club(id: string, c?: Club) { if (id !== this.who.id || this.phase !== 'aim' && this.phase !== 'walk') return; const L = ['wedge', 'iron', 'putter'] as Club[]; this.who.club = c ?? L[(L.indexOf(this.who.club) + 1) % 3]; this.emit({ type: 'club', club: this.who.club }) }
  /** the phone is about to come back through the ball, at T */
  swing(id: string, n: number, T: number, t: number) { if (id !== this.who.id || this.phase !== 'aim') return; this.swingN = n; this.phase = 'hit'; this.heard = false; this.power = .5; this.bend = this.turned = 0; this.hitAt = Math.max(t + 60, Math.min(T, t + 160)); this.from = [...this.who.p] }
  confirm(id: string, n: number, deg: number, twist: number) {
    if (id !== this.who.id || n !== this.swingN || this.phase !== 'hit' && !(this.phase === 'roll' && !this.heard && this.ball!.sim * 1000 < STILL)) return; const c = this.who.club; this.power = strength(c, deg); this.heard = true
    this.turned = twist; this.bend = c === 'putter' ? 0 : curve(twist)
    if (this.phase === 'roll') { const sim = this.ball!.sim; this.fly(true); while (this.ball!.sim < sim && !this.ball!.done) this.ball!.step(); this.quiet = false } // word came just after the ball went: it goes as hard as it should have, from the start
  }
  private strike(t: number) {
    const g = this.who, r = () => this.rnd() + this.rnd() + this.rnd() - 1.5, putt = g.club === 'putter'; g.strokes++; this.phase = 'roll'; this.t0 = t
    this.luck = [r() * (putt ? .012 : .034), r(), r()]; this.fly(); this.emit({ type: 'strike', club: g.club, power: this.power, bend: this.bend })
  }
  private luck = [0, 0, 0]; private quiet = false
  private fly(quiet = false) {
    const g = this.who, over = Math.max(0, this.power - 1.02), [a, b, c] = this.luck; this.quiet = quiet
    this.ball = new Flight(this.course, g.p, g.club, this.power, g.aim + a + b * over * 1.6, clamp(this.bend + c * over * 3, -1.5, 1.5), b => { if (!this.quiet) this.emit({ type: 'bump', b }) })
  }
  tick(t: number) {
    if (this.phase === 'tour' && t >= this.until) this.next(t, true)
    if (this.phase === 'walk' && t >= this.until) this.phase = 'aim'
    if (this.phase === 'hit' && t >= this.hitAt && (this.heard || t > this.hitAt + 190)) this.strike(t)
    if (this.phase === 'roll') { const f = this.ball!, want = (t - this.t0) / 1000; let k = 0; while (f.sim < want && !f.done && k++ < 40) f.step(); if (k >= 40) this.t0 = t - f.sim * 1000; if (f.done) this.settle(t) }
    if (this.phase === 'show' && t >= this.until) this.next(t)
    if (this.phase === 'card' && t >= this.until) this.after(t)
  }
  private settle(t: number) {
    const f = this.ball!, g = this.who, was = this.from; let how: Golf['how'] = f.done as any; const went = Math.hypot(f.p[0] - was[0], f.p[2] - was[2])
    if (how === 'splash') { g.strokes++; const s = this.course.S.find(s => s.n === 'pool' && Math.hypot(s.x - f.p[0], s.z - f.p[2]) < s.r! + .3)!, d = Math.hypot(was[0] - s.x, was[2] - s.z); g.p = this.course.clear([s.x + (was[0] - s.x) / d * (s.r! + .8), BALL, s.z + (was[2] - s.z) / d * (s.r! + .8)]) } else if (how === 'gone') g.strokes++; else if (how === 'rest') g.p = this.course.clear(f.p)
    if (how === 'in') g.done = true; else if (g.strokes >= this.max) { how = 'pick'; g.done = true; g.strokes = this.max } if (g.done) g.card[this.n] = g.strokes
    this.how = how; this.phase = 'show'; this.shownAt = t; this.until = t + (how === 'in' ? g.strokes <= this.hole.par ? 3000 : 2200 : how === 'rest' ? 1150 : 2000); this.emit({ type: 'rest', g, how, left: this.course.dist(g.p), went, under: g.strokes - this.hole.par })
  }
  /** Everyone tees off, then whoever is furthest away plays. */
  private next(t: number, first = false) {
    const left = this.players.filter(g => !g.done); if (!left.length) { this.phase = 'card'; this.until = t + (this.players.length > 1 ? 2600 : 1500); this.emit({ type: 'card', n: this.n }); return }
    const tee = left.find(g => !g.strokes), g = tee ?? left.sort((a, b) => this.course.dist(b.p) - this.course.dist(a.p))[0]; this.who = g; this.ball = null; this.ready(g); this.phase = 'walk'; this.until = t + 700; this.emit({ type: 'turn', g, first })
  }
  private after(t: number) { if (this.n >= this.holes.length - 1) { this.phase = 'over'; this.emit({ type: 'end' }) } else if (this.gate) this.phase = 'wait'; else { this.n++; this.start(t) } }
  resume(t: number) { if (this.phase === 'wait') { this.n++; this.start(t) } }
  total(g: Golfer) { return g.card.reduce((a: number, b) => a + (b ?? 0), 0) }
  /** against par, over the holes finished so far */
  vs(g: Golfer) { return g.card.reduce((a: number, s, i) => s === null ? a : a + s - HOLES[this.holes[i]].par, 0) }
}
export const signed = (n: number) => n ? n > 0 ? `+${n}` : `−${-n}` : 'Par'
