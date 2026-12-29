import { Cricket, WINDOW, BALLS, PITCH, type Ball, type CricketEvent, type Fielder } from '../sports/cricket-rules'
import { YARD } from '../sports/yard-size'
import { sfx } from '../sound'
import type { Object3D } from 'three'
import { V, clamp, ease, lerp, type P3 } from './build'
import { POSE, LOCALS, DELIVERY, Dog, Person, batting, waiting, bob, clap, clip, jump, mix, pump, throwing, tweak, type Face, type Pose, rue, sway } from './person'
import { Stroke, glide, track } from './motion'
import { Replay, Tape } from './replay'
import { blobs } from './yardfx'
import { any, esc, type Ctx, type Cue, type Rank, type Sport, type Todo } from './sport'

/** what the lobby promises: with a crowd it's one over each, however long a game was asked for */
export const overs = (people: number, quick: boolean) => people > 2 ? '1 over each, 3 outs' : quick ? '1 over, 3 outs' : '2 overs, 3 outs'
const TOP = -10.6, STAND = { x: -.56, z: PITCH.bat }
const LINES: Record<string, string[]> = {
  four: ['Into the palings', 'Nan’s not running for that', 'All along the carpet', 'Shaz just watched it go'],
  six: ['Fence on the full', 'Off the palings, no bounce', 'That’ll leave a mark on the fence'],
  over: ['You hit it, you get it', 'Rules are rules', 'Next door’s ball now'],
  glass: ['Everyone inside, act normal', 'That’s coming out of your pocket money', 'Nobody saw anything'],
  bowled: ['Hit the bin', 'Lid’s off', 'Straight through the gate'], nick: ['The wickie never drops one', 'Bin’s got safe hands'], drop: ['Put down!', 'Butterfingers', 'Dropped it!'],
  dog: ['The dog’s got it!', 'Drop it! Drop it!', 'Good girl. Bad girl.'], pool: ['Splash! Who’s going in?', 'Straight in the drink'], hoist: ['Off the Hills hoist!', 'Mind the washing!'],
}

/** an even start and stop over the first and last part of the way, f 0 to 1 */
const trot = (f: number, a: number) => (f < a ? f * f / 2 / a : f > 1 - a ? 1 - a - (1 - f) ** 2 / 2 / a : f - a / 2) / (1 - a)
/** where a bowler's feet go: ms from the ball leaving the hand, how high, how far down the yard */
const STRIDE: ['fr' | 'fl', number[][]][] = [['fr', [[-400, .16, -6.3], [-300, .2, -5.75], [-185, 0, -5.1], [-75, .01, -5.1], [85, .34, -4.4], [260, 0, -3.5], [600, 0, -3.5]]], ['fl', [[-400, .05, -5.95], [-250, .36, -5.2], [-75, 0, -4.17], [275, 0, -4.17], [380, .14, -3.7], [500, 0, -3.35], [600, 0, -3.35]]]]

export class CricketView implements Sport {
  private C: Cricket; private dog: Dog; private hist: { s: string; c: string }[] = []; private kmh = 0; private kmhT = -1e9; private lidT = -1e9; private bow = { x: 1, z: -6 }; private batAt = { x: STAND.x, z: STAND.z }; private last = new Map<Person, { x: number; z: number; v: number }>()
  private fieldT = -1e9; private throwT = -1e9; private outT = -1e9; private bigT = -1e9; private how = ''; private view: { p: P3; f?: Fielder } | null = null; private trailOn = true; private t = 0; private seenHoist = false; private catchT = -1e9; private pickT = -1e9; private dropT = -1e9; private sw = { from: -1e9, at: 0, go: 0, p: null as P3 | null }; private stroke = new Stroke(); private lifted = 0; private bu = -1e9; private low = { at: 0, y: 1 }; private loft = 0; private lastHand: P3 | null = null; private picked: Fielder | null = null; private dropper = ''; private cut = true; private broken: number[] = []; private beat = 0; private let: number | null = null; private good = false; private near: P3 = [.1, 0, 3.1]; private far0: P3 = [.1, 0, 6.3]
  /** since when they've been away */ private quiet = new Map<string, number>()
  private tape: Tape; private rep: Replay | null = null; private due = 0; private frozen = 0; private held = 0; private landed = 0 // the game's clock stops for a replay, so it runs `held` ms behind the real one
  constructor(private x: Ctx, t: number) {
    x.stage.yard.use('cricket'); this.dog = new Dog(x.stage.scene); this.C = new Cricket(x.people.map(p => ({ id: p.id, name: p.name, phone: p.phone })), x.quick || x.people.length > 2 ? 6 : 12, x.timing, e => this.on(e), t)
    const nodes: Object3D[] = [x.stage.yard.cricket.lid, x.stage.yard.cricket.stumps, ...x.stage.yard.panes]; this.dog.g.traverse(o => { nodes.push(o) }); this.tape = new Tape([...x.people.map(p => x.body(p.id)), ...LOCALS.map((_, i) => x.local(i))], nodes)
    x.stage.shot([7, 5.5, 12], [0, 1, -4], 40, 0)
  }
  get over() { return this.C.phase === 'over' }
  get calm() { const p = this.C.phase; return !this.rep && (p === 'break' || p === 'dead' || p === 'over') }
  actor(phone: string) {
    const C = this.C, mine = this.x.people.filter(p => p.phone === phone); if (!mine.length) return null
    return (mine.find(p => p.id === C.batter.id) ?? mine.find(p => p.id === C.chance?.f.owner) ?? mine.find(p => p.id === C.bowler) ?? mine.find(p => C.fielders.some(f => f.owner === p.id)) ?? mine[0]).id
  }
  private now() { return this.x.now() - this.held }
  swing(id: string, T: number, n: number, t: number) { if (this.rep) return; const C = this.C; C.swing(id, T - this.held, n, t - this.held); if (C.bowler === id && C.phase === 'runup' && !C.arm) this.x.reply(id, { hit: false, say: 'Wait for the green' }) }
  confirm(id: string, n: number, T: number, power: number, rise: number) { if (!this.rep) this.C.confirm(id, n, T - this.held, power, rise) }
  press(id: string, T: number) { this.rep ? this.skip() : this.C.tap(id, T - this.held) }
  skip() { if (this.rep?.skippable) this.live() }
  small(id: string, T: number) { if (!this.rep) this.C.small(id, T - this.held) }
  pick(id: string, c: string) { if (c in BALLS) this.C.pick(id, c as Ball) }

  cue(id: string): Cue {
    const C = this.C, ch = C.chance, bat = C.batter.id === id, base = { quit: true, mode: 'swing' as const }
    if (this.rep) return { quit: true, mode: 'tap', big: 'Replay', sub: 'Tap to skip', key: 'replay' }
    if (ch?.f.owner === id) return { ...base, mode: 'tap', big: ch.bounce ? 'One hand!' : 'Catch it!', sub: 'Tap when the circle goes green', buzz: [70, 40, 70], key: 'c' + C.hitAt }
    if (bat) return C.phase === 'break' && !C.batter.faced ? { ...base, big: 'You’re in to bat', sub: 'Stand side on. Hold the phone like the handle.', buzz: [40, 60, 40], key: 'b' } : { ...base, big: 'Batting', sub: 'Swing when the ball goes green', key: 'b' + C.left, buzz: C.phase === 'runup' ? 25 : undefined }
    if (C.bowler === id) {
      const p = C.picks.get(id) ?? 'quick', choices = (Object.keys(BALLS) as Ball[]).map(k => ({ k, ...BALLS[k], on: k === p }))
      return C.phase === 'runup' ? C.arm ? { ...base, big: 'Good arm', sub: '', key: 'a' + C.left } : this.t > C.tr - 330 ? { ...base, big: 'Now!', sub: 'Arm over', color: '#3f9b3a', buzz: 90, key: 'n' + C.left } : { ...base, big: 'Running in', sub: 'Bowl when the bar goes green', buzz: 30, key: 'r' + C.left } : C.phase === 'break' || C.phase === 'dead' ? { ...base, big: 'You’re bowling', sub: 'Pick your ball. You’ll run in by yourself.', choices, key: 'p' } : { ...base, mode: 'tap', big: 'Now you’re catching', sub: 'If it’s in the air, tap when the circle goes green', key: 'f' + C.left }
    }
    if (C.fielders.some(f => f.owner === id)) return { ...base, mode: 'tap', big: 'Fielding', sub: 'If it comes your way, tap when the circle goes green', key: 'f' }
    return { ...base, mode: 'tap', big: 'You’re up next', sub: 'Have a drink, watch the ball', key: 'n' }
  }

  todo(): Todo[] {
    const C = this.C, bat = C.batter.id, bowl = C.bowler, g = this.x.guides; if (this.rep || C.phase !== 'break' && C.phase !== 'runup' && (C.phase !== 'flight' || C.bat)) return []
    return [...bowl && C.phase !== 'flight' && !C.arm ? [{ id: bowl, k: 'bowl', soft: true, text: g ? 'Hold the screen, swing your arm over on the green' : 'Hold the screen, swing your arm over' }] : [], ...bat ? [{ id: bat, k: 'bat', soft: true, text: g ? 'Hold the screen, swing when the ball goes green' : 'Hold the screen, swing as the ball gets to you' }] : []]
  }
  progress() { const C = this.C, next = C.order[C.at + 1]; return `${C.batter.name} is batting, ${C.left} ball${C.left === 1 ? '' : 's'} left${next ? `, then ${next.name}` : ''}` }

  /* ---------- what happened ---------- */
  private on(e: CricketEvent) {
    const x = this.x, S = x.stage, C = this.C, t = this.now(), id = C?.batter.id ?? null
    if (e.type === 'innings') {
      queueMicrotask(() => { const c = this.C, b = c.batter, sub = c.subs.get(b.id ?? ''), bs = c.subs.get(c.bowler ?? ''); this.hist = []; this.told = ''; this.lidT = this.outT = -1e9; this.cut = true; x.say(`${b.name} to bat`, [sub ? `${sub} bats for ${b.name}` : '', c.target ? `${c.target} to win off ${c.left} balls` : '', bs ? `${bs} bowls for ${c.bowlerName}` : c.bowler ? c.fielders.every(f => !f.owner || f.owner === c.bowler) ? `${c.bowlerName} bowls and catches` : 'Everyone else bowls and catches' : c.target || sub ? '' : 'Can’t get out first ball'].filter(Boolean).join('. '), 3000) }); return
    }
    if (e.type === 'sub') { const n = x.people.find(p => p.id === e.id)!.name; x.say('', e.name ? `${e.name} ${{ bat: 'bats', bowl: 'bowls', field: 'fields' }[e.job]} for ${n}` : `${n} is back`, 2200); return }
    if (e.type === 'bigger') { x.say('', 'Have a real go at it. Swing bigger!', 2400); x.reply(e.id, { hit: false, say: 'Swing bigger' }); return }
    if (e.type === 'runup') { this.word = ''; this.beat = 3; this.view = null; this.lidT = this.outT = this.bigT = this.fieldT = this.throwT = this.catchT = this.pickT = this.dropT = -1e9; this.how = ''; this.seenHoist = false; this.trailOn = true; this.tape.clear(); this.due = 0 }
    if (e.type === 'release') { this.kmh = e.kmh; this.kmhT = t; sfx.whoosh(.25); if (C.bowls) x.reply(C.bowler!, { hit: !e.full, buzz: 25, snd: 'whoosh', say: e.full ? e.e === null ? 'No swing, easy ball' : e.e < 0 ? 'Too early, easy ball' : 'Too late, easy ball' : e.acc > .8 ? 'Beauty' : e.e! < 0 ? 'Bit early' : 'Bit late' }); if (C.bowls) { this.let = e.e; this.good = e.acc > .8; if (!x.guides) x.tip(e.full ? e.e === null ? 'No swing: easy ball' : e.e < 0 ? 'Too early: easy ball' : 'Too late: easy ball' : e.acc > .8 ? 'Beauty!' : e.e! < 0 ? 'Bit early' : 'Bit late', [.3, 2.7, -3.6], e.acc > .8 ? 'good' : '') } }
    if (e.type === 'shot') { this.sw.go = t; this.loft = clamp(e.loft / 50, 0, 1)
      const mid = e.q > .8, p = e.p, hit = () => { if (e.edge) { sfx.nick(); return } sfx.crack(e.power * e.q); S.pow(p, mid ? .3 + e.power * .2 : .18); S.burst(p, { n: mid ? 16 : 6, colors: ['#fffbe0', '#ffd27a'], speed: 3.4, up: 2, size: .07, life: 320 }) }; this.tape.mark(t, hit); hit(); if (!e.edge) { S.shake(mid ? .1 + e.power * .16 : .05); S.zoom(mid ? 3 + e.power * 4 : 1) }
      const w = e.edge ? e.e < 0 ? 'Skied it' : 'Nicked it' : mid ? 'Middled it!' : e.e < 0 ? 'Bit early' : 'Bit late'; x.tip(w, [p[0], 2.5, p[2]], mid ? '#ffe08a' : undefined); if (id) { x.reply(id, { hit: true, power: e.power * e.q, buzz: mid ? 70 : 25, snd: e.edge ? 'nick' : 'crack', say: w }); x.log({ shot: { id, n: e.n, e: Math.round(e.e), power: +e.power.toFixed(2), q: +e.q.toFixed(2), loft: Math.round(e.loft), bias: Math.round(x.timing.bias(id)), ball: C.ball } }) }
    }
    if (e.type === 'miss' && e.swung) { const w = e.e < 0 ? 'Too early' : 'Too late'; if (id && !C.subs.has(id)) this.word = w; if (!e.after) this.sw.go = t; else if (!this.word) { /* it was somebody else's ball */ } else if (/^Bowled/.test(this.how)) x.say('Bowled!', this.advice(this.lucky), 2200); else if (this.how === 'Left alone') x.say('', this.advice(false), 1200); sfx.whoosh(.8); x.tip(w, [0, 2.5, PITCH.bat]); if (id) { x.reply(id, { hit: false, say: w }); x.log({ miss: { id, n: e.n, e: Math.round(e.e), ball: C.ball } }) } }
    if (e.type === 'chance' && e.f.owner) { x.tip((e.bounce ? 'One hand' : 'Catch it') + (x.people.length > 2 ? `, ${C.credit(e.f)}!` : '!'), [e.f.tx, 2.9, e.f.tz]); sfx.tick() }
    if (e.type === 'mark') this.mark(e.kind, e.p, e.who, e.pane)
    if (e.type === 'result') this.result(e.runs, e.out, e.how, e.saved)
  }
  private word = ''; private told = ''; private lucky = false
  /** a swing that came at the wrong time: say which way, and what to do about it unless that was said last time */
  private advice(saved: boolean) { const w = this.word, again = w === this.told; this.told = w; return w + (saved ? ', but nobody’s out first ball' : again ? '' : w === 'Too late' ? ', swing a bit sooner' : ', wait for it a bit') }
  private mark(kind: string, p: P3, who?: string, pane?: number) {
    const S = this.x.stage, t = this.now(), twice = (f: () => void) => { this.tape.mark(t, f); f() }
    if (kind === 'wade') { sfx.splash(); S.burst(p, { n: 26, colors: ['#bdeef5', '#6fd0e0', '#fff'], speed: 1.9, up: 3.4, size: .11, life: 700, g: 9 }); return } // straight in after the catch
    if (kind === 'bounce') twice(() => { sfx.bounce(); S.dust(p) }); else if (kind === 'four' || kind === 'six') { S.shake(.07); twice(() => { sfx.board(); S.burst(p, { n: 12, colors: ['#b58a5f', '#9c7450'], speed: 1.6, up: 1.6, size: .08 }) }) }
    else if (kind === 'pool') { sfx.splash(); S.burst([p[0], .5, p[2]], { n: 46, colors: ['#bdeef5', '#6fd0e0', '#fff'], speed: 2.2, up: 5, size: .13, life: 900, g: 9 }); this.x.say('', any(LINES.pool), 1500) }
    else if (kind === 'hoist' && !this.seenHoist) { this.seenHoist = true; sfx.clang(); this.x.say('', any(LINES.hoist), 1400) }
    else if (kind === 'glass') { S.shake(.12); twice(() => { sfx.glass(); S.burst(p, { n: 34, colors: ['#fff', '#ffe6b0', '#cfe8f0'], speed: 2.6, up: 1.6, size: .16, life: 900 }) }); if (pane !== undefined && pane >= 0) { S.yard.panes[pane].visible = false; this.broken.push(pane) } }
    else if (kind === 'house') sfx.board(); else if (kind === 'over') { sfx.whoosh(1) }
    else if (kind === 'dog') { sfx.bark(); this.x.say('', any(LINES.dog), 1500) } else if (kind === 'field') { this.fieldT = this.pickT = t; this.picked = this.C.fielders.find(f => f.name === who) ?? null; sfx.catch() } else if (kind === 'throw') { this.throwT = t; this.fieldT = -1e9; sfx.whoosh(.2) }
    else if (kind === 'drop') { this.dropT = t; this.dropper = who ?? ''; sfx.thud(); this.x.tip(any(LINES.drop), [p[0], 2.7, p[2]]); const f = this.C.fielders.find(f => f.name === who); if (f?.owner) this.x.reply(f.owner, { hit: false, say: 'Dropped it' }) }
    else if (kind === 'caught') { this.catchT = t; twice(() => { sfx.catch(); S.burst(p, { n: 12, colors: ['#fffbe0', '#ffd27a'], speed: 1.8, up: 1.4, size: .07, life: 380 }) }); const f = this.C.fielders.find(f => f.name === who); this.view = { p: [p[0], 1.2, p[2]], f }; if (f?.owner) this.x.reply(f.owner, { hit: true, snd: 'catch', buzz: 90, say: 'Got it!' }) }
  }
  private result(runs: number, out: boolean, how: string, saved: boolean) {
    const x = this.x, t = this.now(), C = this.C, id = C.batter.id; this.how = how; const base = how.replace(/ by .*|,.*/, ''), W = saved && !/^Six/.test(how)
    this.hist.push(out ? { s: 'W', c: 'w' } : how === 'Wide' ? { s: 'wd', c: '' } : { s: runs ? String(runs) : '•', c: runs > 3 ? 'big' : '' })
    let big = how, sub = ''
    if (/^Bowled/.test(how)) { this.lidT = t; x.stage.shake(.12); const f = () => { sfx.bin(); x.stage.burst([0, 1.2, PITCH.bin], { n: 14, colors: ['#d9a51f', '#2f5d3f'], speed: 1.6, up: 2, size: .08 }) }; this.tape.mark(t, f); f(); big = 'Bowled!'; sub = any(LINES.bowled) }
    else if (base === 'Four') { big = 'Four!'; sub = any(LINES.four) } else if (how === 'Six on the full') { big = 'Six!'; sub = any(LINES.six) }
    else if (/window/.test(how)) { big = out ? 'Six and out!' : 'Six!'; sub = any(LINES.glass) } else if (how === 'Six and out') { big = out ? 'Six and out!' : 'Six!'; sub = any(LINES.over) }
    else if (/^Caught/.test(how)) { big = 'Caught!'; sub = how.replace('Caught by', 'Taken by') } else if (/^One hand/.test(how)) { big = 'One hand, one bounce!'; sub = how.split(', ').at(-1) + ' takes it' } else if (/^Nicked/.test(how)) { big = 'Auto wickie!'; sub = any(LINES.nick) }
    else if (/pool/.test(how)) { big = 'Three'; sub = 'In the pool is always three' } else if (/^Edged/.test(how)) { big = 'One run'; sub = 'Snuck past the bin' } else if (how === 'Missed it') { big = ''; sub = 'Just past the bin' } else if (how === 'Left alone') { big = ''; sub = 'Left it alone' } else if (how === 'Wide') { big = 'Wide'; sub = 'One run, and bowl it again' }
    if (saved) sub = W ? 'Can’t get out first ball. Not out!' : 'First ball, so you stay in'
    this.lucky = saved; if (/^Bowled/.test(how) && this.word) sub = this.advice(saved)
    this.landed = t; if (out || runs === 6) this.due = t + 1300
    x.say(big, sub, out || runs > 3 || saved ? 2200 : 1200)
    if (out) { this.outT = t; id ? sfx.aww() : sfx.cheer() } else if (runs > 3) { this.bigT = t; id ? sfx.cheer() : sfx.crowd(); if (id && runs === 6) x.stage.confetti([this.batAt.x, 3.4, this.batAt.z - 1.5], 90, 5) } else if (runs) sfx.point()
    if (id) x.reply(id, { hit: runs > 3, buzz: out ? [60, 60, 120] : runs > 3 ? [40, 40, 40, 40, 90] : 0, snd: 'point', say: out ? 'Out!' : runs ? how === 'Wide' ? 'Wide' : `${runs} run${runs > 1 ? 's' : ''}` : undefined })
    x.log({ ball: { how, runs, out, saved, bat: id, bowl: C.bowler } })
  }

  /* ---------- every frame ---------- */
  private speed(p: Person, x: number, z: number, dt: number) { const l = this.last.get(p) ?? { x, z, v: 0 }, v = Math.hypot(x - l.x, z - l.z) / Math.max(1, dt) * 1000, o = { x, z, v: l.v + ((v > 30 ? 0 : v) - l.v) * (1 - Math.exp(-dt / 47)), dx: x - l.x, dz: z - l.z }; this.last.set(p, o); return o }
  private bodyOf(name: string) { const w = this.x.people.find(p => p.name === name); return w ? this.x.body(w.id) : this.x.local(LOCALS.findIndex(l => l.name === name)) }
  /** Whoever is away gets a while to come back before a local takes over, and the next ball waits if it's them it needs. One already on its way is finished for them. */
  private absent(T: number, t: number) {
    const C = this.C, x = this.x; for (const { id } of x.people) {
      if (!x.away(id)) { this.quiet.delete(id); C.lend(id, false, t); continue } if (!this.quiet.has(id)) this.quiet.set(id, T)
      const gone = T - this.quiet.get(id)! > (x.patience?.(id) ?? 0); C.lend(id, gone || C.phase === 'runup' || C.phase === 'flight' || C.phase === 'play', t); if (!gone && (id === C.batter.id || id === C.bowler)) C.hold(t)
    }
  }
  tick(T: number, dt: number) {
    if (this.rep) { this.again(dt); return }
    const t = T - this.held, C = this.C, x = this.x, S = x.stage; this.absent(T, t); if (this.due && t >= this.due) { this.due = 0; x.wipe(() => this.roll()) } this.t = t; C.tick(t); const before = C.phase === 'break' || C.phase === 'runup'
    const used = new Set<Person>(); let ball = C.ballAt(t); const holder = C.holder
    // ---- batter
    const B = C.batter, sub = C.subs.get(B.id ?? ''), bat = this.bodyOf(sub ?? B.name); used.add(bat); bat.hold('bat'); const live = B.id && !sub && !x.away(B.id) ? x.live(B.id) : null
    let tx = STAND.x, tz = STAND.z, running = false, low = 0
    if ((C.phase === 'play' || C.phase === 'dead') && C.runs > 0 && C.runT > C.hitAt && t > C.hitAt + 420 && !/^(Four|Six|In the)/.test(this.how)) { const k = clamp((t - C.hitAt - 420) / (C.runT - C.hitAt - 420), 0, 1) * C.runs, leg = Math.min(C.runs - 1, Math.floor(k)), f = k - leg, up = leg % 2 === 0; tz = lerp(up ? STAND.z - .4 : -3.7, up ? -3.7 : STAND.z - .4, trot(f, .14)); tx = -1.05; running = true; low = Math.max(ease((f - .8) / .12), leg ? ease(1 - f / .1) : 0) * (k < C.runs ? 1 : 0); this.batAt.x = lerp(this.batAt.x, tx, 1 - Math.exp(-dt / 158)); this.batAt.z = tz }
    else if (before) { const d = Math.hypot(tx - this.batAt.x, tz - this.batAt.z), m = Math.min(d, Math.min(7.5, 1 + d * 5) * dt / 1000); if (d > .01) { this.batAt.x += (tx - this.batAt.x) / d * m; this.batAt.z += (tz - this.batAt.z) / d * m } }
    const bs = this.speed(bat, this.batAt.x, this.batAt.z, dt), moving = bs.v > 1, out = this.outT > 0 && t > this.outT + 200
    // The swing: 0 is the moment the rules say bat meets ball. 
    const Z = this.sw, pend = C.bat; if (C.swungAt !== Z.from) { Z.from = C.swungAt; Z.go = 0; Z.at = C.swungAt + 80; Z.p = null; if (pend) Z.at = pend.at; this.stroke.start(t, Z.at, dt, bat.now()) } if (pend) { Z.at = pend.at; Z.p = Math.abs(pend.e) > 225 * C.easy ? null : pend.p }
    const hold = pend || !Z.go && C.phase === 'flight' && t < Z.at; const su = this.stroke.step(t, Z.at, dt, !!hold && !Z.go), swinging = Z.from > 0 && su < 1000 && C.phase !== 'break'
    let pose: Pose = POSE.guard, yaw = Math.PI / 2, snap = false, act = '', face: Face = 'calm', two = true, look: P3 | null = ball, hit = null as { p: P3; at: number; w: number } | null, show = null as typeof live
    if (moving) { pose = POSE.rest; yaw = Math.atan2(bs.dx, bs.dz); two = false; act = 'run'; face = running ? 'effort' : 'calm'; if (low) pose = POSE.slide; if (running) look = null }
    else if (swinging) { pose = batting(su, this.stroke.before, clamp(C.phase === 'flight' ? 0 : C.shotAngle / 60, -1, 1), this.loft, this.stroke.from!); snap = true; act = 'swing' + Z.from; face = su < 260 ? 'effort' : 'ooh'; if (Z.p) hit = { p: Z.p, at: .5, w: this.stroke.grip(t) } }
    else if (out) { pose = rue(POSE.slump, t); yaw = .5; two = false; act = 'out'; face = 'sad'; look = null } else if (this.bigT > 0) { const k = t - this.bigT; pose = k < 700 || k % 2400 > 1300 ? tweak(bob(POSE.salute, t, .02, 120), { hr: [0, Math.sin(t / 105) * .07, 0] }) : jump(POSE.salute, k); yaw = .3; two = false; act = 'big' + (k < 700 || k % 2400 > 1300); face = 'grin'; look = null } else if (C.phase === 'play' || C.phase === 'dead') { pose = bob(POSE.lean, t); two = false; act = 'watch'; face = 'smile'; yaw = Math.PI / 2 + .5 }
    else {
      const fly = C.phase === 'flight' ? t - C.tc : -1e4; this.lifted = lerp(this.lifted, live ? ease((V(0, 1, 0).applyQuaternion(live).y + .5) / 1.1) : ease((fly + 600) / 450), 1 - Math.exp(-dt / 40)); pose = sway(bob(waiting(this.lifted), t, .01, 210), t, ease((-600 - fly) / 500)); const dip = ease((fly + 900) / 260) * .03; for (const n of ['hip', 'chest', 'head'] as const) pose[n][1] -= dip
      if (!live && fly < -1e3) { const tap = Math.max(0, Math.sin(t / 230)) * (Math.sin(t / 1500) > .2 ? 1 : 0); pose.rk = [-.1 - tap * .22, -1, .16]; pose.hr[1] += tap * .03 } // tapping the crease
      show = live; act = 'ready'; face = C.phase === 'break' ? 'calm' : 'focus'; look ??= [this.bow.x, 1.5, this.bow.z]
    }
    bat.set({ x: this.batAt.x, z: this.batAt.z, yaw, pose, dt, snap, live: show, act, two, face, look, hit, low, within: 1.3 }); if (swinging && su > -90 && su < 190) bat.trace(.34, .84, (a, b) => S.streak(a, b)); if (act !== 'ready') this.lifted = 0

    // ---- bowler and fielders
    C.fielders.forEach((f, i) => {
      const p = this.bodyOf(f.name); if (used.has(p)) return; used.add(p); let fx = f.x, fz = f.z, pose: Pose = POSE.rest, yaw = Math.atan2(-f.x, PITCH.bat - f.z), snap = false, act = '', face: Face = 'calm', free = false, carry = false, hit = null as { p: P3; at: number; w: number } | null, look: P3 | null = ball, low = 0; const mine = holder === f, since = C.bowledAt > 0 && !before ? t - C.bowledAt : 1e9
      p.hold('none')
      // The run-up, in ms from the ball leaving the hand. A late arm slows on its way to the top, and never stops there.
      const arm = C.arm, raw = t - C.tr - (C.bowler ? 85 : 0) /* a phone's arm is always heard a little late, so the run-up allows for it */; if (!i) { const u = this.bu; if (C.phase === 'break') this.bu = -1e9; else if (C.phase !== 'runup') this.bu = u < since - 200 /* the picture stood still for a while */ ? since : u < since ? Math.min(since, u + dt * 2.2) : u + dt * .5; else if (!C.bowler) this.bu = Math.min(raw, 0); else if (arm && u > -1e4) this.bu = Math.max(u, Math.min(0, u + dt * -u / Math.max(dt, Math.max(arm.at, C.tr) + 30 - t + dt))); else this.bu = Math.max(u, raw < -170 ? raw : -170 + 95 * (1 - Math.exp((-170 - raw) / 95))) }
      const bu = i ? 1e9 : this.bu
      if (i === 0) {
        if (before || since < 1150) {
          if (C.phase === 'break') { const d = Math.hypot(-.26 - this.bow.x, TOP - this.bow.z), m = Math.min(d, Math.min(4.6, .6 + d * 4) * dt / 1000); if (d > .01) { this.bow.x += (-.26 - this.bow.x) / d * m; this.bow.z += (TOP - this.bow.z) / d * m } }
          else { const k = clamp((bu + 1300) / 970, 0, 1), a = .28, g = ease((bu - 480) / 660), v = (-5.75 - TOP) / (1 - a / 2) / 970, z = bu < -330 ? lerp(TOP, -5.75, (k < a ? k * k / 2 / a : k - a / 2) / (1 - a / 2)) : bu < 0 ? glide(-5.75, v, -4.2, .0036, 330, bu + 330) : glide(-4.2, .0036, -3.4, 0, 560, bu); this.bow.x = bu < 0 ? lerp(this.bow.x, -.26, 1 - Math.exp(-dt / 75)) : lerp(lerp(-.26, .1, ease(bu / 520)), f.x, g); this.bow.z = lerp(z, f.z, g) }
          fx = this.bow.x; fz = this.bow.z
        } else { this.bow.x = f.x; this.bow.z = f.z }
      }
      const s = this.speed(p, fx, fz, dt), dist = ball ? Math.hypot(ball[0] - fx, ball[2] - fz) : 99, toBall = ball ? Math.atan2(ball[0] - fx, ball[2] - fz) : yaw, tu = t - this.pickT - 430, cu = t - f.by - 60
      /** bending down to a ball that's nearly there */ const dip = f.job === 'chase' && C.phase === 'play' && ball && !mine ? ease((t - f.by + 330) / 300) * clamp((4.5 - dist) / 1.5, 0, 1) : 0
      if (bu > -400 && bu < 520) { pose = mix(clip(DELIVERY, bu), POSE.rest, 0); yaw = 0; free = true; snap = bu > -330 /* the arm is where the clock says, or the ball would leave before the hand is up */; act = 'bowl'; face = 'effort'; look = [0, 1, PITCH.bat]
        for (const [n, keys] of STRIDE) { const [y, z] = track(keys, bu); pose[n] = [pose[n][0], y, z - fz] }
        hit = { p: [-.5, 2.03, PITCH.release], at: -1, w: bu < 0 ? ease((bu + 80) / 80) : ease(1 - bu / 70) } }
      else if (mine && this.catchT > 0) { const k = t - this.catchT; if (k < 420) { pose = tweak(POSE.take, { hip: [0, -.05 * ease(k / 160), 0], hr: [0, -.16 * ease(k / 160), -.06], hl: [0, -.16 * ease(k / 160), -.06] }); act = 'took'; face = 'ooh' } else { pose = jump(POSE.cheer, k - 420); act = 'mine'; face = 'grin'; yaw = .1; look = null } }
      else if (f === this.picked && tu >= -430 && tu < 620) { pose = throwing(tu); act = 'throw'; yaw = Math.atan2(-fx, 6 - fz); face = tu < 60 ? 'effort' : 'calm'; look = [0, 1, 6] }
      else if (f.job === 'catch' && C.phase === 'play' && cu > -520) { if (this.low.at !== f.by) this.low = { at: f.by, y: C.ballAt(f.by)?.[1] ?? 1.2 }; const q = ease((this.low.y - .2) / .9), up = this.low.y > 1.05 ? 1 : 0, at = mix(POSE.scoop, tweak(POSE.take, { hr: [0, .1, .05], hl: [0, .1, .05] }), q); pose = clip([[-520, POSE.crouch], [-250, mix(at, POSE.reach, up * .8)], [0, at], [300, mix(at, POSE.take, q)]], cu); act = 'catch'; yaw = toBall; face = 'focus'; low = ease((cu + 520) / 300); if (ball && dist < 2.4) hit = { p: ball, at: 0, w: ease((cu + 190) / 170) } }
      else if (this.dropT > 0 && f.name === this.dropper && t < this.dropT + 650) { pose = mix(POSE.sad, POSE.sad, 0); act = 'drop'; face = 'wince' }
      else if (s.v > .7 || dip > .02) { yaw = s.v > .7 ? Math.atan2(s.dx, s.dz) : toBall; act = 'run'; carry = i === 0 && before; if (carry) pose = tweak(POSE.hold, { hr: [.04, .16, -.02], hl: [-.02, .16, -.02] }); face = f.job === 'chase' && C.phase === 'play' ? 'effort' : carry ? 'focus' : 'calm'; if (dip > .02) { pose = s.v > .7 ? POSE.scoop : mix(POSE.crouch, POSE.scoop, dip); low = dip; face = 'focus'; if (ball && dist < 1.4 && ball[1] < .9) hit = { p: ball, at: 0, w: dip * ease((1.4 - dist) / .8) } } }
      else if (out) { pose = i % 3 === 1 ? pump(t + i * 200) : i % 3 === 2 ? clap(t) : jump(POSE.cheer, t + i * 190); act = 'yay'; face = 'grin'; yaw = lerp(yaw, 0, .5); look = null }
      else if (this.bigT > 0) { pose = i === 1 ? clap(t) : i === 2 ? POSE.sad : bob(POSE.hips, t + i * 700); act = 'big'; face = i === 1 ? 'smile' : i === 2 ? 'wince' : 'sad'; look = i === 1 ? null : [0, 1.2, 5] }
      else if (!i && before) { pose = bob(tweak(POSE.hold, { hr: [.04, .16, -.02], hl: [-.02, .16, -.02] }), t, .012, 200); act = 'mark'; face = 'focus'; look = [0, 1.2, PITCH.bat] }
      else if (C.phase === 'flight' || C.phase === 'runup') { pose = bob(POSE.crouch, t + i * 300, .02, 180); act = 'set'; face = 'focus'; look ??= [this.bow.x, 1.4, this.bow.z] }
      else { pose = bob(i % 2 ? POSE.hips : POSE.rest, t + i * 1100); act = 'idle'; if (C.phase === 'play' && ball) { yaw = toBall; face = ball[1] > 3 ? 'ooh' : 'calm' } else look = null }
      p.set({ x: fx, z: fz, yaw, pose, dt, snap, act, face, free, carry, hit, look, low })
      if (mine || !ball && i === 0 && before) { ball = p.hand.toArray() as P3; ball[1] += .05; this.lastHand = ball }
      if (ball && f === this.picked && tu >= 0 && tu < 130) { const h = p.hand, k = ease(tu / 130); ball = [lerp(h.x, ball[0], k), lerp(h.y, ball[1], k), lerp(h.z, ball[2], k)] } // leaves the hand, not the chest
    })
    // ---- anyone sitting this one out watches from the esky
    let w = 0; for (const q of x.people) { const p = x.body(q.id); if (used.has(p)) { p.show(true); continue } used.add(p); p.show(!C.subs.has(q.id)); if (C.subs.has(q.id)) continue; p.hold('none'); const y = out || this.bigT > 0; p.set({ x: 5.6 + w * .9, z: 3.1 - w * .5, yaw: -1.9, pose: y ? jump(POSE.cheer, t + w * 120) : bob(POSE.hips, t + w * 400), dt, act: y ? 'yay' : 'idle', face: y ? 'grin' : 'calm', look: y ? null : ball }); w++ }
    for (let i = 0; i < 4; i++) { const p = x.local(i); if (!used.has(p)) p.show(false); else p.show(true) }
    // ---- the dog
    const D = C.dog, dl = this.last.get(this as any) ?? { x: D.x, z: D.z, v: 0 }, dv = Math.hypot(D.x - dl.x, D.z - dl.z) / Math.max(1, dt) * 1000; this.last.set(this as any, { x: D.x, z: D.z, v: dv }); this.dog.set(D.x, D.z, dv > .3 ? Math.atan2(D.x - dl.x, D.z - dl.z) : -1.4, dv, t, !D.awake); if (holder === 'dog') ball = this.dog.mouth.toArray() as P3
    S.ball(ball, 'tape', !!ball && !holder && !before); const streak = swinging && su > -90 && su < 190;

    // ---- bin lid
    const { lid, stumps } = S.yard.cricket, l = (t - this.lidT) / 1000; if (this.lidT > 0 && l > 0) { const land = 1.05, k = Math.min(l, land); lid.position.set(.5 * k, Math.max(.06, 1.12 + 4.1 * k - 4.9 * k * k), .35 + 1.5 * k); lid.rotation.set(l < land ? -10 * k : 0, k * 2, l < land ? 3 * k : 0); stumps.rotation.x = Math.sin(Math.min(l, .6) * 16) * .16 * Math.max(0, 1 - l / .6) } else { lid.position.set(0, 1.12, .35); lid.rotation.set(0, 0, 0); stumps.rotation.x = 0 }

    // ---- when it counts: a bar for the bowler, a stretch of pitch for the batter, a circle for a catch
    const ch = C.chance, me = B.id, on = x.guides
    if (on && ch?.f.owner && !C.caughtIt) { const k = ch.t - t; S.ring([ch.f.tx, ch.f.owner ? 1.5 : 1, ch.f.tz], 1 - (k - WINDOW.tap) / 900, Math.abs(k) < WINDOW.tap, .62) } else S.ring(null)
    if (on && me && !sub && (before || C.phase === 'flight' && t < C.tc + WINDOW.bat * C.easy) && !(C.phase === 'break' && !B.faced)) {
      const W = WINDOW.bat * C.easy, u = t - C.tc, fly = C.phase === 'flight'; if (fly && !C.bat) { const a = C.ballAt(C.tc - W), b = C.ballAt(C.tc + W); if (a && b) { const k = 1 - Math.exp(-dt / 90); for (const [to, p] of [[this.near, a], [this.far0, b]]) { to[0] += (p[0] - to[0]) * k; to[2] += (p[2] - to[2]) * k } } }
      S.zone(this.near, this.far0, fly && Math.abs(u) < W && !C.bat, C.phase === 'break' ? .4 : C.phase === 'runup' ? .65 : 1, 2.3, fly && !C.bat ? clamp(1 + (u + W) / 450, 0, 1) : 0)
    } else S.zone(null)
    if (C.phase === 'runup' && C.bowls) { const at = t - C.tr; if (this.beat && at > -400 * this.beat) { this.beat--; sfx.tick() } x.meter(on ? { at: C.arm ? Math.min(at, C.arm.e) : at, lead: 1400, from: -WINDOW.bowl, to: WINDOW.bowl, word: 'Bowl!' } : null) }
    else if (on && C.bowls && C.phase === 'flight' && t < C.bowledAt + 800) { const e = this.let; x.meter({ at: e ?? 400, lead: 1400, from: -WINDOW.bowl, to: WINDOW.bowl, word: 'Bowl!', done: e === null ? 'No swing' : this.good ? 'Beauty!' : e < 0 ? 'Early' : 'Late' }) } else x.meter(null)
    if (!before) this.tape.add(t, { ball, trail: !holder, streak })
    this.camera(t, ball, holder); if (this.back) { this.back = false; S.cut() }
  }

  /* ---------- sixes and wickets again, slowly, from the side ---------- */
  private back = false; private far: { eye: P3; end: P3; near: boolean; from: number } | null = null; private shotFar = false
  private roll() {
    const C = this.C, S = this.x.stage, hit = C.hitAt, bowled = this.lidT > 0; let end = bowled ? this.lidT : this.landed; if (C.phase !== 'dead' || end < hit - 50) return
    this.frozen = this.t; S.tidy(); S.ring(null); for (const i of this.broken) S.yard.panes[i].visible = true
    if (!bowled && !/window/.test(this.how)) for (let q = hit; q < end; q += 12) { const b = C.ballAt(q); if (b && (Math.abs(b[0]) > YARD.side || b[2] < YARD.back)) { end = q; break } } // over the palings, not where it came down next door
const hits = C.binAt - 45 // the rules wait a moment for a late swing before calling it, which would leave the ball hanging at the bin
    S.zone(null); this.x.meter(null); this.rep = bowled ? new Replay(this.tape, hits - 560, Math.min(this.tape.last, end + 850), hits, -1e9, [hits, Math.max(hits, end - 8)]) : new Replay(this.tape, hit - 460, Math.min(this.tape.last, end + 480), hit, end)
    this.far = null; const E = C.ballAt(end) ?? this.tape.show(end).ball; if (!bowled && E && end - hit > 750) { // a second camera for the finish
      const d = Math.hypot(E[0], E[2] - PITCH.bat), u = [E[0] / d, (E[2] - PITCH.bat) / d], s = E[0] > 0 ? -1 : 1, near = this.catchT > 0 || /window/.test(this.how), at = (k: number, w: number, y: number): P3 => [clamp(E[0] + u[0] * k - u[1] * w * s, -12.2, 12.2), y, clamp(E[2] + u[1] * k + u[0] * w * s, -13.7, 13)]
      const from = Math.max(hit + 420, end - (near ? 850 : 700)); this.far = near ? { eye: at(-3.9, 1.5, E[1] > 2.4 ? 2.6 : 1.35), end: E, near, from } : { eye: at(-8.5, 3.2, 1.5), end: E, near, from }
    } sfx.whoosh(.2); this.shotFar = false; this.film(0, this.rep.t, this.tape.show(this.rep.t).ball)
  }
  private again(dt: number) {
    const R = this.rep!, S = this.x.stage; S.pace = R.rate; const { ball, trail, streak } = R.step(dt); if (ball && this.lidT > 0) ball[2] = Math.min(ball[2], PITCH.bin - .36); S.ball(ball, 'tape', trail)
    if (streak) this.bodyOf(this.C.batter.name).trace(.34, .84, (a, b) => S.streak(a, b)); blobs.add(this.dog.g.position.x, this.dog.g.position.z, .26, .48, .6, .03, 0); this.film(130, R.t, ball); if (R.done) this.live()
  }
  /** A camera at square leg for the hit. Then a cut: down by the fence as a six drops over it, or in front of whoever takes the catch. */
  private film(ms: number, t: number, b: P3 | null) {
    const S = this.x.stage, F = this.far, after = t - this.C.hitAt, eye: P3 = [4.3, 1.35, PITCH.bat + 1.15], home: P3 = [-.1, 1.12, PITCH.bat + (this.lidT > 0 ? .75 : .1)], p = b ?? home
    if (F && t > F.from) { const cut = !this.shotFar; this.shotFar = true
      if (F.near) S.shot(F.eye, [F.end[0], Math.max(1.05, F.end[1] - .25), F.end[2]], 34, cut ? 0 : 200); else S.shot(F.eye, [F.end[0], clamp(p[1] * .6 + .8, 1.9, 8), F.end[2]], 46, cut ? 0 : 110)
      return }
    const k = this.lidT > 0 ? 0 : ease((after - 60) / 420), at: P3 = [lerp(home[0], p[0], k), lerp(home[1], clamp(p[1] * .8, 1.1, 6), k), lerp(home[2], p[2], k)], d = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]); S.shot(eye, at, lerp(36, clamp(Math.atan((2.9 + p[1] * .45) / d) * 114.6, 18, 46), k), ms)
  }
  /** back to the game, with the clock picking up just before the next ball */
  private live() {
    const go = () => { if (!this.rep) return; const S = this.x.stage; this.tape.show(this.tape.last); this.rep = null; S.pace = 1; S.tidy(); for (const i of this.broken) S.yard.panes[i].visible = false; this.held = this.x.now() - Math.max(this.frozen, this.C.until - 350); this.back = true }
    this.x.wipe(go)
  }
  /** when the camera last stood back for a high ball: it comes in again gently */ private up = -1e9
  private camera(t: number, b: P3 | null, holder: Fielder | 'dog' | null) {
    const S = this.x.stage, C = this.C, slow = 1 + 2 * clamp(1 - (t - this.up) / 1500, 0, 1)
    if (C.phase === 'break' && !C.batter.faced) { S.shot([3.1, 1.8, 2.2], [-.35, 1.5, 5], 38, this.cut ? 0 : 500); this.cut = false; return } // meet the batter
    if (C.phase === 'over') { S.shot([5, 3.4, 11], [0, 1, 0], 40, 900); return }
    if (C.phase === 'break' || C.phase === 'runup' || C.phase === 'flight') { S.shot([-1.25, 3.3, 10.7], [.35, .55, -1.2], 37, C.phase === 'flight' ? 260 : 420); return }
    if (/^Bowled/.test(this.how) && this.lidT > 0) { S.shot([1.9, 1.5, 10], [.1, .9, 6.2], 36, 260); return }
    if (this.view) { const p = this.view.p; S.shot([p[0] * .75 + 1, 2.1, Math.min(p[2] + 5, 12.6)], [p[0], 1.15, p[2]], 32, 380 * Math.sqrt(slow)); return }
    if (this.bigT > 0 && t > this.bigT + 700 && C.phase === 'dead') { S.shot([1.6, 1.8, 9.4], [this.batAt.x, 1.2, this.batAt.z], 34, 420); return }
    if (!b || b[2] > 6.2) { S.shot([-1.25, 3.2, 11.2], [0, 1.2, 1], 38, 300); return }
    const c = C.phase === 'play' ? C.fielders.find(f => f.job === 'catch' && t < f.by + 400) : null
    if (c && C.peak > 2.6) { this.up = t // up in the air: stand back far enough for the ball, whoever is under it and the circle
      const eye: P3 = [clamp(.7 + c.tx * .45, -8, 8), 2.5, clamp(Math.max(b[2], c.tz) + 11.5, 10.5, 13.6)], soon = C.ballAt(Math.min(t + 380, c.by)) ?? b, X: number[] = [], Y: number[] = []
      for (const [x, y, z] of [b, soon, [c.x, -.1, c.z], [c.x, 2.3, c.z], [c.tx - .8, 0, c.tz], [c.tx + .8, 2.3, c.tz]]) { const d = Math.hypot(x - eye[0], z - eye[2]); X.push(Math.atan2(x - eye[0], eye[2] - z)); Y.push(Math.atan2(y - eye[1], d)) }
      const lo = Math.min(...Y), hi = Math.max(...Y), l = Math.min(...X), r = Math.max(...X), v = (lo + hi) / 2, h = (l + r) / 2; S.shot(eye, [eye[0] + Math.sin(h) * Math.cos(v) * 12, eye[1] + Math.sin(v) * 12, eye[2] - Math.cos(h) * Math.cos(v) * 12], clamp(Math.max((hi - lo) * 1.22, (r - l) * .75) * 57.3 + 5, 34, 68), 210); return
    }
    const far = clamp((5 - b[2]) / 18, 0, 1); S.shot([.7 + b[0] * .3, 3 + far * 1.3 + Math.max(0, b[1] - 3) * .2, 11.2 - far * 6.5], [b[0] * .92, clamp(b[1], .5, 9), Math.min(1, b[2])], lerp(40, 34, far), (holder ? 420 : 170) * slow)
  }

  hud() {
    if (this.rep) return '<section class="again"><i></i>Replay</section>'
    const C = this.C, b = C.batter, sub = C.subs.get(b.id ?? ''), w = this.x.people.find(p => p.id === b.id), col = w?.color ?? '#5d6470', need = C.target - b.runs
    const out = Array.from({ length: 3 }, (_, i) => `<i class="${i < C.lives ? '' : 'x'}"></i>`).join(''), fresh = this.t - this.kmhT < 2600 && this.kmhT > 0
    const n = Math.min(12, this.hist.length + Math.max(0, C.left)), from = n > 6 ? Math.max(0, Math.min(this.hist.length - 5, n - 6)) : 0, pips = Array.from({ length: Math.min(6, n) }, (_, i) => { const h = this.hist[from + i]; return h ? `<i class="${h.c}">${h.s}</i>` : `<i class="o${from + i === this.hist.length ? ' now' : ''}"></i>` }).join('')
      return `<section class="board" style="--c:${col}"><div class="top"><span>${esc(b.name)}${sub ? `<small>${esc(sub)} batting</small>` : ''}</span><b>${b.runs}</b></div><div class="low"><span class="balls">${pips}</span><span class="lives">${out}</span></div>${C.target ? `<div class="need">${need > 0 ? `${need} to win` : 'Won it!'}</div>` : ''}</section>${C.order.length > 2 || C.at ? `<section class="others">${C.order.filter(o => o !== b && (o.done || C.order.indexOf(o) < C.at)).map(o => `<p>${esc(o.name)} <b>${o.runs}</b></p>`).join('')}</section>` : ''}${fresh ? `<section class="speed"><b>${this.kmh}</b> km/h${C.bowler ? '' : ` <span>${BALLS[C.ball].label}</span>`}</section>` : ''}`
  }
  ranks(): Rank[] { const m = Math.max(...this.C.order.map(b => b.runs)); return [...this.C.order].sort((a, b) => b.runs - a.runs).map(b => ({ id: b.id, name: b.name, color: this.x.people.find(p => p.id === b.id)?.color ?? '#5d6470', score: String(b.runs), won: b.runs === m, note: [b.fours && `${b.fours} four${b.fours > 1 ? 's' : ''}`, b.sixes && `${b.sixes} six${b.sixes > 1 ? 'es' : ''}`, `${b.outs} out${b.outs === 1 ? '' : 's'}`].filter(Boolean).join(', ') })) }
  headline() { const r = this.ranks(); if (r.length > 1 && r[0].score === r[1].score) return 'It’s a tie'; const d = +r[0].score - +(r[1]?.score ?? 0), C = this.C, n = C.left; if (r.length > 1 && C.at && C.batter.runs === +r[0].score) return `${r[0].name} wins ${n > 0 ? `with ${n} ball${n > 1 ? 's' : ''} to spare` : 'off the last ball'}`; return `${r[0].name} wins by ${d} run${d === 1 ? '' : 's'}` }
  dispose() { const S = this.x.stage; S.pace = 1; S.tidy(); S.scene.remove(this.dog.g); this.dog.g.traverse(o => (o as any).geometry?.dispose()); S.ball(null); S.ring(null); S.zone(null); this.x.meter(null); for (const p of S.yard.panes) p.visible = true; S.yard.cricket.lid.position.set(0, 1.12, .35); S.yard.cricket.lid.rotation.set(0, 0, 0) }
}
