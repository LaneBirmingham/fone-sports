import * as T from 'three'
import { TvLink, now, type Msg } from '../link'
import { LEAD, power } from '../detect'
import { sfx, unlock, audible, music, mute } from '../sound'
import { Timing } from '../sports/timing'
import { Stage, racketFrom, yawOf } from './stage'
import { POSE, LOCALS, Person, lookOf, bob, jump, pump, tweak } from './person'
import { SwingCheck } from './check'
import { CricketView, overs } from './cricket'
import { BowlingView, loadPhysics } from './bowling'
import { TennisView } from './tennis'
import { GolfView } from './golf'
import { CrokinoleGame } from './crokinole'
import { HowTo } from './howto'
import { settle } from './ranks'
import { Hints } from './hint'
import { Idle } from './idle'
import { Readout } from './readout'
import { CAST } from './fx'
import { Keys } from './keys'
import { handed, moved, running, tend } from './cast'
import { newRoom } from '../cast'
import { coded } from './code'
import { SHIRT, START, ok, part, swap } from '../fit'
import '../tv.css'
import { esc, type Ctx, type Cue, type Feel, type Meter, type Sport, type Who } from './sport'

type Phone = { id: string; on: boolean; goneAt: number; ready: boolean; q: number[] | null; qAt: number; yaw: number | null; feel: Feel | null; n: number; delays: number[]; peak: number; peakN: number; gripN: number; flickN: number; seq: number; sent: string; actor: string; actorT: number; /** last heard from: it sends all the time, even lying on a table */ heard: number; /** when its page went out of sight, or 0 */ hid: number; /** last touch or swing */ touched: number; /** stepped out of this game */ left: boolean }
type Game = 'cricket' | 'bowling' | 'tennis' | 'golf' | 'crokinole'
const NAMES = ['Dusty', 'Gecko', 'Mango', 'Gumnut', 'Banjo', 'Wattle', 'Sunny', 'Pickle', 'Biscuit', 'Snag', 'Lollie', 'Magpie', 'Bluey', 'Turbo', 'Nugget', 'Macca']
const GAMES: Record<Game, { name: string; line: string; full: string; quick: string; view: new (x: Ctx, t: number) => Sport }> = {
  cricket: { name: 'Backyard Cricket', line: 'Fence on the full is six. Over it is six and out.', full: '2 overs, 3 outs', quick: '1 over, 3 outs', view: CricketView },
  bowling: { name: 'Path Bowling', line: 'Ten pins, one garden path. Mind the grass.', full: '10 frames', quick: '5 frames', view: BowlingView },
  tennis: { name: 'Bedsheet Tennis', line: 'Your players run themselves. You just swing.', full: 'Best of 3 games', quick: '1 game', view: TennisView },
  golf: { name: 'Backyard Golf', line: 'Chip it, putt it, get it in the bucket.', full: '9 holes', quick: '3 holes', view: GolfView },
  crokinole: { name: 'Crate Crokinole', line: 'Flick yours in. Knock theirs off.', full: '3 rounds', quick: '1 round', view: CrokinoleGame },
}
const ICON: Record<Game, string> = {
  cricket: '<svg viewBox="0 0 48 48"><path d="M33 4l5 4-8 11-6-5z" fill="#e4572e"/><path d="M23 13l8 7-15 22c-4 4-12-2-9-7z" fill="#e8c98f"/><circle cx="37" cy="36" r="7" fill="#e3ee4a"/><path d="M31 32a7 7 0 0 1 12 1z" fill="#d5382c"/></svg>',
  bowling: '<svg viewBox="0 0 48 48"><path d="M31 5c5 0 6 5 4 10-1 4 4 9 4 17 0 6-2 11-4 12h-8c-2-1-4-6-4-12 0-8 5-13 4-17-2-5-1-10 4-10z" fill="#f4ead6"/><path d="M26.500 14h9l.8 4h-10.600z" fill="#e4572e"/><circle cx="16" cy="32" r="12" fill="#5a3fa0"/><g fill="#2b1d4d"><circle cx="13" cy="26" r="1.700"/><circle cx="18" cy="25" r="1.700"/><circle cx="17" cy="30" r="1.700"/></g></svg>',
  tennis: '<svg viewBox="0 0 48 48"><path d="M23 27l5 5-14 13-4-4z" fill="#2e86ab"/><ellipse cx="30" cy="17" rx="11" ry="14" transform="rotate(42 30 17)" fill="#f4ead6" stroke="#e4572e" stroke-width="3.500"/><circle cx="38" cy="38" r="6" fill="#e3ee4a"/></svg>',
  golf: '<svg viewBox="0 0 48 48"><ellipse cx="25" cy="40" rx="20" ry="6" fill="#7a9e3f"/><ellipse cx="29" cy="39.500" rx="7" ry="2.600" fill="#2b1d14"/><path d="M28 5h2.400v34H28z" fill="#d9b27c"/><path d="M30 6l14 5.500L30 17z" fill="#e4572e"/><circle cx="13" cy="35.500" r="5.500" fill="#fffdf6"/><path d="M8.200 33.200a5.500 5.500 0 0 1 9.600 0z" fill="#2e86ab"/></svg>',
  crokinole: '<svg viewBox="0 0 48 48"><circle cx="24" cy="25" r="21" fill="#7b4527"/><circle cx="24" cy="25" r="17" fill="#e5b06a"/><circle cx="24" cy="25" r="10.500" fill="#fae6b8" stroke="#3f2718" stroke-width="1.500"/><circle cx="24" cy="25" r="3" fill="#2b1d14"/><circle cx="34" cy="15" r="5.500" fill="#e4572e"/><circle cx="34" cy="15" r="2.300" fill="#f3a28a"/><circle cx="14" cy="33" r="5.500" fill="#2e86ab"/><circle cx="14" cy="33" r="2.300" fill="#8cc4dc"/></svg>',
}
const ORDER: Game[] = ['cricket', 'bowling', 'tennis', 'golf', 'crokinole'], $ = (id: string) => document.getElementById(id)!
const ss = { get: (k: string) => { try { return sessionStorage.getItem(k) } catch { return null } }, set: (k: string, v: string) => { try { sessionStorage.setItem(k, v) } catch {} } }
const phones = new Map<string, Phone>(), people: Who[] = [], bodies = new Map<string, Person>(), locals: Person[] = [], timing = new Timing(), qp = new URLSearchParams(location.search)
let link: TvLink, stage: Stage, readout: Readout, mode: 'lobby' | 'intro' | 'play' | 'end' | 'check' = 'lobby', game: Game = 'cricket', view: Sport | null = null, how: HowTo | null = null, check: SwingCheck | null = null, room = '', versus = true, quick = qp.has('quick'), diag = false, quiet = false
const kept = (k: string, d: boolean) => { try { const v = localStorage.getItem(k); return v ? v === '1' : d } catch { return d } }, keep = (k: string, v: boolean) => { try { localStorage.setItem(k, v ? '1' : '0') } catch {} return v }
let guides = kept('fs-guides', true), together = kept('fs-together', true)
let taping = false, endT = 0, shoutEnd = [0, 0, 0, 0], resId = 0, emptyT = 0, lastCue = 0, party = 0, tips: { e: HTMLElement; p: [number, number, number]; t: number; v: number; w?: number }[] = []
let cast: Who[] = [], idle = new Idle(), hinting: string[] = [], hintT = 0, keys: Keys; const hints = new Hints(), full = new Map<string, number>()

export async function start() {
  document.body.className = CAST ? 'tv cast' : 'tv'
  document.body.innerHTML = `<div id="stage"><div id="plain"><h2></h2><img alt="The code to join with"><p></p><small></small></div></div><div id="vig"></div><div id="split"></div>
<section id="lobby"><h1>Fone Sports</h1><div id="scan"><p id="call-to"></p><small id="url"></small></div><div id="pick">${ORDER.map((g, i) => `<button data-g="${g}">${ICON[g]}<kbd>${i + 1}</kbd><b>${GAMES[g].name}</b><span></span></button>`).join('')}</div></section>
<div id="hud"></div><div id="tips"></div><div id="tags"></div><div id="meter" hidden><span></span><u></u><b></b></div>${'<div class="shout"><b></b><span></span></div>'.repeat(4)}<section id="intro" hidden></section><section id="end" hidden></section><div id="call" hidden><b></b><span></span></div><div id="results" hidden></div>
<ul id="pals"></ul><div id="hold" hidden><b></b><button>Skip<kbd>Enter</kbd></button></div><nav><button data-k="q"></button><button data-k="v"></button><button data-k="b"></button><button data-k="g"></button><button data-k="l">Lobby<kbd>L</kbd></button><button data-k="m"></button><button data-k="f">Full screen<kbd>F</kbd></button><button data-k="d" class="apart">Stats<kbd>D</kbd></button><button data-k="c" hidden>Swing check<kbd>C</kbd></button></nav><button id="wake">Click for sound and full screen</button><div id="off" hidden></div><div id="wipe">${'<i></i>'.repeat(17)}</div><div id="load"><h1>Fone Sports</h1><p>Mowing the lawn</p><i></i></div>`
  room = (qp.get('room') ?? ss.get('fs-room') ?? (CAST ? await handed() : '')).toUpperCase(); if (!/^[A-Z]{4}$/.test(room)) room = newRoom(); ss.set('fs-room', room)
  await Promise.all([document.fonts.load('400 40px Shrikhand'), document.fonts.load('700 20px Cabin')]).catch(() => {})
  // The code hangs on the sheet in the yard, and behind the yard as an ordinary picture, so it shows wherever the yard doesn't, even if nothing here notices.
  plain(false); const code = coded(room).then(q => { const e = $('plain'); e.querySelector('img')!.src = q.c.toDataURL(); e.querySelector('small')!.textContent = q.screen; return q })
  try { stage = new Stage($('stage')) } catch (e) { if (CAST) throw e /* the phone gets told */; document.body.classList.add('flat', 'none'); $('load').remove(); console.error(e); return }
  stage.first = () => { const e = $('load'); e.className = 'gone'; setTimeout(() => e.remove(), 400) }; readout = new Readout(stage, qp.has('fps'), rec); for (const l of LOCALS) { const p = new Person(stage.scene, l.look, l.color); p.show(false); locals.push(p) } lobby()
  const { info, url, c } = await code; taping = !!info.rec; const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8; const qm = stage.yard.sheet.material as T.MeshBasicMaterial; qm.map = tex; qm.needsUpdate = true
  $('url').hidden = !info.home; $('url').textContent = url.host + url.pathname.replace(/\/$/, ''); $('lobby').dataset.url = url.href
  link = new TvLink(room, { msg, join: id => { rec({ join: id }); const p = phone(id); if (p) { p.on = true; p.heard = now(); p.sent = ''; you(p) } }, leave: id => { rec({ leave: id }); const p = phones.get(id); if (p) { p.on = false; p.goneAt = now() } }, state: () => {}, replaced: () => { $('off').hidden = false; $('off').innerHTML = '<div><h2>Playing on another screen</h2><button>Play here</button></div>'; $('off').querySelector('button')!.onclick = () => location.reload(); keys.rest(); if (CAST) moved() } }); if (CAST) { running(room); sound() }
  $('wake').onclick = () => { unlock(); $('wake').hidden = true; document.documentElement.requestFullscreen?.().catch(() => {}); tune() }
  addEventListener('pointerdown', () => { unlock(); setTimeout(tune, 200) }); document.querySelectorAll<HTMLElement>('nav button').forEach(b => b.onclick = () => { key(b.dataset.k!); b.blur() }); document.querySelectorAll<HTMLElement>('[data-g]').forEach(b => b.onclick = () => { intro(b.dataset.g as Game); b.blur() })
  addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; unlock(); setTimeout(tune, 200); $('wake').hidden = true; const k = e.key === ' ' ? 'enter' : e.key.toLowerCase(); const clips = mode === 'intro' && $('off').hidden; if (clips && k === 'enter' && (e.target as Element).closest?.('button')) return /* it clicks by itself */; if (k === 'enter' || k.startsWith('arrow')) e.preventDefault(); if (clips || !keys.key(k)) key(k) })
  let still = 0; const stir = (ms = 2500) => { document.body.classList.remove('idle'); clearTimeout(still); still = setTimeout(() => { document.body.classList.add('idle'); keys.idle() }, ms) as any }; addEventListener('pointermove', () => stir()); stir()
  keys = new Keys(() => document.querySelector<HTMLElement>(!$('off').hidden ? '#off button' : mode === 'lobby' && active().length ? `#pick [data-g=${game}]` : mode === 'end' ? '#end button' : mode === 'play' ? '#hold:not([hidden]) button' : '#none'), () => stir(6000))
  $('hold').querySelector('button')!.onclick = () => idle.on && idle.pass(now()); $('end').onclick = e => { const b = (e.target as Element).closest<HTMLElement>('[data-e]'); if (b) b.dataset.e === 'again' ? intro(game) : lobby() }
  const wake = () => (navigator as any).wakeLock?.request('screen').catch(() => {}); wake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake() })
  let prev = now(); const loop = (at: number) => { requestAnimationFrame(loop); if (!stage.due(at)) return; const t = now(); stage.calm = mode !== 'play' || wipeT > 0 && !wipeDo || view!.calm; frame(t, Math.min(100, t - prev)); prev = t; timing.late = stage.show.late; readout.frame(at, mode === 'play' || mode === 'intro' ? game : mode) }; requestAnimationFrame(loop); setInterval(sweep, 500); setInterval(() => { fetch('api/info').catch(() => {}) }, 240000); // Shartifacts stops a backend after 15 minutes without a request, and an open socket doesn't count
  ;(window as any).fs = { phones, people, timing, get view() { return view }, get check() { return check }, get how() { return how }, get idle() { return idle }, get mode() { return mode }, get game() { return game }, link, key, stage, bodies, locals }
}
/** a TV that a phone started has nobody to click for it. Some may refuse, and then the game is quiet. */
let asked = 0; const sound = () => { if (!audible() && asked++ < 5) try { unlock() } catch {} tune() }
const tune = () => music((mode === 'lobby' || mode === 'intro') && !quiet)
function key(k: string) {
  const g = ORDER[+k - 1]; if (g) intro(g); else if (k === 'enter') mode === 'intro' ? press('next') : mode === 'end' ? intro(game) : mode === 'lobby' ? intro(game) : mode === 'play' && view?.skip?.()
  else if (k === 'c') startCheck(); else if (k === 'v') versus = !versus; else if (k === 'b') together = keep('fs-together', !together); else if (k === 'g') guides = keep('fs-guides', !guides); else if (k === 'arrowright') press('next'); else if (k === 'arrowleft') press('back'); else if (k === 's') void begin(); else if (k === 'q') quick = !quick; else if (k === 'l' || k === 'escape') lobby(); else if (k === 'd') diag = !diag; else if (k === 'm') { quiet = !quiet; mute(quiet); tune() } else if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
}

/* ---------- who's here ---------- */
/** whoever has waited longest for a place gets the next one */
const first = (id: string) => ([...full].find(([, t]) => now() - t < 2500)?.[0] ?? id) === id
function turnAway(id: string) { if (now() - (full.get(id) ?? -1e9) > 900) { full.set(id, now()); link.send(id, { k: 'cue', c: { big: 'The game is full', sub: 'Four can play. You’re in when someone leaves', mode: 'menu' } }) } return null }
function phone(id: string): Phone | null {
  let p = phones.get(id); if (p) return p
  if (people.length >= 4) { const gone = [...phones.values()].find(q => !q.on && now() - q.goneAt > 3000 && mode !== 'play' && mode !== 'intro'); if (!gone || !first(id)) return turnAway(id); forget(gone.id) } else if (!first(id)) return turnAway(id)
  full.delete(id)
  p = { id, on: true, goneAt: 0, ready: false, q: null, qAt: 0, yaw: null, feel: null, n: -1, delays: [], peak: 0, peakN: -1, gripN: -1, flickN: -1, seq: 0, sent: '', actor: '', actorT: 0, heard: now(), hid: 0, touched: 0, left: false }; phones.set(id, p); add(id, id); sfx.join(); return p
}
function add(id: string, ph: string) {
  const look = [0, 1, 2, 3].find(n => !people.some(q => q.look === n))!, known = JSON.parse(ss.get('fs-names') ?? '{}'), w: Who = { id, phone: ph, name: known[id] && !people.some(p => p.name === known[id]) ? known[id] : pick(), color: '', look, fit: '' }
  w.fit = shirted(START[look], id); w.color = SHIRT[part(w.fit, 5)]; people.push(w); names(); const b = new Person(stage.scene, lookOf(w.fit), w.color); bodies.set(id, b); if (mode === 'play' || mode === 'intro') b.show(false); told()
}
/** two players in the same shirt would be hard to tell apart, so the second gets the next one along */
function shirted(f: string, id: string) { let n = part(f, 5); while (people.some(p => p.id !== id && part(p.fit, 5) === n)) n = (n + 1) % SHIRT.length; return swap(f, 5, n) }
function dress(w: Who, f: string) {
  w.wish = f; if (mode === 'play' || mode === 'intro') return; const fit = shirted(f, w.id); if (fit === w.fit) return; w.fit = fit; w.color = SHIRT[part(fit, 5)]
  const old = bodies.get(w.id)!, b = new Person(stage.scene, lookOf(fit), w.color); b.hold(old.kind); b.show(old.g.visible); old.remove(); bodies.set(w.id, b); changed.set(w.id, now()); stage.puff([old.g.position.x, 0, old.g.position.z], 7); told()
}
/** every wardrobe needs to know which shirts are gone */
function told() { for (const p of phones.values()) you(p) }
const changed = new Map<string, number>()
const names = () => ss.set('fs-names', JSON.stringify({ ...JSON.parse(ss.get('fs-names') ?? '{}'), ...Object.fromEntries(people.map(p => [p.id, p.name])) }))
const pick = () => { const free = NAMES.filter(n => !people.some(p => p.name === n)); return free[Math.floor(Math.random() * free.length)] }
function drop(id: string) { bodies.get(id)?.remove(); bodies.delete(id); const i = people.findIndex(p => p.id === id); if (i >= 0) people.splice(i, 1); told() }
function forget(ph: string) { for (const w of people.filter(p => p.phone === ph)) drop(w.id); phones.delete(ph) }
const mine = (ph: string) => people.filter(p => p.phone === ph), you = (p: Phone) => { const w = mine(p.id)[0]; if (w) link.send(p.id, { k: 'you', name: w.name, color: w.color, known: p.ready, fit: w.fit, taken: people.filter(q => q !== w).map(q => part(q.fit, 5)) }) }
/** in a pocket or with its screen off: connected, but nothing comes from it. One lying on a table still says how it lies, 60 times a second */
const asleep = (p: Phone) => p.on && p.ready && (p.hid > 0 && now() - p.hid > 1000 || now() - p.heard > 5000)
const away = (id: string) => { const p = phones.get(people.find(q => q.id === id)?.phone ?? ''); return !p || p.left || asleep(p) || !p.on && now() - (p.hid || p.goneAt) > 4000 /* a page being opened again hides first */ }
/** the phones in this game, or watching its clips, not counting any that stepped out */
const playing = () => [...phones.values()].filter(p => !p.left && (mode === 'intro' ? p.ready : cast.some(w => w.phone === p.id)))
const active = () => people.filter(w => { const p = phones.get(w.phone); return p?.on && p.ready && !p.left })
/** with nobody else there to hold up, a go waits for as long as it takes */
const alone = (p?: Phone) => !playing().some(q => q !== p && q.on && !asleep(q))

/** the slower copy of something a phone sent both ways: that one, or one from before it */
const again = (n: number, last: number) => n <= last && last - n < 1000
/** what a phone sent, if it's a number: anybody can join, and one odd message mustn't stop the game */
const num = (v: any, or = 0) => Number.isFinite(v) ? v as number : or
function msg(id: string, m: Msg) {
  const p = phone(id); if (!p) return; const t = now(); if (m.k !== 'hid' && m.k !== 'hello') p.heard = t; if (m.k !== 'm' && m.k !== 'hid' && m.k !== 'hello') { p.touched = t; idle.stir(id, t) }
  switch (m.k) {
    case 'm': if (m.s < p.seq && p.seq - m.s < 500) return; p.seq = m.s; p.q = m.q; p.qAt = t; if (p.hid && t - p.hid > 500) p.hid = 0; idle.moved(id, m.q, t); if (m.h) p.touched = t; if (m.h || m.u) idle.stir(id, t); p.feel = m.b === undefined ? null : { back: m.b, far: m.f ?? m.b, speed: m.w, held: !!m.h }; if (p.yaw === null) p.yaw = yawOf(m.q); return
    case 'hid': p.hid = m.on ? t : 0; if (!m.on) p.heard = t; return
    case 'hello': if (!m.ready) p.left = false; p.hid = m.hid ? p.hid || t : 0; if (!m.hid) p.heard = t; p.ready ||= m.ready; if (ok(m.fit) && mine(id)[0]) dress(mine(id)[0], m.fit); p.sent = ''; you(p); rec({ hello: m, id }); return
    case 'ready': p.ready = true; p.sent = ''; sfx.join(); stage.confetti([0, 4, 2], 30, 4); return
    case 'shuffle': { const w = mine(id)[0]; if (w && mode !== 'play') { w.name = pick(); names(); you(p); p.sent = '' } return }
    case 'pick': choose(p, m.c); return
    case 'fit': if (ok(m.f) && mine(id)[0]) { dress(mine(id)[0], m.f); sfx.tick() } return
    case 'aim': if (mode === 'play') m.r ? view!.slide?.(who(id) ?? '', num(m.d)) : view!.aim?.(who(id) ?? '', num(m.d), t); return
    case 'flick': { if (again(m.n, p.flickN)) return; p.flickN = m.n; const w = who(id); if (mode === 'play' && w) view!.flick?.(w, m.p, m.u, t); return }
    case 'grip': if (again(m.n, p.gripN)) return; p.gripN = m.n; if (p.q && mode !== 'play') p.yaw = yawOf(p.q); if (mode === 'play') { const w = who(id); if (w) view!.press?.(w, m.T, t) } return
    case 'sw': {
      if (again(m.n, p.n)) return; p.n = m.n; m.T = Math.min(num(m.T, t), t + 500); p.delays.push(t - m.T); if (p.delays.length > 40) p.delays.shift() // the same swing can come by both routes
      const w = who(id); check?.swing(id, m.T + LEAD, t - m.T); if (mode === 'play' && w) view!.swing(w, m.T + LEAD, m.n, t); if (mode !== 'play') sfx.whoosh(.4); rec({ sw: m, id, at: Math.round(t), mode, game }); return
    }
    case 'small': { const w = who(id); if (mode === 'play' && w) view!.small?.(w, m.T); return }
    case 'pk': { if (again(m.n, p.peakN) || !again(m.n, p.n) /* ahead of its own swing: the copy by the slower route comes after it */) return; p.peakN = m.n; p.peak = m.peak; const w = who(id); if (mode === 'play' && w) view!.confirm(w, m.n, m.T, m.golf !== undefined ? num(m.golf) : num(power(m.peak, m.ref), .5), num(m.rise), num(m.twist)); rec({ pk: m, id, at: Math.round(t) }); return }
  }
}
/** tennis is one player a phone, and four always play two against two */
const players = () => active().filter((w, i, a) => a.findIndex(q => q.phone === w.phone) === i), four = () => players().length === 4
const pairing = () => { const n = players().map(p => p.name), [b, c] = versus ? [2, 1] : [1, 2]; return 'Tennis: ' + (four() ? `${n[0]} + ${n[b]} v ${n[c]} + ${n[3]}` : versus ? 'against each other' : 'same team') }
const who = (ph: string) => phones.get(ph)?.left ? null : view?.actor(ph) ?? null
function choose(p: Phone, c: string) {
  if (c === 'in') { p.left = false; p.sent = ''; return }
  if (c === 'quit' && (mode === 'play' || mode === 'intro')) { if (playing().some(q => q !== p && now() - q.heard < 20000)) p.left = true; else lobby(); p.sent = ''; return }
  if (mode === 'play') { if (c.startsWith('skip:')) { if (c === 'skip:' + idle.on && playing().includes(p) && who(p.id) !== idle.on) idle.pass(now()) } else { const w = who(p.id); if (w) view!.pick?.(w, c) } p.sent = ''; return }
  if (mode === 'intro') { const [k, n] = c.split(':'); if (c === 'go' || (k === 'next' || k === 'back') && n) press(k, n ? +n : undefined); p.sent = ''; return } // a late tap on the menu before this one is no reason to start over
  if (c in GAMES) intro(c as Game); else if (c === 'len') quick = !quick; else if (c === 'vs') versus = !versus; else if (c === 'tog') together = keep('fs-together', !together); else if (c === 'guides') guides = keep('fs-guides', !guides); else if (c === 'again') intro(game); else if (c === 'lobby' || c === 'quit') lobby()
  else if (c === 'mate' && people.length < 4) { add(p.id + '~' + Math.random().toString(36).slice(2, 5), p.id); sfx.join() } else if (c === 'solo') { for (const w of mine(p.id).slice(1)) drop(w.id) } p.sent = ''
}
function sweep() {
  const t = now(), all = [...phones.values()], here = playing(), out = (p: Phone) => !p.on || asleep(p); if (mode !== 'play' && mode !== 'intro') for (const p of all) if (!p.on && t - p.goneAt > 45000) forget(p.id) // the clips star whoever was here when they began, and wait as long as it takes
  if ((mode === 'play' || mode === 'intro') && (here.every(p => !p.on) || here.every(out) && !all.every(out) /* someone who isn't in it is waiting */)) { emptyT ||= t; if (t - emptyT > 60000) lobby() } else emptyT = 0; if (mode === 'intro') how?.meet(active()); if (audible()) $('wake').hidden = true; if (CAST) { if (all.length) sound(); tend(t, all.filter(p => p.on).length, Math.max(0, ...all.map(p => p.touched)), mode === 'lobby' || mode === 'end') }
}

/* ---------- moving between screens ---------- */
// Fence palings shut (170 ms), the change happens behind them, then they drop. Only ever used from menus, never while a ball is live.
let wipeT = 0, wipeDo: (() => void) | null = null
let held = false
function wipe(f: () => void) { if (wipeDo) return; held = false; wipeDo = f; wipeT = now(); $('wipe').className = 'shut' }
function wiping(t: number) { if (wipeDo && t - wipeT > 230) { const f = wipeDo; wipeDo = null; f(); held = true } if (held && (stage.ready || t - wipeT > 5000)) { held = false; $('wipe').className = 'open'; wipeT = t } else if (!wipeDo && !held && wipeT && t - wipeT > 520) { wipeT = 0; $('wipe').className = '' } }
function clear() { cast = []; idle = new Idle(); for (const p of phones.values()) p.left = false; how?.dispose(); how = null; stage.room(false); view?.dispose(); meter(null); stage.split(1); hush(); stage.yard.cricket.stumps.visible = true; view = null; check = null; for (const l of locals) l.show(false); stage.ball(null); stage.ring(null); $('hud').innerHTML = ''; tips.forEach(x => x.e.remove()); tips = [] }
function lobby() { if (mode === 'lobby' || mode === 'check') toLobby(); else wipe(toLobby) }
function toLobby() { clear(); mode = 'lobby'; for (const w of people) if (w.wish) dress(w, w.wish); stage.yard.use('lobby'); for (const [id, b] of bodies) { b.show(true); b.hold(people.find(p => p.id === id)!.look % 2 ? 'bat' : 'racket') } stage.shot([0, 2.2, 11.6], [0, 1.62, -1], 36, 700); tune() }
function intro(g: Game) {
  if (!active().length) { say('', 'Join with a phone first', 2200); return }
  wipe(() => toIntro(g))
}
async function toIntro(g: Game) {
  clear(); game = g; mode = 'intro'; stage.yard.use(g); for (const b of bodies.values()) b.show(false); $('intro').innerHTML = ''; sfx.go(); tune(); if (g === 'bowling') { stage.shot([4, 4, 9], [0, .6, -6], 40, 0); const slow = setTimeout(() => say('', 'Setting up the pins', 2000), 600), ok = await loadPhysics().then(() => true, () => false); clearTimeout(slow); if (mode !== 'intro' || game !== g || how) return; if (!ok) { if (await replaced()) return location.reload(); lobby(); say('', 'Couldn’t get the pins out. Try again', 3000); return } }
  const a = active(); if (!a.length) { lobby(); return } const out = g === 'tennis' ? a.filter(p => a.find(q => q.phone === p.phone) !== p) : []; if (out.length) say('', `Tennis needs a phone each. ${and(out)} ${out.length > 1 ? 'sit' : 'sits'} this one out`, 7000)
  stage.room(true); how = new HowTo({ stage, tip, meter, bodies, locals }, g, a, $('intro'), GAMES[g].name, () => void begin())
}
/** Bowling and golf give everyone a part of the screen. A TV device that couldn't draw that evenly has them take turns with one view instead. */
const able = (n: number) => stage.level.can(n), apart = () => together && able(Math.max(2, players().length))
/** Next, Back or Skip on the clips, from a phone or here. on: the section that was up when it was pressed. */
function press(k: string, on?: number) { if (mode === 'intro' && how?.press(k, on)) sfx.tick() }
async function begin() {
  if (mode !== 'intro') return; const a = active().map(p => ({ ...p })), g = game; if (!a.length) { lobby(); return } if (g === 'bowling') await loadPhysics(); if (mode !== 'intro' || game !== g) return
  wipe(() => play(a, g))
}
function play(a: Who[], g: Game) {
  clear(); cast = a; mode = 'play'; for (const b of bodies.values()) b.show(false)
  const seen = new Set<string>(), one = a.filter(p => !seen.has(p.phone) && seen.add(p.phone)), group = g === 'tennis' ? one : a // tennis is everyone at once, so it's one player a phone
  for (const p of group) bodies.get(p.id)!.show(true)
  const x: Ctx = { now, stage, timing, people: group, quick, versus, body: id => bodies.get(id)!, local: i => locals[i], live: id => { const p = phones.get(a.find(q => q.id === id)?.phone ?? ''); return p?.q && p.yaw !== null && now() - p.qAt < 400 ? racketFrom(p.q, p.yaw) : null }, feel: id => { const p = phones.get(a.find(q => q.id === id)?.phone ?? ''); return p && now() - p.qAt < 400 ? p.feel : null }, away: id => away(id) || idle.passed === id, patience: id => { const p = phones.get(a.find(q => q.id === id)?.phone ?? ''); return idle.passed === id ? 600 : alone(p) ? Infinity : p?.left ? 1500 : p?.on ? 10000 /* time to unlock it again */ : 6000 }, say, tip, get guides() { return guides }, meter, together: together && able(new Set(group.map(p => p.phone)).size), wipe: f => wipe(() => { hush(); if (view === v) f() }), reply: (id, r) => { const w = a.find(q => q.id === id); if (r.hit && r.snd !== 'point' && r.snd !== 'join' && !away(id) && idle.passed !== id) hints.got(id); if (w && who(w.phone) === id) link.send(w.phone, { k: 'res', id: ++resId, ...r }) }, log: rec }
  const v = view = new GAMES[g].view(x, now()); rec({ begin: g, people: group.length, quick, versus }); tune()
}
function finish() {
  const { ranks: r, headline: h } = settle(view!.ranks(), view!.headline(), cast.map(w => ({ ...w, left: !!phones.get(w.phone)?.left }))); rec({ end: game, ranks: r }); clear(); mode = 'end'; endT = party = now(); stage.yard.use(game); sfx.win(); sfx.cheer(); for (const b of bodies.values()) { b.show(true); b.hold('none') }
  $('end').innerHTML = `<h2>${esc(h)}</h2><ol>${r.map(p => `<li style="--c:${p.color}" class="${p.won ? 'won' : ''}"><span>${esc(p.name)}</span>${p.note ? `<small>${p.note}</small>` : '<small></small>'}<b>${p.score}</b></li>`).join('')}</ol><p>Play again? Use your phone</p><div><button data-e="again">Play again</button><button data-e="lobby">Pick another game</button></div>`; winners = r.filter(p => p.won).map(p => p.name).join(' + '); botWon = r.some(p => p.won && !p.id); stage.yard.cricket.stumps.visible = false; people.length > 3 ? stage.shot([3.4, 1.9, 13.4], [.4, 1.5, 3], 36, 0) : stage.shot([3.4, 1.9, 11], [.7, 1.55, 3], 36, 0) // four need a step back to fit beside the scores
}
let winners = '', botWon = false
function startCheck() {
  if (!active().length) { say('', 'Join with a phone first', 2200); return } lobby(); mode = 'check'
  check = new SwingCheck(now(), s => {
    $('call').className = s.kind; ($('call').children[0] as HTMLElement).textContent = s.text; ($('call').children[1] as HTMLElement).textContent = s.sub
    if (s.kind === 'count') sfx.tick(); if (s.kind === 'swing') sfx.go(); if (s.kind === 'end') { const c = check!; results(c); lobby(); check = c; $('results').hidden = false; setTimeout(() => $('results').hidden = true, 20000) }
  }, qp.has('quick') ? 4 : 10, qp.has('quick') ? 2000 : 9000); for (const p of phones.values()) if (p.on && p.ready) check.row(p.id)
}
const mid = (a: number[]) => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0
function results(c: SwingCheck) {
  const rows = [...c.rows].map(([id, r]) => ({ p: mine(id)[0], r, id })); rec({ check: rows.map(({ id, r }) => ({ id, ...r, got: [...r.got] })) })
  $('results').innerHTML = `<h2>Swing check</h2><table><tr><th></th><th>Swings caught</th><th>Extra swings</th><th>Swings when still</th><th>Off the word by</th><th>Phone to screen</th></tr>${rows.map(({ p, r }) => `<tr><td><i style="background:${p?.color}"></i>${esc(p?.name ?? 'Left')}</td><td>${r.caught} of ${c.swings}</td><td>${r.extra}</td><td>${r.calm}</td><td>${Math.round(mid(r.errs))} ms</td><td>${Math.round(mid(r.delays))} ms, worst ${Math.round(Math.max(0, ...r.delays))}</td></tr>`).join('')}</table>`
}
function rec(o: any) { if (taping) fetch(`api/rec?room=${room}`, { method: 'POST', body: JSON.stringify({ tv: Math.round(now()), ...o }) }).catch(() => {}) }

/* ---------- words on screen ---------- */
const shouts = () => document.querySelectorAll<HTMLElement>('.shout'), hush = () => shouts().forEach((e, i) => { e.className = 'shout'; shoutEnd[i] = 0 })
/** v: only in that player's part of the screen */
function say(big: string, sub = '', ms = 1300, v = -1) {
  if (!big && !sub) return; const part = v >= 0 && stage.views.length > 1, i = part ? v : 0, e = shouts()[i], [x, y, w] = stage.views[i].rect; shoutEnd[i] = now() + ms; hinting[i] = ''; e.style.cssText = part ? `left:${x * 100}%;right:${(1 - x - w) * 100}%;--y:${y * 100}vh` : ''
  const sb = e.children[1] as HTMLElement; if (big && e.classList.contains('on') && e.dataset.big === big) { sb.textContent = sub; return } e.dataset.big = big // the same title again only changes what's under it
  e.children[0].innerHTML = [...big].map((c, i) => c === ' ' ? ' ' : `<i style="--i:${i}">${esc(c)}</i>`).join('').replace(/((?:<i[^>]*>[^<]*<\/i>)+)/g, '<u>$1</u>'); (e.children[1] as HTMLElement).textContent = sub; e.className = 'shout'; void e.offsetWidth; e.className = 'shout on' + (big ? /[!]$/.test(big) ? ' loud' : '' : ' small') + (part ? ' part' : ''); beside()
}
/** Titles never cover the score. They fit in beside it, smaller if they must, or go below one that's in the middle. */
let besideKey = '', besideT = 0
function beside() {
  if (!shoutEnd.some(Boolean)) return; const key = [innerWidth, innerHeight, ($('hud') as any)._h, ...[...shouts()].map((e, i) => shoutEnd[i] ? e.className + e.textContent + e.style.left : '')].join('|'); if (key !== besideKey) { besideKey = key; besideT = now() } else if (now() - besideT > 900) return // measuring makes the browser lay everything out, so only while something is new
  const H = innerHeight, gap = innerWidth * .012, R = [...document.querySelectorAll('#hud section')].map(s => s.getBoundingClientRect())
  shouts().forEach((e, i) => {
    if (!shoutEnd[i]) return; e.style.top = ''; const a = e.getBoundingClientRect(), mid = (a.left + a.right) / 2, b = e.children[0] as HTMLElement, k0 = +(e.style.getPropertyValue('--k') || 1); let half = a.width / 2 - gap, top = a.top
    for (const pass of [0, 1]) for (const r of R) { // what's across the middle pushes it down, what's at the sides squeezes it
      if (!r.width || r.right <= a.left || r.left >= a.right || r.top > a.top + H * .22 || r.bottom < a.top - H * .1) continue
      if (!pass) { if (r.left < mid + a.width * .15 && r.right > mid - a.width * .15) top = Math.max(top, r.bottom + gap) } else if (r.bottom + gap > top) half = Math.min(half, (r.left > mid ? r.left - mid : mid - r.right) - gap)
    }
    const words = [...b.querySelectorAll('u')].map(u => u.offsetWidth / k0), sp = parseFloat(getComputedStyle(b).fontSize) / k0 * .25, wide = (w: number[]) => w.reduce((x, y) => x + y + sp, 0), one = wide(words), two = words.length > 1 ? Math.min(...words.slice(1).map((_, j) => Math.max(wide(words.slice(0, j + 1)), wide(words.slice(j + 1))))) : one
    const k = (words.length ? Math.min(1, Math.max(half * 2 / one, Math.min(.6, half * 2 / two)) || 1) : 1).toFixed(3), p = `0 ${Math.round(a.width / 2 - half)}px`; if (e.style.padding !== p) e.style.padding = p; if (e.style.getPropertyValue('--k') !== k) e.style.setProperty('--k', k); if (top > a.top + 1) e.style.top = top + 'px'
  })
}
/** what to do with your hands: under everything else that's said, until it has worked once */
function teach(t: number) {
  const todo = (view!.todo?.() ?? []).filter(d => !away(d.id) && idle.passed !== d.id).map(d => ({ ...d, k: game + d.k })), due = hints.due(todo, t, id => phones.get(people.find(p => p.id === id)?.phone ?? '')?.touched ?? 0)
  for (let i = 0; i < 4; i++) {
    const d = due.filter(d => (stage.views.length > 1 ? d.v ?? 0 : 0) === i), all = [...new Set(d.map(d => d.text))], text = all.length > 1 ? d.map(d => `${people.find(p => p.id === d.id)?.name}: ${d.text[0].toLowerCase()}${d.text.slice(1)}`).join('\n') : all[0] ?? ''
    if (hinting[i] && hinting[i] !== text) { shoutEnd[i] = 0; hinting[i] = ''; shouts()[i].classList.remove('on'); hintT = t; continue }
    if (text && !shoutEnd[i] && t - hintT > 250) { say('', text, 1e9, d[0].v ?? -1); hinting[i] = text; shouts()[i].classList.add('hint'); beside() }
  }
}
const and = (w: { name: string }[]) => w.map(p => p.name).join(' and ')
/** the bar above the bowler: it runs up to a green part, and that's when to let go */
function meter(m: Meter | null) {
  const e = $('meter'); if (e.hidden !== !m) e.hidden = !m; if (!m) return; m = { ...m, at: m.at - stage.show.late } /* in step with the picture */; const all = m.lead + m.to + 130, x = (v: number) => clamp01((v + m.lead) / all) * 100, on = !m.done && m.at > m.from && m.at < m.to, [bar, dot, word] = [...e.children] as HTMLElement[]
  put(bar, 'width', x(m.at).toFixed(1) + '%'); put(dot, 'left', x(m.at).toFixed(1) + '%'); const z = `left:${x(m.from)}%;width:${x(m.to) - x(m.from)}%`; if (word.style.cssText !== z) word.style.cssText = z; const c = m.done ? 'done ' + m.done.replace(/\W/g, '').toLowerCase() : on ? 'on' : ''; if (e.className !== c) e.className = c; const w = m.done ?? (on ? m.word : 'Wait'); if (word.dataset.w !== w) word.dataset.w = w
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
function tip(text: string, p: [number, number, number], color = '', v = 0) { const e = document.createElement('b'); e.textContent = text; if (color) e.className = 'good'; $('tips').append(e); tips.push({ e, p, t: now(), v }); if (tips.length > 8) tips.shift()!.e.remove() }

/* ---------- what each phone shows ---------- */
function cueFor(p: Phone): Cue | null {
  if (!p.ready) return null; const ws = mine(p.id), many = [...phones.values()].filter(q => q.on && q.ready).length > 1
  const len = { k: 'len', label: quick ? 'Game length: quick' : 'Game length: full', sub: 'Tap to change' }, vs = many ? [{ k: 'vs', label: pairing(), sub: four() ? 'Tap to change partners' : !versus && players().length > 2 ? 'One swaps in. Tap to change' : 'Tap to change' }, { k: 'tog', label: apart() ? 'Bowling, golf: all at once' : 'Bowling, golf: take turns', sub: together && !apart() ? 'This TV can’t draw everyone at once' : 'Tap to change' }] : [], aid = { k: 'guides', label: guides ? 'Swing guides on' : 'Swing guides off', sub: 'Green shows when to swing' }, mate = ws.length > 1 ? [{ k: 'solo', label: 'Just me again', sub: `Sharing with ${ws.slice(1).map(w => w.name).join(', ')}` }] : [], more = people.length < 4 ? [{ k: 'mate', label: 'Add a mate', sub: 'Pass this phone around' }] : []
  if (mode === 'lobby') return { mode: 'menu', big: 'Pick a game', sub: '', choices: [...ORDER.map(k => ({ k, label: GAMES[k].name })), { k: 'look', label: 'Your look', sub: 'Hat, hair and shirt' }, len, ...vs, aid, ...more, ...mate], key: 'lobby' }
  if (p.left) return { mode: 'menu', big: 'You left', sub: 'The others are playing on', choices: [{ k: 'in', label: 'Get back in' }], key: 'left' }
  if (mode === 'intro') { const n = how?.step ?? 0, all = how?.steps.length ?? 1, last = n === all - 1; return { mode: 'menu', big: how?.now.title ?? GAMES[game].name, sub: how ? `${n + 1} of ${all} on the big screen` : 'Watch the big screen', quit: true, choices: how ? [{ k: 'next:' + n, label: last ? 'Play' : 'Next', sub: last ? 'Start the game' : 'When you’re ready' }, ...n ? [{ k: 'back:' + n, label: 'Back' }] : [], ...last ? [] : [{ k: 'go', label: 'Skip to the game' }]] : [], key: 'intro' + game } }
  if (mode === 'end') return { mode: 'menu', big: ws.some(w => winners.split(' + ').includes(w.name)) ? 'You win!' : botWon ? 'So close' : 'Good game', sub: '', choices: [{ k: 'again', label: 'Play again' }, { k: 'lobby', label: 'Pick another game' }, len], key: 'end' }
  if (mode === 'check') return { mode: 'swing', big: 'Swing check', sub: 'Follow the big screen', quit: true, key: 'check' }
  const far = [GAMES[game].name, view!.progress?.()].filter(Boolean).join('. '), id = who(p.id); if (!id) return { mode: 'tap', big: 'You’re in the next one', sub: far, key: 'wait' }
  if (idle.on && !view!.todo?.().some(d => d.id === id) /* with nothing to do themselves */) return { mode: 'menu', big: `Waiting for ${people.find(q => q.id === idle.on)?.name}`, sub: 'Their phone hasn’t moved for a while', choices: [{ k: 'skip:' + idle.on, label: 'Skip their turn' }], quit: true, key: 'hold' }
  const w = people.find(q => q.id === id), c = view!.cue(id); if (p.actor !== id) { p.actorT = p.actor ? now() : -1e9; p.actor = id }
  return { ...c, name: w?.name, color: c.color ?? w?.color, ...(ws.length > 1 && now() - p.actorT < 3800 && c.key !== 'w' ? { big: `${w?.name}’s turn`, sub: 'Pass the phone over', key: 'pass' + id } : {}) }
}
function cues() { for (const p of phones.values()) if (p.on) { const q = cueFor(p); if (!q) continue; const c = diag ? { ...q, stats: true } : q, s = JSON.stringify(c); if (s !== p.sent) { p.sent = s; link.send(p.id, { k: 'cue', c }) } } }

/* ---------- every frame ---------- */
const TURNS: Game[] = ['bowling', 'golf', 'crokinole'] // where nothing happens until someone has their go
const SPOTS = [[-3.1, 1.5], [3.1, 1.5], [-4.6, .6], [4.6, .6]]
function frame(t: number, dt: number) {
  wiping(t); check?.tick(t); if (mode === 'play') { view!.tick(t, dt); if (view!.over && !endT) endT = t; if (view!.over && t - endT > 1600) wipe(() => { endT = 0; finish() }) } else endT = mode === 'end' ? endT : 0
  if (mode === 'intro' && how) how.tick(t, dt)
  if (mode === 'lobby' || mode === 'check') {
    people.forEach((w, i) => { const p = phones.get(w.phone)!, own = w.id === w.phone, q = own && p.q && p.yaw !== null && t - p.qAt < 400 ? racketFrom(p.q, p.yaw + Math.PI) : null, [x, z] = SPOTS[i]; bodies.get(w.id)!.set({ x, z, yaw: -x * .09, pose: q ? POSE.stand : t - (changed.get(w.id) ?? -1e9) < 760 ? jump(POSE.cheer, t - changed.get(w.id)!) : p.ready ? bob(POSE.hips, t + i * 300, .015, 240) : bob(POSE.phone, t, .015, 260), act: q ? 'live' : t - (changed.get(w.id) ?? -1e9) < 760 ? 'yay' : p.ready ? 'ready' : 'phone', dt, live: q }) })
    if (mode === 'lobby') [[0, -6.4, -2.6, .5], [1, 6.6, -3, -.5]].forEach(([n, x, z, y]) => { locals[n].show(true); locals[n].set({ x, z, yaw: y, pose: bob(n ? POSE.hips : POSE.rest, t + n * 700, .014, 300), dt }) })
  }
  if (mode === 'end') { people.forEach((w, i) => { const win = winners.split(' + ').includes(w.name); bodies.get(w.id)!.set({ x: 2.95 + (i - (people.length - 1) / 2) * (people.length > 3 ? 1.08 : 1.15), z: win ? 4.3 : 3.4, yaw: .05, pose: win ? jump(POSE.cheer, t + i * 80) : bob(POSE.hips, t + i * 300), act: win ? 'yay' : 'idle', dt }) }); if (botWon) LOCALS.forEach((l, i) => { if (winners.includes(l.name)) { locals[i].show(true); locals[i].hold('none'); locals[i].set({ x: (people.length > 1 ? 2.35 : 2.2) + i % 2 * 1.3, z: people.length > 1 ? 1.9 : 4.6, yaw: 0, pose: jump(POSE.cheer, t + i * 70), dt }) } }); if (!botWon && t - party > 1500 && t - endT < 9000) { party = t; stage.confetti([0, 5.5, 3], 70, 7) } }
  if (t - lastCue > 90) { lastCue = t; cues(); paint(); if (mode === 'play') { idle.tick(TURNS.includes(game) ? view!.todo?.() ?? [] : [], cast.filter(w => { const p = phones.get(w.phone); return p?.on && !p.left && !asleep(p) }), t); teach(t) } } stage.draw(dt); if (stage.flat || flat) plain(stage.hope)
  shoutEnd.forEach((e, i) => { if (e && t > e) { shoutEnd[i] = 0; shouts()[i].classList.remove('on') } })
  tips = tips.filter(x => { const k = (t - x.t) / 1000; if (k > 1) { x.e.remove(); return false } const s = stage.screen([x.p[0], x.p[1] + k * .35, x.p[2]], x.v), [rx, ry, rw, rh] = (stage.views[x.v] ?? stage.views[0]).rect.map(n => n * 100); const z = k < .09 ? 1.18 * k / .09 : k < .2 ? 1.18 - .18 * (k - .09) / .11 : k > .86 ? 1 - (k - .86) / .14 : 1; x.e.style.transform = `translate(${(Math.min(rx + rw * .94 - (x.w ??= x.e.offsetWidth / innerWidth * 100), Math.max(rx + rw * .04, s.x)) * innerWidth / 100).toFixed(1)}px,${(Math.min(ry + rh * .8, Math.max(ry + rh * .14, s.y)) * innerHeight / 100).toFixed(1)}px) translate(4%,-50%) rotate(-3deg) scale(${z.toFixed(3)})`; return true })
  if (mode !== 'play' && mode !== 'intro') for (const w of people) { const e = document.getElementById('tag-' + w.id), b = bodies.get(w.id)!; if (e) { const s = stage.screen([b.g.position.x, 2.12, b.g.position.z]); put(e, 'left', s.x.toFixed(2) + '%'); put(e, 'top', s.y.toFixed(2) + '%') } }
}
/** A new version of the page has taken this one's place, and its parts are gone. Everyone stays in while it loads again. */
const replaced = async () => { const mine = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src.split('/').pop(), page = await fetch(location.pathname, { cache: 'no-store' }).then(r => r.ok ? r.text() : '', () => ''); return !!mine && page.includes('<script') && !page.includes(mine) }
let flat = ''
/** what stands where the picture should be. hope: it may be back in a moment */
function plain(hope: boolean) {
  const now = stage?.flat ? hope ? 'soon' : 'never' : ''; document.body.classList.toggle('flat', !!now); if (flat === now && $('plain').firstElementChild!.textContent) return; flat = now
  $('plain').querySelector('h2')!.textContent = now === 'soon' ? 'The picture stopped' : 'This TV can’t draw the game'; $('plain').querySelector('p')!.innerHTML = now === 'soon' ? 'It should be back in a few seconds.<br>Everyone is still in' : 'Phones can still join with this code.<br>To play, try another TV or open this on a computer:'; $('plain').querySelector('small')!.hidden = now === 'soon'
}
/** touches the page only when it's something new */
const put = (e: HTMLElement, k: 'left' | 'top' | 'width' | 'transform', v: string) => { if (e.style[k] !== v) e.style[k] = v }
function set(id: string, html: string) { const e = $(id) as any; if (e._h !== html) { e._h = html; e.innerHTML = html } }
/** Changes only what is different, so a score can hop when it changes and nothing else flickers. */
function patch(a: Element, b: Element) {
  for (const n of ['class', 'style']) if (a.getAttribute(n) !== b.getAttribute(n)) { a.setAttribute(n, b.getAttribute(n) ?? ''); if (n === 'class') hop(a) }
  const words = (e: Element) => [...e.childNodes].map(n => n.nodeType === 3 ? n.nodeValue : '|').join('')
  if (a.children.length !== b.children.length || a.children.length && words(a) !== words(b) || [...a.children].some((c, i) => c.tagName !== b.children[i].tagName)) { a.innerHTML = b.innerHTML; return }
  if (!a.children.length) { if (a.textContent !== b.textContent) { a.textContent = b.textContent; hop(a) } } else [...a.children].forEach((c, i) => patch(c, b.children[i]))
}
const hop = (e: Element) => { if (e.matches('b, .balls i, .lanes u')) e.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5) rotate(-6deg)', offset: .35 }, { transform: 'scale(.94)', offset: .7 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' }) }
function setHud(html: string) { const e = $('hud') as any; if (e._h === html) return; e._h = html; const n = document.createElement('div'); n.innerHTML = html; e.children.length ? patch(e, n) : e.innerHTML = html }
function paint() {
  const n = active().length, D = document.body.dataset, flag = (k: string, v: string) => { if (D[k] !== v) D[k] = v }; flag('mode', mode); flag('split', String(stage.views.length)); document.body.classList.toggle('some', n > 0); for (const [id, m] of [['lobby', 'lobby'], ['intro', 'intro'], ['end', 'end'], ['call', 'check']]) { const e = $(id); if (e.hidden !== (mode !== m)) e.hidden = mode !== m } if (mode !== 'lobby') $('results').hidden = true
  flag('game', mode === 'lobby' ? '' : game); if (mode === 'play') setHud(view!.hud()); else set('hud', ''); const b = (k: string) => document.querySelector(`nav [data-k=${k}]`)!, lab = (k: string, s: string) => { const h = `${s}<kbd>${k.toUpperCase()}</kbd>`; const e = b(k) as any; if (e._h !== h) { e._h = h; e.innerHTML = h } }
  lab('q', quick ? 'Game length: quick' : 'Game length: full'); lab('v', pairing()); lab('b', apart() ? 'Bowling, golf: all at once' : 'Bowling, golf: take turns'); lab('g', guides ? 'Swing guides on' : 'Swing guides off'); lab('m', quiet ? 'Sound off' : 'Sound on'); document.querySelectorAll<HTMLElement>('[data-g] span').forEach((e, i) => { const G = GAMES[ORDER[i]], s = ORDER[i] === 'cricket' ? overs(n, quick) : quick ? G.quick : G.full; if (e.textContent !== s) e.textContent = s })
  b('c').toggleAttribute('hidden', !diag); set('call-to', n ? `Pick a game on your phone<small>More players? Scan the ${stage.flat ? 'code' : 'sheet'}</small>` : `Point your phone’s camera at the ${stage.flat ? 'code' : 'sheet'}`)
  const hold = mode === 'play' && idle.on ? people.find(p => p.id === idle.on)?.name : ''; if ($('hold').hidden !== !hold) $('hold').hidden = !hold; if (hold && $('hold').dataset.w !== hold) { $('hold').dataset.w = hold; $('hold').firstElementChild!.textContent = `Waiting for ${hold}` } if (mode === 'intro') keys.rest(true); else keys.rest(); beside()
  set('tags', mode === 'play' || mode === 'intro' ? '' : people.map(w => { const p = phones.get(w.phone)!; return `<b id="tag-${w.id}" style="--c:${w.color}">${esc(w.name)}${!p.on ? '<small>lost the connection</small>' : !p.ready ? '<small>hold and swing to join</small>' : asleep(p) ? '<small>phone is asleep</small>' : ''}</b>` }).join(''))
  set('pals', diag ? [...phones.values()].map(p => { const w = mine(p.id)[0]; return `<li style="--c:${w?.color}"><b>${esc(w?.name ?? '')}</b><small>${p.on ? link.direct(p.id) ? 'direct' : 'through server' : 'gone'} · ${p.delays.length ? Math.round(mid(p.delays)) + ' ms' : 'no swings yet'}${p.peak ? ` · ${p.peak}°/s` : ''} · screen lag ${Math.round(timing.bias(p.id))} ms</small></li>` }).join('') : mode === 'play' ? [...phones.values()].flatMap(p => { const w = mine(p.id)[0], own = cast.filter(c => c.phone === p.id), li = (w: Who | undefined, s: string) => `<li style="--c:${w?.color}"><b>${esc(w?.name ?? '')}</b>${s}</li>`, out = game === 'tennis' ? own.slice(1).map(w => li(w, ' sits this one out')) : []
    return !own.length ? p.on && p.ready ? [li(w, ' is in next')] : [] : [...p.left ? [li(own[0], own.length > 1 ? ` and ${and(own.slice(1))} left the game` : ' left the game')] : !p.on ? [li(w, ' lost the connection')] : asleep(p) ? [li(w, '’s phone is asleep')] : [], ...out] }).join('') : '')
}
