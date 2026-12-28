// Slow screens make a person late by the same amount on every swing. Each player's own habit is learned across
// every sport and taken off before judging, so nobody has to calibrate a TV.
export class Timing {
  private m = new Map<string, { errs: number[]; bias: number }>()
  bias(id: string | null) { return id ? this.m.get(id)?.bias ?? 0 : 0 }
  learn(id: string | null, raw: number) {
    if (!id || Math.abs(raw) > 450) return
    let r = this.m.get(id); if (!r) this.m.set(id, r = { errs: [], bias: 0 })
    r.errs.push(raw); if (r.errs.length > 12) r.errs.shift(); if (r.errs.length < 3) return
    const mid = [...r.errs].sort((a, b) => a - b)[r.errs.length >> 1]; r.bias += (Math.min(180, Math.max(-90, mid)) - r.bias) * .35
  }
}
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export type P3 = [number, number, number]
/** T is when the arm peaked on the big screen's clock; t is when we heard. The bat meets the ball at whichever is later. */
export const meet = (T: number, t: number) => Math.max(t + 45, T)
