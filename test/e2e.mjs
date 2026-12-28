// node test/e2e.mjs check|cricket|bowling|tennis|golf|crokinole — each part has its own server and browser, so they can run side by side.
import assert from 'assert'; import fs from 'fs'; import { rig, sleep } from './rig.mjs'
const PART = process.argv[2] ?? 'check', port = { check: 8959, cricket: 8960, bowling: 8961, tennis: 8964, golf: 8952, crokinole: 8954 }[PART], out = 'test/out/' + PART, res = { part: PART }
const R = await rig({ port, out, phones: PART === 'bowling' || PART === 'golf' || PART === 'crokinole' ? 1 : 2 }), { tv, phones, errs } = R, until = (p, f, a, ms = 8000) => p.waitForFunction(f, a, { timeout: ms, polling: 30 }), key = k => tv.keyboard.press(k)
const fps = () => tv.evaluate(() => new Promise(r => { const a = []; let p = performance.now(); const f = () => { const t = performance.now(); a.push(t - p); p = t; a.length < 90 ? requestAnimationFrame(f) : r(+a.sort((x, y) => x - y)[45].toFixed(1)) }; requestAnimationFrame(f) }))
/** what the phones wrote down, by kind */ const wrote = k => rec().flatMap(l => l.d ?? []).filter(e => e[1] === k)
const rec = () => fs.readdirSync(out + '/recordings').flatMap(f => fs.readFileSync(`${out}/recordings/${f}`, 'utf8').trim().split('\n').map(l => JSON.parse(l)))
try {
  assert((await tv.getAttribute('#lobby', 'data-url')).endsWith('/?j=TEST')); await until(tv, n => fs.phones.size === n && [...fs.phones.values()].every(p => p.ready && fs.link.direct(p.id)), phones.length); res.direct = true
  if (PART === 'check') {
    // ---- swinging without holding must not join
    const p = await R.open(2); await p.tap('#act'); await p.waitForSelector('[data-stage=practice]'); await R.swing(p, Date.now() + 500, 1); await sleep(1100); assert.equal(await p.getAttribute('body', 'data-stage'), 'practice'); await p.context().close(); phones.pop(); res.unheld = true
    await key('c'); await until(tv, () => fs.check?.calls.length); const calls = await tv.evaluate(() => fs.check.calls.map(c => c + performance.timeOrigin)); for (const p of phones) await p.evaluate(c => c.forEach((t, i) => arm.swings.push([t + (i % 3 - 1) * 60, .8 + i * .1])), calls)
    await until(tv, () => fs.check?.done, null, 40000); await R.shot('check'); res.rows = await tv.evaluate(ids => ids.map(id => fs.check.rows.get(id)).map(r => ({ caught: r.caught, extra: r.extra, calm: r.calm, errs: r.errs.map(Math.round) })), await Promise.all(phones.map(p => p.evaluate(() => localStorage.getItem('fs-id'))))); for (const r of res.rows) assert(r.caught === 4 && !r.extra && !r.calm, JSON.stringify(r))
    // ---- a phone reload keeps its player and skips practice; a TV reload keeps the room and the names
    const names = await tv.evaluate(() => fs.people.map(p => p.name)); await phones[0].reload(); await phones[0].waitForSelector('[data-stage=tap]'); await sleep(400); assert((await phones[0].textContent('#name')).includes(names[0])); await phones[0].tap('#act'); await phones[0].waitForSelector('[data-stage=play]'); res.phoneReload = true
    await tv.reload(); await until(tv, () => window.fs?.phones.size >= 2 && [...fs.phones.values()].filter(p => p.on).every(p => p.ready)); assert.deepEqual((await tv.evaluate(() => fs.people.map(p => p.name))).sort(), names.filter((_, i) => i < 2).sort()); res.tvReload = true
    // ---- the lobby works from the phone alone
    await phones[1].tap('#choices .len'); await until(tv, () => /10 frames/.test(document.querySelector('[data-g=bowling] span').textContent)); await phones[1].tap('#choices .bowling'); await until(tv, () => fs.mode === 'intro' && fs.game === 'bowling'); await sleep(950); await R.press(phones[0]); await sleep(500); assert.equal(await tv.evaluate(() => fs.mode), 'intro'); /* a stray thumb doesn't skip the clips */ await phones[0].tap('#choices .go'); await until(tv, () => fs.mode === 'play'); for (const p of phones) { await p.tap('#quit'); await p.tap('#quit') } /* one leaving doesn't end it for the rest */ await until(tv, () => fs.mode === 'lobby'); res.menus = true
  } else {
    if (PART === 'crokinole') await R.rules(); await key({ cricket: '1', bowling: '2', tennis: '3', golf: '4', crokinole: '5' }[PART]); await until(tv, () => fs.mode === 'intro'); await key('s'); await until(tv, () => fs.mode === 'play')
    if (PART === 'cricket') {
      const seen = new Set(); await R.play(74000, { spread: 55, async seen(s) { seen.add(s.phase) } }); res.phases = [...seen]; res.fps = await fps(); const r = rec(); res.balls = r.filter(l => l.ball).map(l => l.ball.how); res.shots = r.filter(l => l.shot).map(l => l.shot.e); res.bowled = r.filter(l => l.ball?.bowl).length; assert(res.balls.length >= 6 && res.shots.length >= 3 && res.bowled === res.balls.length, 'not enough cricket'); assert(res.shots.every(e => Math.abs(e) < 170), 'swing timing is off')
    }
    if (PART === 'bowling') { // two people sharing one phone
      await key('l'); await phones[0].tap('#choices .mate'); await until(tv, () => fs.people.length === 2); await key('2'); await sleep(300); await key('s'); await until(tv, () => fs.mode === 'play'); let pass = 0; await R.play(66000, { async seen(s) { if (s.phase === 'walk') { await sleep(150); pass += /turn/.test(await phones[0].textContent('#big')) } } }); res.passes = pass; res.fps = await fps()
      res.throws = rec().filter(l => l.bowled).map(l => l.bowled.pins); assert(res.throws.length >= 6 && res.throws.some(n => n > 4) && pass >= 2, 'not enough bowling')
    }
    if (PART === 'golf') { // a whole short round, start to finish, by phone
      // ---- a swing without the thumb is only practice, and a thumb slide turns the shot
      await until(tv, () => fs.view.links.phase === 'aim'); await sleep(500); await phones[0].evaluate(() => dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }))); await R.club(phones[0], Date.now() + 900, .6, 'wedge', 0); await sleep(1900); assert.deepEqual(await tv.evaluate(() => [fs.view.links.phase, fs.view.links.who.strokes]), ['aim', 0]); res.practice = true
      await R.play(75000); for (let k = 0; k < 40 && await tv.evaluate(() => fs.mode) === 'play'; k++) await sleep(100); assert.equal(await tv.evaluate(() => fs.mode), 'end', 'the round finished'); res.fps = await fps()
      const r = rec().filter(l => l.golf).map(l => l.golf), off = r.map(g => Math.abs(g.p - g.want)); res.shots = r.length; res.off = +(off.reduce((a, b) => a + b, 0) / off.length).toFixed(3); assert(r.length >= 3 && res.off < .12, 'the bar should follow the arm'); res.card = await tv.evaluate(() => fs.view?.links?.who.card ?? null); assert(wrote('no').some(e => e[2] === 'no thumb' && e[3] > 25), 'a swing that was no shot is written down')
    }
    if (PART === 'crokinole') { // a whole round against Nan, by finger
      const G = () => tv.evaluate(() => { const G = fs.view.crok; return { phase: G.phase, aim: G.aim, place: G.place, left: G.players[0].left, power: G.power } }), ph = phones[0], near = (a, b, e) => assert(Math.abs(a - b) < e, `${a} should be near ${b}`)
      await until(tv, () => fs.view.crok.phase === 'aim'); let a = await G(); await R.flick(ph, 0, 0, 60); await sleep(250); let b = await G(); assert(b.phase === 'aim' && b.aim > a.aim + .05, 'a slide aims and does not shoot'); res.slide = +(b.aim - a.aim).toFixed(3)
      await R.flick(ph, 0, 0, 50, '#rail'); await sleep(250); let c = await G(); assert(c.phase === 'aim' && c.place > b.place + .05, 'the rail moves the disc'); await R.shot('rail'); await R.shot('p-rail', ph)
      await R.flick(ph, .5, 25); await until(tv, () => !['aim', 'flick'].includes(fs.view.crok.phase)); let d = await G(); near(d.power, .5, .08); near(d.aim, c.aim, .02); res.flick = +d.power.toFixed(3); assert.equal(d.left, a.left - 1) // a crooked flick still goes where it was pointed
      await R.play(70000); for (let k = 0; k < 60 && await tv.evaluate(() => fs.mode) === 'play'; k++) await sleep(100); assert.equal(await tv.evaluate(() => fs.mode), 'end', 'the round finished'); res.fps = await fps(); const r = rec(), f = r.filter(l => l.flick?.id && l.flick.want); res.shots = f.length; res.how = r.filter(l => l.flicked).map(l => l.flicked.how); assert(f.length >= 6 && res.how.length === 12, 'six discs each')
      const said = await tv.evaluate(() => window.said); res.rules = said.length; assert(said.length >= 2 && new Set(said).size === said.length, 'each rule once: ' + said)
      // ---- what the recording tells about the thumb, the buttons and why a phone went
      await ph.tap('#choices .lobby'); await sleep(300); await ph.goto(R.U + 'api/info'); await sleep(700); const th = wrote('thumb'); res.thumbs = th.length; res.bytes = Math.round(JSON.stringify(th).length / th.length); for (const k of ['slide', 'rail', 'flick']) assert(th.some(e => e[2] === k && e.length > 8), 'thumb ' + k); assert(res.bytes < 1500); assert(wrote('tap').some(e => e[2] === 'lobby') && wrote('closed').length === 1 && rec().some(l => l.leave), 'taps and leaving')
    }
    if (PART === 'tennis') {
      await R.play(24000, { spread: 55 }); res.direct = await tv.evaluate(() => fs.view.G.best); assert(res.direct >= 3, 'rally too short'); res.fps = await fps(); if (await tv.evaluate(() => fs.mode) !== 'play') { await key('3'); await sleep(300); await key('s'); await until(tv, () => fs.mode === 'play') }
      // ---- cut the direct link: play carries on through the relay
      await phones[0].evaluate(() => window.RTCPeerConnection = undefined); await tv.evaluate(() => { for (const id of fs.phones.keys()) fs.link.cut(id) }); await sleep(300); assert(!(await tv.evaluate(() => [...fs.phones.keys()].some(id => fs.link.direct(id))))); const n = rec().filter(l => l.hit).length; await R.play(14000, { spread: 55 }); res.relayHits = rec().filter(l => l.hit).length - n; assert(res.relayHits >= 2, 'relay play failed')
      // ---- a phone that drops out is covered by a bot, not a freeze
      if (await tv.evaluate(() => fs.mode) !== 'play') { await key('3'); await sleep(300); await key('s'); await until(tv, () => fs.mode === 'play') } await phones[1].context().close(); await until(tv, () => fs.view.lent.size === 1 && fs.view.G.bodies.filter(b => b.owner).length < 4, null, 9000); res.dropout = true
    }
    await R.shot('last')
  }
  assert(!errs.length, errs.join('\n')); res.ok = true
} catch (e) { res.fail = e.message.slice(0, 500); await R.shot('fail').catch(() => {}) } finally { res.errs = errs.slice(0, 5); console.log(JSON.stringify(res)); await R.close(); process.exit(res.ok ? 0 : 1) }
