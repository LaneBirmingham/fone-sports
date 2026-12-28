// The end screen of every game with a full house, on a small screen and an ultrawide one: everybody whole, beside the scores. node test/ends.mjs [phones]
import assert from 'assert'; import { rig, sleep } from './rig.mjs'; const n = +(process.argv[2] ?? 4), R = await rig({ port: 9011 + n, out: 'test/out/ends-' + n, phones: n, w: 1280, h: 720 }), tv = R.tv, out = {}; if (n < 4) await tv.keyboard.press('v')
for (const [w, h] of [[1280, 720], [1720, 720]]) { await tv.setViewportSize({ width: w, height: h }); for (const [k, g] of ['cricket', 'bowling', 'tennis', 'golf', 'crokinole'].entries()) {
  await tv.keyboard.press(String(k + 1)); await tv.waitForFunction(g => fs.mode === 'intro' && fs.game === g, g); await sleep(700); await tv.keyboard.press('Enter'); await tv.waitForFunction(() => fs.mode === 'play'); await sleep(400)
  await tv.evaluate(n => { const v = fs.view; if (n < 4 && v.G) v.won = -1; Object.defineProperty(v, 'over', { value: true }) }, n); await tv.waitForFunction(() => fs.mode === 'end', null, { timeout: 6000 }); await sleep(1100); await R.shot(`${g}-${w}`)
  const p = await tv.evaluate(() => { const edge = document.querySelector('#end').getBoundingClientRect().right / innerWidth * 100; return { edge, all: fs.people.map(w => { const g = fs.bodies.get(w.id).g.position, at = (x, y) => fs.stage.screen([g.x + x, y, g.z]); return [at(-.5, 1).x, at(.5, 1).x, at(0, 2.3).y, at(0, 0).y].map(Math.round) }) } })
  for (const [l, r, t, b] of p.all) assert(l > p.edge - 1 && r < 99 && t > 1 && b < 99, `${g} at ${w}: ${JSON.stringify(p)}`); out[g + w] = p.all.map(a => a.slice(0, 2).join('-')).join(' ')
} }
assert.deepEqual(R.errs, []); console.log(JSON.stringify(out)); await R.close(); process.exit(0)
