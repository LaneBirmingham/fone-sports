/** What this machine makes of the game: ?fps shows it in a corner, and it goes into the recording now and then so a TV can be read afterwards. */
import type { Stage } from './stage'

const token = (s: string) => ['Chrome', 'CrKey', 'Firefox', 'Version'].map(k => s.match(new RegExp(k + '/[\\d.]+'))?.[0]).filter(Boolean).join(' ')
export class Readout {
  private e: HTMLElement | null = null; private gaps: number[] = []; private last = 0; private shown = 0; private told = 0; private began = performance.now(); private gpu: string; private note = 'start'; private doing = ''
  constructor(private s: Stage, show: boolean, private rec: (o: any) => void) {
    const gl = s.clock.gl, x = gl.getExtension('WEBGL_debug_renderer_info'); this.gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).slice(0, 120)
    if (show) { this.e = document.createElement('pre'); this.e.id = 'fps'; document.body.append(this.e) } s.changed = why => { this.note = why; this.tell() }
  }
  /** every frame drawn. doing: which screen or game is on */
  frame(t: number, doing: string) {
    this.doing = doing; if (this.last) this.gaps.push(t - this.last); this.last = t; if (this.gaps.length > 4000) this.gaps.shift()
    if (this.e && t - this.shown > 500) { this.shown = t; const f = this.facts(), v = `${f.fps} fps  worst 1%: ${f.slow} ms  worst: ${f.worst} ms\nprocessor ${f.js} ms, with the page ${f.busy} ms\ngraphics ${f.gpu === null ? 'not known' : f.gpu + ' ms' + (f.how === 'fence' ? ' or less' : '')}\npicture ${f.size} on ${f.screen}, ${f.views} view${f.views > 1 ? 's' : ''}\nshown ${f.show === 'copy' ? `by copying, ${f.fetched ? `${f.fetched} beat${f.fetched > 1 ? 's' : ''} later` : 'at once'}: fetch ${f.fetch} ms, put ${f.put} ms\nseen ${f.late} ms late, which is taken off every swing` : f.show === 'mixed' ? 'mixed into the page' : 'by the browser'}${f.shown ? ` (${f.shown})` : ''}\nlevel ${f.level}, every ${f.every} ms: ${this.note}${f.limit ? `\nheld back by the ${f.limit}` : ''}\n${this.gpu}\n${f.browser}`; if (this.e.textContent !== v) this.e.textContent = v }
    if (t - this.told > (this.told ? 60000 : 20000)) this.tell()
  }
  private facts() {
    const S = this.s, C = S.clock, L = S.level, g = this.gaps.slice(-300), s = [...g].sort((a, b) => a - b), r = (n: number, k = 1) => Math.round(n * 10 ** k) / 10 ** k, sum = g.reduce((a, b) => a + b, 0), c = C.gl.canvas as HTMLCanvasElement
    return { fps: sum ? r(g.length / sum * 1000) : 0, slow: r(s[Math.floor(s.length * .99)] ?? 0, 0), worst: r(s[s.length - 1] ?? 0, 0), js: r(C.js), busy: r(C.all), gpu: C.gpu === null ? null : r(C.gpu), how: C.how, show: S.show.way, shown: S.show.why, ...S.show.copy ? { fetched: S.show.wait, fetch: r(S.show.facts.fetch), put: r(S.show.facts.put), copy: r(S.show.facts.fetch + S.show.facts.put), delay: r(S.show.facts.delay), late: r(S.show.late) } : {}, size: `${c.width}×${c.height}`, screen: `${innerWidth}×${innerHeight} ×${r(devicePixelRatio, 2)}`, views: S.views.length, level: L.step.name, every: r(L.aim(C.sync)), beat: r(C.sync), ready: [S.took.build, S.took.warm, S.took.stop].map(v => r(v, 0)), limit: L.limit, browser: token(navigator.userAgent) }
  }
  private tell() { this.told = performance.now(); if (!this.gaps.length) return; this.rec({ perf: { ...this.facts(), why: this.note, doing: this.doing, up: Math.round((this.told - this.began) / 1000), gl: this.gpu, cores: navigator.hardwareConcurrency } }) }
}
