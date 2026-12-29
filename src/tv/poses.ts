// Every pose in the game. Faces +z, x is their left. Written for the bending rig: hips and shoulders turn separately.
import { P, clip, mix, tweak, KEYS, type Pose } from './motion'
import { lerp, clamp, ease, type P3 } from './build'
export const POSE = {
  stand: P([.02, .72, 0], [0, 1.12, 0], [0, 1.55, .03], [-.44, 1.06, .36], [.31, .76, .12], [-.17, 0, .06], [.19, 0, -.04], [0, 1, 0], [.04, -.12, .03]),
  rest: P([.03, .725, 0], [.01, 1.13, 0], [0, 1.555, .03], [-.31, .72, .1], [.32, .74, .08], [-.16, 0, .05], [.18, 0, -.03], [0, 1, .2], [.05, -.04, .03]),
  hips: P([.07, .72, 0], [.035, 1.12, .01], [.01, 1.55, .04], [-.27, .8, .06], [.31, .79, .05], [-.21, 0, .06], [.17, 0, 0], [0, 1, 0], [-.12, .08, -.06], [0, 0, .05]),
  cheer: P([0, .74, 0], [0, 1.16, -.02], [0, 1.6, 0], [-.42, 1.84, .06], [.42, 1.86, .06], [-.17, 0, .02], [.17, 0, 0], [0, 1, 0], [0, 0, 0], [0, -.15, 0]),
  sad: P([0, .68, -.05], [0, 1.04, .1], [0, 1.4, .25], [-.2, 1.6, .3], [.2, 1.6, .3], [-.16, 0, .04], [.17, 0, 0], [0, 1, 0], [0, 0, 0], [0, .35, 0]),
  slump: P([.03, .7, -.03], [.02, 1.06, .07], [.02, 1.43, .2], [-.27, .62, .16], [.29, .63, .14], [-.16, 0, .04], [.18, 0, 0], [-.2, -.7, .5], [0, .05, .05], [0, .5, .05]),
  phone: P([.05, .72, 0], [.02, 1.12, 0], [-.02, 1.55, .04], [-.3, 1.36, .36], [.31, .76, .1], [-.19, 0, .06], [.18, 0, -.03], [0, 1, 0], [.05, -.2, .04]),
  // tennis
  ready: P([0, .6, -.07], [0, .98, .1], [0, 1.38, .2], [-.24, .92, .46], [.16, .95, .46], [-.3, 0, .02], [.3, 0, .02], [.3, .8, .45], [0, 0, 0]),
  back: P([-.06, .62, -.02], [-.07, 1.02, .02], [0, 1.41, .1], [-.62, 1.14, -.4], [.26, 1.18, .42], [-.34, 0, -.16], [.26, 0, .2], [-.45, .85, -.55], [-.5, -1.05, -.05], [.5, 0, 0]),
  hit: P([.05, .62, .06], [.0, 1.03, .1], [.04, 1.42, .16], [-.5, 1.0, .46], [.38, 1.14, .04], [-.3, 0, -.22], [.32, 0, .34], [-.95, .1, .3], [.35, .35, -.08], [-.1, 0, 0]),
  thru: P([.1, .67, .08], [.07, 1.09, .13], [.05, 1.49, .19], [.42, 1.46, .2], [.4, 1.02, -.12], [-.24, .05, -.26], [.32, 0, .34], [.3, .6, -.72], [.7, 1.15, .1], [-.55, 0, 0]),
  toss: P([.02, .66, 0], [.02, 1.08, -.03], [.03, 1.48, .02], [-.42, 1.4, -.34], [.2, 1.86, .3], [-.22, 0, -.2], [.2, 0, .2], [-.2, .9, -.4], [-.3, -.6, -.3], [0, -.45, 0]),
  smash: P([.02, .74, .08], [.02, 1.17, .1], [.05, 1.58, .12], [-.2, 1.88, .28], [.32, 1.1, .18], [-.18, .06, -.26], [.2, 0, .26], [0, 1, .2], [.2, .4, .22], [0, -.2, 0]),
  served: P([.05, .64, .12], [.05, 1.02, .26], [.06, 1.39, .38], [.3, .78, .42], [.3, .9, .02], [-.2, .12, -.38], [.2, 0, .32], [.5, -.7, .3], [.5, .9, 0], [-.3, .1, 0]),
  // batting, side on: the bowler is to their left
  guard: P([0, .645, -.05], [.0, 1.03, .1], [.04, 1.43, .2], [-.05, .82, .37], [0, .9, .36], [-.22, 0, .02], [.24, 0, .02], [-.1, -1, .16], [.1, .16, .12]),
  lift: P([-.07, .635, -.06], [-.05, 1.02, .09], [.03, 1.42, .2], [-.37, 1.13, .33], [-.26, 1.15, .37], [-.24, 0, .02], [.29, 0, .03], [-.42, .9, -.08], [-.15, -.42, .2]),
  coil: P([-.13, .61, -.05], [-.1, .99, .08], [.04, 1.42, .19], [-.46, 1.23, .21], [-.35, 1.23, .27], [-.24, 0, .02], [.4, .0, .06], [-.3, .92, -.3], [-.3, -.72, .24]),
  drive: P([.12, .59, .06], [.09, .97, .16], [.1, 1.37, .27], [.05, .98, .47], [.12, 1.05, .45], [-.25, .0, .0], [.42, 0, .12], [-.12, -.86, .46], [.25, .35, .12], [0, .1, 0]),
  through: P([.15, .61, .07], [.13, 1.01, .15], [.13, 1.41, .25], [.4, 1.16, .5], [.4, 1.23, .45], [-.24, .03, -.02], [.42, 0, .12], [.75, .35, .5], [.6, .8, -.02], [-.1, .05, 0]),
  finish: P([.16, .65, .05], [.15, 1.06, .1], [.13, 1.47, .19], [.5, 1.4, .1], [.47, 1.44, .14], [-.2, .06, -.05], [.42, 0, .12], [-.1, .55, -.8], [.8, 1.2, -.1], [-.35, -.05, 0]),
  onedrive: P([.14, .63, .08], [.16, 1.03, .18], [.12, 1.47, .22], [.44, 1.55, .5], [.4, 1.57, .52], [-.22, .05, 0], [.42, 0, .12], [.12, .98, .15], [.4, .5, -.05], [0, -.05, 0]),
  lean: P([.05, .7, -.02], [.02, 1.1, .03], [.02, 1.53, .1], [-.02, .84, .32], [.27, .8, .12], [-.2, 0, .04], [.22, 0, .02], [0, -1, .15], [.1, .05, .05]),
  salute: P([.03, .73, 0], [.02, 1.14, -.01], [.02, 1.57, .02], [-.4, 1.8, .16], [.31, .82, .08], [-.17, 0, .04], [.18, 0, 0], [-.12, 1, .1], [0, -.1, -.12], [0, -.15, 0]),
  /** down low at the end of a run, bat out in front along the ground */ slide: P([-.02, .56, -.02], [-.04, .9, .22], [-.02, 1.27, .4], [-.24, .5, .62], [.36, .8, .02], [-.2, 0, -.3], [.18, 0, .3], [-.05, -.42, .9], [.1, .35, .06], [0, -.2, 0]),
  // fielding
  crouch: P([0, .52, -.16], [0, .85, .12], [0, 1.22, .3], [-.24, .56, .38], [.24, .56, .38], [-.29, 0, 0], [.29, 0, 0]),
  reach: P([0, .72, 0], [0, 1.14, -.02], [0, 1.55, -.03], [-.1, 1.7, .3], [.1, 1.72, .3], [-.19, 0, -.06], [.19, 0, .06], [0, 1, 0], [0, 0, 0], [0, -.35, 0]),
  take: P([0, .64, -.05], [0, 1.04, -.03], [0, 1.44, .02], [-.07, 1.3, .3], [.07, 1.32, .3], [-.2, 0, -.06], [.2, 0, .06], [0, 1, 0], [0, 0, 0], [0, .1, 0]),
  scoop: P([-.02, .4, -.14], [0, .66, .2], [0, .98, .42], [-.08, .13, .46], [.1, .15, .46], [-.24, 0, -.14], [.25, 0, .18], [0, 1, 0], [0, .1, 0], [0, .3, 0]),
  cock: P([-.06, .67, -.06], [-.07, 1.08, -.06], [-.02, 1.48, 0], [-.52, 1.42, -.32], [.44, 1.3, .36], [-.22, 0, -.18], [.24, .12, .24], [0, 1, 0], [-.6, -1.1, -.2], [.9, 0, 0]),
  throw: P([.05, .65, .09], [.05, 1.05, .16], [.06, 1.44, .26], [-.16, 1.55, .56], [.28, .92, .02], [-.2, .03, -.24], [.22, 0, .34], [0, 1, 0], [.35, .55, .22], [-.4, 0, 0]),
  thrown: P([.08, .6, .16], [.08, .94, .32], [.09, 1.28, .5], [.2, .66, .5], [.3, .86, -.14], [-.2, .16, -.34], [.22, 0, .34], [0, 1, 0], [.6, 1.1, .05], [-.7, -.1, 0]),
  // bowling a cricket ball: gather, back foot, front foot, over the top, across the body
  gather: P([0, .82, 0], [0, 1.23, -.02], [0, 1.65, .02], [-.12, 1.3, .3], [.14, 1.5, .34], [-.12, .3, -.14], [.12, .24, .26], [0, 1, 0], [-.6, -.8, 0], [.8, 0, 0]),
  load: P([-.02, .68, -.1], [-.03, 1.1, -.14], [.02, 1.51, -.08], [-.3, .84, -.42], [.18, 1.84, .3], [-.12, 0, -.08], [.14, .34, .42], [0, 1, 0], [-.8, -1.25, -.28], [1.1, -.1, .1]),
  over: P([.02, .76, .05], [-.01, 1.21, .1], [.2, 1.62, .14], [-.3, 1.94, .2], [.3, 1.0, .22], [-.14, .02, -.42], [.12, 0, .36], [0, 1, 0], [.05, .12, .22], [0, .05, .1]),
  follow: P([.04, .62, .14], [.05, .97, .31], [.07, 1.33, .49], [.26, .52, .46], [.26, 1.08, -.34], [-.1, .28, -.3], [.12, 0, .3], [0, 1, 0], [.5, 1.05, .1], [-.7, -.25, 0]),
  // tenpin
  hold: P([0, .7, -.02], [0, 1.1, -.02], [0, 1.51, .06], [-.13, 1.0, .36], [.1, .98, .37], [-.14, 0, .02], [.15, 0, -.04], [0, 1, 0], [0, -.06, 0], [0, .1, 0]),
  push: P([0, .68, .04], [0, 1.07, .06], [0, 1.47, .15], [-.17, .86, .52], [.12, .92, .48], [-.14, 0, -.12], [.15, 0, .18], [0, 1, 0], [0, .05, 0], [0, .1, 0]),
  swingBack: P([.03, .6, .02], [.02, .95, .2], [.05, 1.32, .36], [-.32, .9, -.6], [.5, 1.02, .26], [-.15, 0, .26], [.17, .03, -.24], [0, 1, 0], [-.2, -.5, -.12], [.4, -.1, 0]),
  bowl: P([.05, .5, .02], [.02, .83, .26], [.05, 1.18, .46], [-.23, .3, .5], [.56, .92, -.02], [.2, .05, -.66], [.1, 0, .32], [0, 1, 0], [.1, .12, .12], [0, -.15, 0]),
  bowled: P([.05, .53, .04], [.03, .9, .22], [.05, 1.28, .37], [-.44, 1.34, .62], [.58, 1.0, -.1], [.26, .07, -.64], [.1, 0, .32], [0, 1, 0], [.25, .4, .08], [0, -.12, 0]),
  watch: P([.05, .68, .03], [.03, 1.08, .09], [.03, 1.49, .19], [-.26, .84, .2], [.32, .86, .16], [-.13, .02, -.2], [.14, 0, .24], [0, 1, 0], [.05, .1, .05], [0, .05, 0]),
}
/* ---------- golf: side on, the target is to their left and the ball in front ---------- */
const G0 = P([0, .655, -.09], [0, 1.02, .1], [.0, 1.41, .21], [-.02, .77, .4], [.02, .86, .37], [-.2, 0, .02], [.21, 0, .02], [.02, -.83, .56], [.02, .03, .07], [0, .1, 0])
const GOLF = {
  half: tweak(G0, { hip: [-.03, 0, 0], chest: [-.03, 0, 0], hr: [-.42, .22, -.12], hl: [-.36, .2, -.1], tw: [-.25, -.62, .02] }), top: tweak(G0, { hip: [-.05, .01, 0], chest: [-.05, .02, 0], head: [-.02, 0, 0], hr: [-.34, .66, -.36], hl: [-.24, .66, -.28], fl: [0, .02, 0], tw: [-.42, -1.12, .04] }),
  hit: tweak(G0, { hip: [.06, .01, .02], chest: [.03, .01, 0], hr: [.03, .0, 0], hl: [.03, 0, 0], tw: [.3, .08, .06] }), away: tweak(G0, { hip: [.1, .03, .03], chest: [.07, .03, 0], head: [.03, .02, 0], hr: [.42, .2, -.02], hl: [.42, .22, -.02], fr: [.02, .04, .02], tw: [.62, .62, .0], hd: [-.2, 0, 0] }), finish: tweak(G0, { hip: [.15, .06, .06], chest: [.13, .09, -.06], head: [.1, .13, -.09], hr: [.3, .76, -.3], hl: [.36, .74, -.36], fr: [.06, .09, .05], tw: [.95, 1.3, -.02], hd: [-.5, -.15, 0] }),
}
GOLF.half.rk = [-.97, .08, .22]; GOLF.top.rk = [.08, .5, -.86] /* back towards the camera, then up behind the shoulder: never across the face */; GOLF.hit.rk = [.06, -.83, .55]; GOLF.away.rk = [.95, -.02, .25]; GOLF.finish.rk = [-.5, .42, -.76]
export const ADDRESS = G0
const PUTT = { back: tweak(G0, { hr: [-.2, .03, .0], hl: [-.19, .03, 0], tw: [-.02, -.24, -.06] }), thru: tweak(G0, { hr: [.3, .08, 0], hl: [.29, .08, 0], tw: [.06, .34, .08], hd: [-.1, 0, 0] }) }; PUTT.back.rk = [-.36, -.8, .5]; PUTT.thru.rk = [.62, -.64, .45]
/** how far back the club is, 0 to 1 */
export const golfBack = (k: number, putt: boolean): Pose => putt ? mix(G0, PUTT.back, k) : clip([[0, G0], [45, GOLF.half], [100, GOLF.top]], clamp(k, 0, 1) * 100)
/** u is ms from the club meeting the ball. A soft one stops short of the full finish. */
export function golfThru(u: number, power: number, putt: boolean): Pose {
  if (putt) { const e = mix(G0, PUTT.thru, clamp(.5 + power * .8, 0, 1.1)); return clip([[-1, G0], [0, mix(G0, e, .1)], [260, e], [520, tweak(e, { hr: [-.02, -.02, 0], hl: [-.02, -.02, 0], head: [.01, .02, -.01] })], [1000, tweak(e, { hip: [.02, .03, 0], chest: [.03, .05, -.02], head: [.05, .08, -.04], hr: [-.05, -.03, .02], hl: [-.05, -.03, .02] })], [1500, tweak(POSE.lean, {})]], u) }
  const k = clamp(power * 1.25, .25, 1), end = mix(GOLF.away, GOLF.finish, clamp((k - .3) / .6, 0, 1)); return clip([[-1, GOLF.hit], [0, GOLF.hit], [95, mix(GOLF.hit, GOLF.away, .55 + k * .45)], [270, end], [440, tweak(end, { hip: [.01, .02, 0], chest: [.01, .03, -.01], head: [.02, .04, -.03], hr: [-.01, .04, -.02], hl: [-.01, .04, -.02] })], [1000, tweak(end, { hip: [.02, .05, .01], chest: [.03, .08, -.03], head: [.05, .12, -.07], hr: [0, -.06, .03], hl: [0, -.06, .03], hd: [-.06, .1, 0] })], [1500, tweak(end, { hip: [.02, .06, .01], chest: [.02, .09, -.04], head: [.04, .13, -.08], hr: [-.02, -.16, .05], hl: [-.02, -.16, .05], hd: [-.06, .1, 0] })]], u)
}
/** the old smooth-step walk through keys, kept for slow idle changes */
export function seq(keys: [number, Pose][], s: number): Pose { let i = 0; while (i < keys.length - 2 && s > keys[i + 1][0]) i++; const [a, p] = keys[i], [b, q] = keys[i + 1]; return mix(p, q, ease((s - a) / (b - a))) }
/** Standing around: weight drifts from one leg to the other, shoulders lag behind the hips. */
export function bob(base: Pose, t: number, amt = .015, ms = 130): Pose {
  const p = mix(base, base, 0), w = Math.sin(t / 1300), b = Math.sin(t / ms / 2.2) * amt * .8; p.hip[0] += w * .022; p.chest[0] += w * .012; p.head[0] += Math.sin(t / 1300 - .5) * .012; p.tw[0] += w * .05; p.tw[2] += w * .02; p.hd[2] += Math.sin(t / 1700) * .03
  p.hip[1] += b; p.chest[1] += b * 1.2; p.head[1] += b * 1.2; p.hr[1] += b * 1.6; p.hl[1] += b * 1.6; return p }
/** Up and down for joy: dip, spring, hang, land and give. */
export function jump(base: Pose, t: number): Pose {
  const c = 800, k = (t % c + c) % c / c, A = .3, L = .72, air = k > A && k < L ? (k - A) / (L - A) : -1, y = air >= 0 ? .9 * air * (1 - air) : 0, dip = air >= 0 ? 0 : k <= A ? ease(k / .2) * (k > .2 ? 1 - ease((k - .2) / (A - .2)) : 1) : Math.sin(Math.min(1, (k - L) / .2) * Math.PI) * .75
  const p = mix(base, base, 0), d = dip * .12, up = air >= 0 ? Math.sin(air * Math.PI) : 0; for (const n of ['hip', 'chest', 'head', 'hr', 'hl'] as const) p[n][1] += y - d * (n === 'hip' ? 1 : n === 'chest' ? 1.12 : 1.18)
  p.fr[1] += y + up * .05; p.fl[1] += y + up * .11; p.fl[2] -= up * .12; p.hip[2] -= d * .5; p.chest[2] += d * .4; p.head[2] += d * .5; for (const n of ['hr', 'hl'] as const) { p[n][1] -= d * 2.2 - up * .05; p[n][0] *= 1 - d * 1.1 } p.tw[1] += Math.sin(t / c * Math.PI) * .12; return p }
/** Yes! One fist pulled down hard. */
export function pump(t: number): Pose { const c = 720, k = (t % c + c) % c, up = P([.02, .72, 0], [0, 1.13, 0], [0, 1.55, .03], [-.36, 1.62, .26], [.3, .82, .16], [-.2, 0, .02], [.2, 0, .02], [0, 1, 0], [0, -.1, -.1]), dn = P([0, .6, .0], [.02, .98, .1], [.02, 1.35, .22], [-.26, .84, .3], [.3, .86, .22], [-.2, 0, .02], [.2, 0, .02], [0, 1, 0], [.1, .25, .12], [0, .25, 0]); return clip([[0, up], [150, up], [260, dn], [440, dn], [720, up]], k) }
export function clap(t: number, base: Pose = POSE.hips): Pose { const k = .5 - .5 * Math.cos(t / 57), p = mix(base, base, 0); p.hr = [-.035 - k * .2, 1.18 + k * .02, .38 - k * .04]; p.hl = [.035 + k * .2, 1.2 + k * .02, .38 - k * .04]; p.hip[1] -= (1 - k) * .02; p.chest[1] -= (1 - k) * .012; p.hd[2] += Math.sin(t / 360) * .06; return p }

/* ---------- sitting on a milk crate, up to the board ---------- */
// The rim starts .49 in front and its top is .666 high. Nothing's in their hands, so rk is where the elbows point: out, up, forward (only the left one ever goes forward).
const crate = (chest: P3, head: P3, hr: P3, hl: P3, rk: P3, tw: P3, hd: P3) => P([0, .515, -.02], chest, head, hr, hl, [-.17, 0, .33], [.17, 0, .33], rk, tw, hd)
const SEATED = {
  /** hands on the edge */ sit: crate([0, .89, .12], [0, 1.3, .21], [-.13, .735, .54], [.13, .735, .54], [.85, -.5, -.1], [0, 0, 0], [0, .1, 0]),
  /** an elbow on the edge, a cheek in that hand, the other hand on a knee */ lean: crate([-.05, .87, .27], [-.05, 1.28, .4], [-.27, .655, .38], [.2, 1.04, .5], [.3, -.8, .45], [0, 0, -.03], [0, .05, -.12]),
  /** the right hand goes to the disc, wherever that is; the left is on a knee */ reach: crate([0, .88, .18], [.02, 1.26, .31], [-.12, .8, .56], [.23, .667, .34], [.75, 0, -.5], [0, .3, 0], [0, .05, 0]),
  /** oh no: hands on cheeks */ sad: crate([0, .87, .1], [0, 1.24, .22], [-.335, 1.2, .29], [.335, 1.2, .29], [.7, -.7, .1], [0, 0, 0], [0, .3, 0]),
  /** arms up and wide, clear of the widest hat */ yay: crate([0, .93, .04], [0, 1.34, .08], [-.6, 1.46, .1], [.6, 1.46, .1], [.6, -.6, -.1], [0, 0, 0], [0, -.2, 0]),
}
/** side: how far round to the right they're reaching */
export function seated(k: keyof typeof SEATED, t: number, side = 0): Pose { const p = bob(SEATED[k], t, .008, 320); if (k === 'yay') { const j = Math.abs(Math.sin(t / 130)) * .09; for (const n of ['hip', 'chest', 'head', 'hr', 'hl'] as const) p[n][1] += j } if (side) { p.chest[0] -= side * .2; p.head[0] -= side * .24; p.hip[0] -= side * .06; p.tw[1] -= side * .4; if (side < 0) p.hl = lerpP(p.hl, [.58, .745, .62], Math.min(1, side / -.6)) /* leaning across, the other hand props them up on the edge */ } return p }

/** Bowling overarm. u is ms from the moment of release, so 0 is always the ball leaving the hand. */
export const DELIVERY: [number, Pose][] = (() => { const D = POSE; return [[-430, D.gather], [-300, tweak(D.gather, { hip: [0, .02, 0], hr: [-.02, -.1, .02], hl: [.18, .06, 0], tw: [-.1, -.2, 0] })], [-190, tweak(D.load, { hl: [.27, -.18, .02] /* up and out, so the face shows */ })], [-105, tweak(D.load, { hr: [-.12, .3, -.06], hl: [.29, -.3, .02], hip: [0, .02, .06], chest: [.0, .02, .1], head: [0, .02, .12], tw: [.35, .3, .1] })], [-48, tweak(D.over, { hr: [-.2, -.12, -.44], hl: [.16, .3, .08], chest: [0, -.02, -.08], head: [-.04, -.02, -.08], tw: [-.12, -.5, -.18] })], [0, D.over], [55, tweak(D.over, { hr: [.06, -.36, .28], hl: [.02, -.12, -.2], hip: [.01, -.04, .06], chest: [.03, -.08, .14], head: [0, -.12, .18], tw: [.2, .4, -.1] })], [130, tweak(D.follow, { hr: [-.1, .22, .1], hip: [0, .03, -.02], chest: [0, .06, -.04], head: [0, .08, -.06], tw: [-.1, -.2, 0] })], [225, D.follow], [360, tweak(D.follow, { hip: [0, .03, -.04], chest: [0, .08, -.1], head: [0, .11, -.16], hr: [-.06, .1, -.12], hl: [.02, -.14, .16], tw: [-.15, -.35, 0] })], [540, tweak(D.rest, { hip: [0, -.04, .0], chest: [0, -.05, .06], head: [0, -.06, .1], hr: [0, .1, .12], hl: [0, .1, .1] })]] as [number, Pose][] })()
const lerpP = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]
/** Batting. u is ms from the bat meeting the ball; before is how long the swing had to get there. turn -1 pulls it round, 1 opens the face. */
export function batting(u: number, before: number, turn: number, loft: number, from: Pose = POSE.coil): Pose {
  const leg = clamp(-turn, 0, 1), f2 = mix(mix(POSE.onedrive, POSE.finish, clamp(.35 + leg + loft * .4, 0, 1)), POSE.finish, leg), f1 = mix(POSE.through, tweak(POSE.through, { hr: [-.1, .16, .06], hl: [-.1, .16, .06], rk: [-.5, .3, .2], tw: [-.2, -.35, 0] }), clamp(turn, 0, 1))
  // from wherever it was, round behind them and down: the hips go first, then the shoulders, then the hands, and the bat last
  const D = POSE.drive, m = mix(from, D, .42), high = ease((from.rk[1] + .55) / .8); m.tw = [lerp(from.tw[0], D.tw[0], .7), lerp(from.tw[1], D.tw[1], .38), m.tw[2]]; m.rk = lerpP(m.rk, [-.94, -.12, .12], high); m.hr[0] -= .05 * high; m.hl[0] -= .05 * high; m.hip = lerpP(from.hip, D.hip, .65); m.head[1] += .03
  return clip([[-before, from], [-before * .45, m], [0, D], [70, f1], [215, f2], [370, tweak(f2, { hip: [.04, .035, 0], hr: [.02, .05, -.09], hl: [.02, .05, -.09], chest: [.05, .05, -.02], head: [.04, .05, -.01], rk: [-.1, -.42, -.3], tw: [.16, .24, -.05], fr: [.05, .03, .02] })] /* carried on over the front shoulder, up on the front leg */, [640, tweak(f2, { hip: [.02, .03, -.01], hr: [.01, -.1, .03], hl: [.01, -.1, .03], chest: [.0, .02, -.03], head: [0, .02, -.02], rk: [.08, .05, .12], tw: [0, 0, 0], fr: [.03, 0, .01] })], [1000, tweak(f2, { hip: [-.06, .03, -.03], chest: [-.07, .01, -.04], head: [-.08, .02, -.05], hr: [-.06, -.26, .1], hl: [-.06, -.26, .1], rk: [.3, -.1, .1], fr: [0, -.05, .01], tw: [-.25, -.4, 0] })]], u)
}
/** Side on and waiting. up is how far back the bat is, 0 on the crease to 1 behind the shoulder: a straight blend, so a phone held halfway is a bat held halfway. */
/** can't believe it: a slow shake of the head every other breath */ export const rue = (p: Pose, t: number): Pose => tweak(p, { hip: [Math.sin(t / 1100) * .015, Math.sin(t / 520) * .008, 0], chest: [0, Math.sin(t / 520 - .5) * .012, 0], head: [0, Math.sin(t / 520 - .8) * .012, 0], hd: [Math.sin(t / 150) * .3 * ease(Math.sin(t / 620) * 1.6), 0, 0] })
/** weight from one foot to the other while nothing happens */ export const sway = (p: Pose, t: number, k = 1): Pose => { const s = Math.sin(t / 560) * k; return tweak(p, { hip: [s * .024, -Math.abs(s) * .008, 0], chest: [s * .014, 0, 0], head: [s * .006, 0, 0], tw: [0, s * .03, 0] }) }
export const waiting = (up: number): Pose => clip([[0, POSE.guard], [55, POSE.lift], [100, POSE.coil]], clamp(up, 0, 1) * 100)
export const forehand = (u: number, before: number, low = 0, from: Pose = POSE.back): Pose => { const m = mix(from, POSE.hit, .42); m.hr[0] -= .1; m.hr[1] -= .16; m.hr[2] -= .1; m.tw[0] = lerp(from.tw[0], POSE.hit.tw[0], .7); return clip([[-before, from], [-before * .5, m], [0, tweak(POSE.hit, { hip: [0, -.06 * low, 0] })], [75, tweak(mix(POSE.hit, POSE.thru, .45), { hr: [.02, -.05, .18] })], [210, POSE.thru], [350, tweak(POSE.thru, { hip: [.01, .01, 0], hr: [.03, .03, -.06], tw: [.06, .12, 0], rk: [0, -.15, 0] })], [520, tweak(mix(POSE.thru, POSE.ready, .3), { hr: [.05, 0, .1] })], [760, POSE.ready]], u) }
export const serving = (u: number, before: number, from: Pose = POSE.toss): Pose => clip([[-before, from], [-before * .5, tweak(mix(from, POSE.smash, .5), { hr: [-.02, -.16, -.2], hl: [.05, -.3, 0] })], [0, POSE.smash], [85, tweak(mix(POSE.smash, POSE.served, .5), { hr: [-.1, .2, .22] })], [230, POSE.served], [390, tweak(POSE.served, { hip: [0, .02, 0], chest: [0, .03, -.03], head: [0, .05, -.05], hr: [.03, .05, -.08], fr: [0, -.12, .4], tw: [.05, .08, 0] })], [660, POSE.ready]], u)
/** u is ms from the ball leaving the hand */
export const throwing = (u: number): Pose => clip([[-430, POSE.scoop], [-370, tweak(POSE.scoop, { hip: [0, .02, 0], hr: [0, .03, -.03], hl: [0, .03, -.03] })], [-245, tweak(mix(POSE.scoop, POSE.cock, .5), { hr: [.14, .1, .14], hl: [-.12, -.04, -.04], tw: [0, .1, 0] })], [-130, POSE.cock], [-62, tweak(POSE.cock, { fl: [0, -.12, .08], hip: [.05, 0, .07], chest: [.04, 0, .05], tw: [.6, .3, .1], hr: [-.04, .08, -.06], hl: [0, -.2, -.1] })], [0, POSE.throw], [110, POSE.thrown], [250, tweak(POSE.thrown, { hip: [0, .03, 0], chest: [0, .05, -.05], head: [0, .07, -.08], hr: [.02, -.06, -.1], fr: [.03, -.06, .3] })], [400, tweak(POSE.thrown, { hip: [-.02, .08, -.04], chest: [-.03, .12, -.16], head: [-.04, .17, -.27], hr: [-.2, .0, -.24], hl: [0, -.1, .2], fr: [.02, -.16, .5], tw: [-.3, -.6, 0], hd: [.4, 0, 0] })], [640, POSE.rest]], u)
/** u is ms from the ball leaving the hand */
export const tenpin = (u: number, before: number, hook: number, t: number, from: Pose = POSE.hold): Pose => { const w = Math.sin(t / 190) * .02 * clamp(u / 300, 0, 1) * clamp(1.6 - u / 1100, 0, 1), end = tweak(POSE.watch, { chest: [-hook * .16, 0, 0], head: [-hook * .26, -.02, 0], hip: [hook * .05, 0, 0], hl: [0, .18, 0], hd: [0, 0, hook * .35] })
  return tweak(clip([[-before, from], [-before * .72, POSE.push], [-before * .34, POSE.swingBack], [0, POSE.bowl], [140, POSE.bowled], [270, tweak(POSE.bowled, { hr: [0, .16, -.12], hip: [0, .02, 0], chest: [0, .04, -.03], head: [0, .05, -.04], hl: [.02, .05, -.03] })], [600, tweak(POSE.bowled, { hr: [-.02, -.12, -.02], hip: [0, .04, 0], chest: [0, .06, -.03], head: [0, .07, -.05], hl: [0, -.05, .02] })], [1000, end], [1100, end]], u), { chest: [w, 0, 0], hl: [w, w * 2, 0] }) }
export { mix, clip, tweak, KEYS, lerpP, type Pose }
