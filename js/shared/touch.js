// Phone / tablet controls for the first-person games, laid out like Minecraft Pocket Edition:
//   bottom left  an arrow pad (forward, back, left, right); the button in its centre: tap once = jump, tap twice = crouch
//   bottom right two buttons: "left click" (use / throw / place) and "right click" (pick up / make / buy)
//   anywhere else drag to look round; the crosshair stays in the middle; a pause button top right
// The game reads `move` ({f, s} in -1..1) every frame and gets callbacks for the rest.
export const isTouch = () => (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches
  || new URLSearchParams(location.search).has('touch');

export class TouchControls {
  // opts: { onLook(dx, dy), onJump(), onCrouch(), onPrimary(down), onSecondary(down), onPause(), labels: {primary, secondary}, extra: [{label, on}] }
  constructor(opts) {
    this.o = opts; this.move = { f: 0, s: 0 };
    const root = this.root = document.createElement('div'); root.className = 'touch-ui';
    root.innerHTML = `
      <div class="t-pad">
        <button class="t-arrow t-up" data-d="up">▲</button>
        <button class="t-arrow t-left" data-d="left">◀</button>
        <button class="t-mid" title="Tap: jump · Double tap: crouch">⤒</button>
        <button class="t-arrow t-right" data-d="right">▶</button>
        <button class="t-arrow t-down" data-d="down">▼</button>
      </div>
      <div class="t-acts">
        <button class="t-btn t-sec">${opts.labels?.secondary || 'Right click'}</button>
        <button class="t-btn t-pri">${opts.labels?.primary || 'Left click'}</button>
      </div>
      <div class="t-extra"></div>
      <button class="t-pause">❚❚</button>
      <div class="t-cross"></div>`;
    document.getElementById('game-root').appendChild(root);
    for (const e of opts.extra || []) { const b = document.createElement('button'); b.className = 't-btn t-small'; b.textContent = e.label; b.addEventListener('touchstart', ev => { ev.preventDefault(); e.on(); }); root.querySelector('.t-extra').appendChild(b); }
    this.dirs = new Set();
    // arrow pad: each touch keeps its own arrow; sliding a finger across the pad switches arrows
    const pad = root.querySelector('.t-pad');
    this.padTouches = new Map();
    const arrowAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.dataset && el.dataset.d ? el.dataset.d : null; };
    const refresh = () => {
      this.dirs = new Set(this.padTouches.values());
      this.move.f = (this.dirs.has('up') ? 1 : 0) - (this.dirs.has('down') ? 1 : 0);
      this.move.s = (this.dirs.has('right') ? 1 : 0) - (this.dirs.has('left') ? 1 : 0);
      if (!this.dirs.has('up')) this.sprint = false;
      pad.classList.toggle('sprinting', this.sprint);
      pad.querySelectorAll('.t-arrow').forEach(b => b.classList.toggle('on', this.dirs.has(b.dataset.d)));
    };
    // double-tap the forward arrow (and keep holding it) to sprint
    this.sprint = false; let lastUp = 0;
    pad.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) { const d = arrowAt(t.clientX, t.clientY); if (d) this.padTouches.set(t.identifier, d); if (d === 'up') { const now = performance.now(); if (now - lastUp < 330) this.sprint = true; lastUp = now; } } refresh(); }, { passive: false });
    pad.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { if (!this.padTouches.has(t.identifier)) continue; const d = arrowAt(t.clientX, t.clientY); if (d) this.padTouches.set(t.identifier, d); } refresh(); }, { passive: false });
    const padEnd = e => { for (const t of e.changedTouches) this.padTouches.delete(t.identifier); refresh(); };
    pad.addEventListener('touchend', padEnd); pad.addEventListener('touchcancel', padEnd);
    // centre button: one tap = jump, two quick taps = crouch
    let lastTap = 0, jumpTimer = null;
    root.querySelector('.t-mid').addEventListener('touchstart', e => {
      e.preventDefault(); e.stopPropagation();
      const now = performance.now();
      if (now - lastTap < 320) { clearTimeout(jumpTimer); jumpTimer = null; lastTap = 0; opts.onCrouch && opts.onCrouch(); }
      else { lastTap = now; jumpTimer = setTimeout(() => { jumpTimer = null; opts.onJump && opts.onJump(); }, 330); }
    }, { passive: false });
    const hold = (sel, fn) => {
      const b = root.querySelector(sel);
      b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); fn && fn(true); }, { passive: false });
      const up = e => { e.preventDefault(); b.classList.remove('on'); fn && fn(false); };
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    };
    hold('.t-pri', opts.onPrimary); hold('.t-sec', opts.onSecondary);
    root.querySelector('.t-pause').addEventListener('touchstart', e => { e.preventDefault(); opts.onPause && opts.onPause(); }, { passive: false });
    // look: drag anywhere that isn't a button
    this.lookId = null; this.lx = 0; this.ly = 0;
    this.onTS = e => {
      for (const t of e.changedTouches) {
        if (this.lookId !== null) break;
        if (t.target.closest && t.target.closest('.touch-ui button, .overlay, .panel')) continue;
        this.lookId = t.identifier; this.lx = t.clientX; this.ly = t.clientY;
      }
    };
    this.onTM = e => {
      for (const t of e.changedTouches) if (t.identifier === this.lookId) {
        opts.onLook && opts.onLook((t.clientX - this.lx) * 2.2, (t.clientY - this.ly) * 2.2);
        this.lx = t.clientX; this.ly = t.clientY;
        e.preventDefault();
      }
    };
    this.onTE = e => { for (const t of e.changedTouches) if (t.identifier === this.lookId) this.lookId = null; };
    window.addEventListener('touchstart', this.onTS, { passive: true });
    window.addEventListener('touchmove', this.onTM, { passive: false });
    window.addEventListener('touchend', this.onTE); window.addEventListener('touchcancel', this.onTE);
  }
  setLabels(primary, secondary) { this.root.querySelector('.t-pri').textContent = primary; this.root.querySelector('.t-sec').textContent = secondary; }
  show(on) { this.root.classList.toggle('hidden', !on); }
  dispose() {
    window.removeEventListener('touchstart', this.onTS); window.removeEventListener('touchmove', this.onTM);
    window.removeEventListener('touchend', this.onTE); window.removeEventListener('touchcancel', this.onTE);
    this.root.remove();
  }
}
