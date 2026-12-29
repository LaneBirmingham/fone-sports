import * as T from 'three'
import { TAP } from '../detect'
import { Golf, HOLES, QUICK, CLUBS, BALL, under, signed, strength, reach, type Club, type GolfEvent, type Golfer, type Bump } from '../sports/golf-rules'
import { sfx } from '../sound'
import { V, clamp, lerp, sph, type P3 } from './build'
import { Ribbon } from './stage'
import { Dashes, blobs } from './yardfx'
import { lay, flutter, type Laid } from './golfyard'
import { Curl, Gauge, bent } from './gauge'
import { ADDRESS, CLUB, Dog, POSE, bob, clap, golfBack, golfThru, jump, pump, tweak, type Face, rue, sway } from './person'
import { any, esc, type Ctx, type Cue, type Rank, type Sport, type Todo, type Who } from './sport'

const store = { get: (k: string) => { try { return +(localStorage.getItem(k) ?? 0) } catch { return 0 } }, set: (k: string, v: number) => { try { localStorage.setItem(k, String(v)) } catch {} } }
const RANGE: Record<Club, number> = { iron: 25.7, wedge: 16.7, putter: 8.5 }, TICK: Record<Club, number> = { iron: 5, wedge: 5, putter: 2 }, TOP = 1.18, FULL: Record<'putt' | 'swing', number> = { putt: 48, swing: 135 }
const HITS: Record<string, string[]> = { gnome: ['Got the gnome!', 'Gnome’s copped it', 'Sorry, little fella'], washing: ['Into Nan’s sheets!', 'That was clean!'], hoist: ['Off the hoist!'], esky: ['Off the esky!'], mower: ['Off the mower!'], barrow: ['Off the barrow!'], bin: ['Bin!'], fence: ['Off the fence!'], dog: ['You woke her up!'], tramp: ['Boing!'], sleeper: ['Off the wood!'], pool: ['Off the side!'], flag: ['Hit the stick!'] }
const dirOf = (a: number): P3 => [Math.sin(a), 0, -Math.cos(a)], sideOf = (a: number): P3 => [Math.cos(a), 0, Math.sin(a)]
const off = (p: P3, a: number, along: number, side: number, y: number): P3 => { const d = dirOf(a), s = sideOf(a); return [p[0] + d[0] * along + s[0] * side, y, p[2] + d[2] * along + s[2] * side] }
/** someone between the camera and the thing to look at, or right in front of the lens */
/** somebody else who'd be drawn across this person, or right against them */
const over = (cam: T.PerspectiveCamera, p: T.Vector3, me: P3) => { const c = cam.position, dx = me[0] - c.x, dz = me[2] - c.z, L = Math.hypot(dx, dz) || 1, on = ((p.x - c.x) * dx + (p.z - c.z) * dz) / L, side = Math.abs((p.x - c.x) * dz - (p.z - c.z) * dx) / L; return on > 0 && on < L + 2.2 && side / on * L < .85 }
const stands = (cam: T.PerspectiveCamera, p: T.Vector3, at: P3, past = 1) => { const c = cam.position, dx = at[0] - c.x, dz = at[2] - c.z, k = clamp(((p.x - c.x) * dx + (p.z - c.z) * dz) / (dx * dx + dz * dz), 0, past); return Math.hypot(p.x - c.x - dx * k, p.z - c.z - dz * k) < .62 || Math.hypot(p.x - c.x, p.z - c.z) < 2.3 }
const inside = (p: P3): P3 => [clamp(p[0], -12.5, 12.5), p[1], clamp(p[2], -14, 14.6)]
const dots = new T.MeshBasicMaterial({ color: '#fff6cf', transparent: true, opacity: .9, depthWrite: false })

/** One ball in play and the people sharing it. v is the part of the screen it has. */
class Round {
  G: Golf; private balls = new Map<string, T.Group>(); private trail = new Ribbon('#ffffff', 26, 300); private line = new Dashes(16, .085, .34, .055, dots); private bar = new Gauge('swing', TOP); private curl = new Curl(); private mark = new T.Group(); private went = 0; private lit: { p: number; lo: number; hi: number } | null = null
  private turnT = 0; private strikeT = -1e9; private back = 0; private lean = 1; private was = 0; private practT = -1e9; private practP = 0; private top = 0; private quiet = 0; private doneT = 0; private spin = 0; private lastB: P3 | null = null; private sinkT = -1e9; private fresh = true; private told = 0
  constructor(private x: Ctx, private people: Who[], readonly v: number, private n: number, holes: number[], t: number, private view: GolfView) {
    this.G = new Golf(people.map(p => ({ id: p.id, name: p.name })), holes, e => this.on(e), t, Math.random, n > 1 ? (v - (n - 1) / 2) * 1.24 : 0); this.G.gate = true
    for (const p of people) { const g = new T.Group(), m = new T.Mesh(sph(BALL, 2), new T.MeshStandardMaterial({ color: '#fffef8', roughness: .55, emissive: '#fff', emissiveIntensity: .16 })), r = new T.Mesh(new T.TorusGeometry(BALL * .985, .016, 5, 22), new T.MeshLambertMaterial({ color: p.color })); m.castShadow = true; g.add(m, r); g.visible = false; g.userData.live = true; x.stage.scene.add(g); this.balls.set(p.id, g) }
    this.line.g.visible = false; x.stage.scene.add(this.line.g, this.trail.mesh)
    const spot = new T.MeshBasicMaterial({ color: '#fffdf6', transparent: true, opacity: .95, depthWrite: false, toneMapped: false }), glow = spot.clone(); glow.opacity = .28; this.mark.add(new T.Mesh(new T.RingGeometry(.36, .47, 36).rotateX(-Math.PI / 2), spot), new T.Mesh(new T.CircleGeometry(.36, 36).rotateX(-Math.PI / 2), glow)); const thru = spot.clone(); thru.opacity = .85; thru.depthFunc = T.GreaterDepth /* what's hidden behind the pool, the duck or a mat still shows */; this.mark.add(new T.Mesh((this.mark.children[0] as T.Mesh).geometry, thru)); this.mark.visible = false; x.stage.scene.add(this.mark)
  }
  /** a tall, narrow view has to look wider to fit the same things in */
  private shot(e: P3, a: P3, fov: number, ms: number) { const k = this.n === 2 ? 1.2 : this.n === 3 ? 1.38 : 1; this.x.stage.shot(inside(e), a, fov * k, ms, this.v) }
  private say(big: string, sub = '', ms = 1300) { this.x.say(big, sub, ms, this.n > 1 ? this.v : undefined) }
  private tip(s: string, p: P3, c = '') { this.x.tip(s, p, c, this.v) }
  /** no club moving and no ball rolling */ get still() { const p = this.G.phase; return p !== 'hit' && p !== 'roll' && (p !== 'aim' || this.n > 1 && this.back < .02) }
  get idle() { return this.G.phase === 'wait' || this.G.phase === 'over' }
  has(id: string) { return this.people.some(p => p.id === id) }
  actor(phone: string) { const mine = this.people.filter(p => p.phone === phone); if (!mine.length) return null; return (mine.find(p => p.id === this.G.who.id) ?? mine[0]).id }
  resume(t: number) { this.G.resume(t); this.doneT = 0 }
  private get putt() { return this.G.who.club === 'putter' }

  cue(id: string, slow: string[]): Cue {
    const G = this.G, g = G.who, base = { quit: true }, me = G.players.find(p => p.id === id)!
    if (this.idle || G.phase === 'card' || G.phase === 'tour') return { ...base, mode: 'tap', big: G.phase === 'tour' ? `Hole ${G.n + 1}` : this.idle && slow.length ? 'In the bucket' : G.phase === 'over' ? signed(G.vs(me)) + ' all up' : 'Next hole', sub: G.phase === 'tour' ? `${G.hole.name}. Par ${G.hole.par}` : slow.length ? `Waiting for ${slow.join(' and ')}` : 'Here we go', key: 'w' }
    if (g.id !== id) return { ...base, mode: 'tap', big: me.done ? under(me.card[G.n]!, G.hole.par).replace('!', '') : 'Have a breather', sub: `${g.name} is playing`, key: 'w' }
    if (G.phase !== 'aim' && G.phase !== 'walk') return { ...base, mode: 'golf', min: CLUBS[g.club].min, big: 'Watch it go', sub: '', key: 's' }
    const C = CLUBS[g.club], first = !this.told, z = this.zone; return { ...base, mode: 'golf', min: C.min, ...(z ? { zone: [reach(g.club, z.lo), reach(g.club, z.hi)].map(Math.round) as [number, number] } : {}), big: this.putt ? 'Putt it' : first ? 'Hold and swing' : `${Math.round(G.course.dist(g.p))} metres`, sub: this.putt ? this.x.guides ? 'Hold the screen. Rock it back till it buzzes, then through.' : 'Hold the screen. Rock it back and through, gently.' : this.x.guides ? 'Point it at the ground like a club. Back till it buzzes, then through.' : 'Point it at the ground like a club. Further back goes further.', choices: [{ k: 'club', label: C.name, sub: 'Tap for another club' }], buzz: 35, key: `a${G.n}-${g.strokes}-${g.id}` }
  }
  todo(): Todo[] { const G = this.G, g = this.x.guides; return G.phase === 'aim' || G.phase === 'walk' ? [{ id: G.who.id, k: this.putt ? 'putt' : 'chip', v: this.n > 1 ? this.v : undefined, text: this.putt ? 'Hold the screen and rock it back and through, gently' : g ? 'Hold the screen, swing back till the ring’s on the bucket, then through' : 'Hold the screen, swing back and through. Further back goes further' }] : [] }

  private on(e: GolfEvent) {
    const x = this.x, S = x.stage, t = x.now(), me = () => this.G.who.id
    if (e.type === 'hole') { queueMicrotask(() => this.view.dress(this.G.n)); this.sinkT = -1e9; this.trail.fade(); if (this.v === 0) queueMicrotask(() => x.say(e.hole.name, `Hole ${e.n + 1}, par ${e.hole.par}`, 2400)) }
    if (e.type === 'turn') { this.look.on = this.look.shown = false; this.turnT = t; this.strikeT = this.practT = -1e9; this.back = 0; this.lean = 1; this.lastB = null; this.fresh = true; this.quiet = 0; this.trail.fade(); if (this.people.length > 1) this.say(e.g.name, e.g.strokes ? `Shot ${e.g.strokes + 1}` : 'On the tee', 1300); else if (!e.g.strokes && this.G.hole !== HOLES[0] /* its tip is what everyone is told first anyway */) this.say('', this.G.hole.tip, 2200) }
    if (e.type === 'club') { sfx.tick() }
    if (e.type === 'strike') {
      this.strikeT = t; this.told++; this.lipped = false; const p = this.G.power, wild = p > 1.04; e.club === 'putter' ? sfx.putt() : sfx.chip(p); if (e.club !== 'putter') { S.puff(this.G.from, 5, '#8fae4c', .08, .9); S.burst(this.G.from, { n: 7, colors: ['#6f9440', '#8fae4c', '#6b4f36'], speed: 1.4, up: 1.9, size: .06, life: 520 }) } if (wild) { S.shake(.05, this.v); this.tip(any(['Easy, tiger!', 'Bit much!', 'Settle down!']), off(this.G.from, this.G.who.aim, 0, .5, 1.2)) }
      x.reply(me(), { hit: true, snd: e.club === 'putter' ? 'putt' : 'chip', power: p, buzz: Math.round(25 + p * 45), say: wild ? 'Too hard!' : Math.abs(e.bend) > .03 ? bent(e.bend) : undefined }); x.log({ golf: { id: me(), club: e.club, p: +p.toFixed(2), want: +this.G.need.p.toFixed(2), bend: +e.bend.toFixed(2) } })
    }
    if (e.type === 'bump') this.bump(e.b, t)
    if (e.type === 'rest') {
      const g = e.g, par = this.G.hole.par; x.log({ rest: { id: g.id, how: e.how, left: +e.left.toFixed(1), n: g.strokes } })
      if (e.how === 'in') { const s = under(g.strokes, par), good = g.strokes <= par, ace = g.strokes === 1; this.say(s, this.flew ? 'Straight in!' : ace ? any(['Never a doubt', 'Tell everyone']) : good ? any(['In the bucket', 'Tidy', 'Lovely stuff']) : `In for ${g.strokes}`, good ? 2400 : 1700); if (good) { sfx.cheer(); if (g.strokes < par) sfx.win(); S.confetti(off(this.G.from, g.aim, -1, -.9, 3), ace ? 200 : g.strokes < par ? 110 : 45, 4) } else sfx.point(); x.reply(g.id, { hit: true, snd: g.strokes < par ? 'win' : 'point', buzz: ace ? [60, 40, 60, 40, 60, 40, 200] : [50, 40, 110], say: s }) }
      else if (e.how === 'pick') { this.say('Pick it up', `That’ll do. ${g.strokes} for the hole`, 1700); sfx.aww() }
      else if (e.how === 'splash') this.say('Splash!', 'One extra, and drop it here', 1800); else if (e.how === 'gone') { this.say('Over the fence!', 'One extra, and go again', 1800); sfx.aww() }
      else { const d = e.left, close = d < 1.4; this.say('', this.lipped ? any(['Too quick, it hopped out!', 'Robbed!']) : close ? any(['Tap it in', 'That’s close!']) : `${d < 10 ? d.toFixed(1) : Math.round(d)} metres to go`, 1050); if (close && !this.wasPutt) sfx.crowd() }
    }
    if (e.type === 'card') this.doneT = t
  }
  private wasPutt = false; private lipped = false; private flew = false
  private bump(b: Bump, t: number) {
    const x = this.x, S = x.stage, p = this.G.ball!.p
    if (b.t === 'land') { if (b.on === 'sand') { sfx.sand(); S.puff(p, 10, '#e9cf94', .12, 1.1); this.tip('Sandpit!', [p[0], .9, p[2]]) } else { sfx.bounce(); S.puff(p, Math.min(6, 2 + b.v | 0), b.on === 'slide' ? '#dff3f7' : '#b9c88a', .07, .5) } }
    if (b.t === 'in') { this.sinkT = t; sfx.cup(); S.puff([p[0], .1, p[2]], 6, '#fffaf0', .07, .8); this.flew = b.air }
    if (b.t === 'lip') { sfx.nick(); this.lipped = true }
    if (b.t === 'splash') { sfx.splash(); S.burst([p[0], .5, p[2]], { n: 34, colors: ['#bfeaf2', '#6fd0e0', '#ffffff'], speed: 2.1, up: 4.6, size: .1, life: 900 }); x.reply(this.G.who.id, { hit: false, say: 'Splash!' }) }
    if (b.t === 'gone') { S.dust([p[0], 1.9, p[2]], 6); x.reply(this.G.who.id, { hit: false, say: 'Over the fence' }) }
    if (b.t === 'clunk' && b.v > .8) { const s: Record<string, () => void> = { tramp: sfx.boing, hoist: sfx.clang, flag: sfx.nick, washing: () => sfx.sand(), dog: sfx.bark, pool: sfx.thud, bin: sfx.bin }; (s[b.n] ?? sfx.board)(); this.view.hit(b.n, b.p, t); if (HITS[b.n] && (b.v > 1.6 || b.n === 'dog')) this.tip(any(HITS[b.n]), [b.p[0], b.p[1] + .7, b.p[2]], b.n === 'tramp' || b.n === 'flag' ? 'good' : '') }
  }

  tick(t: number, dt: number) {
    const G = this.G, x = this.x; this.wasPutt = this.putt; G.tick(t); const g = G.who, a = g.aim, putt = this.putt, aiming = G.phase === 'aim' || G.phase === 'walk'
    if (G.phase === 'aim' && x.away(g.id)) { this.quiet ||= t; if (t - this.quiet > (x.patience?.(g.id) ?? 6000)) { G.swing(g.id, -1, t, t); G.confirm(g.id, -1, reach(g.club, G.need.p), 0); this.quiet = 0 } } else this.quiet = 0 // walked off: the shot plays itself
    // ---- the phone is the club, all the way back and all the way down
    const F = aiming ? x.feel(g.id) : null, deg = F?.back ?? 0, full = FULL[putt ? 'putt' : 'swing'], held = !F || F.held, p = G.phase === 'hit' ? this.went : F && G.phase === 'aim' && F.far > 7 ? strength(g.club, F.far) : 0
    if (p) this.went = p; if (F && G.phase === 'aim' && deg === 0 && this.was > 12 && this.went > .04 && !held && t - this.practT > 500) { this.practT = t; this.practP = this.went; sfx.whoosh(.2) } this.was = deg; this.top = lerp(this.top, p, 1 - Math.exp(-dt / (p > this.top ? 24 : 80)))
    const want = G.phase === 'hit' ? this.back * clamp((G.hitAt - t) / Math.max(1, G.hitAt - t + dt), 0, 1) : clamp(deg / full, 0, 1); this.back = G.phase === 'hit' ? want : lerp(this.back, want, 1 - Math.exp(-dt / 28)); this.lean = lerp(this.lean, held || G.phase === 'hit' ? 0 : 1, 1 - Math.exp(-dt / 110))
    // ---- the golfer
    const body = x.body(g.id), from = aiming || G.phase === 'hit' ? g.p : G.from, u = t - this.strikeT, struck = this.strikeT > 0 && !aiming, pract = t - this.practT, walk = G.phase === 'walk' ? clamp((t - this.turnT) / 620, 0, 1) : 1
    let show = G.phase !== 'tour', yaw = Math.atan2(Math.cos(a), Math.sin(a)), at = off(from, a, 0, -.9 - this.lean * .38 - (1 - walk) * .9, 0), pose = tweak(ADDRESS, {}), act = 'set', snap = false, face: Face = 'focus', look: P3 | null = [from[0], .1, from[2]], free = false, w = 0
    const b0 = G.ball ? G.ball.p : g.p, inn = (G.phase === 'show' || G.phase === 'card' || this.idle) && G.how === 'in', good = inn && g.strokes <= G.hole.par, since = t - G.shownAt
    if (walk < 1) { act = 'walk'; pose = { ...POSE.rest, hr: [-.35, .76, .14], rk: [-.1, -.75, .6] }; look = [G.hole.cup[0], .5, G.hole.cup[1]]; face = 'calm' }
    else if (inn && since > 250) { const k = since - 250; yaw = Math.atan2(Math.sin(a), -Math.cos(a)); /* the camera has come round the front */ pose = good ? g.strokes < G.hole.par && k % 2600 < 1680 ? jump(POSE.cheer, k) : pump(k) : clap(t); act = 'yay' + (good && k % 2600 < 1680); face = good ? 'grin' : 'smile'; look = null }
    else if (G.phase === 'show' && G.how !== 'rest' && !inn) { pose = rue(G.how === 'pick' ? POSE.slump : POSE.sad, t); act = 'show'; face = 'wince'; look = b0 }
    else if (struck) { pose = u > 1500 ? sway(putt ? POSE.lean : { ...POSE.hips, hr: [-.35, .76, .14], rk: [-.1, -.75, .6] } /* the club hangs, clear of the face */, t) : golfThru(u, G.power, putt); act = u > 1500 ? 'watch' : 'hit' + this.strikeT; snap = u < 1500; free = u < 1500; face = G.phase === 'roll' ? u < 60 ? 'effort' : 'ooh' : 'calm'; look = u > 170 ? b0 : look }
    else if (pract < 900) { pose = golfThru(pract, this.practP, putt); act = 'practice' + this.practT; snap = free = true; face = 'calm' }
    else { pose = golfBack(this.back, putt); pose = this.back < .03 ? bob(pose, t, .006, 300) : pose; act = 'set'; snap = this.back > .02; free = this.back > .05; w = clamp(1 - this.back * 5, 0, 1) * (1 - this.lean); face = this.back > .15 ? 'effort' : 'focus' }
    const club = putt ? 'putter' : 'club', hitting = struck && u < 45; body.hold(inn && since > 250 ? 'none' : club); if (show) body.show(true); else body.show(false)
    if (show) body.set({ x: at[0], z: at[2], yaw, pose, dt, snap, act, face, look, free, carry: true, two: act !== 'walk' && act !== 'show' && !(inn && since > 250) && !(u > 1500 && struck) && G.how !== 'splash' || aiming, hit: act === 'set' && walk === 1 || hitting ? { p: off(from, a, hitting ? u / 45 * .1 : -.17, 0, .07), at: CLUB[club], w: hitting ? 1 : w } : null })
    if (show && (struck && u < 200 && !putt || this.back > .1 && this.was < this.back * full - 4) && x.stage.views.length === 1) body.trace(.45, .84, (a, b) => x.stage.streak(a, b))
    // ---- everyone's ball
    for (const p of G.players) { const m = this.balls.get(p.id)!, live = p === g && !!G.ball && !aiming, pos = live ? G.ball!.p : p.p; m.visible = (p === g ? G.phase !== 'tour' : p.strokes > 0) && !(p.done && !(live && t - this.sinkT < 200)); if (!m.visible) continue; const sink = live && this.sinkT > 0 ? clamp((t - this.sinkT) / 170, 0, 1) : 0; m.position.set(pos[0], pos[1] - sink * .3, pos[2]); m.scale.setScalar(1 - sink * .35)
      if (live) { const L = this.lastB; if (L) { const dx = pos[0] - L[0], dz = pos[2] - L[2], d = Math.hypot(dx, dz); if (d > 1e-4) m.rotateOnWorldAxis(V(dz / d, 0, -dx / d), d / BALL * (G.ball!.air ? -.35 : 1)) } this.lastB = [...pos]; if (G.phase === 'roll' && (G.ball!.air || Math.hypot(G.ball!.v[0], G.ball!.v[2]) > 2.5)) this.trail.push([...pos], [...pos]) } if (!sink) blobs.add(pos[0], pos[2], clamp(.13 + pos[1] * .05, .13, .5), undefined, clamp(.95 - pos[1] * .15, .22, .9), .037) }
    this.trail.age(dt)
    // ---- where it's pointed
    const D = this.line, L = D.g; L.visible = G.phase === 'aim' || G.phase === 'walk' && walk > .5 || G.phase === 'hit'; if (L.visible) { const d = Math.min(G.course.dist(g.p) - .35, 10.4); L.position.set(g.p[0], 0, g.p[2]); L.rotation.y = -a; D.tip.position.set(0, .056, -Math.max(.75, d)); for (let i = 0; i < 16; i++) { const z = .62 + i * .62; D.set(i, -z, z < d - .3 ? .8 + .35 * Math.sin(t / 170 - i * .8) : 0) } }
    { const [bx, by, bw, bh] = x.stage.views[this.v].rect, on = !putt && (G.phase === 'roll' && u >= 1700 || G.phase === 'show' && !inn); this.curl.set(on ? G.bend : null, G.turned, bx + bw * .03, 1 - by - bh + bh * .06, this.people.find(p => p.id === g.id)!.color, this.n) } // the strength bar's place, once that's gone
    this.landing(t); this.meter(t); this.camera(t)
  }
  private look = { yaw: 0, on: false, shown: false }
  /** Where to stand so the ball and the bucket are both in the picture, with room to spare: near the way it was played, inside the fence, with nothing and nobody in between. */
  private both(b: P3, a: number, near: number, ms: number) {
    const G = this.G, [cx, cz] = G.hole.cup, L = this.look, shown = G.phase === 'show', pitch = .43, fov = 36, cam = this.x.stage.views[this.v].cam, wide = this.n === 2 ? 1.2 : this.n === 3 ? 1.38 : 1, tv = Math.tan(fov * wide * Math.PI / 360) * .56, th = Math.tan(fov * wide * Math.PI / 360) * Math.max(cam.aspect, this.n > 1 ? 0 : 1.6) * (this.n > 1 ? .55 : .7) /* clear of the card */, m: P3 = [(cx + b[0]) / 2, .15, (cz + b[2]) / 2], me = this.x.body(G.who.id).g.position
    const eye = (yaw: number): P3 => { const f = dirOf(yaw), s = sideOf(yaw); let D = near; for (const q of [b, [cx, .1, cz]]) { const x = q[0] - m[0], y = q[1] - m[1], z = q[2] - m[2], go = x * f[0] + z * f[2], to = go * Math.cos(pitch) - y * Math.sin(pitch); D = Math.max(D, Math.abs(x * s[0] + z * s[2]) / th - to, Math.abs(go * Math.sin(pitch) + y * Math.cos(pitch)) / tv - to) } return off(m, yaw, -D * Math.cos(pitch), 0, m[1] + D * Math.sin(pitch)) }
    const cost = (yaw: number) => { const e = eye(yaw), i = inside(e); let c = e[1] * 2.4 + Math.abs(yaw - a - .35) * 1.6 + Math.hypot(e[0] - i[0], e[2] - i[2]) * 30; for (const q of [b, [cx, .1, cz]]) for (let k = 0; k < .97; k += .04) { const x = lerp(e[0], q[0], k), y = lerp(e[1], q[1], k), z = lerp(e[2], q[2], k); if (Math.hypot(x - me.x, z - me.z) < .6 && y < 1.9) c += 3; for (const s of G.course.S) if (s.n !== 'flag' && y < s.y1 + .15 && y > s.y0 - .1 && Math.hypot(x - s.x, z - s.z) < (s.r ?? s.b * .7) + .2) c += 4 } if (Math.hypot(e[0] - me.x, e[2] - me.z) < 1.9) c += 8; return c }
    if (!L.on || shown && !L.shown) { let best = 1e9, was = L.yaw; for (let i = 0; i < 24; i++) { const y = a + .35 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, c = cost(y) - (L.on && Math.abs(y - was) < .01 ? 2 : 0); if (c < best) { best = c; L.yaw = y } } if (L.on && Math.abs(L.yaw - was) > 1) ms = 0; L.on = true; L.shown = shown }
    this.shot(eye(L.yaw), m, fov, ms)
  }
  private camera(t: number) {
    const G = this.G, g = G.who, a = g.aim, b = G.ball?.p ?? g.p, cup: P3 = [G.hole.cup[0], .3, G.hole.cup[1]], far = G.course.dist(g.p), putt = this.putt, u = t - this.turnT, tee: P3 = [G.hole.tee[0], 0, G.hole.tee[1]], ta = G.face(tee)
    const side = this.n === 2 ? .45 : this.n === 3 ? .75 : 0 /* narrow views: bring the golfer in from behind the bar */, behind = (ms: number) => { const near = putt ? clamp(far / 5, .45, 1) : 1; this.shot(off(g.p, a, putt ? -3.5 - near * .8 : -4.5, (putt ? .42 : .5) - side, putt ? 1.8 : 2.05), off(g.p, a, putt ? Math.max(.8, far * .45) : 5, (putt ? .05 : .15) - side * .8, putt ? .48 : .55), putt ? 38 : 40, ms) }
    if (G.phase === 'tour') { const k = 1 - (G.until - t) / 3000; if (k < .05) this.shot(off(cup, ta, -4.4, 1.7, 2.2), [cup[0], 1, cup[2]], 38, 0); else if (k < .5) this.shot(off(cup, ta, -5.6, 1.1, 2.6), [cup[0], .95, cup[2]], 40, 900); else { const p = off(tee, ta, -4.5, .5, 2.05); this.shot(p, off(tee, ta, 5, .15, .55), 40, 620) } return }
    if (G.phase === 'walk' || G.phase === 'aim' || G.phase === 'hit') { behind(this.fresh && u < 60 && (g.strokes > 0 || this.people.length > 1) ? 0 : 240); if (u >= 60) this.fresh = false; return }
    if (this.party && t > G.shownAt + 500) { const f = off(G.from, a, 0, -.9, 0); this.shot(off(f, a, 3.7, .5, 1.6), [f[0], this.n > 2 ? 1.66 : 1.42, f[2]], 38, t < G.shownAt + 530 ? 0 : 600); return }
    const u2 = t - this.strikeT, d = G.course.dist(b), sp = G.ball ? Math.hypot(...G.ball.v) : 0; const stop = G.phase === 'show' && G.how !== 'gone' && G.how !== 'in'; if (putt) { if (d < 1.6 || G.phase === 'show' || sp < 1.2 && u2 > 400) this.both(b, a, 3, d < 1.6 ? 330 : 240); return } if (u2 < 240) return
    if (stop || d < 3.4 && (sp < 9 || G.phase === 'show') || !G.ball!.air && sp < 1.8 /* about to stop */) { this.both(b, a, 4.1, d < 3.4 ? 330 : 240); return }
    const from = G.from, m: P3 = [lerp(from[0], b[0], .8), 0, lerp(from[2], b[2], .8)]; this.shot(off(m, a, -3.6, .7, 2.2 + b[1] * .35), [b[0], b[1] * .85 + .2, b[2]], 42, 260)
  }
  /** how hard would turn out all right from here, with a bit of slack */
  private get zone() { const G = this.G; if (!this.x.guides || G.phase !== 'aim' && G.phase !== 'walk') return null; const n = G.need, lo = Math.max(strength(G.who.club, TAP), Math.min(n.lo, n.p - .035)) /* never less than counts as a swing */, p = Math.max(n.p, lo); return { p, lo, hi: Math.max(n.hi, p + .035) } }
  /** a ring on the grass where it would finish, that moves out as the club goes back */
  private landing(t: number) {
    const G = this.G, z = this.zone, pract = t - this.practT < 1200, k = pract ? this.practP : this.top, m = this.mark; m.visible = !!z && G.phase === 'aim' && k > .025; if (!m.visible) return
    const E = G.need.ends, i = clamp((k - .03) / .03, 0, E.length - 1), a = E[Math.floor(i)], b = E[Math.ceil(i)], f = i % 1, bad = a.how === 'splash' || a.how === 'gone', good = k >= z!.lo && k <= z!.hi, s = a.how === 'in' ? 1.05 : .85 + Math.sin(t / 110) * .03; const mx = lerp(a.p[0], b.p[0], f), mz = lerp(a.p[2], b.p[2], f); m.position.set(mx, G.course.S.some(s => s.n === 'pool' && Math.hypot(s.x - mx, s.z - mz) < s.r! + .5) ? .62 : .058 /* it floats on the pool */, mz); const e = this.x.stage.views[this.v].cam.position, far = clamp((Math.hypot(mx - e.x, mz - e.z) - 9) / 14, 0, 1); m.rotation.set(far * .42, -G.who.aim, 0, 'YXZ'); /* a long way off it's bigger, and tips up to be seen */ m.scale.setScalar((good ? s * 1.15 : s) * (1 + far * .7)); for (const c of m.children) ((c as T.Mesh).material as T.MeshBasicMaterial).color.set(good ? '#b8f05a' : bad ? '#f0694f' : '#fffdf6')
  }
  /** the card beside the golfer: how far back is how hard, and how hard it needs */
  private meter(t: number) {
    const G = this.G, e = this.bar; if (!e.on(G.phase === 'aim' || G.phase === 'walk' || G.phase === 'hit' || G.phase === 'roll' && t - this.strikeT < 1700)) return; const [bx, by, bw, bh] = this.x.stage.views[this.v].rect, c = G.who.club, live = G.phase === 'roll' || G.phase === 'hit' && G.heard, pract = !live && t - this.practT < 1200, k = live ? G.power : pract ? this.practP : this.top, d = G.course.dist(G.who.p)
    e.place(bx + bw * (this.n > 1 ? .04 : .03), 1 - by - bh + bh * .06, bh * .52, this.n); e.title(CLUBS[c].short, this.people.find(p => p.id === G.who.id)!.color); e.marks(Array.from({ length: Math.floor(RANGE[c] / TICK[c]) }, (_, i) => [(i + 1) * TICK[c] / RANGE[c], String((i + 1) * TICK[c])]), 1.02)
    if (G.phase === 'aim' || G.phase === 'walk') { this.lit = this.zone; e.zone(this.lit) } const z = this.lit; e.fill(k, live ? k > 1.04 ? 'Too hard' : !z ? '' : k < z.lo - .01 ? 'Too soft' : k > z.hi + .01 ? 'Too hard' : 'Spot on' : pract ? 'Practice' : `${d.toFixed(d < 10 ? 1 : 0)} m`, k > 1.02 ? 'over' : live && z && k >= z.lo - .01 && k <= z.hi + .01 ? 'spot' : '')
  }
  /** what only this view should show */
  draw(cam: T.PerspectiveCamera | null, mine: boolean) { [...this.line.g.children, ...this.mark.children].forEach(c => c.layers.set(mine || !cam ? 0 : 5)); if (cam) this.trail.draw(cam, .055, .6) }
  /** in the way of someone else's shot */
  blocks(cam: T.PerspectiveCamera, ball: P3) { return stands(cam, this.x.body(this.G.who.id).g.position, ball) }
  /** the camera has swung round to the person who just holed it */
  get party() { const G = this.G; return (G.phase === 'show' || G.phase === 'card' || this.idle) && G.how === 'in' }
  get spot() { return (this.G.ball && this.G.phase !== 'aim' && this.G.phase !== 'walk' ? this.G.ball.p : this.G.who.p) as P3 }

  card() {
    const G = this.G, h = G.hole, row = (g: Golfer) => { const w = this.people.find(p => p.id === g.id)!, now = g === G.who && !this.idle; return `<div class="${now ? 'on' : ''}" style="--c:${w.color}"><span>${esc(g.name)}</span><i>${g.strokes ? g.strokes : '&ndash;'}</i><b>${signed(G.vs(g)).replace('Par', 'E')}</b></div>` }
    return `<p><b>${G.n + 1}</b><span>${h.name}</span><em>Par ${h.par}</em></p>${G.players.map(row).join('')}`
  }
  dispose() { const S = this.x.stage.scene; for (const b of this.balls.values()) { S.remove(b); b.traverse(o => (o as T.Mesh).geometry?.dispose()) } S.remove(this.line.g, this.mark, this.trail.mesh); this.mark.children.forEach(c => (c as T.Mesh).geometry.dispose()); this.line.free(); this.bar.remove(); this.curl.remove() }
}

/** Everyone round the same nine buckets: at once, each in their own part of the screen, or one ball at a time. */
export class GolfView implements Sport {
  rounds: Round[]; private holes: number[]; private laid: Laid | null = null; private laidN = -1; private dog: Dog; private dogT = -1e9; private boingT = -1e9; private restT = 0; private crowd: ReturnType<Ctx['body']>[] = []; private best: number; private going = false; private flagT = -1e9
  constructor(private x: Ctx, t: number) {
    const S = x.stage, phones = [...new Set(x.people.map(p => p.phone))], sets = x.together && phones.length > 1 ? phones.map(f => x.people.filter(p => p.phone === f)) : [x.people]; S.yard.use('golf'); S.split(sets.length); this.holes = x.quick ? QUICK : HOLES.map((_, i) => i); this.best = store.get('fs-golf-' + this.holes.length); this.dog = new Dog(S.scene); this.rounds = []
    sets.forEach((p, i) => this.rounds.push(new Round(x, p, i, sets.length, this.holes, t, this))); this.dress(0); S.each = (cam, n) => this.each(cam, n)
  }
  get calm() { return this.rounds.every(r => r.still) }
  /** the round tests and clips look at */ get links() { return this.rounds[0].G }
  get over() { return this.rounds.every(r => r.G.phase === 'over') && this.x.now() - this.endT > 900 } private endT = 0
  private of(id: string) { return this.rounds.find(r => r.has(id)) }
  actor(phone: string) { for (const r of this.rounds) { const a = r.actor(phone); if (a) return a } return null }
  swing(id: string, T: number, n: number, t: number) { this.of(id)?.G.swing(id, n, T, t) }
  confirm(id: string, n: number, _T: number, power: number, _r: number, twist: number) { this.of(id)?.G.confirm(id, n, power, twist) }
  aim(id: string, d: number) { this.of(id)?.G.turn(id, d) }
  pick(id: string, c: string) { if (c === 'club') this.of(id)?.G.club(id) }
  cue(id: string): Cue { return this.of(id)!.cue(id, this.rounds.filter(r => !r.idle).map(r => r.G.who.name)) }
  todo() { return this.rounds.flatMap(r => r.todo()) }
  progress() { return `Hole ${this.rounds[0].G.n + 1} of ${this.holes.length}` }
  /** put this hole's things out */
  dress(n: number) { if (this.laidN === n || !this.rounds.length && n) return; this.laidN = n; this.laid?.free(); this.laid = lay(this.x.stage.yard.golf, HOLES[this.holes[n]], n, this.rounds.length || 1); this.x.stage.tidy() }
  hit(n: string, _p: P3, t: number) { if (n === 'dog') this.dogT = t; if (n === 'tramp') this.boingT = t; if (n === 'flag') this.flagT = t }

  tick(t: number, dt: number) {
    const x = this.x, S = x.stage, R = this.rounds; for (const r of R) r.tick(t, dt)
    // Nobody plays the next hole until everyone has finished this one.
    if (R.every(r => r.idle)) { if (!this.restT) { this.restT = t; if (R.length > 1 && R[0].G.phase === 'wait') this.standings() } if (R[0].G.phase === 'over') this.endT ||= t; else if (!this.going && t - this.restT > (R.length > 1 ? 1900 : 0)) { this.going = true; x.wipe(() => { const now = x.now(); this.going = false; this.restT = 0; for (const r of R) r.resume(now); for (const v of S.views) v.cut() }) } }
    const L = this.laid!, h = HOLES[this.holes[this.laidN]], G = R[0].G, a = Math.atan2(h.cup[0] - h.tee[0], h.tee[1] - h.cup[1]), cup: P3 = [h.cup[0], 0, h.cup[1]]
    if (L.mat) { const k = t - this.boingT, s = k < 700 ? Math.sin(k / 42) * Math.exp(-k / 170) : 0; L.mat.position.y = .76 - s * .22 } L.flag.rotation.z = t - this.flagT < 600 ? Math.sin((t - this.flagT) / 30) * .12 * Math.exp(-(t - this.flagT) / 160) : 0
    const d = h.things.find(q => q.k === 'dog'); this.dog.g.visible = !!d; if (d) { const up = t - this.dogT < 4200; this.dog.set(d.x, d.z, up ? Math.atan2(R[0].spot[0] - d.x, R[0].spot[2] - d.z) : 1.2, 0, t, !up) }
    // ---- a small crowd by the green, off to the sides
    const happy = R.some(r => (r.G.phase === 'show' || r.G.phase === 'card') && r.G.how === 'in' && r.G.who.strokes <= r.G.hole.par), live = (this.crowd = [], R).map(r => r.G.phase === 'roll' ? r.G.ball!.p : null).find(Boolean) ?? null, yaw = Math.atan2(-Math.sin(a), Math.cos(a)); let i = 0
    const won = R.find(r => r.party), star = won && x.body(won.G.who.id).g.position.toArray() // they turn to whoever just holed out
    const stand = (b: ReturnType<Ctx['body']>, n: number) => { const s = n % 2 ? 1 : -1, p = G.course.clear(off(cup, a, .9 + (n >> 1) * .7, s * (2.9 + (n >> 1) * .75), 0)); b.hold('none'); b.show(true); this.crowd.push(b); b.set({ x: p[0], z: p[2], yaw: star ? Math.atan2(star[0] - p[0], star[2] - p[2]) : yaw + s * .5, pose: happy ? n % 3 ? jump(POSE.cheer, t + n * 150) : clap(t) : bob(n % 2 ? POSE.rest : POSE.hips, t + n * 540), dt, act: happy ? 'yay' : 'idle', face: happy ? 'grin' : live ? 'ooh' : 'calm', look: live }) }
    const playing = new Set(R.map(r => r.G.who.id)); for (const p of x.people) if (!playing.has(p.id)) stand(x.body(p.id), i++)
    for (let n = 0; n < 4; n++) { const l = x.local(n), on = n < 2 && i < 2; if (on) stand(l, i++); else l.show(false) }
    S.ball(null); S.ring(null)
  }
  /** each view sees its own aim line, and nobody else's back */
  private each(cam: T.PerspectiveCamera | null, n: number) {
    const R = this.rounds, seen: P3[] = [], free = (p: T.Vector3) => { const ok = !cam || !seen.some(q => over(cam, p, q) || over(cam, V(...q), [p.x, 0, p.z])); if (ok) seen.push([p.x, 0, p.z]); return ok } /* one in front of another is a muddle */, own = R[n] && this.x.body(R[n].G.who.id).g.position, me: P3 | null = own ? [own.x, 0, own.z] : null, party = !!R[n]?.party, gone: T.Vector3[] = [], at = R[n]?.spot, G = R[n]?.G, aim = !!G && !party && (G.phase === 'aim' || G.phase === 'walk' || G.phase === 'hit' || G.phase === 'show' || G.phase === 'roll' && G.who.club === 'putter'), close = (b: { g: T.Object3D }) => !!me && Math.hypot(b.g.position.x - me[0], b.g.position.z - me[2]) < .75 /* two people putting from the same spot */; R.forEach((r, i) => { r.draw(cam, i === n); const b = this.x.body(r.G.who.id), on = r.G.phase !== 'tour' && (!cam || i === n || R[n] && !r.blocks(cam, R[n].spot) && !close(b) && !((aim || party) && over(cam, b.g.position, me!)) && !(party && stands(cam, b.g.position, me!)) && (i === n || !(aim || party) || free(b.g.position))); b.g.visible = b.item.visible = on; if (cam && !on) gone.push(b.g.position) }); for (const b of this.crowd) { const on = !cam || !(party && (close(b) || over(cam, b.g.position, me!) || stands(cam, b.g.position, me!, 1.7) || !free(b.g.position))) && (!aim || b.g.position.distanceTo(cam.position) > Math.hypot(at![0] - cam.position.x, cam.position.y, at![2] - cam.position.z) + .3 && !stands(cam, b.g.position, at!) && !stands(cam, b.g.position, [G!.hole.cup[0], 0, G!.hole.cup[1]])); b.g.visible = b.item.visible = on; if (cam && !on) gone.push(b.g.position) } blobs.mask(gone); if (cam && this.laid) { const L = this.laid; flutter(L, cam, this.x.now()); L.flag.visible = cam.position.distanceTo(L.flag.position) > 3.3 && !party /* never across a face */ }
  }
  private all() { return this.rounds.flatMap(r => r.G.players.map(g => ({ g, G: r.G, vs: r.G.vs(g) }))).sort((a, b) => a.vs - b.vs) }
  private standings() { const r = this.all(), d = r[1].vs - r[0].vs; this.x.say('', d ? `${r[0].g.name} leads by ${d}` : `${r[0].g.name} and ${r[1].g.name} are level`, 1700) }
  hud() {
    const n = this.rounds.length; if (this.rounds.every(r => r.G.phase === 'tour')) return ''; if (n === 1) return `<section class="golf">${this.rounds[0].card()}</section>`
    return this.rounds.map((r, i) => { const [x, y, w] = this.x.stage.views[i].rect; return `<section class="golf part n${n}" style="left:calc(${x * 100}% + ${n > 2 ? .8 : 1.6}vw);top:calc(${y * 100}% + 3vh);max-width:${w * 100 - 3}vw">${r.card()}</section>` }).join('')
  }
  ranks(): Rank[] { const r = this.all(); return r.map(({ g, G, vs }) => { const tot = G.total(g), ace = g.card.filter(c => c === 1).length, bird = g.card.filter((c, i) => c !== null && c > 1 && c < HOLES[this.holes[i]].par).length; return { id: g.id, name: g.name, color: this.x.people.find(p => p.id === g.id)!.color, score: signed(vs), won: vs === r[0].vs, note: [`${tot} shots`, ace ? `${ace} hole${ace > 1 ? 's' : ''} in one` : '', bird ? `${bird} birdie${bird > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ') } }) }
  headline() { const r = this.all(), tot = Math.min(...r.map(q => q.G.total(q.g))), was = this.best; if (!was || tot < was) store.set('fs-golf-' + this.holes.length, tot); if (r.length === 1) return was && tot >= was ? `Best so far: ${was} shots` : 'New best round!'; return r[0].vs === r[1].vs ? 'It’s a tie' : `${r[0].g.name} wins` }
  dispose() { const S = this.x.stage; S.each = null; for (const r of this.rounds) { r.dispose(); const b = this.x.body(r.G.who.id); b.g.visible = b.item.visible = true } this.laid?.free(); S.scene.remove(this.dog.g); this.dog.g.traverse(o => (o as any).geometry?.dispose()); S.yard.use('golf') }
}
