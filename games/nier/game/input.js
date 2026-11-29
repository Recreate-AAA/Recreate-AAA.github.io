// Keyboard and mouse, read the same way whether a person or a replay sends the events: physical key codes,
// movementX/Y of the mouse (with or without pointer lock) and the two buttons. Every event keeps the moment it
// happened (its own timeStamp, on the page's clock); the simulation takes, at each of its steps, the events up to that
// step's moment. So what a step sees depends on when things were pressed and not on when the page happened to draw.
export function createInput(canvas) {
  const raw = new Set(), rawButtons = new Set();           // as the events arrive: to tell a held key's repeats from presses
  const held = new Set(), buttons = new Set(), queue = []; // as the simulation has taken them
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyV', 'KeyQ', 'ControlLeft', 'ControlRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
  const when = e => { const now = performance.now(), t = e && e.timeStamp; return typeof t === 'number' && t > 0 && Math.abs(t - now) < 2000 ? t : now; };
  addEventListener('keydown', e => {
    if (GAME_KEYS.has(e.code) && e.preventDefault) e.preventDefault();
    if (e.repeat || raw.has(e.code)) return;             // a held key repeats; only its first event is a press
    raw.add(e.code); queue.push({ type: 'down', code: e.code, t: when(e) });
  });
  addEventListener('keyup', e => {
    if (GAME_KEYS.has(e.code) && e.preventDefault) e.preventDefault();
    if (!raw.has(e.code)) return;
    raw.delete(e.code); queue.push({ type: 'up', code: e.code, t: when(e) });
  });
  addEventListener('mousemove', e => { const dx = e.movementX || 0, dy = e.movementY || 0; if (dx || dy) queue.push({ type: 'move', dx, dy, t: when(e) }); });
  addEventListener('mousedown', e => {
    if (e.isTrusted && canvas && document.pointerLockElement !== canvas) { try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* the lock is a comfort, never a condition */ } }
    if (rawButtons.has(e.button)) return;
    rawButtons.add(e.button); queue.push({ type: 'down', code: 'Mouse' + e.button, t: when(e) });
  });
  addEventListener('mouseup', e => { if (!rawButtons.has(e.button)) return; rawButtons.delete(e.button); queue.push({ type: 'up', code: 'Mouse' + e.button, t: when(e) }); });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('blur', () => { const t = performance.now(); for (const code of raw) queue.push({ type: 'up', code, t }); raw.clear(); for (const b of rawButtons) queue.push({ type: 'up', code: 'Mouse' + b, t }); rawButtons.clear(); });
  return {
    held, buttons,
    isDown: code => held.has(code) || buttons.has(code),
    // what happened up to the moment `upTo` (page clock, ms) and has not been taken yet: presses and releases in
    // order, and the mouse's travel
    take(upTo) {
      const events = []; let dx = 0, dy = 0, n = 0;
      while (n < queue.length && queue[n].t <= upTo) {
        const e = queue[n++];
        if (e.type === 'move') { dx += e.dx; dy += e.dy; continue; }
        const set = e.code.startsWith('Mouse') ? buttons : held;
        if (e.type === 'down') set.add(e.code); else set.delete(e.code);
        events.push(e);
      }
      queue.splice(0, n);
      return { events, dx, dy };
    },
    reset() { queue.length = 0; held.clear(); buttons.clear(); },
  };
}
