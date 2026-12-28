// Sixes and wickets shown again: node test/replay.mjs  (screenshots in test/out/replay)
import assert from 'assert'; import { rig, sleep } from './rig.mjs'
const res = { seen: [] }, R = await rig({ port: 8966, out: 'test/out/replay', quick: false }), { tv, phones, errs } = R, end = Date.now() + 75000; const log = []; let n = 0, skipped = false
try {
  await tv.keyboard.press('1'); await sleep(400); await tv.keyboard.press('Enter'); await tv.waitForFunction(() => fs.mode === 'play'); // a big lofted hit, then one left alone to hit the bin, and round again
  await tv.evaluate(() => { const v = fs.view, go = v.confirm.bind(v), sw = v.swing.bind(v); let k = -1, left = null; const turn = () => { if (v.C.left !== left) { left = v.C.left; k++ } return k % 2 }; v.swing = (...a) => { if (turn() === 0) sw(...a) }; v.confirm = (id, n, T) => go(id, n, T, ...[[1, 1], [.35, .7], [.95, .7]][(k >> 1) % 3]); setInterval(() => v.C.phase === 'flight' && turn(), 30) })
  R.play(75000, { spread: 12, async seen(s) { log.push(s.phase + ' ' + (s.how ?? '')) } }).catch(() => {})
  while (Date.now() < end && n < 4) {
    await tv.waitForFunction(() => fs.view?.rep || fs.mode !== 'play', null, { timeout: end - Date.now(), polling: 20 }).catch(e => { if (n < 3) throw e }); if (await tv.evaluate(() => fs.mode !== 'play' || !fs.view.rep)) break; n++
    const before = await tv.evaluate(() => { const v = fs.view, w = setInterval(() => { if (v.rep) return; clearInterval(w); fs.after = { runs: v.C.order[0].runs, left: v.C.left, phase: v.C.phase, now: performance.now(), pace: fs.stage.pace } }, 4); fs.after = null; return { how: fs.view.how, runs: fs.view.C.order[0].runs, left: fs.view.C.left, began: performance.now(), len: Math.round(fs.view.rep.to - fs.view.rep.t) } }); await sleep(300); assert.equal(await phones[0].textContent('#big'), 'Replay')
    if (n === 3) { await sleep(400); await R.press(phones[0]); skipped = true } else for (let i = 0; i < 12 && await tv.evaluate(() => !!fs.view?.rep); i++) { await R.shot(`${n}-${i}`); await sleep(300) }
    await tv.waitForFunction(() => fs.after, null, { timeout: 9000, polling: 20 }); const after = await tv.evaluate(() => fs.after); // as it was the moment the replay ended
    assert(after.runs === before.runs && after.left === before.left && after.pace === 1, 'the game moved on during a replay ' + JSON.stringify([before, after]))
    res.seen.push([before.how, before.len, Math.round(after.now - before.began)]); await sleep(120); await R.shot(`${n}-back`)
  }
  res.skipped = skipped; res.bias = await tv.evaluate(() => [...fs.phones.keys()].map(id => Math.round(fs.timing.bias(id)))); assert(n >= 3 && skipped, 'not enough replays'); assert(!errs.length, errs.join('\n')); res.ok = true
} catch (e) { res.fail = e.message.slice(0, 500); await R.shot('fail').catch(() => {}) } finally { console.log(JSON.stringify(res), errs.slice(0, 4), res.ok ? '' : log.join(', ')); await R.close(); process.exit(res.ok ? 0 : 1) }
