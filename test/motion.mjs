// How people move, measured one picture at a time at 30 a second, as a slow TV shows them: jumps, sliding feet, joints that flip, hands off the handle and limbs through the body.
//   node test/motion.mjs [cricket bowling tennis golf crokinole lobby]      checks them against the limits below; RANK=1 lists the worst
//   DUMP=hip:run,slide:bowl:2 node test/motion.mjs cricket                  the pictures round the worst (or third worst) of something while doing something
//   FILM=cricket:bowl node test/motion.mjs                                  a strip of pictures in test/out/motion, from where players see it and from close by
import fs from 'fs'; import { rig } from './rig.mjs'
const names = process.argv.slice(2), RANK = process.env.RANK, FILM = process.env.FILM, HZ = +(process.env.HZ ?? 30), OUT = 'test/out/motion' + (process.env.TAG ? '-' + process.env.TAG : '')
const KEY = { cricket: '1', bowling: '2', tennis: '3', golf: '4', crokinole: '5' }, all = ['lobby', ...Object.keys(KEY)], games = FILM ? [FILM.split(':')[0]] : names.length ? names : all
const REC = process.env.REC // a recording to hold the bat with, for looking only
const R = await rig({ port: 8990, out: OUT, phones: 2, quick: false, w: 960, h: 540 }), { tv } = R; let bad = 0
await tv.evaluate(fs.readFileSync(new URL('./motion-page.js', import.meta.url), 'utf8')); await tv.evaluate(fs.readFileSync(new URL('./motion-play.js', import.meta.url), 'utf8'))
if (REC) await tv.evaluate(r => motion.tape(r), fs.readFileSync(REC, 'utf8').split('\n').filter(l => /"d":|"sw"|"hello"/.test(l)))
await tv.evaluate(() => motion.stop())
const out = {}
for (const g of games) {
  if (FILM) { const [, what, n = 24, every = 1, nth = 0] = FILM.split(':'); for (const [k, v] of Object.entries(await tv.evaluate(a => motion.film(...a), [g, KEY[g], what, +n, +every, HZ, +nth, process.env.SIDE ? +process.env.SIDE : .5]))) fs.writeFileSync(`${OUT}/${g}-${what}-${k}.jpg`, Buffer.from(v.split(',')[1], 'base64')); continue }
  out[g] = await tv.evaluate(a => motion.run(...a), [g, KEY[g], HZ])
  if (process.env.DUMP) for (const d of process.env.DUMP.split(',')) { const [part, act, nth = 0] = d.split(':'); console.log(d); for (const l of await tv.evaluate(a => motion.dump(...a), [part, act, +nth])) console.log('  ', l) }
}
if (!FILM) for (const [g, r] of Object.entries(out)) {
  console.log(g, JSON.stringify(r.sum)); if (RANK) for (const l of r.worst) console.log('  ', l)
}
if (R.errs.length) { console.log(R.errs.slice(0, 5)); bad = 1 } await R.close(); process.exit(bad)
