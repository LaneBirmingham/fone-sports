/** The code phones scan to join a room, and the address where another screen can take the room over. */
import QRCode from 'qrcode'
import { SOFT } from './fx'
export async function coded(room: string) {
  const info = await fetch('api/info').then(r => r.json()).catch(() => ({})), url = new URL(info.url || document.baseURI), c = document.createElement('canvas'); url.search = `?j=${room}`; url.hash = ''; c.getContext('2d', SOFT)
  await QRCode.toCanvas(c, url.href, { width: 1024, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#2b1d14', light: '#fffdf6' } }); return { info, url, c, screen: `${url.host}${url.pathname}?room=${room}` }
}
