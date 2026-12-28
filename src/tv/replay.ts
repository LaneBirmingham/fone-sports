// The last few seconds of what was on screen, so a six or a wicket can be shown again, slowly and from the side.
// It keeps finished poses rather than running the rules twice, so a replay can never disagree with what happened.
import * as T from 'three'
import { SAVED, type Person } from './person'
import { lerp, type P3 } from './build'

const CAP = 600, NODE = 11, BALL = 6, GAP = 12 // ms between frames at the closest, so a 144 Hz screen still fits about seven seconds
export type Shown = { ball: P3 | null; trail: boolean; streak: boolean }

export class Tape {
  private at = new Float64Array(CAP); private n = 0; private body: Float32Array; private node: Float32Array; private ball = new Float32Array(CAP * BALL); private marks: { t: number; f: () => void }[] = []; private q = new T.Quaternion()
  constructor(private people: Person[], private nodes: T.Object3D[]) { this.body = new Float32Array(CAP * people.length * SAVED); this.node = new Float32Array(CAP * nodes.length * NODE) }
  clear() { this.n = 0; this.marks = [] }
  /** something with a sound or a splash of its own, to happen again at the same moment */
  mark(t: number, f: () => void) { this.marks.push({ t, f }) }
  get last() { return this.n ? this.at[(this.n - 1) % CAP] : 0 }
  add(t: number, s: Shown) {
    if (this.n && t - this.last < GAP) return; const i = this.n++ % CAP; this.at[i] = t; this.people.forEach((p, k) => p.save(this.body, (i * this.people.length + k) * SAVED))
    this.nodes.forEach((o, k) => { const a = (i * this.nodes.length + k) * NODE, d = this.node; o.position.toArray(d, a); o.quaternion.toArray(d, a + 3); o.scale.toArray(d, a + 7); d[a + 10] = o.visible ? 1 : 0 })
    const b = s.ball; this.ball.set([b?.[0] ?? 0, b?.[1] ?? 0, b?.[2] ?? 0, b ? 1 : 0, s.trail ? 1 : 0, s.streak ? 1 : 0], i * BALL)
  }
  /** Puts the yard back to how it looked at t. */
  show(t: number): Shown {
    let j = Math.max(0, this.n - CAP); const end = this.n - 1; while (j < end - 1 && this.at[(j + 1) % CAP] <= t) j++; const a = j % CAP, z = Math.min(end, j + 1) % CAP, k = Math.min(1, Math.max(0, (t - this.at[a]) / Math.max(1, this.at[z] - this.at[a]))), P = this.people.length, N = this.nodes.length
    this.people.forEach((p, i) => p.load(this.body, (a * P + i) * SAVED, (z * P + i) * SAVED, k))
    this.nodes.forEach((o, i) => { const d = this.node, x = (a * N + i) * NODE, y = (z * N + i) * NODE; o.position.set(lerp(d[x], d[y], k), lerp(d[x + 1], d[y + 1], k), lerp(d[x + 2], d[y + 2], k)); o.quaternion.fromArray(d, x + 3).slerp(this.q.fromArray(d, y + 3), k); o.scale.set(lerp(d[x + 7], d[y + 7], k), lerp(d[x + 8], d[y + 8], k), lerp(d[x + 9], d[y + 9], k)); o.visible = d[x + 10] > 0 })
    const b = this.ball, x = a * BALL, y = z * BALL; return { ball: b[x + 3] ? b[y + 3] ? [lerp(b[x], b[y], k), lerp(b[x + 1], b[y + 1], k), lerp(b[x + 2], b[y + 2], k)] : [b[x], b[x + 1], b[x + 2]] : null, trail: b[x + 4] > 0, streak: b[x + 5] > 0 }
  }
  /** sets off whatever happened after a, up to b */
  fire(a: number, b: number) { for (const m of this.marks) if (m.t > a && m.t <= b) m.f() }
}

const bump = (x: number) => Math.abs(x) >= 1 ? 0 : (1 - x * x) ** 2
/** One replay: from just before the hit to just after it's settled. It nearly stops at the hit, and slows again for the finish. */
export class Replay {
  t: number; private began = performance.now()
  constructor(private tape: Tape, from: number, private to: number, private hit: number, private finish: number, /** a stretch to leave out */ private gap?: [number, number]) { this.t = from }
  get rate() { return Math.max(.14, 1 + .7 * Math.min(1, Math.max(0, this.t - this.hit - 320) / 200, Math.max(0, this.finish - 420 - this.t) / 200) - .86 * bump((this.t - this.hit) / 260) - .6 * bump((this.t - this.finish) / 420)) }
  get done() { return this.t >= this.to }
  /** a tap from someone still celebrating shouldn't skip it before they've seen it start */
  get skippable() { return performance.now() - this.began > 450 }
  step(dt: number) { const a = this.t; this.t = Math.min(this.to, a + dt * this.rate); if (this.gap && a < this.gap[0] && this.t >= this.gap[0]) this.t = this.gap[1]; this.tape.fire(a, this.t); return this.tape.show(this.t) }
}
