// Every sound is synthesised: nothing to load, nothing to wait for.
let ctx: AudioContext | undefined, noise: AudioBuffer, out: GainNode, band: GainNode, muted = false
export function unlock() {
  ctx ??= new AudioContext({ latencyHint: 'interactive' }); void ctx.resume()
  if (!noise) { out = ctx.createGain(); const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -10; out.connect(lim).connect(ctx.destination); out.gain.value = muted ? 0 : 1; band = ctx.createGain(); band.gain.value = 0; band.connect(out); noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
}
export const mute = (on: boolean) => { muted = on; if (ctx && out) out.gain.value = on ? 0 : 1 }
export const audible = () => ctx?.state === 'running'
function tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0) {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + dur)
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02)
}
function hiss(f0: number, f1: number, dur: number, vol: number, q = 1, at = 0) {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; b.type = 'bandpass'; b.Q.value = q
  b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.02, dur / 4)); g.gain.exponentialRampToValueAtTime(.0001, t + dur)
  s.connect(b).connect(g).connect(out); s.start(t, Math.random() * .5); s.stop(t + dur + .02)
}
export const sfx = {
  hit: (p: number) => { tone(520 + 260 * p, 180, .11, .55, 'triangle'); hiss(2600, 900, .05, .5) },
  bounce: () => { tone(190, 90, .09, .35); hiss(900, 400, .04, .12) },
  whoosh: (p: number) => hiss(500, 1700 + 900 * p, .2, .28 + .3 * p, 1.4),
  point: () => [523, 659, 784].forEach((f, i) => tone(f, f, .22, .2, 'triangle', i * .09)),
  lose: () => [392, 330].forEach((f, i) => tone(f, f * .98, .26, .18, 'triangle', i * .13)),
  tick: () => tone(880, 860, .06, .16, 'square'),
  go: () => tone(1320, 1300, .16, .22, 'square'),
  join: () => [440, 660].forEach((f, i) => tone(f, f, .14, .2, 'triangle', i * .07)),
  crowd: () => { hiss(900, 1300, 1.1, .16, .6); hiss(1500, 1100, .9, .1, .8, .08) },
  crack: (p: number) => { tone(1500, 420, .045, .5, 'square'); tone(330, 140, .12, .5, 'triangle'); hiss(3400, 1200, .06, .55 + .3 * p); if (p > .75) hiss(700, 300, .25, .25, .8, .02) },
  nick: () => { tone(1900, 1500, .03, .3, 'square'); hiss(4200, 3000, .04, .3) },
  catch: () => { hiss(700, 300, .07, .6); tone(170, 90, .08, .4) },
  glass: () => { hiss(6000, 3000, .5, .6, .7); for (let i = 0; i < 9; i++) tone(1800 + Math.random() * 3200, 1600 + Math.random() * 2600, .18 + Math.random() * .2, .12, 'sine', .02 + i * .05 * Math.random() * 2) },
  clang: () => { for (const [f, v] of [[523, .3], [1318, .22], [2217, .16], [3150, .1]]) tone(f, f * .995, .9, v) ; hiss(3000, 2000, .04, .4) },
  splash: () => { hiss(500, 2600, .16, .6, .7); hiss(2600, 700, .6, .4, .6, .1); for (let i = 0; i < 5; i++) tone(380 + i * 90, 700 + i * 80, .07, .12, 'sine', .3 + i * .08) },
  bark: () => { for (const at of [0, .2]) { tone(420, 190, .1, .3, 'sawtooth', at); hiss(900, 500, .09, .35, 1.2, at) } },
  bin: () => { hiss(900, 260, .3, .8, .8); tone(150, 62, .3, .7, 'triangle'); hiss(1700, 900, .12, .35, 1.4, .2); tone(210, 120, .14, .3, 'triangle', .34); tone(190, 120, .1, .2, 'triangle', .5) },
  board: () => { tone(210, 105, .12, .55, 'triangle'); hiss(800, 350, .07, .45) },
  pin: (n: number) => { for (let i = 0; i < Math.min(5, n); i++) { const at = Math.random() * .07 * i; tone(900 + Math.random() * 900, 500, .06, .24, 'triangle', at); hiss(2200 + Math.random() * 1200, 1100, .05, .3, 1.5, at) } },
  smash: (p: number) => { tone(240, 90, .16, .6, 'triangle'); hiss(1800, 700, .16, .6 + .3 * p, .7) },
  roll: () => { hiss(120, 190, 1.7, .55, 1.3); hiss(260, 330, 1.7, .18, 2) },
  thud: () => { tone(130, 60, .14, .6); hiss(400, 200, .08, .3) },
  chip: (p: number) => { tone(1250, 520, .04, .32, 'square'); hiss(3000, 1200, .05, .4 + .3 * p); hiss(500, 240, .12, .3 * p, .9, .01) },
  putt: () => { tone(980, 700, .035, .32, 'triangle'); tone(420, 300, .05, .2) },
  cup: () => { [0, .07, .15, .21].forEach((at, i) => { tone(430 - i * 40, 250, .09, .42 - i * .08, 'triangle', at); hiss(1500, 600, .05, .3 - i * .06, 1.2, at) }) },
  boing: () => { tone(150, 420, .16, .5, 'triangle'); tone(420, 210, .3, .3, 'sine', .14); hiss(700, 300, .1, .25) },
  flick: (p: number) => { tone(2100, 900, .025, .25, 'square'); hiss(1500, 700, .3 + p * .4, .1 + .1 * p, 1.6, .02) },
  clack: (p: number) => { tone(1750 + p * 500, 1150, .035, .22 + .3 * p, 'triangle'); tone(620, 420, .05, .2 + .2 * p, 'triangle'); hiss(3600, 2000, .02, .15 + .3 * p) },
  peg: (p: number) => { tone(760, 520, .09, .2 + .25 * p, 'triangle'); tone(1240, 1180, .12, .1, 'sine') },
  ditch: (p: number) => { tone(260, 130, .1, .35, 'triangle'); hiss(900, 380, .12, .2 + .2 * p); tone(240, 140, .07, .2, 'triangle', .12) },
  sand: () => hiss(2600, 900, .22, .45, .6),
  cheer: () => { hiss(900, 1500, 1.6, .24, .6); hiss(1700, 1200, 1.3, .16, .8, .1); for (let i = 0; i < 14; i++) hiss(1400 + Math.random() * 1400, 1200, .03, .22, 1.2, .12 + Math.random() * 1.2) },
  aww: () => { tone(330, 220, .55, .12, 'sawtooth'); tone(262, 175, .6, .12, 'sawtooth', .03); hiss(700, 420, .6, .1, 1) },
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { tone(f, f, i === 5 ? .6 : .2, .2, 'triangle', i * .12); tone(f / 2, f / 2, .2, .14, 'sine', i * .12) }),
}
// Lobby tune: a lazy ukulele loop, scheduled a moment ahead so it never stutters.
const CHORDS = [[262, 330, 392, 523], [220, 262, 330, 440], [175, 262, 349, 440], [196, 247, 392, 494]], TUNE = [659, 0, 784, 0, 659, 587, 523, 0, 523, 0, 587, 659, 440, 0, 0, 0, 440, 0, 523, 0, 698, 659, 587, 0, 587, 0, 494, 0, 587, 0, 0, 0]
let playing = false, step = 0, next = 0, timer = 0
function pluck(f: number, t: number, vol: number, len = .5) { const c = ctx!, o = c.createOscillator(), h = c.createOscillator(), g = c.createGain(), k = c.createGain(); o.type = 'triangle'; h.type = 'sine'; o.frequency.value = f; h.frequency.value = f * 2; k.gain.value = .3; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g); h.connect(k).connect(g); g.connect(band); o.start(t); h.start(t); o.stop(t + len); h.stop(t + len) }
export function music(on: boolean) {
  if (!ctx || ctx.state !== 'running' || !band) return; if (on === playing) return; playing = on; band.gain.setTargetAtTime(on ? .5 : 0, ctx.currentTime, on ? .4 : .25); clearInterval(timer)
  if (on) { next = ctx.currentTime + .1; step = 0; timer = setInterval(() => { while (playing && next < ctx!.currentTime + .25) { const c = CHORDS[(step >> 3) % 4], i = step % 8, t = next + (step % 2 ? .035 : 0); if (i === 0) pluck(c[0] / 2, t, .3, .8); if (i === 0 || i === 3 || i === 4 || i === 6) c.forEach((f, k) => pluck(f, t + k * .012, i === 3 || i === 6 ? .06 : .09, .35)); const m = TUNE[step % 32]; if (m && (step >> 5) % 2 === 1) pluck(m, t, .16, .6); step++; next += .21 } }, 80) as any }
}
