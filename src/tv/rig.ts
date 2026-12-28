// One body: a single mesh whose limbs bend, rebuilt on the CPU each frame (about 900 corners), plus a rigid head and a drawn face.
// Three draw calls a person instead of thirty, and no gaps at the joints.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, UP, box, cyl, sph, clamp, type P3 } from './build'
import { SOFT } from './fx'

export type Look = { skin: string; shorts: string; hat?: string; cap?: string; bush?: string; hair?: string; band?: string; bun?: boolean; tail?: boolean; mullet?: boolean; shades?: boolean; specs?: boolean; belly?: number; bare?: boolean; shoe?: string; brow?: string }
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
type Ring = [s: number, r: number, c: string, flat?: number]

export class Rig {
  g = new T.Group(); head = new T.Group(); private pos: Float32Array; private nor: Float32Array; private geo = new T.BufferGeometry(); private face: T.Mesh; private was: Face | '' = ''; private body: T.Mesh
  private arm: Ring[]; private leg: Ring[]; private belly: number; private at = 0; private hand: Tmpl[]; private shoe: Tmpl
  private rp: Float32Array; private rn: Float32Array
  constructor(L: Look, color: string) {
    const shirt = new T.Color(color), band = '#' + shirt.clone().offsetHSL(0, .02, shirt.getHSL({ h: 0, s: 0, l: 0 }).l > .6 ? -.16 : .17).getHexString(), S = '#' + shirt.getHexString(), k = this.belly = L.belly ?? 1, sl = L.bare ? L.skin : S, sb = L.bare ? L.skin : band
    // s runs 0 to 1 along the upper bone and on to 2 along the lower. A repeated s with a new colour makes a hard edge.
    this.arm = [[-.33, .012, sl], [-.27, .058, sl], [-.13, .094, sl], [.06, .104, sl], [.36, .1, sl], [.58, .1, sl], [.58, .104, sb], [.7, .104, sb], [.7, .068, L.skin], [.88, .066, L.skin], [1, .064, L.skin], [1.12, .066, L.skin], [1.4, .066, L.skin], [1.8, .05, L.skin], [2.02, .046, L.skin]]
    this.leg = [[-.1, .1, L.shorts], [.12, .128, L.shorts], [.5, .126, L.shorts], [.84, .13, L.shorts], [.84, .085, L.skin], [1, .08, L.skin], [1.16, .08, L.skin], [1.42, .078, L.skin], [1.68, .062, L.skin], [1.68, .072, '#fbf4e4'], [1.86, .07, '#fbf4e4'], [2.06, .064, '#fbf4e4']]
    const palm = () => new T.SphereGeometry(1, 9, 6), blob = (q: number) => tmpl(mergeGeometries([palm().scale(.078, .092, .062), new T.SphereGeometry(1, 6, 5).scale(.032, .056, .032).rotateZ(q * .5).translate(q * .072, -.012, .03)]), () => L.skin, .12)
    this.hand = [blob(1), blob(-1)]
    this.shoe = tmpl(new T.SphereGeometry(1, 12, 8), (_x, y) => y < -.028 ? L.shoe ?? S : '#fffaf0', .25, v => { const z = v.z; v.x *= .098 * (1 - Math.max(0, z) * .06); v.y = Math.max(-.055, v.y * .092 * (1 - Math.max(0, z) * .28)); v.z = z * .175 + .055; if (v.y < -.03) { v.x *= 1.06 } })
    // count, then lay out index, colours and facets once; positions and normals are written every frame
    const col: number[] = [], fac: number[] = [], idx: number[] = []; let n = 0; const push = (c: T.Color, f: number) => { col.push(c.r, c.g, c.b); fac.push(f); n++ }
    const loft = (rings: { c: string }[], sides: number, facet: (c: string) => number) => { for (let i = 0; i < rings.length - 1; i++) { const c = new T.Color(rings[i + 1].c), f = facet(rings[i + 1].c), o = n; for (let j = 0; j < 2 * sides; j++) push(c, f); for (let j = 0; j < sides; j++) { const q = (j + 1) % sides; idx.push(o + j, o + q, o + sides + j, o + q, o + sides + q, o + sides + j) } } }
    const stamp = (t: Tmpl) => { const o = n; t.c.forEach((c, i) => push(c, t.f[i])); for (const i of t.i) idx.push(o + i) }, soft = (c: string) => c === L.skin ? .1 : .5
    loft(this.torso(L, S, band, k), 12, soft); for (let i = 0; i < 2; i++) loft(this.arm.map(r => ({ c: r[2] })), 8, soft); for (let i = 0; i < 2; i++) loft(this.leg.map(r => ({ c: r[2] })), 8, soft); stamp(this.hand[0]); stamp(this.hand[1]); stamp(this.shoe); stamp(this.shoe)
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.rp = new Float32Array(20 * 36); this.rn = new Float32Array(20 * 36)
    const G = this.geo; G.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage)); G.setAttribute('normal', new T.BufferAttribute(this.nor, 3).setUsage(T.DynamicDrawUsage)); G.setAttribute('color', new T.BufferAttribute(new Float32Array(col), 3)); G.setAttribute('facet', new T.BufferAttribute(new Float32Array(fac), 1)); G.setIndex(idx); G.boundingSphere = new T.Sphere(V(0, .95, 0), 1.7)
    const B = this.body = new T.Mesh(G, bodyMat); B.castShadow = B.receiveShadow = true; this.g.add(B, this.head)
    const H = new T.Mesh(headGeo(L), bodyMat); H.castShadow = H.receiveShadow = true; this.head.add(H)
    const fg = new T.SphereGeometry(1, 14, 12, Math.PI * .5 - .98, 1.96, .7, 1.72).scale(HEAD[0] * 1.012, HEAD[1] * 1.012, HEAD[2] * 1.012); fg.deleteAttribute('uv1'); fg.userData.uv = (fg.attributes.uv.array as Float32Array).slice(); this.face = new T.Mesh(fg, faces()); this.face.receiveShadow = true; this.face.renderOrder = 1; this.head.add(this.face); this.setFace('calm')
  }
  /** rings from the crotch to the jaw: [where, wide, deep] */
  private T: { y: number; o: number; w: number; d: number; c: string }[] = []
  private torso(L: Look, S: string, band: string, k: number) {
    const r = (y: number, o: number, w: number, d: number, c: string) => ({ y, o, w, d, c }), sh = L.shorts // y: 0 hips, 1 chest, 2 head; o: metres along the spine from there
    return this.T = [r(0, -.15, .05, .05, sh), r(0, -.13, .14, .13, sh), r(0, -.05, .212 * k, .172 * k, sh), r(0, .06, .2 * k, .165 * k, sh), r(0, -.015, .205 * k, .17 * k, S), r(0, -.02, .238 * k, .196 * k, band), r(0, .035, .234 * k, .192 * k, band), r(0, .035, .234 * k, .192 * k, S), r(.5, 0, .22 * k, .182 * (k + (k - 1) * .9), S), r(1, -.04, .252, .186, S), r(1, .06, .268, .176, S), r(1, .125, .226, .15, S), r(1, .172, .118, .106, S), r(1, .172, .122, .11, band), r(1, .195, .1, .096, band), r(1, .19, .082, .08, L.skin), r(2, -.2, .078, .078, L.skin)]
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
    this.T.forEach((r, i) => { const top = r.y >= 1; r.y === 2 ? q.copy(o.qn) : q.copy(o.qh).slerp(o.qc, r.y); ce.copy(r.y === 2 ? o.neck : o.hip); if (r.y < 2) ce.lerp(o.chest, r.y); if (r.y === .5) ce.addScaledVector(u.set(0, 0, 1).applyQuaternion(q), (this.belly - 1) * .16); ce.addScaledVector(u.set(0, 1, 0).applyQuaternion(q), r.o); X.set(1, 0, 0).applyQuaternion(q); Z.set(0, 0, -1).applyQuaternion(q); const br = top && r.y < 2 ? 1 + o.breath : 1; this.ring(i, 12, ce, X, Z, r.w * br, r.d * br) }); this.flush(this.T.length, 12)
    for (const l of o.arms) this.limb(l.a, l.j, l.b, l.pole, this.arm); for (const l of o.legs) this.limb(l.a, l.j, l.b, l.pole, this.leg)
    this.stamp(this.hand[0], o.arms[0].b, o.arms[0].q); this.stamp(this.hand[1], o.arms[1].b, o.arms[1].q); for (const l of o.legs) this.stamp(this.shoe, l.foot, l.q)
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true
  }
  private static X = V(0, 0, 0); private static Z = V(0, 0, 0); private static q = new T.Quaternion(); private static u = V(0, 0, 0)
  dispose() { this.g.traverse(o => (o as T.Mesh).geometry?.dispose()) }
}

/* ---------- heads ---------- */
export const HEAD: P3 = [.262, .285, .258]
function headGeo(L: Look) {
  const parts: T.BufferGeometry[] = [], put = (g: T.BufferGeometry, c: string, facet: number, p: P3 = [0, 0, 0], s: P3 = [1, 1, 1], r: P3 = [0, 0, 0]) => {
    const o = new T.Object3D(); o.position.set(...p); o.scale.set(...s); o.rotation.set(...r); o.updateMatrix(); const n = (g.index ? g.toNonIndexed() : g).applyMatrix4(o.matrix), k = new T.Color(c), N = n.attributes.position.count, C = new Float32Array(N * 3), F = new Float32Array(N).fill(facet); for (let i = 0; i < N; i++) C.set([k.r, k.g, k.b], i * 3)
    n.setAttribute('color', new T.BufferAttribute(C, 3)); n.setAttribute('facet', new T.BufferAttribute(F, 1)); n.deleteAttribute('uv'); parts.push(n) }
  const ball = (n = 18, m = 14) => new T.SphereGeometry(1, n, m)
  put(ball(), L.skin, .1, [0, 0, 0], HEAD); for (const s of [-1, 1]) put(ball(7, 6), L.skin, .1, [s * .262, -.02, -.01], [.035, .06, .045]); put(ball(8, 6), L.skin, .1, [0, -.035, .262], [.042, .046, .044])
  const cap = (r: number, th: number) => new T.SphereGeometry(r, 11, 6, 0, Math.PI * 2, 0, th)
  if (L.hair) {
    put(cap(1, 1.62), L.hair, .75, [0, .035, -.028], [.292, .3, .29], [-.36, .2, 0]); put(cap(1, 1.5), L.hair, .75, [0, -.03, -.06], [.285, .28, .262], [-1.25, 0, 0])
    if (L.bun) { const low = L.hat || L.cap || L.bush; put(sph(.125), L.hair, .75, low ? [0, -.09, -.33] : [0, .37, -.09]); if (!low) put(new T.TorusGeometry(.07, .022, 5, 9), '#e4572e', .5, [0, .285, -.075], [1, 1, 1], [1.35, 0, 0]) }
    if (L.tail) { put(sph(.1), L.hair, .75, [0, .06, -.33]); put(new T.ConeGeometry(.105, .36, 7), L.hair, .75, [0, -.12, -.37], [1, 1, .8], [Math.PI + .22, 0, 0]) }
    if (L.mullet) { put(box(.36, .3, .13), L.hair, .9, [0, -.2, -.19], [1, 1, 1], [.12, 0, 0]); for (const s of [-1, 1]) put(box(.05, .13, .09), L.hair, .9, [s * .255, -.02, .02]) }
  }
  if (L.hat) { const lt = '#' + new T.Color(L.hat).offsetHSL(0, 0, -.13).getHexString(); put(new T.CylinderGeometry(.205, .288, .2, 11), L.hat, .8, [0, .235, -.045], [1, 1, 1], [-.2, 0, 0]); put(new T.CylinderGeometry(.292, .296, .05, 11), lt, .8, [0, .155, -.03], [1, 1, 1], [-.2, 0, 0]); put(new T.CylinderGeometry(.285, .41, .08, 13), L.hat, .8, [0, .112, -.02], [1, 1, 1], [-.2, 0, 0]) }
  if (L.cap) { put(new T.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, 1.5), L.cap, .7, [0, .075, -.025], [.298, .29, .298], [-.14, 0, 0]); put(new T.CylinderGeometry(.27, .3, .03, 12, 1, false, -1.15, 2.3), '#e9b62c', .7, [0, .1, .13], [.98, 1, 1.1], [.14, 0, 0]); put(sph(.03), '#e9b62c', .5, [0, .365, -.065]) }
  if (L.bush) { const g = new T.CylinderGeometry(.2, .29, .24, 12), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > .1) p.setY(i, p.getY(i) - .055 * Math.max(0, 1 - Math.abs(p.getX(i)) / .12)); put(g, L.bush, .8, [0, .235, -.04], [1, 1, 1.08], [-.14, 0, 0]); put(new T.CylinderGeometry(.287, .296, .06, 12), '#4a3020', .8, [0, .15, -.028], [1, 1, 1.06], [-.14, 0, 0])
    const r = new T.RingGeometry(.25, .52, 22, 2).rotateX(-Math.PI / 2), q = r.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i); q.setY(i, x * x * .42 - .02) } r.computeVertexNormals(); const u = r.clone().toNonIndexed(), v = u.attributes.position, c = r.toNonIndexed(); for (let i = 0; i < v.count; i += 3) { const a = [v.getX(i), v.getY(i), v.getZ(i)]; v.setXYZ(i, v.getX(i + 1), v.getY(i + 1) - .014, v.getZ(i + 1)); v.setXYZ(i + 1, a[0], a[1] - .014, a[2]); v.setY(i + 2, v.getY(i + 2) - .014) } u.computeVertexNormals(); for (const w of [c, u]) put(w, L.bush, .6, [0, .125, -.025], [1, 1, 1.05], [-.14, 0, 0]) }
  if (L.band) { put(new T.CylinderGeometry(.283, .287, .075, 14, 1, true), L.band, .5, [0, .105, -.012], [1, 1, 1], [-.12, 0, 0]); for (const s of [-1, 1]) put(box(.05, .14, .02), L.band, .8, [s * .04, .05, -.3], [1, 1, 1], [.2, 0, s * .35]) }
  if (L.shades) { for (const s of [-1, 1]) put(new T.SphereGeometry(1, 10, 6), '#17131a', .15, [s * .098, .03, .226], [.088, .058, .036], [0, s * .38, 0]); put(box(.08, .02, .02), '#17131a', .5, [0, .045, .262]); for (const s of [-1, 1]) put(box(.014, .022, .2), '#17131a', .5, [s * .255, .045, .1], [1, 1, 1], [0, s * .08, 0]) }
  if (L.specs) for (const s of [-1, 1]) put(new T.TorusGeometry(.076, .011, 6, 16), '#8a5f28', .2, [s * .095, .015, .257], [1, 1, 1], [0, s * .34, 0])
  const g = mergeGeometries(parts); g.computeBoundingSphere(); return g
}
