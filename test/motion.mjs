// How people move, measured one picture at a time at 30 a second, as a slow TV shows them: jumps, sliding feet, joints that flip, hands off the handle and limbs through the body.
//   node test/motion.mjs [cricket bowling tennis golf crokinole lobby]      checks them against the limits below; RANK=1 lists the worst
//   HZ=60 does the same at 60 a second, LATE=1 with a picture of 50 to 100 ms every second or so
//   DUMP=hip:run,slide:bowl:2 node test/motion.mjs cricket                  the pictures round the worst (or third worst) of something while doing something
//   FILM=cricket:bowl node test/motion.mjs                                  a strip of pictures in test/out/motion, from where players see it and from close by
import fs from 'fs'; import { rig } from './rig.mjs'
const names = process.argv.slice(2), RANK = process.env.RANK, FILM = process.env.FILM, HZ = +(process.env.HZ ?? 30), LATE = !!process.env.LATE, OUT = 'test/out/motion' + (process.env.TAG ? '-' + process.env.TAG : '')
const KEY = { cricket: '1', bowling: '2', tennis: '3', golf: '4', crokinole: '5' }, all = ['lobby', ...Object.keys(KEY)], games = FILM ? [FILM.split(':')[0]] : names.length ? names : all
// How many pictures in a thousand may be over the line for each thing (the lines are LIM in motion-play.js), about half as many again as now. No limb is ever pulled out of its socket, no bat goes into the lawn.
const MOST = {
  lobby: { deepHeld: 33, hip: 1, head: 1, hand0: 2 },
  cricket: { slide: 34, flip: 6, deepArm: 12, deepHeld: 2, off: 4, hip: 15, head: 17, hand0: 7, hand1: 5, foot0: 6, foot1: 6, tip: 4 },
  bowling: { slide: 50, flip: 4, deepArm: 3, hip: 19, head: 25, hand0: 8, hand1: 2, foot0: 3, foot1: 9 },
  tennis: { slide: 16, flip: 7, deepArm: 3, deepHeld: 14, hip: 22, head: 26, hand0: 13, hand1: 6, foot0: 14, foot1: 15, tip: 13 },
  golf: { slide: 11, flip: 1, deepArm: 12, off: 2, hip: 3, head: 5, hand0: 8, hand1: 6, foot0: 2, foot1: 3, tip: 3 },
  crokinole: { slide: 34, flip: 2, hip: 9, head: 9, hand0: 2, hand1: 3, foot0: 14, foot1: 22 },
}
const REC = process.env.REC // a recording to hold the bat with, for looking only
const R = await rig({ port: 5861 + Math.max(0, all.indexOf(games[0])) + (LATE ? 6 : 0) + (HZ === 30 ? 0 : 12), out: OUT, phones: 2, quick: false, w: 960, h: 540 }), { tv } = R; let bad = 0
await tv.evaluate(fs.readFileSync(new URL('./motion-page.js', import.meta.url), 'utf8')); await tv.evaluate(fs.readFileSync(new URL('./motion-play.js', import.meta.url), 'utf8'))
if (REC) await tv.evaluate(r => motion.tape(r), fs.readFileSync(REC, 'utf8').split('\n').filter(l => /"d":|"sw"|"hello"/.test(l)))
await tv.evaluate(() => motion.stop())
const out = {}
for (const g of games) {
  if (FILM) { const [, what, n = 24, every = 1, nth = 0] = FILM.split(':'); for (const [k, v] of Object.entries(await tv.evaluate(a => motion.film(...a), [g, KEY[g], what, +n, +every, HZ, +nth, process.env.SIDE ? +process.env.SIDE : .5]))) fs.writeFileSync(`${OUT}/${g}-${what}-${k}.jpg`, Buffer.from(v.split(',')[1], 'base64')); continue }
  out[g] = await tv.evaluate(a => motion.run(...a), [g, KEY[g], HZ, LATE])
  if (process.env.DUMP) for (const d of process.env.DUMP.split(',')) { const [part, act, nth = 0] = d.split(':'); console.log(d); for (const l of await tv.evaluate(a => motion.dump(...a), [part, act, +nth])) console.log('  ', l) }
}
if (!FILM) for (const [g, r] of Object.entries(out)) {
  const n = r.sum.pictures, over = Object.entries({ stretch: 0, under: 0, ...MOST[g] }).flatMap(([k, most]) => { const per = r.sum[k][1] * 1000 / n; return per > most ? [`${k} ${per.toFixed(1)} in a thousand, no more than ${most}`] : [] }); if (n < 500) over.push(`only ${n} pictures`); if (r.miss > .25) over.push(`the ball leaves ${r.miss.toFixed(2)} m from the bowler's hand`)
  console.log(over.length ? 'WRONG' : 'ok', g, over.join('; ')); if (over.length) bad = 1; if (RANK || over.length) console.log(g, JSON.stringify(r.sum)); if (RANK || over.length) for (const l of r.worst) console.log('  ', l)
}
if (R.errs.length) { console.log(R.errs.slice(0, 5)); bad = 1 } await R.close(); process.exit(bad)
