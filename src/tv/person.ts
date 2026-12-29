import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Batch, V, UP, box, cyl, sph, lerp, clamp, type P3 } from './build'
import { Rig, bodyMat, type Face, type Look } from './rig'
import { KEYS, Spring, foot, mix, type Pose } from './motion'
import { POSE } from './poses'
import { SKIN, TINT, TRIM } from '../fit'
import { blobs } from './yardfx'
import { SOFT } from './fx'
export * from './poses'
export type { Face } from './rig'
export type Item = 'none' | 'racket' | 'bat' | 'ball' | 'phone' | 'club' | 'putter'

/** the four locals */
const LOCAL_LOOKS: Look[] = [
  { skin: '#efc3a0', shorts: '#8a6f9e', hair: '#f4f1ea', bun: true, specs: true, shoe: '#8a6f9e', trim: '#fff3dc', cut: 0 }, { skin: '#d99b72', shorts: '#4a5a3a', hat: '#c23b2e', belly: 1.25, bare: true, shoe: '#4a5a3a', mo: '#cfc7b8', trim: '#c23b2e', cut: 0 }, { skin: '#e2ab80', shorts: '#2f3f57', hair: '#e2b04a', tail: true, trim: '#fff3dc', cut: 1 }, { skin: '#d8a27a', shorts: '#5b4636', hair: '#7a4a24', mullet: true, bare: true, shoe: '#c23b2e', mo: '#7a4a24', trim: '#f2c14e', cut: 2 },
]
/** The neighbourhood fills any gaps in the field. */
export const LOCALS = [['Nan', '#b69ad0'], ['Uncle Baz', '#e8e2d2'], ['Shaz', '#e58fa8'], ['Davo', '#5d6470']].map(([name, color], i) => ({ name, color, look: LOCAL_LOOKS[i] }))
const SHORTS = ['#24476b', '#e9dcc0', '#3d3a36', '#c9553d', '#e9dcc0', '#33415c', '#e2cfa6', '#c98f4a']
/** the six digits from the phone, as clothes */
export function lookOf(f: string): Look { const [s, h, t, hat, e, c] = [...f].map(Number); return { skin: SKIN[s], shorts: SHORTS[c], trim: TRIM[c][0], cut: TRIM[c][1], hair: h ? TINT[t] : undefined, bun: h === 2, tail: h === 3, mullet: h === 4, hat: hat === 1 ? '#f1e4c3' : undefined, cap: hat === 2 ? '#1f6b43' : undefined, bush: hat === 3 ? '#a9774a' : undefined, band: hat === 4 ? '#e4572e' : undefined, shades: e === 1, specs: e === 2 } }

export type SetOpts = {
  x: number; z: number; yaw: number; pose: Pose; dt: number; snap?: boolean; live?: T.Quaternion | null
  /** names the action. A new name blends from wherever the body is now; the same name never blends, so timing stays exact */ act?: string
  /** ms to lose half of the difference after a change of action */ blend?: number
  /** a spot in the yard to look at */ look?: P3 | null; face?: Face
  /** feet go exactly where the pose says, rather than staying planted */ free?: boolean
  /** arms keep the pose while running */ carry?: boolean
  /** bring the held thing (or the hands, at 0) to a spot: at is how far along it, w how hard, 1 is exactly */ hit?: { p: P3; at: number; w: number } | null
  /** both hands on the handle */ two?: boolean
  /** sitting up to a round table: arms go over it and never through, elbows point where the pose's rk says (out, up, forward), and the right hand eases on and off its hit */ table?: Table | null
}
/** r is out to the edge; top and low are how high its faces are */ export type Table = { x: number; z: number; r: number; top: number; low: number }
const LEG = .372, ARM = .315, q0 = new T.Quaternion(), Y = UP, X1 = V(1, 0, 0), Z1 = V(0, 0, 1)

export class Person {
  g = new T.Group(); item = new T.Group(); hand = V(0, 0, 0); private rig: Rig; private items = {} as Record<Item, T.Object3D>; kind: Item = 'none'; private held = false; private late = Math.random() * 20; private last: [number, number, number, T.Vector3, T.Vector3[]] | null = null; private body: Body | null = null
  private shown = new Float32Array(30); private was = new Float32Array(30); private off = new Float32Array(30); private vel = new Float32Array(30); private act = ''; private fresh = true
  private yaw = new Spring(); private hy = new Spring(); private hp = new Spring(); private hr = new Spring(); private sq = new Spring(); private go = new Spring(); private vx = new Spring(); private vz = new Spring(); private ax = new Spring(); private lx = 0; private lz = 0; private c = Math.random(); private t = Math.random() * 5000; private blink = 0; private lastHip = .7
  private feet = [0, 1].map(() => ({ x: 0, z: 0, y: 0, yaw: 0, k: 1, fx: 0, fz: 0, fy: 0, fyaw: 0, ms: 160, mode: '' })); private iq = new T.Quaternion(); private io = new T.Quaternion(); private wasLive = false; private grab = new Spring(); private spot = [0, 0, 0].map(() => new Spring()); private bend = [V(0, 0, 0), V(0, 0, 0)]
  constructor(private scene: T.Scene, look: Look, color: string) { this.rig = new Rig(look, color); this.g.add(this.rig.g); this.make(color); this.g.userData.live = this.item.userData.live = true; scene.add(this.g, this.item); this.hold('none') }
  private make(color: string) {
    const V3 = (g: T.BufferGeometry, c: string, p: P3 = [0, 0, 0], r: P3 = [0, 0, 0], f = .6) => { const n = (g.index ? g.toNonIndexed() : g).rotateX(r[0]).rotateY(r[1]).rotateZ(r[2]).translate(...p), N = n.attributes.position.count, k = new T.Color(c), a = new Float32Array(N * 3); for (let i = 0; i < N; i++) a.set([k.r, k.g, k.b], i * 3); n.setAttribute('color', new T.BufferAttribute(a, 3)); n.setAttribute('facet', new T.BufferAttribute(new Float32Array(N).fill(f), 1)); n.deleteAttribute('uv'); return n }
    const grp = (n: Item, ...g: T.BufferGeometry[]) => { const o = new T.Group(); if (g.length) { const m = new T.Mesh(mergeGeometries(g), bodyMat); m.castShadow = m.receiveShadow = true; o.add(m) } this.items[n] = o; this.item.add(o); return o }
    const s = new T.Shape(); s.moveTo(-.045, .2); s.lineTo(-.082, .3); s.lineTo(-.086, .74); s.quadraticCurveTo(-.08, .84, 0, .85); s.quadraticCurveTo(.08, .84, .086, .74); s.lineTo(.082, .3); s.lineTo(.045, .2); const blade = new T.ExtrudeGeometry(s, { depth: .034, bevelEnabled: true, bevelSize: .008, bevelThickness: .012, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -.017)
    grp('bat', V3(cyl(.026, .024, .36, 8), '#e4572e', [0, .04, 0]), ...[-.08, -.02, .04, .1, .16].map(y => V3(cyl(.0285, .0285, .012, 8), '#a83a1d', [0, y, 0])), V3(blade, '#e8c98f'), V3(new T.CylinderGeometry(.0, .075, .5, 3).scale(1, 1, .45), '#d9b274', [0, .56, -.034]), V3(box(.13, .11, .006), '#e4572e', [0, .36, .032]), V3(box(.13, .03, .006), '#fffaf0', [0, .45, .032]))
    const r = grp('racket', V3(new T.TorusGeometry(.19, .021, 7, 26).scale(.86, 1.12, 1), '#f4efe4', [0, .5, 0], [0, 0, 0], .1), V3(cyl(.021, .024, .16, 8), '#f4efe4', [0, .22, 0]), V3(cyl(.03, .034, .24, 8), color, [0, .04, 0]))
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d', SOFT)!; x.strokeStyle = '#fff'; x.lineWidth = 3; for (let i = 4; i < 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.moveTo(0, i); x.lineTo(64, i); x.stroke() } const net = new T.Mesh(new T.CircleGeometry(.19, 24).scale(.86, 1.12, 1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, opacity: .75, side: T.DoubleSide, forceSinglePass: true, depthWrite: false })); net.position.y = .5; r.add(net)
    // golf clubs: a dark grip, a thin shaft, and a head that sits out toward the toe
    const stick = (n: Item, L: number, ...head: T.BufferGeometry[]) => grp(n, V3(cyl(.021, .026, .3, 8), '#2b2226', [0, .0, 0]), V3(cyl(.0115, .0115, .03, 6), color, [0, .165, 0]), V3(cyl(.0125, .015, L - .15, 6), '#dfe4e8', [0, .15 + (L - .15) / 2, 0]), ...head)
    stick('club', CLUB.club, V3(new T.BoxGeometry(.17, .085, .028).rotateX(-.3), '#c3cbd2', [.062, CLUB.club, .004]), V3(box(.03, .1, .034), '#8d979f', [-.004, CLUB.club - .02, 0])); stick('putter', CLUB.putter, V3(box(.2, .055, .075), '#e4572e', [.05, CLUB.putter, -.01]), V3(box(.03, .057, .08), '#fffaf0', [.05, CLUB.putter, -.01]))
    grp('ball', V3(sph(.24, 2), '#5a3fa0', [0, 0, 0], [0, 0, 0], .2)); grp('phone', V3(box(.17, .33, .03), '#17151c', [0, .1, 0]), V3(box(.14, .29, .01), color, [0, .1, .02])); grp('none'); for (const o of Object.values(this.items)) o.traverse(m => { m.updateMatrix(); m.matrixAutoUpdate = false })
    this.item.updateMatrixWorld = () => { const I = this.item; I.updateMatrix(); I.matrixWorld.copy(I.matrix); this.items[this.kind].updateMatrixWorld(true) } // only what's in the hand
  }
  hold(i: Item) { if (i === this.kind && this.items[i].visible && this.held) return; this.held = true; this.kind = i; for (const k in this.items) this.items[k as Item].visible = k === i }
  remove() { this.scene.remove(this.g, this.item); this.rig.dispose(); this.item.traverse(o => (o as T.Mesh).geometry?.dispose()) }
  show(on: boolean) { if (on && !this.g.visible) this.fresh = true; this.g.visible = this.item.visible = on }
  /** a spot along the held thing, in the yard */
  tip(y: number): P3 { return V(0, y, 0).applyQuaternion(this.item.quaternion).add(this.item.position).toArray() as P3 }

  set(o: SetOpts) {
    // somebody standing about breathes just as well at half the pictures, and a crowd costs half as much
    this.late += o.dt; if (this.last && !this.fresh && !o.snap && !o.hit && !o.live && !o.table && STILL.has(o.act ?? '') && o.act === this.act && this.late < 50 && Math.abs(o.x - this.lx) + Math.abs(o.z - this.lz) < .002 && this.off.every(n => Math.abs(n) < .004)) { this.shade(...this.last); return }
    const dt = clamp(this.late, 1, 100), s = dt / 1000; this.late = 0; this.t += dt; const t = this.t
    // ---- how fast are we really going? legs answer to the ground, not to a clock
    let vx = (o.x - this.lx) / s, vz = (o.z - this.lz) / s; const step = Math.hypot(o.x - this.lx, o.z - this.lz); if (this.fresh || step > .9) { vx = vz = 0; this.fresh = true; this.vx = new Spring(); this.vz = new Spring(); this.yaw.x = o.yaw; this.yaw.v = 0; this.go.x = 0 } this.lx = o.x; this.lz = o.z
    this.vx.to(vx, 28, dt); this.vz.to(vz, 28, dt); const sp = Math.hypot(this.vx.x, this.vz.x), moving = sp > .45 && !o.free, go = this.go.to(moving ? 1 : 0, moving ? 32 : 45, dt)
    let gy = o.yaw - this.yaw.x; gy = Math.atan2(Math.sin(gy), Math.cos(gy)); this.yaw.to(this.yaw.x + gy, o.snap ? 34 : 62, dt); const yaw = this.yaw.x, cy = Math.cos(yaw), sy = Math.sin(yaw)
    const loc = (x: number, z: number): [number, number] => [x * cy - z * sy, x * sy + z * cy]
    let p = mix(o.pose, o.pose, 0); const [dx, dz] = sp > .05 ? loc(this.vx.x / sp, this.vz.x / sp) : [0, 1]
    const S = lerp(.95, 2.35, clamp(sp / 6.5, 0, 1)), down = clamp(.64 - sp * .045, .36, .62), reach = S * down / 2; let toe = [0, 0]
    if (!this.fresh && moving) this.c += step / S; const fr = foot(this.c, down, reach, .07 + sp * .034), fl = foot(this.c + .5, down, reach, .07 + sp * .034)
    if (go > .01) {
      const w = Math.sin(this.c * 6.283), g = mix(p, p, 0), fast = clamp(sp / 5, .25, 1.2), hop = Math.cos((this.c - down / 2) * 12.566), acc = this.ax.to(sp, 160, dt) - sp, ln = clamp(.03 + fast * .1 - acc * .035, -.1, .26)
      g.fr = [-.085 + dx * fr.along, fr.up, dz * fr.along]; g.fl = [.085 + dx * fl.along, fl.up, dz * fl.along]; toe = [fr.toe * dz, fl.toe * dz]; const y = -.045 - fast * .03 - hop * .032 * fast
      g.hip = [-Math.cos(this.c * 6.283 - down * 3.14) * .025, .72 + y, 0]; g.chest = [dx * ln * .8, 1.12 + y * 1.1, dz * ln]; g.head = [dx * ln * 1.3, 1.545 + y * 1.0, dz * ln * 1.75 + .02]; const c2 = Math.cos(this.c * 6.283); g.tw = [-c2 * .2 * dz * fast, c2 * .34 * dz * fast, w * .03]; g.hd = [-g.tw[1], .04, 0]
      if (!o.carry) { const a = c2 * dz; g.hr = [-.27 + Math.max(0, -a) * .06, .96 + y + Math.max(0, -a) * .24 * fast, .08 - a * .34 * fast]; g.hl = [.27 - Math.max(0, a) * .06, .96 + y + Math.max(0, a) * .24 * fast, .08 + a * .34 * fast]; g.rk = [-.25, .75, .5] }
      else for (const k of ['hr', 'hl'] as const) { g[k][1] = p[k][1] + y - hop * .02; g[k][2] += ln * .7 + c2 * .03 }
      p = mix(p, g, go)
    }
    // ---- feet: planted until the body has moved on, then a quick step to catch up
    const pf = [p.fr, p.fl]; this.feet.forEach((f, i) => {
      const L = pf[i], tx = o.x + L[0] * cy + L[2] * sy, tz = o.z - L[0] * sy + L[2] * cy, ty = yaw + (i ? .2 : -.2) + p.tw[0] * .4, other = this.feet[1 - i]
      if (this.fresh || o.free || go > .5 || L[1] > .04) { const m = go > .5 ? 'run' : 'pose'; if (f.mode !== m && !this.fresh && f.mode) { const n = i ? 18 : 15; this.carry(n, L, 3) } f.mode = m; f.x = tx; f.z = tz; f.y = L[1]; f.yaw = ty; f.k = 1; return }
      if (f.mode !== 'stand') { f.mode = 'stand'; f.k = 0; f.fx = f.x; f.fz = f.z; f.fy = f.y; f.fyaw = f.yaw; f.ms = 130 }
      const d = Math.hypot(tx - f.x, tz - f.z), dy = Math.abs(Math.atan2(Math.sin(ty - f.yaw), Math.cos(ty - f.yaw)))
      if (f.k >= 1 && (d > .075 || dy > .5) && (other.k >= 1 || o.snap || d > .4)) { f.k = 0; f.fx = f.x; f.fz = f.z; f.fy = 0; f.fyaw = f.yaw; f.ms = o.snap ? 85 : clamp(120 + d * 240, 130, 230) }
      if (f.k < 1) { f.k = Math.min(1, f.k + dt / f.ms); const e = f.k * f.k * (3 - 2 * f.k), h = Math.min(.12, .03 + Math.hypot(tx - f.fx, tz - f.fz) * .2); f.x = lerp(f.fx, tx, e); f.z = lerp(f.fz, tz, e); f.y = Math.max(0, f.fy * (1 - e) + Math.sin(f.k * Math.PI) * h); f.yaw = f.fyaw + Math.atan2(Math.sin(ty - f.fyaw), Math.cos(ty - f.fyaw)) * e; toe[i] = Math.sin(f.k * Math.PI) * .5 * (1 - f.k) }
      const [a, b] = loc(f.x - o.x, f.z - o.z); L[0] = a; L[1] = f.y; L[2] = b
    })
    // ---- a change of action keeps the difference and lets it fade, so nothing pops and nothing waits
    const T0 = this.shown, W = this.was; let j = 0, far = 0; const goal = Rigv; for (const k of KEYS) { goal[j] = p[k][0]; goal[j + 1] = p[k][1]; goal[j + 2] = p[k][2]; j += 3 }
    const act = o.act ?? ''; if (!this.fresh) { if (act !== this.act) far = 1; else if (!o.snap && !act) for (let i = 0; i < 15; i++) if (Math.abs(goal[i] - W[i]) > .05) { far = 1; break } } this.act = act
    if (this.fresh) { this.off.fill(0); this.vel.fill(0) } else if (far) for (let i = 0; i < 30; i++) { if (i > 14 && i < 21 && !o.free) continue; this.off[i] = T0[i] - goal[i]; this.vel[i] *= .4 }
    const y = 1.386 / (o.blend ?? (o.snap ? 24 : 62)), e = Math.exp(-y * dt); for (let i = 0; i < 30; i++) { const a = this.off[i], b = this.vel[i] + a * y; this.off[i] = (a + b * dt) * e; this.vel[i] = (this.vel[i] - b * y * dt) * e; T0[i] = goal[i] + this.off[i]; W[i] = goal[i] }
    const v = (i: number) => V(T0[i], T0[i + 1], T0[i + 2]), hip = v(0), chest = v(3), head = v(6), hr = v(9), hl = v(12), f0 = [v(15), v(18)], rk = v(21), tw = v(24), hd = v(27), table = o.table, elbow = rk.clone()
    // ---- what we're holding, and getting it to the ball
    const golf = this.kind === 'club' || this.kind === 'putter', face = this.kind === 'bat' || golf ? V(1, 0, 0) : V(0, 0, 1); face.applyAxisAngle(Y, golf ? tw.y * .4 : tw.y - .35); const iy = rk.normalize(), iz = face.addScaledVector(iy, -iy.dot(face)).normalize(), want = Q1.setFromRotationMatrix(M4.makeBasis(iy.clone().cross(iz), iy, iz)); const bodyQ = Q2.setFromAxisAngle(Y, yaw)
    if (o.live) want.copy(bodyQ).invert().multiply(o.live); if (!!o.live !== this.wasLive) { this.io.copy(this.iq).multiply(Q3.copy(want).invert()); this.wasLive = !!o.live } this.io.slerp(q0, 1 - Math.exp(-dt / (o.snap ? 20 : 45))); if (this.fresh) this.io.identity(); if (o.live && !this.fresh) this.iq.slerp(want, 1 - Math.exp(-dt / 18)); else this.iq.copy(want).premultiply(this.io); const ax = V(0, 1, 0).applyQuaternion(this.iq)
    // ---- round a table: how far a spot is from the wood, and a push for anything that would touch it
    const [tx, tz] = table ? loc(table.x - o.x, table.z - o.z) : [0, 0], out = (p: T.Vector3) => Math.hypot(p.x - tx, p.z - tz) - table!.r, over = (p: T.Vector3) => Math.abs(p.y - (table!.top + table!.low) / 2) - (table!.top - table!.low) / 2, gap = (p: T.Vector3) => { const a = out(p), b = over(p); return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b) }
    const off = (p: T.Vector3, r: number) => { const g = r - gap(p); if (g <= 0) return; const a = out(p), b = over(p), n = a > 0 && b > 0 ? Math.hypot(a, b) : 0, up = n ? b / n : a > b ? 0 : 1, side = n ? a / n : 1 - up, R = a + table!.r; p.x += (p.x - tx) / R * side * g; p.z += (p.z - tz) / R * side * g; p.y += up * g }
    if (table) {
      const h = o.hit, w0 = this.grab.x; if (h) h.p.forEach((n, i) => { const s = this.spot[i]; if (this.fresh || w0 < .03) { s.x = n; s.v = 0 } else s.to(n, 22, dt) }); const w = this.fresh ? this.grab.x = h ? h.w : 0 : this.grab.to(h ? h.w : 0, h ? 85 : 95, dt)
      if (w > .001) { const [a, b] = loc(this.spot[0].x - o.x, this.spot[2].x - o.z); hr.lerp(V(a, this.spot[1].x, b), w); hr.y += Math.sin(clamp(w, 0, 1) * Math.PI) * .05; const S = V(-.215, .085, 0).applyAxisAngle(Y, tw.y).add(chest), d = hr.clone().sub(S), far = d.length() - .56; if (far > 0) { d.normalize().multiplyScalar(far); d.y *= .4; chest.add(d); head.addScaledVector(d, 1.1); hip.addScaledVector(d, .2) } }
      off(hr, .076); off(hl, .076)
    } else if (o.hit && o.hit.w > .001) { const [a, b] = loc(o.hit.p[0] - o.x, o.hit.p[2] - o.z), m = V(a, o.hit.p[1], b), c = o.hit.at ? hr.clone() : hr.clone().add(hl).multiplyScalar(.5); if (o.hit.at < 0) c.copy(hr); else c.addScaledVector(ax, o.hit.at); m.sub(c).clampLength(0, .75).multiplyScalar(o.hit.w); hr.add(m); hl.addScaledVector(m, o.two || !o.hit.at ? 1 : .15); chest.addScaledVector(m, .3); head.addScaledVector(m, .25); hip.addScaledVector(m, .12); tw.x += clamp(m.x, -.3, .3) * .4 }
    if (o.two) hl.copy(hr).addScaledVector(ax, -.105)
    // ---- hips can only be as high as the legs allow
    for (const i of [0, 1]) { const d = Math.hypot(f0[i].x - hip.x - (i ? .095 : -.095), f0[i].z - hip.z), top = Math.sqrt(Math.max(.05, (LEG * 2) ** 2 - d * d)) + f0[i].y + .13; if (hip.y > top) { const k = (hip.y - top) * .85; hip.y -= k; chest.y -= k * .7; head.y -= k * .6 } }
    // ---- spine, neck and eyes
    const spine = chest.clone().sub(hip).normalize(), tilt = new T.Quaternion().setFromUnitVectors(Y, spine), qc = tilt.clone().multiply(E4(0, tw.y, tw.z)), qh = q0.clone().slerp(tilt, .45).multiply(E4(0, tw.x, 0))
    let ly = tw.y + hd.x, lp = hd.y; if (o.look) { const [a, b] = loc(o.look[0] - o.x, o.look[2] - o.z), d = Math.hypot(a, b); ly = clamp(Math.atan2(a, b), -1.35, 1.35); if (Math.abs(Math.atan2(a, b)) > 2.4) ly *= .5; lp = clamp(-Math.atan2(o.look[1] - head.y, Math.max(.5, d)), -.75, .6) * (table ? .7 : 1) + hd.y * .3 }
    if (this.fresh) { this.hy.x = ly; this.hp.x = lp; this.hr.x = hd.z } const qn = E4(this.hp.to(lp, 48, dt), this.hy.to(ly, 52, dt), this.hr.to(hd.z, 80, dt), 'YXZ')
    const neck = head.clone().sub(V(0, .02, 0)); this.rig.head.position.copy(head); this.rig.head.quaternion.copy(qn); const jaw = q0.clone().slerp(qn, .4)
    // ---- arms and legs
    const joint = (a: T.Vector3, b: T.Vector3, L: number, pole: T.Vector3) => { const d = b.clone().sub(a), D = Math.max(.02, d.length()), n = pole.addScaledVector(d, -pole.dot(d) / (D * D)).normalize(); return a.clone().add(b).multiplyScalar(.5).addScaledVector(n, Math.sqrt(Math.max(.0004, L * L - D * D / 4))) }
    const arms = [hr, hl].map((h, i) => { const s = i ? 1 : -1, a = V(.215 * s, .085, 0).applyQuaternion(qc).add(chest), hi = clamp((h.y - a.y + .1) * 2.2, 0, 1); a.y += hi * .035; const pole = (table ? V(elbow.x * s, elbow.y, i ? elbow.z : -Math.abs(elbow.z)) : V(lerp(.45, .95, hi) * s, lerp(-.75, -.25, hi), lerp(-.6, -.15, hi))).applyQuaternion(qc); if (table) { const d = h.distanceTo(a); if (d < .23) h.sub(a).multiplyScalar(.23 / Math.max(.02, d)).add(a); pole.normalize(); if (!this.fresh) pole.lerp(this.bend[i], Math.exp(-dt / 45)) } /* a fist can't pass through its own shoulder, and an elbow can't jump across to the other side */ let j = joint(a, h, ARM, pole.clone())
      if (table) for (let n = 0; n < 8; n++) { const g = Math.max(.1 - gap(Q4.lerpVectors(a, j, .6)), .078 - gap(j), .075 - gap(Q4.lerpVectors(j, h, .35)), .064 - gap(Q4.lerpVectors(j, h, .7))); if (g < .001) break; pole.normalize(); pole.y += g * 7; j = joint(a, h, ARM, pole.clone()) } // swing the elbow up until the whole arm is clear
      if (table) this.bend[i].copy(j).sub(a).addScaledVector(Q4.copy(h).sub(a), -.5).normalize()
      const d = h.clone().sub(j).normalize(); const q = (i === 0 || o.two) && (this.kind === 'bat' || this.kind === 'racket' || golf) ? this.iq.clone() : new T.Quaternion().setFromUnitVectors(Y, d.negate()); return { a, j, b: h, pole, q } })
    const legs = f0.map((f, i) => { const s = i ? 1 : -1, a = V(.098 * s, -.045, 0).applyQuaternion(qh).add(hip), k = toe[i], F = this.feet[i], fy = o.free || go > .5 ? (i ? .14 : -.14) + tw.x * .4 : F.yaw - yaw, q = E4(k, fy, 0, 'YXZ'), piv = k > 0 ? .15 : -.09, up = V(0, 0, piv).sub(V(0, 0, piv).applyQuaternion(E4(k, 0, 0))).applyAxisAngle(Y, fy), at = f.clone().add(up).add(V(0, .057, 0)); at.y = Math.max(.05, at.y); const an = V(0, .055, -.005).applyQuaternion(q).add(at), pole = V(.16 * s + Math.sin(fy) * .6, .05, 1).applyQuaternion(qh); return { a, j: joint(a, an, LEG, pole.clone()), b: an, pole, q, foot: at } })
    this.rig.pose(this.body = { hip, chest, neck, qh, qc, qn: jaw, arms, legs, breath: Math.sin(t / 620) * .012 + clamp(sp * .004, 0, .02) })
    // ---- weight: stretch on the way up, squash on the way down
    const hv = (hip.y - this.lastHip) / s; this.lastHip = hip.y; const q = this.fresh ? 0 : this.sq.to(clamp(hv * .03, -.075, .06), 26, dt); this.g.scale.set(1 - q * .5, 1 + q, 1 - q * .5); this.g.position.set(o.x, 0, o.z); this.g.rotation.y = yaw
    // ---- where they touch the ground
    this.shade(...this.last = [o.x, o.z, yaw, hip, f0])
    // ---- faces
    this.blink -= dt; if (this.blink < -110) this.blink = 1400 + Math.random() * 3200; const F = o.face ?? 'calm', glance = F === 'calm' && !o.look ? Math.sin(t / 1900) > .82 ? 'left' : Math.sin(t / 2300 + 2) > .86 ? 'right' : F : F; this.rig.setFace(this.blink < 0 && F !== 'grin' && F !== 'effort' && F !== 'wince' ? 'blink' : glance)
    this.g.updateMatrixWorld(); this.g.localToWorld(this.hand.copy(hr)); this.item.position.copy(this.hand); this.item.quaternion.copy(this.iq).premultiply(bodyQ); this.fresh = false
  }
  private shade(x: number, z: number, yaw: number, hip: T.Vector3, feet: T.Vector3[]) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), h = clamp(1 - Math.min(feet[0].y, feet[1].y) * 2.2, .25, 1); blobs.add(x + (hip.x * cy + hip.z * sy), z + (-hip.x * sy + hip.z * cy), .5, .4, .5 * h, .028, yaw)
    for (const f of feet) if (f.y < .2) blobs.add(x + f.x * cy + (f.z + .05) * sy, z - f.x * sy + (f.z + .05) * cy, .17, .24, .75 * (1 - f.y * 5), .032, yaw)
  }
  /** Everything a finished pose is made of, in a fixed order, so it can be put on tape and played back. */
  private parts(b: Body): (T.Vector3 | T.Quaternion)[] { return [b.hip, b.chest, b.neck, b.qh, b.qc, b.qn, ...b.arms.flatMap(l => [l.a, l.j, l.b, l.pole, l.q]), ...b.legs.flatMap(l => [l.a, l.j, l.b, l.pole, l.q, l.foot]), this.rig.head.position, this.rig.head.quaternion, this.g.position, this.g.quaternion, this.g.scale, this.item.position, this.item.quaternion] }
  save(to: Float32Array, at: number) { const b = this.body; to[at] = b && this.g.visible ? 1 : 0; if (!b) return; to[at + 1] = ITEMS.indexOf(this.kind); to[at + 2] = this.rig.faceNow; to[at + 3] = b.breath; at += 4; for (const p of this.parts(b)) { p.toArray(to, at); at += p instanceof T.Quaternion ? 4 : 3 } }
  /** a pose from tape, k of the way from one frame to the next */
  load(d: Float32Array, a: number, z: number, k: number) {
    const b = this.body, on = d[a] > 0; this.g.visible = this.item.visible = on; if (!on || !b) return; if (!d[z]) z = a; this.hold(ITEMS[d[a + 1]]); this.rig.setFace(d[a + 2]); b.breath = d[a + 3]; a += 4; z += 4
    for (const p of this.parts(b)) { if (p instanceof T.Quaternion) { p.fromArray(d, a).slerp(Q1.fromArray(d, z), k); a += 4; z += 4 } else { p.set(lerp(d[a], d[z], k), lerp(d[a + 1], d[z + 1], k), lerp(d[a + 2], d[z + 2], k)); a += 3; z += 3 } }
    this.rig.pose(b); const f = V(0, 0, 1).applyQuaternion(this.g.quaternion); this.shade(this.g.position.x, this.g.position.z, Math.atan2(f.x, f.z), b.hip, b.legs.map(l => V(l.foot.x, Math.max(0, l.foot.y - .057), l.foot.z)))
  }
  private carry(i: number, to: P3, n: number) { for (let k = 0; k < n; k++) { this.off[i - 0 + k - 0] = this.shown[i + k] - to[k]; this.vel[i + k] = 0 } }
}
type Body = Parameters<Rig['pose']>[0]
/** standing or sitting about */ const STILL = new Set(['idle', 'bench', 'sit', 'wait'])
const ITEMS: Item[] = ['none', 'racket', 'bat', 'ball', 'phone', 'club', 'putter']
/** how far down each club its head is */ export const CLUB = { club: .82, putter: .8 }
/** numbers in one saved pose */ export const SAVED = 4 + 9 + 12 + 2 * 16 + 2 * 19 + 7 + 10 + 7
const Rigv = new Float32Array(30), Q1 = new T.Quaternion(), Q2 = new T.Quaternion(), Q3 = new T.Quaternion(), Q4 = V(0, 0, 0), M4 = new T.Matrix4(), E4 = (x: number, y: number, z: number, o: T.EulerOrder = 'YXZ') => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, o))

/** A blue heeler who thinks every ball is hers. */
export class Dog {
  g = new T.Group(); mouth = V(0, 0, 0); private was = 0; private legs: T.Mesh[] = []; private tail: T.Mesh; private head = new T.Group(); private body = new T.Group(); private ears: T.Mesh[] = []; private yaw = new Spring(); private c = 0; private bank = new Spring()
  constructor(scene: T.Scene) {
    const put = (b: Batch, p: P3 = [0, 0, 0], par: T.Object3D = this.body) => { const m = b.mesh(); m.position.set(...p); par.add(m); return m }, one = (g: T.BufferGeometry, c: string, p: P3, par?: T.Object3D) => put(new Batch().add(g, c), p, par), B = '#6f7f92', D = '#4c5866', C = '#d9b48a', K = '#1d1a1c' // what moves together is one mesh
    this.g.add(this.body); put(new Batch().add(new T.CapsuleGeometry(.15, .36, 3, 8).rotateX(Math.PI / 2), B, [0, .42, 0]).add(new T.CapsuleGeometry(.125, .3, 3, 7).rotateX(Math.PI / 2).scale(1, .7, 1), D, [0, .5, -.06]).add(sph(.13), C, [0, .38, .24])); this.tail = one(cyl(.018, .045, .34, 6).translate(0, .16, 0), D, [0, .5, -.3])
    for (const [x, z] of [[-.085, .2], [.085, .2], [-.085, -.2], [.085, -.2]]) this.legs.push(one(cyl(.05, .034, .34, 6).translate(0, -.16, 0), C, [x, .33, z]))
    this.head.position.set(0, .62, .34); this.body.add(this.head); const h = new Batch().add(sph(.135), B).add(sph(.09), D, [0, .03, .02], [0, 0, 0], [1.35, .9, 1]).add(cyl(.045, .075, .17, 7).rotateX(Math.PI / 2), C, [0, -.04, .15]).add(sph(.028), K, [0, -.02, .24])
    for (const s of [-1, 1]) { this.ears.push(one(new T.ConeGeometry(.055, .15, 4).translate(0, .06, 0), D, [s * .085, .09, -.03], this.head)); h.add(sph(.021), K, [s * .06, .035, .112]) } put(h, undefined, this.head); this.g.userData.live = true; scene.add(this.g)
  }
  set(x: number, z: number, yaw: number, speed: number, t: number, asleep = false) {
    let d = yaw - this.yaw.x; d = Math.atan2(Math.sin(d), Math.cos(d)); const dt = this.was ? clamp(t - this.was, 0, 100) : 16.7; this.was = t; this.yaw.to(this.yaw.x + d, 55, dt); const run = clamp(speed / 5, 0, 1); this.c += speed * dt / 1500; const w = this.c * 6.283, hop = run * Math.max(0, Math.sin(w)) * .13; this.g.position.set(x, 0, z); this.g.rotation.y = this.yaw.x
    this.body.position.y = asleep ? -.24 : hop; this.body.rotation.set(run * Math.cos(w) * .2, 0, clamp(-this.yaw.v * 22, -.3, .3)); this.body.scale.set(1, 1, 1 + run * Math.sin(w - .6) * .1)
    this.legs.forEach((l, i) => l.rotation.x = asleep ? 1.45 * (i < 2 ? -1 : 1) : i < 2 ? run * (Math.sin(w + (i ? .35 : 0)) * 1.05) : run * (Math.sin(w + 2.6 + (i > 2 ? .35 : 0)) * 1.05)); this.tail.rotation.set(asleep ? -1.6 : -.75 - run * .5, 0, asleep ? 0 : Math.sin(t / 60) * .55)
    this.head.rotation.x = asleep ? .55 : -run * Math.cos(w) * .16; this.head.position.y = asleep ? .5 : .62; this.ears.forEach((e, i) => e.rotation.set(-run * .5 - run * Math.cos(w) * .3, 0, (i ? -1 : 1) * (asleep ? -.3 : Math.sin(t / 2100 + i) > .97 ? .5 : 0)))
    this.g.updateMatrixWorld(); this.head.localToWorld(this.mouth.set(0, -.06, .27)); blobs.add(x, z, .26, .48, .62 * (1 - hop * 3), .03, this.yaw.x)
  }
}
