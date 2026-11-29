// Sound: the recordings' own takes, played from what happens in the game. One AudioContext; nothing here waits for
// a click, and nothing in the game waits for sound.
//
// A take belongs to a moment of the game, so it is kept to the game's clock (the page's, as the simulation is): begin(now)
// gives each frame's time, play() starts a take at that time (or a little after it), and end() checks every sounding
// take against it. While the card's clock and the game's agree, a take simply plays. When the game runs slower than
// the card (a replay filmed frame by frame, a stalled page) the take is played in short overlapping pieces from where
// the game's clock has it, so that it still sounds at the right pitch and lasts as long, in game time, as it should.
const BED = { bed: 'sounds/bed.flac' };      // (the takes are FLAC: the samples of the WAV files they were cut as, in less room)
const GRAIN = 0.055, CROSS = 0.012, AHEAD = 16, DRIFT = 0.06;

export function createAudio(base = './') {
  const AC = window.AudioContext || window.webkitAudioContext;
  const nothing = { ready: Promise.resolve(), takes: {}, begin() {}, end() {}, play() { return null; }, loop() {}, level() {}, stop() {}, cut() {}, names: () => [] };
  if (!AC) return nothing;
  let ctx; try { ctx = new AC(); } catch (err) { return nothing; }
  const master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
  const buffers = {}, takes = {}, loops = {}, voices = [];
  const wake = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
  wake(); for (const ev of ['keydown', 'mousedown', 'mousemove']) addEventListener(ev, wake, { passive: true });
  const load = (name, file) => fetch(base + file).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(file))).then(a => ctx.decodeAudioData(a)).then(b => { buffers[name] = b; }).catch(() => { /* a missing take stays silent */ });
  const ready = Promise.all([
    ...Object.entries(BED).map(([n, f]) => load(n, f)),
    fetch(base + 'assets/audio/takes.json').then(r => r.ok ? r.json() : {}).catch(() => ({})).then(list => { Object.assign(takes, list); return Promise.all(Object.entries(list).map(([n, t]) => load(n, t.file))); }),
  ]);

  // the game's clock against the card's: 1 while the page keeps up, less while its frames take longer than they last
  let now = performance.now(), pace = 1, lastNow = null, lastAt = null;
  function begin(t) { now = t; }

  function source(v, when, offset, span) {
    const src = ctx.createBufferSource(); src.buffer = v.buffer; src.playbackRate.value = v.rate;
    const env = ctx.createGain(); src.connect(env); env.connect(v.out);
    if (span === undefined) { env.gain.value = 1; src.start(when, offset); return { src, env, t0: when, t1: Infinity }; }
    const len = span / v.rate, x = Math.min(CROSS, len / 2);
    env.gain.setValueAtTime(0, when); env.gain.linearRampToValueAtTime(1, when + x);
    env.gain.setValueAtTime(1, when + len - x); env.gain.linearRampToValueAtTime(0, when + len);
    src.start(when, offset, span); src.stop(when + len + 0.01);
    return { src, env, t0: when, t1: when + len };
  }
  function quiet(g, at) {                                  // a piece that is sounding dies away in a moment; one that has not begun never does
    try {
      if (g.t1 <= at) return;
      if (g.t0 > at) { g.env.gain.cancelScheduledValues(0); g.env.gain.value = 0; g.src.stop(); return; }
      if (g.env.gain.cancelAndHoldAtTime) g.env.gain.cancelAndHoldAtTime(at); else { const held = g.env.gain.value; g.env.gain.cancelScheduledValues(at); g.env.gain.setValueAtTime(held, at); }
      g.env.gain.linearRampToValueAtTime(0, at + 0.008); g.src.stop(at + 0.012);
    } catch (err) { /* already over */ }
  }

  // a take, `delay` seconds from now on the game's clock (a take's own delay, from takes.json, when none is given)
  function play(name, { gain = 1, rate = 1, delay, pan = 0 } = {}) {
    const buffer = buffers[name]; if (!buffer) return null;
    const wait = Math.max(0, delay !== undefined ? delay : (takes[name] && takes[name].delay) || 0);
    const out = ctx.createGain(); out.gain.value = gain;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; out.connect(p); p.connect(master); } else out.connect(master);
    const v = { name, buffer, rate, out, t0: now + wait * 1000, length: buffer.duration / rate, pieces: [], plain: pace > 0.8, a0: ctx.currentTime + wait };
    if (v.plain) v.pieces.push(source(v, v.a0, 0));
    voices.push(v);
    return v;
  }

  function end() {
    const at = ctx.currentTime, running = ctx.state === 'running';
    if (lastNow !== null && at - lastAt > 0.004 && now > lastNow) pace += (Math.min(1.5, (now - lastNow) / 1000 / (at - lastAt)) - pace) * 0.5;
    lastNow = now; lastAt = at;
    for (let i = voices.length - 1; i >= 0; i--) {
      const v = voices[i], pos = (now - v.t0) / 1000;      // how far into the take the game is
      if (pos >= v.length || v.cut) { for (const g of v.pieces) quiet(g, at); voices.splice(i, 1); setTimeout(() => { try { v.out.disconnect(); } catch (err) { /* gone */ } }, 300); continue; }
      if (!running) continue;
      if (v.plain && Math.abs((at - v.a0) - pos) > DRIFT) v.plain = false;
      if (v.plain) continue;
      for (const g of v.pieces) quiet(g, at);
      v.pieces.length = 0;
      if (pos < 0) continue;
      const offset = pos * v.rate, span = Math.min(GRAIN, v.buffer.duration - offset); if (span < 0.004) continue;
      const stride = (span - Math.min(CROSS, span / 2)) / v.rate;
      for (let k = 0; k < AHEAD; k++) v.pieces.push(source(v, at + k * stride, offset, span));
    }
  }

  // the steady sounds: each loops for as long as the page is open, and only its level changes
  function loop(name, gain = 0) {
    if (loops[name] || !buffers[name]) return;
    const g = ctx.createGain(); g.gain.value = gain; g.connect(master);
    const src = ctx.createBufferSource(); src.buffer = buffers[name]; src.loop = true; src.connect(g); src.start();
    loops[name] = { src, g, gain };
  }
  function level(name, gain, time = 0.12) {
    const l = loops[name]; if (!l || Math.abs(l.gain - gain) < 1e-4) return;
    l.gain = gain; l.g.gain.cancelScheduledValues(ctx.currentTime); l.g.gain.setTargetAtTime(gain, ctx.currentTime, Math.max(0.005, time / 3));
  }
  function stop(name) { for (const v of voices) if (v.name === name) v.cut = true; }
  function cut() { for (const v of voices) v.cut = true; end(); }

  return {
    ctx, ready, takes, buffers, begin, end, play, loop, level, stop, cut,
    names() { return [...Object.keys(loops).filter(n => loops[n].gain > 0.01), ...voices.filter(v => now >= v.t0).map(v => v.name)]; },
  };
}
