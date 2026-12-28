/** Times every frame: how long the page worked on it, how long the graphics did, and how often the screen can show a new picture. */
import type { Frame } from './level'

const TIME = 0x88BF, DISJOINT = 0x8FBB
const at = (a: number[], k: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))]

export class Clock {
  /** ms between two pictures of the screen */ sync = 16.67
  /** ms: the page's own work, all of the browser's work with it, and the graphics */ js = 0; all = 0; gpu: number | null = null
  /** where the graphics time comes from: the driver's own timer, waiting for it to say it's done, or nowhere */ how: 'timer' | 'fence' | '' = ''
  gl: WebGL2RenderingContext; private ext: any; private last = 0; private start = 0; private calls: number[] = []; private prev = 0; private open: WebGLQuery | null = null; private asked: WebGLQuery[] = []; private n = 0; private zero = 0; private fresh: number | null = null; private fence: WebGLSync | null = null; private bell = new MessageChannel(); /** ms since the frame before */ gap = 0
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
  /** The screen's own beat: the shortest wait seen. A longer one is believed only when it is dead even and nobody is busy, or a machine that can't keep up would look like a slow screen. */
  private beat() { const lo = at(this.calls, .1), hi = at(this.calls, .9), idle = Math.max(this.js, this.gpu ?? 0) < lo * .5; this.calls = []; if (lo < this.sync * .97 || idle && hi / lo < 1.1) this.sync = Math.min(42, Math.max(4, lo)) }

  begin() {
    const { gl, ext } = this; this.n++; if (this.how === 'timer') {
      while (this.asked.length && gl.getQueryParameter(this.asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.asked.shift()!, ns = gl.getQueryParameter(q, gl.QUERY_RESULT); gl.deleteQuery(q); if (gl.getParameter(DISJOINT)) continue; if (!ns) { if (++this.zero > 20) this.how = 'fence' /* it's there, but it doesn't work */; continue } this.zero = 0; this.gpu = this.fresh = ns / 1e6 }
      if (this.n % 3 === 0 && this.asked.length < 4) { this.open = gl.createQuery(); if (this.open) gl.beginQuery(ext && TIME, this.open) }
    }
  }
  end() {
    const gl = this.gl; if (this.open) { gl.endQuery(TIME); this.asked.push(this.open); this.open = null }
    else if (this.how === 'fence' && this.n % 6 === 0 && !this.fence) { this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const t0 = performance.now(); let k = 0; const look = () => { const f = this.fence; if (!f) return; if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED || ++k > 60) { gl.deleteSync(f); this.fence = null; if (k <= 60) this.gpu = this.fresh = Math.max(.1, performance.now() - t0 - .5) } else setTimeout(look, 1) }; setTimeout(look, 1) }
    this.js = performance.now() - this.start; this.bell.port2.postMessage(0)
  }
  /** the frame before this one, all of it known by now */
  frame(): Frame { const gpu = this.fresh; this.fresh = null; return { gap: this.gap, busy: this.all, gpu } }
}
