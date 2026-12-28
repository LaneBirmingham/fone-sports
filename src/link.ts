// The connection between a phone and the TV. A WebSocket through the relay opens first and always works;
// a direct WebRTC channel takes over for input once it is up. Dropped motion is never resent.
export type Msg = Record<string, any>
export const now = () => performance.now()
// Different networks can still connect directly if each side can learn its own public address. It's the only outside service used.
const ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] }
const socketURL = (q: string) => { const u = new URL('api/ws?' + q, document.baseURI); u.protocol = u.protocol.replace('http', 'ws'); return u.href }

class Socket {
  ws?: WebSocket
  private tries = 0; private timer = 0; closed = false
  constructor(private query: string, private onMsg: (m: Msg) => void, private onState: (up: boolean) => void) {
    this.open()
    const wake = () => { if (!document.hidden && !this.closed && this.ws?.readyState !== 1) { this.tries = 0; this.retry(0) } }
    document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pageshow', wake)
  }
  private open() {
    const ws = this.ws = new WebSocket(socketURL(this.query))
    ws.onopen = () => { if (ws === this.ws) { this.tries = 0; this.onState(true) } }
    ws.onmessage = e => { if (ws === this.ws) this.onMsg(JSON.parse(e.data)) }
    ws.onclose = () => { if (ws !== this.ws) return; this.onState(false); if (!this.closed) this.retry(Math.min(3000, 200 * 2 ** this.tries++)) }
  }
  private retry(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => { const o = this.ws; this.ws = undefined; o?.close(); this.open() }, ms) as any }
  send(m: Msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)) }
  close() { this.closed = true; clearTimeout(this.timer); this.ws?.close() }
  reopen() { this.closed = false; this.tries = 0; this.retry(0) }
}

export class PhoneLink {
  private s: Socket; private pc?: RTCPeerConnection; private dc?: RTCDataChannel; private early: any[] = []; private retry = 0; private fails = 0; private heard = -1e9; private last: Record<string, number> = {}
  tv = false; up = false; rtt = 0; /** the game is open on another page of this phone, which has taken over */ gone = false
  /** TV clock minus this phone's clock, ms */
  offset = 0
  private pings: { rtt: number; off: number }[] = []
  constructor(room: string, id: string, private onMsg: (m: Msg) => void, /** met: a big screen has just turned up, and needs telling who this is */ private onState: (met?: boolean) => void) {
    this.s = new Socket(`room=${room}&id=${id}`, m => this.recv(m), up => { this.up = up; if (!up) this.tv = false; onState() })
    setInterval(() => { if (!this.tv || document.hidden) return; const m = { k: 'ping', t: now() }; if (this.open) this.dc!.send(JSON.stringify(m)); if (!this.direct) this.s.send(m) }, 500)
    // on another network a direct link may work where it didn't, and one that did is gone: ask again now, not in a minute
    const moved = () => { this.fails = 0; clearTimeout(this.retry); this.retry = setTimeout(() => { if (this.tv && !this.direct) this.connect() }, 2500) as any }, net = (navigator as any).connection; let type = net?.type
    addEventListener('online', moved); net?.addEventListener?.('change', () => { if (net.type !== type) { type = net.type; moved() } }) // it also changes with every guess at the speed
  }
  private get open() { return this.dc?.readyState === 'open' }
  /** A dead link stays open for half a minute before the browser gives up on it, so it only counts while the big screen answers. */
  get direct() { return this.open && now() - this.heard < 2000 }
  /** input: lowest delay, may be lost */
  fast(m: Msg) { if (this.direct) this.dc!.send(JSON.stringify(m)); else this.s.send(m) }
  /** must arrive: goes both ways, the TV drops the repeat */
  sure(m: Msg) { if (this.open) this.dc!.send(JSON.stringify(m)); this.s.send(m) }
  slow(m: Msg) { this.s.send(m) }
  close() { this.s.close(); this.pc?.close() }
  /** play on this page after all */
  back() { if (this.gone) { this.gone = false; this.s.reopen() } }

  private recv(m: Msg) {
    if (m.sys === 'replaced') { this.gone = true; this.tv = false; this.drop(); this.s.close(); this.onState(); return }
    if (m.sys === 'tv') { this.tv = m.on; this.pings = []; this.fails = 0; this.last = {}; if (m.on) this.connect(); else this.drop(); this.onState(m.on); return }
    if (m.sdp) { this.answer(m.sdp, m.gen); return }
    if (m.ice) { if (m.gen === this.gen) this.early ? this.early.push(m.ice) : this.pc?.addIceCandidate(m.ice).catch(() => {}); return }
    if (m.k === 'pong') {
      const t = now(), rtt = t - m.t
      this.pings.push({ rtt, off: m.T - (m.t + t) / 2 }); if (this.pings.length > 12) this.pings.shift()
      const b = this.pings.reduce((a, c) => c.rtt < a.rtt ? c : a); this.offset = b.off; this.rtt = rtt
      return
    }
    if (m.i && m.k !== 'res') { if (m.i <= (this.last[m.k] ?? 0)) return; this.last[m.k] = m.i } // the copy by the other route, or something since replaced. Results are each worth having, and told apart by their id.
    this.onMsg(m)
  }
  private gen = 0
  private drop() { clearTimeout(this.retry); this.pc?.close(); this.pc = this.dc = undefined }
  private async connect() {
    this.drop()
    if (!window.RTCPeerConnection) return
    const gen = ++this.gen, pc = this.pc = new RTCPeerConnection(ICE), dc = this.dc = pc.createDataChannel('i', { ordered: false, maxRetransmits: 0 })
    this.early = []
    pc.onicecandidate = e => { if (e.candidate) this.s.send({ ice: e.candidate.toJSON(), gen }) }
    dc.onopen = () => { clearTimeout(this.retry); this.pings = []; this.fails = 0; this.heard = now(); this.onState() }
    dc.onmessage = e => { this.heard = now(); this.recv(JSON.parse(e.data)) }
    // Try again after a drop, but quietly: play carries on through the relay meanwhile. Some networks never let a direct link through, so ask less and less often.
    const again = () => { if (gen !== this.gen) return; this.drop(); this.onState(); this.retry = setTimeout(() => { if (this.tv && gen === this.gen) { this.fails++; this.connect() } }, Math.min(60000, 6000 * 2 ** this.fails)) as any }
    this.retry = setTimeout(again, 30000) as any // no answer at all
    dc.onclose = again
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') again() }
    await pc.setLocalDescription()
    this.s.send({ sdp: pc.localDescription!.toJSON(), gen })
  }
  private async answer(sdp: any, gen: number) {
    if (gen !== this.gen || !this.pc) return
    await this.pc.setRemoteDescription(sdp)
    const q = this.early; this.early = undefined as any; q?.forEach(c => this.pc?.addIceCandidate(c).catch(() => {}))
  }
}

type Peer = { pc?: RTCPeerConnection; dc?: RTCDataChannel; gen: number; early?: any[] }
export class TvLink {
  private s: Socket; private peers = new Map<string, Peer>(); private n = 0
  up = false
  constructor(room: string, private on: { msg: (id: string, m: Msg) => void; join: (id: string) => void; leave: (id: string) => void; state: () => void; replaced: () => void }) {
    this.s = new Socket(`room=${room}&role=tv`, m => this.recv(m), up => { this.up = up; on.state() })
  }
  direct(id: string) { return this.peers.get(id)?.dc?.readyState === 'open' }
  /** goes both ways, numbered so that the phone takes it once */
  send(id: string, m: Msg) { const p = this.peers.get(id), x = { ...m, i: ++this.n }; if (p?.dc?.readyState === 'open') p.dc.send(JSON.stringify(x)); this.s.send({ ...x, to: id }) }
  /** Closing one phone's direct link by hand, to try the relay path. */
  cut(id: string) { this.peers.get(id)?.pc?.close() }

  private recv(m: Msg) {
    if (m.sys === 'replaced') { this.s.close(); this.on.replaced(); return }
    const id = m.from as string
    if (m.sys === 'join') { this.on.join(id); return }
    if (m.sys === 'leave') { this.on.leave(id); return }
    if (m.sdp) { this.offer(id, m); return }
    if (m.ice) { const p = this.peers.get(id); if (p && p.gen === m.gen) p.early ? p.early.push(m.ice) : p.pc?.addIceCandidate(m.ice).catch(() => {}); return }
    this.take(id, m)
  }
  /** a ping is answered the way it came, so a phone can tell which way works */
  private take(id: string, m: Msg, dc?: RTCDataChannel) { if (m.k === 'ping') { const a = { k: 'pong', t: m.t, T: now() }; if (!dc) this.s.send({ ...a, to: id }); else if (dc.readyState === 'open') dc.send(JSON.stringify(a)) } else this.on.msg(id, m) }
  private async offer(id: string, m: Msg) {
    this.peers.get(id)?.pc?.close()
    const pc = new RTCPeerConnection(ICE), p: Peer = { pc, gen: m.gen, early: [] }; this.peers.set(id, p)
    pc.onicecandidate = e => { if (e.candidate) this.s.send({ to: id, ice: e.candidate.toJSON(), gen: m.gen }) }
    pc.ondatachannel = e => { p.dc = e.channel; e.channel.onmessage = x => this.take(id, JSON.parse(x.data), e.channel); e.channel.onopen = e.channel.onclose = () => this.on.state(); this.on.state() }
    await pc.setRemoteDescription(m.sdp); await pc.setLocalDescription()
    this.s.send({ to: id, sdp: pc.localDescription!.toJSON(), gen: m.gen })
    const q = p.early; p.early = undefined; q?.forEach(c => pc.addIceCandidate(c).catch(() => {}))
  }
}
