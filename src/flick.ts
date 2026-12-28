// One finger on the phone in crokinole. Sliding sideways aims, or moves the disc if it started on the rail; letting go on the way up is the shot.
// It goes along the line on the screen however the thumb leaned: real ones wander up to 20 degrees either way without meaning it.
// A slow slide aims finely and a quick one swings right round, like a mouse, so one thumb can reach the whole board.
/** finger speed, px a millisecond, to how hard: soft ones get most of the range */
export const hard = (v: number) => Math.min(1, Math.max(0, Math.log(v / .35) / Math.log(6 / .35)))
const gain = (v: number) => Math.min(4.2, Math.max(.75, .5 + 4.5 * v))
/** more sideways than this, in widths of aim, was somebody swinging round to a new line, not a thumb setting off crooked */
const SWEEP = .5
export class Flick {
  /** a try at a flick that was too slow or too small to count */ weak = false
  private s: [t: number, x: number, y: number][] = []; private sent: [t: number, d: number][] = []; private at: number; private x0: number; private y0: number; private t0: number; readonly rail: boolean; private old: [t: number, x: number, y: number][] = []; private gap = 40
  constructor(t: number, x: number, y0: number, rail: boolean) { this.t0 = t; this.x0 = x; this.y0 = y0; this.rail = rail; this.s.push([t, x, y0]); this.at = x }
  move(t: number, x: number, y: number) { this.s.push([t, x, y]); while (this.s.length > 3 && t - this.s[0][0] > 160) { const q = this.s.shift()!; if (!this.old.length || q[0] - this.old.at(-1)![0] >= this.gap) this.old.push(q); if (this.old.length > 80) { this.old = this.old.filter((_, i) => i % 2 < 1); this.gap *= 2 } } }
  /** where the thumb went, for the recordings: ms since it landed, x and y, over and over. All of the last bit and thinned out before that, so never long. */
  get trail() { return [...this.old, ...this.s].flatMap(q => [q[0] - this.t0, q[1], q[2]].map(Math.round)) }
  /** speed over the last bit of the slide: along the phone, and up it */
  private get v() { const [t, x, y] = this.s.at(-1)!; let a = this.s[0]; for (const q of this.s) if (t - q[0] <= 70) { a = q; break } if (a === this.s.at(-1) && this.s.length > 1) a = this.s.at(-2)!; const dt = Math.max(4, t - a[0]); return { x: (x - a[1]) / dt, y: (a[2] - y) / dt, far: a[2] - y } }
  /** how far to turn since the last time, as a part of the width. A finger on its way up isn't aiming. */
  aim(width: number) { const [t, x] = this.s.at(-1)!, v = this.v; if (!this.rail && v.y > .3 && v.y > Math.abs(v.x) * .8) { this.at = x; return 0 } const d = +((x - this.at) / width * (this.rail ? 1 : gain(Math.abs(v.x)))).toFixed(4); if (Math.abs(d) < .002) return 0; this.at = x; this.sent.push([t, d]); return d }
  end(t: number, x: number, y: number): { p: number; v: number; undo: number; /** which way it leaned, radians to the right: only for the recordings */ lean: number } | null {
    const L = this.s.at(-1)!, up = this.y0 - y; this.weak = !this.rail && up > (t - this.t0 < 600 ? 20 : 60) && up > Math.abs(x - this.x0) /* real flicks are over in half a second and go 25 px or more; a longer touch was aiming */; if (t - L[0] > 90) return null; if (x !== L[1] || y !== L[2]) this.move(t, x, y); const v = this.v; if (this.rail && up < 60) return null
    if (v.y < .35 || v.far < 12 || v.y < Math.abs(v.x) * .7) return null
    const stray = this.sent.reduce((a, [q, d]) => t - q < (t - this.t0 < 350 ? 350 : 140) ? a + d : a, 0) // real flicks are a touch of their own, over in .04 to .32 s, and none of that is aiming
    this.weak = false; return { p: hard(v.y), v: v.y, lean: Math.atan2(v.x, v.y), undo: this.rail || Math.abs(stray) > SWEEP ? 0 : stray }
  }
}
