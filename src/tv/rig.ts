// One body: a single mesh whose limbs bend, rebuilt on the CPU each frame (about 900 corners), plus a rigid head and a drawn face.
// Three draw calls a person instead of thirty, and no gaps at the joints.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, box, sph, clamp, lerp, type P3 } from './build'
import { SOFT } from './fx'

export type Look = { skin: string; shorts: string; hat?: string; cap?: string; bush?: string; hair?: string; band?: string; bun?: boolean; tail?: boolean; mullet?: boolean; shades?: boolean; specs?: boolean; /** a moustache */ mo?: string; belly?: number; bare?: boolean; shoe?: string; /** the shirt's second colour, and where it goes: 0 only the edges, 1 a hoop, 2 two hoops, 3 the shoulders, 4 the sleeves */ trim?: string; cut?: number }
export type Face = 'calm' | 'blink' | 'smile' | 'grin' | 'effort' | 'ooh' | 'sad' | 'focus' | 'left' | 'right' | 'wince'
const FACES: Face[] = ['calm', 'blink', 'smile', 'grin', 'effort', 'ooh', 'sad', 'focus', 'left', 'right', 'wince']

/* ---------- material: soft facets and a warm edge light ---------- */
function skinMat(o: T.MeshLambertMaterialParameters) {
  const m = new T.MeshLambertMaterial(o); m.onBeforeCompile = s => {
    s.vertexShader = `attribute float facet; varying float vFacet;\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvFacet = facet;`)
    s.fragmentShader = 'varying float vFacet;\n' + s.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n{ vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, fn, vFacet)); }')
      .replace('#include <opaque_fragment>', `#if NUM_DIR_LIGHTS > 0
      { float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.6); outgoingLight += vec3(1., .62, .3) * rim * (.12 + .6 * saturate(dot(normal, directionalLights[0].direction) * .6 + .4)); }
      #endif
      #include <opaque_fragment>`)
  }; return m }
export const bodyMat = skinMat({ vertexColors: true })

/* ---------- faces, drawn once at start-up ---------- */
let atlas: T.MeshLambertMaterial | null = null
function faces() {
  if (atlas) return atlas; const C = 256, c = document.createElement('canvas'); c.width = c.height = C * 4; const x = c.getContext('2d', SOFT)!
  const INK = '#2a1712'
  FACES.forEach((f, i) => {
    x.save(); x.translate(i % 4 * C + C / 2, (i >> 2) * C + C / 2); x.lineCap = x.lineJoin = 'round'
    const dx = f === 'left' ? 11 : f === 'right' ? -11 : 0, shut = f === 'blink' || f === 'grin' || f === 'wince'
    for (const s of [-1, 1]) {
      const ex = s * 43 + dx, ey = -14; x.fillStyle = x.strokeStyle = INK
      if (shut) { x.lineWidth = 9; x.beginPath(); if (f === 'grin') x.arc(ex, ey + 7, 15, Math.PI * 1.12, Math.PI * 1.88); else if (f === 'wince') { x.moveTo(ex - s * -14, ey - 8); x.lineTo(ex + s * -10, ey); x.lineTo(ex - s * -14, ey + 8) } else x.arc(ex, ey - 7, 15, Math.PI * .15, Math.PI * .85); x.stroke() }
      else { const h = f === 'ooh' ? 25 : f === 'focus' || f === 'effort' ? 16 : 21; x.beginPath(); x.ellipse(ex, ey, 14.5, h, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(ex + 5, ey - h * .4, 5, 0, 7); x.fill() }
      // brows do most of the talking from across a room
      const [lift, tilt] = ({ calm: [0, 0], blink: [2, 0], smile: [-5, -2], grin: [-9, -3], effort: [9, 9], ooh: [-15, -3], sad: [-3, -10], focus: [5, 2.5], left: [0, 0], right: [0, 0], wince: [7, 4] } as Record<Face, number[]>)[f]
      x.strokeStyle = '#3b2216'; x.lineWidth = 10; x.beginPath(); x.moveTo(ex - s * 17, -52 + lift + tilt); x.quadraticCurveTo(ex, -58 + lift, ex + s * 17, -50 + lift - tilt); x.stroke()
    }
    x.strokeStyle = '#6e2a20'; x.fillStyle = '#5a1f1a'; x.lineWidth = 8; x.beginPath()
    if (f === 'smile') { x.arc(dx * .5, 38, 27, Math.PI * .16, Math.PI * .84); x.stroke() }
    else if (f === 'grin') { x.moveTo(-34, 44); x.quadraticCurveTo(0, 50, 34, 44); x.quadraticCurveTo(26, 82, 0, 82); x.quadraticCurveTo(-26, 82, -34, 44); x.fill(); x.fillStyle = '#fffaf0'; x.beginPath(); x.moveTo(-30, 46); x.quadraticCurveTo(0, 52, 30, 46); x.lineTo(26, 56); x.quadraticCurveTo(0, 61, -26, 56); x.fill(); x.fillStyle = '#e0705c'; x.beginPath(); x.ellipse(0, 77, 15, 6, 0, 0, 7); x.fill() }
    else if (f === 'effort' || f === 'wince') { x.fillStyle = '#fffaf0'; x.lineWidth = 7; x.beginPath(); x.roundRect(-24, 47, 48, 19, 8); x.fill(); x.stroke(); x.lineWidth = 3; for (const k of [-10, 0, 10]) { x.beginPath(); x.moveTo(k, 49); x.lineTo(k, 64); x.stroke() } }
    else if (f === 'ooh') { x.ellipse(0, 60, 15, 19, 0, 0, 7); x.fill() }
    else if (f === 'sad') { x.arc(0, 82, 25, Math.PI * 1.2, Math.PI * 1.8); x.stroke() }
    else if (f === 'focus') { x.moveTo(-15, 58); x.lineTo(15, 56); x.stroke() }
    else { x.moveTo(-19 + dx * .4, 55); x.quadraticCurveTo(dx * .4, 65, 19 + dx * .4, 55); x.stroke() }
    x.restore()
  })
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return atlas = new T.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
}

/* ---------- small helpers ---------- */
type Tmpl = { p: Float32Array; n: Float32Array; i: number[]; c: T.Color[]; f: number[] }
const tmpl = (g: T.BufferGeometry, col: (x: number, y: number, z: number) => string, facet: number, fix?: (v: T.Vector3) => void): Tmpl => {
  if (fix) { const a = g.attributes.position, v = V(0, 0, 0); for (let i = 0; i < a.count; i++) { fix(v.fromBufferAttribute(a, i)); a.setXYZ(i, v.x, v.y, v.z) } g.computeVertexNormals() }
  const p = g.attributes.position.array as Float32Array, n = g.attributes.normal.array as Float32Array, c: T.Color[] = [], f: number[] = []; for (let i = 0; i < p.length; i += 3) { c.push(new T.Color(col(p[i], p[i + 1], p[i + 2]))); f.push(facet) }
  return { p, n, i: g.index ? Array.from(g.index.array) : Array.from({ length: p.length / 3 }, (_, k) => k), c, f }
}
const a = V(0, 0, 0), b = V(0, 0, 0), tn = V(0, 0, 0), nn = V(0, 0, 0), wv = V(0, 0, 0), ce = V(0, 0, 0), c0 = V(0, 0, 0), c1 = V(0, 0, 0)
type Ring = [s: number, r: number, c: string]
const SOCK = '#fbf4e4'

/** a stretch of hanging hair: which way it grows and how far (the first is where on the head it starts), how much it's pulled down, how wide and deep */
type Lock = { d: P3; l: number; g: number; r: number; r2: number; c: string }
/** the shirt from behind, up from the chest: [height, wide, deep] */ const BACK = [[-.2, .225, .186], [-.04, .264, .192], [.06, .274, .181], [.125, .254, .156], [.165, .194, .13], [.19, .132, .118], [.22, .11, .106]]
const kd = V(0, 0, 0), kp = V(0, 0, 0), ke = V(0, 0, 0)
/** moves a spot out of a limb, and says whether it had to */
const keepOff = (v: T.Vector3, A: T.Vector3, B: T.Vector3, r: number) => { kd.copy(B).sub(A); kp.copy(A).addScaledVector(kd, clamp(ke.copy(v).sub(A).dot(kd) / kd.lengthSq(), 0, 1)); ke.copy(v).sub(kp); const d = ke.lengthSq(); if (d >= r * r || d < 1e-8) return false; v.copy(kp).addScaledVector(ke, r / Math.sqrt(d)); return true }
/** how far up from here a limb is left behind for good */
const clears = (v: T.Vector3, U: T.Vector3, A: T.Vector3, B: T.Vector3, r: number) => {
  let t = 0; for (const c of [A, B]) { ke.copy(v).sub(c); const b = ke.dot(U), q = b * b - ke.lengthSq() + r * r; if (q > 0) t = Math.max(t, Math.sqrt(q) - b) }
  kd.copy(B).sub(A); const L = kd.length(); kd.divideScalar(L); const u = U.dot(kd), a = 1 - u * u; ke.copy(v).sub(A); const m = ke.dot(kd), b = ke.dot(U) - m * u, q = b * b - a * (ke.lengthSq() - m * m - r * r); if (a > 1e-3 && q > 0) { const s = (Math.sqrt(q) - b) / a, k = m + s * u; if (k > 0 && k < L) t = Math.max(t, s) }
  return t }
function hanging(L: Look, S: string): Lock[] {
  const c = L.hair!, lid = L.hat || L.cap || L.bush, k = (d: P3, l: number, g: number, r: number, r2 = r, col = c): Lock => ({ d, l, g, r, r2, c: col })
  if (L.tail) return [...lid ? [k([0, -.075, -.235], 0, 0, .04), k([0, -.6, -1], .03, 0, .048, .048, S), k([0, -.6, -1], .022, 0, .048, .048, S)] : [k([0, .125, -.235], 0, 0, .045), k([0, .3, -1], .035, 0, .056, .056, S), k([0, .3, -1], .028, 0, .056, .056, S)], k([0, 0, -1], .03, .1, .062, .055), k([0, -.2, -1], .06, .7, .09, .07), k([0, -.5, -.6], .08, 1, .088, .066), k([0, -1, -.2], .09, 1, .062, .05), k([0, -1, .1], .07, 1, .001)]
  if (L.bun && lid) return [k([0, -.1, -.215], 0, 0, .05), k([0, -.4, -1], .03, 0, .06, .06, S), k([0, -.4, -1], .012, 0, .068), k([0, -.4, -1], .032, 0, .092), k([0, -.4, -1], .05, 0, .09), k([0, -.4, -1], .035, 0, .055), k([0, -.4, -1], .012, 0, .001)]
  if (L.mullet) return [k([0, -.13, -.2], 0, 0, .19, .045), k([0, -1, -.25], .075, .3, .2, .05), k([0, -1, -.3], .075, .8, .185, .042), k([0, -1, -.4], .06, 1, .14, .03), k([0, -1, -.3], .035, 1, .05, .008)]
  return []
}

export class Rig {
  g = new T.Group(); head = new T.Group(); private pos: Float32Array; private nor: Float32Array; private geo = new T.BufferGeometry(); private face: T.Mesh; private was: Face | '' = ''; private body: T.Mesh
  private arm: Ring[]; private leg: Ring[]; private belly: number; private at = 0; private hand: Tmpl[]; private shoe: Tmpl; private hang: Lock[]; private rise = new Float32Array(12)
  private rp: Float32Array; private rn: Float32Array
  constructor(L: Look, color: string) {
    const shirt = new T.Color(color), S = '#' + shirt.getHexString(), trim = L.trim ?? '#' + shirt.clone().offsetHSL(0, .02, shirt.getHSL({ h: 0, s: 0, l: 0 }).l > .6 ? -.16 : .17).getHexString(), k = this.belly = L.belly ?? 1, sl = L.bare ? L.skin : L.cut === 4 ? trim : S, sb = L.bare ? L.skin : L.cut === 4 ? S : trim
    // s runs 0 to 1 along the upper bone and on to 2 along the lower. A repeated s with a new colour makes a hard edge.
    this.arm = [[-.33, .001, sl], [-.27, .058, sl], [-.13, .094, sl], [.06, .104, sl], [.36, .1, sl], [.58, .1, sl], [.58, .104, sb], [.7, .104, sb], [.7, .068, L.skin], [.88, .066, L.skin], [1, .064, L.skin], [1.12, .066, L.skin], [1.4, .066, L.skin], [1.8, .05, L.skin], [2.02, .046, L.skin]]
    if (L.bare) this.arm.splice(1, 8, [-.27, .05, sl], [-.13, .083, sl], [.06, .09, sl], [.36, .078, sl], [.7, .069, sl])
    this.leg = [[-.1, .1, L.shorts], [.12, .128, L.shorts], [.5, .126, L.shorts], [.84, .13, L.shorts], [.84, .085, L.skin], [1, .08, L.skin], [1.16, .08, L.skin], [1.42, .078, L.skin], [1.68, .062, L.skin], [1.68, .073, SOCK], [1.75, .073, SOCK], [1.75, .073, S], [1.83, .072, S], [1.83, .072, SOCK], [2.06, .064, SOCK]]
    const palm = () => new T.SphereGeometry(1, 9, 6), blob = (q: number) => tmpl(mergeGeometries([palm().scale(.078, .092, .062), new T.SphereGeometry(1, 6, 5).scale(.032, .056, .032).rotateZ(q * .5).translate(q * .072, -.012, .03)]), () => L.skin, .12)
    this.hand = [blob(1), blob(-1)]
    this.shoe = tmpl(new T.SphereGeometry(1, 12, 8), (_x, y) => y < -.028 ? L.shoe ?? S : '#fffaf0', .25, v => { const z = v.z; v.x *= .098 * (1 - Math.max(0, z) * .06); v.y = Math.max(-.055, v.y * .092 * (1 - Math.max(0, z) * .28)); v.z = z * .175 + .055; if (v.y < -.03) { v.x *= 1.06 } })
    // count, then lay out index, colours and facets once; positions and normals are written every frame
    const col: number[] = [], fac: number[] = [], idx: number[] = []; let n = 0; const push = (c: T.Color, f: number) => { col.push(c.r, c.g, c.b); fac.push(f); n++ }
    const loft = (rings: { c: string }[], sides: number, facet: (c: string) => number) => { for (let i = 0; i < rings.length - 1; i++) { const c = new T.Color(rings[i + 1].c), f = facet(rings[i + 1].c), o = n; for (let j = 0; j < 2 * sides; j++) push(c, f); for (let j = 0; j < sides; j++) { const q = (j + 1) % sides; idx.push(o + j, o + q, o + sides + j, o + q, o + sides + q, o + sides + j) } } }
    const stamp = (t: Tmpl) => { const o = n; t.c.forEach((c, i) => push(c, t.f[i])); for (const i of t.i) idx.push(o + i) }, soft = (c: string) => c === L.skin ? .1 : .5
    loft(this.torso(L, S, trim, k), 12, soft); for (let i = 0; i < 2; i++) loft(this.arm.map(r => ({ c: r[2] })), 8, soft); for (let i = 0; i < 2; i++) loft(this.leg.map(r => ({ c: r[2] })), 8, soft); stamp(this.hand[0]); stamp(this.hand[1]); stamp(this.shoe); stamp(this.shoe); this.hang = hanging(L, S); loft(this.hang.map(r => ({ c: r.c })), 8, () => .6)
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.rp = new Float32Array(26 * 36); this.rn = new Float32Array(26 * 36)
    const G = this.geo; G.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage)); G.setAttribute('normal', new T.BufferAttribute(this.nor, 3).setUsage(T.DynamicDrawUsage)); G.setAttribute('color', new T.BufferAttribute(new Float32Array(col), 3)); G.setAttribute('facet', new T.BufferAttribute(new Float32Array(fac), 1)); G.setIndex(idx); G.boundingSphere = new T.Sphere(V(0, .95, 0), 1.7)
    const B = this.body = new T.Mesh(G, bodyMat); B.castShadow = B.receiveShadow = true; this.g.add(B, this.head)
    const H = new T.Mesh(headGeo(L, S), bodyMat); H.castShadow = H.receiveShadow = true; this.head.add(H)
    const fg = new T.SphereGeometry(1, 14, 12, Math.PI * .5 - .98, 1.96, .7, 1.72).scale(HEAD[0] * 1.012, HEAD[1] * 1.012, HEAD[2] * 1.012); fg.deleteAttribute('uv1'); fg.userData.uv = (fg.attributes.uv.array as Float32Array).slice(); this.face = new T.Mesh(fg, faces()); this.face.receiveShadow = true; this.face.renderOrder = 1; this.head.add(this.face); this.setFace('calm')
  }
  /** rings from the crotch to the jaw: [where, wide, deep] */
  private T: { y: number; o: number; w: number; d: number; c: string }[] = []
  private torso(L: Look, S: string, trim: string, k: number) {
    const r = (y: number, o: number, w: number, d: number, c: string) => ({ y, o, w, d, c }), sh = L.shorts, cut = L.cut ?? 0, top = cut === 3 ? trim : S, hem = cut > 2 ? S : trim // y: 0 hips, 1 chest, 2 head; o: metres along the spine from there
    const hoop = (a: number, b: number) => { const w = (o: number) => .24 + clamp((o + .16) / .1, 0, 1) * .022, d = .19; return [r(1, a, w(a), d, S), r(1, a, w(a), d, trim), r(1, b, w(b), d, trim), r(1, b, w(b), d, S)] }
    return this.T = [r(0, -.15, .05, .05, sh), r(0, -.13, .14, .13, sh), r(0, -.05, .212 * k, .172 * k, sh), r(0, .11, .18 * k, .135 * k, sh), r(0, -.015, .205 * k, .17 * k, S), r(0, -.02, .238 * k, .196 * k, hem), r(0, .035, .234 * k, .192 * k, hem), r(0, .035, .234 * k, .192 * k, S), ...k > 1 ? [r(.28, 0, .228 * k, .19 * (k + (k - 1) * .5), S)] : [], r(.5, 0, .22 * k, .182 * (k + (k - 1) * .9), S), ...k > 1 ? [r(.72, 0, .23 * lerp(1, k, .7), .184 * (k + (k - 1) * .2), S)] : [],
      ...cut === 1 ? hoop(-.09, 0) : cut === 2 ? [...hoop(-.14, -.095), ...hoop(-.045, 0)] : [r(1, -.04, .258, .188, S)], ...cut === 3 ? [r(1, .015, .267, .184, S), r(1, .015, .267, .184, trim)] : [], r(1, .06, .27, .177, top), r(1, .125, .25, .152, top), r(1, .165, .19, .126, top), r(1, .19, .124, .11, top), r(1, .19, .128, .114, trim), r(1, .212, .104, .1, trim), r(1, .205, .082, .08, L.skin), r(2, -.2, .078, .078, L.skin)]
  }
  get faceNow() { return FACES.indexOf(this.was || 'calm') }
  setFace(f: Face | number) { if (typeof f === 'number') f = FACES[f]; if (f === this.was) return; this.was = f; const i = FACES.indexOf(f), g = this.face.geometry, u = g.attributes.uv, s = g.userData.uv as Float32Array; for (let k = 0; k < u.count; k++) u.setXY(k, (i % 4 + s[k * 2]) / 4, 1 - (Math.floor(i / 4) + 1 - s[k * 2 + 1]) / 4); u.needsUpdate = true }

  private ring(i: number, sides: number, c: T.Vector3, N: T.Vector3, W: T.Vector3, r: number, r2: number) { for (let j = 0; j < sides; j++) { const th = j / sides * Math.PI * 2 + Math.PI / sides, x = Math.cos(th), y = Math.sin(th), o = (i * sides + j) * 3; const nx = N.x * x + W.x * y, ny = N.y * x + W.y * y, nz = N.z * x + W.z * y; this.rn[o] = nx; this.rn[o + 1] = ny; this.rn[o + 2] = nz; this.rp[o] = c.x + N.x * x * r + W.x * y * r2; this.rp[o + 1] = c.y + N.y * x * r + W.y * y * r2; this.rp[o + 2] = c.z + N.z * x * r + W.z * y * r2 } }
  private flush(rings: number, sides: number) { const w = sides * 3; for (let i = 0; i < rings - 1; i++) { this.pos.set(this.rp.subarray(i * w, (i + 2) * w), this.at); this.nor.set(this.rn.subarray(i * w, (i + 2) * w), this.at); this.at += 2 * w } }
  private limb(A: T.Vector3, J: T.Vector3, B: T.Vector3, pole: T.Vector3, spec: Ring[]) {
    a.copy(J).sub(A); b.copy(B).sub(J); wv.copy(B).sub(A).cross(pole).normalize(); const R = .2
    spec.forEach(([s, r], i) => {
      const k = Math.abs(s - 1) < R ? (s - 1 + R) / (2 * R) : -1
      if (k >= 0) { c0.copy(A).addScaledVector(a, 1 - R); c1.copy(J).addScaledVector(b, R); ce.copy(c0).multiplyScalar((1 - k) * (1 - k)).addScaledVector(J, 2 * k * (1 - k)).addScaledVector(c1, k * k); tn.copy(a).normalize().multiplyScalar(1 - k).addScaledVector(nn.copy(b).normalize(), k) }
      else if (s < 1) { ce.copy(A).addScaledVector(a, s); tn.copy(a) } else { ce.copy(J).addScaledVector(b, s - 1); tn.copy(b) }
      tn.normalize(); nn.copy(wv).cross(tn).normalize(); this.ring(i, 8, ce, nn, wv, r, r)
    }); this.flush(spec.length, 8)
  }
  private stamp(t: Tmpl, p: T.Vector3, q: T.Quaternion) { const n = t.p.length; for (let i = 0; i < n; i += 3) { a.set(t.p[i], t.p[i + 1], t.p[i + 2]).applyQuaternion(q).add(p); b.set(t.n[i], t.n[i + 1], t.n[i + 2]).applyQuaternion(q); this.pos[this.at + i] = a.x; this.pos[this.at + i + 1] = a.y; this.pos[this.at + i + 2] = a.z; this.nor[this.at + i] = b.x; this.nor[this.at + i + 1] = b.y; this.nor[this.at + i + 2] = b.z } this.at += n }

  /** Everything in the body's own space. */
  pose(o: { hip: T.Vector3; chest: T.Vector3; neck: T.Vector3; qh: T.Quaternion; qc: T.Quaternion; qn: T.Quaternion; arms: { a: T.Vector3; j: T.Vector3; b: T.Vector3; pole: T.Vector3; q: T.Quaternion }[]; legs: { a: T.Vector3; j: T.Vector3; b: T.Vector3; pole: T.Vector3; q: T.Quaternion; foot: T.Vector3 }[]; breath: number }) {
    this.at = 0; const X = Rig.X, Z = Rig.Z, q = Rig.q, u = Rig.u
    this.T.forEach((r, i) => { const top = r.y >= 1; r.y === 2 ? q.copy(o.qn) : q.copy(o.qh).slerp(o.qc, r.y); ce.copy(r.y === 2 ? o.neck : o.hip); if (r.y < 2) ce.lerp(o.chest, r.y); if (this.belly > 1 && r.y < 1) ce.addScaledVector(u.set(0, 0, 1).applyQuaternion(q), (this.belly - 1) * .16 * Math.sin(r.y * Math.PI)); ce.addScaledVector(u.set(0, 1, 0).applyQuaternion(q), r.o); X.set(1, 0, 0).applyQuaternion(q); Z.set(0, 0, -1).applyQuaternion(q); const br = top && r.y < 2 ? 1 + o.breath : 1; this.ring(i, 12, ce, X, Z, r.w * br, r.d * br)
      if (i < 4 || r.o > -.02 && r.y === 1 || r.y > 1) return // a lifted thigh takes the hem up with it, so it lies over the lap and never lets a leg through
      const U = Rig.p.set(0, 1, 0).applyQuaternion(o.qh), up = this.rise; if (i === 4) { const k = this.belly; for (let j = 0; j < 12; j++) { const th = (j + .5) / 6 * Math.PI; u.copy(o.hip).addScaledVector(X, Math.cos(th) * .238 * k).addScaledVector(Z, Math.sin(th) * .196 * k).addScaledVector(U, -.02); up[j] = 0; for (const l of o.legs) up[j] = Math.min(.34, Math.max(up[j], clears(u, U, l.a, l.j, .14))) } }
      for (let j = 0; j < 12; j++) { const n = (i * 12 + j) * 3, t = Math.max(up[j], .72 * up[(j + 1) % 12], .72 * up[(j + 11) % 12]); if (!t) continue; u.fromArray(this.rp, n); const h = ce.copy(u).sub(o.hip).dot(U), least = t - .02 + (i > 7 ? .04 : i > 5 ? .025 : 0); if (h < least) u.addScaledVector(U, least - h).toArray(this.rp, n) } }); this.flush(this.T.length, 12)
    for (const l of o.arms) this.limb(l.a, l.j, l.b, l.pole, this.arm); for (const l of o.legs) this.limb(l.a, l.j, l.b, l.pole, this.leg)
    this.stamp(this.hand[0], o.arms[0].b, o.arms[0].q); this.stamp(this.hand[1], o.arms[1].b, o.arms[1].q); for (const l of o.legs) this.stamp(this.shoe, l.foot, l.q); this.dangle(o)
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true
  }
  /** A ponytail, a low bun or the back of a mullet: held by the head, pulled by the ground, and lying on the neck, back and shoulders rather than in them. */
  private dangle(o: Parameters<Rig['pose']>[0]) {
    const H = this.hang; if (!H.length) return; const h = this.head, p = Rig.u, at = Rig.p, t = Rig.Z, W = Rig.X, N = Rig.n, qi = Rig.q.copy(o.qc).invert(), out = Rig.o.set(0, -.3, -1).applyQuaternion(h.quaternion).applyQuaternion(qi).setY(0).normalize(), off = (v: T.Vector3, r: number) => { v.sub(o.chest).applyQuaternion(qi)
      for (let m = 0, hit = true; m < 3 && hit; m++) { hit = keepOff(v, S[0], S[1], .108 + r); hit = keepOff(v, S[2], S[3], .108 + r) || hit; const y = v.y; if (y < .23 && y > -.4) { let i = 0; while (i < BACK.length - 2 && y > BACK[i + 1][0]) i++; const [y0, w0, d0] = BACK[i], [y1, w1, d1] = BACK[i + 1], k = clamp((y - y0) / (y1 - y0), 0, 1), w = lerp(w0, w1, k) + r, d = lerp(d0, d1, k) + r, C = (v.x / w) ** 2 + (v.z / d) ** 2 - 1
        if (C < 0) { hit = true; const A = (out.x / w) ** 2 + (out.z / d) ** 2, B = v.x * out.x / w / w + v.z * out.z / d / d; v.addScaledVector(out, (Math.sqrt(B * B - A * C) - B) / A) } } /* out on the side it hangs down */ } v.applyQuaternion(o.qc).add(o.chest) }
    const S = Rig.sl; for (let i = 0; i < 4; i++) S[i].copy(i & 1 ? o.arms[i >> 1].j : o.arms[i >> 1].a).sub(o.chest).applyQuaternion(qi) // the sleeves, as the chest sees them
    W.set(1, 0, 0).applyQuaternion(h.quaternion); H.forEach((r, i) => {
      if (!i) at.set(...r.d).applyQuaternion(h.quaternion).add(h.position); else { p.set(...r.d).applyQuaternion(h.quaternion); p.y -= r.g; p.normalize().multiplyScalar(r.l); c0.copy(at); at.add(p); off(at, r.r2 * .9); t.copy(at).sub(c0).normalize() }
      if (!i) t.set(...H[1].d).applyQuaternion(h.quaternion).normalize(); N.copy(W).cross(t).normalize(); nn.copy(N).cross(t).normalize(); this.ring(i, 8, at, nn, N, r.r, r.r2)
      for (let j = 0; j < 8; j++) { const n = (i * 8 + j) * 3; p.fromArray(this.rp, n); off(p, .004); p.toArray(this.rp, n) } }); this.flush(H.length, 8)
  }
  private static sl = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]; private static p = V(0, 0, 0); private static o = V(0, 0, 0); private static n = V(0, 0, 0); private static X = V(0, 0, 0); private static Z = V(0, 0, 0); private static q = new T.Quaternion(); private static u = V(0, 0, 0)
  dispose() { this.g.traverse(o => (o as T.Mesh).geometry?.dispose()) }
}

/* ---------- heads ---------- */
export const HEAD: P3 = [.262, .285, .258]
// Everything on a head is measured from two things: the skull, and the line a hat sits on, a ring tilted back so that it's above the brows and below the crown.
// Hair is a shell over the skull. Under a hat it only starts at that line, pressed flat, and a headband presses it flat on the way past, so there is nothing to poke through.
const LIFT = .092, LEAN = .2, cL = Math.cos(LEAN), sL = Math.sin(LEAN), TAU = Math.PI * 2
/** how far down from the top of the skull, as an angle, a spot at this height above the hat's line is, th off the skin */
const line = (az: number, up: number, th = .05) => { const A = HEAD[1] * (1 + th) * cL, B = HEAD[2] * (1 + th) * Math.cos(az) * sL; return Math.acos((up + LIFT * cL) / Math.hypot(A, B)) - Math.atan2(B, A) }
/** the same for a height above the middle of the head */
const at = (y: number) => Math.acos(clamp(y / HEAD[1], -1, 1))
/** a smooth way through [angle round from the front, value], the same on both sides */
const round = (keys: number[][], az: number) => { const a = Math.abs(az); let i = 0; while (i < keys.length - 2 && a > keys[i + 1][0]) i++; const [x, y] = keys[i], [u, v] = keys[i + 1], k = clamp((a - x) / (u - x), 0, 1); return y + (v - y) * k * k * (3 - 2 * k) }
type Shell = { /** from the top of the skull */ p: (az: number) => number; /** off the skin, as a share of the skull */ th: (az: number) => number; c: string }
type Style = { /** its lower edge, as heights */ hem: number[][]; /** higher on one side */ sweep: number; /** points along the fringe */ tuft: number; /** az, how far down 0 to 1 */ th: (az: number, k: number) => number }
const hump = (k: number) => Math.sin(Math.min(1, k * 1.25) * Math.PI)
const STYLES: Record<'short' | 'back' | 'mullet', Style> = {
  // swept over from one side, thick on top, off the neck
  short: { hem: [[0, .175], [.6, .15], [1.15, .095], [1.45, .035], [1.9, -.05], [2.4, -.11], [3.2, -.12]], sweep: .045, tuft: .016, th: (az, k) => .09 + hump(k) * (.075 * Math.max(0, Math.cos(az - .5)) + .02) },
  // pulled back tight, with a high forehead
  back: { hem: [[0, .205], [.7, .17], [1.25, .075], [1.6, .0], [2, -.06], [2.5, -.12], [3.2, -.14]], sweep: 0, tuft: 0, th: (_, k) => .055 + .02 * k },
  // short at the front, everything at the back
  mullet: { hem: [[0, .165], [.6, .145], [1.05, .1], [1.35, -.03], [1.7, -.09], [2.2, -.19], [3.2, -.225]], sweep: 0, tuft: .022, th: (az, k) => .09 + hump(k) * .05 * Math.max(0, Math.cos(az)) + .06 * k * Math.max(0, -Math.cos(az)) },
}
function headGeo(L: Look, S: string) {
  const parts: T.BufferGeometry[] = [], named: [string, number, number][] = []; let n = 0
  const put = (what: string, g: T.BufferGeometry, c: string | null, facet: number, p: P3 = [0, 0, 0], s: P3 = [1, 1, 1], r: P3 = [0, 0, 0]) => {
    const o = new T.Object3D(); o.position.set(...p); o.scale.set(...s); o.rotation.set(...r); o.updateMatrix(); const q = (g.index ? g.toNonIndexed() : g).applyMatrix4(o.matrix), N = q.attributes.position.count; if (c) { const k = new T.Color(c), C = new Float32Array(N * 3); for (let i = 0; i < N; i++) C.set([k.r, k.g, k.b], i * 3); q.setAttribute('color', new T.BufferAttribute(C, 3)) }
    q.setAttribute('facet', new T.BufferAttribute(new Float32Array(N).fill(facet), 1)); q.deleteAttribute('uv'); parts.push(q); named.push([what, n, n += N]) }
  /** rings of corners joined up, each stretch in the colour of the ring it ends on */
  const sheet = (rings: { p: (az: number) => T.Vector3; c: string }[], sides: number, from = 0, to = TAU, normal?: (v: T.Vector3) => T.Vector3, flip = false) => {
    const P: number[] = [], C: number[] = [], N: number[] = [], V3 = rings.map(r => Array.from({ length: sides + 1 }, (_, j) => r.p(from + (to - from) * j / sides))), k = new T.Color(), e = V(0, 0, 0), f = V(0, 0, 0)
    for (let i = 0; i < rings.length - 1; i++) { k.set(rings[i + 1].c); for (let j = 0; j < sides; j++) { const a = V3[i][j], b = V3[i][j + 1], c = V3[i + 1][j], d = V3[i + 1][j + 1]; for (const t of flip ? [[a, b, c], [b, d, c]] : [[a, c, b], [b, c, d]]) { if (e.copy(t[1]).sub(t[0]).cross(f.copy(t[2]).sub(t[0])).lengthSq() < 1e-12) continue; e.normalize(); for (const v of t) { P.push(v.x, v.y, v.z); C.push(k.r, k.g, k.b); const m = normal ? normal(v) : e; N.push(m.x, m.y, m.z) } } } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); return g }
  const shell = (what: string, rings: Shell[], facet: number, sides = 18, from = 0, to = TAU) => put(what, sheet(rings.map(r => ({ c: r.c, p: (az: number) => { const p = r.p(az), t = 1 + r.th(az); return V(HEAD[0] * t * Math.sin(p) * Math.sin(az), HEAD[1] * t * Math.cos(p), HEAD[2] * t * Math.sin(p) * Math.cos(az)) } })), sides, from, to, v => V(v.x / HEAD[0] ** 2, v.y / HEAD[1] ** 2, v.z / HEAD[2] ** 2).normalize()), null, facet)
  /** something turned about the hat's own axis: [out, up] from the underside, over the top, to the middle */
  const turned = (what: string, prof: (az: number) => [number, number, string][], facet = .85, sides = 14, from = 0, to = TAU) => { const c = prof(0); put(what, sheet(c.map((q, i) => ({ c: q[2], p: (az: number) => { const [r, y] = prof(az)[i]; return V(r * Math.sin(az), y, r * Math.cos(az)) } })), sides, from, to, undefined, true), null, facet, [0, LIFT, 0], [1, 1, 1], [-LEAN, 0, 0]) }
  const ball = (a = 18, b = 14) => new T.SphereGeometry(1, a, b), wrap = (az: number) => Math.atan2(Math.sin(az), Math.cos(az)), flat = (n: number) => () => n
  put('head', ball(), L.skin, .1, [0, 0, 0], HEAD); for (const s of [-1, 1]) put('ear', ball(7, 6), L.skin, .1, [s * .262, -.02, -.01], [.035, .06, .045]); put('nose', ball(8, 6), L.skin, .1, [0, -.035, .262], [.042, .046, .044])
  if (L.mo) for (const s of [-1, 1]) put('mo', ball(7, 5), L.mo, .6, [s * .044, -.08, .246], [.056, .021, .026], [0, s * .2, -s * .22])
  const lid = L.hat || L.cap || L.bush
  if (L.hair) {
    const c = L.hair, st = STYLES[L.mullet ? 'mullet' : L.bun || L.tail ? 'back' : 'short'], hem = (az: number) => { const a = wrap(az), f = clamp(1.6 - Math.abs(a), 0, 1); return at(round(st.hem, a) + f * (st.sweep * Math.sin(a * 1.6) + (Math.round(az / TAU * 18) % 2 ? st.tuft : -st.tuft))) }, end = (az: number) => lid ? Math.max(hem(az), line(az, .006)) : hem(az)
    const ring = (k: number): Shell => ({ c, p: az => end(az) * k, th: az => st.th(az, k) }), tuck: Shell[] = [{ c, p: end, th: az => lid || L.band ? Math.min(st.th(az, 1), hem(az) < line(az, -.06) ? .05 : 1) : st.th(az, 1) }, { c, p: az => end(az) + .02, th: flat(-.03) }]
    if (lid) shell('hair', [{ c, p: az => line(az, .05), th: flat(.03) }, { c, p: az => Math.min(end(az), line(az, -.012)), th: flat(.045) }, { c, p: az => lerp(Math.min(end(az), line(az, -.012)), end(az), .5), th: az => Math.max(.045, st.th(az, .8) * .9) }, ...tuck], .7)
    else if (L.band) { const up = (az: number) => Math.min(end(az), line(az, .052)), dn = (az: number) => Math.min(end(az), line(az, -.05)); shell('hair', [0, .4, .75].map((k): Shell => ({ c, p: az => up(az) * k, th: az => st.th(az, k) })).concat({ c, p: up, th: flat(.05) }, { c, p: dn, th: flat(.05) }, { c, p: az => lerp(dn(az), end(az), .5), th: az => Math.max(.05, st.th(az, .8)) }, ...tuck), .7) }
    else shell('hair', [ring(0), ring(.3), ring(.55), ring(.8), ...tuck], .7)
    if (L.bun && !lid) { put('hair', sph(.12), c, .75, [0, .375, -.1]); put('tie', new T.TorusGeometry(.068, .024, 5, 9), S, .5, [0, .29, -.085], [1, 1, 1], [1.35, 0, 0]) }
  }
  if (L.hat) turned('hat', () => [[.24, -.002, L.hat!], [.352, -.05, L.hat!], [.356, -.036, L.hat!], [.29, .012, L.hat!], [.286, .06, S], [.248, .188, L.hat!], [.215, .212, L.hat!], [0, .222, L.hat!]])
  if (L.cap) { const c = L.cap, y = '#f3b92f'; turned('hat', () => [[.24, 0, c], [.288, 0, c], [.292, .04, c], [.276, .115, c], [.22, .18, c], [.12, .222, c], [0, .234, c]], .75, 14)
    const prof = (az: number): [number, number, string][] => { const u = az / .95, w = .17 * Math.sqrt(Math.max(0, 1 - u ** 4)), r = .284 + w, d = -.3 * w - u * u * .03 * (w / .17); return [[.27, .0, y], [r, d, y], [r, d + .016, y], [.27, .03, y]] }; turned('hat', prof, .6, 8, -.95, .95)
    put('hat', sph(.032), y, .5, [0, LIFT + .236 * cL, -.236 * sL]); put('hat', new T.SphereGeometry(1, 8, 5), y, .5, [0, .235, .262], [.055, .045, .02], [-.45, 0, 0]) }
  if (L.bush) { const c = L.bush, dip = (r: number, az: number, y: number) => y - .045 * Math.max(0, 1 - Math.abs(r * Math.sin(az)) / .11) * (.75 + .25 * Math.cos(az))
    turned('hat', az => { const s = Math.sin(az) ** 2, r = .43 - .055 * s, y = -.035 + .12 * s; return [[.24, -.002, c], [r, y - .008, c], [r, y + .006, c], [.292, .014, c], [.286, .062, '#4a3020'], [.245, .2, c], [.2, dip(.2, az, .25), c], [.1, dip(.1, az, .255), c], [0, .21, c]] }, .8, 16) }
  if (L.band) shell('band', ([[.036, .035, '#fffaf0'], [.034, .085, '#fffaf0'], [.013, .095, '#fffaf0'], [-.013, .095, S], [-.034, .085, '#fffaf0'], [-.036, .035, '#fffaf0']] as [number, number, string][]).map(([u, th, c]) => ({ c, p: az => line(az, u, .05), th: flat(th) })), .4)
  // glasses follow the skull all the way back to the ears, inside of any hair and below any hat
  const arms = (c: string) => { for (const s of [-1, 1]) { const y = (az: number, d: number) => at(.045 - (Math.abs(az) - .6) * .02 + d); shell('glasses', ([[.009, -.02], [.009, .045], [-.009, .045], [-.009, -.02]] as number[][]).map(([d, th]) => ({ c, p: az => y(az, d), th: flat(th) })), .4, 4, s > 0 ? .62 : -1.5, s > 0 ? 1.5 : -.62) } }
  if (L.shades) { const c = '#17131a'; for (const s of [-1, 1]) { put('glasses', new T.SphereGeometry(1, 10, 6), c, .15, [s * .1, .022, .222], [.092, .064, .044], [0, s * .38, 0]); put('glasses', box(.05, .012, .01), '#8fb4d9', .3, [s * .1 - .018, .046, .262], [1, 1, 1], [0, s * .38, .5]) } put('glasses', box(.07, .024, .024), c, .5, [0, .036, .262]); arms(c) }
  if (L.specs) { const c = '#f4c542'; for (const s of [-1, 1]) put('glasses', new T.TorusGeometry(.077, .0125, 6, 16), c, .2, [s * .095, .018, .259], [1, 1, 1], [0, s * .34, 0]); put('glasses', box(.04, .014, .014), c, .4, [0, .024, .272]); arms(c) }
  const g = mergeGeometries(parts); g.computeBoundingSphere(); g.userData.parts = named; return g
}
