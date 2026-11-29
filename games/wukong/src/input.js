// Input: keyboard (KeyboardEvent.code, the recorded mapping), gamepad (standard mapping) and mouse.
// Events are queued with their arrival order and drained once per fixed simulation step, so a tap whose press and
// release arrive inside one rendered frame still produces both edges, in order.
const STICK_KEYS = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
const RSTICK_KEYS = { KeyI: [0, -1], KeyK: [0, 1], KeyJ: [-1, 0], KeyL: [1, 0] };
// standard gamepad button index -> the same codes the keyboard uses
const PAD_BUTTONS = { 0: 'Space', 1: 'KeyE', 2: 'KeyQ', 3: 'KeyR', 4: 'KeyZ', 5: 'KeyX', 6: 'KeyC', 7: 'KeyV', 8: 'Backspace', 9: 'Enter', 10: 'KeyF', 11: 'KeyG', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
const GAME_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'Space', 'KeyE', 'KeyQ', 'KeyR', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyF', 'KeyG', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Backspace']);

export class Input {
  constructor() {
    this.queue = [];            // {type:'down'|'up', code}
    this.down = new Set();      // keyboard/pad buttons currently held (after draining)
    this.padDown = new Set();
    this.mouseDX = 0; this.mouseDY = 0;      // accumulated since last step
    this.padL = [0, 0]; this.padR = [0, 0];
    this.pointerLocked = false;
    this.lastDevice = 'keyboard';
    this.element = null;
    this._onKeyDown = (e) => {
      if (!GAME_CODES.has(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.lastDevice = 'keyboard';
      this.queue.push({ type: 'down', code: e.code });
    };
    this._onKeyUp = (e) => {
      if (!GAME_CODES.has(e.code)) return;
      e.preventDefault();
      this.queue.push({ type: 'up', code: e.code });
    };
    this._onBlur = () => { for (const c of this.down) this.queue.push({ type: 'up', code: c }); };
    this._onMouseMove = (e) => {
      if (!this.pointerLocked && !(e.buttons & 2)) return;
      this.mouseDX += e.movementX || 0; this.mouseDY += e.movementY || 0;
    };
    this._onMouseDown = (e) => {
      if (this.element && document.pointerLockElement !== this.element && this.element.requestPointerLock) {
        try { const p = this.element.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* ignore */ }
      }
      this.lastDevice = 'keyboard';
      if (e.button === 0) { this.queue.push({ type: 'down', code: 'KeyQ' }); }
      else if (e.button === 2) { this.queue.push({ type: 'down', code: 'KeyR' }); }
      else if (e.button === 1) { this.queue.push({ type: 'down', code: 'KeyG' }); e.preventDefault(); }
    };
    this._onMouseUp = (e) => {
      if (e.button === 0) this.queue.push({ type: 'up', code: 'KeyQ' });
      else if (e.button === 2) this.queue.push({ type: 'up', code: 'KeyR' });
      else if (e.button === 1) this.queue.push({ type: 'up', code: 'KeyG' });
    };
    this._onLock = () => { this.pointerLocked = !!this.element && document.pointerLockElement === this.element; };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onLock);
    window.addEventListener('mousemove', this._onMouseMove);
  }

  attach(element) {
    this.element = element;
    element.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Poll gamepads into the same event queue (called once per simulation step).
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = null;
    for (const p of pads) { if (p && p.connected) { pad = p; break; } }
    if (!pad) { this.padL[0] = this.padL[1] = this.padR[0] = this.padR[1] = 0; this.padActive = false; return; }
    // Radial dead zone, then a short peak-hold: a stick that drops to zero for a frame or two (sampling noise) keeps
    // its last deflection for up to 5 steps before it is taken as released.
    const lx = pad.axes[0] || 0, ly = pad.axes[1] || 0, rx = pad.axes[2] || 0, ry = pad.axes[3] || 0;
    const hold = (vec, x, y, st) => { if (Math.hypot(x, y) > 0.14) { vec[0] = x; vec[1] = y; st.n = 0; } else if (st.n < 5) { st.n++; } else { vec[0] = 0; vec[1] = 0; } };
    this._hl = this._hl || { n: 99 }; this._hr = this._hr || { n: 99 };
    hold(this.padL, lx, ly, this._hl); hold(this.padR, rx, ry, this._hr);
    this.padActive = true;
    if (this.padL[0] || this.padL[1] || this.padR[0] || this.padR[1]) this.lastDevice = 'gamepad';
    for (const idx in PAD_BUTTONS) {
      const b = pad.buttons[idx]; if (!b) continue;
      const code = 'Pad:' + PAD_BUTTONS[idx];
      const pressed = b.pressed || b.value > 0.5;
      if (pressed && !this.padDown.has(code)) { this.padDown.add(code); this.queue.push({ type: 'down', code: PAD_BUTTONS[idx] }); this.lastDevice = 'gamepad'; }
      else if (!pressed && this.padDown.has(code)) { this.padDown.delete(code); this.queue.push({ type: 'up', code: PAD_BUTTONS[idx] }); }
    }
  }

  // Drain queued edges in arrival order. handler(type, code) is called for every edge.
  drain(handler) {
    const q = this.queue; this.queue = [];
    for (const ev of q) {
      if (ev.type === 'down') { if (this.down.has(ev.code)) continue; this.down.add(ev.code); handler('down', ev.code); }
      else { if (!this.down.has(ev.code)) continue; this.down.delete(ev.code); handler('up', ev.code); }
    }
  }

  held(code) { return this.down.has(code); }
  // any sign of a player: a queued key/button edge, mouse movement, or a deflected stick
  hasActivity() {
    if (this.queue.length || this.mouseDX || this.mouseDY) return true;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) { if (!p || !p.connected) continue; for (const a of p.axes) if (Math.abs(a) > 0.2) return true; for (const b of p.buttons) if (b && (b.pressed || b.value > 0.5)) return true; }
    return false;
  }

  // Left stick as a vector (x right, y forward), from keys or the analog stick. Unit length at full deflection.
  moveVector() {
    let x = 0, y = 0;
    for (const k in STICK_KEYS) if (this.down.has(k)) { x += STICK_KEYS[k][0]; y -= STICK_KEYS[k][1]; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    // A connected stick overrides its keys (the keys are only that stick thresholded at 0.5). Deflection is remapped so
    // that anything past ~0.4 is a full run, as the recorded stick rarely reads above 0.8 at full tilt.
    const px = this.padL[0], py = -this.padL[1]; const pl = Math.hypot(px, py);
    if (pl > 0.001) {
      // radial dead zone for the magnitude, plus a small per-axis gate so a thumb pushed "up" runs straight
      const m = Math.min(1, Math.max(0, (pl - 0.14) / 0.26));
      const gate = (v) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.18);
      let gx = gate(px), gy = gate(py); const gl = Math.hypot(gx, gy);
      if (gl < 1e-4) { gx = px; gy = py; }
      const l2 = Math.hypot(gx, gy);
      return [gx / l2 * m, gy / l2 * m];
    }
    if (this.padActive && this.lastDevice === 'gamepad' && this._hl && this._hl.n < 30) return [0, 0];
    return [x, y];
  }
  // Right stick (x right, y up)
  lookVector() {
    let x = 0, y = 0;
    for (const k in RSTICK_KEYS) if (this.down.has(k)) { x += RSTICK_KEYS[k][0]; y -= RSTICK_KEYS[k][1]; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    const px = this.padR[0], py = -this.padR[1]; const pl = Math.hypot(px, py);
    if (pl > 0.001) return [px, py, true];
    return [x, y, false];
  }
  takeMouse() { const d = [this.mouseDX, this.mouseDY]; this.mouseDX = 0; this.mouseDY = 0; return d; }
}
