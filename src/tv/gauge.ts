import { FULL, QUIET } from '../sports/timing'
import { clamp } from './build'
/** The card beside a shot: how hard it went, and how hard would do some good. Golf and crokinole share it. Strengths run from 0 to 1, or a bit over. */
export class Gauge {
  readonly e = document.createElement('div'); private head: HTMLElement; private track: HTMLElement; private foot: HTMLElement; private i: HTMLElement[]; private was: Record<string, string> = {}
  constructor(kind: 'swing' | 'flick', private top = 1) {
    this.e.className = 'power ' + kind; this.e.innerHTML = '<p></p><div><i class="wild"></i><i class="good"></i><i class="fill"></i><i class="flag"></i></div><b></b>'; [this.head, this.track, this.foot] = [...this.e.children] as HTMLElement[]; this.i = [...this.track.children] as HTMLElement[]; this.i[0].hidden = true; document.getElementById('stage')!.append(this.e)
  }
  private y(p: number) { return clamp(p / this.top, 0, 1) * 100 + '%' }
  /** only touches the page when something is different */
  private set(k: string, v: string, f: () => void) { if (this.was[k] !== v) { this.was[k] = v; f() } }
  on(v: boolean) { this.set('on', v ? '1' : '', () => this.e.classList.toggle('on', v)); return v }
  /** in parts of the whole screen; n is how many views there are */
  place(left: number, bottom: number, height: number, n = 1) { this.set('at', [left, bottom, height, n].join(), () => { Object.assign(this.e.style, { left: left * 100 + '%', bottom: bottom * 100 + '%', height: height * 100 + '%' }); this.e.dataset.n = String(n) }) }
  title(s: string, color: string) { this.set('title', s, () => this.head.textContent = s); this.set('color', color, () => this.e.style.setProperty('--c', color)) }
  marks(m: [number, string][], wild?: number) { this.set('marks', m.join('|'), () => { this.track.querySelectorAll('u').forEach(u => u.remove()); for (const [p, s] of m) { const u = document.createElement('u'); u.style.bottom = this.y(p); u.textContent = s; this.track.append(u) } this.i[0].hidden = wild === undefined; if (wild !== undefined) this.i[0].style.bottom = this.y(wild) }) }
  zone(z: { lo: number; hi: number; p: number } | null) { this.set('zone', z ? [z.lo, z.hi, z.p].map(v => v.toFixed(2)).join() : '', () => { this.i[1].hidden = this.i[3].hidden = !z; if (z) { this.i[1].style.bottom = this.y(z.lo); this.i[1].style.height = clamp((z.hi - z.lo) / this.top, .03, 1) * 100 + '%'; this.i[3].style.bottom = this.y(z.p) } }) }
  /** verdict: how it turned out, once it's been hit */
  fill(p: number, foot: string, verdict: '' | 'spot' | 'over' = '') { const h = (clamp(p / this.top, 0, 1) * 100).toFixed(1) + '%'; this.set('fill', h, () => this.i[2].style.height = h); this.set('foot', foot, () => this.foot.textContent = foot); this.set('verdict', verdict, () => { this.e.classList.toggle('spot', verdict === 'spot'); this.e.classList.toggle('over', verdict === 'over') }) }
  remove() { this.e.remove() }
}
/** in words, for the big screen and the phone alike; -1 is all the way left */
export const bent = (k: number) => { const a = Math.abs(k), s = k < 0 ? 'left' : 'right'; return a < .04 ? 'Straight' : a < .35 ? `A bit ${s}` : a < .8 ? `Curved ${s}` : `Big curve ${s}` }
/** How far the wrist turned, and what that did: nothing in the middle part, full at either end. Bowling and golf share it. */
export class Curl {
  readonly e = document.createElement('div'); private i: HTMLElement; private b: HTMLElement; private was = ''
  constructor() { this.e.className = 'curl'; this.e.innerHTML = '<p>Wrist</p><div><i></i></div><b></b>'; this.e.style.setProperty('--q', QUIET / FULL * 50 + '%'); this.i = this.e.querySelector('i')!; this.b = this.e.querySelector('b')!; document.getElementById('stage')!.append(this.e) }
  /** k: how far it curves, -1 left to 1 right, or null to put it away. left and bottom are parts of the whole screen; n is how many views there are */
  set(k: number | null, deg = 0, left = 0, bottom = 0, color = '', n = 1) {
    const w = k === null ? '' : [k.toFixed(2), deg, left, bottom, color, n].join(); if (w === this.was) return; this.was = w; this.e.classList.toggle('on', k !== null); if (k === null) return
    Object.assign(this.e.style, { left: left * 100 + '%', bottom: bottom * 100 + '%' }); this.e.style.setProperty('--c', color); this.e.dataset.n = String(n); this.i.style.left = 50 + clamp(deg / FULL, -1, 1) * 46 + '%'; this.b.textContent = bent(k)
  }
  remove() { this.e.remove() }
}
