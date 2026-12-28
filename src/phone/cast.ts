// Starting the game on a TV from this phone with Google Cast. The TV loads our own page; all it gets from here is the room.
import { APP, NS, ROOM, VIA, script, type Note } from '../cast'

const FRESH = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'
/** the same test Google's script makes, so that it isn't loaded for nothing */
export const could = () => /Android/.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent) && 'presentation' in navigator

/** ?hold and ?fps on this page go along to the TV: see film() in tv/cast.ts and tv/readout.ts */
export const ALONG = ['hold', 'fps'].filter(k => new URLSearchParams(location.search).has(k)).map(k => '&' + k).join('')

/** which cast this phone sent to our page, and to which room, so that it finds the way back */
const sentTo = (id: string, room?: string) => { try { if (room) localStorage.setItem('fs-via', id + ' ' + room); const [i, r] = (localStorage.getItem('fs-via') ?? '').split(' '); return i === id && ROOM.test(r) ? r : '' } catch { return '' } }

export class Caster {
  /** off: not from this browser. none: no TV found so far. ready: there is one to pick. busy: picked, and starting. on: it runs our page */
  state: 'off' | 'none' | 'ready' | 'busy' | 'on' = 'off'
  /** how the last go ended */ why: '' | 'cancel' | 'fail' | 'ended' | 'stop' | 'old' = ''
  /** when the TV was picked */ from = 0
  private ctx: any; private room: () => string; private change: () => void; private met: (room: string) => void; private t0 = performance.now()
  /** by way of VIA the session may end while our page plays on, so what counts is whether the TV is in the room. sent: it has the address. over: the session has ended. came: it has been in the room; there: it is now */
  private sent = false; private over = false; private came = false; private there = false; private going = 0
  /** room: the one to offer the TV. met: the one it is in */
  constructor(room: () => string, change: () => void, met: (room: string) => void) { this.room = room; this.change = change; this.met = met; void this.load() }
  /** long enough without a TV to say so */
  get lost() { return this.state === 'none' && performance.now() - this.t0 > 6000 }
  /** whether stop() can end it on the TV too */
  get held() { return this.state === 'on' && !this.over }
  stop() { this.why = 'stop'; this.sent = false; this.ctx?.endCurrentSession(true); this.sync() }
  /** what the relay says. up: it can be reached. on: the TV is in the room */
  seen(up: boolean, on: boolean) { if (!VIA || !up) return; this.there = on; this.came ||= on; clearTimeout(this.going); if (this.sent && this.over && this.came && !on) this.going = setTimeout(() => { this.sent = false; this.why = 'ended'; this.sync() }, 6000) /* longer than its page takes to load again */ as any }
  private async load() {
    const w = window as any, ready = new Promise<boolean>(done => { w.__onGCastApiAvailable = done }); if (!await script(FRESH) || !await ready) return
    const F = w.cast.framework, C = F.CastContext.getInstance(), S = F.SessionState; this.ctx = C
    C.addEventListener(F.CastContextEventType.CAST_STATE_CHANGED, () => this.sync())
    C.addEventListener(F.CastContextEventType.SESSION_STATE_CHANGED, (e: any) => {
      if (e.sessionState === S.SESSION_STARTING) { this.why = ''; this.from = performance.now() }
      else if (e.sessionState === S.SESSION_START_FAILED) this.why = e.errorCode === 'cancel' ? 'cancel' : 'fail'
      else if (e.sessionState === S.SESSION_STARTED || e.sessionState === S.SESSION_RESUMED) { this.why = ''; if (e.sessionState === S.SESSION_RESUMED) this.from = performance.now(); const s = C.getCurrentSession(); if (VIA) this.lead(s); this.tell(s) }
      else if (e.sessionState === S.SESSION_ENDED && this.sent) { this.over = true; this.seen(true, this.there) }
      else if (e.sessionState === S.SESSION_ENDED && this.why !== 'stop' && this.why !== 'old') this.why = 'ended'
      this.sync()
    })
    // a page of ours that is still on the TV from before is joined again by itself; starting one always takes a tap
    C.setOptions({ receiverApplicationId: APP, autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED }); this.sync()
  }
  private sync() { const s = this.ctx?.getCastState(); this.state = s === 'CONNECTED' || this.sent && s !== 'CONNECTING' ? 'on' : s === 'CONNECTING' ? 'busy' : s === 'NOT_CONNECTED' ? 'ready' : 'none'; this.change() }
  /** sends DashCast to our page. A TV that this phone sent there before is still in the room it had then: another phone's may not be, and then it can only be stopped and started again. */
  private lead(s: any) {
    const id = s.getSessionId(), room = sentTo(id) || this.room(); this.sent = true; this.over = this.came = false; sentTo(id, room); this.met(room)
    const u = new URL(location.pathname, location.href); u.search = `?cast&room=${room}${ALONG}`; let tries = 0
    const go = () => { if (this.there || tries++ > 10 || this.ctx.getCurrentSession() !== s) return; Promise.resolve(s.sendMessage(VIA, { url: u.href, force: true, reload: false, reload_time: 0 })).catch(() => setTimeout(go, 1000)) }; go()
  }
  /** says it again until the TV answers: its page may still be loading */
  private tell(s: any) {
    let heard = false, tries = 0; s.addMessageListener(NS, (_: string, t: string) => { let m: Note; try { m = JSON.parse(t) } catch { return } heard = true; if (m.k === 'old') { this.why = 'old'; this.change() } else if (m.k === 'room' && ROOM.test(m.room)) { if (VIA) sentTo(s.getSessionId(), m.room); this.met(m.room) } })
    const ask = () => { if (heard || tries++ > 180 || this.ctx.getCurrentSession() !== s) return; Promise.resolve(s.sendMessage(NS, { k: 'room', room: this.room() })).catch(() => {}); setTimeout(ask, 1000) }; ask()
  }
}
