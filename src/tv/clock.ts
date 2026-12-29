/** Times every frame: how long the page worked on it, how long the graphics did, and how often the screen can show a new picture. */
import type { Frame } from './level'

const TIME = 0x88BF, DISJOINT = 0x8FBB
const at = (a: number[], k: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))]

export class Clock {
  /** ms between two pictures of the screen */ sync = 16.67
  /** ms: the page's own work, all of the browser's work with it, and the graphics */ js = 0; all = 0; gpu: number | null = null
  /** where the graphics time comes from: the driver's own timer, waiting for it to say it's done, or nowhere */ how: 'timer' | 'fence' | '' = ''
  gl: WebGL2RenderingContext; private ext: any; private last = 0; private start = 0; private calls: number[] = []; private prev = 0; private open: WebGLQuery | null = null; private asked: WebGLQuery[] = []; private n = 0; private full = 0; private zero = 0; private fresh: number | null = null; private fence: WebGLSync | null = null; private bell = new MessageChannel(); /** ms since the frame before */ gap = 0; /** ms of copying the picture that js doesn't count */ more = 0
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.how = this.ext ? 'timer' : typeof gl.fenceSync === 'function' ? 'fence' : ''
    this.bell.port1.onmessage = () => { const a = performance.now() - this.start; this.all = a > this.js * 2.2 + 6 ? this.js * 1.4 : a } // rings once the browser has laid out and painted. Much longer than that and it was only waiting for the graphics
  }
  /** called every time the screen is ready. aim: ms a frame should take. False when this one is to be left out. */
  due(t: number, aim: number): boolean {
    const d = t - this.prev; this.prev = t; if (d > 2 && d < 200) this.calls.push(d); if (this.calls.length >= 40) this.beat()
    if (this.last && t - this.last < aim - this.sync * .5) return false
    this.gap = this.last ? t - this.last : 0; this.last = t; this.start = performance.now(); return true
  }
  /** The screen's own beat: the shortest wait that comes often. A longer one is believed only when they're all alike and nobody is busy, or a machine that can't keep up would look like a slow screen.
   *  A busy one can still tell a screen of 50 or 24 a second from one of 60, as it waits a whole number of beats: 40 ms is never two and a half. */
  private beat() {
    const lo = at(this.calls, .1), near = this.calls.filter(d => d < lo * 1.6), b = near.reduce((n, d) => n + d, 0) / near.length, often = near.length / this.calls.length, idle = Math.max(this.js + this.more, this.gpu ?? 0) < b * .5, alike = at(near, .9) - at(near, .1) < b * .34 /* two beats now and three then is a busy machine, not a slow screen */, k = b / this.sync, odd = Math.abs(k - Math.round(k)) > .15; this.calls = []
    if (b < this.sync * .97 ? often > .25 : often > .85 && (idle || odd && alike)) this.sync = Math.min(42, Math.max(4, k > 1 && odd && !idle ? b / Math.floor(k + .25) : b))
  }
  /** a new context, or the old one back: nothing asked of the one before gets an answer */
  renew(gl = this.gl) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.how = this.ext ? 'timer' : typeof gl.fenceSync === 'function' ? 'fence' : ''; this.open = this.fence = this.gpu = this.fresh = null; this.asked = []; this.zero = 0 }
  /** drawing broke off half way */
  stop() { if (this.open) { this.gl.endQuery(TIME); this.gl.deleteQuery(this.open); this.open = null } }

  begin() {
    const { gl, ext } = this; this.n++; if (this.how === 'timer') {
      while (this.asked.length && gl.getQueryParameter(this.asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.asked.shift()!, ns = gl.getQueryParameter(q, gl.QUERY_RESULT); gl.deleteQuery(q); if (gl.getParameter(DISJOINT)) continue; if (!ns) { if (++this.zero > 20) this.how = 'fence' /* it's there, but it doesn't work */; continue } this.zero = 0; this.gpu = this.fresh = ns / 1e6 }
      if (this.asked.length < 4) this.full = this.n; else if (this.n - this.full > 200) { this.how = 'fence'; this.asked = [] } // it never answers
      if (this.n % 3 === 0 && this.asked.length < 4) { this.open = gl.createQuery(); if (this.open) gl.beginQuery(ext && TIME, this.open) }
    }
  }
  /** got: ms it already waited for the graphics to be done, if it did */
  end(got = 0) {
    const gl = this.gl; if (got && this.how === 'fence') this.gpu = this.fresh = got; if (this.open) { gl.endQuery(TIME); this.asked.push(this.open); this.open = null }
    else if (!got && this.how === 'fence' && this.n % 6 === 0 && !this.fence) { this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const t0 = performance.now(); let k = 0; const mine = this.fence, look = () => { const f = this.fence; if (!f || f !== mine) return; if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED || ++k > 60) { gl.deleteSync(f); this.fence = null; if (k <= 60) this.gpu = this.fresh = Math.max(.1, performance.now() - t0 - .5) } else setTimeout(look, 1) }; setTimeout(look, 1) }
    this.js = performance.now() - this.start; this.bell.port2.postMessage(0)
  }
  /** the frame before this one, all of it known by now */
  frame(): Frame { const gpu = this.fresh; this.fresh = null; return { gap: this.gap, busy: this.all, gpu, rough: this.how === 'fence' } }
}
