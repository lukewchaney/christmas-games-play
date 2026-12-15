// Sled Race: race straight down the hill, seen from above and behind (tilted top-down), same pixel-art look.
//   A / D or arrows steer · W tuck (faster) · S brake · Esc pause
// Crash into a tree, rock, snowman or cottage: you tumble and start again at the lowest speed.
// Ravines: take the bridge, or hit the ramp fast enough to jump it. Fall in: you're pulled out the far side at the
// lowest speed. Modes: 'race' (computer sledders), 'ghost' (race your best run on this track), 'online' (SledNet).
import * as THREE from 'three';
import { makeMaterials, setupSky, Snowfall, makePerson, SKIN_TONES, twinkleLights } from '../shared/winter.js';
import { Sfx, Music } from '../shared/audio.js';
import { PixelPass } from '../shared/pixel.js';
import { isTouch } from '../shared/touch.js';
import { TRACKS, buildTrack, groundAt, HALFW, inRavine, onRamp, pathAt, pathH, iceAt } from './track.js';

export const SLED = { min: 4, max: 25, gravity: 5.4, friction: 0.45, drag: 0.0034, tuck: 1.8, brake: 8, turn: 1.7, bank: 0.6, rampRise: 1.3, jumpG: 14 };
const DRAFT = { build: 2.0, boost: 3.0, push: 7, over: 5 };   // seconds behind someone to charge up, boost seconds, extra push, km/h-ish over top speed
const HIT_R = { tree: 0.55, rock: 0.85, snowman: 0.55, cottage: 2.1, post: 0.2 };
const ICE = { time: 1.6, push: 4, over: 3, grip: 0.65 };    // an ice patch: a short, small boost, and a bit less grip while you're on it
const COLORS = ['#c0392b', '#2f6fd0', '#2e8b57', '#8e44ad', '#e67e22', '#16a085', '#d4ac0d', '#c2185b'];
const NAMES = ['Holly', 'Jasper', 'Noelle', 'Rudy', 'Ivy', 'Frost', 'Clara', 'Nick'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Start places: k = 0 in the middle, then alternating left / right 2.6 m apart; past 11 a second row behind the line.
// Online, k = your place in the server's player list (the same on every screen), the computer sledders after the people.
const startSpot = k => { const row = Math.floor(k / 11), c = k % 11; return { x: c === 0 ? 0 : (c % 2 ? -1 : 1) * Math.ceil(c / 2) * 2.6, z: 1.5 + row * 3 }; };
const BUMP = { w: 0.78, l: 1.35, kick: 1.6, keep: 0.6 };   // sled footprint for bumping (side by side / nose to tail), sideways kick, speed kept by the one behind
const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
export const fmtTime = fmt;
if (localStorage.getItem('sled_tracks_v') !== '3') { localStorage.removeItem('sled_best'); for (const id of ['bunny', 'pines', 'village', 'ridge', 'trestle']) localStorage.removeItem('sled_ghost_' + id); localStorage.setItem('sled_tracks_v', '3'); }   // tracks changed (longer, then ice + more obstacles): old times don't compare
// Ravine Ridge went from 4 to 7 ravines (2026-12-14): its layout changed, so only its best time + ghost go
if (localStorage.getItem('sled_ridge_v') !== '2') { try { const b = JSON.parse(localStorage.getItem('sled_best') || '{}'); delete b.ridge; localStorage.setItem('sled_best', JSON.stringify(b)); } catch {} localStorage.removeItem('sled_ghost_ridge'); localStorage.setItem('sled_ridge_v', '2'); }
export const bestTimes = () => { try { return JSON.parse(localStorage.getItem('sled_best') || '{}'); } catch { return {}; } };
const loadGhost = id => { try { return JSON.parse(localStorage.getItem('sled_ghost_' + id) || 'null'); } catch { return null; } };

function makeSledder(m, color, ghost = false) {
  const root = new THREE.Group();
  const sled = new THREE.Group(); root.add(sled);
  const wood = new THREE.MeshStandardMaterial({ color: 0xb5793a, roughness: 0.7 }), metal = new THREE.MeshStandardMaterial({ color: 0xc0392b, metalness: 0.4, roughness: 0.4 });
  for (let i = 0; i < 5; i++) { const sl = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.22), wood); sl.position.set(0, 0.32, -0.55 + i * 0.25); sled.add(sl); }
  for (const sx of [-1, 1]) {
    const run = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.5), metal); run.position.set(sx * 0.28, 0.05, 0); sled.add(run);
    const curl = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 5, 10, Math.PI), metal); curl.position.set(sx * 0.28, 0.2, -0.75); curl.rotation.y = Math.PI / 2; sled.add(curl);
    for (const z of [-0.4, 0.4]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.05), metal); st.position.set(sx * 0.28, 0.18, z); sled.add(st); }
  }
  const c = new THREE.Color(color).getHex();
  const P = makePerson({ coat: c, hat: [0xffffff, 0xc0392b, 0x2e8b57, 0xf2c14e][Math.floor(Math.random() * 4)], scarf: 0xffffff, skin: SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)] });
  P.root.position.set(0, 0.3 - 0.8 * 0.5, 0.2); P.root.scale.setScalar(0.95);
  P.legL.rotation.x = P.legR.rotation.x = 1.45; P.armL.rotation.x = P.armR.rotation.x = 0.9; P.armL.rotation.z = -0.25; P.armR.rotation.z = 0.25;
  P.hips.position.y = 0.55;
  root.add(P.root);
  // a rope from the curl to the hands
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 4), new THREE.MeshStandardMaterial({ color: 0xd8c08a })); rope.position.set(0, 0.45, -0.5); rope.rotation.x = 1.2; root.add(rope);
  root.traverse(o => { if (o.isMesh) { o.castShadow = !ghost; o.receiveShadow = !ghost; } });
  if (ghost) root.traverse(o => { if (o.isMesh) { o.material = new THREE.MeshBasicMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.38, depthWrite: false }); } });
  return { root, P, sled };
}

export class SledGame {
  constructor(opts) {
    this.opts = opts;
    this.T = TRACKS.find(t => t.id === opts.track) || TRACKS[0];
    this.root = document.getElementById('game-root');
    this.$ = id => document.getElementById(id);
    this.keys = new Set(); this.paused = true; this.time = 0; this.raceT = -3.2; this.state = 'count'; this._hud = {}; this.lastCount = 4;
    this.setupRenderer(); this.setupWorld(); this.setupRacers(); this.bindInput(); this.setupHud();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  setupRenderer() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.75)); r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.autoClear = false;
    this.pixel = new PixelPass(r, { lines: this.opts.pixelLines || 540 });
    this.canvas = r.domElement; this.canvas.id = 'game-canvas'; this.root.prepend(this.canvas);
    this.camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.3, 600);
    this.onResize = () => { r.setSize(innerWidth, innerHeight); this.pixel.resize(); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); };
    addEventListener('resize', this.onResize);
  }

  setupWorld() {
    const scene = this.scene = new THREE.Scene();
    this.mats = makeMaterials();
    const sky = setupSky(scene, { top: 0x7f9fd8, horizon: 0xf2dfe8, sun: 0xfff0d8 });
    this.sun = sky && sky.sun; this.sky = sky && sky.sky;
    // find the shadow-casting sun to follow the racers
    scene.traverse(o => { if (o.isDirectionalLight && o.castShadow) this.sun = o; });
    if (this.sun) { const c = this.sun.shadow.camera; c.left = -40; c.right = 40; c.top = 40; c.bottom = -40; c.updateProjectionMatrix(); scene.add(this.sun.target); }
    const { lay, finishZ } = buildTrack(scene, this.mats, this.T);
    this.lay = lay; this.finishZ = finishZ;
    this.gy = z => groundAt(z, -finishZ);
    this.lights = []; scene.traverse(o => { if (o.isInstancedMesh && o.userData.base) this.lights.push(o); });
    this.snow = new Snowfall(scene, this.mats, { count: 1500, size: 0.12, area: 60, height: 30 });
    // snow spray behind the sleds
    const n = 260, pos = new Float32Array(n * 3).fill(-999);
    this.spray = { pos, vel: new Float32Array(n * 3), life: new Float32Array(n), i: 0 };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.sprayPts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, map: this.mats.dot, transparent: true, depthWrite: false }));
    this.sprayPts.frustumCulled = false; scene.add(this.sprayPts);
  }

  respawnWind(st, anywhere = false) {
    const side = Math.random() < 0.5 ? -1 : 1;
    st.m.position.set(side * (0.5 + Math.random() * 1.6), 0.1 + Math.random() * 1.6, anywhere ? -3 + Math.random() * 6 : -3 - Math.random() * 1.5);
    st.len = 0.5 + Math.random() * 0.9; st.v = 14 + Math.random() * 10;
  }
  updateWind(dt) {
    const p = this.player, on = p.boostT > 0 || p.iceT > 0, k = on ? 1 : Math.min(1, (p.draftT || 0) / DRAFT.build);
    this.windK = (this.windK || 0) + (k - (this.windK || 0)) * Math.min(1, dt * 6);
    const K = this.windK;
    this.wind.visible = K > 0.03 && !p.off;
    if (!this.wind.visible) return;
    this.windM.opacity = 0.25 + K * 0.65;
    this.windM.color.setHex(on ? 0x8cc8ff : 0xb4d8ff);
    const n = Math.round(6 + K * 20);
    this.windS.forEach((st, i) => {
      st.m.visible = i < n;
      st.m.position.z += st.v * (0.5 + K) * dt;
      st.m.scale.z = st.len * (0.5 + K * (on ? 2 : 1.2));
      if (st.m.position.z > 3) this.respawnWind(st);
    });
  }
  racer(o) {
    const M = makeSledder(this.mats, o.color, o.ghost);
    this.scene.add(M.root);
    const r = { x: o.x, z: 1.5, h: 0, vy: 0, heading: 0, speed: 0, state: 'go', crashT: 0, fallT: 0, onRamp: false, finish: null, model: M, steerVis: 0, ...o };
    M.root.position.set(r.x, this.gy(r.z), r.z);
    return r;
  }
  setupRacers() {
    const mode = this.opts.mode || 'race';
    this.racers = [];
    const order = this.opts.mode === 'online' && this.opts.net ? (this.opts.order || []) : [];
    const me = Math.max(0, order.indexOf(this.opts.net && this.opts.net.id)), nPeople = Math.max(1, order.length);
    this.player = this.racer({ ...startSpot(me), color: '#c0392b', name: 'You', isPlayer: true });
    // wind streaks round your sled: they build up while you draft and rush past during the boost
    const wind = this.wind = new THREE.Group(); this.player.model.root.add(wind);
    this.windM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    this.windS = [];
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 1), this.windM);
      const st = { m, seed: Math.random() }; this.respawnWind(st, true); wind.add(m); this.windS.push(st);
    }
    wind.visible = false;
    this.racers.push(this.player);
    // computer sledders: in 'race' mode, and online when the host asked for some. Online, the host's browser runs them
    // and sends their positions (SledNet.sendBots); on everyone else's screen they're remote sledders.
    const online = mode === 'online' && this.opts.net;
    const nBots = mode === 'race' ? clamp(this.opts.bots ?? 3, 1, 5) : online ? clamp(this.opts.onlineBots | 0, 0, 5) : 0;
    this.runBots = !online || this.opts.botHost === this.opts.net.id;
    this.bots = [];
    for (let i = 0; i < nBots; i++) {
      const sp = startSpot(nPeople + i), lane = sp.x;
      const skill = { easy: 0.55, normal: 0.75, hard: 0.92 }[this.opts.difficulty || 'normal'] + (Math.random() - 0.5) * 0.12;
      const b = this.racer({ x: lane, z: sp.z, color: COLORS[(i + 1) % COLORS.length], name: NAMES[i], ...(this.runBots ? { bot: { skill, lane, target: lane, jitter: 0, think: 0 } } : { remote: true }) });
      this.racers.push(b); this.bots.push(b);
    }
    if (mode === 'ghost') {
      this.ghostData = loadGhost(this.T.id);
      // in this.racers so render() moves its model (it was left out: the replay updated G.x/z but the model never moved);
      // every racers loop skips r.ghost for physics, bumps, results and getting off
      if (this.ghostData) { this.ghost = this.racer({ x: 0, color: '#bfe0ff', name: 'Your best', ghost: true }); this.ghost.model.root.visible = true; this.racers.push(this.ghost); }
    }
    this.recording = []; this.recT = 0;
    this.remotes = new Map();
    if (mode === 'online' && this.opts.net) {
      const net = this.opts.net;
      // A new race can get a last 'done' message or two from another player's previous race, sent just before their
      // screen switched over. Believing it made their rider step off at the start line and walk down while the empty
      // sled raced on. So 'done' (and finish) only count once that racer has been seen racing in this race (R.live).
      net.on.state = m => {
        let R = this.remotes.get(m.id);
        if (m.st === 'done' && !(R && R.live)) return;
        if (!R) { const p = net.players.get(m.id) || { name: 'Player', color: '#2f6fd0' }; R = this.racer({ x: m.x, color: p.color, name: p.name, remote: true }); this.remotes.set(m.id, R); this.racers.push(R); }
        if (m.st !== 'done') R.live = true;
        R.tx = m.x; R.tz = m.z; R.th = m.h; R.theading = m.hd; R.state = m.st === 'done' ? 'done' : m.st; R.speed = m.sp;
      };
      net.on.finish = (id, time) => { const R = this.remotes.get(id); if (R && R.live) { R.finish = time; R.state = 'done'; } };
      // the host's computer sledders
      net.on.relay = (id, d) => {
        if (d.k !== 'bots' || id !== this.opts.botHost || this.runBots || !Array.isArray(d.l)) return;
        d.l.forEach((e, i) => {
          const R = this.bots[i]; if (!R || !Array.isArray(e)) return;
          if (String(e[4]) !== 'done') R.live = true; else if (!R.live) return;   // same stale-'done' guard as above
          R.tx = +e[0]; R.tz = +e[1]; R.th = +e[2]; R.theading = +e[3]; R.state = String(e[4]); R.speed = +e[5];
          if (e[6] != null && R.finish == null) { R.finish = +e[6]; R.state = 'done'; }
        });
      };
      // the host left mid-race: nobody runs the computer sledders any more, so they're taken off the hill
      net.on.left = id => {
        if (id !== this.opts.botHost || this.runBots || !this.bots.length) return;
        for (const b of this.bots) { this.scene.remove(b.model.root); if (b.off) this.scene.remove(b.off.P.root); }
        this.racers = this.racers.filter(r => !this.bots.includes(r)); this.bots = [];
        this.msg('The host left', 'The computer sledders went with them');
      };
    }
  }

  // ---------- input ----------
  bindInput() {
    this.onKeyDown = e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Escape' || e.code === 'KeyP') this.setPaused(!this.paused);
      if (e.code === 'KeyM') Music.toggle();
      if ((e.code === 'Enter' || e.code === 'KeyR') && this.state === 'done') this.opts.onAgain && this.opts.onAgain();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    };
    this.onKeyUp = e => this.keys.delete(e.code);
    document.addEventListener('keydown', this.onKeyDown); document.addEventListener('keyup', this.onKeyUp);
    this.touchIn = { l: false, r: false, tuck: false, brake: false };
    if (isTouch()) {
      const ui = this.touchUi = document.createElement('div'); ui.className = 'touch-ui sled-touch';
      ui.innerHTML = `<button class="sl-t sl-l">◀</button><button class="sl-t sl-r">▶</button><button class="sl-t sl-tuck">Tuck<br>▲</button><button class="sl-t sl-brake">Brake<br>▼</button><button class="t-pause">❚❚</button>`;
      this.root.appendChild(ui);
      for (const [sel, k] of [['.sl-l', 'l'], ['.sl-r', 'r'], ['.sl-tuck', 'tuck'], ['.sl-brake', 'brake']]) {
        const b = ui.querySelector(sel);
        b.addEventListener('touchstart', e => { e.preventDefault(); this.touchIn[k] = true; b.classList.add('on'); }, { passive: false });
        const up = e => { e.preventDefault(); this.touchIn[k] = false; b.classList.remove('on'); };
        b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
      }
      ui.querySelector('.t-pause').addEventListener('touchstart', e => { e.preventDefault(); this.setPaused(true); }, { passive: false });
    }
  }
  setPaused(p) {
    if (this.state === 'done' && p) return;
    if (this.opts.mode === 'online' && p) { this.$('sl-pause').classList.toggle('hidden', false); this.paused = false; this.onlinePauseShown = true; return; }   // the race goes on online
    this.paused = p; this.$('sl-pause').classList.toggle('hidden', !p); this.keys.clear();
  }
  input() {
    const k = this.keys, t = this.touchIn;
    return {
      steer: clamp((k.has('KeyD') || k.has('ArrowRight') || t.r ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') || t.l ? 1 : 0), -1, 1),
      tuck: k.has('KeyW') || k.has('ArrowUp') || t.tuck,
      brake: k.has('KeyS') || k.has('ArrowDown') || k.has('Space') || t.brake,
    };
  }

  // ---------- the computer sledders ----------
  botInput(r, dt) {
    const B = r.bot, lay = this.lay;
    B.think -= dt;
    if (B.think <= 0) {
      B.think = 0.12 + (1 - B.skill) * 0.25;
      let target = B.lane;
      const ahead = 8 + r.speed * 0.9;
      const rav = lay.ravines.find(v => v.zTop < r.z && v.zTop > r.z - 40);
      if (rav) {
        const useRamp = r.speed > 13 && B.skill > 0.7 && Math.abs(rav.ramp.x - r.x) < Math.abs(rav.bridge.x - r.x) + 6;
        target = useRamp ? rav.ramp.x : rav.bridge.x;
      }
      // raised paths: once on, stay in the middle; coming up to one, most good sledders go for it
      const onP = r.h > 0.5 && pathAt(lay, r.x, r.z), nextP = !onP && (lay.paths || []).find(q => q.z0 < r.z + 1 && q.z0 > r.z - 45);
      let goPath = false;
      if (onP) { target = onP.x; goPath = true; }
      else if (nextP) {
        B.picks ||= new Map(); if (!B.picks.has(nextP)) B.picks.set(nextP, Math.random() < 0.25 + B.skill * 0.6);
        if (B.picks.get(nextP)) { target = nextP.x; goPath = true; }
      }
      // steer round whatever is in the way (also on the way to a bridge or ramp)
      if (onP) {}
      else if (!rav || rav.zTop < r.z - 14) {
        let block = null, bd = Infinity;
        for (const o of lay.obs) {
          if (o.gone || o.z > r.z || o.z < r.z - ahead || (goPath && o.kind === 'post')) continue;
          const t = (r.z - o.z), px = r.x + Math.sin(r.heading) * t;
          const R = HIT_R[o.kind] + 1.3;
          const tx = r.x + (target - r.x) * Math.min(1, t / ahead);
          if (Math.abs(o.x - tx) < R || Math.abs(o.x - px) < R) { if (t < bd) { bd = t; block = o; } }
        }
        if (block) {
          const left = block.x - (HIT_R[block.kind] + 2.0), right = block.x + (HIT_R[block.kind] + 2.0);
          const okL = left > -HALFW + 1.5, okR = right < HALFW - 1.5;
          target = (!okR || (okL && Math.abs(left - r.x) < Math.abs(right - r.x))) ? left : right;
        }
      }
      B.target = target;
      B.jitter = (Math.random() - 0.5) * (1 - B.skill) * 1.6;
    }
    const look = 6 + r.speed * 0.5;
    const want = Math.atan2(B.target - r.x, look) + B.jitter * 0.3;
    const steer = clamp((want - r.heading) * 3.2, -1, 1);
    const clearAhead = !this.lay.obs.some(o => !o.gone && o.z < r.z && o.z > r.z - 12 && Math.abs(o.x - r.x) < 3);
    return { steer, tuck: clearAhead && Math.random() < B.skill, brake: Math.abs(r.heading) > 0.9 };
  }

  // ---------- one sled ----------
  step(r, inp, dt) {
    const S = SLED, lay = this.lay;
    if (r.state === 'done') {                             // over the line: steer to your own parking spot at the side and stop there
      const pk = this.parkSpot(r), dx = pk.x - r.x, dz = pk.z - r.z, d = Math.hypot(dx, dz);
      if (!r.parked) {
        const want = Math.atan2(dx, -dz);                     // heading convention: x += sin(h), z -= cos(h)
        let dh = want - r.heading; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
        r.heading += Math.max(-3 * dt, Math.min(3 * dt, dh));
        const cap = Math.max(1.5, d * 2);                       // ease off as you get close
        r.speed = Math.min(Math.max(r.speed - (4 + r.speed * 0.4) * dt, Math.min(3, d * 3 + 0.5)), cap);   // keep creeping until you're there
        const step = Math.min(r.speed * dt, d);
        r.x += Math.sin(r.heading) * step; r.z -= Math.cos(r.heading) * step; r.h = 0;
        if (r.speed > 4 && Math.random() < dt * 30) this.puff(r, 2, true);
        if (d < 0.35) { r.parked = true; r.speed = 0; }
      } else {                                                // parked: swing round to face the middle
        const face = pk.side < 0 ? Math.PI / 2 : -Math.PI / 2;
        r.heading += (face - r.heading) * Math.min(1, dt * 6);
        if (!r.off && Math.abs(face - r.heading) < 0.25) this.getOff(r);
      }
      return;
    }
    if (r.state === 'crash') {
      r.crashT -= dt; r.speed = Math.max(0, r.speed - 12 * dt); r.z -= r.speed * dt * 0.5;
      if (r.crashT <= 0) { r.state = 'go'; r.speed = S.min; r.heading = 0; r.grace = 0.8; }
      return;
    }
    if (r.state === 'fall') {
      r.fallT -= dt; r.h -= (1.4 - r.fallT) * 9 * dt; r.z -= r.speed * dt * 0.3;
      if (r.fallT <= 0) {                                    // pulled out on the far side, at the lowest speed
        const v = r.fallIn; r.state = 'go'; r.h = 0; r.vy = 0; r.z = v.zBot - 1.2; r.speed = S.min; r.heading = 0;
        if (r.isPlayer) { this.msg('Pulled out!', 'Off you go again, from the slowest speed'); Sfx.play('whoosh'); }
      }
      return;
    }
    const air = r.state === 'air';
    if (!air) {
      const turn = Math.max(0.75, S.turn - r.speed * 0.028) * (r.onIce ? ICE.grip : 1);
      r.heading = clamp(r.heading + inp.steer * turn * dt, -1.15, 1.15);
      if (!inp.steer) r.heading *= 1 - dt * 0.35;            // the sled straightens out a little on its own
      // drafting: tuck in close behind another sled and its slipstream builds your speed (and lets you pass the top speed)
      let behind = false;
      for (const o of this.racers) { if (o === r || o.ghost || (o.state !== 'go' && o.state !== 'air')) continue; const dz = r.z - o.z; if (dz > 1.2 && dz < 8 && Math.abs(o.x - r.x) < 1.1) { behind = true; break; } }
      r.draftT = behind && !(r.boostT > 0) ? (r.draftT || 0) + dt : Math.max(0, (r.draftT || 0) - dt * 1.5);   // no charging up during a boost
      if (r.draftT >= DRAFT.build) { r.draftT = 0; r.boostT = DRAFT.boost; if (r.isPlayer) Sfx.play('whoosh'); }   // slingshot out of the slipstream
      if (r.boostT > 0) r.boostT -= dt;
      let a = S.gravity * Math.cos(r.heading) - S.friction - S.drag * r.speed * r.speed;
      if (r.boostT > 0) a += DRAFT.push;
      if (r.iceT > 0) { a += ICE.push; r.iceT -= dt; }
      if (inp.tuck) a += S.tuck;
      if (inp.brake) a -= S.brake;
      a -= Math.abs(inp.steer) * r.speed * 0.05;               // carving costs a little speed
      const cap = S.max + (r.boostT > 0 ? DRAFT.over : 0) + (r.iceT > 0 ? ICE.over : 0), ns = Math.max(r.speed + a * dt, inp.brake ? 0 : Math.min(r.speed, S.min));
      r.speed = ns > cap ? Math.max(cap, Math.min(ns, r.speed - 3 * dt)) : ns;     // over the cap (a draft ended): ease back down
    } else r.speed = Math.max(0, r.speed - S.drag * r.speed * r.speed * dt);
    r.x += Math.sin(r.heading) * r.speed * dt; r.z -= Math.cos(r.heading) * r.speed * dt;
    if (r.kickX) { r.x += r.kickX * dt; r.kickX *= Math.exp(-5 * dt); if (Math.abs(r.kickX) < 0.05) r.kickX = 0; }   // knocked sideways by a bump
    // snow banks at the sides
    if (Math.abs(r.x) > HALFW - 0.7) { r.x = Math.sign(r.x) * (HALFW - 0.7); r.speed *= 1 - 1.6 * dt; if (Math.sign(r.heading) === Math.sign(r.x)) r.heading *= -0.3; }
    // ramps and jumps
    const ramp = !air && onRamp(lay, r.x, r.z);
    if (ramp) { r.h = ramp.k * S.rampRise; r.onRamp = ramp; }
    else if (r.onRamp && !air) {
      if (r.z <= r.onRamp.v.zTop + 0.01) { r.state = 'air'; r.vy = 2.0 + r.speed * 0.3; r.h = S.rampRise; if (r.isPlayer) Sfx.play('whoosh'); }
      else r.h = 0;
      r.onRamp = false;
    }
    const q = pathAt(lay, r.x, r.z), ph = q ? pathH(q, r.z) : 0;      // a raised path's deck under you (height above the slope)
    if (r.state === 'air') {
      r.h += r.vy * dt; r.vy -= S.jumpG * dt;
      // the hill drops away under you as you fly (the ground follows the slope already; h is height above the slope)
      if (r.h <= ph && r.vy <= 0) {
        if (ph === 0) { const v = inRavine(lay, r.x, r.z); if (v) { this.fall(r, v); return; } }
        r.h = ph; r.state = 'go'; if (r.isPlayer) Sfx.play('land'); this.puff(r, 18);
      }
    } else if (!ramp) {
      if (q && ph > 0 && ph <= r.h + 0.7) r.h = ph;                    // riding up, along or down a raised path
      else if (q && ph > 0 && (r.z > q.z0 - q.rl || r.z < q.z1 + q.rl)) {   // ran into the side of a path ramp: bounce off
        r.x = q.x + Math.sign(r.x - q.x || 1) * (q.w / 2 + 0.05); r.speed *= 0.7; r.heading *= -0.3; r.h = 0;
      } else if (r.h > 0.3) { r.state = 'air'; r.vy = 0; }               // slid off the edge of a raised path: drop
      else {                                                              // on the snow (perhaps under a deck)
        r.h = 0;
        const v = inRavine(lay, r.x, r.z);
        if (v) { this.fall(r, v); return; }
      }
    }
    // ice patches
    const ic = r.state !== 'air' && iceAt(lay, r.x, r.z, r.h);
    if (ic && !r.onIce) { r.iceT = ICE.time; if (r.isPlayer) Sfx.play('whoosh'); this.puff(r, 6); }
    r.onIce = !!ic;
    // obstacles
    if (r.grace > 0) r.grace -= dt;
    else if (r.h < 1.0) for (const o of lay.obs) {
      if (o.gone || Math.abs(o.z - r.z) > 4 || (o.path && r.h > 0.3)) continue;
      const rr = HIT_R[o.kind] + 0.45, dx = r.x - o.x, dz = r.z - o.z, d = Math.hypot(dx, dz);
      if (d < rr) { this.crash(r, o, dx / (d || 1)); break; }
    }
    if (r.z <= this.finishZ && !r.finish) { r.finish = this.raceT; r.state = 'done'; this.onFinish(r); }
  }
  // ---------- after the race: off the sleds, and shake hands ----------
  // Finishing order gives each racer a slot: a parking spot for the sled (alternating left / right edge of the run-out,
  // filling down the hill) and a standing spot in the middle further down (pairs face each other: 1st with 2nd, 3rd with 4th...).
  slotOf(r) { if (r.slot === undefined) r.slot = this.nextSlot = (this.nextSlot ?? -1) + 1; return r.slot; }
  parkSpot(r) {
    const k = this.slotOf(r), side = k % 2 ? 1 : -1, row = Math.floor(k / 2);
    return { x: side * (HALFW - 2.2), z: this.finishZ - 12 - row * 2.8, side };
  }
  meetSpot(r) {
    const k = this.slotOf(r), side = k % 2 ? 1 : -1, row = Math.floor(k / 2);
    return { x: side * 0.5, z: this.finishZ - 20 - row * 2.4, yaw: side < 0 ? -Math.PI / 2 : Math.PI / 2 };   // face your partner across the middle
  }
  partnerOf(r) { const k = this.slotOf(r), want = k % 2 ? k - 1 : k + 1; return this.racers.find(q => q.slot === want && !q.ghost) || null; }
  getOff(r) {
    const P = r.model.P;
    if (r.ghost) return;
    r.model.root.updateMatrixWorld(true);
    this.scene.attach(P.root);
    const side = this.parkSpot(r).side, x = r.x - side * 0.9, z = r.z;           // step off on the side nearer the middle
    P.root.position.set(x, this.gy(z), z); P.root.rotation.set(0, side < 0 ? -Math.PI / 2 : Math.PI / 2, 0); P.root.scale.setScalar(0.95);
    P.hips.position.y = 0.8; P.legL.rotation.x = P.legR.rotation.x = 0; P.armL.rotation.x = P.armR.rotation.x = 0; P.armL.rotation.z = P.armR.rotation.z = 0; P.upper.rotation.x = 0;
    r.off = { P, x, z, yaw: P.root.rotation.y, state: 'walk', t: 0, shook: false, animT: 0 };
  }
  updateOff(dt) {
    const solo = this.racers.filter(r => !r.ghost).length === 1;
    for (const r of this.racers) {
      const o = r.off; if (!o) continue;
      o.t += dt;
      const P = o.P, m = this.meetSpot(r), q = this.partnerOf(r), qo = q && q.off;
      let walking = false;
      if (o.state === 'walk') {                                // to your own spot in the middle
        const dx = m.x - o.x, dz = m.z - o.z, d = Math.hypot(dx, dz);
        if (d > 0.05) { const st = Math.min(d, 4.2 * dt); o.x += dx / d * st; o.z += dz / d * st; o.yaw = Math.atan2(-dx, -dz); walking = true; o.animT += dt * 13; }
        else { o.state = solo ? 'wave' : 'wait'; o.t = 0; }
      } else if (o.state === 'wait' || (o.state === 'wave' && !o.shook)) {
        o.yaw = m.yaw;
        if (qo && !qo.shook && (qo.state === 'wait' || qo.state === 'wave')) { o.state = qo.state = 'shake'; o.t = qo.t = 0; }   // both here: shake hands
        else if (o.state === 'wait' && o.t > 3) { o.state = 'wave'; o.t = 0; }               // partner still racing (or none): wave meanwhile
      } else if (o.state === 'shake') {
        o.yaw = m.yaw;
        if (o.t > 1.3) { o.state = 'wave'; o.t = 0; o.shook = true; }
      } else o.yaw = m.yaw;
      // pose
      const sw = walking ? Math.sin(o.animT) * 0.5 : 0;
      P.legL.rotation.x = sw; P.legR.rotation.x = -sw; P.armL.rotation.x = -sw * 0.7;
      if (o.state === 'shake') { P.armR.rotation.x = 1.2 + Math.sin(o.t * 13) * 0.16; P.armR.rotation.z = 0.25; }       // reach out and pump
      else if (o.state === 'wave') { const up = Math.sin(o.t * 2) > -0.2; P.armR.rotation.x = up ? 2.8 : 0; P.armR.rotation.z = up ? Math.sin(o.t * 12) * 0.3 : 0; }
      else { P.armR.rotation.x = sw * 0.7; P.armR.rotation.z = 0; }
      P.root.position.set(o.x, this.gy(o.z), o.z); P.root.rotation.y += ((((o.yaw - P.root.rotation.y) + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 8);
      if (o.state === 'wave' && o.waveSince === undefined) o.waveSince = this.time;
    }
  }
  crash(r, o, side) {
    const light = o.kind === 'snowman';
    r.state = 'crash'; r.crashT = light ? 0.8 : 1.3; r.speed = Math.min(r.speed, light ? 8 : 4);
    r.x = o.x + side * (HIT_R[o.kind] + 0.6); if (Math.abs(r.x) > HALFW - 0.8) r.x = o.x - side * (HIT_R[o.kind] + 0.6);
    if (light) { o.gone = true; o.obj.visible = false; this.puff({ x: o.x, z: o.z, h: 1 }, 40); }
    this.puff(r, 26);
    if (r.isPlayer) { Sfx.play('thud'); this.shake = 0.5; }
  }
  fall(r, v) {
    r.state = 'fall'; r.fallT = 1.4; r.fallIn = v; r.vy = 0;
    if (r.isPlayer) { Sfx.play('lose'); this.msg('Into the ravine!', 'Hold on, you\'re being pulled out...'); }
  }
  onFinish(r) {
    if (r.isPlayer) {
      Sfx.play('win');
      const best = bestTimes(), id = this.T.id, t = r.finish, old = best[id];
      const record = !old || t < old;
      if (record) { best[id] = +t.toFixed(3); localStorage.setItem('sled_best', JSON.stringify(best)); localStorage.setItem('sled_ghost_' + id, JSON.stringify({ t, frames: this.recording })); }
      this.record = record; this.oldBest = old;
      if (this.opts.net && this.opts.mode === 'online') this.opts.net.finish(t);
      this.finishShownAt = this.time;
    }
  }

  // ---------- loop ----------
  frame = now => {
    this.raf = requestAnimationFrame(this.frame);
    const real = (now - this.last) / 1000, dt = Math.min(0.05, real); this.last = now;
    // Online, a slow frame is run as several normal steps so a slower machine keeps real time (with one capped step it
    // raced in slow motion and fell behind everyone else). Capped at 0.25 s (a stalled tab doesn't teleport).
    if (!this.paused) {
      if (this.opts.startAt !== undefined) { let left = Math.min(real, 0.25); while (left > 1e-4) { const s = Math.min(0.05, left); this.update(s); left -= s; } }
      else this.update(dt);
    }
    this.render(dt);
  };
  update(dt) {
    this.time += dt;
    this.raceT += dt;
    // online: the countdown runs on the shared start moment (opts.startAt, see main.js), so every screen says GO together
    if (this.state === 'count' && this.opts.startAt !== undefined) this.raceT = (performance.now() - this.opts.startAt) / 1000;
    if (this.state === 'count') {
      const c = Math.ceil(-this.raceT);
      if (c !== this.lastCount && c >= 1 && c <= 3) { this.lastCount = c; Sfx.play('count'); }
      if (this.raceT >= 0) { this.state = 'race'; Sfx.play('go'); }
    }
    const going = this.state !== 'count';
    for (const r of this.racers) {
      if (r.remote) { if (r.tx !== undefined) { const k = Math.min(1, dt * 10); r.x += (r.tx - r.x) * k; r.z += (r.tz - r.z) * k; r.h += (r.th - r.h) * k; r.heading = r.theading; } if (r.state === 'done' && r.speed < 0.3 && !r.off) { this.slotOf(r); this.getOff(r); } continue; }
      if (r.ghost) continue;
      if (!going) continue;
      const inp = r.isPlayer ? (r.state === 'done' ? { steer: 0, tuck: false, brake: true } : this.input()) : this.botInput(r, dt);
      r.lastInp = inp;
      this.step(r, inp, dt);
    }
    this.bumpSleds(dt);
    // record the player for the ghost
    const p = this.player;
    if (going && !p.finish) { this.recT -= dt; if (this.recT <= 0) { this.recT = 0.1; this.recording.push([+this.raceT.toFixed(2), +p.x.toFixed(2), +p.z.toFixed(2), +p.h.toFixed(2), +p.heading.toFixed(3)]); } }
    // the ghost replays its frames
    if (this.ghost && this.ghostData) {
      const F = this.ghostData.frames, t = Math.max(0, this.raceT);
      let i = this.ghostI || 0; while (i < F.length - 2 && F[i + 1][0] < t) i++; this.ghostI = i;
      const a = F[i], b = F[Math.min(i + 1, F.length - 1)], k = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 0;
      const G = this.ghost; G.x = a[1] + (b[1] - a[1]) * k; G.z = a[2] + (b[2] - a[2]) * k; G.h = a[3] + (b[3] - a[3]) * k; G.heading = a[4] + (b[4] - a[4]) * k;
      G.done = t > this.ghostData.t;
    }
    if (this.opts.net && this.opts.mode === 'online') {
      this.opts.net.sendState(p.finish ? { ...p, state: 'done' } : p, performance.now());
      if (this.runBots && this.bots.length) this.opts.net.sendBots(this.bots, performance.now());
    }
    // the race is over for you: show the results a moment after you cross the line
    this.updateOff(dt);
    if (p.finish && this.state !== 'done' && ((p.off && p.off.waveSince !== undefined && this.time - p.off.waveSince > 0.7) || this.time - this.finishShownAt > 14)) { this.state = 'done'; this.showResults(); }
    this.updateSpray(dt);
    if (Math.floor(this.time * 3) !== Math.floor((this.time - dt) * 3)) for (const l of this.lights) twinkleLights(l, this.time);
    // spray from moving sleds
    for (const r of this.racers) if (!r.ghost && r.state === 'go' && r.speed > 6 && Math.random() < dt * r.speed * 1.2) this.puff(r, 1, true);
  }

  // Sleds bump each other: side by side they knock each other sideways, nose to tail the one behind loses speed and
  // shoves the one in front on. Everyone, online too: this screen moves only its own sleds (you, and the computer
  // sledders if it runs them); the other players' screens do the same for theirs, so both sides of a bump happen.
  bumpSleds(dt) {
    const R = this.racers, live = r => !r.ghost && !r.off && r.state !== 'done' && r.state !== 'fall';
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const a = R[i], b = R[j];
      if (!live(a) || !live(b) || (a.remote && b.remote) || Math.abs(a.h - b.h) > 0.8) continue;
      const dx = a.x - b.x, dz = a.z - b.z, px = BUMP.w - Math.abs(dx), pz = BUMP.l - Math.abs(dz);
      if (px <= 0 || pz <= 0) continue;
      const sa = a.remote ? 0 : b.remote ? 1 : 0.5, sb = 1 - sa;            // who gets moved (only sleds this screen runs)
      if (px * BUMP.l < pz * BUMP.w) {                                     // side by side: apart sideways, and a knock
        const s = dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx);
        a.x += s * px * sa; b.x -= s * px * sb;
        const va = Math.sin(a.heading) * a.speed + (a.kickX || 0), vb = Math.sin(b.heading) * b.speed + (b.kickX || 0), closing = (vb - va) * s;
        if (closing > 0.2) {
          const k = Math.max(BUMP.kick, closing * 0.7);
          if (sa) { a.kickX = (a.kickX || 0) + s * k; a.heading *= 0.6; }
          if (sb) { b.kickX = (b.kickX || 0) - s * k; b.heading *= 0.6; }
          this.bumped(a, b, closing);
        }
      } else {                                                              // nose to tail
        const s = Math.sign(dz) || 1;                                       // s > 0: a is behind (further up the hill)
        a.z += s * pz * sa; b.z -= s * pz * sb;
        const back = s > 0 ? a : b, front = s > 0 ? b : a, closing = back.speed - front.speed;
        if (closing > 0.3) {
          if (!back.remote) back.speed = Math.max(0, back.speed - closing * BUMP.keep);
          if (!front.remote) front.speed += closing * 0.35;
          this.bumped(a, b, closing);
        }
      }
    }
  }
  bumped(a, b, closing) {
    if (a.bumpT > this.time || b.bumpT > this.time) return;               // one thud per bump, not one a frame
    a.bumpT = b.bumpT = this.time + 0.35;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, h: (a.h + b.h) / 2 };
    this.puff(mid, 4 + Math.min(8, Math.round(closing * 2)));
    if (a.isPlayer || b.isPlayer) { Sfx.play('thud', Math.min(0.6, 0.25 + closing * 0.05)); this.shake = Math.max(this.shake || 0, Math.min(0.25, 0.05 + closing * 0.02)); }   // (a softer crash thud, a small shake)
  }

  puff(r, n, trail = false) {
    const S = this.spray;
    for (let k = 0; k < n; k++) {
      const i = S.i = (S.i + 1) % S.life.length, j = i * 3;
      S.pos[j] = r.x + (Math.random() - 0.5) * 0.6; S.pos[j + 1] = this.gy(r.z) + (r.h || 0) + 0.15; S.pos[j + 2] = r.z + (trail ? 0.6 : 0);
      const sp = trail ? 1 : 3;
      S.vel[j] = (Math.random() - 0.5) * sp * 1.5; S.vel[j + 1] = Math.random() * sp * 1.2 + 0.5; S.vel[j + 2] = (Math.random() - 0.3) * sp;
      S.life[i] = 0.5 + Math.random() * 0.5;
    }
  }
  updateSpray(dt) {
    const S = this.spray;
    for (let i = 0; i < S.life.length; i++) {
      if (S.life[i] <= 0) continue;
      const j = i * 3; S.life[i] -= dt; S.vel[j + 1] -= 6 * dt;
      S.pos[j] += S.vel[j] * dt; S.pos[j + 1] += S.vel[j + 1] * dt; S.pos[j + 2] += S.vel[j + 2] * dt;
      if (S.life[i] <= 0) S.pos[j + 1] = -999;
    }
    this.sprayPts.geometry.attributes.position.needsUpdate = true;
  }

  // ---------- drawing ----------
  render(dt) {
    for (const r of this.racers) {
      const M = r.model, y = this.gy(r.z);
      M.root.position.set(r.x, y + r.h + (r.state === 'fall' ? 0 : 0), r.z);
      M.root.rotation.y = -r.heading;
      const inp = r.lastInp || { steer: 0 };
      r.steerVis += ((inp.steer || 0) - r.steerVis) * Math.min(1, dt * 6);
      M.root.rotation.z = -r.steerVis * 0.18;
      const drop = this.gy(r.z) - this.gy(r.z - 1);              // how far the ground drops over the next metre down the hill
      M.root.rotation.x = -Math.atan(drop) + (r.state === 'air' ? clamp(r.vy * 0.04, -0.3, 0.3) : 0);
      if (r.off) continue;                                // they're off the sled (updateOff moves them)
      if (r.state === 'crash') { M.root.rotation.z = (1.3 - r.crashT) * 9; M.P.root.position.y = -0.1 + Math.sin((1.3 - r.crashT) * 5) * 0.3; }
      else M.P.root.position.y = -0.1;
      M.P.upper.rotation.x = r.lastInp && r.lastInp.tuck ? 0.55 : r.lastInp && r.lastInp.brake ? -0.3 : 0.1;
      M.P.armL.rotation.x = M.P.armR.rotation.x = r.lastInp && r.lastInp.brake ? 1.4 : 0.9;
    }
    if (this.ghost) this.ghost.model.root.visible = !this.ghost.done;
    if (this.wind) this.updateWind(dt);
    // camera above and behind the player, looking down the hill
    const p = this.player, cam = this.camera, F = p.off ? { x: p.off.x, z: p.off.z, h: 0 } : p, py = this.gy(F.z) + F.h;
    const want = new THREE.Vector3(F.x * 0.8, py + 9.5, F.z + 9);
    if (!this.camInit) { cam.position.copy(want); this.camInit = true; }
    cam.position.lerp(want, Math.min(1, dt * 4));
    if (this.shake > 0) { this.shake -= dt; cam.position.x += (Math.random() - 0.5) * this.shake; cam.position.y += (Math.random() - 0.5) * this.shake; }
    cam.lookAt(F.x * 0.9, py - 1.2, F.z - 8);
    if (this.sun) { this.sun.position.set(p.x + 20, py + 40, p.z + 25); this.sun.target.position.set(p.x, py, p.z - 8); }
    this.snow.update(dt, cam.position); if (this.sky) this.sky.position.copy(cam.position); this.snow.points.position.y = cam.position.y - 22;
    const r = this.renderer;
    this.pixel.begin(cam); r.render(this.scene, cam); this.pixel.overlay(); this.pixel.end();
    this.updateHud(dt);
  }

  // ---------- HUD ----------
  setupHud() {
    this.$('sl-hud').classList.remove('hidden');
    this.$('sl-pause').classList.add('hidden'); this.$('sl-results').classList.add('hidden');
    this.set('sl-track', this.T.name + (this.opts.mode === 'ghost' ? (this.ghostData ? ' · racing your ghost' : ' · no ghost yet: this run becomes it') : this.opts.mode === 'online' ? ' · online' : ''));
    const best = bestTimes()[this.T.id];
    this.set('sl-best', best ? `Best ${fmt(best)}` : 'No best time yet');
  }
  set(id, html) { if (this._hud[id] !== html) { this._hud[id] = html; this.$(id).innerHTML = html; } }
  msg(big, small = '', t = 2.4) { this.$('sl-msg').innerHTML = `<div class="big">${big}</div>${small ? `<div class="small">${small}</div>` : ''}`; this.$('sl-msg').classList.add('show'); this.msgT = t; }
  place() {
    const list = this.racers.filter(r => !r.ghost);
    list.sort((a, b) => (a.finish ?? 1e9) - (b.finish ?? 1e9) || a.z - b.z);
    return list.indexOf(this.player) + 1;
  }
  updateHud(dt) {
    if ((this.msgT -= dt) <= 0) this.$('sl-msg').classList.remove('show');
    const p = this.player;
    this.set('sl-time', fmt(Math.max(0, p.finish ?? this.raceT)));
    this.set('sl-speed', `${Math.round(p.speed * 3.6)} <small>km/h</small>`);
    const n = this.racers.filter(r => !r.ghost).length;
    this.set('sl-pos', n > 1 ? `${this.place()}<small>/${n}</small>` : '');
    const prog = clamp(-p.z / -this.finishZ, 0, 1);
    this.$('sl-progress-dot').style.top = `${prog * 100}%`;
    let others = '';
    for (const r of this.racers) if (r !== p) others += `<i style="top:${clamp(-r.z / -this.finishZ, 0, 1) * 100}%;background:${r.ghost ? '#bfe0ff' : r.color}"></i>`;
    this.set('sl-progress-others', others);
    const c = Math.ceil(-this.raceT);
    this.set('sl-count', this.state === 'count' && c >= 1 && c <= 3 ? String(c) : this.raceT < 0.8 && this.raceT >= 0 ? 'GO!' : '');
  }
  showResults() {
    const p = this.player, el = this.$('sl-results');
    const list = this.racers.filter(r => !r.ghost).sort((a, b) => (a.finish ?? 1e9) - (b.finish ?? 1e9) || a.z - b.z);
    const place = list.indexOf(p) + 1, n = list.length;
    el.querySelector('.title').textContent = n > 1 ? (place === 1 ? 'You won the race!' : `You came ${['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][place]}`) : 'Finished!';
    let sub = `Your time: ${fmt(p.finish)}`;
    if (this.record) sub += this.oldBest ? ` · New best! (was ${fmt(this.oldBest)})` : ' · Your first best time on this track';
    else if (this.oldBest) sub += ` · Best: ${fmt(this.oldBest)}`;
    if (this.opts.mode === 'ghost' && this.ghostData) sub += p.finish < this.ghostData.t ? ' · You beat your ghost!' : ' · Your ghost was faster';
    el.querySelector('.subtitle').textContent = sub;
    el.querySelector('.table').innerHTML = n > 1 ? '<table>' + list.map((r, i) => `<tr class="${r === p ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${r.color}"></span>${r.name}</td><td>${r.finish != null ? fmt(r.finish) : 'still sledding'}</td></tr>`).join('') + '</table>' : '';
    el.classList.remove('hidden');
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    document.removeEventListener('keydown', this.onKeyDown); document.removeEventListener('keyup', this.onKeyUp);
    removeEventListener('resize', this.onResize);
    if (this.touchUi) this.touchUi.remove();
    if (this.opts.net) { this.opts.net.on.state = () => {}; this.opts.net.on.finish = () => {}; this.opts.net.on.relay = () => {}; this.opts.net.on.left = () => {}; }
    this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.renderer.dispose(); this.canvas.remove();
    for (const id of ['sl-hud', 'sl-pause', 'sl-results']) this.$(id).classList.add('hidden');
  }
}
