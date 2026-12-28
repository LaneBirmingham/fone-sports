/** Arrows move a highlight over whatever buttons are showing and Enter presses it, because a TV remote has nothing else. */
export class Keys {
  private home: () => HTMLElement | null; private stir: () => void; private at: HTMLElement | null = null
  /** home: where the highlight starts, if it should be there without asking */
  constructor(home: () => HTMLElement | null, stir: () => void) { this.home = home; this.stir = stir; addEventListener('focusin', e => { const b = (e.target as Element).closest?.<HTMLElement>('button'); if (b && this.all().includes(b)) this.set(b) }) }
  private all() { const off = document.querySelector('#off:not([hidden])'); return [...(off ?? document).querySelectorAll<HTMLElement>(off ? 'button' : '#pick button, #end button, #hold button, nav button, #wake')].filter(b => b.getClientRects().length) }
  private set(b: HTMLElement | null) { if (b === this.at) return; this.at?.classList.remove('sel'); this.at = b; b?.classList.add('sel') }
  /** the highlighted button may have gone, or a new screen has its own */
  rest(none = false) { if (none) this.set(null); else if (!this.at || !this.all().includes(this.at)) this.set(this.home()) }
  /** the bottom row has faded out, so nothing there should be waiting for Enter */
  idle() { if (this.at?.closest('nav')) this.set(this.home()) }
  /** true if the key was for us */
  key(k: string) {
    const d = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, number[]>)[k]; if (k === 'enter') { this.rest(); this.at?.click(); return !!this.at } if (!d) return false
    this.stir(); const was = this.at; this.rest(); const all = this.all(); if (!this.at || !was) { this.set(this.at ?? all[0] ?? null); return true }
    const mid = (b: HTMLElement) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, [x, y] = mid(this.at); let best: HTMLElement | null = null, least = 1e9
    for (const b of all) { const [a, c] = mid(b), on = (a - x) * d[0] + (c - y) * d[1], off = Math.abs((a - x) * d[1] + (c - y) * d[0]), cost = on + off * (d[0] ? 6 : .6); if (b !== this.at && on > 5 && cost < least) { least = cost; best = b } }
    if (best) this.set(best); return true
  }
}
