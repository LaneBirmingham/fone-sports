import { SWAP, Tennis, WINDOW, type Body, type Side, type TennisEvent } from '../sports/tennis-rules'
import { Quaternion } from 'three'
import { sfx } from '../sound'
import { CAST } from './fx'
import { clamp, ease, lerp, type P3 } from './build'
import { POSE, LOCALS, Person, lookOf, bob, clap, clip, forehand, jump, pump, serving, tweak, type Face, type Pose, rue } from './person'
import { Stroke } from './motion'
import { any, esc, type Ctx, type Cue, type Rank, type Sport, type Todo } from './sport'

const ABOUT = new Quaternion(0, 1, 0, 0) // facing the other way
const word = (e: number) => Math.abs(e) < 45 ? 'Perfect!' : Math.abs(e) < 110 ? e < 0 ? 'Bit early' : 'Bit late' : e < 0 ? 'Early' : 'Late'
export class TennisView implements Sport {
  private G: Tennis; private bodies = new Map<Body, Person>(); private extra: Person[] = []; private names = new Map<Body, { name: string; color: string }>(); private two = false; private pointT = -1e9; private hitT = 0; private won: Side = 1; private lent = new Set<string>(); private off: { id: string; x: number; z: number; at: number } | null = null; private swapped = ''; private nudges = 0; private first = 0; private met = new Map<Body, { from: number; at: number; p: P3 | null; stroke: Stroke }>()
  constructor(private x: Ctx, t: number) {
    const S = x.stage, bodies = Tennis.teams(x.people.map(p => p.id), x.versus), seen = new Set<string>(); let l = 2; S.yard.use('tennis'); this.two = ([1, -1] as Side[]).every(s => bodies.some(b => b.side === s && b.owner)); S.split(this.two ? 2 : 1);
    for (const b of bodies) {
      const w = x.people.find(p => p.id === b.owner); if (w) { this.names.set(b, w); if (seen.has(w.id)) { const twin = new Person(S.scene, lookOf(w.fit), w.color); this.extra.push(twin); this.bodies.set(b, twin) } else { seen.add(w.id); this.bodies.set(b, x.body(w.id)) } }
      else { const n = l++ % 4; this.names.set(b, LOCALS[n]); this.bodies.set(b, x.local(n)) }
    }
    for (const p of this.bodies.values()) { p.show(true); p.hold('racket') }
    this.G = new Tennis(bodies, x.timing, x.quick ? 1 : 2, e => this.on(e), t, undefined, Tennis.bench(x.people.map(p => p.id), x.versus)); this.first = t + 3000; for (const s of [1, -1]) S.shot([6 * s, 4, 14 * s], [0, 1, 0], 40, 0, this.half(s as Side))
  }
  /** from the net, back at whoever was behind it */
  private cheer(s: Side, fov: number, v: number) { const p = this.G.team(s).find(b => !b.net)!; this.x.stage.shot([p.x * .7 + 1.5 * s, 2.1, p.z - 5.6 * s], [p.x, 1.85, p.z], fov, 700, v) }
  /** whose part of the screen a side of the net plays in */
  private half(s: Side) { return this.two && s < 0 ? 1 : 0 }
  get over() { return this.G.phase === 'over' }
  get calm() { const G = this.G; return G.phase !== 'rally' && !(G.phase === 'serve' && G.tossAt) }
  actor(phone: string) { return this.x.people.find(p => p.phone === phone)?.id ?? null }
  swing(id: string, T: number, n: number, t: number) { this.G.swing(id, T, n, t) }
  confirm(id: string, n: number, T: number, power: number, rise: number) { this.G.confirm(id, n, T, power, rise) }
  press(id: string, _T: number, t: number) { this.G.press(id, t) }
  cue(id: string): Cue {
    const G = this.G, s = G.server, k = `${G.score[1]}-${G.score[-1]}-${G.games[1]}-${G.games[-1]}`
    if (G.bench.includes(id) && !this.over) return { quit: true, mode: 'tap', big: G.swapIn ? 'Catch your breath' : 'You’re on!', sub: G.swapIn === 0 ? 'Get your racket ready' : G.swapIn === 1 ? 'You’re on after this point' : `You’re on in ${G.swapIn} points`, buzz: G.swapIn ? undefined : [40, 60, 40], key: 'b' + G.swapIn }
    if (G.phase === 'serve' && s.owner === id) return { quit: true, mode: 'swing', big: 'Your serve', sub: this.nudges ? 'Press to toss it up and swing, or it’ll be served for you' : 'Press to toss it up, swing when it goes green', buzz: 35, key: 's' + k + this.nudges }
    return { quit: true, mode: 'swing', big: G.phase === 'serve' ? `${this.names.get(s)!.name} to serve` : 'Eyes up', sub: 'Swing when the ball goes green. Early goes left, late goes right.', key: 'r' + k }
  }
  todo(): Todo[] {
    const G = this.G, g = this.x.guides; if (G.phase !== 'serve' && G.phase !== 'rally' || G.pend || this.first && this.x.people.length > 2) return []
    return this.x.people.flatMap((p): Todo[] => { const b = G.bodies.find(b => b.owner === p.id); if (!b) return []; const v = this.two ? this.half(b.side) : undefined; return [G.phase === 'serve' && G.server.owner === p.id ? { id: p.id, k: 'serve', v, now: this.nudges > 0, text: this.nudges ? `${p.name}, press your phone, then swing to serve` : g ? 'Press your screen to toss it up, then swing on the green' : 'Press your screen to toss it up, then swing' } : { id: p.id, k: 'hit', v, soft: true, text: g ? 'Hold the screen and swing when the ball goes green' : 'Hold the screen and swing as the ball gets to you' }] })
  }
  progress() { const G = this.G; return `${G.toWin > 1 ? `Game ${G.games[1] + G.games[-1] + (this.over ? 0 : 1)} of at most 3, ` : ''}${G.label(1)}–${G.label(-1)}` }
  private team(s: Side) { return [...new Set(this.G.team(s).map(b => this.names.get(b)!.name))].join(' + ') }
  /** with whoever's sitting out */
  private all(s: Side) { return s > 0 && this.G.bench.length ? this.x.people.map(p => p.name).join(' + ') : this.team(s) }
  private human(s: Side) { return this.G.team(s).some(b => b.owner) }
  private on(e: TennisEvent) {
    const x = this.x, S = x.stage, t = x.now(), G = this.G
    if (e.type === 'toss') { sfx.whoosh(.1); this.nudges = 0 }
    if (e.type === 'remind') { this.nudges++; sfx.tick() } // todo() has the words, so that's never said twice
    if (e.type === 'swap') { const w = x.people.find(p => p.id === e.on)!, o = x.people.find(p => p.id === e.off)!; this.off = { id: o.id, x: x.body(o.id).g.position.x, z: x.body(o.id).g.position.z, at: t }; this.names.set(e.b, w); this.bodies.set(e.b, x.body(w.id)); this.swapped = `${w.name} is on, ${o.name} takes a break`; x.reply(w.id, { hit: true, snd: 'join', say: 'You’re on!', buzz: [40, 60, 40] }) }
    if (e.type === 'hit') { this.hitT = t
      const p = G.ball(t); sfx.hit(e.power); S.pow(p, .22 + e.q * .2 + (e.fast ? .2 : 0)); if (e.fast) { S.shake(.09, this.half(e.b.side)); S.zoom(3, this.half(e.b.side)); sfx.crack(.8) } if (e.q > .8) S.burst(p, { n: 9, colors: ['#fffbe0', '#e3ee4a'], speed: 2.4, up: 1.2, size: .06, life: 260 })
      const w = e.auto ? 'Served for you' : e.serve ? e.fast ? 'Power serve!' : 'Good serve' : e.lob ? 'Lob' : e.volley && Math.abs(e.e) < 110 ? 'Volley!' : word(e.e); if (e.b.owner) { x.tip(w, [e.b.x, 2.4, e.b.z], Math.abs(e.e) < 45 || e.fast ? '#ffe08a' : undefined, this.half(e.b.side)); x.reply(e.b.owner, { hit: !e.auto, power: e.power, say: w, buzz: e.q > .8 ? 55 : 30 }); x.log({ hit: { id: e.b.owner, n: e.n, e: Math.round(e.e), power: +e.power.toFixed(2), bias: Math.round(x.timing.bias(e.b.owner)), serve: e.serve } }) } else if (e.fast) x.tip('Power serve!', [e.b.x, 2.4, e.b.z])
    }
    if (e.type === 'whiff' && e.b.owner) { const w = e.out ? 'Out of reach' : e.e < 0 ? 'Too early' : 'Too late'; sfx.whoosh(.7); x.tip(w, [e.b.x, 2.4, e.b.z], '', this.half(e.b.side)); x.reply(e.b.owner, { hit: false, say: w }); x.log({ whiff: { id: e.b.owner, n: e.n, e: Math.round(e.e) } }) }
    if (e.type === 'bounce') { sfx.bounce(); S.dust(e.p, 6) }
    if (e.type === 'point') { this.pointT = t; this.won = e.side; const h = this.human(e.side); h ? sfx.point() : sfx.lose(); if (e.rally > 6) sfx.crowd(); if (e.call || e.rally > 9) x.say(e.call, e.rally > 9 ? `${e.rally} shot rally!` : e.good ? any(['Winner!', 'Too good', 'What a shot']) : '', 1500); for (const p of x.people) { const mine = G.team(e.side).some(b => b.owner === p.id) || e.side > 0 && G.bench.includes(p.id); x.reply(p.id, { hit: mine, snd: 'point', buzz: mine ? [30, 40, 60] : 20, say: mine ? 'Your point' : undefined }) } x.log({ point: { side: e.side, rally: e.rally } }) }
    if (e.type === 'game' || e.type === 'match') { const h = this.human(e.side); h ? sfx.cheer() : sfx.crowd(); if (h) S.confetti([0, 4, e.side * 4], 110, 7); x.say(e.type === 'match' ? 'Game, set and match' : 'Game!', this.all(e.side), 2900) }
    if (e.type === 'serve') queueMicrotask(() => { // three or four people are told who's with whom before anything else
      const x = this.x, n = `${this.names.get(e.b)!.name} to serve`; if (this.first && x.people.length > 2) x.say('', this.G.bench.length ? `Two at a time. ${x.people.find(p => p.id === this.G.bench[0])!.name} swaps in after ${SWAP} points.` : `${this.team(1)} against ${this.team(-1)}`, 2900)
      else if (this.swapped || !e.call) x.say('', this.swapped || n, this.swapped ? 2400 : 1500); this.swapped = ''
    })
  }

  tick(t: number, dt: number) {
    const G = this.G, x = this.x, S = x.stage; for (const p of x.people) { const a = x.away(p.id); if (a !== this.lent.has(p.id)) { a ? this.lent.add(p.id) : this.lent.delete(p.id); G.lend(p.id, a, t) } } G.tick(t); if (this.first && t > this.first) { this.first = 0; if (x.people.length > 2 && G.phase === 'serve' && !G.tossAt) x.say('', `${this.names.get(G.server)!.name} to serve`, 1500) }
    const bl: P3 = G.ball(t), pend = G.pend
    for (const [b, p] of this.bodies) {
      let m = this.met.get(b); const mine = pend?.b === b && b.swingAt > 0; if (!m || m.from !== b.swingAt) { this.met.set(b, m = { from: b.swingAt, at: mine ? pend!.at : b.swingAt + 80, p: null, stroke: new Stroke() }); m.stroke.start(t, m.at, dt, p.now()) } if (mine) { m.at = pend!.at; m.p = pend!.p } // 0 is the moment racket meets ball
      const before = m.stroke.before, u = m.stroke.step(t, m.at, dt, mine), sp = G.moving(b, t), face = b.side === 1 ? Math.PI : 0, serving_ = G.phase === 'serve' && G.server === b, due = G.contacts.find(c => c.b === b), wait = due ? due.t - t : 9e3, up = serving_ && G.tossAt > 0
      let pose: Pose = bob(POSE.ready, t + b.x * 90, .02, 120), yaw = face, snap = false, act = 'ready', live = null, carry = true, look: P3 | null = bl, F: Face = 'focus', hit = null as { p: P3; at: number; w: number } | null
      const ended = G.phase === 'point' || G.phase === 'game' || G.phase === 'over', serve = b === G.server && (G.phase === 'serve' || G.rally === 1 && !due)
      if (u < 520 && u >= -before - 1 && b.swingAt > 0) { snap = true; act = 'hit' + b.swingAt; pose = serve ? serving(u, before, m.stroke.from!) : forehand(u, before, m.p ? clamp(1 - m.p[1], 0, 1) : 0, m.stroke.from!); F = u < 150 ? 'effort' : 'focus'; if (m.p) hit = { p: m.p, at: .5, w: m.stroke.grip(t) } }
      else if (ended && t > this.pointT + 260) { const w = b.side === this.won, big = G.phase !== 'point'; pose = w ? big ? jump(POSE.cheer, t + (b.net ? 90 : 0)) : b.net ? clap(t) : pump(t - this.pointT - 260) : rue(big ? POSE.sad : POSE.slump, t); act = 'end' + w + big; yaw = G.phase === 'point' ? face : G.phase === 'over' ? face - .25 : this.two && b.side < 0 ? Math.PI + .2 : .2; /* the winning shot looks back from the net */ F = w ? 'grin' : 'sad'; look = null }
      else if (up) { pose = clip([[0, tweak(POSE.ready, { hip: [0, .06, 0], chest: [0, .08, -.04], head: [0, .08, -.06] })], [250, tweak(POSE.toss, { hip: [0, -.09, -.03], chest: [0, -.08, 0], head: [0, -.08, .02], hr: [.06, -.16, .12], hl: [0, -.05, 0], tw: [.08, .16, 0] })], [560, tweak(POSE.toss, { hip: [0, -.02, .05], chest: [0, 0, .01], hr: [-.03, .03, -.05], hl: [0, .03, 0], tw: [-.06, -.12, 0] })], [900, tweak(POSE.toss, { hip: [0, -.05, .05], chest: [0, -.03, 0], hr: [-.04, 0, -.06], hl: [.02, -.2, .02], tw: [-.08, -.14, 0] })]], t - G.tossAt); act = 'toss' }
      else if (wait < 520) { pose = clip([[-520, POSE.ready], [-260, POSE.back], [0, tweak(POSE.back, { tw: [-.06, -.12, 0], hr: [-.02, .02, -.06] })]], -wait); act = 'back' }
      else if (sp > .5) { const dx = b.gx - b.fx, dz = b.gz - b.fz; yaw = face + (b.side === 1 ? -1 : 1) * clamp(dx * b.side * (Math.abs(dz) > 3 ? .1 : .35), -.7, .7) * -1; act = 'run' }
      else if (b.owner && (b.side === 1 || this.two) && (serving_ || G.phase === 'serve')) { live = x.live(b.owner); if (live) { if (b.side < 0) live.premultiply(ABOUT); pose = bob(POSE.stand, t); act = 'live' } }
      p.set({ x: b.x, z: b.z, stroll: G.phase === 'serve' && !G.tossAt ? 9 : undefined /* changing places between points: quick, but on foot */, yaw, pose, dt, snap, live, act, carry, look, face: F, hit }); if (act.startsWith('hit') && u < 130) p.trace(.3, .7, (a, b) => S.streak(a, b))
    }
    for (const id of G.bench) { const b = x.body(id), o = this.off?.id === id ? this.off : null, k = o ? ease(clamp((t - o.at) / 1300, 0, 1)) : 1, go = k < 1; b.show(true); b.hold('racket'); b.set({ x: lerp(o?.x ?? 5.5, 5.5, k), z: lerp(o?.z ?? 1, 1, k), yaw: go ? 1.4 : -1.4, pose: go ? bob(POSE.ready, t) : t - this.pointT < 1200 && this.won > 0 ? clap(t) : bob(POSE.hips, t), dt, act: go ? 'off' : t - this.pointT < 1200 && this.won > 0 ? 'clap' : 'bench', look: go ? null : bl }) }
    const used = new Set(this.bodies.values()); for (let i = 0; i < 4; i++) { const l = x.local(i), on = used.has(l); if (on) continue; const watch = (i === 0 || i === 1) && !(CAST && this.two) /* two halves are enough for a TV to draw */; l.show(watch); if (watch) { const px = i ? 5.6 : -5.6, w = t - this.pointT < 1200; l.hold('none'); l.set({ x: px, z: i ? -1.4 : -2, yaw: px > 0 ? -1.2 : 1.2, pose: w ? clap(t + i * 60) : bob(i ? POSE.hips : POSE.rest, t + i * 300), dt, act: w ? 'yay' : 'idle', face: w ? 'smile' : 'calm', look: bl }) } }
    const b = bl; S.ball(b, 'tennis', G.phase !== 'serve')
    // ---- when it counts: a circle that goes green at the top of the toss, and a strip of court for the ball to land in
    const c = G.contacts.find(c => c.b.owner && !c.out && t < c.t + WINDOW.late * c.w), on = x.guides, sv = G.server; S.guideIn = this.two ? this.half(G.phase === 'serve' ? sv.side : c?.b.side ?? 1) : -1
    if (on && G.phase === 'serve' && sv.owner && G.tossAt && sv.swingAt < G.tossAt) { const u = t - G.tossAt - WINDOW.top; S.ring([sv.x + sv.side * .3, 2.3, sv.z - sv.side * .4], (u + WINDOW.top) / (WINDOW.top - 150), Math.abs(u) < 150, .3) } else S.ring(null)
    if (on && G.phase === 'rally' && c && !pend) { const a = G.at(c.t - WINDOW.early * c.w), z = G.at(c.t + WINDOW.late * c.w * .6), k = c.t - t; S.zone([a[0], 0, a[2]], [z[0], 0, z[2]], k < WINDOW.early * c.w, .9 * clamp((t - this.hitT) / 200, 0, 1), 2, clamp(1 - (k - WINDOW.early * c.w) / 450, 0, 1)) } else S.zone(null)
    if (this.two) for (const s of [1, -1] as Side[]) { // each from behind their own players, following the one who's about to hit
      const v = this.half(s), T = G.team(s), me = (due => due?.b.side === s ? due.b : null)(G.contacts.at(-1)) ?? (G.server.side === s && G.phase === 'serve' ? G.server : T.find(p => !p.net)!), a = me.gx * .78 + b[0] * .1
      if (this.over) this.cheer(s, 50, v); else S.shot([a, 5, 14.6 * s], [a * .8 + b[0] * .1, .75, -1.6 * s], 43, 520, v)
    } else if (this.over) this.cheer(this.won, 40, 0)
    else { // and a step sideways when a wide ball would take whoever hits it out of the picture
      const d = G.contacts.at(-1)?.b, w = d?.owner && G.phase === 'rally' ? Math.sign(d.gx) * Math.max(0, Math.abs(d.gx) - 2.6) * .6 : 0; S.shot([b[0] * .12 + w, 4.7, 13.4], [b[0] * .16 + w, .6, -.4], 37.5, 500)
    }
  }
  hud() { const G = this.G, G2 = G.toWin > 1; return `<section class="tennis">${([1, -1] as Side[]).map(s => `<div style="--c:${G.team(s).some(b => b.owner) ? this.names.get(G.team(s)[0])!.color : '#5d6470'}" class="${G.server.side === s ? 'serving' : ''}"><span>${esc(this.team(s))}</span>${G2 ? `<b>${G.games[s]}</b>` : ''}<b>${G.label(s)}</b></div>`).join('')}</section>` }
  ranks(): Rank[] { const G = this.G; return ([1, -1] as Side[]).sort((a, b) => G.games[b] - G.games[a]).map(s => ({ id: G.team(s).find(b => b.owner)?.owner ?? null, name: this.all(s), color: this.names.get(G.team(s)[0])!.color, score: G.toWin > 1 ? String(G.games[s]) : G.label(s) === '40' && G.games[s] ? 'Won' : G.games[s] ? 'Won' : G.label(s), won: s === this.won })) }
  headline() { return `${this.all(this.won)} win${this.all(this.won).includes('+') ? '' : 's'}${this.G.best > 8 ? `, longest rally ${this.G.best}` : ''}` }
  dispose() { for (const p of this.extra) p.remove(); this.x.stage.ball(null); this.x.stage.ring(null); this.x.stage.zone(null); this.x.stage.guideIn = -1 }
}
