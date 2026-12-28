// The strength cards up close, at the moments that matter: node test/ui.mjs golf|crokinole|cricket
import { rig, sleep } from './rig.mjs'; const g = process.argv[2] ?? 'golf', R = await rig({ port: { golf: 8971, crokinole: 8972, cricket: 8973 }[g] + 30, out: 'test/out/ui-' + g, phones: g === 'cricket' ? 2 : 1 }), { tv, phones: [ph] } = R; await sleep(600)
await tv.keyboard.press({ golf: '4', crokinole: '5', cricket: '1' }[g]); await tv.waitForFunction(() => fs.mode === 'intro'); await sleep(700); await tv.keyboard.press('s'); await tv.waitForFunction(() => fs.mode === 'play')
if (g === 'golf') for (let i = 0; i < 3; i++) {
  await tv.waitForFunction(() => fs.view?.links?.phase === 'aim', null, { timeout: 30000 }); await sleep(500); await R.press(ph); const [p, c, lo] = await tv.evaluate(() => [fs.view.links.need.p, fs.view.links.who.club, fs.view.links.need.lo]); await sleep(300)
  await R.club(ph, Date.now() + 1500, i ? p : lo * .5, c, 0); await sleep(1180); await R.shot(`${i}-back`); await R.shot(`p-${i}-back`, ph); await sleep(520); await R.shot(`${i}-hit`); await tv.waitForFunction(() => fs.view.links.phase === 'show', null, { timeout: 15000 }); await R.shot(`${i}-show`)
}
if (g === 'crokinole') for (let i = 0; i < 4; i++) {
  await tv.waitForFunction(() => { const G = fs.view?.crok; return G?.phase === 'aim' && G.who.id }, null, { timeout: 30000 }); await tv.evaluate(i => { const G = fs.view.crok; if (i === 1) for (const [x, z] of [[-5, 3], [6, -2], [1, -8]]) G.board.discs.push({ id: 500 + x, side: 1, x, z, vx: 0, vz: 0, on: true, end: '' }); if (i === 1) G.ready() }, i); await sleep(500); await R.shot(`${i}-aim`)
  if (i === 1) { await R.shot('p-next', ph); for (let k = 0; k < 3; k++) { await ph.tap('[data-c=next]'); await sleep(350); await R.shot(`${i}-next${k}`) } await R.flick(ph, 0, 0, 140); await sleep(300); await R.shot(`${i}-slid`) }
  await R.flick(ph, (await tv.evaluate(() => fs.view.crok.need.p)) * [1, 1, .4, 1.5][i], 0); await sleep(500); await R.shot(`${i}-shot`)
}
if (g === 'cricket') { let n = 0; await R.play(30000, { async seen(s) { if (s.phase === 'runup' && n < 12) for (let k = 0; k < 4; k++) { await sleep(330); if (await tv.isVisible('#meter')) await R.shot(`run${n++}`) } } }) }
console.log(g, R.errs); await R.close(); process.exit(0)
