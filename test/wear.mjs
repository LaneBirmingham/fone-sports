// The wardrobe on a phone and what it does on the big screen: node test/wear.mjs  (screenshots in test/out/wear)
import assert from 'assert'; import { rig, sleep } from './rig.mjs'
const res = {}, R = await rig({ port: 8965, out: 'test/out/wear', phones: 4 }), { tv, phones, errs } = R, until = (p, f, a) => p.waitForFunction(f, a, { timeout: 6000, polling: 30 }), wear = (p, r, n) => p.click(`[data-r="${r}"][data-n="${n}"]`), look = () => tv.evaluate(() => fs.people.map(p => p.fit)), close = () => tv.evaluate(() => fs.stage.shot([0, 1.7, 6.4], [0, 1.25, 1], 58, 0))
try {
  await sleep(500); await R.shot('phone-lobby', phones[0]); for (const p of phones) await p.click('#choices .look'); await R.shot('phone-wear', phones[0]); assert.equal(new Set((await look()).map(f => f[5])).size, 4)
  const taken = await phones[0].locator('#racks :disabled').count(); assert.equal(taken, 3); res.taken = taken
  for (let h = 0; h < 5; h++) { for (const [i, p] of phones.entries()) { await wear(p, 1, (i + 1) % 5 || 1); await wear(p, 3, h); await wear(p, 4, (h + i) % 3) } await sleep(900); await close(); await sleep(60); await R.shot('hat' + h) }
  await wear(phones[0], 5, 6); await wear(phones[0], 0, 5); await wear(phones[0], 2, 5); await wear(phones[0], 1, 2); await wear(phones[0], 3, 0); await sleep(200); const mine = (await look())[0]; assert.equal(mine, '525016'.slice(0, 4) + mine[4] + '6'); res.fit = mine; await R.shot('phone-after', phones[0])
  // ---- it lasts through a reload of the phone and of the big screen, and the panel shuts when a game starts
  await phones[0].reload(); await phones[0].waitForSelector('[data-stage=tap]'); await phones[0].tap('#act'); await phones[0].waitForSelector('[data-stage=play]'); await tv.reload(); await until(tv, () => window.fs?.phones.size === 4 && fs.people.length === 4); await sleep(600); assert((await look()).includes(mine), 'lost on reload'); res.kept = true
  await phones[1].click('#choices .look').catch(() => {}); await tv.keyboard.press('1'); await until(tv, () => fs.mode === 'intro'); await sleep(400); assert(await phones[1].locator('#wear').isHidden()); await R.shot('intro'); res.shuts = true
  assert(!errs.length, errs.join('\n')); res.ok = true
} catch (e) { res.fail = e.message.slice(0, 500); await R.shot('fail').catch(() => {}); await R.shot('fail-phone', phones[0]).catch(() => {}) } finally { console.log(JSON.stringify(res), errs.slice(0, 4)); await R.close(); process.exit(res.ok ? 0 : 1) }
