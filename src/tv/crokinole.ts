import * as T from 'three'
import { Crokinole, DISC, RIM, worth, type CrokEvent, type Player } from '../sports/crokinole-rules'
import { sfx } from '../sound'
import { clamp, ease, lerp, type P3 } from './build'
import { Blobs, Dashes } from './yardfx'
import { CZ, Hand, K, SEAT, SHELF, TABLE, THICK, TOP, at, discShape, round } from './crokboard'
import { Dog, LOCALS, POSE, bob, jump, lookOf, seated, type Face } from './person'
import { Gauge } from './gauge'
import { any, esc, type Ctx, type Cue, type Rank, type Sport, type Todo } from './sport'

const store = { get: (k: string) => { try { return +(localStorage.getItem(k) ?? 0) } catch { return 0 } }, set: (k: string, v: number) => { try { localStorage.setItem(k, String(v)) } catch {} } }
const Q = Math.PI / 2, near = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), THROW = 1300
/** a disc that has left the board: in the ditch, down the hole, or taken away */
type Gone = { side: number; x: number; z: number; vx: number; vz: number; how: 'out' | 'in' | 'off'; t: number }

export class CrokinoleView implements Sport {
  crok: Crokinole; private g = new T.Group(); private discs: T.InstancedMesh; private o = new T.Object3D(); private n = 0; private dark = new Blobs(64); private hand: Hand; private gone = new Map<number, Gone>(); private left = new Set<number>(); private cols: T.Color[]; private line: Dashes; private ghost: T.Mesh; private arrow: T.Mesh; private aimed: T.Mesh; private bar = new Gauge('flick'); private dog: Dog
  private ang = 0; private cam = { r: 2.6, h: 2.9, o: 0, y: TOP, f: 44 }; private shotKind = ''; private turnT = -1e9; private flickT = -1e9; private doneT = -1e9; private quiet = 0; private endT = 0; private hit = 0; private last: { how: string; p: Player } | null = null; private tally = 0; private lastTap = 0; private topped = 0
  /** first: who starts. real: a game, not a clip of one */ constructor(private x: Ctx, t: number, first = 0, private real = false) {
    const S = x.stage; S.yard.use('crokinole'); S.split(1); S.scene.add(this.g); const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .38 }); this.discs = new T.InstancedMesh(discShape(), mat, 64); this.discs.frustumCulled = false; this.discs.receiveShadow = true; this.discs.setColorAt(0, new T.Color()); this.discs.count = 0; this.g.add(this.discs, this.dark.mesh)
    this.crok = new Crokinole(x.people.map(p => ({ id: p.id, name: p.name })), x.quick ? 1 : 3, x.quick, e => this.on(e), t, Math.random, 'Nan', first); this.hand = new Hand(S.scene); this.dog = new Dog(S.scene); this.cols = this.crok.sides.map((_, i) => new T.Color(this.color(i)))
    const m = new T.MeshBasicMaterial({ color: '#fffdf6', transparent: true, opacity: .95, depthWrite: false, toneMapped: false }); this.line = new Dashes(26, .011, .026, 0, m); this.line.tip.visible = false; this.ghost = new T.Mesh(new T.RingGeometry(DISC * K * .84, DISC * K * 1.02, 30).rotateX(-Math.PI / 2), m); const a = new T.Shape(); a.moveTo(0, .12); a.lineTo(.03, .065); a.lineTo(.0105, .065); a.lineTo(.0105, 0); a.lineTo(-.0105, 0); a.lineTo(-.0105, .065); a.lineTo(-.03, .065); this.arrow = new T.Mesh(new T.ShapeGeometry(a).rotateX(-Math.PI / 2), m.clone()); this.aimed = new T.Mesh(new T.RingGeometry(DISC * K * 1.16, DISC * K * 1.42, 30).rotateX(-Math.PI / 2), m.clone()); (this.aimed.material as T.MeshBasicMaterial).color.set('#ffd454'); this.g.add(this.line.g, this.ghost, this.arrow, this.aimed); this.bar.marks([[.2, 'Soft'], [.58, 'Firm'], [.9, 'Whack']])
  }
  private who(p: Player) { return this.x.people.find(w => w.id === p.id) }
  /** whose discs are whose. Nan plays lilac, unless that would look like yours. */
  private color(side: number) { const p = this.crok.players.find(q => q.side === side)!, w = this.who(p); return w ? w.color : this.x.people.some(q => q.color === '#7a4fa8') ? '#f3e7cf' : LOCALS[0].color }
  private body(p: Player) { return p.bot ? this.x.local(0) : this.x.body(p.id) }
  /** the side of the board the camera sits: whoever has the phone, never Nan */
  private get home() { const G = this.crok; return (G.who.bot ? G.players.find(p => !p.bot)! : G.who).seat * Q }
  private name(side: number) { return this.crok.players.filter(p => p.side === side).map(p => p.name).join(' + ') }

  get over() { return this.crok.phase === 'over' }
  get calm() { const p = this.crok.phase; return p !== 'aim' && p !== 'flick' && p !== 'slide' }
  actor(phone: string) { const mine = this.x.people.filter(p => p.phone === phone); if (!mine.length) return null; const P = this.crok.players, a = this.crok.at; for (let i = 0; i < P.length; i++) { const p = P[(a + i) % P.length]; if (mine.some(m => m.id === p.id)) return p.id } return mine[0].id }
  swing() {} confirm() {}
  aim(id: string, d: number) { this.crok.turn(id, d) }
  slide(id: string, d: number) { this.crok.slide(id, d) }
  pick(id: string, c: string) { if (c === 'next') { this.crok.another(id); sfx.tick() } }
  flick(id: string, p: number, undo: number, t: number) { this.crok.flick(id, p, undo, t) }
  cue(id: string): Cue {
    const G = this.crok, p = G.who, me = G.players.find(q => q.id === id)!, base = { quit: true }
    if (G.phase === 'deal' || G.phase === 'count' || G.phase === 'over') return { ...base, mode: 'tap', big: G.phase === 'deal' ? G.rounds > 1 ? `Round ${G.round + 1}` : 'Here we go' : `${G.total(me.side)} points`, sub: G.phase === 'deal' ? `${G.each} discs each` : 'Counting up', key: 'c' }
    if (p.id !== id) return { ...base, mode: 'tap', big: G.players[(G.at + 1) % G.players.length].id === id ? 'You’re next' : 'Have a breather', sub: `${p.name} is flicking`, key: 'w' }
    if (G.phase === 'aim' || G.phase === 'walk') { const foe = G.board.discs.some(d => d.on && d.side !== p.side); return { ...base, mode: 'flick', big: 'Flick it', sub: foe ? 'Slide to aim at any of theirs, then flick up.' : 'Nothing to hit yet. Slide to aim, then flick up to the middle ring.', ...(G.marks > 1 ? { choices: [{ k: 'next', label: 'Next target', sub: `${G.marks} to pick from` }] } : {}), buzz: 35, key: `f${G.round}-${p.left}-${p.id}` } }
    return { ...base, mode: 'tap', big: 'Watch it go', sub: '', key: 's' }
  }
  todo(): Todo[] { const G = this.crok; return !G.who.bot && (G.phase === 'aim' || G.phase === 'walk') ? [{ id: G.who.id, k: 'flick', text: 'Slide to aim, then flick up the screen' }] : [] }
  progress() { const G = this.crok, n = G.players.reduce((a, p) => a + p.left, 0); return `${G.rounds > 1 ? `Round ${G.round + 1} of ${G.rounds}, ` : ''}${n} disc${n === 1 ? '' : 's'} to go` }

  /** each rule is said once, when it first matters to somebody, and never again on this screen */
  private fresh(rule: string, ...ids: string[]) { const k = (ids.length ? ids : this.crok.players.filter(p => !p.bot).map(p => p.id)).map(id => `fs-crok-told-${rule}-${id}`), is = k.some(k => !told.has(k) && !store.get(k)); if (this.real) for (const q of k) { told.add(q); store.set(q, 1) } return is }
  private on(e: CrokEvent) {
    const x = this.x, S = x.stage, t = x.now(), G = () => this.crok
    if (e.type === 'round') { this.gone.clear(); this.left.clear(); this.last = null; queueMicrotask(() => { const R = G().rounds; const fresh = !e.n && this.fresh(R > 1 ? 'sum' : 'win'); if (R > 1 || fresh) x.say(R > 1 ? `Round ${e.n + 1}` : 'Crokinole', e.n && e.n === R - 1 ? 'Last one' : fresh ? R > 1 ? 'Points add up over the rounds' : 'Most points on the board wins' : `${G().each} discs each`, 1500) }) }
    if (e.type === 'turn') { this.turnT = t; this.quiet = 0; for (const [k, g] of this.gone) if (g.how !== 'out' || t - g.t > 9000) this.gone.delete(k); const many = G().players.filter(p => !p.bot).length > 1, rule = G().marks ? 'Hit one of theirs, or yours comes off' : 'Reach the middle ring, or it comes off', fresh = !e.p.bot && !x.away(e.p.id) && this.fresh(G().marks ? 'hit' : 'reach', e.p.id); if (!e.p.bot && many) x.say(e.p.name, fresh ? rule : e.p.left === 1 ? 'Last disc' : `${e.p.left} discs left`, fresh ? 2000 : 1100); else if (fresh) x.say('', rule, 2600) }
    if (e.type === 'flick') { this.flickT = t; this.hit = 0; sfx.flick(e.power); x.reply(e.p.id, { hit: true, snd: 'flick', power: e.power, buzz: Math.round(18 + e.power * 45) }); const n = G().want; x.log({ flick: { id: e.p.id, p: +e.power.toFixed(2), want: n && +n.p.toFixed(2), place: +G().place.toFixed(2), aim: +G().aim.toFixed(3) } }) }
    if (e.type === 'bump') {
      const b = e.b, p = at(b.x, b.z, .03), k = clamp(b.v / 90, 0, 1), d = G().board.discs.find(q => q.id === b.id)!
      if (b.t === 'disc' && t - this.lastTap > 18) { this.lastTap = t; sfx.clack(k); if (k > .3) { if (!this.hit++) { S.pow(p, .16 + k * .12); S.shake(k * .03) } S.burst(p, { n: 3 + k * 6 | 0, colors: ['#fff3cf', '#e5b06a'], speed: .7, up: .7, size: .02, life: 320, g: 4, floor: false }) } }
      if (b.t === 'peg') { sfx.peg(k); if (k > .35 && !this.hit) x.tip(any(['Off the peg!', 'Doink!']), at(b.x, b.z, .1)) }
      if (b.t === 'in') { sfx.cup(); this.leave(d.id, { side: d.side, x: d.x, z: d.z, vx: 0, vz: 0, how: 'in', t }) }
      if (b.t === 'out') { sfx.ditch(k); this.leave(d.id, { side: d.side, x: d.x, z: d.z, vx: d.vx, vz: d.vz, how: 'out', t }) }
    }
    if (e.type === 'done') {
      this.doneT = t; this.last = { how: e.how, p: e.p }; const id = e.p.id, bot = e.p.bot; x.log({ flicked: { id, how: e.how, gain: e.gain, loss: e.loss } }); const p = at(e.x, e.z, .12), many = G().players.filter(q => !q.bot).length > 1, mine = many || bot ? this.name(e.p.side) : 'you', down = e.gave.find(q => q.sunk), up = e.gave.find(q => q.n > 0), whose = (side: number) => !many && G().players.some(q => q.side === side && !q.bot) ? 'you' : this.name(side)
      if (e.how === 'twenty') { x.say(e.twenties > 1 ? 'Double twenty!' : 'Twenty!', bot ? any(['Nan’s done this before', 'She’s been practising']) : many ? `For ${mine}` : any(['Straight down the hole', 'What a flick', 'Never in doubt']), 1900); sfx.cheer(); if (!bot) { sfx.win(); S.confetti(round(e.p.seat * Q, 2.5, 2.6), 90, 3) } x.reply(id, { hit: true, snd: 'win', buzz: [50, 40, 50, 40, 160], say: 'Twenty!' }) }
      else if (e.how === 'good' && down) { const n = `20 for ${whose(down.side)}`; x.say(bot ? 'Ta, Nan!' : 'Oops!', n, 1700); sfx.point(); if (e.gain > 0) x.tip(`+${e.gain} for ${mine}`, p, 'good'); x.reply(id, { hit: true, snd: 'tick', buzz: 25, say: `Oops, ${n}` }) }
      else if (e.how === 'good') { if (e.loss >= 20) { x.say('', any(['Cleaned them out!', 'Two birds!']), 1000); sfx.crowd() } if (e.gain > 0) x.tip(`+${e.gain} for ${mine}`, p, 'good'); else if (up) x.tip(`+${up.n} for ${whose(up.side)}`, p); else if (e.loss > 0) x.tip(any(['See ya!', 'Off you go!', 'Bye!']), p); x.reply(id, { hit: true, snd: 'tick', buzz: 25, say: e.gain > 0 ? `+${e.gain}` : e.loss > 0 ? 'Knocked it off' : 'Got a touch' }) }
      else { const why = { miss: ['Missed!', 'None of theirs hit, so yours comes off'], short: ['Too soft', 'Short of the middle ring, so it comes off'], gone: ['Too hard!', 'Straight in the ditch'], line: ['On the line', 'That counts as off'] }[e.how as 'miss' | 'short' | 'gone' | 'line']; if (bot) x.say('', any(['Nan missed!', 'Not her best', 'Bugger, says Nan']), 1200); else x.say(why[0], why[1], 1400); if (!bot) sfx.aww(); x.reply(id, { hit: false, say: why[0] }) }
    }
    if (e.type === 'count') { this.doneT = t; this.tally = 0 }
  }

  tick(t: number, dt: number) {
    const x = this.x, S = x.stage, G = this.crok, dirAng = (p: Player) => p.seat * Q; G.tick(t); const p = G.who, lining = G.phase === 'walk' || G.phase === 'aim' || G.phase === 'flick', away = !p.bot && x.away(p.id)
    if (G.phase === 'aim' && away) { this.quiet ||= t; if (t - this.quiet > (x.patience?.(p.id) ?? 6000)) G.auto(t) } else if (!away) this.quiet = 0 // walked off: the disc plays itself
    const live = G.phase === 'slide' ? G.shot : null, u = t - this.flickT, walk = G.phase === 'walk' ? ease(1 - (G.until - t) / 750) : 1, [sx, sz] = G.spot(), [hx, hz] = G.heading(), party = G.phase === 'show' && this.last?.how === 'twenty' && t > this.doneT + 620, watch: P3 = live?.on ? at(live.x, live.z) : lining ? at(sx, sz) : at(0, 0)
    // ---- every disc: on the board, in the ditch, waiting on the shelf
    this.n = 0; for (const d of G.board.discs) if (d.on) this.put(d.x, d.z, 0, d.side); else if (!this.left.has(d.id)) this.leave(d.id, { side: d.side, x: d.x, z: d.z, vx: 0, vz: 0, how: 'off', t })
    for (const g of this.gone.values()) { const k = t - g.t, s = dt / 1000; if (g.how === 'in') { const f = clamp(k / 110, 0, 1); if (k < 1500) this.put(g.x * (1 - f), g.z * (1 - f), -.026 * f, g.side) } else if (g.how === 'off') { const f = clamp((k - 250) / 420, 0, 1); if (f < 1) this.put(g.x, g.z, ease(f) * .22, g.side, 1 - f * f) } else { g.x += g.vx * s; g.z += g.vz * s; const r = Math.hypot(g.x, g.z), top = RIM - DISC, low = 13.62, nx = g.x / r, nz = g.z / r, w = g.vx * nx + g.vz * nz; if (r > top && w > 0) { g.vx -= nx * w * 1.25; g.vz -= nz * w * 1.25 } g.x = nx * clamp(r, low * Math.min(1, k / 90) + 13 * (1 - Math.min(1, k / 90)), top); g.z = nz * clamp(r, low * Math.min(1, k / 90) + 13 * (1 - Math.min(1, k / 90)), top); const f = Math.exp(-dt / 260); g.vx *= f; g.vz *= f; this.put(g.x, g.z, -.036 * clamp(k / 90, 0, 1), g.side) } }
    for (const q of G.players) { const mine = q === p && lining, n = q.left - (mine ? 1 : 0), a = dirAng(q); for (let i = 0; i < n; i++) { const b = a + .27 + i * .083; this.put(Math.sin(b) * SHELF, Math.cos(b) * SHELF, THICK, q.side) } if (mine) { const b = a + .27 + n * .083, e = walk; this.put(lerp(Math.sin(b) * SHELF, sx, e), lerp(Math.cos(b) * SHELF, sz, e), THICK * (1 - e) + Math.sin(e * Math.PI) * .14, q.side) } }
    G.sides.forEach((s, i) => { const q = G.players.find(r => r.side === i)!, held = [...this.gone.values()].filter(g => g.how === 'in' && g.side === i && t - g.t < 1500).length; for (let k = 0; k < s.twenties - held; k++) { const b = dirAng(q) - .27 - k * .083; this.put(Math.sin(b) * SHELF, Math.cos(b) * SHELF, THICK, i) } })
    const D = this.discs; D.count = this.n; D.instanceMatrix.needsUpdate = true; D.instanceColor!.needsUpdate = true; this.dark.flush()
    // ---- the hand and the aim
    const mine = !p.bot && !party, h = this.hand, w = this.who(p); if (mine && w && (lining || u < 700)) { h.wear(lookOf(w.fit).skin, w.color); const cock = G.phase === 'flick' ? clamp(1 - (G.until - t) / 70, 0, 1) : lining ? 0 : 1, f = lining ? 0 : clamp(u / 45, 0, 1), back = lining ? 1 - walk : ease((u - 90) / 520), from = at(sx, sz); h.set([from[0], from[1] + Math.sin(t / 420) * .002, from[2]], [hx, hz], lining && G.phase !== 'flick' ? .03 + Math.sin(t / 300) * .03 : f, back, cock) } else h.g.visible = false
    this.guide(t, mine && lining && walk > .6); this.meter(t, dt, !p.bot)
    // ---- people round the board
    const seat = this.ang; for (const q of G.players) {
      const b = this.body(q), a = dirAng(q), star = party && q.side === p.side && this.last!.p.side === q.side, hide = !party && near(a, seat) < .95; if (hide) { b.show(false); continue }
      const me = q === p && q.bot, reach = me && (lining || u < 420), lost = G.phase === 'show' && q === p && ['miss', 'short', 'gone', 'line'].includes(G.how) && t > Math.max(this.doneT + 200, this.flickT + 820) /* the arm comes back first */, win = (G.phase === 'count' && t > this.doneT + 1500 || G.phase === 'over') && this.leads(q.side)
      const pos = round(a, SEAT), pose = star || win ? seated('yay', t + q.seat * 90) : lost ? seated('sad', t) : reach ? seated('reach', t, G.place) : seated(q.seat % 2 ? 'lean' : 'sit', t + q.seat * 700), face: Face = star || win ? 'grin' : lost ? 'wince' : reach ? 'focus' : live ? 'ooh' : 'calm', b0 = a + .27 + (q.left - 1) * .083
      // the hand goes across with the disc, waits behind it, draws back, and follows it a little way
      const [dx, dz] = lining ? [lerp(Math.sin(b0) * SHELF, sx, walk), lerp(Math.cos(b0) * SHELF, sz, walk)] : [sx, sz], wind = G.phase === 'flick' ? clamp(1 - (G.until - t) / 70, 0, 1) : 0, behind = .112 + (lining ? wind * .035 : .035 - ease(u / 60) * .08 + ease((u - 120) / 300) * .1), hit = at(dx - hx * behind / K, dz - hz * behind / K, .084 + (G.phase === 'walk' ? Math.sin(walk * Math.PI) * .1 + (1 - walk) * .05 : 0) + (lining ? 0 : ease((u - 120) / 300) * .05))
      b.hold('none'); b.show(true); b.set({ x: pos[0], z: pos[2], yaw: a + Math.PI, pose, dt, blend: lost || reach ? 75 : 105, act: star || win ? 'yay' : lost ? 'sad' : reach ? 'reach' : 'sit', face, look: star || win ? null : watch, free: true, table: TABLE, hit: reach ? { p: hit, at: -1, w: 1 } : null })
    }
    // ---- a couple of locals hanging about, and the dog under everyone's feet
    const used = G.players.some(q => q.bot), happy = party; for (let n = used ? 1 : 0, i = 0; n < 4; n++, i++) { const l = x.local(n), on = i < 2; l.show(on); if (!on) continue; const a = party ? this.last!.p.seat * Q + (i ? .42 : -.5) : seat + (i ? 2.62 : -2.72), q = round(a, party ? 3.1 + i * .4 : 6.6 + i * .7); l.hold('none'); l.set({ x: q[0], z: q[2], yaw: a + Math.PI, pose: happy ? jump(POSE.cheer, t + i * 170) : bob(i ? POSE.rest : POSE.hips, t + i * 600), dt, act: happy ? 'yay' : 'idle', stroll: 4.5, face: happy ? 'grin' : live ? 'ooh' : 'calm', look: watch }) }
    this.dog.set(-2.15, CZ - 1.05, 1.9, 0, t, !happy && t - this.doneT > 5000)
    if (G.phase === 'count') this.count(t); this.camera(t, dt, party); S.ball(null); S.ring(null)
  }
  private leave(id: number, g: Gone) { this.left.add(id); this.gone.set(id, g) }
  private put(x: number, z: number, y: number, side: number, s = 1) { if (this.n >= 64) return; const o = this.o; o.position.set(...at(x, z, y)); o.scale.setScalar(s); o.updateMatrix(); this.discs.setMatrixAt(this.n, o.matrix); this.discs.setColorAt(this.n++, this.cols[side]); if (y > -.02) this.dark.add(o.position.x + .006, o.position.z - .004, DISC * K * (1.5 + Math.max(0, y - THICK) * 6), undefined, .85 * s * clamp(1 - (y - THICK) * 3, .2, 1), y > THICK * 1.5 ? TOP + .003 : TOP + y + .003) }
  private leads(side: number) { const s = this.crok.sides.map((_, i) => this.crok.total(i)); return s[side] === Math.max(...s) }

  /** which way it will go, what it touches first, and which way that one goes */
  private guide(t: number, on: boolean) {
    const G = this.crok, full = this.x.guides; this.line.g.visible = on; this.ghost.visible = this.arrow.visible = this.aimed.visible = false; if (!on) return; const [a, b] = G.spot(), [x, z] = G.heading(), h = G.trace(), to = full ? Math.min(h.far, 40) : 4, turn = Math.atan2(-x, -z), gap = .82, slide = t / 260 % 1
    this.line.g.position.set(...at(a, b, .004)); this.line.g.rotation.y = turn; for (let i = 0; i < 26; i++) { const d = 1.15 + (i + slide) * gap, k = d < to - (full && h.disc ? .55 : 0) ? Math.max(0, Math.min(1, (d - 1.1) * 2) * (full ? 1 : 1 - d / 5)) : 0; this.line.set(i, -d * K, k, k) }
    if (!full || !h.disc && !h.peg) return; this.ghost.visible = true; this.ghost.position.set(...at(h.x, h.z, .005)); if (h.disc) { const foe = h.disc.side !== G.who.side; this.aimed.visible = foe; this.aimed.position.set(...at(h.disc.x, h.disc.z, .006)); this.aimed.scale.setScalar(1 + Math.sin(t / 170) * .06); this.arrow.visible = true; this.arrow.position.set(...at(h.disc.x + h.nx * .8, h.disc.z + h.nz * .8, THICK + .004)); this.arrow.rotation.y = Math.atan2(-h.nx, -h.nz); (this.arrow.material as T.MeshBasicMaterial).color.set(foe ? '#ffd454' : '#ffb0a0') }
  }
  /** the disc has stopped, and did nothing for you */
  private get flopped() { return this.crok.phase === 'show' && !['twenty', 'good'].includes(this.crok.how) }
  /** how hard you flicked, and how hard would do some good */
  private meter(t: number, dt: number, mine: boolean) {
    const G = this.crok, aim = G.phase === 'walk' || G.phase === 'aim' || G.phase === 'flick', e = this.bar; if (!e.on(mine && (aim && this.x.guides || t - this.flickT < THROW || this.flopped && G.phase === 'show'))) { this.topped = 0; return }
    const n = aim && G.phase !== 'flick' ? G.need : G.want ?? G.need, z = this.x.guides && n.value > 0 ? n : null; this.topped = aim ? 0 : lerp(this.topped, G.power, 1 - Math.exp(-dt / 40)); e.place(.03, .06, .46); e.title('Flick', this.color(G.who.side)); e.zone(z)
    const how = aim || !z ? '' : G.power >= z.lo && G.power <= z.hi ? 'Spot on' : !this.flopped ? '' /* no telling off till it has come to nothing */ : G.power < z.lo ? 'Too soft' : 'Too hard'; e.fill(this.topped, aim ? z ? z.in ? 'For a 20' : '' : this.x.guides ? 'No target' : '' : how, how === 'Spot on' ? 'spot' : '')
  }
  /** the points come off the board one disc at a time */
  private count(t: number) {
    const G = this.crok, L = G.board.discs.filter(d => d.on && worth(d)).sort((a, b) => a.side - b.side || worth(b) - worth(a)), gap = Math.min(150, 1300 / Math.max(1, L.length)); while (this.tally < L.length && t > this.doneT + 250 + this.tally * gap) { const d = L[this.tally++]; this.x.tip(String(worth(d)), at(d.x, d.z, .05)); sfx.tick() }
    if (this.tally < 99 && t > this.doneT + 1650) { this.tally = 99; const s = G.sides.map((q, i) => ({ i, s: q.past.at(-1)! })).sort((a, b) => b.s - a.s); this.x.say(s[0].s === s[1].s ? 'All square' : s[0].s + ' to ' + s[1].s, s[0].s === s[1].s ? 'Not a point in it' : `${this.name(s[0].i)} ${G.players.some(p => p.side === s[0].i && G.players.filter(r => r.side === p.side).length > 1) ? 'win' : 'wins'} the round`, 1900); sfx.point() }
  }
  private camera(t: number, dt: number, party: boolean) {
    const G = this.crok, C = this.cam, kind = party ? 'star' : G.phase === 'count' || G.phase === 'over' ? 'count' : G.phase === 'slide' || G.phase === 'show' ? 'roll' : G.phase === 'deal' ? 'deal' : 'aim', cut = kind === 'star' || this.shotKind === 'star' || !this.shotKind, goal = party ? this.last!.p.seat * Q : this.home + (kind === 'aim' && !G.who.bot ? G.place * .3 : 0)
    // eye: r out from the middle and h up, looking at a spot o out and y up
    const want = { aim: [2.2, 2.2, -.4, .9, 46], roll: [2.13, 2.17, -.4, .88, 45], deal: [2.7, 2.6, -.4, .8, 45], count: [2.05, 2.4, -.38, .86, 46], star: [-1.2, 1.5, 1.4, 1.16, 38] }[kind], k = cut ? 1 : 1 - Math.exp(-dt / 170), z = cut ? 1 : 1 - Math.exp(-dt / 210)
    this.shotKind = kind; let d = goal - this.ang; d = Math.atan2(Math.sin(d), Math.cos(d)); if (d < -3.1) d += Math.PI * 2; this.ang += d * z; C.r = lerp(C.r, want[0], k); C.h = lerp(C.h, want[1], k); C.o = lerp(C.o, want[2], k); C.y = lerp(C.y, want[3], k); C.f = lerp(C.f, want[4], k); const e = round(this.ang + (kind === 'star' ? .28 : 0), C.r, C.h); this.x.stage.shot(e, round(this.ang, C.o, C.y), C.f, 0)
  }

  hud() {
    const G = this.crok, dots = (n: number, all: number) => Array.from({ length: all }, (_, i) => `<i class="${i < n ? '' : 'x'}"></i>`).join('')
    return `<section class="crok"><p><span>${G.rounds > 1 ? `Round ${G.round + 1} of ${G.rounds}` : 'Crokinole'}</span></p>${G.sides.map((s, i) => { const P = G.players.filter(p => p.side === i), on = P.includes(G.who) && G.phase !== 'count' && G.phase !== 'over'; return `<div class="${on ? 'on' : ''}" style="--c:${this.color(i)}"><span>${esc(this.name(i))}</span><b>${G.total(i)}</b><em>${dots(P.reduce((a, p) => a + p.left, 0), G.each * P.length)}</em><small>${s.twenties ? `${s.twenties} × 20` : ''}</small></div>` }).join('')}</section>`
  }
  ranks(): Rank[] { const G = this.crok; return G.sides.map((s, i) => { const P = G.players.filter(p => p.side === i); return { id: P[0].bot ? null : P[0].id, name: this.name(i), color: this.color(i), score: String(G.total(i)), won: this.leads(i), note: G.rounds > 1 ? s.past.join(' + ') : '' } }).sort((a, b) => +b.score - +a.score) }
  headline() { const r = this.ranks(), G = this.crok, solo = G.players.some(p => p.bot); if (r[0].score === r[1].score) return 'It’s a tie'; if (solo) { const me = +r.find(q => q.id)!.score, k = 'fs-crok-' + G.rounds, best = store.get(k); if (me > best) store.set(k, me); return !r[0].id ? 'Nan wins again' : best && me > best ? 'New best score!' : 'You beat Nan!' } return `${r[0].name} ${r[0].name.includes(' + ') ? 'win' : 'wins'}` }
  dispose() { const S = this.x.stage; S.scene.remove(this.g, this.dog.g); this.hand.dispose(S.scene); this.discs.geometry.dispose(); this.line.free(); for (const o of [this.ghost, this.arrow, this.aimed, this.dog.g, this.dark.mesh]) o.traverse(m => (m as any).geometry?.dispose()); this.bar.remove(); for (const p of this.x.people) this.x.body(p.id).show(true) }
}
const told = new Set<string>()
/** The real thing, not a clip of it: who starts goes round from one game to the next as well. */
let starts = 0; export class CrokinoleGame extends CrokinoleView { constructor(x: Ctx, t: number) { super(x, t, starts++, true) } }
