// Starting the game on a TV from this phone with Google Cast. The TV loads our own page; all it gets from here is the room.
import { APP, NS, ROOM, script, type Note } from '../cast'

const FRESH = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'
/** the same test Google's script makes, so that it isn't loaded for nothing */
export const could = () => /Android/.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent) && 'presentation' in navigator

export class Caster {
  /** off: not from this browser. none: no TV found so far. ready: there is one to pick. busy: picked, and starting. on: it runs our page */
  state: 'off' | 'none' | 'ready' | 'busy' | 'on' = 'off'
  /** how the last go ended */ why: '' | 'cancel' | 'fail' | 'ended' | 'stop' | 'old' = ''
  /** when the TV was picked, or 0 */ from = 0
  private ctx: any; private room: () => string; private change: () => void; private met: (room: string) => void; private t0 = performance.now()
  /** room: the one to offer the TV. met: the one it is in */
  constructor(room: () => string, change: () => void, met: (room: string) => void) { this.room = room; this.change = change; this.met = met; void this.load() }
  /** long enough without a TV to say so */
  get lost() { return this.state === 'none' && performance.now() - this.t0 > 6000 }
  stop() { this.why = 'stop'; this.ctx?.endCurrentSession(true); this.sync() }
  private async load() {
    const w = window as any, ready = new Promise<boolean>(done => { w.__onGCastApiAvailable = done }); if (!await script(FRESH) || !await ready) return
    const F = w.cast.framework, C = F.CastContext.getInstance(), S = F.SessionState; this.ctx = C
    C.addEventListener(F.CastContextEventType.CAST_STATE_CHANGED, () => this.sync())
    C.addEventListener(F.CastContextEventType.SESSION_STATE_CHANGED, (e: any) => {
      if (e.sessionState === S.SESSION_STARTING) { this.why = ''; this.from = performance.now() }
      else if (e.sessionState === S.SESSION_START_FAILED) this.why = e.errorCode === 'cancel' ? 'cancel' : 'fail'
      else if (e.sessionState === S.SESSION_STARTED || e.sessionState === S.SESSION_RESUMED) { this.why = ''; this.from ||= performance.now(); this.tell(C.getCurrentSession()) }
      else if (e.sessionState === S.SESSION_ENDED && this.why !== 'stop' && this.why !== 'old') this.why = 'ended'
      this.sync()
    })
    // a page of ours that is still on the TV from before is joined again by itself; starting one always takes a tap
    C.setOptions({ receiverApplicationId: APP, autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED }); this.sync()
  }
  private sync() { const s = this.ctx?.getCastState(); this.state = s === 'CONNECTED' ? 'on' : s === 'CONNECTING' ? 'busy' : s === 'NOT_CONNECTED' ? 'ready' : 'none'; if (this.state !== 'on' && this.state !== 'busy') this.from = 0; this.change() }
  /** says it again until the TV answers: its page may still be loading */
  private tell(s: any) {
    let heard = false, tries = 0; s.addMessageListener(NS, (_: string, t: string) => { let m: Note; try { m = JSON.parse(t) } catch { return } heard = true; if (m.k === 'old') { this.why = 'old'; this.change() } else if (m.k === 'room' && ROOM.test(m.room)) this.met(m.room) })
    const ask = () => { if (heard || tries++ > 180 || this.ctx.getCurrentSession() !== s) return; Promise.resolve(s.sendMessage(NS, { k: 'room', room: this.room() })).catch(() => {}); setTimeout(ask, 1000) }; ask()
  }
}
