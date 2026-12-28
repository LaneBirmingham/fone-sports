import type { Todo } from './sport'
type Q = number[]
/** A phone put down in the middle of its go would hold everyone up. Never for someone holding it and thinking: a hand always wanders a little, a table doesn't. */
export const ASK = 20000, PLAY = 40000
const TILT = Math.cos(1 * Math.PI / 180) // two degrees apart. In 5 s the steadiest hand we have a recording of moved 2.6
export class Idle {
  private pose = new Map<string, Q>(); private stirT = new Map<string, number>(); private from = new Map<string, number>(); private busy = new Map<string, number>(); /** their go plays itself, until it's someone else's or they stir */ passed: string | null = null; /** who everyone is waiting for */ on: string | null = null
  /** a touch, or a button */
  stir(phone: string, t: number) { this.stirT.set(phone, t) }
  moved(phone: string, q: Q, t: number) { const p = this.pose.get(phone); if (!p || Math.abs(p.reduce((a, v, i) => a + v * q[i], 0)) < TILT) { this.pose.set(phone, q); this.stirT.set(phone, t) } }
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
