// Stand-ins for what a TV's browser may be too old to have: Chrome 90 is the oldest that plays. Anything newer leaves these alone.
for (const C of [Array, String, Object.getPrototypeOf(Int8Array)]) if (!C.prototype.at) Object.defineProperty(C.prototype, 'at', { value(this: ArrayLike<unknown>, i: number) { return this[i < 0 ? this.length + i : i] }, writable: true, configurable: true })
const P = CanvasRenderingContext2D.prototype
if (!P.roundRect) P.roundRect = function (x, y, w, h, r) { const q = +(Array.isArray(r) ? r[0] : r ?? 0); this.moveTo(x + q, y); this.arcTo(x + w, y, x + w, y + h, q); this.arcTo(x + w, y + h, x, y + h, q); this.arcTo(x, y + h, x, y, q); this.arcTo(x, y, x + w, y, q); this.closePath() }
