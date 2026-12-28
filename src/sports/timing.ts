// Slow screens make a person late by the same amount on every swing, and some people are always early. Each player's own
// habit is learned across every sport and taken off before judging, so nobody has to calibrate a TV.
export class Timing {
  private m = new Map<string, { errs: number[]; bias: number }>()
  bias(id: string | null) { return id ? this.m.get(id)?.bias ?? 0 : 0 }
  learn(id: string | null, raw: number) {
    if (!id || Math.abs(raw) > 520) return
    let r = this.m.get(id); if (!r) this.m.set(id, r = { errs: [], bias: 0 })
    const e = r.errs; e.push(raw); if (e.length > 12) e.shift(); const n = e.length, mid = middle(e), spread = Math.max(n < 3 ? 110 : 70, 1.48 * middle(e.map(v => Math.abs(v - mid))))
    // The odd swing measured against the wrong ball is left out. What remains counts as far as it is surely habit: a big miss
    // twice over is, a scatter around the ball isn't. Far out it moves fast, and for somebody all over the place slowly.
    // The latest swings of a late player come too late to be heard, so what was heard says a little less than the truth.
    const near = e.filter(v => n < 3 || Math.abs(v - mid) <= 2 * spread), m = near.reduce((a, b) => a + b, 0) / near.length + (n > 5 && mid > 60 ? 22 : 0) || 1, off = clamp(m * Math.max(0, 1 - (spread * 1.1 / m) ** 2 / n), -280, 320) - r.bias
    r.bias += off * (n < 2 ? .25 : clamp(Math.abs(off) / 200, .35, .7)) * Math.min(1, (100 / spread) ** 2)
  }
}
const middle = (a: number[]) => { const s = [...a].sort((x, y) => x - y), n = s.length; return (s[n >> 1] + s[(n - 1) >> 1]) / 2 }
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export type P3 = [number, number, number]
/** T is when the arm peaked on the big screen's clock; t is when we heard. The bat meets the ball at whichever is later. */
export const meet = (T: number, t: number) => Math.max(t + 45, T)
