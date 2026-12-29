import { PhoneLink, now, type Msg } from '../link'
import { ClubSwing, Detector, Gentle, LEAD, Path, type Quat, type SwingEvent, type Vec } from '../detect'
import { sfx, unlock } from '../sound'
import { Flick } from '../flick'
import { ROWS, ok, part, portrait, swap } from '../fit'
import { APP, ROOM, VIA, newRoom } from '../cast'
import { ALONG, Caster, could } from './cast'

const store = { get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch {} } }
const pid = store.get('fs-id') ?? Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join('') + 'a0'; store.set('fs-id', pid)

type Stage = 'find' | 'scan' | 'tap' | 'nomotion' | 'practice' | 'play'
/** What the big screen wants this phone to show. mode: swing a pad, tap to catch, or slide a thumb to aim, or golf, which is both, with gentle swings */
type Cue = { big: string; sub?: string; mode?: 'swing' | 'tap' | 'aim' | 'menu' | 'golf' | 'flick'; min?: number; /** golf: far enough back, in degrees */ zone?: [number, number]; name?: string; color?: string; choices?: { k: string; label: string; sub?: string; on?: boolean }[]; quit?: boolean; buzz?: number | number[]; key?: string; stats?: boolean }
let stage: Stage = 'find', link: PhoneLink, room = '', cue: Cue = { big: '' }, me = { name: '', color: '#e4572e' }
const det = new Detector(), path = new Path(), club = new ClubSwing(), gentle = new Gentle()
let gripAt = -1e9, gripped = false, lastMotion = 0, seq = 0, swingN = Date.now() % 1e6, /** the swing on its way: a thumb that slips and lands again counts too, so its peak can't go by the last number */ goN = 0, quat: Quat = [0, 0, 0, 1], note = '', noteT = -1e9, buf: any[] = [], leaving = false, spot = false, known = false, home = false, keep = false, wearing = false, fit = '', taken: number[] = [], bad = false, games = 0, since = 0, up = false, tremble = 0, tv: Caster | null = null, stopping = false, spare = '', here = false, dropT = 0

const root = document.body, $ = (id: string) => document.getElementById(id)!
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

/** a phone in a fist, thumb on the screen */
const HAND = '<svg id="hand" viewBox="0 0 120 120"><path d="M66 78c14-4 26 4 25 20l-1 22H42l-4-26z" fill="#f2b48a"/><rect x="36" y="8" width="46" height="86" rx="9" fill="#2b1d14"/><rect x="41" y="15" width="36" height="71" rx="4" fill="#fffdf6"/><g fill="#f2b48a"><rect x="26" y="50" width="18" height="13" rx="6.500"/><rect x="25" y="64" width="18" height="13" rx="6.500"/><rect x="27" y="78" width="17" height="13" rx="6.500"/></g><g class="thumb"><circle cx="60" cy="52" r="15" fill="#a5c36b"/><path d="M92 100c4-18-4-32-22-49-7-6-17 1-12 9 8 12 11 20 11 34z" fill="#e59f72"/></g></svg>'
export async function start(code: string | null) {
  root.className = 'phone'
  root.innerHTML = `<header><button id="name"></button><div id="mini" hidden><google-cast-launcher></google-cast-launcher></div><button id="quit">Leave game</button></header><main id="pad">${HAND}<div id="big"></div><p id="sub"></p><div id="cast" hidden><google-cast-launcher></google-cast-launcher></div><p id="or" hidden></p><button id="act"></button><div id="choices"></div><div id="rail"><i></i><span>Move your disc</span></div></main><section id="wear" hidden></section><footer id="foot"></footer>`
  $('act').onclick = act; $('name').onclick = () => link?.slow({ k: 'shuffle' })
  $('quit').onclick = () => { if (!leaving) { leaving = true; setTimeout(() => { leaving = false; paint() }, 2500) } else { leaving = false; link.slow({ k: 'pick', c: 'quit' }) } paint() }
  $('choices').onclick = e => { const b = (e.target as Element).closest<HTMLElement>('[data-c]'); if (b) { log('tap', b.dataset.c); navigator.vibrate?.(15); if (b.dataset.c === 'look') { wearing = true; paint() } else if (b.dataset.c === 'uncast') { if (stopping) tv?.stop(); else setTimeout(() => { stopping = false; paint() }, 2500); stopping = !stopping; paint() } else link.slow({ k: 'pick', c: b.dataset.c }) } }
  $('wear').onclick = e => { const b = (e.target as Element).closest<HTMLElement>('[data-r]'); if (!b) return; navigator.vibrate?.(12); if (b.dataset.r === 'done') wearing = false; else { fit = swap(fit, +b.dataset.r!, +b.dataset.n!); store.set('fs-fit', fit); link.slow({ k: 'fit', f: fit }) } paint() }
  $('choices').addEventListener('scroll', edge); addEventListener('resize', () => setTimeout(paint, 60)); grips(); paint()
  home = await fetch('api/info').then(r => r.json()).then(r => { keep = !!r.rec; return !!r.home }, () => false)
  setInterval(() => flush(), 1000); setInterval(paint, 1000); if (code && !ROOM.test(code.toUpperCase())) { code = null; bad = true }
  if (APP && could() && (!code || casting() === code.toUpperCase())) tv = new Caster(() => room || (spare ||= newRoom()), cast, r => { if (r !== room) join(r) }) // not for a friend who scanned the sheet
  if (!code && !home) { stage = 'scan'; paint(); return }
  while (!link && !(code ??= '')) {
    code = await fetch('api/room').then(r => r.json()).then(r => { games = r.n ?? 0; return r.room }, () => ''); paint()
    if (!code) await new Promise(r => setTimeout(r, 1500))
  }
  if (!link) join(code!.toUpperCase())
}
function join(r: string) {
  link?.close(); known = false; room = r
  const l: PhoneLink = link = new PhoneLink(room, pid, recv, met => { if (l !== link) return; if (link.up !== up) log((up = link.up) ? 'online' : 'offline'); if (link.tv) here = true; else if (here && !dropT) dropT = now(); if (link.tv) dropT = 0; tv?.seen(link.up, link.tv); if (met) hello(); paint() })
  if (stage === 'find' || stage === 'scan') stage = 'tap'; if (tv) history.replaceState(null, '', '?j=' + room + ALONG) /* so that opening it again comes back here */; if (tv && (tv.state === 'busy' || tv.state === 'on')) casting(room); since = now(); setTimeout(paint, 2600); paint()
}

/* ---------- a TV started from here ---------- */
/** the room this phone started on a TV: opening it again, even tomorrow, offers the TV again */
const casting = (on?: string) => { if (on) store.set('fs-cast', on); return store.get('fs-cast') ?? '' }
/** something about the TV has changed: once one is picked, there's a room to wait in */
function cast() { const going = tv!.state === 'busy' || tv!.state === 'on'; if (going) casting(room || spare); else if (!link?.tv) { here = false; dropT = 0 } if (tv!.state === 'busy' && !link) join(spare ||= newRoom()); paint() }
/** the TV was picked, but can't play or hasn't turned up */
const stuck = () => !!tv && (tv.state === 'on' || tv.state === 'busy') && !link?.tv && (tv.why === 'old' || now() - Math.max(tv.from, dropT) > 45000)
const hello = () => link.slow({ k: 'hello', ready: stage === 'play', hid: document.hidden, ...(ok(store.get('fs-fit')) ? { fit: store.get('fs-fit') } : {}), w: innerWidth, h: innerHeight })

/* ---------- one tap turns everything on ---------- */
async function act() {
  if (link?.gone) { link.back(); paint(); return } if (stuck()) { tv!.stop(); return }
  if (stage !== 'tap' && stage !== 'nomotion') return
  unlock(); navigator.vibrate?.(20)
  const DM = (window as any).DeviceMotionEvent, ask = DM?.requestPermission?.().catch(() => 'denied') // must be called inside the tap
  root.requestFullscreen?.({ navigationUI: 'hide' }).then(() => (screen.orientation as any).lock?.('portrait').catch(() => {}), () => {})
  awake()
  if (await ask === 'denied') { stage = 'nomotion'; paint(); return }
  addEventListener('devicemotion', motion); addEventListener('deviceorientation', turn)
  stage = known ? 'play' : 'practice'; if (known) hello(); paint()
  setTimeout(() => { if (now() - lastMotion > 1500) { stage = 'nomotion'; paint() } }, 1800)
}
async function awake() { try { await (navigator as any).wakeLock?.request('screen') } catch {} }
// the one place that knows the page went away: it tells the big screen, and the recording
document.addEventListener('visibilitychange', () => { const on = document.hidden; log(on ? 'hidden' : 'back'); link?.slow({ k: 'hid', on }); if (on) flush(true); else link?.back() /* whichever page is looked at is the one that plays */; if (!on && stage !== 'find' && stage !== 'tap') awake() })
addEventListener('pagehide', () => { log('closed'); flush(true) })

/* ---------- the pad: grip, tap and slide ---------- */
function grips() {
  const pad = $('pad'), held = new Map<number, number>(), fl = new Map<number, Flick>()
  // Android cancels a touch when a palm lands, and people let go as they swing, so a lost touch counts for a little longer.
  const set = () => { const g = held.size > 0; if (g !== gripped) { gripped = g; log('grip', g ? 1 : 0); root.classList.toggle('held', g); if (stage === 'practice') paint() } gripAt = now() }
  pad.addEventListener('pointerdown', e => {
    if ((e.target as Element).closest('button')) return
    held.set(e.pointerId, e.clientX); set(); fl.set(e.pointerId, new Flick(e.timeStamp, e.clientX, e.clientY, !!(e.target as Element).closest('#rail')))
    if (stage === 'play') link?.sure({ k: 'grip', n: ++swingN, T: (Math.abs(e.timeStamp - now()) < 500 ? e.timeStamp : now()) + link.offset })
  })
  addEventListener('pointermove', e => {
    const x = held.get(e.pointerId), f = fl.get(e.pointerId); if (f && cue.mode === 'flick') { for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) f.move(c.timeStamp, c.clientX, c.clientY); const d = f.aim(Math.min(innerWidth, 480)); if (d) link?.fast({ k: 'aim', d, ...(f.rail ? { r: 1 } : {}) }); return }
    f?.move(e.timeStamp, e.clientX, e.clientY); if (x === undefined || cue.mode !== 'aim' && !(cue.mode === 'golf' && club.phase === 'set')) return
    const dx = (e.clientX - x) / Math.min(innerWidth, 480); if (Math.abs(dx) < .004) return
    held.set(e.pointerId, e.clientX); link?.fast({ k: 'aim', d: +dx.toFixed(4) })
  })
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { const q = e as PointerEvent, f = fl.get(q.pointerId); fl.delete(q.pointerId); if (f && stage === 'play' && cue.mode !== 'menu') { const flick = cue.mode === 'flick', s = flick ? f.end(q.timeStamp, q.clientX, q.clientY) : null, w = f.trail; if (flick || Math.abs(w.at(-2)! - w[1]) > 8) log('thumb', f.rail ? 'rail' : s ? 'flick' : f.weak ? 'weak' : 'slide', ...w); if (s) { log('flick', +s.v.toFixed(2), +s.p.toFixed(2), +s.lean.toFixed(2), +s.undo.toFixed(3)); link?.sure({ k: 'flick', n: ++swingN, p: +s.p.toFixed(3), u: +s.undo.toFixed(4) }) } else if (f.weak) say('Flick a bit quicker') } if (held.delete((e as PointerEvent).pointerId)) set() })
  addEventListener('contextmenu', e => e.preventDefault())
}
const holding = () => gripped || now() - gripAt < 900

/* ---------- motion ---------- */
function turn(e: DeviceOrientationEvent) {
  if (e.beta == null) return
  const r = Math.PI / 360, a = (e.alpha ?? 0) * r, b = e.beta * r, g = (e.gamma ?? 0) * r, cX = Math.cos(b), cY = Math.cos(g), cZ = Math.cos(a), sX = Math.sin(b), sY = Math.sin(g), sZ = Math.sin(a)
  quat = [sX * cY * cZ - cX * sY * sZ, cX * sY * cZ + sX * cY * sZ, cX * cY * sZ + sX * sY * cZ, cX * cY * cZ - sX * sY * sZ]
  path.push(Math.abs(e.timeStamp - now()) < 500 ? e.timeStamp : now(), quat)
}
function motion(e: DeviceMotionEvent) {
  const r = e.rotationRate; if (!r || r.alpha == null) return
  const t = Math.abs(e.timeStamp - now()) < 500 ? e.timeStamp : now(), g: Vec = [r.alpha, r.beta ?? 0, r.gamma ?? 0]
  const c = e.acceleration, i = e.accelerationIncludingGravity
  const a = c?.x != null ? Math.hypot(c.x, c.y ?? 0, c.z ?? 0) : i?.x != null ? Math.abs(Math.hypot(i.x, i.y ?? 0, i.z ?? 0) - 9.81) : 99
  lastMotion = now(); tremble = tremble * .95 + +(Math.hypot(...g) > .5) // in a hand or on a lap it turns that fast at least once a second, however still; on a table, next to never
  buf.push([Math.round(t), ...g.map(v => Math.round(v)), +a.toFixed(1), ...quat.map(v => +v.toFixed(2))])
  const golf = stage === 'play' && cue.mode === 'golf', hit = golf ? club.push(t, g, gripped, cue.min) : null
  if (link?.tv && !document.hidden) link.fast({ k: 'm', s: ++seq, T: Math.round(t + link.offset), q: quat.map(v => +v.toFixed(4)), ...(golf ? { b: Math.round(club.back), f: Math.round(club.far), w: Math.round(club.speed), h: gripped ? 1 : 0 } : {}), ...(gripped || tremble > 1.5 ? { u: 1 } : {}) })
  if (golf) { const z = cue.zone, on = !!z && club.far >= z[0] && club.far <= z[1] && club.phase !== 'thru' && club.phase !== 'done'; if (on !== spot) { spot = on; root.classList.toggle('spot', on); if (on) navigator.vibrate?.(18) } if (hit) send(hit, t); else if (club.lost) { const { why, back, peak } = club.lost; club.lost = null; log('no', why, Math.round(back), Math.round(peak)); if (why !== 'no thumb') say(why === 'let go' ? 'Let go, so no shot' : 'No shot. Swing right through') } return } // a tick in the hand when it's back far enough
  if (spot) { spot = false; root.classList.remove('spot') }
  if (stage !== 'play' && stage !== 'practice' || (cue.mode === 'menu' || cue.mode === 'flick') && stage === 'play') return
  const ev = det.push(t, g, a, holding())
  if (stage === 'play' && cue.mode === 'aim') if (ev) gentle.threw(t, g); else { // bowling: a soft one still goes, and one too soft is never just ignored
    const s = gentle.push(t, g, a, holding(), p => path.rise(p)); if (s === 'weak') { say('A bit harder'); link.slow({ k: 'pick', c: 'weak' }) } else if (s) { send({ type: 'swing', t: s.t - LEAD, w: s.peak }, t); send({ type: 'confirm', t, tPeak: s.t, peak: s.peak }, t) } if (s) return
  }
  if (det.weak && stage === 'play' && cue.mode === 'swing') link.sure({ k: 'small', T: det.weak + link.offset })
  if (!ev) { if (!holding() && Math.hypot(...g) > det.on * 1.5 && a > 30 && now() - noteT > 1500 && cue.mode !== 'tap') { log('no', 'no thumb', 0, Math.round(Math.hypot(...g))); say('Hold the screen as you swing') } return }
  if (stage === 'practice') { if (ev.type === 'confirm' && ev.peak > 480) learned(); return }
  send(ev, t)
}
function send(ev: SwingEvent, t: number) {
  if (ev.type === 'swing') { goN = ++swingN; buf.push([Math.round(t), 'swing', goN, Math.round(ev.w)]); link.sure({ k: 'sw', n: goN, T: ev.t + link.offset }); if (cue.mode !== 'golf') sfx.whoosh(.5) }
  else { const x = { rise: +path.rise(ev.tPeak).toFixed(2), twist: Math.round(path.twist(ev.tPeak)) }; buf.push([Math.round(t), 'peak', goN, Math.round(ev.peak), x.rise, x.twist, Math.round(ev.back ?? 0)]); link.sure({ k: 'pk', n: goN, T: ev.tPeak + link.offset, peak: Math.round(ev.peak), ref: Math.round(det.ref), ...(cue.mode === 'golf' ? { golf: Math.round(ev.back ?? 0) } : {}), ...x }) }
}
function learned() { stage = 'play'; navigator.vibrate?.([40, 50, 40]); sfx.join(); link.slow({ k: 'ready' }); hello(); paint() }

/* ---------- messages from the big screen ---------- */
const seen = new Set<number>()
function recv(m: Msg) {
  if (m.k === 'you') { me = { name: m.name, color: m.color }; known = m.known; if (known && stage === 'practice') stage = 'play'; if (!known && stage === 'play') hello(); /* there was no room when we said hello, and now there is */ if (ok(m.fit)) fit = m.fit; taken = m.taken ?? [] }
  else if (m.k === 'cue') { const fresh = m.c.key !== cue.key || m.c.big !== cue.big; cue = m.c; if (fresh) { note = ''; if (cue.buzz) navigator.vibrate?.(cue.buzz) } }
  else if (m.k === 'res') {
    if (seen.has(m.id)) return; seen.add(m.id)
    navigator.vibrate?.(m.buzz ?? (m.hit ? 40 : [12, 40, 12])); if (m.hit) { (sfx as any)[m.snd ?? 'hit'](m.power ?? .5); flash() }
    if (m.say) say(m.say)
  }
  paint()
}
const say = (s: string) => { note = s; noteT = now(); paint(); setTimeout(paint, 1450) }
function flash() { root.classList.remove('flash'); void root.offsetWidth; root.classList.add('flash') }

function paint() {
  const on = link?.tv, waiting = !!tv && (tv.state === 'busy' || tv.state === 'on') && !on && !link?.gone, set = (big: string, sub = '', btn = '') => { if ($('big').textContent !== big) $('big').textContent = big; $('sub').textContent = sub; $('act').textContent = btn; $('act').hidden = !btn }
  const live = on && stage === 'play', col = live && cue.color || me.color, menu = live && cue.mode === 'menu', own = cue.key === 'left' || cue.key === 'hold', noting = (live || (on || waiting) && stage === 'practice') && note && now() - noteT < 1400; if (!menu || cue.key !== 'lobby') wearing = false
  root.style.setProperty('--me', col); root.dataset.stage = stage; root.dataset.mode = live ? cue.mode ?? 'swing' : ''
  $('name').innerHTML = me.name ? (menu && !own || !live ? `${esc(me.name)} <i>Change name</i>` : esc(cue.name ?? me.name)) : ''; ($('name') as HTMLButtonElement).disabled = live && (!menu || own)
  const offer = tv?.state === 'ready' && !on && !link?.gone; $('cast').hidden = !offer; $('or').hidden = !(offer || tv?.lost && !on); $('mini').hidden = offer || !on && !(waiting && tv!.state === 'on') /* the wrong TV can be stopped while it loads */ || live && !menu || !tv || tv.state === 'off' || tv.state === 'none'
  $('or').textContent = !offer ? 'To play on a TV with Google Cast, put this phone on the TV’s Wi-Fi'  : games > 1 ? `Or join in: ${games === 2 ? 'two' : games} games are on. Scan the sheet on the screen you want` : bad ? 'Or scan the sheet again: that link is not complete' : 'Or open this page on a computer or TV, then point your camera at the sheet it shows'
  $('hand').toggleAttribute('hidden', !on && (!waiting || stuck())); $('quit').hidden = !(live && cue.quit); $('quit').textContent = leaving ? 'Tap again to leave' : 'Leave game'
  if (offer) { const [b, t] = { '': ['Play on your TV', 'Tap the button, then pick the TV'], cancel: ['No TV picked', 'Tap the button to try again'], fail: ['The TV didn’t start', 'Check that it’s on and on this Wi-Fi, then try again'], ended: ['The TV has stopped', 'Tap the button to start the game again'], stop: ['Stopped', 'Tap the button to play on a TV again'], old: ['Try another TV', 'Tap the button, then pick one'] }[tv!.why]; set(b, t) }
  else if (waiting && tv!.why === 'old') set('This TV can’t run the game', 'It’s too old for it. Try another TV, or open this page on a computer', 'Stop casting')
  else if (waiting && stuck()) set('The TV is taking too long', VIA ? 'It may be slow, too old, or busy with another phone’s game. Keep waiting, or stop and pick it again' : 'It may be too old or slow for the game, or have no internet. Keep waiting, or stop and pick another', 'Stop casting')
  else if (waiting && here) set('Waiting for the TV', 'It lost the connection and should soon be back')
  else if (waiting && (stage === 'scan' || stage === 'find')) set('Joining the TV', 'The game is on it already')
  else if (waiting && stage === 'tap') set('Loading on the TV', 'It takes a moment. You can get your phone ready now', 'Tap to play')
  else if (waiting && stage === 'play') set('Loading on the TV', 'You’re ready. It takes a moment')
  else if (stage === 'scan') bad ? set('Scan the sheet again', 'That link is not complete') : set('Scan to play', 'Open this page on a computer or TV, then point your camera at the sheet it shows')
  else if (stage === 'find') games > 1 ? set(`${games === 2 ? 'Two' : games} games are on`, 'Scan the sheet on the screen you want') : set('No game yet', 'Open Fone Sports on the big screen')
  else if (link?.gone) set('Playing on another page', 'The game is open twice on this phone', 'Play here')
  else if (!on && !waiting) link?.up ? now() - since < 2500 ? set('Looking for the game') : set('Where’s the big screen?', 'Open Fone Sports there, then scan the sheet') : set('Reconnecting', 'Stay close, this fixes itself')
  else if (stage === 'tap') set('Your phone is the controller', '', 'Tap to play')
  else if (stage === 'nomotion') set('No motion from this phone', 'In Chrome, tap the icon left of the address, open Permissions and allow Motion sensors. Then try again.', 'Try again')
  else if (noting) set(note)
  else if (stage === 'practice') set(holding() ? 'Swing!' : 'Hold and swing', holding() ? 'One big one, like you mean it' : 'Thumb on the screen, tight grip, one good swing')
  else set(cue.big, cue.sub)
  const ch = live && !(noting && cue.mode !== 'menu') ? [...cue.choices ?? [], ...cue.key === 'lobby' && tv?.held ? [{ k: 'uncast', label: stopping ? 'Tap again to stop' : 'Stop casting', sub: 'Ends the game on the TV' }] : []] : [], html = ch.map(c => `<button data-c="${esc(c.k)}" class="${c.on ? 'on' : ''} ${c.k.replace(/\W.*/, '')}">${esc(c.label)}${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</button>`).join('')
  if (($('choices') as any)._h !== html) { ($('choices') as any)._h = html; $('choices').innerHTML = html } $('choices').hidden = !ch.length; edge()
  $('wear').hidden = !wearing; $('pad').hidden = wearing; if (wearing) wardrobe()
  $('foot').textContent = waiting && !here && (stage === 'practice' || stage === 'nomotion') && !stuck() && tv!.why !== 'old' ? 'The TV is still loading' : stage === 'tap' && keep && !home ? 'How you move and touch this phone is saved, with no names, to make the game better' : link && on && cue.stats ? `${link.direct ? 'Direct link' : 'Through server'}${link.rtt ? `, ${Math.max(1, Math.round(link.rtt / 2))} ms` : ''}` : ''
}

/** more buttons below: the last one showing fades, so people know to push it up */
function edge() { const c = $('choices'); c.classList.toggle('more', c.scrollHeight - c.clientHeight - c.scrollTop > 6) }

/* ---------- hat, hair and shirt: every choice shows you wearing it ---------- */
function wardrobe() {
  const e = $('wear') as any, html = `<div id="mirror">${portrait(fit, true)}</div><div id="racks">${ROWS.map((r, i) => i === 2 && !part(fit, 1) ? '' : `<h3>${r.name}</h3><div style="--n:${Math.max(6, r.n)}">${Array.from({ length: r.n }, (_, n) => { const on = part(fit, i) === n, no = i === 5 && taken.includes(n); return `<button data-r="${i}" data-n="${n}" aria-label="${r.labels?.[n] ?? `${r.name} ${n + 1}`}${no ? ', taken' : ''}" aria-pressed="${on}" ${no ? 'disabled' : ''} ${r.colors ? `style="--s:${r.colors[n]}"` : ''}>${r.colors ? '' : portrait(swap(fit, i, n))}</button>` }).join('')}</div>`).join('')}</div><button data-r="done">Done</button>`
  if (e._h === html) return; const y = document.getElementById('racks')?.scrollTop ?? 0; e._h = html; e.innerHTML = html; $('racks').scrollTop = y
}

/* ---------- keep the raw motion so the detector can be tuned from real arms ---------- */
const log = (...a: any[]) => { buf.push([Math.round(now()), ...a]) }
/** last: the page is going, so this has to get away without it */
function flush(last = false) {
  if (!link || !keep || !buf.length || link?.gone || stage === 'tap' || stage === 'find') { buf = []; return }
  if (!link.tv) { buf = buf.slice(-3000); return } // the server takes nothing for a room without a big screen; it waits for one
  const b = buf; buf = [] // what can't be sent waits for the next time, up to most of a minute
  fetch(`api/rec?room=${room}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: pid, off: Math.round(link.offset), rtt: +link.rtt.toFixed(1), direct: link.direct, d: b }), keepalive: last }).catch(() => { if (buf.length + b.length < 3000) buf = b.concat(buf) })
}
