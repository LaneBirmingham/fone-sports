import { now } from '../link'
import type { Todo } from './sport'
const QUIET = 4000 // three times that for someone waiting for a ball: there's always a bit between them
/** What to do with your hands, on the big screen: there until it has come off once, and after that only when nothing has happened for a while, longer each time it comes off. */
export class Hints {
  private learnt = new Map<string, number>(); private asked = new Map<string, { k: string; from: number; done?: boolean }>(); private t0 = new Map<string, number>()
  /** a go that came off */
  got(id: string) { const a = this.asked.get(id); if (!a) return; this.t0.set(id, now()); if (!a.done) { a.done = true; this.learnt.set(id + a.k, (this.learnt.get(id + a.k) ?? 0) + 1) } }
  /** the ones to say now. touched: when that phone last did anything */
  due(todo: Todo[], t: number, touched: (id: string) => number) {
    for (const id of this.asked.keys()) if (!todo.some(d => d.id === id)) this.asked.get(id)!.from = 0 // nothing to do for now, but it's still what they last did
    return todo.filter(d => { let a = this.asked.get(d.id); if (!a || a.k !== d.k || !a.from) this.asked.set(d.id, a = { k: d.k, from: t }); const n = this.learnt.get(d.id + d.k) ?? 0, quiet = QUIET * Math.min(5, 1 + n); return d.now || !n || (d.soft ? t - Math.max(this.t0.get(d.id) ?? 0, touched(d.id)) > quiet * 3 : t - Math.max(a.from, touched(d.id)) > quiet) })
  }
}
