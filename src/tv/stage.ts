import * as T from 'three'
import { V, UP, M, sph, clamp, type P3 } from './build'
import { makeYard } from './yard'
import { CAST, LOW } from './fx'
import { Clock } from './clock'
import { HOME, Level } from './level'
import { Spring } from './motion'
import { Show } from './show'
import { blobs, joined, paintLawn, wind } from './yardfx'

// The colour grade lives inside the renderer's own tone mapping, so it needs no extra pass over the screen:
// film curve, cool shadows, warm highlights, a little more colour.
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = ACESFilmicToneMapping( color ); float l = dot( c, vec3( .2126, .7152, .0722 ) );
  c = mix( vec3( l ), c, 1.05 ); c = mix( c, sqrt( c ), .06 ); c += ( 1. - smoothstep( 0., .32, l ) ) * vec3( .006, .008, .03 ); c *= mix( vec3( 1. ), vec3( 1.045, 1.0, .93 ), smoothstep( .25, .9, l ) ); return saturate( c ); }`)

// Soft edges of shadows: five looks at the map, turned another way at every pixel, are too dear for a TV, and grainy once its small picture is made large. Four fixed ones do.
if (CAST) T.ShaderChunk.shadowmap_pars_fragment = T.ShaderChunk.shadowmap_pars_fragment.replace(/\/\/ Use IGN[\s\S]*?\* 0\.2;/, `vec2 a = radius * vec2( .62, .26 ), b = vec2( -a.y, a.x );
				shadow = ( texture( shadowMap, vec3( shadowCoord.xy + a, shadowCoord.z ) ) + texture( shadowMap, vec3( shadowCoord.xy - a, shadowCoord.z ) ) + texture( shadowMap, vec3( shadowCoord.xy + b, shadowCoord.z ) ) + texture( shadowMap, vec3( shadowCoord.xy - b, shadowCoord.z ) ) ) * .25;`)

const Zup = new T.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2)
/** How a phone is being held, as something to hold on screen. yaw is the way the player faces the big screen. */
export const racketFrom = (q: number[], yaw: number) => new T.Quaternion(...q as [number, number, number, number]).premultiply(Zup).premultiply(new T.Quaternion().setFromAxisAngle(UP, -yaw))
export function yawOf(q: number[]) { const w = racketFrom(q, 0), top = V(0, 1, 0).applyQuaternion(w), back = V(0, 0, -1).applyQuaternion(w), d = Math.abs(top.y) < .7 ? top : back; return Math.atan2(-d.x, -d.z) }
export const PARTY = ['#e4572e', '#2e86ab', '#f3a712', '#7a9e3f', '#fffdf6', '#a98ad8']
const GO = '#8be04a', GREEN = new T.Color(GO)
type BallKind = 'tennis' | 'tape' | 'none'
type Bit = { p: T.Vector3; v: T.Vector3; r: number; w: number; size: number; life: number; max: number; g: number; c: T.Color; floor: boolean }

/** One camera and the part of the screen it fills. Split screen is just more of these. */
class Shot {
  cam = new T.PerspectiveCamera(38, 1, .1, 260); rect = [0, 0, 1, 1]; kick = 0; punch = 0; private at = V(0, 1, 0); private fov = 38; private sx = [0, 0, 0, 0, 0, 0].map(() => new Spring()); want = { eye: V(0, 3, 12), at: V(0, 1, 0), fov: 38, ms: 400 }
  shot(eye: P3, at: P3, fov: number, ms: number) { const w = this.want; w.eye.set(...eye); w.at.set(...at); w.fov = fov; w.ms = ms; if (!ms) { this.fov = fov; [...eye, ...at].forEach((n, i) => { this.sx[i].x = n; this.sx[i].v = 0 }) } }
  cut() { const w = this.want; this.shot(w.eye.toArray() as P3, w.at.toArray() as P3, w.fov, 0) }
  move(dt: number, alone: boolean) {
    const kick = this.kick *= Math.exp(-dt / 110), punch = this.punch *= Math.exp(-dt / 130), w = this.want, h = w.ms * .62, X = this.sx, c = this.cam, j = () => (Math.random() - .5) * kick; if (w.ms) [w.eye.x, w.eye.y, w.eye.z, w.at.x, w.at.y, w.at.z].forEach((n, i) => X[i].to(n, i < 3 ? h : h * .7, dt)); this.fov += (w.fov - this.fov) * (w.ms ? 1 - Math.exp(-dt / w.ms) : 1)
    c.position.set(X[0].x + j(), X[1].x + j(), X[2].x + j()); this.at.set(X[3].x + j() * .5, X[4].x + j() * .5, X[5].x); c.lookAt(this.at); const wide = alone && c.aspect < 1.6 ? 1.6 / c.aspect : 1; c.fov = clamp((this.fov - punch) * Math.min(1.5, wide), 12, 80); c.updateProjectionMatrix(); c.updateMatrixWorld()
  }
}

/** Camera, light, the ball and every bit of dust, splash and confetti. */
export class Stage {
  scene = new T.Scene(); views = [new Shot()]; yard: ReturnType<typeof makeYard>
  /** how the picture gets to the screen */ show: Show
  private r: T.WebGLRenderer; private sun: T.DirectionalLight; clock: Clock
  /** how good a picture it draws, and how often */ level: Level; /** a change of level wouldn't be noticed now */ calm = true; /** keep the level where it is */ hold = false; /** told of every change of level */ changed: ((why: string) => void) | null = null
  private ribbon = new Ribbon('#fff3cf', 26, 260); private arc = new Ribbon('#fff6df', 24, 130); private flash: T.Mesh; private flashT = 0; private wave: T.Mesh; private puffs: Bit[] = []; private smoke: T.InstancedMesh; private lastBall: P3 | null = null; private bs = { squash: 0, vx: 0, vy: 0, vz: 0 }; private balls: Record<'tennis' | 'tape', T.Group>; private rings: T.Mesh[] = []; private bits: Bit[] = []; private cloud: T.InstancedMesh; private o = new T.Object3D(); private spin = 0; private rolls = true
  constructor(private el: HTMLElement) {
    this.show = new Show(el); const r = this.r = this.canvas(true)
    const sun = new T.DirectionalLight('#ffc27e', 4.6), c = sun.shadow.camera; sun.position.set(-15.5, 11, 12); sun.target.position.set(0, 0, -2.5); sun.castShadow = true; c.left = -19; c.right = 19; c.top = 15; c.bottom = -13; c.near = 1; c.far = 60; sun.shadow.bias = -.0004; sun.shadow.normalBias = .035; sun.shadow.radius = 3
    this.sun = sun; this.scene.add(sun, sun.target, new T.HemisphereLight('#b4ccff', '#cfae78', 2.1)); this.yard = makeYard(this.scene)
    const ball = (c: string, tape?: string) => { const g = new T.Group(), m = new T.Mesh(sph(.115, 2), new T.MeshStandardMaterial({ color: c, roughness: .8, emissive: c, emissiveIntensity: .28 })); m.castShadow = true; g.add(m); if (tape) { const t = new T.Mesh(new T.SphereGeometry(.119, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(tape)); g.add(t) } g.visible = false; g.userData.live = true; this.scene.add(g); return g }
    this.balls = { tennis: ball('#e3ee4a'), tape: ball('#e8f03c', '#d5382c') }
    this.cloud = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 1 }), 420); this.cloud.frustumCulled = false; this.cloud.count = 0; this.cloud.setColorAt(0, new T.Color()); this.scene.add(this.cloud)
    const glow = () => new T.MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }); for (const g of [new T.CircleGeometry(.9, 48), new T.RingGeometry(.9, 1, 48)]) { const m = new T.Mesh(g, glow()); m.renderOrder = 9; m.visible = false; this.scene.add(m); this.rings.push(m) }
    { // the hit zone: lies along the pitch with the incoming ball at its far end, and says which way early and late go
      const tri = (x: number, z: number, d: number) => { const s = new T.Shape(); s.moveTo(d * .3, 0); s.lineTo(-d * .14, .22); s.lineTo(-d * .14, -.22); return new T.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(x, .012, z) }
      const mat = () => { const m = glow(); m.depthTest = true; m.side = T.DoubleSide; m.forceSinglePass = true; return m }, flat = (w: number, h: number, x = 0, z = 0) => new T.PlaneGeometry(w, h).rotateX(-Math.PI / 2).translate(x, 0, z)
      for (const g of [flat(1, 1), joined([flat(.05, 1, -.475), flat(.05, 1, .475), flat(1, .03, 0, -.485), flat(1, .03, 0, .485)])]) this.zoneG.add(new T.Mesh(g, mat())); for (const [z, d] of [[-.5, -1], [.5, 1]]) { const m = new T.Mesh(tri(0, 0, d), mat()); m.userData.end = z; this.zoneG.add(m) }
      for (const m of this.zoneG.children) m.renderOrder = 2; this.zoneG.visible = false; this.scene.add(this.zoneG); this.halo = [new T.CircleGeometry(.8, 40), new T.RingGeometry(.8, 1, 40)].map(g => { const m = new T.Mesh(g, glow()); m.renderOrder = 9; m.visible = false; this.scene.add(m); return m })
    }
    this.scene.add(blobs.mesh); this.scene.add(this.ribbon.mesh, this.arc.mesh)
    { const s = new T.Shape(); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, q = i % 2 ? .34 : i % 4 ? .78 : 1; i ? s.lineTo(Math.cos(a) * q, Math.sin(a) * q) : s.moveTo(q, 0) } this.flash = new T.Mesh(new T.ShapeGeometry(s), new T.MeshBasicMaterial({ color: '#fff6d8', transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); this.wave = new T.Mesh(new T.RingGeometry(.86, 1, 40), new T.MeshBasicMaterial({ color: '#fff1c4', transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); for (const m of [this.flash, this.wave]) { m.renderOrder = 8; m.visible = false; this.scene.add(m) } }
    this.smoke = new T.InstancedMesh(sph(1, 1), new T.MeshLambertMaterial({ transparent: true, opacity: .8, depthWrite: false }), 90); this.smoke.frustumCulled = false; this.smoke.count = 0; this.smoke.setColorAt(0, new T.Color()); this.scene.add(this.smoke)
    this.scene.matrixWorldAutoUpdate = false // done once a frame, not once a view
    const dense = CAST ? devicePixelRatio : Math.min(devicePixelRatio, 1.5) /* a TV's page is often half its size, and the level says how much of it is used */; this.clock = new Clock(r.getContext() as WebGL2RenderingContext); this.level = new Level(CAST, innerHeight * dense, LOW && !CAST ? HOME.slice(0, -1).map(s => ({ ...s, map: 1024, grass: 1 })) : undefined)
    const size = () => { const w = el.clientWidth || innerWidth, h = el.clientHeight || innerHeight, k = this.level.step.tall, r = this.r; r.setPixelRatio(k > 1 ? Math.min(dense, k / innerHeight) : dense * k); r.setSize(w, h); this.w = w; this.h = h; this.level.part = Math.min(1, h / innerHeight); this.show.size(w, h); for (const v of this.views) v.cam.aspect = w * v.rect[2] / (h * v.rect[3]) }; this.resize = size; addEventListener('resize', size)
    const use = this.yard.use; this.yard.use = (n, lanes) => { use(n, lanes); this.level.fresh(); this.fit(); this.cold = true }; this.dress()
  }
  private canvas(smooth: boolean) {
    const r = new T.WebGLRenderer({ antialias: smooth, powerPreference: 'high-performance' }), c = r.domElement; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.toneMapping = T.CustomToneMapping; r.toneMappingExposure = 1.08; this.show.use(r.getContext() as WebGL2RenderingContext)
    c.addEventListener('webglcontextlost', () => { if (c === this.r.domElement && this.flat !== 'lost' /* a picture may have been tried in between */) this.fell('lost') }); c.addEventListener('webglcontextrestored', () => { if (c === this.r.domElement) this.again() }); return r
  }
  private resize: () => void; private w = 1; private h = 1
  /** room for a card under the picture */
  room(on: boolean) { if (this.el.classList.contains('room') === on) return; this.el.classList.toggle('room', on); this.resize() }
  /** how many players' views to show: side by side, or four corners */
  split(n: number) { if (n === this.views.length) return; const four = n > 3; this.views = Array.from({ length: n }, (_, i) => { const v = this.views[i] ?? new Shot(); v.rect = four ? [i % 2 / 2, (i >> 1) / 2, .5, .5] : [i / n, 0, 1 / n, 1]; return v }); this.resize() }
  /** the picture as the level says: how sharp, how much grass, which shadows. Without everyone's own shadow the yard's are drawn once and kept, and people keep their soft patches. */
  dress() { const l = this.level.step, sh = this.sun.shadow; if (sh.mapSize.x !== l.map) { sh.mapSize.setScalar(l.map); sh.map?.dispose(); sh.map = null } this.r.shadowMap.autoUpdate = l.sun > 1; this.resize(); this.fit() }
  /** things that move throw no shadow of their own now, so they need a soft patch under them */ get soft() { return this.level.step.sun < 2 }
  private shown = 0; private kids = 0; private cold = true
  /** Builds every shader and has the graphics card draw one dot with each, so the first hit of a game doesn't wait for them. Done behind the fence or a menu, when something new is on. */
  private warm(cam: T.PerspectiveCamera) {
    this.cold = this.primed = false; const R = this.r, off: T.Object3D[] = [], none: T.InstancedMesh[] = []; this.scene.traverse(o => { const m = o as T.InstancedMesh; if (!o.visible) { off.push(o); o.visible = true } if (m.isInstancedMesh && !m.count) { none.push(m); m.count = 1 } })
    R.setScissorTest(true); R.setScissor(0, 0, 1, 1); R.setViewport(0, 0, this.w, this.h); this.scene.updateMatrixWorld(); R.render(this.scene, cam); for (const o of off) o.visible = false; for (const m of none) m.count = 0; R.shadowMap.needsUpdate = true; this.keep()
  }
  /** The same on a TV, where it takes seconds: a few materials at a time, each waited for, so the page never stops for long and whatever is shown meanwhile keeps moving. True when all of them are done. */
  private some(cam: T.PerspectiveCamera): boolean {
    const R = this.r, gl = R.getContext(), t0 = performance.now(), all: T.Mesh[] = [], put: (() => void)[] = [], px = new Uint8Array(4), L = 1 << 30, see = cam.layers.mask; this.scene.traverse(o => { const m = o as any; if (!o.visible) { put.push(() => { o.visible = false }); o.visible = true } if (m.isLight) { const k = o.layers.mask; put.push(() => { o.layers.mask = k }); o.layers.mask |= L } if (m.isMesh || m.isPoints || m.isLine) all.push(m) })
    this.scene.updateMatrixWorld(); cam.layers.mask = L; R.setScissorTest(true); R.setScissor(0, 0, 1, 1); R.setViewport(0, 0, this.w, this.h); const left = all.filter(m => !this.done.has(m)); let n = 0
    try { while (n < left.length && performance.now() - t0 < 50) { const mat = left[n].material, now: T.Mesh[] = []; while (n < left.length && now.length < 12 && left[n].material === mat) now.push(left[n++]); const was = now.map(m => [m.layers.mask, m.frustumCulled, (m as any).count] as const); for (const m of now) { m.layers.mask = L; m.frustumCulled = false; if ((m as any).isInstancedMesh && !(m as any).count) (m as any).count = 1 }
      R.shadowMap.needsUpdate = true; R.render(this.scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); now.forEach((m, i) => { m.layers.mask = was[i][0]; m.frustumCulled = was[i][1]; if ((m as any).isInstancedMesh) (m as any).count = was[i][2]; this.done.add(m) }) } } finally { for (const f of put) f(); cam.layers.mask = see; R.shadowMap.needsUpdate = true }
    const ms = performance.now() - t0; this.took.warm += ms; this.took.stop = Math.max(this.took.stop, ms); if (n < left.length) return false; this.keep(); this.cold = this.primed = false; return true
  }
  private done = new WeakSet<T.Object3D>(); /** ms: what getting ready took so far: building shaders, drawing with each once, and the longest the page stood still for that */ took = { build: 0, warm: 0, stop: 0 }
  /** three throws a shader out with the last thing that used it, and the next game would build it again in the middle of play */
  private keep() { for (const p of this.r.info.programs as any[]) if (!p.kept) { p.kept = true; p.usedTimes++ } }
  private at = 0; private lawn = false; private built = false; private building = false; private primed = false
  /** told once there is something to see */ first: (() => void) | null = null
  /** everything in the yard can be drawn without a wait. Until then a TV keeps the fence shut. */
  get ready() { return !CAST || !!this.flat || this.built && !this.cold }
  /** On a TV the shaders take seconds. They're built side by side while the page still shows something else and stays awake: at the start, and behind the fence when a game brings new ones. */
  private async build() {
    if (this.building) return; this.building = true; const wait = (ms: number) => new Promise(f => setTimeout(f, ms)); if (!this.shown) { if (CAST) await wait(80) /* for the page to be seen first */; this.show.settle() }
    const t0 = performance.now(); try { this.scene.updateMatrixWorld(); await Promise.race([this.r.compileAsync(this.scene, this.views[0].cam), wait(15000)]) } catch (e) { console.warn(e) } this.took.build += performance.now() - t0; this.built = this.primed = true
  }
  /** the same for whatever has turned up in the yard since */
  private fit() {
    const { sun, grass } = this.level.step; this.kids = this.scene.children.length; this.r.shadowMap.needsUpdate = true
    const look = (o: T.Object3D, live: boolean) => { const d = o.userData; live ||= !!d.live; if (d.blades) { const m = o as T.InstancedMesh; m.count = Math.ceil((d.full ??= m.count) * grass) } if (live && (d.casts ??= o.castShadow)) o.castShadow = sun > 1; if (d.takes ??= o.receiveShadow) o.receiveShadow = sun > 0; for (const c of o.children) look(c, live) }; look(this.scene, false)
  }
  /** Called each time the screen is ready for a picture. False if this one is to be left out, for an even 30. */
  due(t: number) { this.at = t; this.show.beat(); const L = this.level, C = this.clock, on = C.due(t, L.half || L.tv ? L.aim(C.sync) : 0); if (on) this.dt = clamp(C.gap, 4, 100); return on }

  /** how fast dust, streaks and sparks move: under 1 for a replay */ pace = 1
  /** go straight to where the cameras want to be */
  cut() { for (const v of this.views) v.cut() }
  /** nothing left hanging in the air */
  tidy() { this.bits = []; this.puffs = []; this.flashT = 0; for (const v of this.views) v.kick = v.punch = 0; this.ribbon.fade(); this.arc.fade(); this.lastBall = null; this.fit() }
  /** where the camera would like to be; ms is how lazily it gets there, 0 cuts */
  /** a swing leaves a streak: a is the grip end, b the tip */
  streak(a: P3, b: P3) { this.arc.push(a, b) }
  /** a star and a ring where something was hit well */
  pow(p: P3, size = .5) { for (const m of [this.flash, this.wave]) { m.position.set(...p); m.userData.s = size * (this.pace < 1 ? .5 : 1) } this.flash.userData.turn = Math.random() * 6; this.flashT = 1; this.bs.squash = .5 }
  shot(eye: P3, at: P3, fov = 38, ms = 400, v = 0) { this.views[v]?.shot(eye, at, fov, ms) }
  /** every view, or just one */
  shake(a: number, n = -1) { this.views.forEach((v, i) => { if (n < 0 || n === i) v.kick = Math.max(v.kick, a) }) }
  zoom(a: number, n = -1) { this.views.forEach((v, i) => { if (n < 0 || n === i) v.punch = a }) }

  ball(p: P3 | null, kind: BallKind = 'tennis', trail = true) {
    for (const k of ['tennis', 'tape'] as const) { this.balls[k].visible = !!p && k === kind; if (p) this.balls[k].position.set(...p) }
    const L = this.lastBall; this.lastBall = p ? [...p] : null; if (p && L) { const b = this.bs, k = 16.7 / this.dt, v = (p[1] - L[1]) * k; if (b.vy < -.02 && v > .005 && p[1] < .55) b.squash = Math.min(.55, -b.vy * 7); b.vx = (p[0] - L[0]) * k; b.vy = v; b.vz = (p[2] - L[2]) * k } /* metres in a 60th of a second */ this.rolls = trail; if (p && trail) this.ribbon.push(p, p); else this.ribbon.fade()
    if (p) blobs.add(p[0], p[2], clamp(.15 + p[1] * .05, .15, .5), undefined, clamp(.95 - p[1] * .13, .22, .95), .035)
  }
  /** a disc that fills up as the moment comes and turns green while it's on. k runs 0 to 1 */
  ring(p: P3 | null, k = 0, on = false, size = .42) {
    const [a, b] = this.rings; a.visible = b.visible = !!p; if (!p) return
    for (const m of this.rings) { m.position.set(...p); (m.material as T.MeshBasicMaterial).color.set(on ? GO : '#fff') } b.scale.setScalar(size * (on ? 1.12 : 1)); a.scale.setScalar(size * (on ? 1.12 : Math.max(.02, k))); (a.material as T.MeshBasicMaterial).opacity = on ? .6 : .34; (b.material as T.MeshBasicMaterial).opacity = on ? 1 : .75
  }
  private zoneG = new T.Group(); private halo: T.Mesh[] = []; private lit = 0; private dt = 16.7
  /** Where the ball is while a swing would meet it. from is the early end, to the late end; on while the ball is in it. The ball goes green too, since that's what everyone is looking at. soon: 0 to 1 as it gets close. */
  zone(from: P3 | null, to: P3 = [0, 0, 0], on = false, strength = 1, wide = 1.5, soon = 0) {
    const b = this.lastBall; this.halo.forEach((m, i) => { m.visible = !!from && !!b && soon > 0; if (!m.visible) return; m.position.set(...b!); m.scale.setScalar(on ? .36 : .27); const q = m.material as T.MeshBasicMaterial; q.color.set(on ? GO : '#fff'); q.opacity = i ? on ? 1 : .5 * soon : on ? .55 : 0 })
    const G = this.zoneG; G.visible = !!from; if (!from) { this.lit = 0; return } const dx = to[0] - from[0], dz = to[2] - from[2], len = Math.max(.6, Math.hypot(dx, dz)); this.lit += ((on ? 1 : 0) - this.lit) * (1 - Math.exp(-this.dt / (on ? 24 : 75)))
    G.position.set((from[0] + to[0]) / 2, .045, (from[2] + to[2]) / 2); G.rotation.y = Math.atan2(dx, dz); const L = this.lit
    G.children.forEach((c, i) => { const m = c as T.Mesh, q = m.material as T.MeshBasicMaterial, e = m.userData.end; q.color.set(i < 2 ? GREEN : '#fff'); q.opacity = (i === 0 ? .2 + L * .45 : i === 1 ? .5 + L * .5 : .62 + L * .38) * strength; if (e) { m.position.set(e * (wide / 2 + .28), .01, e * len * .4); m.scale.setScalar(1.25) } else m.scale.set(wide, 1, len) })
  }
  burst(p: P3, o: { n?: number; colors?: string[]; speed?: number; up?: number; size?: number; life?: number; g?: number; spread?: number; floor?: boolean } = {}) {
    const { n = 14, colors = ['#fffbe0'], speed = 2, up = 1.5, size = .09, life = 700, g = 7, spread = 0, floor = true } = o
    for (let i = 0; i < n && this.bits.length < 420; i++) { const a = Math.random() * 6.283, s = speed * (.35 + Math.random() * .65); this.bits.push({ p: V(p[0] + (Math.random() - .5) * spread, p[1] + (Math.random() - .5) * spread * .3, p[2] + (Math.random() - .5) * spread), v: V(Math.cos(a) * s, up * (.4 + Math.random() * .8), Math.sin(a) * s), r: Math.random() * 6, w: (Math.random() - .5) * 14, size: size * (.6 + Math.random() * .8), life: 0, max: life * (.7 + Math.random() * .6), g, c: new T.Color(colors[Math.floor(Math.random() * colors.length)]), floor }) }
  }
  confetti(p: P3 = [0, 5, 0], n = 150, spread = 9) { this.burst(p, { n, colors: PARTY, speed: 2.2, up: 2.4, size: .15, life: 3200, g: 1.5, spread }) }
  dust(p: P3, n = 8) { this.puff(p, n) }

  /** soft round dust, not paper */
  puff(p: P3, n = 6, color = '#d9c79a', size = .13, up = .7) { for (let i = 0; i < n && this.puffs.length < 90; i++) { const a = Math.random() * 6.283, s = .4 + Math.random() * .9; this.puffs.push({ p: V(p[0], .05 + Math.random() * .05, p[2]), v: V(Math.cos(a) * s, up * (.3 + Math.random()), Math.sin(a) * s), r: 0, w: 0, size: size * (.5 + Math.random() * .8), life: 0, max: 380 + Math.random() * 260, g: 1, c: new T.Color(color), floor: true }) } }

  /** where a spot in the yard lands on the page, in percent, as view n sees it */
  screen(p: P3, n = 0): { x: number; y: number; on: boolean } { const w = this.views[n] ?? this.views[0], r = w.rect, v = V(...p).project(w.cam); return { x: (r[0] + (v.x + 1) / 2 * r[2]) * 100, y: (r[1] + (1 - v.y) / 2 * r[3]) * 100 * this.h / innerHeight, on: v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.1 } }

  /** the ball, its streaks, and everything in the air */
  private move(dt: number) {
    const s = dt / 1000
    if (this.rolls) this.spin += s * 14 /* not in somebody's hand */; for (const b of Object.values(this.balls)) b.rotation.set(this.spin, this.spin * .3, 0)
    { // the ball leans into its flight and flattens for a moment when it lands
      const b = this.bs, sp = Math.hypot(b.vx, b.vy, b.vz) * 60 / this.pace, st = 1 + clamp((sp - 6) * .018, 0, .3); b.squash *= Math.exp(-dt / 45); for (const g of Object.values(this.balls)) { const m = g.children[0].parent as T.Group; if (!m.visible) continue; const q = b.squash, d = V(b.vx, b.vy, b.vz); if (sp > 1) { const Q = new T.Quaternion().setFromUnitVectors(UP, d.normalize()); m.matrixAutoUpdate = false; m.matrix.compose(m.position, Q, V(1 / Math.sqrt(st) + q * .4, st - q * .62, 1 / Math.sqrt(st) + q * .4)).multiply(new T.Matrix4().makeRotationFromQuaternion(Q.clone().invert().multiply(m.quaternion))) } else m.matrixAutoUpdate = true }
      this.ribbon.age(dt); this.arc.age(dt)
      this.flashT = Math.max(0, this.flashT - dt / this.pace * Math.max(.5, this.pace) / 190); const f = this.flashT; this.flash.visible = this.wave.visible = f > 0; if (f) { const z = this.flash.userData.s; this.flash.scale.setScalar(z * (f > .8 ? .6 + (1 - f) * 2.4 : .3 + f * .9)); (this.flash.material as T.MeshBasicMaterial).opacity = Math.min(1, f * 1.6); this.wave.scale.setScalar(z * (.5 + (1 - f) * 1.9)); (this.wave.material as T.MeshBasicMaterial).opacity = f * f * .8 }
    } blobs.flush()
    this.puffs = this.puffs.filter(b => (b.life += dt) < b.max); this.puffs.forEach((b, i) => { b.v.multiplyScalar(Math.exp(-dt / 190)); b.p.addScaledVector(b.v, s); const k = b.life / b.max, o = this.o; o.position.copy(b.p); o.rotation.set(i, i, 0); o.scale.setScalar(b.size * (.5 + k * 1.1) * Math.min(1, (1 - k) * 2.2)); o.updateMatrix(); this.smoke.setMatrixAt(i, o.matrix); this.smoke.setColorAt(i, b.c) }); this.smoke.visible = this.puffs.length > 0; if (this.smoke.visible) { this.smoke.count = this.puffs.length; this.smoke.instanceMatrix.needsUpdate = true; if (this.smoke.instanceColor) this.smoke.instanceColor.needsUpdate = true }
    const o = this.o
    this.bits = this.bits.filter(b => (b.life += dt) < b.max); this.bits.forEach((b, i) => { b.v.y -= b.g * s; if (b.g < 3) b.v.multiplyScalar(Math.exp(-.9 * s)); b.p.addScaledVector(b.v, s); if (b.floor && b.p.y < .04) { b.p.y = .04; b.v.set(0, 0, 0); b.w = 0 } b.r += b.w * s; o.position.copy(b.p); o.rotation.set(b.r, b.r * .7, b.r * .4); let near = 9; for (const v of this.views) near = Math.min(near, v.cam.position.distanceTo(b.p)); o.scale.setScalar(b.size * Math.min(1, (b.max - b.life) / 260) * clamp((near - 1.1) / 1.3, 0, 1) /* never a sheet of paper over the lens */); o.updateMatrix(); this.cloud.setMatrixAt(i, o.matrix); this.cloud.setColorAt(i, b.c) }); this.cloud.visible = this.bits.length > 0; if (this.cloud.visible) { this.cloud.count = this.bits.length; this.cloud.instanceMatrix.needsUpdate = true; if (this.cloud.instanceColor) this.cloud.instanceColor.needsUpdate = true }
  }

  /** whose part of the screen the guides are for, or -1 for everyone's */ guideIn = -1
  /** called before each view is drawn, for things that look different to each player, then once with no camera when they're all done */ each: ((cam: T.PerspectiveCamera | null, n: number) => void) | null = null
  private face(cam: T.Camera, n: number) {
    const mine = this.guideIn < 0 || n === this.guideIn; for (const m of [...this.rings, ...this.halo, ...this.zoneG.children]) m.layers.set(mine ? 0 : 5)
    for (const m of [...this.rings, ...this.halo, this.wave, this.flash]) if (m.visible) { m.quaternion.copy(cam.quaternion); if (m === this.flash) m.rotateZ(m.userData.turn ?? 0); m.updateMatrixWorld() } this.ribbon.draw(cam, .1, .42); this.arc.draw(cam, 0, .5)
  }

  /** why there is no picture, or '' while there is one. The page then says so and shows the code itself. */ flat: '' | 'error' | 'lost' | 'blank' = ''; private drawn = 0
  /** Draws, and notices when nothing comes of it: an error, a lost context, or one colour all over, as when no shader works. While it's flat it looks again every two seconds, since a context can come back. */
  draw(dt: number) {
    if (CAST && this.cold && !this.primed && this.shown && !this.flat && this.built) this.built = this.building = false; if (!this.built) { void this.build(); return }
    const gl = this.r.getContext(), n = ++this.drawn; try { if (!this.lawn) { paintLawn(this.r); this.lawn = true } if (CAST && this.cold && !this.flat && !gl.isContextLost()) { this.shown++; if (!this.some(this.views[0].cam)) { this.drawn--; return } } this.render(dt); if ((n === 20 || n === 200) && !gl.isContextLost() && this.show.again()) this.changed?.('shown another way'); if (gl.isContextLost()) { if (this.flat !== 'lost') this.fell('lost') } else if (this.flat ? n % (this.hope ? 20 : 120) === 0 : n === 20 || n === 200 || n === this.look) { if (!this.blank(gl)) { this.flat = ''; this.hope = false } else if (this.flat) this.hope = false; else this.fell('blank') } } catch (e) { this.clock.stop(); if (this.flat !== 'error') { console.error(e); this.fell('error') } else if (n % 20 === 0) this.hope = false }
    if (this.first && (this.flat || this.show.up)) { this.first(); this.first = null }
    if (this.flat === 'lost' && this.hope && performance.now() - this.fellAt > 3000) this.anew()
  }
  /** the picture may still come back by itself */ hope = false; private fellAt = 0; private news = 0; private look = 0
  /** No picture any more. It's tried again with less asked of the graphics: whatever went wrong may have been too much for them. */
  private fell(why: 'lost' | 'blank' | 'error') { this.flat = why; this.hope = true; this.fellAt = performance.now(); this.level.fail(why !== 'lost'); if (why !== 'lost') this.dress(); this.changed?.(why === 'lost' ? 'the graphics gave up' : why === 'blank' ? 'nothing was drawn' : 'an error while drawing') }
  /** the browser gave the context back, or a new one: everything is sent to the graphics again as it's drawn */
  private again() { this.show.renew(); this.clock.renew(this.r.getContext() as WebGL2RenderingContext); this.dress(); this.lawn = false; this.done = new WeakSet(); this.cold = true; this.look = this.drawn + 20; this.flat = ''; this.hope = false; this.changed?.('the picture is back') }
  /** The browser didn't give it back within a few seconds, so a canvas of its own is tried, without smoothing, which takes the least memory. The game goes on where it was. */
  private anew() {
    this.fellAt = performance.now(); if (this.news++ > 1) { this.hope = false; return }
    try { const old = this.r, r = this.canvas(false); this.r = r; old.domElement.remove(); this.sun.shadow.map = null; try { old.dispose() } catch {} if (!r.getContext().isContextLost()) this.again() } catch (e) { console.error(e); if (this.news > 1) this.hope = false }
  }
  /** Only right after drawing: are nine spots across the screen all the same? */
  private blank(gl: WebGLRenderingContext | WebGL2RenderingContext) { const b = new Uint8Array(4), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, all = new Set<string>(); for (let i = 0; i < 9; i++) { gl.readPixels(W * (1 + i % 3 * 2) / 6 | 0, H * (1 + (i / 3 | 0) * 2) / 6 | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); all.add(b.join()) } return all.size < 2 }

  render(dt: number) {
    wind.value += dt / 1000 * this.pace; for (const v of this.views) v.move(dt, this.views.length === 1)
    this.move(dt * this.pace)
    if (this.kids !== this.scene.children.length) this.fit()
    if (this.cold && (this.shown++ || CAST)) this.warm(this.views[0].cam) // after the first picture, but on a TV something else is shown until all of it is done
    const R = this.r, C = this.clock, many = this.views.length > 1, sm = R.shadowMap, auto = sm.autoUpdate; R.setScissorTest(many); this.scene.updateMatrixWorld(); C.begin()
    this.views.forEach((v, i) => { const [x, y, w, h] = v.rect, a = Math.round(x * this.w), b = Math.round((1 - y - h) * this.h), c = Math.round((x + w) * this.w) - a, d = Math.round((1 - y) * this.h) - b; R.setViewport(a, b, c, d); if (many) R.setScissor(a, b, c, d); this.face(v.cam, i); this.each?.(v.cam, i); if (i) sm.autoUpdate = false; R.render(this.scene, v.cam) }); sm.autoUpdate = auto; this.each?.(null, -1) // the light is the same for everyone, so its shadows are only drawn once
    C.end(this.r.getContext().isContextLost() ? 0 : this.show.take(this.at, C.sync)); const f = C.frame(); if (this.show.copy) { f.copy = this.show.cost; f.busy += C.more = this.show.aside; this.show.aside = 0 }
    if (!this.hold && !this.flat && this.level.feed(f, C.sync, this.calm)) { this.dress(); this.show.pace(this.level.beats); this.changed?.(this.level.why) }
  }
}

/** A tapering streak. For the ball both sides are the same point and it widens to face the camera; for a swing they are the two ends of the bat. */
export class Ribbon {
  mesh: T.Mesh; private a: T.Vector3[] = []; private b: T.Vector3[] = []; private ages: number[] = []; private life = 130; private pos: Float32Array; private al: Float32Array
  constructor(color: string, private n: number, life: number) { this.life = life; const g = new T.BufferGeometry(), idx: number[] = []; this.pos = new Float32Array(n * 6); this.al = new Float32Array(n * 2); for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('al', new T.BufferAttribute(this.al, 1).setUsage(T.DynamicDrawUsage)); g.setIndex(idx)
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { c: { value: new T.Color(color) } }, vertexShader: 'attribute float al; varying float v; void main(){ v = al; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 c; varying float v; void main(){ gl_FragColor = vec4(c, v);\n#include <colorspace_fragment>\n}' })); this.mesh.frustumCulled = false; this.mesh.visible = false }
  push(a: P3, b: P3) { const p = V(...a); if (this.a[0] && this.a[0].distanceTo(p) > 2.5) this.fade(); this.a.unshift(p); this.b.unshift(V(...b)); this.ages.unshift(0); if (this.a.length > this.n) { this.a.pop(); this.b.pop(); this.ages.pop() } }
  fade() { this.a = []; this.b = []; this.ages = [] }
  age(dt: number) { for (let i = 0; i < this.ages.length; i++) this.ages[i] += dt; while (this.ages.length && this.ages.at(-1)! > this.life) { this.a.pop(); this.b.pop(); this.ages.pop() } this.mesh.visible = this.a.length > 1 }
  draw(cam: T.Camera, wide: number, alpha: number) {
    const life = this.life, m = this.a.length; if (m < 2) return
    const side = V(0, 0, 0), d = V(0, 0, 0); for (let i = 0; i < this.n; i++) { const k = Math.min(i, m - 1), p = this.a[k], q = this.b[k], f = i < m ? 1 - this.ages[k] / life : 0; if (wide) { d.copy(this.a[Math.max(0, k - 1)]).sub(this.a[Math.min(m - 1, k + 1)]); side.copy(cam.position).sub(p).cross(d).normalize().multiplyScalar(wide * f); this.pos.set([p.x + side.x, p.y + side.y, p.z + side.z, p.x - side.x, p.y - side.y, p.z - side.z], i * 6); this.al[i * 2] = this.al[i * 2 + 1] = alpha * f * Math.min(1, i / 3) } else { this.pos.set([p.x, p.y, p.z, q.x, q.y, q.z], i * 6); this.al[i * 2] = 0; this.al[i * 2 + 1] = alpha * f } }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.al.needsUpdate = true
  }
}
