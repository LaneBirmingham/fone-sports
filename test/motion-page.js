// Runs in the page for test/motion.mjs: the real game on a clock of its own, one picture at a time, so that the same second looks the same every time and at any frame rate.
// Every picture is measured: where each joint of everybody in it is, and what it did since the one before.
(() => {
  const M = window.motion = {}, V = p => [p.x, p.y, p.z], sub = (a, b) => a.map((n, i) => n - b[i]), len = a => Math.hypot(...a), dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0), add = (a, b, k = 1) => a.map((n, i) => n + b[i] * k), unit = a => { const l = len(a) || 1; return a.map(n => n / l) }
  const turn = (q, [x, y, z]) => { const { x: a, y: b, z: c, w } = q, ix = w * x + b * z - c * y, iy = w * y + c * x - a * z, iz = w * z + a * y - b * x, iw = -a * x - b * y - c * z; return [ix * w - iw * a - iy * c + iz * b, iy * w - iw * b - iz * a + ix * c, iz * w - iw * c - ix * b + iy * a] }, back = q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w })
  let t = 0, asked = [], s = 7; const real = performance.now.bind(performance), ask = window.requestAnimationFrame.bind(window)
  Math.random = () => (s = s * 16807 % 2147483647) / 2147483647
  /** from now on time only passes in step() */
  M.stop = () => { t = Math.max(6e4, real()); performance.now = () => t; window.requestAnimationFrame = f => asked.push(f); fs.stage.hold = true; return new Promise(ok => ask(() => ask(ok))) }
  M.now = () => t; M.seed = n => { s = n }; M.rnd = () => Math.random()
  /** what the phones would send, given the clock */ M.play = null; /** how each phone is held: (id, t) => [x, y, z, w] */ M.hold = null
  const press = () => { for (const p of fs.phones.values()) { p.on = p.ready = true; p.heard = p.touched = t; p.hid = 0; const q = M.hold?.(p.id, t); p.q = q ?? p.q ?? [0, 0, 0, 1]; p.qAt = M.hold && !q ? -1e9 : t; p.yaw ??= 0 } }
  M.step = dt => { t += dt; press(); if (fs.view && fs.mode === 'play') M.play?.(fs.view, t); const f = asked; asked = []; for (const g of f) g(t); if (M.on) M.look(dt) }

  /* ---------- measuring ---------- */
  M.on = false; let was = new Map(); M.rows = []; M.names = []
  const everyone = () => [...[...fs.bodies.values()].map((p, i) => ['p' + i, p]), ...fs.locals.map((p, i) => ['l' + i, p])], TOE = [0, -.055, .15], HEEL = [0, -.055, -.09]
  /** everything about one body in one picture, in the yard and in its own space */
  const read = p => {
    const b = p.body, m = p.g.matrixWorld.elements, W = ([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]], o = { act: p.act, kind: p.kind, at: V(p.g.position), W: {}, L: {} }, put = (n, v) => { o.L[n] = v; o.W[n] = W(v) }
    put('hip', V(b.hip)); put('chest', V(b.chest)); put('head', V(p.rig.head.position)); b.arms.forEach((a, i) => { put('elbow' + i, V(a.j)); put('hand' + i, V(a.b)); put('shoulder' + i, V(a.a)) }); b.legs.forEach((l, i) => { put('knee' + i, V(l.j)); put('foot' + i, V(l.foot)); put('ankle' + i, V(l.b)); put('thigh' + i, V(l.a)); put('toe' + i, add(V(l.foot), turn(l.q, TOE))); put('heel' + i, add(V(l.foot), turn(l.q, HEEL))) })
    if (!['none', 'ball', 'phone'].includes(p.kind)) { const L = p.kind === 'bat' ? .84 : p.kind === 'racket' ? .7 : .8, q = p.item.quaternion, a = V(p.item.position); o.axis = turn(q, [0, 1, 0]); o.grip = a; o.long = L; o.W.tip = add(a, o.axis, L); o.W.mid = add(a, o.axis, L * .5) }
    const lim = (a, j, b) => { const mid = add(a, b).map(n => n / 2), n = sub(j, mid); return { bend: len(n), way: unit(n), long: len(sub(b, a)) } }; o.limb = [0, 1].flatMap(i => [['elbow' + i, lim(o.L['shoulder' + i], o.L['elbow' + i], o.L['hand' + i])], ['knee' + i, lim(o.L['thigh' + i], o.L['knee' + i], o.L['ankle' + i])]])
    // how deep an arm or the held thing is inside the chest or the head, metres
    const up = unit(sub(o.L.chest, o.L.hip)), qc = back(b.qc), qh = back(p.rig.head.quaternion), Wback = v => { const d = sub(v, o.at), c = Math.cos(-p.g.rotation.y), n = Math.sin(-p.g.rotation.y); return [d[0] * c + d[2] * n, d[1], -d[0] * n + d[2] * c] }
    const deep = v => { const d = sub(v, o.L.hip), k = dot(d, up) / len(sub(o.L.chest, o.L.hip)); let D = 0; if (k > -.05 && k < 1.22) { const x = turn(qc, sub(v, add(o.L.hip, sub(o.L.chest, o.L.hip), k))), r = Math.hypot(x[0] / .225, x[2] / .165); D = Math.max(0, (1 - r) * .17) } const h = turn(qh, sub(v, o.L.head)), r = Math.hypot(h[0] / .262, h[1] / .285, h[2] / .258); return Math.max(D, (1 - r) * .26, 0) }
    o.deep = { arm: 0, held: 0 }; for (const i of [0, 1]) for (const k of [.35, .7, 1]) o.deep.arm = Math.max(o.deep.arm, deep(add(o.L['elbow' + i], sub(o.L['hand' + i], o.L['elbow' + i]), k))); if (o.axis) for (const k of [.3, .5, .7, .9, 1]) o.deep.held = Math.max(o.deep.held, deep(Wback(add(o.grip, o.axis, o.long * k))))
    o.off = p.both && o.axis ? Math.max(0, len(sub(sub(o.W.hand1, o.grip), o.axis.map(n => n * dot(sub(o.W.hand1, o.grip), o.axis))))) : 0; o.under = o.axis ? Math.max(0, -Math.min(o.W.tip[1], o.W.mid[1])) : 0; return o
  }
  const PARTS = ['hip', 'chest', 'head', 'hand0', 'hand1', 'elbow0', 'elbow1', 'knee0', 'knee1', 'foot0', 'foot1', 'mid', 'tip']
  /** one row for everybody in every picture. v: m/s of each part, a: how much that changed since the picture before, m/s; the rest are metres, m/s and degrees */
  M.look = dt => {
    if (fs.view?.rep || M.skipped) { M.skipped = !!fs.view?.rep; was.clear(); return } // a replay is the same pictures again
    for (const [name, p] of everyone()) {
      if (!p.g.visible || !p.body) { was.delete(name); continue } const now = read(p), old = was.get(name); was.set(name, now); if (!old || old.kind !== now.kind) continue; const h = dt / 1000, v = {}, a = {}
      if (len(sub(now.at, old.at)) > .9) { was.delete(name); continue } // put somewhere else, not moved
      for (const k of PARTS) if (now.W[k]) { now.v ??= {}; now.v[k] = sub(now.W[k], old.W[k]).map(n => n / h); v[k] = len(now.v[k]); if (old.v?.[k]) a[k] = len(sub(now.v[k], old.v[k])) }
      let slide = 0, flip = 0; for (const i of [0, 1]) { const q = ['toe', 'heel'].map(n => [now.W[n + i], old.W[n + i]]).filter(([a, b]) => a[1] < .014 && b[1] < .014).map(([a, b]) => Math.hypot(a[0] - b[0], a[2] - b[2]) / h); if (q.length) slide = Math.max(slide, Math.min(...q)) }
      now.limb.forEach(([, l], i) => { const w = old.limb[i][1]; if (l.bend > .045 && w.bend > .045) flip = Math.max(flip, Math.acos(Math.min(1, Math.max(-1, dot(l.way, w.way)))) * 57.3) }); const stretch = Math.max(...now.limb.map(([n, l]) => l.long - (n[0] === 'e' ? .64 : .75)), 0)
      M.rows.push({ t: +t.toFixed(1), who: name, act: now.act.replace(/[\d.]+$/, ''), full: now.act, v, a, slide, flip, stretch, deep: now.deep, off: now.off, under: now.under, at: now.at, yaw: p.g.rotation.y, L: now.L, moved: Math.hypot(now.at[0] - old.at[0], now.at[2] - old.at[2]) / h })
    }
  }

  /* ---------- film strips ---------- */
  let sheet = null, sx, cols, w, h, n = 0
  /** c across, each a by b */ M.reel = (c, rows, a, b) => { sheet = document.createElement('canvas'); cols = c; w = a; h = b; sheet.width = c * a; sheet.height = rows * b; sx = sheet.getContext('2d'); n = 0 }
  /** puts the picture just drawn on the strip. close: a body to look at from beside, else what the players see; crop: the part of it around that body */
  M.snap = (p, { close = false, side = 1, far = 4.6, crop = 0, label = '' } = {}) => {
    if (n >= cols * sheet.height / h) return false; const S = fs.stage, R = S.r, c = S.views[0].cam, e = R.domElement, x = n % cols * w, y = Math.floor(n / cols) * h, g = p?.g.position; n++
    if (close) { const k = c.clone(), a = typeof close === 'number' ? close : .5; k.fov = 28; k.aspect = e.width / e.height; k.position.set(g.x + Math.sin(a) * far, 1.5, g.z + Math.cos(a) * far); k.lookAt(g.x, .95, g.z); k.updateProjectionMatrix(); k.updateMatrixWorld(); R.setScissorTest(false); R.setViewport(0, 0, S.w, S.h); R.render(S.scene, k); const W = e.height * w / h; sx.drawImage(e, (e.width - W) / 2, 0, W, e.height, x, y, w, h) }
    else if (crop) { const v = g.clone(); v.y = 1; v.project(c); const H = e.height * crop, W = H * w / h, X = Math.min(e.width - W, Math.max(0, (v.x + 1) / 2 * e.width - W / 2)), Y = Math.min(e.height - H, Math.max(0, (1 - v.y) / 2 * e.height - H * .55)); sx.drawImage(e, X, Y, W, H, x, y, w, h) } else sx.drawImage(e, x, y, w, h)
    sx.fillStyle = '#0008'; sx.fillRect(x, y, w, 13); sx.fillStyle = '#fff'; sx.font = '10px sans-serif'; sx.fillText(label, x + 3, y + 10); return true
  }
  /** sets this reel aside, or goes back to one */ M.keep = o => { if (o) [sheet, sx, cols, w, h, n] = o; return [sheet, sx, cols, w, h, n] }
  M.print = () => sheet.toDataURL('image/jpeg', .86)
})()
