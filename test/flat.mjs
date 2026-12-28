// A big screen that can't draw: whatever goes wrong, it says so and shows the code as an ordinary picture, and a phone still gets in. node test/flat.mjs
import assert from 'assert'; import fs from 'fs'; import { rig, sleep } from './rig.mjs'
const R = await rig({ port: 5841, out: 'test/out/flat', screen: false }), GO = {
  fine: '', refused: 'D.no = 1', shaders: `D.wrap = gl => { const w = gl.shaderSource; gl.shaderSource = (s, t) => w.call(gl, s, t + ' broken') }`, error: `D.wrap = gl => { gl.drawElements = () => { throw Error('no drawing') } }`,
  lost: `D.wrap = gl => { const x = gl.getExtension('WEBGL_lose_context'); setTimeout(() => x.loseContext(), 2500); D.back = () => x.restoreContext() }`,
  unseen: `D.wrap = (gl, c) => { c.style.visibility = 'hidden' }` } // drawn well, but the TV never shows it: nothing on the page can know
const dark = p => p.evaluate(() => { const i = document.querySelector('#plain img'), r = i.getBoundingClientRect(), s = getComputedStyle(document.getElementById('plain')); return { code: i.naturalWidth >= 512 && r.width > 200 && r.top >= 0 && r.bottom <= innerHeight && s.opacity === '1' && s.display !== 'none', says: document.body.classList.contains('flat'), top: document.elementsFromPoint(innerWidth / 2, r.top + r.height / 2).filter(e => /IMG|CANVAS/.test(e.tagName) && getComputedStyle(e).visibility !== 'hidden')[0]?.tagName, call: document.getElementById('call-to').textContent } })
await Promise.all(Object.entries(GO).map(async ([n, js], i) => {
  const p = await (await R.b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(), room = 'FLA' + 'BCDFGH'[i]
  await p.addInitScript(`{ const D = window.D = {}, g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, a) { if (!/webgl/.test(k)) return g.apply(this, arguments); if (D.no) return null; const gl = g.call(this, k, a); if (D.wrap) { D.wrap(gl, this); D.wrap = null } return gl }; ${js} }`)
  await p.goto(R.U + '?as=tv&room=' + room); await sleep(6500); await p.screenshot({ path: `test/out/flat/${n}.png` }); const s = await dark(p); console.log(n, JSON.stringify(s))
  if (n === 'fine') { assert(!s.says && s.top === 'CANVAS' && /sheet/.test(s.call), 'a good picture stays as it was') } else { assert(s.code && s.top === 'IMG', n + ': the code can be seen'); if (n !== 'unseen') assert(s.says, n + ': noticed') }
  if (n === 'error' || n === 'shaders') { const url = await p.evaluate(() => document.getElementById('lobby').dataset.url), ph = await R.open(i, new URL(url).search); await R.join(ph); await p.waitForFunction(() => document.body.classList.contains('some')); assert(/code/.test((await dark(p)).call)); await p.screenshot({ path: `test/out/flat/${n}-joined.png` }) }
  if (n === 'lost') { await p.evaluate(() => D.back()); await p.waitForFunction(() => !document.body.classList.contains('flat'), null, { timeout: 10000 }); await sleep(300); await p.screenshot({ path: 'test/out/flat/lost-back.png' }) }
}))
console.log('all well'); await R.close(); process.exit(0)
