// One finger on the phone in crokinole. Sliding sideways aims, or moves the disc if it started on the rail; letting go on the way up is the shot.
// A slow slide aims finely and a quick one swings right round, like a mouse, so one thumb can reach the whole board.
/** finger speed, px a millisecond, to how hard: soft ones get most of the range */
export const hard = (v: number) => Math.min(1, Math.max(0, Math.log(v / .35) / Math.log(6 / .35)))
const gain = (v: number) => Math.min(4.2, Math.max(.75, .5 + 4.5 * v))
/** Everyone's thumb goes up the screen on a bit of a lean. Only what's well past a person's own lean turns the shot, in radians. */
export class Lean {
  private r: number[] = []
  take(a: number) { const usual = this.r.length > 2 ? Math.min(.5, Math.max(-.5, [...this.r].sort((x, y) => x - y)[this.r.length >> 1])) : 0, d = a - usual, slack = this.r.length > 2 ? .35 : .45; this.r.push(a); if (this.r.length > 9) this.r.shift(); return Math.sign(d) * Math.min(.5, Math.max(0, Math.abs(d) - slack)) }
}
export class Flick {
  /** a try at a flick that was too slow to count */ weak = false
  private s: [t: number, x: number, y: number][] = []; private sent: [t: number, d: number][] = []; private at: number; private y0: number; readonly rail: boolean
  constructor(t: number, x: number, y0: number, rail: boolean) { this.y0 = y0; this.rail = rail; this.s.push([t, x, y0]); this.at = x }
  move(t: number, x: number, y: number) { this.s.push([t, x, y]); while (this.s.length > 3 && t - this.s[0][0] > 160) this.s.shift() }
  /** speed over the last bit of the slide: along the phone, and up it */
  private get v() { const [t, x, y] = this.s.at(-1)!; let a = this.s[0]; for (const q of this.s) if (t - q[0] <= 70) { a = q; break } if (a === this.s.at(-1) && this.s.length > 1) a = this.s.at(-2)!; const dt = Math.max(4, t - a[0]); return { x: (x - a[1]) / dt, y: (a[2] - y) / dt, far: a[2] - y } }
  /** how far to turn since the last time, as a part of the width. A finger on its way up isn't aiming. */
  aim(width: number) { const [t, x] = this.s.at(-1)!, v = this.v; if (!this.rail && v.y > .3 && v.y > Math.abs(v.x) * .8) { this.at = x; return 0 } const d = +((x - this.at) / width * (this.rail ? 1 : gain(Math.abs(v.x)))).toFixed(4); if (Math.abs(d) < .002) return 0; this.at = x; this.sent.push([t, d]); return d }
  end(t: number, x: number, y: number): { p: number; v: number; undo: number; /** which way it leaned, radians to the right */ lean: number } | null {
    const L = this.s.at(-1)!; if (t - L[0] > 90) { this.weak = this.y0 - y > 60 && !this.rail; return null } if (x !== L[1] || y !== L[2]) this.move(t, x, y); const v = this.v; if (this.rail && this.y0 - y < 60) return null
    if (v.y < .35 || v.far < 12 || v.y < Math.abs(v.x) * .7) { this.weak = this.y0 - y > 60 && v.y > Math.abs(v.x); return null }
    return { p: hard(v.y), v: v.y, lean: Math.atan2(v.x, v.y), undo: this.rail ? 0 : this.sent.reduce((a, [q, d]) => t - q < 140 ? a + d : a, 0) }
  }
}
