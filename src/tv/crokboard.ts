// The board, up on milk crates on the lawn. The rules work in inches with the middle at 0, 0; at() says where that is in the yard.
import * as T from 'three'
import { Batch, box, cyl, sph, type P3 } from './build'
import { Blobs, joined } from './yardfx'
import { CAST, LOW, SOFT } from './fx'
import { DISC, EDGE, HOLE, IN10, IN15, LINE, PEG, PEGS, RIM } from '../sports/crokinole-rules'

export const K = .058, TOP = .64, CZ = -1.5, SEAT = 1.48, SIT = .36, THICK = .026, SHELF = 15.98
/** the board, for the arms of whoever's sitting at it */ export const TABLE = { x: 0, z: CZ, r: 17.05 * K, top: TOP + .026, low: TOP - .08 }
export const at = (x: number, z: number, y = 0): P3 => [x * K, TOP + y, z * K + CZ]
/** a spot out from the middle: a goes round from the first seat, r is in metres */
export const round = (a: number, r: number, y = 0): P3 => [Math.sin(a) * r, y, Math.cos(a) * r + CZ]
const CRATE = ['#2f6fb0', '#d5482f', '#2f8a56', '#e2a21f']

/** painted by hand, one wet weekend */
function face() {
  const S = CAST || LOW ? 1024 : 1536, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', SOFT)!, u = S / 2 / EDGE, INK = '#3f2718'; x.translate(S / 2, S / 2)
  const disc = (r: number, f: string) => { x.fillStyle = f; x.beginPath(); x.arc(0, 0, r * u, 0, 7); x.fill() }; disc(EDGE + .3, '#b9773f'); disc(LINE, '#e5b06a'); disc(IN10, '#f1cd8e'); disc(IN15, '#fae6b8')
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; x.lineCap = 'round'; for (let i = 0; i < 300; i++) { const y = (rnd() - .5) * S, w = 1 + rnd() * 3; x.strokeStyle = rnd() > .5 ? '#8a4f2210' : '#fff3d012'; x.lineWidth = w; x.beginPath(); const a = (rnd() - .5) * S; x.moveTo(a, y); x.bezierCurveTo(a + 150, y + (rnd() - .5) * 14, a + 320, y + (rnd() - .5) * 14, a + 300 + rnd() * 420, y + (rnd() - .5) * 10); x.stroke() }
  x.strokeStyle = INK; for (const [r, w] of [[LINE, .15], [IN10, .13], [IN15, .13]]) { x.lineWidth = w * u; x.beginPath(); x.arc(0, 0, r * u, 0, 7); x.stroke() } x.lineWidth = .13 * u; for (let i = 0; i < 4; i++) { const a = (i + .5) * Math.PI / 2; x.beginPath(); x.moveTo(Math.sin(a) * IN10 * u, Math.cos(a) * IN10 * u); x.lineTo(Math.sin(a) * LINE * u, Math.cos(a) * LINE * u); x.stroke() }
  x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i < 4; i++) for (const [n, r, a, z, k] of [['5', 10, .48, 1.9, '#9a5426'], ['10', 6, .785, 1.9, '#b0672f'], ['15', 2.45, .785, 1.35, '#c07a3a']] as const) { x.save(); x.rotate(-(i * Math.PI / 2 + a)); x.translate(0, r * u); x.rotate(a * .5); x.font = `400 ${z * u}px Shrikhand, serif`; x.fillStyle = k; x.globalAlpha = .62; x.fillText(n, 0, 0); x.restore() }
  x.lineWidth = .2 * u; x.strokeStyle = '#c9402c'; x.beginPath(); x.arc(0, 0, (HOLE + .12) * u, 0, 7); x.stroke()
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t
}
function crate(b: Batch, w: number, h: number, c: string, p: P3, r = 0) { b.within(p, r, () => { b.add(box(w, h, w), c, [0, h / 2, 0]); const d = new T.Color(c).multiplyScalar(.55).getStyle(); for (let s = 0; s < 4; s++) b.within([0, 0, 0], s * Math.PI / 2, () => { for (const y of [.36, .68]) for (const x of [-.27, 0, .27]) b.add(box(w * .2, h * .17, .006), d, [x * w, h * y, w / 2 + .001]); b.add(box(w * 1.03, h * .09, .02), c, [0, h * .955, w / 2]) }) }) }

/** everything that never moves */
export function crokinoleSet(g: T.Group) {
  const b = new Batch(), ring = (pts: [number, number][], c: string, n = 72) => b.add(new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r * K, y)), n), c, [0, TOP, CZ]), R = RIM * K
  for (const [x, z, i] of [[-.24, -.24, 0], [.24, -.24, 1], [-.24, .24, 2], [.24, .24, 3]] as const) { crate(b, .44, .28, CRATE[(i + 2) % 4], [x, 0, z + CZ], (i - 1.5) * .05); crate(b, .44, .28, CRATE[i], [x, .28, z + CZ], (1.5 - i) * .06) }
  ring([[0, -.08], [RIM + 1.9, -.08], [RIM + 2.05, -.06], [RIM + 2.05, .012], [RIM + 1.9, .026], [RIM + .12, .026], [RIM, .014], [RIM, -.04]], '#7b4527'); ring([[RIM + .05, -.036], [EDGE - .1, -.036]], '#2f5a45'); ring([[EDGE, -.04], [EDGE, -.004], [EDGE - .06, 0]], '#8f5a30'); ring([[HOLE, 0], [HOLE - .02, -.034]], '#6b3d20', 28); ring([[HOLE, -.034], [0, -.034]], '#3a2014', 28)
  for (const [x, z] of PEGS) b.add(cyl(PEG * K, PEG * K, .05, 10), '#2b2226', at(x, z, .025)).add(sph(PEG * K * 1.25), '#e4572e', at(x, z, .052))
  for (let i = 0; i < 4; i++) { const p = round(i * Math.PI / 2, SEAT + .03); crate(b, .4, SIT, CRATE[(i + 1) % 4], p, i * Math.PI / 2 + .06 * (i - 1.5)) }
  // cold drinks, and something for afters
  b.within([1.5, 0, CZ + 1.3], .5, () => { b.add(box(.62, .36, .4), '#2f8a8f', [0, .2, 0]).add(box(.65, .1, .43), '#fff8ea', [0, .43, 0]); for (const x of [-.16, .05]) b.add(cyl(.045, .045, .15, 9), '#e4572e', [x, .55, 0]).add(cyl(.036, .036, .04, 9), '#dfe4e8', [x, .64, 0]) })
  g.add(b.mesh())
  const top = new T.Mesh(new T.RingGeometry(HOLE * K, EDGE * K, 72, 1).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: face(), roughness: .42 })); top.position.set(0, TOP + .0005, CZ); top.receiveShadow = true; g.add(top)
  const D = new Blobs(16); D.add(0, CZ, 1.15, 1.15, .8); D.add(0, CZ, .75, .75, .7); for (let i = 0; i < 4; i++) { const p = round(i * Math.PI / 2, SEAT + .03); D.add(p[0], p[2], .36, .36, .7) } D.add(1.5, CZ + 1.3, .5, .4, .7); D.flush(); g.add(D.mesh)
}

/** one wooden disc, in greys: each is tinted for its owner */
export function discShape() {
  const r = DISC * K, h = THICK, pts: [number, number, number][] = [[0, h * .9, 1.12], [r * .42, h * .9, 1.12], [r * .46, h * .82, .62], [r * .58, h * .82, .62], [r * .62, h, 1], [r * .9, h, 1], [r, h * .82, .92], [r, h * .2, .78], [r * .9, 0, .6]], g = new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])).reverse(), 26), y = g.attributes.position, a = new Float32Array(y.count * 3)
  for (let i = 0; i < y.count; i++) { const k = pts[pts.length - 1 - i % pts.length][2]; a.set([k, k, k], i * 3) } g.setAttribute('color', new T.BufferAttribute(a, 3)); return g
}

/** A hand on the board: the shooter's own body would only be in the way. The finger waits, bent, behind the disc. */
export class Hand {
  g = new T.Group(); private a = new T.Group(); private b = new T.Group(); private skin = new T.MeshLambertMaterial(); private shirt = new T.MeshLambertMaterial()
  constructor(scene: T.Scene) {
    const palm: T.BufferGeometry[] = [], sleeve: T.BufferGeometry[] = [], mesh = (g: T.BufferGeometry[], par: T.Object3D, m: T.Material = this.skin) => { const o = new T.Mesh(joined(g), m); o.castShadow = true; par.add(o) }
    const add = (g: T.BufferGeometry, p: P3, to = palm, r: P3 = [0, 0, 0]) => { const n = g.index ? g.toNonIndexed() : g; to.push(n.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...r)).setPosition(...p))) }, cap = (r: number, l: number) => new T.CapsuleGeometry(r, l, 4, 10).rotateX(Math.PI / 2).translate(0, 0, -l / 2)
    // forward is -z, and 0 is where the knuckle of the pointing finger is
    add(sph(1, 3).scale(.058, .036, .068), [.03, -.004, .062]); for (const [x, z, y] of [[.034, -.002, -.02], [.062, .01, -.022], [.084, .028, -.024]]) add(sph(.0205, 2).scale(1, 1.25, 1.35), [x, y, z]); add(cap(.0185, .05), [-.024, -.026, .05], palm, [-.35, -.25, 0]); add(cyl(.034, .044, .3, 12).rotateX(Math.PI / 2 - .32), [.034, .05, .25]); add(cyl(.07, .078, .3, 12).rotateX(Math.PI / 2 - .32), [.036, .132, .5], sleeve); add(cyl(.074, .074, .03, 12).rotateX(Math.PI / 2 - .32), [.035, .086, .36], sleeve); mesh(palm, this.g); mesh(sleeve, this.g, this.shirt)
    mesh([cap(.0185, .062)], this.a); this.b.position.z = -.062; mesh([cap(.0165, .048)], this.b); this.a.add(this.b); this.g.add(this.a); this.g.scale.setScalar(1.12); this.g.visible = false; this.g.userData.live = true; scene.add(this.g)
  }
  wear(skin: string, shirt: string) { this.skin.color.set(skin); this.shirt.color.set(shirt) }
  /** p is the middle of the disc, dir the way it will go. out: 0 bent, 1 flicked. back: how far the hand has pulled away. cock: drawn back a touch, ready to let go. */
  set(p: P3, dir: [number, number], out: number, back: number, cock = 0) {
    this.g.visible = true; const d = DISC * K + .062 + back * .3 + cock * .045; this.g.position.set(p[0] - dir[0] * d, p[1] + .099 + (1 - (1 - back) ** 4) * .12 + cock * .008, p[2] - dir[1] * d); this.g.rotation.set(0, Math.atan2(-dir[0], -dir[1]), 0); this.a.rotation.x = -(.38 - out * .22); this.b.rotation.x = -(1.75 - out * 1.62)
  }
  dispose(scene: T.Scene) { scene.remove(this.g); this.g.traverse(o => (o as T.Mesh).geometry?.dispose()); this.skin.dispose(); this.shirt.dispose() }
}
