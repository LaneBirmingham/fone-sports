import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Batch, V, UP, box, cyl, sph, lerp, clamp, ease, type P3 } from './build'
import { Rig, bodyMat, type Face, type Look, HEAD } from './rig'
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
  /** arms keep the pose while running */ carry?: boolean; /** m/s: wherever they're told to be, they get there on foot, unless it's somewhere else altogether */ stroll?: number; /** 0 to 1: how much of the pose shows while the legs run, for bending down to a ball on the way */ low?: number; /** how far, in radians, the phone may turn what's held away from the pose */ within?: number
  /** bring the held thing (or the hands, at 0) to a spot: at is how far along it, w how hard, 1 is exactly */ hit?: { p: P3; at: number; w: number } | null
  /** both hands on the handle */ two?: boolean
  /** sitting up to a round table: arms go over it and never through, elbows point where the pose's rk says (out, up, forward), and the right hand eases on and off its hit */ table?: Table | null
}
/** r is out to the edge; top and low are how high its faces are */ export type Table = { x: number; z: number; r: number; top: number; low: number }
const LEG = .372, ARM = .315, q0 = new T.Quaternion(), Y = UP, X1 = V(1, 0, 0), Z1 = V(0, 0, 1)

export class Person {
  g = new T.Group(); item = new T.Group(); hand = V(0, 0, 0); private rig: Rig; private items = {} as Record<Item, T.Object3D>; kind: Item = 'none'; private held = false; private late = Math.random() * 20; private last: [number, number, number, T.Vector3, T.Vector3[]] | null = null; private body: Body | null = null
  private shown = new Float32Array(30); private was = new Float32Array(30); private off = new Float32Array(30); private vel = new Float32Array(30); private pose = new Float32Array(15); private act = ''; private fresh = true
  private yaw = new Spring(); private hy = new Spring(); private hp = new Spring(); private hr = new Spring(); private sq = new Spring(); private go = new Spring(); private vx = new Spring(); private vz = new Spring(); private ax = new Spring(); private lx = 0; private lz = 0; private c = Math.random(); private t = Math.random() * 5000; private blink = 0; private lastHip = .7
  private feet = [0, 1].map(() => ({ x: 0, z: 0, y: 0, yaw: 0, k: 1, fx: 0, fz: 0, fy: 0, fyaw: 0, ms: 160, mode: '', /** through a stride: in the air, how far on it was when it joined in, and which stride */ air: false, k0: 0, n: 0, /** what's left of where it was */ rx: 0, ry: 0, rz: 0, toe: 0 })); private gait = false; private drag = [new Spring(), new Spring()]; private tx = 0; private tz = 0; private sx = 0; private sz = 0; private side = new Spring(); private push = V(0, 0, 0); private left = V(0, 0, 0); private hadHit = false; private lone = 0; private pair = 0; private pace = new Float32Array(30); private iq = new T.Quaternion(); private iq0 = new T.Quaternion(); private ip0 = V(0, 0, 0); private sink = new Spring(); private io = new T.Quaternion(); private i0 = new T.Quaternion(); private it = 1e4; private wasLive = false; private grab = new Spring(); private spot = [0, 0, 0].map(() => new Spring()); private bend = [V(0, 0, 0), V(0, 0, 0)]
  private keep: number[][]
  constructor(private scene: T.Scene, look: Look, color: string) { this.rig = new Rig(look, color); this.keep = keepOff(look); this.g.add(this.rig.g); this.make(color); this.g.userData.live = this.item.userData.live = true; scene.add(this.g, this.item); this.hold('none') }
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

  /** Where two spots along the held thing went since the last picture. At 30 pictures a second a bat turns half way round between two of them, so the streak it leaves goes through the places in between. */
  trace(a: number, b: number, f: (p: P3, q: P3) => void) {
    const n = Math.min(6, Math.ceil(this.item.quaternion.angleTo(this.iq0) / .28)) || 1, at = (y: number, k: number) => V(0, y, 0).applyQuaternion(Q1).add(Q4.copy(this.ip0).lerp(this.item.position, k)).toArray() as P3
    for (let i = 1; i <= n; i++) { Q1.copy(this.iq0).slerp(this.item.quaternion, i / n); f(at(a, i / n), at(b, i / n)) }
  }
  /** how they are right now, as a pose: a swing starts from here, wherever the phone had got to */
  now(): Pose { const T0 = this.shown, p = {} as Pose; KEYS.forEach((k, j) => p[k] = [T0[j * 3], T0[j * 3 + 1], T0[j * 3 + 2]]); const a = V(0, 1, 0).applyQuaternion(this.iq); p.rk = [a.x, a.y, a.z]; return p }

  set(o: SetOpts) {
    this.iq0.copy(this.item.quaternion); this.ip0.copy(this.item.position)
    // somebody standing about breathes just as well at half the pictures, and a crowd costs half as much
    this.late += o.dt; if (this.last && !this.fresh && !o.snap && !o.hit && !o.live && !o.table && STILL.has(o.act ?? '') && o.act === this.act && this.late < 50 && Math.abs(o.x - this.lx) + Math.abs(o.z - this.lz) < .002 && Math.abs(this.hy.v) + Math.abs(this.hp.v) + Math.abs(this.yaw.v) < .0002 /* a head that turns shows every picture */ && this.off.every(n => Math.abs(n) < .004)) { this.shade(...this.last); return }
    const dt = clamp(this.late, 1, 100), s = dt / 1000; this.late = 0; this.t += dt; const t = this.t
    // ---- how fast are we really going? legs answer to the ground, not to a clock
    if (o.stroll && !this.fresh) { const x = o.x - this.lx, z = o.z - this.lz, d = Math.hypot(x, z), m = o.stroll * s; if (d > m && d < o.stroll * .55) o = { ...o, x: this.lx + x / d * m, z: this.lz + z / d * m, yaw: d > .4 ? Math.atan2(x, z) : o.yaw } }
    let vx = (o.x - this.lx) / s, vz = (o.z - this.lz) / s; const step = Math.hypot(o.x - this.lx, o.z - this.lz), was = this.act, act = o.act ?? '', D = this.drag; if (this.fresh || step > Math.max(1.2, dt * .016)) { vx = vz = 0; this.fresh = true; this.vx = new Spring(); this.vz = new Spring(); D[0] = new Spring(); D[1] = new Spring(); this.yaw.x = o.yaw; this.yaw.v = 0; this.go.x = this.go.v = 0; this.gait = false; this.sx = o.x; this.sz = o.z } this.lx = o.x; this.lz = o.z; const fresh = this.fresh
    // a body has weight: it takes a moment to get going and to stop, though it's never behind at an even pace
    if (!fresh && step > .12 && step / s - Math.hypot(this.tx, this.tz) > 8) { D[0].x = this.sx - o.x; D[1].x = this.sz - o.z; D[0].v = D[1].v = vx = vz = 0 } else if (!fresh) { D[0].v += (this.tx - vx) / 1000; D[1].v += (this.tz - vz) / 1000 } this.tx = vx; this.tz = vz; const X0 = o.x + D[0].to(0, 105, dt), Z0 = o.z + D[1].to(0, 105, dt), gone = Math.hypot(X0 - this.sx, Z0 - this.sz); vx = (X0 - this.sx) / s; vz = (Z0 - this.sz) / s; this.sx = X0; this.sz = Z0; o = { ...o, x: X0, z: Z0 }
    this.vx.to(vx, 26, dt); this.vz.to(vz, 26, dt); const sp = Math.hypot(this.vx.x, this.vz.x), gait = sp > (this.gait ? .3 : .5) && !o.free, go = this.go.to(gait ? 1 : 0, gait ? 45 : 60, dt), ux = sp > .05 ? this.vx.x / sp : 0, uz = sp > .05 ? this.vz.x / sp : 1
    let gy = o.yaw - this.yaw.x; gy = Math.atan2(Math.sin(gy), Math.cos(gy)); if (Math.abs(gy) > 2.5 && gy * this.yaw.v < 0) gy -= Math.sign(gy) * 6.283 /* half way round, keep going the same way */; const y0 = this.yaw.x; this.yaw.to(y0 + gy, o.snap ? 40 : 75, dt); const most = .013 * dt, dy0 = this.yaw.x - y0; if (Math.abs(dy0) > most) { this.yaw.x = y0 + Math.sign(dy0) * most; this.yaw.v = Math.sign(dy0) * .013 } const yaw = this.yaw.x, cy = Math.cos(yaw), sy = Math.sin(yaw), left = fresh ? 0 : clamp(gy - (yaw - y0), -.9, .9)
    const loc = (x: number, z: number): [number, number] => [x * cy - z * sy, x * sy + z * cy]
    let p = mix(o.pose, o.pose, 0); const [dx, dz] = loc(ux, uz), S = lerp(.95, 2.45, clamp(sp / 6.5, 0, 1)), down = clamp(.64 - sp * .045, .38, .62), reach = S * down / 2, toe = [0, 0], FT = this.feet
    /** hips turn the way they're going, so legs don't cross when somebody runs sideways */ const way = Math.atan2(dx, dz), side = this.side.to(gait ? Math.abs(way) < 1.95 ? clamp(way, -1.15, 1.15) : clamp(way - Math.sign(way) * Math.PI, -.9, .9) : 0, 60, dt)
    if (gait && !this.gait) { const back = (f: { x: number; z: number }) => (f.x - o.x) * ux + (f.z - o.z) * uz; this.c = down - (back(FT[1]) < back(FT[0]) - .02 ? .5 : 0) + .001; if (this.c < 0) this.c += 1; FT.forEach((f, i) => f.n = Math.floor(this.c + i * .5)) } this.gait = gait // whichever foot is behind goes first
    if (gait) this.c += gone / S; const run = ease((sp - 1.4) / 2.4)
    if (go > .004) {
      const g = mix(p, p, 0), fast = clamp(sp / 5, .25, 1.15), turn = (this.c - down / 2) * 6.283, c2 = Math.cos(turn), hop = Math.cos(turn * 2), acc = this.ax.to(sp, 150, dt) - sp, ln = clamp(.02 + fast * .13 - acc * .03, -.08, .27), y = lerp(.008 + hop * .012, -.03 - hop * .03, run) * clamp(sp, .3, 1), fw = Math.cos(side)
      g.hip = [-c2 * .022, .8 + y, 0]; g.chest = [dx * ln * .8, 1.165 + y * 1.1, dz * ln]; g.head = [dx * ln * 1.3, 1.59 + y, dz * ln * 1.7 + .02]; g.tw = [side - c2 * .16 * fast, side * .3 + c2 * .3 * fast, c2 * .03]; g.hd = [-g.tw[1], .04, 0]
      if (!o.carry) for (const [k, q, a] of [['hr', -1, c2], ['hl', 1, -c2]] as const) { const f = Math.max(0, a), b = Math.max(0, -a); g[k] = [q * (lerp(.3, .29, run) - f * .1 * run), lerp(.79 + a * a * .03, .93 + f * .2 - b * .04, run) + y, lerp(.05, .1, run) + a * lerp(.17, .07 + .22 * fast, run) * fw]; if (this.kind === 'bat' && k === 'hr') g.rk = [-.12, .12 + a * .16, .95] }
      else for (const k of ['hr', 'hl'] as const) { g[k][1] = p[k][1] + y - hop * .012; g[k][2] += ln * .7 + c2 * .02 }
      const low = o.low ?? 0; p = mix(p, g, go * (1 - low)); if (low) p.tw[0] += side * go * low
    }
    // ---- feet belong to the ground. Down is down, wherever the body goes; a step leaves from where the foot was and lands where the body will be.
    const pf = [p.fr, p.fl]; FT.forEach((f, i) => {
      const L = pf[i], k0 = i ? 1 : -1, other = FT[1 - i], rest = Math.exp(-dt / 48)
      if (gait) {
        const c = this.c + i * .5, n = Math.floor(c), ph = c - n, a = yaw + side, k = (ph - down) / (1 - down), up = foot(ph, down, reach, .06 + sp * .034), to = ph < down ? reach - ph * S : reach + (1 - ph) * S, X = o.x + ux * to + Math.cos(a) * k0 * .09, Z = o.z + uz * to - Math.sin(a) * k0 * .09, ty = a + k0 * .08; toe[i] = up.toe * (Math.abs(way) < 1.95 ? 1 : -.3) * clamp(sp / 2, .3, 1)
        if (f.mode !== 'gait') { f.mode = 'gait'; f.air = ph >= down || f.y > .03 || f.k < 1; f.k0 = clamp(k, 0, .8); f.fx = f.x; f.fz = f.z; f.fy = f.y; f.fyaw = f.yaw }
        if (ph < down) { if (f.air || f.n !== n || fresh) { f.x = X; f.z = Z; f.yaw = ty; f.air = false; f.n = n } f.y *= Math.exp(-dt / 12); const d = Math.hypot(f.x - o.x, f.z - o.z), far = reach + .26; if (d > far) { f.x = o.x + (f.x - o.x) / d * far; f.z = o.z + (f.z - o.z) / d * far } }
        else { if (!f.air) { f.air = true; f.k0 = 0; f.fx = f.x; f.fz = f.z; f.fy = 0; f.fyaw = f.yaw } f.n = n; const q = clamp((k - f.k0) / (1 - f.k0), 0, 1), e = q * q * (3 - 2 * q); f.x = lerp(f.fx, X, e); f.z = lerp(f.fz, Z, e); f.y = f.fy * (1 - e) + up.up * Math.min(1, q * 4 + (f.k0 ? 0 : 1)); f.yaw = f.fyaw + Math.atan2(Math.sin(ty - f.fyaw), Math.cos(ty - f.fyaw)) * e }
        f.k = 1; f.rx = f.ry = f.rz = 0
      } else {
        const up = o.free || L[1] > .04, a = up ? yaw : yaw + left /* the feet lead a turn */, ca = Math.cos(a), sa = Math.sin(a), own = o.free ? 1 : 0 /* where they were told to stand, not where the body's weight has got to */, tx = o.x - D[0].x * own + L[0] * ca + L[2] * sa, tz = o.z - D[1].x * own - L[0] * sa + L[2] * ca, ty = a + k0 * .2 + p.tw[0] * .4
        if (fresh || up) { if (f.mode !== 'pose' && !fresh && f.mode) { f.rx = f.x - tx; f.ry = f.y - L[1]; f.rz = f.z - tz; f.fyaw = f.yaw - ty; f.fyaw = Math.atan2(Math.sin(f.fyaw), Math.cos(f.fyaw)) } else if (fresh) f.rx = f.ry = f.rz = f.fyaw = 0; f.mode = 'pose'; if (!fresh) { f.rx *= rest; f.ry *= rest; f.rz *= rest; f.fyaw *= rest } f.x = tx + f.rx; f.z = tz + f.rz; f.y = Math.max(0, L[1] + f.ry); f.yaw = ty + f.fyaw; f.k = 1 }
        else {
          const d = Math.hypot(tx - f.x, tz - f.z), dy = Math.abs(Math.atan2(Math.sin(ty - f.yaw), Math.cos(ty - f.yaw))), begin = (ms: number) => { f.k = 0; f.fx = f.x; f.fz = f.z; f.fy = f.y; f.fyaw = f.yaw; f.ms = ms }
          if (f.mode !== 'stand') { f.mode = 'stand'; f.rx = f.rz = 0; f.ry = f.y; if (f.y > .05 || d > .09) begin(clamp(130 + d * 200, 140, 230)); else f.k = 1 }
          if (f.k >= 1 && (d > .085 || dy > .5) && (other.k >= 1 && !(other.mode === 'pose' && other.y > .05) || d > .45)) begin(o.snap ? 110 : clamp(140 + d * 240, 150, 250))
          if (f.k < 1) { f.k = Math.min(1, f.k + dt / f.ms); const e = f.k * f.k * (3 - 2 * f.k), h = Math.min(.12, .03 + Math.hypot(tx - f.fx, tz - f.fz) * .2); f.x = lerp(f.fx, tx, e); f.z = lerp(f.fz, tz, e); f.y = Math.max(0, f.fy * (1 - e) + Math.sin(f.k * Math.PI) * h); f.yaw = f.fyaw + Math.atan2(Math.sin(ty - f.fyaw), Math.cos(ty - f.fyaw)) * e; toe[i] = Math.sin(f.k * Math.PI) * .5 * (1 - f.k) } else f.y *= Math.exp(-dt / 14)
        }
      }
      f.toe = fresh ? toe[i] : lerp(f.toe, toe[i], 1 - Math.exp(-dt / 16)); toe[i] = f.toe; const [a, b] = loc(f.x - o.x, f.z - o.z); L[0] = a; L[1] = f.y; L[2] = b
    })
    // ---- a change of action keeps the difference, and the speed it had, and lets them fade: nothing pops and nothing waits
    const T0 = this.shown, W = this.was; let j = 0, far = false; const goal = Rigv; for (const k of KEYS) { goal[j] = p[k][0]; goal[j + 1] = p[k][1]; goal[j + 2] = p[k][2]; j += 3 }
    if (!fresh) { if (act !== was) far = true; else if (!o.snap && !act) for (let i = 0; i < 15; i++) if (Math.abs(goal[i] - W[i]) > .05) { far = true; break } if (!o.snap) for (let i = 0; i < 15; i++) if (Math.abs(goal[i] - W[i] - this.pose[i]) > (i < 9 ? .07 : .17)) { far = true; break } } /* the same action, but suddenly somewhere else */ for (let i = 0; i < 15; i++) this.pose[i] = far || fresh ? 0 : goal[i] - W[i]; this.act = act
    if (fresh) { this.off.fill(0); this.vel.fill(0); this.pace.fill(0) } else if (far) for (let i = 0; i < 30; i++) { if (i > 14 && i < 21 || i > 20 && i < 24 && !o.table) { this.off[i] = this.vel[i] = 0; continue } this.off[i] = T0[i] - goal[i]; this.vel[i] = clamp(this.pace[i], -.006, .006) * (o.snap ? .4 : .8) }
    const half = o.blend ?? (o.snap ? 30 : 75), y = 1.386 / half, e = Math.exp(-y * dt); for (let i = 0; i < 30; i++) { const a = this.off[i], b = this.vel[i] + a * y; this.off[i] = (a + b * dt) * e; this.vel[i] = (this.vel[i] - b * y * dt) * e; const n = goal[i] + this.off[i]; if (!fresh) this.pace[i] = lerp(this.pace[i], (n - T0[i]) / dt, .7); T0[i] = n; W[i] = goal[i] }
    const v = (i: number) => V(T0[i], T0[i + 1], T0[i + 2]), hip = v(0), chest = v(3), head = v(6), hr = v(9), hl = v(12), f0 = [v(15), v(18)], rk = v(21), tw = v(24), hd = v(27), table = o.table, elbow = rk.clone()
    // ---- what we're holding, and getting it to the ball
    const golf = this.kind === 'club' || this.kind === 'putter', face = this.kind === 'bat' || golf ? V(1, 0, 0) : V(0, 0, 1); face.applyAxisAngle(Y, golf ? tw.y * .4 : tw.y - .35); const iy = rk.normalize(), iz = face.addScaledVector(iy, -iy.dot(face)).normalize(), want = Q1.setFromRotationMatrix(M4.makeBasis(iy.clone().cross(iz), iy, iz)); const bodyQ = Q2.setFromAxisAngle(Y, yaw)
    if (o.live) { const L = Q3.copy(bodyQ).invert().multiply(o.live); if (o.within) { const a = want.angleTo(L); if (a > o.within) L.slerp(want, 1 - o.within / a) } want.copy(L) } if (far && !table || !!o.live !== this.wasLive) { this.i0.copy(this.iq).multiply(Q3.copy(want).invert()); this.it = 0 } this.wasLive = !!o.live; this.it += dt; const ik = this.it / (o.snap ? 16 : 48); this.io.copy(q0).slerp(this.i0, fresh ? 0 : (1 + ik) * Math.exp(-ik)); if (fresh) this.i0.identity(); if (o.live && !fresh) this.iq.slerp(want.premultiply(this.io), 1 - Math.exp(-dt / 18)); else this.iq.copy(want).premultiply(this.io); const ax = V(0, 1, 0).applyQuaternion(this.iq)
    // ---- round a table: how far a spot is from the wood, and a push for anything that would touch it
    const [tx, tz] = table ? loc(table.x - o.x, table.z - o.z) : [0, 0], out = (p: T.Vector3) => Math.hypot(p.x - tx, p.z - tz) - table!.r, over = (p: T.Vector3) => Math.abs(p.y - (table!.top + table!.low) / 2) - (table!.top - table!.low) / 2, gap = (p: T.Vector3) => { const a = out(p), b = over(p); return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b) }
    const off = (p: T.Vector3, r: number) => { const g = r - gap(p); if (g <= 0) return; const a = out(p), b = over(p), n = a > 0 && b > 0 ? Math.hypot(a, b) : 0, up = n ? b / n : a > b ? 0 : 1, side = n ? a / n : 1 - up, R = a + table!.r; p.x += (p.x - tx) / R * side * g; p.z += (p.z - tz) / R * side * g; p.y += up * g }
    if (table) {
      const h = o.hit, w0 = this.grab.x; if (h) h.p.forEach((n, i) => { const s = this.spot[i]; if (fresh || w0 < .03) { s.x = n; s.v = 0 } else s.to(n, 22, dt) }); const w = fresh ? this.grab.x = h ? h.w : 0 : this.grab.to(h ? h.w : 0, h ? 85 : 95, dt)
      if (w > .001) { const [a, b] = loc(this.spot[0].x - o.x, this.spot[2].x - o.z); hr.lerp(V(a, this.spot[1].x, b), w); hr.y += Math.sin(clamp(w, 0, 1) * Math.PI) * .05; const S = V(-.215, .085, 0).applyAxisAngle(Y, tw.y).add(chest), d = hr.clone().sub(S), far = d.length() - .56; if (far > 0) { d.normalize().multiplyScalar(far); d.y *= .4; chest.add(d); head.addScaledVector(d, 1.1); hip.addScaledVector(d, .2) } }
      off(hr, .076); off(hl, .076)
    } else { // what the hands do for the ball is on top of the pose, and it fades too when the reason for it goes
      const m = V(0, 0, 0), h = o.hit, one = !!h && !!h.at && !o.two; if (h && h.w > .001) { const [a, b] = loc(h.p[0] - o.x, h.p[2] - o.z), c = h.at ? hr.clone() : hr.clone().add(hl).multiplyScalar(.5); if (h.at < 0) c.copy(hr); else c.addScaledVector(ax, h.at); m.set(a, h.p[1], b).sub(c).clampLength(0, .75).multiplyScalar(h.w) }
      if (fresh) this.left.set(0, 0, 0); else if (far || !h && this.hadHit) this.left.copy(this.push).sub(m); this.hadHit = !!h; this.left.multiplyScalar(Math.exp(-dt / (o.snap ? 26 : 55))); m.add(this.left); this.push.copy(m); this.lone = fresh ? +one : lerp(this.lone, +one, 1 - Math.exp(-dt / 60))
      if (m.lengthSq() > 1e-8) { hr.add(m); hl.addScaledVector(m, 1 - this.lone * .85); chest.addScaledVector(m, .3); head.addScaledVector(m, .25); hip.addScaledVector(m, .12); tw.x += clamp(m.x, -.3, .3) * .4 }
    }
    this.pair = fresh ? +!!o.two : lerp(this.pair, +!!o.two, 1 - Math.exp(-dt / (o.two && o.snap ? 22 : 60))); if (o.two && this.pair > .96) this.pair = 1; const grip = () => { if (this.pair > .01) hl.lerp(Q4.copy(hr).addScaledVector(ax, -.105), this.pair) }; grip()
    if (this.kind === 'bat' || golf) { const tip = hr.y + ax.y * (golf ? CLUB.putter : .85); if (tip < .02 && !golf) { const u = Math.min(.3, .02 - tip); hr.y += u; hl.y += u } } // never into the lawn
    // ---- feet and ankles, then the hips, which can only be as high as the legs allow
    const ends = f0.map((f, i) => { const k = toe[i]; let fy = FT[i].yaw - yaw; fy = Math.atan2(Math.sin(fy), Math.cos(fy)); const q = E4(k, fy, 0, 'YXZ'), piv = k > 0 ? .15 : -.09, up = V(0, 0, piv).sub(V(0, 0, piv).applyQuaternion(E4(k, 0, 0))).applyAxisAngle(Y, fy), at = f.clone().add(up).add(V(0, .057, 0)); at.y = Math.max(.05, at.y); return { q, fy, at, an: V(0, .055, -.005).applyQuaternion(q).add(at) } })
    let low = 0; for (const i of [0, 1]) { const a = ends[i].an, d = Math.min(.62, Math.hypot(a.x - hip.x - (i ? .095 : -.095), a.z - hip.z)), top = Math.sqrt((LEG * 1.99) ** 2 - d * d) + a.y + .04, k = hip.y - top; low = Math.max(low, k > .03 ? k : k > -.03 ? (k + .03) ** 2 / .12 : 0) }
    if (fresh) { this.sink.x = low; this.sink.v = 0 } low = this.sink.to(low, 24, dt); hip.y -= low; chest.y -= low * .75; head.y -= low * .65; if (!o.table && !(o.hit && o.hit.w > .5)) { hr.y -= low * .6; hl.y -= low * .6 }
    // ---- spine, neck and eyes
    const qc = new T.Quaternion(), tilt = new T.Quaternion(), turn = () => qc.copy(tilt.setFromUnitVectors(Y, Q4.copy(chest).sub(hip).normalize())).multiply(E4(0, tw.y, tw.z)), sh = (i: number) => V(i ? .215 : -.215, .085, 0).applyQuaternion(qc).add(chest); turn()
    if (!table) { // an arm is only so long: lean over first, then let go of the idea. And no hand goes through the chest.
      for (const [i, h] of [hr, hl].entries()) { const d = h.clone().sub(sh(i)), far = d.length() - .585; if (far > 0 && !(i && o.two)) { d.setLength(Math.min(.3, far)); chest.addScaledVector(d, .85); head.addScaledVector(d, .8); hip.addScaledVector(d, .3); turn() } }
      { const d = Q4.copy(chest).sub(hip), l = d.length(); if (l > .5) { d.multiplyScalar((.5 - l) / l); chest.add(d); head.add(d); turn() } } // a back only stretches so far
      const Qi = qc.clone().invert(), clear = (h: T.Vector3) => { const k = h.clone().sub(hip).dot(Q4.copy(chest).sub(hip)) / Math.max(.01, chest.distanceToSquared(hip)), fade = clamp((k + .25) / .2, 0, 1) * clamp((1.4 - k) / .2, 0, 1); if (!fade) return null; const c = hip.clone().lerp(chest, k), d = h.clone().sub(c).applyQuaternion(Qi), r = Math.hypot(d.x / .285, d.z / .225); if (r >= 1) return null; const n = V(d.x, 0, d.z + .02); n.multiplyScalar((1 / Math.max(.25, r) - 1) * fade); return n.applyQuaternion(qc) }
      if (this.pair > .5) { const n = clear(hl) ?? clear(hr); if (n) { hr.add(n); hl.add(n) } } else for (const h of [hr, hl]) { const n = clear(h); if (n) h.add(n) }
      for (const [i, h] of [hr, hl].entries()) { const a = sh(i), d = h.clone().sub(a), l = d.length(), n = l > .626 ? .626 : l < .17 ? .17 : l; if (n !== l) { d.setLength(n).add(a).sub(h); if (this.pair === 1) { hr.add(d); hl.add(d) } else h.add(d) } }
    }
    const qh = q0.clone().slerp(tilt, .45).multiply(E4(0, tw.x, 0))
    let ly = tw.y + hd.x, lp = hd.y; if (o.look) { const [a, b] = loc(o.look[0] - o.x, o.look[2] - o.z), d = Math.hypot(a, b), n = Math.atan2(a, b); ly = Math.abs(n) > 2.3 ? Math.sign(this.hy.x || n) * .75 : clamp(n, -1.25, 1.25); lp = clamp(-Math.atan2(o.look[1] - head.y, Math.max(.5, d)), -.75, .6) * (table ? .7 : 1) + hd.y * .3 }
    if (!table) { const lean = Math.atan2(chest.z - hip.z, chest.y - hip.y) * Math.cos(ly - tw.y); lp = Math.max(lp, lean - .78) } // a neck only bends back so far
    if (fresh) { this.hy.x = ly; this.hp.x = lp; this.hr.x = hd.z; this.hy.v = this.hp.v = this.hr.v = 0 } const qn = E4(this.hp.to(lp, 55, dt), this.hy.to(ly, 60, dt), this.hr.to(hd.z, 80, dt), 'YXZ')
    const neck = head.clone().sub(V(0, .02, 0)); this.rig.head.position.copy(head); this.rig.head.quaternion.copy(qn); const jaw = q0.clone().slerp(qn, .4)
    // ---- arms and legs
    /** what would take a bit of arm this thick out of the head, and whatever is worn on it */
    const hx = V(1, 0, 0).applyQuaternion(qn), hY = V(0, 1, 0).applyQuaternion(qn), hz = V(0, 0, 1).applyQuaternion(qn), skull = (px: number, py: number, pz: number, r: number) => { px -= head.x; py -= head.y; pz -= head.z; if (px * px + py * py + pz * pz > .36) return null; const x = px * hx.x + py * hx.y + pz * hx.z, y = px * hY.x + py * hY.y + pz * hY.z, z = px * hz.x + py * hz.y + pz * hz.z; let mx = 0, my = 0, mz = 0, hit = false
      for (const q of this.keep) { const X = x - q[0], Y = y - q[1], Z = z - q[2], u = X / (q[3] + r), v = Y / (q[4] + r), w = Z / (q[5] + r), e = u * u + v * v + w * w; if (e < 1) { const k = 1 / Math.max(.35, Math.sqrt(e)) - 1; mx += X * k; my += Y * k; mz += Z * k; hit = true } } return hit ? OUT.set(0, 0, 0).addScaledVector(hx, mx).addScaledVector(hY, my).addScaledVector(hz, mz) : null }
    const joint = (a: T.Vector3, b: T.Vector3, L: number, pole: T.Vector3) => { const d = b.clone().sub(a), D = Math.max(.02, d.length()), n = pole.addScaledVector(d, -pole.dot(d) / (D * D)).normalize(); return a.clone().add(b).multiplyScalar(.5).addScaledVector(n, Math.sqrt(Math.max(.0004, L * L - D * D / 4))) }
    const Qi = qc.clone().invert(), cx = V(1, 0, 0).applyQuaternion(qc), cz = V(0, 0, 1).applyQuaternion(qc), bx = chest.x - hip.x, by = chest.y - hip.y, bz = chest.z - hip.z, bb = Math.max(.01, bx * bx + by * by + bz * bz)
    /** the same for the shirt */
    const flat = (px: number, py: number, pz: number, r: number) => { px -= hip.x; py -= hip.y; pz -= hip.z; const k = (px * bx + py * by + pz * bz) / bb; if (k < -.1 || k > 1.25) return null; px -= bx * k; py -= by * k; pz -= bz * k; const x = px * cx.x + py * cx.y + pz * cx.z, z = px * cz.x + py * cz.y + pz * cz.z, u = x / (.225 + r), w = z / (.165 + r), e = u * u + w * w; if (e >= 1) return null; const g = (1 / Math.max(.4, Math.sqrt(e)) - 1) * clamp((1.25 - k) * 5, 0, 1); return OUT.set(0, 0, 0).addScaledVector(cx, x * g).addScaledVector(cz, (z + .01) * g) }
    const bent = (h: T.Vector3, i: number) => { const a = sh(i), hi = clamp((h.y - a.y - .02) * 2.2, 0, 1); a.y += hi * .035; const s = i ? 1 : -1, pole = V(lerp(.42, .95, hi) * s, lerp(-.8, -.2, hi), lerp(-.55, .1, hi)).normalize(); if (!fresh) pole.lerp(this.bend[i], Math.exp(-dt / 50)); return { a, pole: pole.applyQuaternion(qc) } }, aside = [V(0, 0, 0), V(0, 0, 0)], nod = V(0, 0, 0)
    if (!table) for (let n = 0; n < 3; n++) { // no arm goes through a head, a hat or a shirt: the hands go round, the elbows swing out and the head leans away from a shoulder
      let any = false; for (const [i, h] of [hr, hl].entries()) {
        const { a, pole } = bent(h, i), j = joint(a, h, ARM, pole.add(aside[i])), out = V(0, 0, 0), A = aside[i], up = (m: T.Vector3 | null, hand: number, elbow: number) => { if (m) { out.addScaledVector(m, hand); A.addScaledVector(m, elbow); any = true } }
        up(skull(h.x, h.y, h.z, .065), 1, 0); up(skull(lerp(j.x, h.x, .5), lerp(j.y, h.y, .5), lerp(j.z, h.z, .5), .05), .7, 3); up(skull(j.x, j.y, j.z, .055), .3, 4); for (const k of [.3, .62]) { const m = skull(lerp(a.x, j.x, k), lerp(a.y, j.y, k), lerp(a.z, j.z, k), .06); if (m) { up(m, .1, 3); const y = m.multiplyScalar(-.5); if (y.length() > .03) y.setLength(.03); head.add(y); nod.add(y) } } up(flat(j.x, j.y, j.z, .045), 0, 5); up(flat(lerp(j.x, h.x, .4), lerp(j.y, h.y, .4), lerp(j.z, h.z, .4), .04), .15, 5); up(flat(lerp(j.x, h.x, .75), lerp(j.y, h.y, .75), lerp(j.z, h.z, .75), .04), .5, 2)
        if (out.lengthSq() > 1e-8) { const l = out.length(); if (l > .12) out.multiplyScalar(.12 / l); if (this.pair > .5) { hr.add(out); hl.add(out) } else h.add(out); const d = Q4.copy(h).sub(a), L = d.length(); if (L > .635) { d.multiplyScalar(.635 / L - 1); if (this.pair > .5) { hr.add(d); hl.add(d) } else h.add(d) } } }
      if (!any) break }
    if (nod.lengthSq()) { neck.add(nod); this.rig.head.position.copy(head) }
    const arms = [hr, hl].map((h, i) => { const s = i ? 1 : -1, a = sh(i), hi = clamp((h.y - a.y + (table ? .1 : -.02)) * 2.2, 0, 1); a.y += hi * .035; const pole = table ? V(elbow.x * s, elbow.y, i ? elbow.z : -Math.abs(elbow.z)) : V(lerp(.42, .95, hi) * s, lerp(-.8, -.2, hi), lerp(-.55, .1, hi)); if (table) { const d = h.distanceTo(a); if (d < .23) h.sub(a).multiplyScalar(.23 / Math.max(.02, d)).add(a) } /* a fist can't pass through its own shoulder, and an elbow can't jump across to the other side */
      pole.normalize(); if (table) { pole.applyQuaternion(qc); if (!fresh) pole.lerp(this.bend[i], Math.exp(-dt / 45)) } else { if (!fresh) pole.lerp(this.bend[i], Math.exp(-dt / 50)); pole.applyQuaternion(qc).add(aside[i]) } let j = joint(a, h, ARM, pole.clone())
      if (table) for (let n = 0; n < 8; n++) { const g = Math.max(.1 - gap(Q4.lerpVectors(a, j, .6)), .078 - gap(j), .075 - gap(Q4.lerpVectors(j, h, .35)), .064 - gap(Q4.lerpVectors(j, h, .7))); if (g < .001) break; pole.normalize(); pole.y += g * 7; j = joint(a, h, ARM, pole.clone()) } // swing the elbow up until the whole arm is clear
      const b = this.bend[i].copy(j).sub(a).addScaledVector(Q4.copy(h).sub(a), -.5); if (b.lengthSq() < .0009) b.copy(pole); b.normalize(); if (!table) b.applyQuaternion(Qi)
      const d = h.clone().sub(j).normalize(), q = new T.Quaternion().setFromUnitVectors(Y, d.negate()); if (this.kind === 'bat' || this.kind === 'racket' || golf) i ? q.slerp(this.iq, this.pair) : q.copy(this.iq); return { a, j, b: h, pole, q } })
    const legs = ends.map(({ q, fy, at, an }, i) => { const s = i ? 1 : -1, a = V(.098 * s, -.045, 0).applyQuaternion(qh).add(hip), d = Q4.copy(an).sub(a), l = d.length(); if (l > LEG * 1.995) { d.multiplyScalar((LEG * 1.995 - l) / l); an.add(d); at.add(d); at.y = Math.max(.05, at.y) } const n = tw.x + clamp(fy - tw.x, -1.3, 1.3) * .6, pole = V(.16 * s, .05, 1).applyAxisAngle(Y, n); return { a, j: joint(a, an, LEG, pole.clone()), b: an, pole, q, foot: at } })
    this.rig.pose(this.body = { hip, chest, neck, qh, qc, qn: jaw, arms, legs, breath: Math.sin(t / 620) * .012 + clamp(sp * .004, 0, .02) })
    // ---- weight: stretch on the way up, squash on the way down
    const hv = (hip.y - this.lastHip) / s; this.lastHip = hip.y; const q = fresh ? 0 : this.sq.to(clamp(hv * .024, -.06, .05), 30, dt); this.g.scale.set(1 - q * .5, 1 + q, 1 - q * .5); this.g.position.set(o.x, 0, o.z); this.g.rotation.y = yaw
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
    this.iq0.copy(this.item.quaternion); this.ip0.copy(this.item.position); const b = this.body, on = d[a] > 0; this.g.visible = this.item.visible = on; if (!on || !b) return; if (!d[z]) z = a; this.hold(ITEMS[d[a + 1]]); this.rig.setFace(d[a + 2]); b.breath = d[a + 3]; a += 4; z += 4
    for (const p of this.parts(b)) { if (p instanceof T.Quaternion) { p.fromArray(d, a).slerp(Q1.fromArray(d, z), k); a += 4; z += 4 } else { p.set(lerp(d[a], d[z], k), lerp(d[a + 1], d[z + 1], k), lerp(d[a + 2], d[z + 2], k)); a += 3; z += 3 } }
    this.rig.pose(b); const f = V(0, 0, 1).applyQuaternion(this.g.quaternion); this.shade(this.g.position.x, this.g.position.z, Math.atan2(f.x, f.z), b.hip, b.legs.map(l => V(l.foot.x, Math.max(0, l.foot.y - .057), l.foot.z)))
  }
}
type Body = Parameters<Rig['pose']>[0]
/** round shapes no arm may be in, from the middle of the head: where, and how big. The skull and its hair, a crown, a brim */
const keepOff = (L: Look): number[][] => { const o = [[0, 0, 0, HEAD[0] + (L.hair ? .012 : 0), HEAD[1], HEAD[2]]]; if (L.hat || L.bush || L.cap) o.push([0, .17, -.03, .28, .16, .28]); if (L.hat) o.push([0, .06, -.01, .35, .05, .35]); if (L.bush) o.push([0, .1, -.01, .4, .07, .42]); if (L.cap) o.push([0, .13, .33, .15, .04, .12]); return o }
/** what the last look at an arm would move it by */ const OUT = V(0, 0, 0)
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
