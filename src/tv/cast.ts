// The big screen as a phone starts it with Google Cast: this page opened as ?cast, on a TV with no mouse, no keyboard and nobody to press anything.
import { APP, NS, ROOM, newRoom, script, type Note } from '../cast'

const LEAVE = 300_000 /* nobody there: give the TV back */, STILL = 120_000 /* a picture that doesn't change is dimmed and moved, so it can't burn in */
let ctx: any, room = '', old = false, give: ((room: string) => void) | null = null, handing: Promise<string>, seen = performance.now(), busy = seen, were = 0, gone = false

/** go: loads the game and starts it */
export async function begin(go: () => Promise<void>) {
  // Nothing may stay on the TV, whoever asks for it: records and settings last as long as this page.
  const m = new Map<string, string>(); try { Object.defineProperty(window, 'localStorage', { value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size } } }) } catch {}
  board('Starting the game'); if (new URLSearchParams(location.search).has('hold')) film(); handing = new Promise(done => { give = done; void google().catch(() => false).then(ok => setTimeout(() => done(''), ok ? 12000 : 0)) })
  if (!document.createElement('canvas').getContext('webgl2')) return tooOld()
  await go().catch(tooOld)
}
const board = (line: string, more = '') => { document.body.className = 'tv cast'; document.body.innerHTML = `<div id="board"><h1>Fone Sports</h1><p>${line}</p><small>${more}</small></div>` }
/** It says so, and shows the way on: a computer that opens the address takes the room over, with every phone in it. */
async function tooOld() {
  old = true; board('This TV can’t run the game', 'Try another TV, or open the page on a computer'); tell({ k: 'old' }); setTimeout(leave, 180_000); setTimeout(() => document.body.classList.add('dim'), STILL)
  try { const asked = new URLSearchParams(location.search).get('room')?.toUpperCase() || await handed(), r = ROOM.test(asked) ? asked : newRoom(), { coded } = await import('./code'), { c, screen } = await coded(r), b = document.getElementById('board')!; c.className = 'code'; document.body.classList.add('old'); b.insertBefore(c, b.lastElementChild); b.lastElementChild!.innerHTML = `Try another TV, or open this on a computer:<br><b></b><br>Phones join with the code`; b.querySelector('small b')!.textContent = screen } catch {}
}
const tell = (m: Note, to?: string) => { try { ctx?.sendCustomMessage(NS, to, m) } catch {} }

async function google() {
  if (!APP || !await script('https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js')) return false
  const F = (window as any).cast?.framework; if (!F) return false; ctx = F.CastReceiverContext.getInstance(); ctx.setLoggerLevel(F.LoggerLevel.NONE)
  ctx.addCustomMessageListener(NS, (e: any) => { const r = e.data?.k === 'room' && e.data.room; if (typeof r !== 'string' || !ROOM.test(r)) return; if (old) { tell({ k: 'old' }, e.senderId); give?.(r) } else if (room) tell({ k: 'room', room }, e.senderId); else give?.(r) })
  ctx.setLastSenderDisconnectedHandler?.(() => {}) // without this it closes when the phone that started it goes, whoever else is playing
  ctx.start({ disableIdleTimeout: true, skipPlayersLoad: true, statusText: 'Fone Sports', customNamespaces: { [NS]: F.system.MessageType.JSON } })
  return true
}
/** the room a phone sent, or nothing when none did */
export const handed = () => handing
/** the game is in this room now, and any phone that casts here gets to hear it */
export function running(r: string) { room = r; tell({ k: 'room', room }) }

/** twice a second. phones: how many are connected. stirred: when anyone last did anything. still: the picture is one that stands */
export function tend(t: number, phones: number, stirred: number, still: boolean) {
  if (phones) seen = t; if (phones > were || !still) busy = t; were = phones; document.body.classList.toggle('dim', t - Math.max(stirred, busy) > STILL); if (t - seen > LEAVE) leave()
}
function leave() { if (gone) return; gone = true; try { ctx?.stop() } catch {} setTimeout(() => window.close(), 1000) /* where Google's script isn't connected, this is what may still end it */ }
/** another screen has this room. Nobody can press anything here, so it goes, and if it can't, it starts a room of its own. */
export function moved() { setTimeout(() => { leave(); setTimeout(() => { try { sessionStorage.removeItem('fs-room') } catch {} const u = new URL(location.href); u.searchParams.delete('room'); location.replace(u) }, 3000) }, 7000) }

/** ?cast&hold: some devices go back to their photos after ten minutes unless a film is playing. It has no sound track at all, because a silent one can upset the TV's sound. */
function film() { const v = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.src = FILM; v.id = 'film'; document.documentElement.append(v); void v.play().catch(() => {}) }
const FILM = 'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAPIEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggE0TbuMU6uEHFO7a1OsggOy7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjMuMTYuMTAwV0GNTGF2ZjYzLjE2LjEwMESJiECvQAAAAAAAFlSua9euAQAAAAAAAE7XgQFzxYiycAR44Y2AzpyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhAvrwgDgkLCBQLqBQJqBAlWwhFW5gQFV7oEA7AEAAAAAAAACAAASVMNn/HNzoGPAgGfImkWjh0VOQ09ERVJEh41MYXZmNjMuMTYuMTAwc3PWY8CLY8WIsnAEeOGNgM5nyKFFo4dFTkNPREVSRIeUTGF2YzYzLjI0LjEwMCBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjA0LjAwMDAwMDAwMAAfQ7Z1QffngQCjqoEAAIDwAgCdASpAAEAAAEcIhYWIhYSIAgIABnA8QmAKsiD3MAD+/6tQgKOWgQDIANEBAAEQEAAYABhYL/QACI6AAKOWgQGQANEBAAEQEAAYABhYL/QACI6AAKOWgQJYANEBAAEQEAAYABhYL/QACI6AAKOWgQMgANEBAAEQEAAYABhYL/QACI6AAKOWgQPoANEBAAEQEAAYABhYL/QACI6AAKOWgQSwANEBAAEQEAAYABhYL/QACI6AAKOWgQV4ANEBAAEQEBRgAGFgv9AAIjoAAKOWgQZAANEBAAEQEAAYABhYL/QACI6AAKOWgQcIANEBAAEQEAAYABhYL/QACI6AAKOWgQfQANEBAAEQEAAYABhYL/QACI6AAKOWgQiYANEBAAEQEAAYABhYL/QACI6AAKOWgQlgANEBAAEQEAAYABhYL/QACI6AAKOWgQooANEBAAEQEAAYABhYL/QACI6AAKOWgQrwANEBAAEQEAAYABhYL/QACI6AAKOWgQu4ANEBAAEQEAAYABhYL/QACI6AAKOWgQyAANEBAAEQEAAYABhYL/QACI6AAKOWgQ1IANEBAAEQEAAYABhYL/QACI6AAKOWgQ4QANEBAAEQEBRgAGFgv9AAIjoAAKOWgQ7YANEBAAEQEAAYABhYL/QACI6AABxTu2uRu4+zgQC3iveBAfGCAbXwgQM='
