// What a frame costs to draw at 1080p, with one view and with several: node test/perf.mjs
import { rig, sleep } from './rig.mjs'; const R = await rig({ port: 8999, out: 'test/out/perf', phones: 4, w: 1920, h: 1080 }), tv = R.tv, out = {}
for (const [name, k, before] of [['cricket', '1'], ['tennis, two halves', '3'], ['bowling, four lanes', '2'], ['golf, four views', '4'], ['crokinole', '5'], ['bowling, taking turns', '2', () => fs.key('b')]]) {
  if (before) await tv.evaluate(before); await tv.keyboard.press(k); await sleep(900); await tv.keyboard.press('Enter'); await sleep(2500)
  out[name] = await tv.evaluate(() => { const S = fs.stage, r = S.r, gl = r.getContext(), px = new Uint8Array(4), a = []; let calls = 0; r.info.autoReset = false; for (let i = 0; i < 90; i++) { r.info.reset(); const t = performance.now(); S.render(8); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); calls = r.info.render.calls } r.info.autoReset = true; a.sort((x, y) => x - y); return { views: S.views.length, ms: +a[45].toFixed(2), worst: +a[85].toFixed(2), calls } })
}
console.log(JSON.stringify(out, null, 1), R.errs); await R.close(); process.exit(0)
