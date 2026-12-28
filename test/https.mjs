// Smoke test of a running play.sh through its real address: the QR link, certificate, secure context and direct link.
import { devices } from 'playwright'; import assert from 'assert'; import { browser } from './rig.mjs'
const base = process.argv[2], b = await browser()
try {
  const tv = await b.newPage(); await tv.goto(base + '?as=tv&room=SMKT'); await tv.waitForSelector('#lobby[data-url]'); const url = await tv.getAttribute('#lobby', 'data-url'), p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); await p.goto(url); await p.waitForSelector('[data-stage=tap]')
  await tv.waitForFunction(() => [...fs.phones.keys()].some(id => fs.link.direct(id)), null, { timeout: 8000 })
  console.log(JSON.stringify({ url, secure: await p.evaluate(() => isSecureContext), wake: await p.evaluate(() => 'wakeLock' in navigator), foot: await p.textContent('#foot') })); assert(await p.evaluate(() => isSecureContext))
} finally { await b.close() }
