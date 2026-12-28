// Screenshots of a twenty being celebrated: node test/twenty.mjs
import { rig, sleep } from './rig.mjs'; const R = await rig({ port: 8968, out: 'test/out/twenty', phones: 1 }), { tv } = R; await sleep(700); await tv.keyboard.press('5'); await sleep(500); await tv.keyboard.press('Enter'); let hit = false
for (let i = 0; i < 6 && !hit; i++) {
  await tv.waitForFunction(() => { const G = fs.view?.crok; return G?.phase === 'aim' && G.who.id }, null, { timeout: 30000 }); await sleep(600)
  await R.flick(R.phones[0], await tv.evaluate(() => fs.view.crok.need.p), 0); await tv.waitForFunction(() => fs.view.crok.phase === 'show', null, { timeout: 9000 }); const how = await tv.evaluate(() => fs.view.crok.how); console.log(how)
  if (how === 'twenty') { hit = true; await sleep(250); await R.shot('a'); await sleep(500); await R.shot('b'); await sleep(500); await R.shot('c'); await sleep(900); await R.shot('d') }
}
console.log({ hit }, R.errs); await R.close(); process.exit(0)
