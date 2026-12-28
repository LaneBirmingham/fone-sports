// What a player looks like, as six digits: skin, hair, hair colour, hat, glasses, shirt. The phone picks it, the big screen dresses it.
export const SKIN = ['#f0c6a4', '#e2ab80', '#c98a5e', '#a9714a', '#8a5a3c', '#6b4329'], TINT = ['#1c1412', '#5a3a22', '#a55a2a', '#e2b04a', '#dcd8d0', '#d0568a']
export const SHIRT = ['#d9482b', '#1f7a9e', '#c9800c', '#5f8a2c', '#7a4fa8', '#c2437c', '#1d8374', '#3b4a68']
/** what goes with each shirt, and where: 0 only the edges, 1 a hoop, 2 two hoops, 3 the shoulders, 4 the sleeves. Two shirts of much the same colour never share a cut */
export const TRIM: [string, number][] = [['#fff3dc', 1], ['#fff3dc', 4], ['#6b3216', 2], ['#ffe08a', 3], ['#ffc94d', 1], ['#fff3dc', 4], ['#fff3dc', 2], ['#ff9d5c', 3]]
export const ROWS = [
  { name: 'Skin', n: SKIN.length, colors: SKIN }, { name: 'Hair', n: 5, labels: ['No hair', 'Short', 'Bun', 'Ponytail', 'Mullet'] }, { name: 'Hair colour', n: TINT.length, colors: TINT },
  { name: 'Hat', n: 5, labels: ['No hat', 'Bucket hat', 'Cap', 'Bush hat', 'Headband'] }, { name: 'Glasses', n: 3, labels: ['None', 'Sunnies', 'Glasses'] }, { name: 'Shirt', n: SHIRT.length, colors: SHIRT },
] as { name: string; n: number; colors?: string[]; labels?: string[] }[]
/** the first four through the gate, until they change it */
export const START = ['211110', '420001', '111202', '510413']
export const ok = (f: unknown): f is string => typeof f === 'string' && f.length === ROWS.length && ROWS.every((r, i) => +f[i] >= 0 && +f[i] < r.n)
export const part = (f: string, i: number) => +f[i], swap = (f: string, i: number, n: number) => f.slice(0, i) + n + f.slice(i + 1)

/** A little portrait, so every choice on the phone shows you wearing it. */
export function portrait(f: string, body = false) {
  const [s, h, t, hat, e, c] = [...f].map(Number), S = SKIN[s], T = TINT[t], C = SHIRT[c], back = h === 3 ? `<path d="M46 26c14 2 14 22 6 32-3-8-6-14-9-18z" fill="${T}"/>` : h === 4 ? `<path d="M13 28h38l3 27c-7-2-11-3-14-3H24c-3 0-7 1-14 3z" fill="${T}"/>` : ''
  const lidded = hat > 0 && hat < 4, hair = h ? `${h === 2 && !lidded ? `<circle cx="32" cy="9" r="7" fill="${T}"/>` : ''}<path d="${lidded ? 'M12 34q-1-7 1-13h38q2 6 1 13-2-5-5-8H17q-3 3-5 8z' : 'M12 33C10 14 20 9 32 9s22 5 20 24c-3-7-6-11-10-13-7 4-17 4-22 1-4 3-6 7-8 12z'}" fill="${T}"/>${h === 2 && lidded ? `<circle cx="51" cy="49" r="6" fill="${T}"/>` : ''}` : ''
  const lid = ['', '<path d="M18 21l3-13q11-5 22 0l3 13z" fill="#f1e4c3"/><path d="M17 17q15 5 30 0l3 5q-18 7-36 0z" fill="#d3c39c"/><path d="M14 20q18 7 36 0l6 8q-24 8-48 0z" fill="#f1e4c3"/>', '<path d="M12 25C11 10 22 6 32 6s21 4 20 19q-20-5-40 0z" fill="#1f6b43"/><path d="M14 23q18-5 36 0l3 6q-21-6-42 0z" fill="#e9b62c"/><circle cx="32" cy="6" r="2.200" fill="#e9b62c"/>', '<path d="M17 21C17 9 21 6 26 8q6 4 12 0c5-2 9 1 9 13z" fill="#a9774a"/><path d="M17 17q15 4 30 0v5q-15 4-30 0z" fill="#4a3020"/><path d="M3 19q8 5 29 5t29-5q-3 11-29 11T3 19z" fill="#a9774a"/>', '<path d="M12.500 21q19.500-6 39 0l.500 6q-20-6-40 0z" fill="#e4572e"/>'][hat]
  const eyes = `<ellipse cx="24" cy="36" rx="2.600" ry="3.600" fill="#2a1712"/><ellipse cx="40" cy="36" rx="2.600" ry="3.600" fill="#2a1712"/>`, specs = e === 1 ? '<path d="M15 32h34v3q-1 7-8 7-7 0-8-6h-2q-1 6-8 6-7 0-8-7z" fill="#17131a"/>' : e === 2 ? `${eyes}<g fill="none" stroke="#8a5f28" stroke-width="2"><circle cx="24" cy="36" r="7"/><circle cx="40" cy="36" r="7"/><path d="M31 35h2"/></g>` : eyes
  return `<svg viewBox="0 0 64 ${body ? 84 : 64}" aria-hidden="true">${back}${body ? `<path d="M10 84c0-17 8-23 22-23s22 6 22 23z" fill="${C}"/><path d="M26 54h12v8q-6 5-12 0z" fill="${S}"/>` : ''}<circle cx="11.500" cy="37" r="4" fill="${S}"/><circle cx="52.500" cy="37" r="4" fill="${S}"/><ellipse cx="32" cy="35" rx="20.500" ry="22" fill="${S}"/>${hair}${specs}<path d="M25 47q7 6 14 0" fill="none" stroke="#6e2a20" stroke-width="2.400" stroke-linecap="round"/>${lid}</svg>`
}
