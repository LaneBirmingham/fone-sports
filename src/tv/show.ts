/**
 * How the picture gets from the graphics to the screen. ?show= settles it by hand.
 * direct  the browser sees to it: any computer.
 * mixed   it may not hand the canvas to the TV as a layer of its own but has to mix it into the page, which is what a Chromecast needs. A page can't see that the other way fails, so with ?cast it's always at least this.
 * copy    nothing the graphics make ever shows (a SHIELD as a Cast receiver). There the pixels are fetched back and put into a canvas kept in ordinary memory. The page notices that by itself.
 */
import { CAST, SOFT } from './fx'

export type Way = 'direct' | 'mixed' | 'copy'
/** What keeps the canvas in the page, exactly as it was seen to work: either will do, and opacity should cost the graphics less, as it needs no picture in between. */
const MIX = { opacity: 'opacity: .99; will-change: transform, opacity; transform: translateZ(0)', filter: 'filter: brightness(1.01)' }.opacity
/** ms: fetching 540 lines takes this long, and it's no way to play */ const TOO_SLOW = 45
const said = new URLSearchParams(location.search).get('show'), asked = said === 'copy' || said === 'mixed' || said === 'direct' ? said : null, TV = CAST || /TV|CrKey/.test(navigator.userAgent), PACK = 0x88EB, N = 32
/** the middle of the last few times, without making anything new each frame */
class Mid { private a = new Float32Array(N); private s = new Float32Array(N); private n = 0; private old = 0; add(v: number) { this.a[this.n++ % N] = v } clear() { this.old = this.v; this.n = 0 } get v() { const k = Math.min(this.n, N); if (k < 8 && this.old || !k) return this.old; const s = this.s.subarray(0, k); s.set(this.a.subarray(0, k)); s.sort(); return s[k >> 1] } }
/** one picture on its way: how big, how large on the page, at which beat it was asked for and when that beat was */
type Slot = { b: WebGLBuffer; size: number; w: number; h: number; W: number; H: number; n: number; at: number; f: WebGLSync | null }

const G = [0, 179, 51], B = [26, 77, 230], like = (p: ArrayLike<number>, i: number, c: number[]) => c.every((v, k) => Math.abs(p[i + k] - v) < 45)
/** Does what the graphics draw come out of their canvas? Two halves are cleared, green and blue, looked at where they are and again after drawImage. Null when it can't be told: some browsers guard a canvas and give nothing true back. */
export function comesOut(gl: WebGL2RenderingContext): boolean | null {
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, w = W >> 1, box = gl.getParameter(gl.SCISSOR_BOX), was = gl.getParameter(gl.COLOR_CLEAR_VALUE), on = gl.isEnabled(gl.SCISSOR_TEST), p = new Uint8Array(4), q = new Uint8Array(4); if (w < 8 || gl.isContextLost()) return null
  gl.enable(gl.SCISSOR_TEST); for (const [x, c] of [[0, G], [w, B]] as const) { gl.scissor(x, 0, W - w, H); gl.clearColor(c[0] / 255, c[1] / 255, c[2] / 255, 1); gl.clear(gl.COLOR_BUFFER_BIT) }
  gl.readPixels(w >> 1, H >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); gl.readPixels(w + (w >> 1), H >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, q)
  const c = document.createElement('canvas'); c.width = 16; c.height = 8; const x = c.getContext('2d', SOFT)!, both = () => { const d = x.getImageData(0, 0, 16, 8).data, l = (4 * 16 + 3) * 4, r = (4 * 16 + 12) * 4; return { d, l, r, good: like(d, l, G) && like(d, r, B) } }
  x.fillStyle = `rgb(${G})`; x.fillRect(0, 0, 8, 8); x.fillStyle = `rgb(${B})`; x.fillRect(8, 0, 8, 8); const plain = both().good; x.clearRect(0, 0, 16, 8); x.drawImage(gl.canvas as HTMLCanvasElement, 0, 0, 16, 8); const o = both()
  gl.scissor(box[0], box[1], box[2], box[3]); gl.clearColor(was[0], was[1], was[2], was[3]); if (!on) gl.disable(gl.SCISSOR_TEST)
  return !plain || !like(p, 0, G) || !like(q, 0, B) ? null : o.good ? true : [0, 1, 2, 3].every(k => Math.abs(o.d[o.l + k] - o.d[o.r + k]) < 9) ? false : null
}

export class Show {
  way: Way = 'direct'; /** how it was settled */ why = ''
  /** Which beat of the screen a picture is fetched at: 0 right after it was drawn, waiting for the graphics; 1 or 2 at one of the next, when they're about done. Always the same one, so the pace stays even. */ wait = 1
  /** ms later than the rules' clock that the picture is seen, because of all this */ late = 0; /** ms: the page's time for the last picture, and what of it went by since the last frame without being part of one */ cost = 0; aside = 0
  private gl!: WebGL2RenderingContext; private c!: HTMLCanvasElement; private out = document.createElement('canvas'); private x: CanvasRenderingContext2D | null = null; private im: ImageData | null = null; private u = new Uint8Array(0); private q: Slot[] = []; private free: Slot[] = []; private n = 0; private W = 0; private H = 0; private got = new Mid(); private put = new Mid(); private lag = new Mid(); private ask = 0; private shown = 0; private tried = 0
  constructor(private el: HTMLElement) { this.out.id = 'copy' }
  /** a canvas to draw on, before anything was drawn. The first one is tried out. */
  use(gl: WebGL2RenderingContext) {
    if (this.c) this.c.remove(); this.gl = gl; this.c = gl.canvas as HTMLCanvasElement; this.q = []; this.free = []
    if (!this.why) { const none = !asked && [0, 1, 2].every(() => comesOut(gl) === false) /* a good one is only asked once */; this.way = asked ?? (none ? 'copy' : CAST ? 'mixed' : 'direct'); this.why = asked ? 'asked for' : none ? 'nothing came out' : '' }
    this.place()
  }
  get copy() { return this.way === 'copy' }
  /** Once it's as large as it will be, before the first picture: is fetching it quick enough to play? */
  settle() {
    if (!this.copy || asked) return; const gl = this.gl, w = Math.min(960, gl.drawingBufferWidth), h = Math.min(540, gl.drawingBufferHeight), u = new Uint8Array(w * h * 4); let best = Infinity
    for (let i = 0; i < 4; i++) { gl.clear(gl.COLOR_BUFFER_BIT); const t = performance.now(); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, u); best = Math.min(best, performance.now() - t) } if (best > TOO_SLOW) { this.way = 'mixed'; this.why = `fetching takes ${Math.round(best)} ms`; this.tried = 9; this.place() }
  }
  private place() { if (this.copy) { this.x ??= this.out.getContext('2d', { ...SOFT, alpha: false }); this.c.remove(); this.el.append(this.out) } else { this.out.remove(); if (this.way === 'mixed') this.c.style.cssText += ';' + MIX; else for (const k of ['opacity', 'will-change', 'transform', 'filter']) this.c.style.removeProperty(k); this.el.append(this.c); this.late = this.cost = this.aside = 0; this.q = []; this.free = [] } }
  /** The context came back: what was made with the old one is gone. */
  renew() { this.q = []; this.free = [] }
  /** Right after drawing, now and then: a TV is asked again with a real picture, and an ordinary computer that seemed to need this gets to show it doesn't. True if that changed something. */
  again(): boolean {
    if (asked || this.tried > 3 || !TV && !this.copy) return false; this.tried++; const c = document.createElement('canvas'); c.width = 48; c.height = 27; const x = c.getContext('2d', SOFT)!; x.drawImage(this.c, 0, 0, 48, 27)
    const d = new Uint32Array(x.getImageData(0, 0, 48, 27).data.buffer), blank = d.every(v => v === d[0]); if (blank === this.copy || !blank && TV) return false; this.way = blank ? 'copy' : 'direct'; this.why = blank ? 'nothing came out' : 'it does come out'; this.place(); this.settle(); return true
  }
  /** something has been put up, or needn't be */
  get up() { return !this.copy || this.shown > 0 }
  /** how large the picture is on the page. A copied one changes when the first picture of that size does. */
  size(W: number, H: number) { this.W = W; this.H = H }

  /** Every time the screen is ready, before anything is drawn: the picture whose turn it is goes up. */
  beat() {
    this.n++; if (!this.copy || !this.q.length) return; const t = performance.now(); let p: Slot | null = null
    while (this.q.length && this.n - this.q[0].n >= this.wait) { if (p) this.drop(p) /* a newer one is ready too */; p = this.q.shift()! } if (!p) return
    const gl = this.gl; if (p.f) gl.getSyncParameter(p.f, gl.SYNC_STATUS) /* once it has been heard that they're done, fetching is quick */; this.room(p.w, p.h); gl.bindBuffer(PACK, p.b); gl.getBufferSubData(PACK, 0, this.u); gl.bindBuffer(PACK, null); const a = performance.now() - t; this.drop(p); this.raise(p.w, p.h, p.W, p.H, p.at, a); const e = performance.now() - t; this.aside += e; this.cost = e + this.ask
  }
  /** Right after drawing. at: when this beat of the screen was. sync: ms from one to the next. Says how long it waited for the graphics, if it did. */
  take(at: number, sync: number): number {
    if (!this.copy) return 0; const gl = this.gl, t = performance.now(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; this.sync = sync
    if (!this.wait) { while (this.q.length) this.drop(this.q.pop()!); this.room(w, h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, this.u); const a = performance.now() - t; this.raise(w, h, this.W, this.H, at, a); this.cost = performance.now() - t; this.ask = 0; return a }
    const s = this.free.pop() ?? (this.q.length > 3 ? this.q.shift()! : { b: gl.createBuffer()!, size: 0, w: 0, h: 0, W: 0, H: 0, n: 0, at: 0, f: null }); s.w = w; s.h = h; s.W = this.W; s.H = this.H; s.n = this.n; s.at = at
    gl.bindBuffer(PACK, s.b); if (s.size !== w * h * 4) gl.bufferData(PACK, s.size = w * h * 4, gl.STREAM_READ); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(PACK, null); if (s.f) gl.deleteSync(s.f); s.f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); this.q.push(s); this.ask = performance.now() - t; return 0
  }
  private sync = 16.67
  private drop(s: Slot) { if (s.f) { this.gl.deleteSync(s.f); s.f = null } this.free.push(s) }
  private room(w: number, h: number) { if (this.im?.width === w && this.im.height === h) return; this.im = new ImageData(w, h); this.u = new Uint8Array(this.im.data.buffer) }
  /** The graphics count lines from the bottom, so it lies upside down in its canvas, and the page's style turns it over at no cost. */
  private raise(w: number, h: number, W: number, H: number, at: number, got: number) {
    const t = performance.now(), c = this.out, s = c.style; if (c.width !== w || c.height !== h) { c.width = w; c.height = h } if (this.w !== W || this.h !== H) { this.w = W; this.h = H; s.width = W + 'px'; s.height = H + 'px' }
    this.x!.putImageData(this.im!, 0, 0); const e = performance.now(); this.got.add(got); this.put.add(e - t); this.lag.add(e - at)
    // One that is up before the next beat is seen no later than any other.
    if (++this.shown % N === 0) this.late = Math.max(0, Math.ceil(this.lag.v / this.sync - .15) - 1) * this.sync
  }
  private w = 0; private h = 0
  /** it's fetched at another beat from now on */
  pace(wait: number) { if (wait === this.wait) return; this.wait = wait; for (const m of [this.got, this.put, this.lag]) m.clear(); this.shown = 0; this.late = wait * this.sync }
  /** ms: fetching it, with any waiting, putting it up, and from the beat it was drawn at until it's up */
  get facts() { return { fetch: this.got.v, put: this.put.v, delay: this.lag.v } }
}
