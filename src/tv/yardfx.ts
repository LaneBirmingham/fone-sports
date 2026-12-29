// The yard's surfaces and small life: lawn and blades that share one colour, wind, soft contact shadows, petals, birds.
// Movement is all in vertex shaders off one clock, so it costs the CPU nothing.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, rnd, rr, type P3 } from './build'
import { CAST, LOW, SOFT } from './fx'
export const wind = { value: 0 }
/** round patches mown short: x, z, radius. A radius of 0 is no patch. */
export const cuts = { value: [new T.Vector3(), new T.Vector3(), new T.Vector3()] }, strip = { value: new T.Vector4() }
/** mow these circles, and flatten the grass under one long strip: x, z, width, length. Nothing given puts the lawn back. */
export function mown(c: [number, number, number][] = [], s: [number, number, number, number] = [0, 0, 0, 0]) { cuts.value.forEach((v, i) => v.set(...(c[i] ?? [0, 0, 0]))); strip.value.set(...s) }

/** A dotted line of n pieces that each move on their own, in one drawing call. Piece i sits at z and is k times as long; a k of 0 hides it. */
export class Dashes {
  g = new T.Group(); tip: T.Mesh; private m: T.InstancedMesh; private o = new T.Object3D(); private y: number
  constructor(n: number, w: number, l: number, y: number, mat: T.Material, tip = .2) { this.y = y; const m = this.m = new T.InstancedMesh(new T.PlaneGeometry(w, l).rotateX(-Math.PI / 2), mat.clone() /* one material for both would be set up afresh at every draw */, n); m.frustumCulled = false; this.tip = new T.Mesh(new T.CircleGeometry(tip, 3).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), mat); this.tip.position.y = y; this.g.add(m, this.tip) }
  set(i: number, z: number, k = 1, w = 1) { const o = this.o; o.position.set(0, this.y, z); o.scale.set(k ? w : 0, 1, k); o.updateMatrix(); this.m.setMatrixAt(i, o.matrix); this.m.instanceMatrix.needsUpdate = true }
  free() { this.m.geometry.dispose(); (this.m.material as T.Material).dispose(); this.m.dispose(); this.tip.geometry.dispose() }
}

/* ---------- lawn ---------- */
// Mown stripes, patchy colour, a worn strip down the pitch and shade where the lawn meets the fence. Used by the ground and by every blade.
const LAWN = `
uniform vec3 uCut[3];
float mown(vec2 p){ float m = 0.; for (int i = 0; i < 3; i++) if (uCut[i].z > 0.) m = max(m, 1. - smoothstep(uCut[i].z - .07, uCut[i].z + .05, length(p - uCut[i].xy))); return m; }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
vec3 plain(vec2 p){
  float inside = step(abs(p.x), 13.) * step(-14.5, p.y), n = vn(p * .55) * .6 + vn(p * 1.7 + 7.) * .4;
  float s = sin((p.x + vn(p * .8) * .16) * 2.42); float stripe = smoothstep(-.18, .18, s);
  vec3 a = vec3(.205, .335, .080), b = vec3(.252, .388, .095), dry = vec3(.44, .41, .16), far = vec3(.27, .37, .10);
  vec3 c = mix(mix(a, b, .5), mix(a, b, stripe), inside); c = mix(c, dry, smoothstep(.56, .9, n) * .42); c = mix(c, far, (1. - inside) * .6); c *= .9 + .2 * vn(p * 5.);
  float e = min(13. - abs(p.x), p.y + 14.5); c *= mix(1., mix(.5, 1., smoothstep(-.02, .75, e)), inside); return c; }
${CAST ? 'uniform sampler2D uLawn; vec3 grown(vec2 p){ return texture2D(uLawn, abs(p.x) < 14. && p.y > -15.5 && p.y < 16.5 ? vec2((p.x + 14.) / 56., (p.y + 15.5) / 32.) : p.yx / vec2(220., 110.) + vec2(.75, .5)).rgb; }' : 'vec3 grown(vec2 p){ return plain(p); }'}
vec3 lawn(vec2 p){ vec3 c = grown(p); float w = mown(p); if (w <= 0.) return c; vec2 q = floor(p * 1.55); return mix(c, mix(vec3(.30, .50, .115), vec3(.335, .54, .13), mod(q.x + q.y, 2.)) * (.94 + .12 * vn(p * 9.)), w); }`
/** On a TV the lawn is painted once: the yard finely on the left, everything beyond it on the right. Working it out for every pixel of every picture was a third of what a picture costs. */
const painted = CAST ? new T.WebGLRenderTarget(2048, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, anisotropy: 4, colorSpace: T.SRGBColorSpace }) : null, uLawn = { value: painted?.texture ?? null }
export function paintLawn(r: T.WebGLRenderer) {
  if (!painted) return; const m = new T.ShaderMaterial({ depthTest: false, uniforms: { uCut: cuts, uLawn: { value: null } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `varying vec2 u;\n${LAWN}\nvoid main(){ gl_FragColor = vec4(plain(u.x < .5 ? vec2(u.x * 56. - 14., u.y * 32. - 15.5) : (u - vec2(.75, .5)).yx * vec2(110., 220.)), 1.); }` }), g = new T.PlaneGeometry(2, 2), o = new T.Mesh(g, m); o.frustumCulled = false
  r.setRenderTarget(painted); r.render(o, new T.Camera()); r.setRenderTarget(null); g.dispose(); m.dispose()
}
const MOVE = 'uniform float uT; vec2 gust(vec2 p){ float g = sin(p.x * .32 + p.y * .21 - uT * 1.15) * .5 + .5; return vec2(.6 + g, .35 * g) * (.55 + .45 * sin(uT * 3.1 + p.x * 1.7 + p.y * 2.3)); }'

export function lawnMesh(g: T.BufferGeometry) {
  const m = new T.MeshLambertMaterial({ color: '#fff' }); m.onBeforeCompile = s => {
    s.uniforms.uCut = cuts; s.uniforms.uLawn = uLawn; s.vertexShader = 'varying vec2 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xz;')
    s.fragmentShader = `varying vec2 vP;\n${LAWN}\n` + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = lawn(vP);') }
  const o = new T.Mesh(g, m); o.receiveShadow = true; o.renderOrder = 4 /* after what stands on it, and the sky last: most of both is covered, and not every graphics chip finds that out by itself */; return o
}
/** Blades: three bent leaves a tuft, coloured from the lawn under them and lit as if they were flat ground, so they add texture without specks. */
export function blades(n: number, place: (i: number) => [x: number, z: number, size: number], geo = tuft()) {
  const m = new T.MeshLambertMaterial({ side: T.DoubleSide }); m.onBeforeCompile = s => {
    s.uniforms.uT = wind; s.uniforms.uCut = cuts; s.uniforms.uLawn = uLawn; s.uniforms.uStrip = strip
    s.vertexShader = `varying vec3 vC; uniform vec4 uStrip; ${MOVE}\n${LAWN}\n` + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);').replace('#include <begin_vertex>', `vec3 transformed = position; vec2 w = instanceMatrix[3].xz; vec2 sd = abs(w - uStrip.xy) - uStrip.zw * .5; transformed.y *= 1. - max(mown(w), step(max(sd.x, sd.y), .04)) * .93; float k = position.y / .17; vC = lawn(w) * mix(.86, 1.42, k) + vec3(.05, .045, 0.) * k;`)
      .replace('#include <project_vertex>', `vec4 mvPosition = instanceMatrix * vec4(transformed, 1.); mvPosition.xz += gust(w) * k * k * .045; mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`)
    s.fragmentShader = 'varying vec3 vC;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = vC;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;') }
  const im = new T.InstancedMesh(geo, m, n), o = new T.Object3D(); for (let i = 0; i < n; i++) { const [x, z, s] = place(i); o.position.set(x, 0, z); o.rotation.set(0, rnd() * 6.28, 0); o.scale.set(s * rr(.8, 1.25), s, s * rr(.8, 1.25)); o.updateMatrix(); im.setMatrixAt(i, o.matrix) } im.receiveShadow = true; im.frustumCulled = false; im.userData.blades = true; return im
}
function tuft() {
  const p: number[] = [], n: number[] = [], add = (a: number, h: number, lean: number, w: number) => { const c = Math.cos(a), s = Math.sin(a), k = p.length / 3, m = h * .55; for (const [x, y, z] of [[-w, 0, .012], [w, 0, .012], [w * .7, m, .012 + lean * .35], [-w * .7, m, .012 + lean * .35], [0, h, .012 + lean]]) p.push(x * c - z * s, y, x * s + z * c); n.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 3, k + 2, k + 4) }
  add(.2, .17, .07, .016); add(2.4, .13, .09, .015); add(4.3, .15, .06, .016); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(p.length), 3)); g.setIndex(n); return g
}

/* ---------- things that sway: attribute loose says how much ---------- */
export function swaying(o: T.MeshLambertMaterialParameters = {}, amount = 1) {
  const m = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...o }), put = (s: any) => { s.uniforms.uT = wind; s.vertexShader = `attribute float loose; ${MOVE}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n{ vec2 g = gust(position.xz); transformed.x += g.x * loose * ${amount.toFixed(2)}; transformed.z += (g.y + sin(uT * 2.3 + position.x * 4.) * .35) * loose * ${amount.toFixed(2)}; }`) }
  m.onBeforeCompile = put; return m
}
export const loosen = (g: T.BufferGeometry, f: (x: number, y: number, z: number) => number) => { const p = g.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = f(p.getX(i), p.getY(i), p.getZ(i)); g.setAttribute('loose', new T.BufferAttribute(a, 1)); return g }

/* ---------- soft dark patches where things touch the ground ---------- */
const blobTex = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d', SOFT)!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ffffffb8'); g.addColorStop(.7, '#ffffff38'); g.addColorStop(1, '#ffffff00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c) }
export class Blobs {
  mesh: T.InstancedMesh; private o = new T.Object3D(); private a: Float32Array; private n = 0
  constructor(private max = 48) {
    const g = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); this.a = new Float32Array(max); g.setAttribute('dark', new T.InstancedBufferAttribute(this.a, 1).setUsage(T.DynamicDrawUsage))
    const m = new T.MeshBasicMaterial({ color: '#1c2410', alphaMap: blobTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false, toneMapped: false }); m.onBeforeCompile = s => { s.vertexShader = 'attribute float dark; varying float vD;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = dark;'); s.fragmentShader = 'varying float vD;\n' + s.fragmentShader.replace('#include <alphamap_fragment>', 'diffuseColor.a = texture2D(alphaMap, vAlphaMapUv).a * vD;') }
    this.mesh = new T.InstancedMesh(g, m, max); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = -1
  }
  add(x: number, z: number, rx: number, rz = rx, dark = .5, y = .03, yaw = 0) { if (this.n >= this.max) return; const o = this.o; o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.set(rx, 1, rz); o.updateMatrix(); this.mesh.setMatrixAt(this.n, o.matrix); this.a[this.n++] = dark }
  /** leave out the shadows of people a view doesn't show; no list puts them all back */
  mask(gone: { x: number; z: number }[]) { const N = this.mesh.count, m = this.mesh.instanceMatrix.array; if (!gone.length && !this.masked) return; this.kept ??= new Float32Array(this.max); if (!this.masked) this.kept.set(this.a); for (let i = 0; i < N; i++) this.a[i] = gone.some(p => Math.hypot(m[i * 16 + 12] - p.x, m[i * 16 + 14] - p.z) < .4) ? 0 : this.kept[i]; this.masked = gone.length > 0; this.mesh.geometry.attributes.dark.needsUpdate = true }
  private kept?: Float32Array; private masked = false
  flush(reset = true) { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.geometry.attributes.dark.needsUpdate = true; if (reset) this.n = 0 }
}
export const blobs = new Blobs(96)

/* ---------- petals, motes and birds, moved entirely by the graphics card ---------- */
export function petals(at: P3, n = LOW ? 14 : 46) {
  const g = new T.PlaneGeometry(.1, .075), a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = rnd(); g.setAttribute('seed', new T.InstancedBufferAttribute(a, 4))
  const m = new T.MeshLambertMaterial({ color: '#b698e6', side: T.DoubleSide, emissive: '#6d4fa8', emissiveIntensity: .35 }); m.onBeforeCompile = s => { s.uniforms.uT = wind; s.vertexShader = 'attribute vec4 seed; uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `float k = fract(uT * (.05 + seed.w * .04) + seed.x), r = uT * (1.5 + seed.y * 2.) + seed.z * 6.; vec3 q = position; q.yz = mat2(cos(r), -sin(r), sin(r), cos(r)) * q.yz; q.xz = mat2(cos(r * .7), -sin(r * .7), sin(r * .7), cos(r * .7)) * q.xz;
    vec3 transformed = q * smoothstep(0., .06, k) + vec3(${at[0].toFixed(2)} + (seed.y - .5) * 7. + k * 5. + sin(k * 14. + seed.z * 6.) * .5, mix(${at[1].toFixed(2)}, .05, k), ${at[2].toFixed(2)} + (seed.z - .3) * 6. + k * 2.);`) }
  const im = new T.InstancedMesh(g, m, n), o = new T.Matrix4(); for (let i = 0; i < n; i++) im.setMatrixAt(i, o); im.frustumCulled = false; return im
}
export function motes(n = LOW ? 0 : 60) {
  const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = rr(-11, 11); p[i * 3 + 1] = rr(.3, 3.2); p[i * 3 + 2] = rr(-12, 7) } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3))
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uT: wind }, vertexShader: 'uniform float uT; varying float a; void main(){ vec3 p = position; float s = p.x * 13.; p += vec3(sin(uT * .5 + s), sin(uT * .8 + s * 2.) * .4, cos(uT * .4 + s)) * .6; a = .5 + .5 * sin(uT * 1.7 + s * 3.); vec4 v = modelViewMatrix * vec4(p, 1.); gl_PointSize = 46. / -v.z; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying float a; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(1., .82, .5, (1. - smoothstep(.1, 1., d)) * a * .5); }' }); const o = new T.Points(g, m); o.frustumCulled = false; return o
}
/** a loose mob of galahs crossing the sky every so often */
export function flock(n = 9) {
  const w = new T.BufferGeometry(); w.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, -.28, .14, 0, .1, -.14, 0, .1, .08, 0, -.1, .08, 0, .14, .85, 0, .1, -.08, 0, -.1, -.85, 0, .1, -.08, 0, .14]), 3)); const c: number[] = []; for (let i = 0; i < 9; i++) c.push(...(i < 3 ? [.95, .45, .5] : [.62, .62, .7])); w.setAttribute('color', new T.BufferAttribute(new Float32Array(c), 3))
  const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([rr(-1, 1) * 5, rr(-.6, .6), Math.abs(i - n / 2) * 1.5 + rr(-.6, .6), rnd() * 6], i * 4); w.setAttribute('seed', new T.InstancedBufferAttribute(a, 4))
  const m = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false }); m.onBeforeCompile = s => { s.uniforms.uT = wind; s.vertexShader = 'attribute vec4 seed; uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `float k = fract(uT / 26. + .16) * 2.6; vec3 transformed = position; transformed.y += abs(position.x) * sin(uT * 11. + seed.w) * .75; transformed = vec3(transformed.z, transformed.y, -transformed.x) * -1.; transformed += vec3(-46. + k * 92. - seed.z, 15. + seed.y + sin(uT * 1.3 + seed.w) * .5 + k * 3., -40. + seed.x);`) }
  const im = new T.InstancedMesh(w, m, n), o = new T.Matrix4(); for (let i = 0; i < n; i++) im.setMatrixAt(i, o); im.frustumCulled = false; return im
}
export const cloth = (w: number, h: number, c: string, sx = 6, sy = 4) => { const g = new T.PlaneGeometry(w, h, sx, sy).translate(0, -h / 2, 0), n = g.attributes.position.count, k = new T.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return loosen(g, (_x, y) => Math.pow(-y / h, 1.5) * .16) }
export const joined = (g: T.BufferGeometry[]) => mergeGeometries(g)
