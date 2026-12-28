import '@fontsource/cabin/500.css'
import '@fontsource/cabin/700.css'
import '@fontsource/shrikhand/400.css'
import './style.css'
import './old'
// One page for both screens. The QR code carries ?j=CODE; a phone opened without it finds the room itself.
const q = new URLSearchParams(location.search), code = q.get('j')
const isPhone = q.get('as') !== 'tv' && !q.has('cast') && (!!code || q.get('as') === 'phone' || matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900 && /Android|iPhone/.test(navigator.userAgent) && !/TV/.test(navigator.userAgent))
const tv = () => import('./tv/tv').then(m => m.start())
if (isPhone) import('./phone/phone').then(m => m.start(code)); else if (q.has('cast')) import('./tv/cast').then(m => m.begin(tv)) /* a TV that a phone started */; else tv()
