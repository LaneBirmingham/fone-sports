// Swing check: ten called swings and two "don't swing" stretches, counted per phone.
export type Row = { caught: number; extra: number; errs: number[]; delays: number[]; calm: number }
type Step = { t: number; text: string; sub: string; kind: 'wait' | 'count' | 'swing' | 'calm' | 'end' }
export class SwingCheck {
  steps: Step[] = []; calls: number[] = []; rows = new Map<string, Row & { got: Set<number> }>(); i = -1; done = false; private calm: [number, number][] = []
  constructor(t: number, private onStep: (s: Step) => void, readonly swings = 10, calmMs = 9000) {
    let at = t + 400; const S = this.steps, add = (text: string, sub: string, kind: Step['kind'], ms: number) => { S.push({ t: at, text, sub, kind }); at += ms }
    add('Swing on the word', 'Hold the screen, one forehand each time', 'wait', 2600)
    for (let k = 0; k < swings; k++) {
      for (const n of ['3', '2', '1']) add(n, `Swing ${k + 1} of ${swings}`, 'count', 560)
      this.calls.push(at); add('Swing', `Swing ${k + 1} of ${swings}`, 'swing', 900 + (k * 337) % 500)
      if (k === Math.floor(swings / 2) - 1 || k === swings - 1) { const w = k === swings - 1; this.calm.push([at + 900, at + 900 + calmMs]); add(w ? 'Lift it and look at it' : 'Walk around', 'Keep holding the screen, but don’t swing', 'calm', calmMs + 900) }
    }
    add('', '', 'end', 0)
  }
  row(id: string) { let r = this.rows.get(id); if (!r) this.rows.set(id, r = { caught: 0, extra: 0, calm: 0, errs: [], delays: [], got: new Set() }); return r }
  tick(t: number) { while (this.i + 1 < this.steps.length && t >= this.steps[this.i + 1].t) { const s = this.steps[++this.i]; if (s.kind === 'end') this.done = true; this.onStep(s) } }
  /** T: when the arm was at full speed, on the TV clock */
  swing(id: string, T: number, delay: number) {
    if (this.done) return
    const r = this.row(id); r.delays.push(delay)
    const k = this.calls.findIndex(c => Math.abs(T - c) < 750)
    if (k >= 0 && !r.got.has(k)) { r.got.add(k); r.caught++; r.errs.push(T - this.calls[k]) }
    else if (this.calm.some(([a, b]) => T > a && T < b)) r.calm++; else r.extra++
  }
}
