// How people move. Poses are keys; clip() runs a smooth curve through them so hands arrive at the ball at full speed on the
// exact millisecond, and gait() plants feet on the ground instead of cycling them on a clock.
import { lerp, clamp, ease, type P3 } from './build'
export type Pose = { hip: P3; chest: P3; head: P3; hr: P3; hl: P3; fr: P3; fl: P3; rk: P3; /** turn of the hips, turn of the shoulders, shoulder tilt */ tw: P3; /** head turn, nod, tilt on top of where they're looking */ hd: P3 }
export const P = (hip: P3, chest: P3, head: P3, hr: P3, hl: P3, fr: P3, fl: P3, rk: P3 = [0, 1, 0], tw: P3 = [0, 0, 0], hd: P3 = [0, 0, 0]): Pose => ({ hip, chest, head, hr, hl, fr, fl, rk, tw, hd })
export const KEYS = ['hip', 'chest', 'head', 'hr', 'hl', 'fr', 'fl', 'rk', 'tw', 'hd'] as (keyof Pose)[]
export const mix = (a: Pose, b: Pose, k: number): Pose => { const o = {} as Pose; for (const n of KEYS) o[n] = [lerp(a[n][0], b[n][0], k), lerp(a[n][1], b[n][1], k), lerp(a[n][2], b[n][2], k)]; return o }
export const tweak = (a: Pose, d: Partial<Record<keyof Pose, P3>>): Pose => { const o = mix(a, a, 0); for (const n in d) { const k = n as keyof Pose, v = d[k]!; for (let i = 0; i < 3; i++) o[k][i] += v[i] } return o }

/** A smooth curve through [ms, pose] keys. It never stops at a key unless the keys either side turn back, so the middle of a swing keeps its speed. */
export function clip(keys: [number, Pose][], s: number): Pose {
  const n = keys.length; if (s <= keys[0][0]) return keys[0][1]; if (s >= keys[n - 1][0]) return keys[n - 1][1]
  let i = 0; while (s > keys[i + 1][0]) i++; const [ta, A] = keys[i], [tb, B] = keys[i + 1], h = tb - ta, k = (s - ta) / h, k2 = k * k, k3 = k2 * k, Z = keys[i - 1], N = keys[i + 2], o = {} as Pose
  const slope = (m: number, y0: number, y1: number, y2: number, h0: number, h1: number) => { const d0 = (y1 - y0) / h0, d1 = (y2 - y1) / h1; return m && d0 * d1 <= 0 ? 0 : (d0 * h1 + d1 * h0) / (h0 + h1) }
  for (const c of KEYS) { const v: P3 = [0, 0, 0]; for (let j = 0; j < 3; j++) { const a = A[c][j], b = B[c][j], ma = Z ? slope(1, Z[1][c][j], a, b, ta - Z[0], h) : 0, mb = N ? slope(1, a, b, N[1][c][j], h, N[0] - tb) : 0
    const lim = 3 * Math.abs((b - a) / h), q = clamp(ma, -lim, lim), r = clamp(mb, -lim, lim); v[j] = (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * h * q + (-2 * k3 + 3 * k2) * b + (k3 - k2) * h * r } o[c] = v }
  return o
}

/** A value that chases another without ever jumping. half is how long it takes to close half the gap. */
export class Spring { x: number; v = 0; constructor(x = 0) { this.x = x } to(g: number, half: number, dt: number) { const y = 1.386 / half, j = this.x - g, k = this.v + j * y, e = Math.exp(-y * dt); this.x = g + (j + k * dt) * e; this.v = (this.v - k * y * dt) * e; return this.x } }

/** from a at speed v to b at speed w in T ms */
export const glide = (a: number, v: number, b: number, w: number, T: number, t: number) => { const k = clamp(t / T, 0, 1), k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * T * v + (3 * k2 - 2 * k3) * b + (k3 - k2) * T * w }
/** Where a foot goes: [when, how high, how far along] keys, and it stops at each of them. It lifts between two places. */
export function track(keys: number[][], u: number): [number, number] { let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const [a, y, d] = keys[i], [b, Y, D] = keys[i + 1], k = clamp((u - a) / (b - a), 0, 1), e = ease(k); return [lerp(y, Y, e) + (y + Y < .02 && Math.abs(D - d) > .5 ? Math.sin(k * Math.PI) * .1 : 0), lerp(d, D, e)] }

/** Where a swing is, in ms from meeting the ball. The rules wait a little at the ball to hear how hard it was; the wrists go on slowly through it until they know, so nothing ever stops dead. */
export class Stroke {
  u = 0; before = 80; from: Pose | null = null; private go = 0
  /** now from: wherever the body is, which is where the swing starts */ start(t: number, at: number, dt: number, from: Pose) { this.before = Math.max(40, at - t + dt); this.u = -this.before; this.from = from; this.go = 0 }
  step(t: number, at: number, dt: number, hold: boolean) {
    if (hold) { this.go = 0; this.u = t < at ? Math.min(0, this.u - dt * this.u / (at - t + dt)) : this.u < 0 ? 0 : this.u + dt * .5 * Math.exp(-this.u / 20) } else { this.go ||= Math.max(at, t - dt); this.u += clamp(t - this.go - this.u, dt * .4, this.u < 0 ? 1e3 : dt * 2.5) } return this.u
  }
  /** how hard the held thing is drawn to the ball: all the way until it has gone */ grip(t: number) { return this.u < 0 ? ease(1 + this.u / this.before / .8) : this.go ? ease(1 - (t - this.go) / 80) : 1 }
}

/** Where a foot is through a stride. c is 0 to 1 round the cycle; reach is half the distance covered while it's down. */
export function foot(c: number, down: number, reach: number, lift: number) {
  c -= Math.floor(c); if (c < down) { const k = c / down; return { along: reach * (1 - 2 * k), up: 0, toe: k < .12 ? -.35 * (1 - k / .12) : k > .6 ? (k - .6) * 1.5 : 0 } }
  const k = (c - down) / (1 - down), e = k * k * (3 - 2 * k); return { along: -reach + 2 * reach * e, up: lift * Math.sin(Math.PI * Math.pow(k, .8)), toe: k < .55 ? lerp(.6, 1.1, k / .3) * (1 - Math.max(0, k - .3) * 2) : lerp(.5, -.35, (k - .55) / .45) }
}
