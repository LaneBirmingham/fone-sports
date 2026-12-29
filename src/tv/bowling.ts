import * as T from 'three'
import { Bowling, card, running, type BowlingEvent } from '../sports/bowling-rules'
import { Timing } from '../sports/timing'
import { sfx } from '../sound'
import { Batch, clamp, ease, lerp, sph, type P3 } from './build'
import { Dashes, blobs } from './yardfx'
import { LANE, lanesAt } from './yard'
import { POSE, bob, clap, jump, pump, tenpin, type Face, rue, sway } from './person'
import { Stroke, glide, track } from './motion'
import { Curl, bent } from './gauge'
import { any, esc, type Ctx, type Cue, type Rank, type Sport, type Todo, type Who } from './sport'

// The physics engine is big and only bowling wants it, so it loads once somebody picks that.
let RAPIER: any, ready: Promise<void> | null = null; export const loadPhysics = () => ready ??= import('@dimforge/rapier3d-compat').then(async m => { RAPIER = m.default ?? m; await RAPIER.init({}); rehearse() }).catch(e => { ready = null /* next time it may be there */; throw e })
/** One throw that nobody sees: the engine's first steps take ages while the browser gets to know it, and that's better now than when a ball first rolls. */
function rehearse() { let t = 0; const B = new Bowling(RAPIER, [{ id: '', name: '' }], 1, new Timing(), () => {}, 0); while (B.phase as string !== 'aim') B.tick(t += 100); B.swing('', 1, t); B.confirm('', 1, 1, 0); for (let i = 0; i < 26 && B.phase as string !== 'show'; i++) B.tick(t += 50); B.free() }
const K = LANE.k, at = (p: number[]): P3 => [p[0] * K, p[1] * K + .02, p[2] * K + LANE.foul], NAMES = ['', 'Strike!', 'Double!', 'Turkey!', 'Four in a row!', 'Five in a row!']
const store = { get: (k: string) => { try { return +(localStorage.getItem(k) ?? 0) } catch { return 0 } }, set: (k: string, v: number) => { try { localStorage.setItem(k, String(v)) } catch {} } }

/** One path, its pins and whoever is bowling on it. v is the part of the screen it has, ox where the path is. */
class Lane {
  B: Bowling; private curl = new Curl(); private g = new T.Group(); private pins: T.InstancedMesh; private o = new T.Object3D(); private ball: T.Mesh; private line: Dashes; private was = 0; private z = 5.1; private z0 = 5.1; private thrown = 0; private stroke = new Stroke(); private bodyX = 0; private strikeT = -1e9; private spareT = -1e9; private turnT = 0; private lastPin = 0; private fresh = true; private hitT = -1e9; private quiet = 0; private idleT = 0; private best = 0; private frames: number
  private at = (p: number[]): P3 => { const q = at(p); q[0] += this.ox; return q }
  constructor(private x: Ctx, private people: Who[], private v: number, private n: number, private ox: number, t: number) {
    const S = x.stage; this.g.position.x = ox; this.g.userData.live = true; S.scene.add(this.g); this.bodyX = ox; this.frames = x.quick ? 5 : 10; this.best = store.get('fs-best-' + this.frames)
    const pr = [[0, 0], [.026, 0], [.03, .02], [.045, .06], [.06, .115], [.056, .155], [.036, .21], [.0235, .25], [.024, .275], [.032, .315], [.033, .34], [.024, .368], [0, .381]].map(([r, y]) => new T.Vector2(r * K, y * K)), geo = new T.LatheGeometry(pr, 14), y = geo.attributes.position, c = new Float32Array(y.count * 3), white = new T.Color('#fffaf0'), red = new T.Color('#d5382c')
    for (let i = 0; i < y.count; i++) { const h = y.getY(i) / K, k = h > .22 && h < .28 ? red : white; c.set([k.r, k.g, k.b], i * 3) } geo.setAttribute('color', new T.BufferAttribute(c, 3)); const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .5 })
    this.pins = new T.InstancedMesh(geo, mat, 10); this.pins.castShadow = this.pins.receiveShadow = true; this.pins.frustumCulled = false; this.g.add(this.pins)
    const all = new Batch().add(sph(.108 * K, 3), '#5a3fa0'); for (const [a, b] of [[.05, 0], [-.05, 0], [0, .09]]) all.add(sph(.03), '#1d1530', [a, .215, b]); this.ball = all.mesh(true, new T.MeshStandardMaterial({ vertexColors: true, roughness: .28 })); this.ball.receiveShadow = false; this.g.add(this.ball)
    this.line = new Dashes(9, .12, .46, .034, new T.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: .85, depthWrite: false })); this.g.add(this.line.g)
    this.B = new Bowling(RAPIER, people.map(p => ({ id: p.id, name: p.name })), this.frames, x.timing, e => this.on(e), t); this.B.gate = n > 1; this.shot([n > 1 ? 1.6 : 4, 4, 9], [0, .6, -6], 40, 0)
  }
  /** a camera on this lane; a tall, narrow view has to look wider to fit the same people in */
  private shot(e: P3, a: P3, fov: number, ms: number) { const tall = this.n === 2 || this.n === 3; this.x.stage.shot([e[0] * (tall ? .62 : 1) + this.ox, e[1], e[2]], [a[0] + this.ox, a[1], a[2]], fov * (tall ? this.n === 3 ? 1.42 : 1.26 : 1), ms, this.v) }
  private say(big: string, sub = '', ms = 1300) { this.x.say(big, sub, ms, this.n > 1 ? this.v : undefined) }
  get idle() { return this.B.phase === 'wait' || this.B.phase === 'over' }
  resume(t: number) { this.B.resume(t) }
  actor(phone: string) { const mine = this.people.filter(p => p.phone === phone); return (mine.find(p => p.id === this.B.who.id) ?? this.soonest(mine.map(p => p.id)))?.id ?? null }
  private soonest(ids: string[]) { const P = this.people, a = this.B.at; for (let i = 1; i <= P.length; i++) { const p = P[(a + i) % P.length]; if (ids.includes(p.id)) return p } return null }
  has(id: string) { return this.people.some(p => p.id === id) }
  swing(id: string, n: number, t: number, late: number) { this.B.swing(id, n, t, late) }
  confirm(id: string, n: number, power: number, twist: number) { this.B.confirm(id, n, power, twist); this.x.log({ bowl: { id, n, power: +power.toFixed(2), twist, hook: +this.B.hook.toFixed(2) } }) }
  aim(id: string, d: number, t: number) { this.B.aim(id, d, t) }
  /** a throw too soft to count: say so, and the phone takes the next one like it */
  weak(id: string) { if (id === this.B.who.id && this.B.phase === 'aim') this.say('', 'A bit harder', 1500) }
  cue(id: string, slow: string[]): Cue {
    const B = this.B, base = { quit: true }; if (this.idle) return { ...base, mode: 'tap', big: B.phase === 'over' ? `${running(B.bowlers[0].rolls, this.frames)} all up` : slow.length ? 'Nice one' : 'Next frame', sub: slow.length ? `Waiting for ${slow.join(' and ')}` : 'Here we go', key: 'w' }
    if (B.who.id !== id) { const next = this.people[(B.at + 1) % B.bowlers.length].id === id; return { ...base, mode: 'tap', big: next ? 'You’re next' : 'Have a breather', sub: `${B.who.name} is bowling`, key: 'w' } }
    if (B.phase === 'show' || B.phase === 'roll' || B.phase === 'throw') return { ...base, mode: 'swing', big: B.phase === 'show' ? 'Eyes up' : 'Watch it go', sub: '', key: 's' }
    return { ...base, mode: 'aim', big: B.second ? `${B.standingCount} left` : 'Slide to aim', sub: B.second ? 'Slide your thumb, then swing' : 'Then swing your arm through. Turn your wrist right over to curve it.', buzz: 35, key: `a${B.who.rolls.length}-${B.at}` }
  }
  todo(): Todo[] { const B = this.B; return B.phase === 'walk' || B.phase === 'aim' ? [{ id: B.who.id, k: 'bowl', v: this.n > 1 ? this.v : undefined, text: 'Hold the screen, slide to aim, then swing your arm through' }] : [] }

  private on(e: BowlingEvent) {
    const x = this.x, S = x.stage, t = x.now()
    if (e.type === 'turn') { this.turnT = t; this.strikeT = this.spareT = this.hitT = -1e9; this.fresh = !e.second; this.quiet = 0; if (e.second) { sfx.thud() } else queueMicrotask(() => { if (this.B.bowlers.length > 1 || !e.frame || this.n > 1) this.say(this.B.bowlers.length > 1 ? e.b.name : this.n > 1 && e.frame ? '' : 'Frame 1', e.frame === this.frames - 1 ? 'Last frame' : this.B.bowlers.length > 1 || this.n > 1 && e.frame ? `Frame ${e.frame + 1}` : '', 1300) }) }
    if (e.type === 'release') { sfx.thud(); sfx.roll(); x.reply(this.B.who.id, { hit: true, snd: 'thud', buzz: 45, say: bent(e.hook) }) }
    if (e.type === 'gutter') { sfx.thud(); x.tip('In the grass!', [this.ox + e.side * 1.6, 1.3, at(this.B.ball.p)[2]], '', this.v); x.reply(this.B.who.id, { hit: false, say: 'In the grass' }) }
    if (e.type === 'hit') { this.hitT = t; sfx.smash(clamp(e.speed / 7, 0, 1)); S.shake(.1, this.v); S.zoom(2, this.v); x.reply(this.B.who.id, { hit: true, snd: 'smash', buzz: 80 }) }
    if (e.type === 'clatter' && t - this.lastPin > 25) { this.lastPin = t; sfx.pin(e.n) }
    if (e.type === 'result') {
      const w = x.people.find(p => p.id === this.B.who.id)!; x.log({ bowled: { id: w.id, pins: e.pins, left: e.left, x: +this.B.x.toFixed(2) } })
      if (e.strike) { this.strikeT = t; this.say(NAMES[e.streak] ?? `${e.streak} in a row!`, e.streak === 3 ? 'Three on the trot' : '', 2200); sfx.cheer(); sfx.win(); S.confetti([this.ox, 3.2, -8], this.n > 1 ? 90 : 170, this.n > 1 ? 3.4 : 6); x.reply(w.id, { hit: true, snd: 'win', buzz: [60, 40, 60, 40, 160], say: 'Strike!' }) }
      else if (e.spare) { this.spareT = t; this.say('Spare!', any(['Cleaned up', 'Tidy', 'Got the lot']), 1900); sfx.cheer(); S.confetti([this.ox, 2.6, -8], 60, this.n > 1 ? 3 : 4); x.reply(w.id, { hit: true, snd: 'point', buzz: [50, 40, 90], say: 'Spare!' }) }
      else if (e.gutter) { this.say('Gutter ball', any(['The lawn needed a roll', 'Aim for the white things', 'We’ve all done it']), 1500); sfx.aww() }
      else { this.say(e.split ? 'Split!' : String(e.pins || 'Missed'), e.split ? `${e.left} left, miles apart` : e.pins ? e.left ? `${e.left} left` : '' : '', 1300); e.pins > 6 ? sfx.point() : sfx.tick(); x.reply(w.id, { hit: true, snd: 'tick', buzz: 25, say: e.pins ? `${e.pins} down` : 'Missed' }) }
    }
    if (e.type === 'end') for (const b of this.B.bowlers) { const s = this.total(b.rolls); if (s > store.get('fs-best-' + this.frames)) store.set('fs-best-' + this.frames, s) }
  }
  total(r: number[]) { return card(r, this.frames).at(-1)!.total ?? running(r, this.frames) }

  tick(t: number, dt: number) {
    const B = this.B, x = this.x, S = x.stage; const was = this.idle; B.tick(t); if (this.idle && !was) this.idleT = t; const me = B.who
    if (B.phase === 'aim' && x.away(me.id)) { if (!this.quiet) this.quiet = t; if (t - this.quiet > (x.patience?.(me.id) ?? 6000)) B.swing(me.id, -1, t) } else this.quiet = 0
    // ---- pins drop in on strings, fallen ones get whisked away
    let up = 0; const o = this.o, soft = S.soft; B.pins.forEach((p, i) => { if (!p.up) return; const k = clamp((t - this.turnT - i * 28) / 430, 0, 1), dy = B.phase === 'walk' || B.phase === 'aim' ? (this.fresh ? 3.2 : .8) * (1 - ease(k)) + Math.sin(k * Math.PI) * .06 : 0; o.position.set(...at(p.p)); o.position.y += dy; o.quaternion.set(p.q[0], p.q[1], p.q[2], p.q[3]); o.updateMatrix(); this.pins.setMatrixAt(up++, o.matrix); if (soft) blobs.add(this.ox + o.position.x, o.position.z, .2, .2, clamp(.62 - dy * .3, .1, .62), .032) }); this.pins.count = up; this.pins.instanceMatrix.needsUpdate = true
    // ---- the bowler
    const body = x.body(me.id), bx = this.ox + B.x * K - .24, u = t - B.thrownAt - 270; let pose = POSE.hold, yaw = Math.PI, snap = false, act = '', face: Face = 'focus', free = false, look: P3 | null = [this.ox + B.x * K, .2, -9]; const walk = B.phase === 'walk' ? clamp((t - this.turnT) / B.walking, 0, 1) : 1, won = Math.max(this.strikeT, this.spareT), b0 = this.at(B.ball.p)
    if (B.phase === 'walk') { this.z = this.fresh ? lerp(7.4, 5.1, walk * (2 - walk) * .5 + walk * .5) : lerp(this.z0, 5.1, ease(walk * 1.1)); this.bodyX = lerp(this.bodyX, bx, 1 - Math.exp(-dt / 75)) } else this.bodyX = B.phase === 'aim' ? lerp(this.bodyX, bx, 1 - Math.exp(-dt / 40)) : this.bodyX
    if (B.phase === 'walk') { act = 'walk'; face = 'calm' } else if (B.phase === 'aim') { pose = bob(POSE.hold, t, .012, 260); act = 'aim' }
    else if (won > 0 && t > won + 250) { const k = t - won - 250; pose = this.strikeT > 0 ? k % 2600 < 1680 ? jump(POSE.cheer, k) : pump(k) : pump(k); act = 'yay' + (k % 2600 < 1680); face = 'grin'; yaw = k > 250 ? 2.72 : Math.PI; /* toward the camera down by the pins */ look = null; if (B.phase === 'show' || this.idle) this.z = this.z0 = lerp(this.z, 4.1, 1 - Math.exp(-dt / 325)) }
    else { // step, swing, slide, release at 0, and hold the finish while the ball rolls
      const T = this.stroke; if (B.phase === 'throw' && this.thrown !== B.thrownAt) { this.thrown = B.thrownAt; T.start(t, B.thrownAt + 270, dt, body.now()) } const v = T.step(t, B.thrownAt + 270, dt, B.phase === 'throw'), w = T.before; pose = tenpin(v, w, clamp(B.hook, -1, 1), t, T.from ?? POSE.hold); snap = true; act = 'bowl'; this.z = this.z0 = v < 0 ? glide(5.1, 0, 3.5, -.0045, w, v + w) : glide(3.5, -.0045, 3.2, 0, 230, v)
      for (const [n, keys] of STEPS) { const [y, d] = track(keys.map(([k, ...q]) => [k < 0 ? k * w : k, ...q]), v); pose[n] = [pose[n][0], y, d - 5.1 + this.z] } // two steps, and a slide up to the line
      free = u < 900; face = u < 40 ? 'effort' : B.phase === 'show' || this.idle ? B.count > 6 ? 'smile' : B.count ? 'calm' : 'wince' : 'ooh'; look = b0; if (B.phase === 'show' || this.idle) { pose = B.count > 6 ? clap(t) : B.count ? sway(POSE.hips, t) : rue(POSE.sad, t); act = 'show'; snap = free = false; this.z0 = this.z; if (this.idle || this.n > 1 && (B.second || !B.standingCount)) { yaw = 2.72; look = null; act = 'wait' } } }
    const held = B.phase === 'walk' || B.phase === 'aim' || B.phase === 'throw'; body.hold('none'); body.show(true); body.set({ x: this.bodyX, z: this.z, yaw, pose, dt, snap, act, face, free, look, carry: true, hit: B.phase === 'throw' ? { p: [this.ox + B.x * K, .108 * K + .1, LANE.foul - .1 * K], at: -1, w: this.stroke.grip(t) } : null })
    if (held) { const h = body.hand; this.ball.position.set(h.x - this.ox, h.y - (B.phase === 'throw' ? .1 * ease(1 + this.stroke.u / this.stroke.before) : 0) + (B.phase === 'throw' ? 0 : .06), h.z - .05); if (B.phase === 'aim' || B.phase === 'walk') this.ball.position.x = lerp(h.x - this.ox, B.x * K, .9) } else { const [bx, by, bz] = B.ball.p; this.ball.position.set(...at([bx, by, B.phase === 'roll' ? Math.min(-.1, bz) /* it's let go over the line, never behind it */ : bz])); this.ball.quaternion.set(B.ball.q[0], B.ball.q[1], B.ball.q[2], B.ball.q[3]) }
    if (soft) { const p = this.ball.position; blobs.add(this.ox + p.x, p.z, .27, .27, clamp(.8 - p.y * .5, .1, .7), .034) }
    const L = this.line; L.g.visible = B.phase === 'aim'; if (L.g.visible) { L.g.position.x = B.x * K; for (let i = 0; i < 10; i++) { const k = .75 + (.55 + .45 * Math.sin(t / 150 - i * .8)) * .35; if (i < 9) L.set(i, LANE.foul - .5 - i * .75, k, 1 - i * .06); else { L.tip.position.z = LANE.foul - 7.2; L.tip.scale.z = k } } }
    if (this.n > 1) this.people.filter(p => p.id !== me.id).forEach((p, i) => { const b = x.body(p.id), happy = this.happy; b.hold('none'); b.show(true); b.set({ x: this.ox + LANE.gap / 2 + .05, z: 1.2 - i * 1.3, yaw: happy ? -.5 : B.phase === 'roll' ? -2.6 : -.8, pose: happy ? jump(POSE.cheer, t + i * 140) : bob(i % 2 ? POSE.rest : POSE.hips, t + i * 500), dt, act: happy ? 'yay' : 'idle', face: happy ? 'grin' : B.phase === 'roll' ? 'ooh' : 'calm', look: B.phase === 'roll' ? b0 : null }) })
    const [vx, vy, vw, vh] = S.views[this.v].rect; this.curl.set(B.phase === 'roll' || B.phase === 'show' && !this.happy ? B.hook : null, B.turned, vx + vw * .03, 1 - vy - vh + vh * .06, x.people.find(p => p.id === me.id)!.color, this.n)
    this.camera(t)
  }
  get happy() { return this.strikeT > 0 || this.spareT > 0 }
  get rolling() { return this.B.phase === 'roll' ? this.at(this.B.ball.p) : null }
  private camera(t: number) {
    const B = this.B, b = at(B.ball.p)
    if (B.phase === 'walk' || B.phase === 'aim') { this.shot([B.x * K * .55 + .95, 2.55, 9.3], [B.x * K * .3, .85, -4], 33, 380); return }
    if (B.phase === 'throw') { this.shot([B.x * K * .5 + .95, 2.4, 8.8], [0, .8, -4], 33, 300); return }
    if ((B.phase === 'show' || this.idle) && this.strikeT > 0 && t > this.strikeT + (B.bowlers.length > 1 ? 650 : 950)) { this.shot([1.5, 1.7, -.6], [this.bodyX - this.ox, 1.35, 3.6], 38, t < this.strikeT + (B.bowlers.length > 1 ? 680 : 980) ? 0 : 500); return }
    if (this.idle) { this.shot([1.7, 2.2, .2], [this.bodyX - this.ox, 1.15, 3.9], 40, t < this.idleT + 40 ? 0 : 500); return }
    if (this.hitT > 0 || B.phase === 'show') { this.shot([.9, 2.15, -4.7], [0, .35, -9.9], 40, 260); return }
    this.shot([.8, 2.2, Math.max(-4.3, b[2] + 4.9)], [b[0] * .5, .45, Math.max(-9.6, b[2] - 5)], 36, 190)
  }

  /** few: only the last four frames, for a narrow view */
  card(few: boolean) {
    const B = this.B, F = this.frames; return `${B.bowlers.filter(b => b === B.who).map(b => { const w = this.x.people.find(p => p.id === b.id)!, c = card(b.rolls, F), now = c.findIndex(f => !f.done), from = few ? clamp((now < 0 ? F : now + 1) - 4, 0, F - 4) : 0; return `<div class="on" style="--c:${w.color}"><span>${esc(b.name)}</span>${c.map((f, i) => i < from || few && i >= from + 4 ? '' : `<i class="${i === now ? 'now' : ''}"><u>${f.marks.join('&hairsp;')}</u><s>${f.total ?? ''}</s></i>`).join('')}<b>${running(b.rolls, F)}</b></div>` }).join('')}${B.bowlers.length > 1 ? `<p>${B.bowlers.filter(b => b !== B.who).map(b => `<span style="--c:${this.x.people.find(p => p.id === b.id)!.color}">${esc(b.name)}<b>${running(b.rolls, F)}</b></span>`).join('')}</p>` : ''}`
  }
  dispose() { this.curl.remove(); this.x.stage.scene.remove(this.g); this.B.free(); this.pins.geometry.dispose(); this.pins.dispose(); this.ball.geometry.dispose(); this.line.free() }
}

/** One lane that everyone takes turns on, or a lane each, kept to the same frame. */
/** where a bowler's feet go: when (below 0, in parts of the way to letting go), how high, how far up the lane */ const STEPS: ['fr' | 'fl', number[][]][] = [['fr', [[-1, 0, 0], [-.45, 0, .85], [30, 0, .85], [260, .05, 1.2]]], ['fl', [[-1, 0, 0], [-.6, 0, 0], [-.08, 0, 1.75], [200, 0, 2.12]]]]

export class BowlingView implements Sport {
  lanes: Lane[]; private frames: number; private restT = 0; private best: number
  constructor(private x: Ctx, t: number) {
    const S = x.stage, phones = [...new Set(x.people.map(p => p.phone))], sets = x.together && phones.length > 1 ? phones.map(f => x.people.filter(p => p.phone === f)) : [x.people], xs = lanesAt(sets.length)
    this.frames = x.quick ? 5 : 10; this.best = store.get('fs-best-' + this.frames); S.yard.use('bowling', sets.length); S.split(sets.length); this.lanes = sets.map((p, i) => new Lane(x, p, i, sets.length, xs[i], t))
  }
  /** the lane tests look at */ get B() { return this.lanes[0].B }
  get over() { return this.lanes.every(l => l.B.phase === 'over') }
  /** with a lane each somebody is nearly always lining up, and that's a still picture too */ get calm() { return this.lanes.every(({ B: { phase: p } }) => p !== 'throw' && p !== 'roll' && (p !== 'aim' || this.lanes.length > 1)) }
  private of(id: string) { return this.lanes.find(l => l.has(id)) }
  actor(phone: string) { for (const l of this.lanes) { const a = l.actor(phone); if (a) return a } return null }
  swing(id: string, T: number, n: number, t: number) { this.of(id)?.swing(id, n, t, t - T) }
  confirm(id: string, n: number, _T: number, power: number, _r: number, twist: number) { this.of(id)?.confirm(id, n, power, twist) }
  aim(id: string, d: number, t: number) { this.of(id)?.aim(id, d, t) }
  pick(id: string, c: string) { if (c === 'weak') this.of(id)?.weak(id) }
  cue(id: string): Cue { return this.of(id)!.cue(id, this.lanes.filter(l => !l.idle).map(l => l.B.who.name)) }
  todo() { return this.lanes.flatMap(l => l.todo()) }
  progress() { const f = this.lanes.map(l => l.B.frame); return `Frame ${(Math.min(...f.map(n => n < 0 ? this.frames - 1 : n))) + 1} of ${this.frames}` }

  tick(t: number, dt: number) {
    const x = this.x, S = x.stage, L = this.lanes; for (const l of L) l.tick(t, dt)
    // Nobody races ahead: the next frame starts once every lane is done, after a moment to have a go at each other.
    if (L.length > 1 && L.every(l => l.idle) && !this.over) { if (!this.restT) { this.restT = t; this.standings() } if (t - this.restT > 1900) { this.restT = 0; for (const l of L) l.resume(t) } }
    // ---- the crowd
    const one = L.length === 1, me = L[0].B.who, happy = L.some(l => l.happy), roll = L.map(l => l.rolling).find(Boolean) ?? null, edge = (L.length - 1) / 2 * LANE.gap, spots: P3[] = [[2.75, 0, -1.4], [3.7, 0, -2.4], [-2.9, 0, -2.2]]; let i = 0
    if (one) for (const p of x.people) { if (p.id === me.id) continue; const b = x.body(p.id), [px, , pz] = spots[i % 3]; b.hold('none'); b.show(true); b.set({ x: px, z: pz, yaw: happy ? (px > 0 ? -.5 : .5) : roll ? (px > 0 ? -2.4 : 2.4) : px > 0 ? -.8 : .8, pose: happy ? i % 2 ? clap(t) : jump(POSE.cheer, t + i * 140) : bob(i % 2 ? POSE.rest : POSE.hips, t + i * 500), dt, act: happy ? 'yay' : 'idle', face: happy ? 'grin' : roll ? 'ooh' : 'calm', look: roll }); i++ }
    for (const n of [0, 1, 2, 3]) { const l = x.local(n), on = i < 2 && (n === 0 || n === 1); l.show(on); if (on) { l.hold('none'); const px = (n ? -3.1 : 3.3) + (n ? -edge : edge), pz = n ? -3.4 : -3.2; l.set({ x: px, z: pz, yaw: px > 0 ? -.9 : .9, pose: happy ? n ? jump(POSE.cheer, t + n * 170) : clap(t) : bob(n ? POSE.hips : POSE.rest, t + n * 600), dt, act: happy ? 'yay' : 'idle', face: happy ? 'grin' : roll ? 'ooh' : 'calm', look: roll }) } }
    S.ball(null); S.ring(null)
  }
  private standings() {
    const r = this.x.people.map(p => ({ p, s: running(this.of(p.id)!.B.bowlers.find(b => b.id === p.id)!.rolls, this.frames) })).sort((a, b) => b.s - a.s), d = r[0].s - r[1].s
    this.x.say('', d ? `${r[0].p.name} leads by ${d}` : `${r[0].p.name} and ${r[1].p.name} are level`, 1700)
  }

  hud() {
    const n = this.lanes.length, f = this.frames; if (n === 1) return `<section class="lanes f${f}">${this.lanes[0].card(false)}</section>`
    return this.lanes.map((l, i) => { const [x, y, w] = this.x.stage.views[i].rect; return `<section class="lanes part n${n} f${f}" style="left:${(x + w / 2) * 100}%;top:calc(${y * 100}% + 3.2vh)">${l.card(n > 2)}</section>` }).join('')
  }
  ranks(): Rank[] { const r = this.lanes.flatMap(l => l.B.bowlers.map(b => ({ b, s: l.total(b.rolls) }))).sort((a, b) => b.s - a.s); return r.map(({ b, s }) => { const c = card(b.rolls, this.frames), k = c.filter(f => f.marks[0] === 'X').length, sp = c.filter(f => f.marks.includes('/')).length; return { id: b.id, name: b.name, color: this.x.people.find(p => p.id === b.id)!.color, score: String(s), won: s === r[0].s, note: `${k} strike${k === 1 ? '' : 's'}, ${sp} spare${sp === 1 ? '' : 's'}` } }) }
  headline() { const r = this.ranks(); if (r.length === 1) return this.best && +r[0].score <= this.best ? `Best so far: ${this.best}` : 'New best score!'; return r[0].score === r[1].score ? 'It’s a tie' : `${r[0].name} wins` }
  dispose() { for (const l of this.lanes) l.dispose(); this.x.stage.yard.use('bowling') }
}
