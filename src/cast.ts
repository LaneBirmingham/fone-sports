// What the two ends of Google Cast share. Without an app ID nothing of Google's is ever loaded and nobody sees a Cast button.
/** VITE_CAST_APP_ID when the page is built, for example from a .env file, which git ignores */
export const APP: string = import.meta.env.VITE_CAST_APP_ID ?? ''
export const NS = 'urn:x-cast:fone-sports', ROOM = /^[A-Z]{4}$/
export const newRoom = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => 'BCDFGHJKLMNPQRSTVWXZ'[b % 20]).join('')
/** phone to TV: k 'room', the room to open. TV to phone: k 'room', the room it is in, which may be one from before; or k 'old', it can't run the game */
export type Note = { k: 'room'; room: string } | { k: 'old' }
export const script = (src: string) => new Promise<boolean>(done => { const s = document.createElement('script'); s.src = src; s.onload = () => done(true); s.onerror = () => done(false); document.head.append(s) })
