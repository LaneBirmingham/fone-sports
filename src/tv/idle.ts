import type { Todo } from './sport'
type Q = number[]
/** A phone put down in the middle of its go would hold everyone up. Never for someone holding it and thinking: a hand always trembles a little, a table doesn't. */
export const ASK = 20000, PLAY = 40000
const TILT = 2 * Math.PI / 360 // two degrees from how it lay. Two real phones stayed within that for up to 30 s in somebody's hand, so the phone also says when it trembles
export class Idle {
  private pose = new Map<string, Q>(); private stirT = new Map<string, number>(); private from = new Map<string, number>(); private busy = new Map<string, number>(); /** their go plays itself, until it's someone else's or they stir */ passed: string | null = null; /** who everyone is waiting for */ on: string | null = null
  /** a touch, or a button */
  stir(phone: string, t: number) { this.stirT.set(phone, t) }
  moved(phone: string, q: Q, t: number) { const p = this.pose.get(phone); if (!p || Math.min(Math.hypot(...p.map((v, i) => v - q[i])), Math.hypot(...p.map((v, i) => v + q[i]))) > TILT) { this.pose.set(phone, q); this.stirT.set(phone, t) } }
  /** todo: whose go it is. here: the players whose phones are awake */
  tick(todo: Todo[], here: { id: string; phone: string }[], t: number) {
    const phone = (id: string) => here.find(p => p.id === id)?.phone, go = todo.filter(d => phone(d.id)), since = (id: string) => Math.max(this.from.get(id) ?? t, this.stirT.get(phone(id)!) ?? 0); this.on = null
    for (const id of [...this.from.keys()]) if (!go.some(d => d.id === id)) this.from.delete(id)
    for (const d of go) { if (!this.from.has(d.id)) this.from.set(d.id, t); if (t - since(d.id) < ASK) this.busy.set(phone(d.id)!, t) }
    if (this.passed) { const p = phone(this.passed); if (!p || (this.stirT.get(p) ?? 0) > this.passT || go.length && !go.some(d => d.id === this.passed)) this.passed = null; else return }
    for (const d of go) { // when everyone has a lane of their own, only the last one holds anything up
      const mine = phone(d.id)!, others = [...new Set(here.map(p => p.phone))].filter(p => p !== mine); if (!others.length) return
      const still = t - Math.max(since(d.id), ...others.map(p => this.busy.get(p) ?? 0)); if (still > PLAY) { this.on = d.id; this.pass(t); return } if (still > ASK) { this.on = d.id; return }
    }
  }
  private passT = 0
  pass(t: number) { this.passed = this.on; this.on = null; this.passT = t }
}
