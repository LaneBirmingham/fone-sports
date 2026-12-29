// Slow screens make a person late by the same amount on every swing, and some people are always early. Each player's own
// habit is learned across every sport and taken off before judging, so nobody has to calibrate a TV.
/** how far off somebody might be by habit, and how much they vary round it, ms */ const HABIT = Array.from({ length: 33 }, (_, i) => i * 20 - 300), SPREAD = [50, 80, 130, 210]
const bell = (x: number, s: number) => Math.exp(-x * x / s / s / 2) / s, share = (a: number[]) => { const all = a.reduce((x, y) => x + y); return a.map(v => v / all) }
const odds = (calm: number) => share(HABIT.flatMap(h => SPREAD.map((s, i) => (calm * bell(h, 35) + (1 - calm) * bell(h, 190)) * [.7, 1.3, 1.2, .8][i])))
/** the odds of each habit and spread: most strangers are about in time, but whoever a phone is passed to could be anything */ const START = odds(.8), PASSED = odds(0)
export class Timing {
  private m = new Map<string, { odds: number[]; bias: number }>()
  /** ms everyone sees the picture later than the game's clock, where the page itself knows. It's taken off for everybody and never taken for a habit, so it may change at any time. */ late = 0
  bias(id: string | null) { return id ? (this.m.get(id)?.bias ?? 0) + this.late : 0 }
  /** Every swing shifts the odds. One in five may be a wild one that says nothing, and now and then the phone goes to somebody else.
   *  fooled: ms a slower ball may have drawn the swing out early. As likely as not that's no habit at all, so then any habit up to that much later explains it as well. */
  learn(id: string | null, seen: number, fooled = 0) {
    const raw = seen - this.late
    if (!id || Math.abs(raw) > 520) return
    const near = (x: number, s: number) => { let sum = 0, k = 0; for (let f = 0; f <= fooled; f += 50, k++) sum += bell(x + f, s); return (sum / k + bell(x, s)) / 2 }
    const n = SPREAD.length, o = share((this.m.get(id)?.odds ?? START).map((p, i) => (p * .96 + PASSED[i] * .04) * (.8 * near(raw - HABIT[i / n | 0], SPREAD[i % n]) + .0005)))
    // the habit is where the odds are about even, a touch to the late side, as the latest swings come too late to be heard
    let k = 0, sum = 0, w = 0; while (sum + (w = o.slice(k * n, k * n + n).reduce((a, b) => a + b)) < .6 && k < HABIT.length - 1) { sum += w; k++ }
    this.m.set(id, { odds: o, bias: HABIT[k] + 20 * ((.6 - sum) / w - .5) })
  }
}
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** Degrees a wrist turns by the time the ball goes: how much is only how people swing, and how much is all the way. Real swings that meant nothing by it
 *  vary by 16 either way in one person, and some people lean one way, so nothing bends up to QUIET and hardly anything just past it.
 *  Nothing is learned from anybody's throws either: a curve meant every time would be taken for a habit, and fade. */
export const QUIET = 35, FULL = 85
/** wrist turn to curve, -1 left to 1 right: always the same for the same turn */
export const curve = (deg: number) => Math.sign(deg) * clamp((Math.abs(deg) - QUIET) / (FULL - QUIET), 0, 1) ** 1.5
export type P3 = [number, number, number]
/** The phone knows how hard a swing was only once the arm slows down, which can be just after the ball has gone. It still counts this long, ms: the ball has hardly moved, so it takes its real speed from there. */
export const STILL = 200
/** T is when the arm peaked on the big screen's clock; t is when we heard. The bat meets the ball at whichever is later. */
export const meet = (T: number, t: number) => Math.max(t + 45, T)
