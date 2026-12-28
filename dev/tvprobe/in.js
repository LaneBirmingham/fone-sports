// First script on every page of the probe, the game's included: hears every error, watches WebGL from outside and sends it all home. Plain old syntax, so an old TV can run it.
(function () {
  var q = new URLSearchParams(location.search), me = (q.get('tvprobe') || '').split('~'), run = me[0] || 'loose', step = me[1] || 'start', next = q.get('tvnext'), secs = +(q.get('secs') || 18), how = (me[2] || '').split('.'), die = q.get('die') || '', src = document.currentScript.src, home = src.slice(0, src.lastIndexOf('/') + 1), t0 = performance.timeOrigin
  var P = window.tvprobe = { run: me[1] ? run : '', home: home, step: step, q: q }, has = function (x) { return how.indexOf(x) >= 0 }, start = +(me[3] || t0), clock = function () { return Math.round(performance.timeOrigin + performance.now() - P.start) }; P.start = start
  var text = function (x) { try { if (x instanceof Error) return (x.name + ': ' + x.message + '\n' + (x.stack || '')).slice(0, 1500); return (typeof x === 'object' && x ? JSON.stringify(x) || String(x) : String(x)).slice(0, 3000) } catch (e) { return String(x).slice(0, 3000) } }; P.text = text
  var post = function (o) { var b = JSON.stringify(o); return fetch(home + 'log', { method: 'POST', body: b, keepalive: b.length < 50000 }).then(function () {}, function () {}) }
  /** sends one line. Wait for it before anything that may bring the page down. */
  var say = P.say = function (k, o) { return post(Object.assign({ run: P.run || 'loose', step: P.step, t: clock(), k: k }, o)) }

  // every error and message, the same one at most five times
  var seen = {}, errors = P.errors = [], often = function (k, m, o) { var id = k + m.slice(0, 200); seen[id] = (seen[id] || 0) + 1; if (seen[id] <= 5) say(k, Object.assign({ text: m, n: seen[id] }, o)); if (k !== 'console' && seen[id] === 1) errors.push(m.split('\n')[0]) }
  addEventListener('error', function (e) { if (e.message) often('error', e.message + '\n' + (e.error && e.error.stack || ''), { from: (e.filename || '').split('/').pop() + ':' + e.lineno + ':' + e.colno }); else if (e.target && e.target !== window) often('error', 'could not load ' + (e.target.src || e.target.href || e.target.tagName)) }, true)
  addEventListener('unhandledrejection', function (e) { often('rejected', text(e.reason)) })
  ;['log', 'info', 'warn', 'error', 'debug'].forEach(function (n) { var was = console[n]; console[n] = function () { try { often(n === 'error' ? 'conserror' : 'console', [].map.call(arguments, text).join(' '), { level: n }) } catch (e) {} return was.apply(console, arguments) } })
  addEventListener('securitypolicyviolation', function (e) { often('error', 'blocked by policy: ' + e.violatedDirective + ' ' + e.blockedURI) })
  addEventListener('pagehide', function () { P.gone = true }); document.addEventListener('visibilitychange', function () { if (!P.gone && P.run !== 'loose') say('visible', { state: document.visibilityState }) })
  // a second thread that still speaks when this one is stuck
  try { var w = new Worker(URL.createObjectURL(new Blob(['var last=Date.now(),c,told=0;onmessage=function(e){c=e.data;last=Date.now();told=0};setInterval(function(){var d=Date.now()-last;if(c&&d>2500&&d-told>2500){told=d;fetch(c.u,{method:"POST",body:JSON.stringify({run:c.run,step:c.step,t:c.t+d,k:"stuck",ms:d})}).catch(function(){})}},500)'], { type: 'text/javascript' }))), beat = function () { w.postMessage({ u: home + 'log', run: P.run || 'loose', step: P.step, t: clock() }) }; beat(); setInterval(beat, 500) } catch (e) { say('note', { text: 'no worker: ' + text(e) }) }

  /** how a canvas looks right now: a small picture, its middle colour and how much it varies. Only true in the task that drew it. */
  P.look = function (c, big) {
    var W = big ? 160 : 96, H = Math.max(1, Math.round(W * c.height / Math.max(1, c.width))), s = document.createElement('canvas'), o = { w: c.width, h: c.height }; s.width = W; s.height = H
    try { var x = s.getContext('2d'); x.drawImage(c, 0, 0, W, H); var d = x.getImageData(0, 0, W, H).data, n = W * H, m = [0, 0, 0, 0], v = 0, i, j; for (i = 0; i < d.length; i++) m[i % 4] += d[i] / n; for (i = 0; i < d.length; i += 4) for (j = 0; j < 3; j++) v += Math.pow(d[i + j] - m[j], 2) / n / 3; o.mean = m.map(Math.round); o.spread = Math.round(Math.sqrt(v) * 10) / 10; o.what = m[3] < 8 ? 'nothing drawn' : o.spread < 3 ? 'one flat colour' : 'a picture'; x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#f0f'; x.fillRect(0, 0, W, H); o.jpg = s.toDataURL('image/jpeg', .7) } catch (e) { o.failed = text(e) }
    return o
  }
  P.ERR = { 1280: 'INVALID_ENUM', 1281: 'INVALID_VALUE', 1282: 'INVALID_OPERATION', 1285: 'OUT_OF_MEMORY', 1286: 'INVALID_FRAMEBUFFER_OPERATION', 37442: 'CONTEXT_LOST' }
  /** nine points straight from the screen buffer, not by way of the canvas */
  P.points = function (gl) { var o = [], b = new Uint8Array(4), f = gl.getParameter(gl.FRAMEBUFFER_BINDING), i; gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (i = 0; i < 9; i++) { gl.readPixels(Math.floor(gl.drawingBufferWidth * (1 + i % 3 * 2) / 6), Math.floor(gl.drawingBufferHeight * (1 + (i / 3 | 0) * 2) / 6), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); o.push([].slice.call(b).join(' ')) } gl.bindFramebuffer(gl.FRAMEBUFFER, f); return o }

  // large plain words, over whatever the page shows
  var bar = P.bar = document.createElement('div'); bar.style.cssText = 'position:fixed;left:50%;top:0;transform:translateX(-50%);z-index:99999;background:#000;color:#fff;font:700 3.4vh/1.3 sans-serif;padding:.4em .9em;border-radius:0 0 .5em .5em;white-space:pre;text-align:center'
  P.tell = function (s) { if (!bar.isConnected) document.documentElement.appendChild(bar); bar.textContent = s }
  if (!run || run === 'loose' || !me[1]) return

  /* ---------- from here on only on the game's own page ---------- */
  var ctxs = [], frames = 0, drawn = 0, gaps = [], last = 0, linking = 0, longest = 0, shows = [700, 2500, 6000, 11000, secs * 1000 - 1500], began = performance.now()
  if (has('720') || has('540')) { var ratio = (has('720') ? 720 : 540) / innerHeight; try { Object.defineProperty(window, 'devicePixelRatio', { get: function () { return ratio } }) } catch (e) { say('note', { text: 'size stays: ' + text(e) }) } }
  var get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, a) {
    if (!/webgl/.test(kind)) return get.apply(this, arguments)
    var c = this, why = '', i; for (i = 0; i < ctxs.length; i++) if (ctxs[i].c === c) return get.apply(c, arguments)
    a = Object.assign({}, a); if (has('noaa') || die === 'noaa') a.antialias = false; if (has('opaque')) a.alpha = false
    c.addEventListener('webglcontextcreationerror', function (e) { why = e.statusMessage; say('glrefused', { kind: kind, why: why }) }); c.addEventListener('webglcontextlost', function (e) { errors.push('WebGL context lost'); say('gllost', { why: e.statusMessage || '', frames: frames }) }); c.addEventListener('webglcontextrestored', function () { say('glback') })
    var gl = die === 'webgl' || die === 'webgl2' && kind === 'webgl2' ? null : get.call(c, kind, a); say('glmade', { kind: kind, asked: a, got: gl && gl.getContextAttributes(), why: why }); if (!gl) { errors.push(kind + ' refused' + (why ? ': ' + why : '')); return gl }
    var x = { c: c, gl: gl, progs: [], bad: 0, waited: 0, calls: 0 }; ctxs.push(x); watch(x); return gl
  }
  function watch(x) {
    var gl = x.gl, wrap = function (n, f) { var was = gl[n]; gl[n] = function () { return f.call(gl, was, arguments) } }
    if (die === 'shaders') wrap('shaderSource', function (was, a) { return was.call(gl, a[0], a[1] + '\nbroken on purpose') })
    if (die === 'throw') wrap('clear', function () { throw new Error('on purpose: clear') })
    if (die === 'throw-shadow') wrap('bindFramebuffer', function (was, a) { if (a[1]) throw new Error('on purpose: no other buffers'); return was.apply(gl, a) })
    wrap('linkProgram', function (was, a) { x.progs.push(a[0]); was.apply(gl, a) })
    ;['getProgramParameter', 'getProgramInfoLog', 'getShaderParameter', 'getShaderInfoLog'].forEach(function (n) { wrap(n, function (was, a) { var t = performance.now(), r = was.apply(gl, a), d = performance.now() - t; linking += d; longest = Math.max(longest, d); return r }) })
    ;['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'].forEach(function (n) { if (gl[n]) wrap(n, function (was, a) { x.calls++; return was.apply(gl, a) }) })
  }
  /** every program once, with what the driver says about the ones that failed */
  function shaders(x) { var gl = x.gl, bad = 0, warn = []; x.progs.forEach(function (p, i) { if (gl.isProgram(p) && !gl.getProgramParameter(p, gl.LINK_STATUS)) { bad++; say('shader', { program: i, link: text(gl.getProgramInfoLog(p)), parts: (gl.getAttachedShaders(p) || []).map(function (s) { return { ok: gl.getShaderParameter(s, gl.COMPILE_STATUS), log: text(gl.getShaderInfoLog(s)), end: (gl.getShaderSource(s) || '').slice(-300) } }) }) } else { var l = gl.getProgramInfoLog(p); if (l) warn.push(l.slice(0, 200)) } }); if (bad) errors.push(bad + ' of ' + x.progs.length + ' shaders failed'); x.bad = bad; say('shaders', { programs: x.progs.length, failed: bad, warnings: warn.slice(0, 5), waited: Math.round(linking), longest: Math.round(longest) }) }
  var best = '', made = 0, gls = []
  function after() { // still in the task that drew
    var T = performance.now() - began; ctxs.forEach(function (x) {
      var c = x.c, gl = x.gl; if (!c.isConnected && ctxs.length > 1) return; if (x.calls && !x.first) { x.first = true; say('firstdraw', { calls: x.calls, ms: Math.round(T), waited: Math.round(linking) }); if (die === 'lost') gl.getExtension('WEBGL_lose_context').loseContext() } if (die === 'lost-late' && T > 5000 && !x.killed) { x.killed = true; gl.getExtension('WEBGL_lose_context').loseContext() }
      if (frames < 4 || frames % 60 === 0) { var e = gl.getError(); if (e) { e = P.ERR[e] || e; if (gls.indexOf(e) < 0) { gls.push(e); errors.push('WebGL says ' + e); say('glerror', { code: e, frame: frames }) } } }
      if (shows.length && T > shows[0] && x.first) { shows.shift(); if (!x.checked) { x.checked = true; shaders(x) } var o = P.look(c), r = c.getBoundingClientRect(), s = getComputedStyle(c), i = window.fs && fs.stage && fs.stage.r && fs.stage.r.info; try { o.points = P.points(gl) } catch (e) { o.points = text(e) }
        best = o.what || 'could not be read'; say('picture', Object.assign(o, { lost: gl.isContextLost(), calls: x.calls, three: i && { calls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, programs: i.programs && i.programs.length }, box: [r.left, r.top, r.width, r.height].map(Math.round), css: [s.display, s.visibility, s.opacity, s.position, s.zIndex].join(' '), over: document.elementsFromPoint(innerWidth / 2, innerHeight / 2).map(function (e) { return e.id || e.tagName }).slice(0, 6) })) }
      x.calls = 0
    })
  }
  var raf = window.requestAnimationFrame; window.requestAnimationFrame = function (f) { return raf.call(window, function (t) { if (!frames++) say('firstframe'); if (last) gaps.push(t - last); last = t; try { f(t) } finally { try { after() } catch (e) { often('probe', text(e)) } } }) }
  if (die === 'hidden') { var st = document.createElement('style'); st.textContent = 'canvas{visibility:hidden!important}'; document.documentElement.appendChild(st) }
  var fps = 0, all = []; setInterval(function () { var g = gaps; gaps = []; g.sort(function (a, b) { return a - b }); fps = g.length; all.push(fps); say('fps', { fps: fps, middle: Math.round(g[g.length >> 1] || 0), worst: Math.round(g[g.length - 1] || 0), heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : undefined }) }, 1000)
  setInterval(function () { P.tell(q.get('tvname') + '\n' + (ctxs.length ? 'drawn: ' + (best || 'nothing yet') + ', ' + fps + ' a second' : 'no WebGL yet') + (errors.length ? '\n' + errors[errors.length - 1].slice(0, 60) : '')) }, 500); P.tell(q.get('tvname'))
  say('open', { address: location.search.replace(/[?&](tvprobe|tvnext|tvname)=[^&]*/g, ''), size: [innerWidth, innerHeight], ratio: devicePixelRatio, how: me[2] })
  setTimeout(function () { // hand over to the next page, whatever happened here
    var ok = all.slice(3).sort(function (a, b) { return a - b }), words = (document.body && document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300); var go = function () { location.replace(next) }
    if (ctxs[0] && !ctxs[0].checked) try { shaders(ctxs[0]) } catch (e) {}
    say('result', { name: q.get('tvname'), made: ctxs.length > 0, lost: ctxs.some(function (x) { return x.gl.isContextLost() }), picture: best || 'nothing drawn', fps: ok[ok.length >> 1] || 0, frames: frames, errors: errors.slice(0, 6), words: words }).then(go); setTimeout(go, 2000)
  }, secs * 1000)
})()
