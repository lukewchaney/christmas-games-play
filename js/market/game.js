// Christmas Market: a cozy first-person walk round an evening market square. No goal and no score: buy a hot
// chocolate, shake a snow globe, hang an ornament on the big tree, ride the carousel, sit in Santa's sleigh,
// listen to the carol singers. Same pixel-art look as Snowball Fight (shared/pixel.js).
import * as THREE from 'three';
import { makeMaterials, Snowfall, makePerson, SKIN_TONES, twinkleLights } from '../shared/winter.js';
import { Sfx, Music, Carol } from '../shared/audio.js';
import { World } from '../snowball/maps.js';
import { makeGloveArm } from '../shared/glove.js';
import { PixelPass } from '../shared/pixel.js';
import { buildMarket, HALF, treeR } from './build.js';
import { NavGrid } from './nav.js';
import { LayerNav } from '../shared/nav/grid.js';
import { Follower, avoid, separate } from '../shared/nav/agent.js';
import { ITEMS, makeHeld, makeNpcHeld } from './held.js';
import { skate } from '../shared/ice.js';
import { TouchControls, isTouch } from '../shared/touch.js';
import { Hunt } from './hunt.js';

const ICE_MARKET = { startAcc: 0.8, maxAcc: 5, rampSpeed: 4 };
const CFG = { walk: 3.4, run: 6.0, accel: 30, airAccel: 8, jumpV: 5.0, gravity: 14, eye: 1.62, radius: 0.34, reach: 3.2 };
const COATS = [0xc0392b, 0x23804c, 0x2f6fd0, 0x8e44ad, 0xe67e22, 0x16a085, 0xd4ac0d, 0x6d7b8d, 0xc2185b, 0x795548, 0x34495e, 0x9b2d2d, 0x2c3e50, 0xa0522d];
const HATS = [0xffffff, 0xc0392b, 0x2e8b57, 0xf2c14e, 0x2f6fd0, 0xe8e8e8, 0x8e44ad];
const SCARVES = [0xc0392b, 0x2e8b57, 0xf2c14e, 0x2f6fd0, 0xffffff, 0x8e44ad, 0xe67e22];
const KEEPER_HI = ['Hello there!', 'Merry Christmas!', 'Lovely evening, isn\'t it?', 'Welcome, welcome!', 'Cold enough for you?'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const an = n => (/^[aeiou]/.test(n) ? 'an ' : 'a ') + n;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const V = () => new THREE.Vector3();

export class MarketGame {
  constructor(opts) {
    this.opts = opts;
    this.root = document.getElementById('game-root');
    this.$ = id => document.getElementById(id);
    this.keys = new Set();
    this.paused = true; this.time = 0;
    this._hud = {};
    this.tmpO = V(); this.tmpD = V();
    this.player = { pos: new THREE.Vector3(0, 0, 26), vel: V(), yaw: 0, pitch: -0.05, onGround: true, wantJump: false, seat: null, stepT: 0, bob: 0 };
    this.held = null; this.useT = 0; this.useDur = 0; this.getT = 0;
    this.toastT = 0; this.sayT = 0;
    this.setupRenderer();
    this.setupWorld();
    this.setupViewModel();
    this.setupPeople();
    this.bindInput();
    this.setupHud();
    if (opts.hunt) this.hunt = new Hunt(this, opts.hunt);     // Scavenger Hunt (online)
    Carol.start();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------- setup ----------
  setupRenderer() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    r.setSize(window.innerWidth, window.innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
    r.autoClear = false;
    this.pixel = new PixelPass(r, { lines: this.opts.pixelLines || 540 });
    this.canvas = r.domElement; this.canvas.id = 'game-canvas';
    this.root.prepend(this.canvas);
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 500);
    this.camera.rotation.order = 'YXZ';
    this.onResize = () => {
      r.setSize(window.innerWidth, window.innerHeight); this.pixel.resize();
      this.camera.aspect = this.vcam.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix(); this.vcam.updateProjectionMatrix();
    };
    window.addEventListener('resize', this.onResize);
  }

  setupWorld() {
    const scene = this.scene = new THREE.Scene();
    this.mats = makeMaterials();
    this.world = new World(scene, this.mats);
    const { stalls } = buildMarket(this.world);
    this.stalls = stalls;
    this.snowfall = new Snowfall(scene, this.mats, { count: 2600, size: 0.045, area: 60, height: 26 });
    // your lantern lights the snow round you when you carry one
    this.lanternLight = new THREE.PointLight(0xff9a4a, 0, 7, 1.6); scene.add(this.lanternLight);
    // sparks rising from the braziers
    const n = 160, pos = new Float32Array(n * 3).fill(-99);
    this.sparks = { pos, vel: new Float32Array(n * 3), life: new Float32Array(n), i: 0 };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.sparkPts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffb050, size: 0.07, map: this.mats.dot, transparent: true, depthWrite: false }));
    this.sparkPts.frustumCulled = false; scene.add(this.sparkPts);
  }

  setupViewModel() {
    const vs = this.vscene = new THREE.Scene();
    vs.add(new THREE.HemisphereLight(0xb8c4ff, 0x3a2a30, 1.2));
    const key = new THREE.DirectionalLight(0xffd8a8, 1.6); key.position.set(-1, 1.5, 1); vs.add(key);   // warm stall light from the left
    const fill = new THREE.DirectionalLight(0x8fa8ff, 0.6); fill.position.set(1, 0.5, -1); vs.add(fill);
    this.vLantern = new THREE.PointLight(0xff9a4a, 0, 1.2, 1.5); vs.add(this.vLantern);
    this.vcam = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 10);
    this.vrig = new THREE.Group(); vs.add(this.vrig);
    this.vbase = new THREE.Vector3(0.2, -0.2, -0.52);
  }

  // Put the bought thing in your right glove.
  setHeld(kind) {
    if (this.held) { this.vrig.remove(this.held.holder); }
    this.held = null; this.useT = 0;
    if (!kind) return;
    const info = ITEMS[kind], st = makeHeld(kind);
    const holder = new THREE.Group();
    holder.add(st.group);
    // the knitted glove + sleeve closes round the grip; the arm runs back toward the lower right of the screen
    const AS = 1.25;
    const arm = makeGloveArm({ sleeveLen: 1.4, pole: info.grip / AS }); arm.scale.setScalar(AS);
    arm.rotation.y = Math.atan2(-1.3, 1);        // toward +x (right) and +z (toward you)
    holder.add(arm);
    holder.rotation.set(0.42, -0.3, -0.05);      // top leans toward you (you see into mugs) and the arm drops away off the bottom right
    if (info.at) holder.position.set(...info.at);
    this.vrig.add(holder);
    this.held = { kind, info, st, holder, uses: info.uses };
    st.left(1);
    this.getT = 1;
  }

  setupPeople() {
    const w = this.world;
    this.people = [];
    const person = (o = {}) => {
      const P = makePerson({ coat: o.coat ?? pick(COATS), hat: pick(HATS), scarf: pick(SCARVES), skin: pick(SKIN_TONES), pants: o.pants ?? pick([0x353a50, 0x2a2a30, 0x4a3a2a, 0x3a4a5a]) });
      P.root.rotation.order = 'YXZ';
      P.root.scale.setScalar(o.kid ? 0.62 : 0.88 + Math.random() * 0.12);
      return P;
    };
    // stall keepers behind their counters (with aprons)
    for (const s of this.stalls) {
      const P = person();
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.55, 0.04), new THREE.MeshStandardMaterial({ color: pick([0xffffff, 0x2e5d3a, 0x7a1f17, 0xe8dcc0]) }));
      apron.position.set(0, 0.2, -0.3); P.upper.add(apron);
      P.root.position.copy(s.keeperPos); P.root.rotation.y = s.rotY + Math.PI;   // makePerson faces -z; the stall faces +fwd
      P.root.traverse(o => { o.castShadow = false; });   // under the stall roof anyway: saves draw calls
      w.scene.add(P.root);
      s.keeper = { P, wave: 0, phase: Math.random() * 6 };
    }
    // carol singers in a half circle, holding song books, one with a lantern on a pole
    this.singers = [];
    const sc = w.singersAt;
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.32, P = person({ coat: [0x7a1f17, 0x1f5131, 0x7a1f17, 0x1f5131, 0x7a1f17][i] });
      P.root.position.set(sc.x + Math.sin(a) * 2.2, 0, sc.z - Math.cos(a) * 2.2 + 2.2); P.root.rotation.y = -a + Math.PI;
      const book = makeNpcHeld(i === 2 ? 'lantern' : 'book'); P.hand.add(book);
      P.armR.rotation.x = i === 2 ? 0.4 : 1.1; P.armL.rotation.x = i === 2 ? 0 : 1.0; P.armL.rotation.z = i === 2 ? 0 : -0.35;
      w.scene.add(P.root); this.singers.push({ P, phase: i * 0.7 });
      w.cyl(P.root.position.x, P.root.position.z, 0.35, 0, 1.8);
    }
    this.nav = new NavGrid(w, HALF);           // rebuilt so the singers block the walk grid too
    // kids riding the carousel
    const car = w.carousel;
    for (const i of [1, 4, 6]) {
      const P = person({ kid: true });
      const s = car.seats[i];
      P.root.position.set(0, 0.22 - 0.8 * 0.62 + 0.04, 0.05);
      P.legL.rotation.z = 0.55; P.legR.rotation.z = -0.55; P.legL.rotation.x = P.legR.rotation.x = 0.35;
      P.armL.rotation.x = P.armR.rotation.x = 0.9;
      s.horse.add(P.root); s.rider = P;
    }
    // shoppers wandering between the stalls, the tree, the carousel, the singers and the fires
    this.shoppers = [];
    const kinds = ['mug', 'mug', 'lantern', 'apple', 'bag', null, null, null];
    for (let i = 0; i < 34; i++) {
      const kid = i % 6 === 5, P = person({ kid });
      w.scene.add(P.root);
      const held = pick(kinds); if (held) P.hand.add(makeNpcHeld(held));
      let p = null;
      for (let t = 0; t < 50 && !p; t++) { const x = (Math.random() - 0.5) * (HALF * 2 - 10), z = (Math.random() - 0.5) * (HALF * 2 - 10); if (this.nav.free(x, z) && !w.onIce(x, z) && Math.hypot(x - this.player.pos.x, z - this.player.pos.z) > 4) p = { x, z }; }
      const sh = { P, kid, held, pos: new THREE.Vector3(p.x, 0, p.z), vel: V(), yaw: Math.random() * 6, speed: kid ? 1.5 : 1.0 + Math.random() * 0.5,
        path: null, goal: null, waitT: Math.random() * 3, animT: Math.random() * 6, stuckT: 0, lastD: 0, pose: 'idle' };
      this.shoppers.push(sh);
    }
    this.setupWalk();
    // skaters going round the rink
    this.skaters = [];
    const rk = w.rink;
    for (let i = 0; i < 6; i++) {
      const kid = i % 3 === 2, P = person({ kid });
      w.scene.add(P.root);
      this.skaters.push({ P, kid, a: i / 6 * Math.PI * 2 + Math.random() * 0.4, speed: (0.35 + Math.random() * 0.2) * (i % 4 === 3 ? -1 : 1), rx: rk.hx - 2 - Math.random() * 2.5, rz: rk.hz - 1.6 - Math.random() * 1.6, pos: new THREE.Vector3(), phase: Math.random() * 6 });
    }
  }

  // Shoppers' walk map (shared/nav/grid.js), separate from this.nav (the Scavenger Hunt places items with that one, the
  // same on every screen online). The walk grid tested best here (tools/nav_compare.mjs, 2026-12-14: Recast's crowd
  // left shoppers stuck behind people standing at stalls).
  setupWalk() {
    const w = this.world;
    // body size: the coat is 0.31 m round (0.4 m to the arms), so people are kept 0.68 m apart (centre to centre)
    const o = { half: HALF, radius: 0.38, flat: true, band: [0.25, 1.4], cost: (x, y, z) => w.onIce(x, z) ? Infinity : 1 };   // the rink is for the skaters
    for (const sh of this.shoppers) { sh.fol = new Follower(); sh.claim = null; sh.target = null; }
    this.walkNav = new LayerNav(w, o);
  }
  // Pick a goal nobody else has picked (no two shoppers heading for the same spot) on walkable ground.
  pickFreeGoal(sh) {
    let g = null;
    for (let t = 0; t < 12; t++) {
      g = this.pickGoal(sh);
      const [x, z] = g;
      if (this.walkNav.free(x, z, 0) && !this.shoppers.some(o => o !== sh && o.claim && Math.hypot(o.claim.x - x, o.claim.z - z) < 0.95)) break;
      g = null;
    }
    return g;
  }
  // Shoppers on the shared walk map: walk the planned way, step round people, never stand inside each other.
  updateShoppersNav(dt) {
    const p = this.player, all = [...this.shoppers, p];
    for (const sh of this.shoppers) {
      if (sh.waitT > 0) {
        sh.waitT -= dt;
        sh.vel.multiplyScalar(Math.max(0, 1 - dt * 8));
        if (sh.faceYaw != null) sh.yaw += (((sh.faceYaw - sh.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 4);
        if (sh.waitT <= 0) {
          const g = this.pickFreeGoal(sh);
          if (!g) { sh.waitT = 1; continue; }
          const [x, z, face, wait, pose] = g;
          sh.claim = { x, z }; sh.target = { x, y: 0, z }; sh.goal = { face, wait, pose }; sh.pose = 'walk'; sh.fol.reset();
          sh.walkT = 0; sh.bestD = Infinity; sh.bestT = 0;
        }
        continue;
      }
      if (!sh.target) { sh.waitT = 0.5; continue; }
      sh.walkT += dt;
      const T = sh.target, d = Math.hypot(T.x - sh.pos.x, T.z - sh.pos.z);
      if (d < sh.bestD - 0.25) { sh.bestD = d; sh.bestT = sh.walkT; }
      const arrive = () => { sh.target = null; sh.waitT = sh.goal.wait; sh.faceYaw = sh.goal.face; sh.pose = sh.goal.pose; };
      // there (or nearly, with someone already standing on the spot), or given up after 12 s without getting closer
      if (d < 0.5 || (d < 1.0 && this.shoppers.some(o => o !== sh && o.waitT > 0 && Math.hypot(o.pos.x - T.x, o.pos.z - T.z) < 0.6))) { arrive(); continue; }
      if (sh.walkT - sh.bestT > (d < 1.5 ? 4 : 12)) { sh.goal.wait = 0.5; arrive(); continue; }
      const wp = sh.fol.next(this.walkNav, sh.pos, T, this.time);
      if (wp.none) { sh.goal.wait = 1; arrive(); continue; }
      const wx = wp.x - sh.pos.x, wz = wp.z - sh.pos.z, wl = Math.hypot(wx, wz) || 1;
      const slow = !wp.via && wl < 1 ? Math.max(0.35, wl) : 1;
      const [ax, az] = avoid(sh, wx / wl, wz / wl, sh.speed, all, { radius: 0.34 });
      sh.wish = { x: ax, z: az };
      sh.vel.x += (ax * sh.speed * slow - sh.vel.x) * Math.min(1, dt * 5); sh.vel.z += (az * sh.speed * slow - sh.vel.z) * Math.min(1, dt * 5);
    }
    for (const sh of this.shoppers) { if (sh.waitT > 0) sh.wish = null; sh.pos.x += sh.vel.x * dt; sh.pos.z += sh.vel.z * dt; }
    // nobody stands inside anybody (the player isn't moved: shoppers step out of the way)
    separate(all, 0.34, o => o !== p, o => this.world.collideCircle(o.pos, 0.28, 0.4, 1.7), o => o === p ? null : o.wish, dt);
    for (const sh of this.shoppers) this.world.collideCircle(sh.pos, 0.28, 0.4, 1.7);
    for (const sh of this.shoppers) {
      if (sh.waitT <= 0 && Math.hypot(sh.vel.x, sh.vel.z) > 0.15) sh.yaw += (((Math.atan2(-sh.vel.x, -sh.vel.z) - sh.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 6);
      this.animShopper(sh);
    }
  }
  animShopper(sh) {
    const P = sh.P;
    P.root.position.copy(sh.pos); P.root.rotation.y = sh.yaw;
    const sp = Math.hypot(sh.vel.x, sh.vel.z);
    sh.animT += this.lastDt * sp * (sh.kid ? 4 : 3.2);
    const sw = Math.sin(sh.animT) * Math.min(1, sp / 1.2) * 0.55;
    P.legL.rotation.x = sw; P.legR.rotation.x = -sw;
    P.armL.rotation.x = -sw * 0.7; P.armR.rotation.x = sh.held ? 0.55 : sw * 0.7; P.armL.rotation.z = P.armR.rotation.z = 0;
    if (sh.waitT > 0 && sh.pose === 'warm') { P.armL.rotation.x = P.armR.rotation.x = 1.25; P.armL.rotation.z = -0.25; P.armR.rotation.z = 0.25; }
    if (sh.waitT > 0 && sh.pose === 'browse') P.upper.rotation.x = 0.12; else P.upper.rotation.x = 0;
    P.hips.position.y = 0.8 + Math.abs(Math.sin(sh.animT)) * 0.03 * Math.min(1, sp);
  }

  // Somewhere for a shopper to go: [x, z, face yaw or null, wait seconds, pose].
  pickGoal(sh) {
    const w = this.world, r = Math.random();
    const faceTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));
    if (r < 0.5) {                                           // browse a stall
      const s = pick(this.stalls), lat = (Math.random() - 0.5) * 2.2;
      const p = s.at(lat, 2.3 / 2 + 0.75 + Math.random() * 0.5);
      return [p.x, p.z, faceTo(p.x, p.z, s.pos.x + s.right.x * lat, s.pos.z + s.right.z * lat), 5 + Math.random() * 10, 'browse'];
    }
    if (r < 0.62) { const a = Math.random() * Math.PI * 2, d = 5.8 + Math.random() * 1.2; const x = Math.cos(a) * d, z = Math.sin(a) * d; return [x, z, faceTo(x, z, 0, 0), 5 + Math.random() * 8, 'look']; }
    if (r < 0.72) { const c = w.carousel, a = Math.PI * (0.5 + Math.random()), d = c.R + 1.8; const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; return [x, z, faceTo(x, z, c.x, c.z), 6 + Math.random() * 8, 'look']; }
    if (r < 0.82) { const s = w.singersAt; const x = s.x + (Math.random() - 0.5) * 7, z = s.z + 4.5 + Math.random() * 2.5; return [x, z, faceTo(x, z, s.x, s.z), 10 + Math.random() * 12, 'look']; }
    if (r < 0.92) { const f = pick(w.fires), a = Math.random() * Math.PI * 2; const x = f.x + Math.cos(a) * 1.5, z = f.z + Math.sin(a) * 1.5; return [x, z, faceTo(x, z, f.x, f.z), 8 + Math.random() * 10, 'warm']; }
    const x = (Math.random() - 0.5) * (HALF * 2 - 12), z = (Math.random() - 0.5) * (HALF * 2 - 12); return [x, z, null, 1 + Math.random() * 3, 'idle'];
  }

  // ---------- input ----------
  bindInput() {
    const c = this.canvas;
    this.onKeyDown = e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      const p = this.player;
      if (e.code === 'Space') { if (p.seat) this.standUp(); else p.wantJump = true; }
      if (e.code === 'KeyE') this.interact();
      if (e.code === 'KeyQ' && this.held) { this.toast('You tuck the ' + this.held.info.name + ' away.'); this.setHeld(null); }
      if (e.code === 'KeyM') Music.toggle();
      if (e.code === 'Tab' && this.hunt) { e.preventDefault(); this.$('mk-hunt').classList.toggle('folded'); }
    };
    this.onKeyUp = e => { this.keys.delete(e.code); };
    this.onMouseMove = e => {
      if (document.pointerLockElement !== c) return;
      const s = 0.0022 * (this.opts.sensitivity || 1), p = this.player;
      p.yaw -= e.movementX * s;
      p.pitch = clamp(p.pitch - e.movementY * s, -1.45, 1.45);
    };
    this.onMouseDown = e => {
      if (document.pointerLockElement !== c) { c.requestPointerLock(); return; }
      Sfx.unlock();
      if (e.button === 0) { if (this.aim && (this.aim.kind === 'cross' || this.aim.kind === 'door' || this.aim.kind === 'hunt' || this.aim.kind === 'home')) this.interact(); else this.useHeld(); }
      if (e.button === 2) this.interact();
    };
    this.onLockChange = () => { if (!this.touch) this.setPaused(document.pointerLockElement !== c); };
    this.onContext = e => e.preventDefault();
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('mousemove', this.onMouseMove);
    c.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('contextmenu', this.onContext);
    if (isTouch()) {          // phone / tablet controls (shared/touch.js): double-tap the centre button puts away what you hold
      const p = this.player;
      this.touch = new TouchControls({
        onLook: (dx, dy) => { const s = 0.0022 * (this.opts.sensitivity || 1); p.yaw -= dx * s; p.pitch = clamp(p.pitch - dy * s, -1.45, 1.45); },
        onJump: () => { if (p.seat) this.standUp(); else p.wantJump = true; },
        onCrouch: () => { if (this.held) { this.toast('You tuck the ' + this.held.info.name + ' away.'); this.setHeld(null); } },
        onPrimary: d => { if (!d) return; Sfx.unlock(); if (this.aim && (this.aim.kind === 'cross' || this.aim.kind === 'door' || this.aim.kind === 'hunt' || this.aim.kind === 'home')) this.interact(); else this.useHeld(); },
        onSecondary: d => { if (d) { Sfx.unlock(); this.interact(); } },
        onPause: () => this.setPaused(true),
        labels: { primary: 'Use', secondary: 'Buy / Sit' },
      });
    }
  }

  setPaused(p) {
    this.paused = p;
    this.$('mk-pause').classList.toggle('hidden', !p);
    this.keys.clear();
    if (this.touch) this.touch.show(!p);
    if (p) Carol.setLevel(0);
  }

  // ---------- what you are looking at ----------
  target() {
    const p = this.player, w = this.world;
    const o = this.tmpO.copy(this.camera.position), d = this.camera.getWorldDirection(this.tmpD);
    if (p.seat) return { kind: 'seat', text: p.seat.kind === 'carousel' ? 'Get off the carousel' : 'Stand up' };
    if (this.hunt) { const h = this.hunt.target(o, d); if (h) return h; }
    // the golden cross on the altar: look at it from close by
    const ac = w.altarCross;
    if (ac) {
      const vx = ac.pos.x - o.x, vy = ac.pos.y - o.y, vz = ac.pos.z - o.z, t = vx * d.x + vy * d.y + vz * d.z;
      if (t > 0 && t < 4.2) { const mx = vx - d.x * t, my = vy - d.y * t, mz = vz - d.z * t; if (mx * mx + my * my + mz * mz < ac.r * ac.r) return { kind: 'cross', text: 'Discover the true meaning of Christmas?' }; }
    }
    const nd = w.nativityDoor;
    if (nd && Math.hypot(nd.x - o.x, nd.z - o.z) < 3.2) {
      const vx = nd.x - o.x, vz = nd.z - o.z, dd = Math.hypot(vx, vz) || 1;
      if ((vx * d.x + vz * d.z) / (dd * (Math.hypot(d.x, d.z) || 1)) > 0.55) return { kind: 'door', text: 'Go back through the door to the church' };
    }
    if (!this.hunt) for (const L of w.links) {          // (no leaving for another game in the middle of a hunt)
      const vx = L.x - o.x, vz = L.z - o.z, dd = Math.hypot(vx, vz);
      if (dd < L.r && (vx * d.x + vz * d.z) / ((dd || 1) * (Math.hypot(d.x, d.z) || 1)) > 0.5) return { kind: 'link', link: L, text: L.text };
    }
    const hit = w.raycast(o, d, CFG.reach + 0.6);
    if (hit && hit.box && hit.box.stall && hit.t < CFG.reach + 0.3) {
      const s = this.stalls.find(q => q.box === hit.box);
      const info = s.info;
      return { kind: 'stall', stall: s, text: info.item ? `Buy ${an(ITEMS[info.item].name)}` : `Chat with the ${info.name.toLowerCase()} seller` };
    }
    // the big tree: hang your ornament on it
    if (this.held && this.held.kind === 'ornament') {
      const dx = o.x, dz = o.z, distC = Math.hypot(dx, dz);
      if (distC < 8.5) {
        // closest approach of the look ray to the tree's axis
        const t = -(dx * d.x + dz * d.z) / Math.max(1e-4, d.x * d.x + d.z * d.z), y = o.y + d.y * t;
        const miss = Math.hypot(dx + d.x * t, dz + d.z * t);
        if (t > 0 && miss < treeR(clamp(y, 1, 11)) + 0.3 && y > 0.6 && y < 4.5) return { kind: 'tree', text: 'Hang your ornament on the tree', y: clamp(y, 1.2, 3.4) };
      }
    }
    // carousel, sleigh, benches: close enough and roughly facing it
    const facing = (x, z, maxD) => { const vx = x - o.x, vz = z - o.z, dd = Math.hypot(vx, vz); return dd < maxD && (vx * d.x + vz * d.z) / (dd * Math.hypot(d.x, d.z) || 1) > 0.6; };
    const c = w.carousel;
    if (facing(c.x, c.z, c.R + 2.2)) return { kind: 'carousel', text: 'Ride the carousel' };
    if (facing(w.sleigh.seat.x, w.sleigh.seat.z, 2.6)) return { kind: 'sleigh', text: "Sit in Santa's sleigh" };
    for (const b of w.benches) if (facing(b.x, b.z, 1.9)) return { kind: 'bench', bench: b, text: 'Sit on the bench' };
    return null;
  }

  interact() {
    if (this.paused) return;
    const t = this.aim, p = this.player;
    if (!t) return;
    if (this.hunt && this.hunt.interact(t)) return;
    if (t.kind === 'seat') return this.standUp();
    if (t.kind === 'cross') return this.teleport('nativity');
    if (t.kind === 'door') return this.teleport('church');
    if (t.kind === 'link') { if (this.opts.onLink) { Sfx.play('door'); this.opts.onLink(t.link.kind); } return; }
    if (t.kind === 'stall') {
      const s = t.stall, info = s.info;
      s.keeper.wave = 1.6;
      if (info.item) {
        this.setHeld(info.item);
        Sfx.play('buy');
        if (this.hunt) this.hunt.bought(info.item);
        this.say(info.name, `${pick(KEEPER_HI)} ${info.say}`);
        this.toast(`You got ${an(ITEMS[info.item].name)}.`, `Left-click: ${ITEMS[info.item].verb.toLowerCase()}`);
      } else { this.say(info.name, `${pick(KEEPER_HI)} ${info.say}`); Sfx.play('click'); }
      return;
    }
    if (t.kind === 'tree') {
      const col = this.held.st.color;
      const a = Math.atan2(p.pos.z, p.pos.x) + (Math.random() - 0.5) * 0.3, y = t.y, r = treeR(y) + 0.06;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshStandardMaterial({ color: col, metalness: 0.6, roughness: 0.2 }));
      ball.position.set(Math.cos(a) * r, y, Math.sin(a) * r); this.world.ornamentMesh.add(ball);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 8), this.mats.gold); cap.position.y = 0.17; ball.add(cap);
      this.hung = (this.hung || 0) + 1;
      Sfx.play('tink'); this.setHeld(null);
      this.toast('Your ornament is on the tree!', this.hung > 1 ? `${this.hung} of yours on it now` : '');
      return;
    }
    if (t.kind === 'carousel') {
      const c = this.world.carousel;
      let best = null, bd = Infinity;
      for (const s of c.seats) { if (s.rider) continue; const wp = s.horse.getWorldPosition(V()); const d = wp.distanceTo(p.pos); if (d < bd) { bd = d; best = s; } }
      if (best) { p.seat = { kind: 'carousel', s: best }; best.rider = 'you'; this.toast('Round and round!', 'Space or E to get off'); Sfx.play('whoosh'); }
      return;
    }
    if (t.kind === 'sleigh') { p.seat = { kind: 'sleigh', pos: this.world.sleigh.seat.clone(), yaw: this.world.sleigh.yaw }; p.yaw = p.seat.yaw; this.toast("Ho ho ho!", 'Space or E to get up'); return; }
    if (t.kind === 'bench') { const b = t.bench; p.seat = { kind: 'bench', pos: new THREE.Vector3(b.x, 0.5, b.z), yaw: b.yaw }; p.yaw = b.yaw; this.toast('A nice rest.', 'Space or E to get up'); }
  }

  standUp() {
    const p = this.player, s = p.seat;
    if (!s) return;
    if (s.kind === 'carousel') {
      const wp = s.s.horse.getWorldPosition(V()), c = this.world.carousel;
      const a = Math.atan2(wp.z - c.z, wp.x - c.x);
      p.pos.set(c.x + Math.cos(a) * (c.R + 1.1), 0, c.z + Math.sin(a) * (c.R + 1.1));
      s.s.rider = null;
    } else if (s.kind === 'sleigh') { p.pos.set(this.world.sleigh.x + 2.6, 0, this.world.sleigh.z); }
    else { p.pos.set(s.pos.x - Math.sin(s.yaw) * 0.9, 0, s.pos.z - Math.cos(s.yaw) * 0.9); }
    p.vel.set(0, 0, 0); p.seat = null;
  }

  // Fade to white, move, fade back.
  teleport(to) {
    if (this.fadeT > 0) return;
    this.fadeT = 2.4; this.fadeTo = to; this.fadeDone = false;
    Sfx.play(to === 'nativity' ? 'chime' : 'door');
  }
  doTeleport(to) {
    const p = this.player, w = this.world;
    p.vel.set(0, 0, 0); p.seat = null;
    if (to === 'nativity') { p.pos.set(w.nativityAt.x, 0, w.nativityAt.z); p.yaw = 0; p.pitch = 0.05; this.toast('The first Christmas', 'For unto you is born this day a Saviour, which is Christ the Lord. (Luke 2:11)', 7); this.inNativity = true; }
    else { p.pos.copy(w.churchAisle); p.yaw = 0; p.pitch = 0; this.inNativity = false; }
  }

  useHeld() {
    if (this.paused || !this.held || this.useT > 0 || this.getT > 0.2) return;
    const h = this.held, k = h.kind;
    this.useDur = k === 'snowglobe' || k === 'bell' ? 0.8 : k === 'lantern' || k === 'ornament' || k === 'mistletoe' ? 2.2 : k === 'musicbox' ? 3.2 : k === 'teddy' ? 1.4 : k === 'sparkler' ? 1.6 : 1.1;
    this.useT = this.useDur;
    if (k === 'snowglobe') { h.st.shake(); Sfx.play('shake'); }
    if (k === 'bell') { h.st.ring(); Sfx.play('jingle'); }
    if (k === 'musicbox') { h.st.play(); Sfx.play('musicbox'); }
    if (k === 'teddy') Sfx.play('hug');
    if (k === 'sparkler') Sfx.play('fizz');
    this.useDone = false;
  }

  // ---------- main loop ----------
  frame = (now) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (!this.paused) this.update(dt);
    this.render(dt);
  };

  update(dt) {
    this.time += dt;
    const p = this.player, w = this.world;
    if (this.hunt) this.hunt.update(dt);
    const frozen = this.hunt && this.hunt.frozen;
    // carousel turns, horses rise and fall
    const c = w.carousel;
    c.angle += c.speed * dt; c.rot.rotation.y = c.angle;
    for (const s of c.seats) s.horse.position.y = 1.3 + Math.sin(this.time * 1.6 + s.phase) * 0.25;
    for (const o of w.spin) o.obj.rotation.y += o.speed * dt;
    for (const f of w.fires) {
      f.light.intensity = 14 + Math.sin(this.time * 11 + f.x) * 2 + Math.sin(this.time * 23.7) * 1.5;
      f.flames.forEach((fl, i) => { const u = fl.userData; const k = Math.abs(Math.sin(this.time * (5 + i * 0.7) + i)) * 0.5 + Math.abs(Math.sin(this.time * (11 + i) + i * 2)) * 0.25; fl.scale.set(u.s * (1 - k * 0.25), u.s * (0.75 + k), u.s * (1 - k * 0.25)); fl.position.x = u.x + Math.sin(this.time * 3 + i) * 0.03; fl.rotation.y += dt * (1.5 + i * 0.2); });
      if (f.embers) f.embers.material.emissiveIntensity = 2 + Math.sin(this.time * 7 + f.x) * 0.6;
      if (Math.random() < dt * 9) this.spark(f.x, f.z);
    }
    this.updateSparks(dt);
    if (Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4)) for (const l of w.lights) twinkleLights(l, this.time);

    // player
    if (p.seat) {
      if (p.seat.kind === 'carousel') { p.yaw += c.speed * dt; }
      p.vel.set(0, 0, 0);
    } else {
      const tm = this.touch ? this.touch.move : { f: 0, s: 0 };
      const f = frozen ? 0 : clamp((this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) + tm.f, -1, 1);
      const s = frozen ? 0 : clamp((this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) + tm.s, -1, 1);
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      const wish = this.tmpD.set(fx * f + rx * s, 0, fz * f + rz * s); if (wish.lengthSq() > 1) wish.normalize();
      const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? CFG.run : CFG.walk;
      p.skating = p.onGround && w.onIce(p.pos.x, p.pos.z);
      if (p.skating) skate(p.vel, wish.x, wish.z, dt, 1, ICE_MARKET);   // glide on the rink (a slow, gentle build-up)
      else {
        const acc = (p.onGround ? CFG.accel : CFG.airAccel) * dt;
        const dvx = wish.x * speed - p.vel.x, dvz = wish.z * speed - p.vel.z, dl = Math.hypot(dvx, dvz);
        if (dl > 0) { const k = Math.min(1, acc / dl); p.vel.x += dvx * k; p.vel.z += dvz * k; }
      }
      if (frozen) p.wantJump = false;
      if (p.wantJump && p.onGround) { p.vel.y = CFG.jumpV; p.onGround = false; Sfx.play('jump'); }
      p.wantJump = false;
      p.vel.y -= CFG.gravity * dt;
      const prevY = p.pos.y;
      p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
      w.collideCircle(p.pos, CFG.radius, p.pos.y + 0.38, p.pos.y + 1.8);
      for (const sh of this.shoppers) this.pushApart(p.pos, sh.pos, CFG.radius + 0.3, 1);
      p.pos.y += p.vel.y * dt;
      const floor = w.floorAt(p.pos.x, p.pos.z, CFG.radius, Math.max(prevY, p.pos.y) + 0.38);
      if (p.pos.y <= floor) { p.pos.y = floor; if (p.vel.y < 0) p.vel.y = 0; p.onGround = true; } else p.onGround = p.pos.y - floor < 0.03;
      const sp = Math.hypot(p.vel.x, p.vel.z);
      if (p.onGround && sp > 1 && !p.skating) { p.stepT -= dt * sp / 2.0; if (p.stepT <= 0) { p.stepT = 1; Sfx.play('step'); } }
      if (p.onGround) p.bob += dt * sp * 1.9;
    }

    // held item: use animation finishes a sip / bite
    if (this.held) {
      const h = this.held;
      this.getT = Math.max(0, this.getT - dt * 3);
      if (this.useT > 0) {
        this.useT -= dt;
        const k = 1 - this.useT / this.useDur;
        if (!this.useDone && k > 0.5) {
          this.useDone = true;
          if (h.kind === 'cocoa' || h.kind === 'cider') Sfx.play('sip');
          else if (['gingerbread', 'candycane', 'toffeeapple', 'chestnuts', 'waffle', 'bratwurst', 'cottoncandy', 'marshmallow'].includes(h.kind)) Sfx.play('crunch');
          if (h.uses !== Infinity) { h.uses--; h.st.left(h.uses / h.info.uses); }
        }
        if (this.useT <= 0 && h.uses <= 0) { this.toast(h.info.done || 'All gone!'); this.setHeld(null); }
      }
      if (this.held) this.held.st.tick(dt, this.time);
    }
    const lit = this.held && (this.held.kind === 'lantern' || this.held.kind === 'sparkler');
    if (lit) this.lanternLight.color.setHex(this.held.kind === 'sparkler' ? 0xffe0a0 : 0xff9a4a);
    this.lanternLight.intensity = lit ? (this.held.kind === 'sparkler' ? 3 + Math.random() * 1.5 : 4 + Math.sin(this.time * 13) * 0.3) : 0;
    this.lanternLight.position.set(p.pos.x - Math.sin(p.yaw - 0.5) * 0.6, (p.seat ? 1.4 : p.pos.y + 1.5), p.pos.z - Math.cos(p.yaw - 0.5) * 0.6);
    this.vLantern.intensity = lit ? 1.2 : 0;

    // inside the church the moonlight fades and the chandeliers glow; the candles flicker
    const ci = w.churchInside, inside = p.pos.x > ci.x0 && p.pos.x < ci.x1 && p.pos.z > ci.z0 && p.pos.z < ci.z1;
    this.inChurch = clamp((this.inChurch || 0) + (inside ? 1 : -1) * dt * 2.5, 0, 1);
    const kIn = this.inChurch, sc = this.scene.userData;
    sc.moon.intensity = 0.9 * (1 - kIn * 0.85); sc.hemi.intensity = 0.9 * (1 - kIn * 0.6);
    w.churchLights.forEach((l, i) => { l.intensity = kIn * (i < 2 ? 26 : 12) * (1 + Math.sin(this.time * 9 + i) * 0.04); });
    this.snowfall.points.visible = kIn < 0.5;      // a roof over your head: no snow inside
    if (w.angels) for (const a of w.angels) { a.g.position.y = a.y + Math.sin(this.time * 0.9 + a.ph) * 0.35; for (const wg of a.wings) wg.rotation.y = wg.userData.base + Math.sin(this.time * 2.2 + a.ph) * 0.18 * Math.sign(wg.userData.base); }
    if (kIn > 0) w.churchFlames.forEach((f, i) => { f.scale.y = 1.6 + Math.sin(this.time * 13 + i * 1.7) * 0.35; });
    if (w.altarCross) w.altarCross.mat.emissiveIntensity = this.aim && this.aim.kind === 'cross' ? 1.4 + Math.sin(this.time * 4) * 0.3 : 0.7;
    if (this.fadeT > 0) {
      this.fadeT -= dt;
      if (!this.fadeDone && this.fadeT < 1.2) { this.fadeDone = true; this.doTeleport(this.fadeTo); }
      const k = this.fadeT > 1.2 ? (2.4 - this.fadeT) / 1.2 : this.fadeT / 1.2;
      this.$('mk-fade').style.opacity = clamp(k * 1.4, 0, 1);
    }
    this.updatePeople(dt);
    this.snowfall.update(dt, this.camera.position);

    // carol singers: louder as you get close; the music box gets quieter
    const sd = Math.hypot(p.pos.x - w.singersAt.x, p.pos.z - w.singersAt.z);
    const near = this.inNativity ? 0.25 : clamp(1 - (sd - 3) / 24, 0, 1);
    Carol.setLevel(Math.pow(near, 1.6) * 0.9);
    Music.setVolume(0.16 * (1 - near * 0.85));
  }

  pushApart(a, b, minD, share) {
    const dx = a.x - b.x, dz = a.z - b.z, d2 = dx * dx + dz * dz;
    if (d2 >= minD * minD || d2 < 1e-6) return;
    const d = Math.sqrt(d2), k = (minD - d) * share;
    a.x += dx / d * k; a.z += dz / d * k;
  }

  spark(x, z) {
    const S = this.sparks, i = S.i = (S.i + 1) % S.life.length, j = i * 3;
    S.pos[j] = x + (Math.random() - 0.5) * 0.5; S.pos[j + 1] = 1.3; S.pos[j + 2] = z + (Math.random() - 0.5) * 0.5;
    S.vel[j] = (Math.random() - 0.5) * 0.4; S.vel[j + 1] = 1 + Math.random() * 1.2; S.vel[j + 2] = (Math.random() - 0.5) * 0.4;
    S.life[i] = 1 + Math.random() * 1.2;
  }
  updateSparks(dt) {
    const S = this.sparks;
    for (let i = 0; i < S.life.length; i++) {
      if (S.life[i] <= 0) continue;
      const j = i * 3; S.life[i] -= dt;
      S.pos[j] += S.vel[j] * dt + Math.sin(this.time * 3 + i) * dt * 0.2; S.pos[j + 1] += S.vel[j + 1] * dt; S.pos[j + 2] += S.vel[j + 2] * dt;
      if (S.life[i] <= 0) S.pos[j + 1] = -99;
    }
    this.sparkPts.geometry.attributes.position.needsUpdate = true;
  }

  updatePeople(dt) {
    const t = this.time, p = this.player;
    // keepers: sway, look toward you when you're near, wave after a sale
    for (const s of this.stalls) {
      const K = s.keeper, P = K.P;
      K.wave = Math.max(0, K.wave - dt);
      const dx = p.pos.x - s.keeperPos.x, dz = p.pos.z - s.keeperPos.z, d = Math.hypot(dx, dz);
      const base = s.rotY + Math.PI;
      let want = base;
      if (d < 6) { want = Math.atan2(-dx, -dz); let diff = ((want - base + Math.PI * 3) % (Math.PI * 2)) - Math.PI; want = base + clamp(diff, -0.9, 0.9); }
      P.root.rotation.y += (((want - P.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 3);
      P.upper.rotation.z = Math.sin(t * 1.1 + K.phase) * 0.04;
      P.armR.rotation.x = K.wave > 0 ? 2.6 : 0.15; P.armR.rotation.z = K.wave > 0 ? Math.sin(t * 12) * 0.35 : 0;
      P.armL.rotation.x = 0.15;
    }
    for (const [i, S] of this.singers.entries()) {
      S.P.upper.rotation.z = Math.sin(t * 1.9 + S.phase) * 0.06;
      S.P.hips.position.y = 0.8 + Math.abs(Math.sin(t * 1.9 + S.phase)) * 0.015;
      void i;
    }
    // skaters glide round the rink in a loop
    const rk = this.world.rink;
    for (const S of this.skaters) {
      S.a += S.speed * dt * (6 / (S.rx + S.rz));
      const x = rk.x + Math.cos(S.a) * S.rx, z = rk.z + Math.sin(S.a) * S.rz;
      const dx = -Math.sin(S.a) * S.rx * Math.sign(S.speed), dz = Math.cos(S.a) * S.rz * Math.sign(S.speed);
      S.pos.set(x, 0, z); this.pushApart(p.pos, S.pos, 0.6, 1);
      const P = S.P; P.root.position.set(x, 0.05, z); P.root.rotation.y = Math.atan2(-dx, -dz);
      const k2 = Math.sin(t * 2.4 + S.phase);
      P.legL.rotation.x = Math.max(0, k2) * 0.35; P.legR.rotation.x = Math.max(0, -k2) * 0.35;
      P.legL.rotation.z = -Math.max(0, k2) * 0.3; P.legR.rotation.z = Math.max(0, -k2) * 0.3;
      P.armL.rotation.z = -0.5; P.armR.rotation.z = 0.5; P.upper.rotation.x = 0.25; P.upper.rotation.z = k2 * 0.08;
    }
    // shoppers
    this.lastDt = dt;
    this.updateShoppersNav(dt);
  }

  // ---------- drawing ----------
  render(dt) {
    const p = this.player, cam = this.camera;
    if (p.seat && p.seat.kind === 'carousel') {
      const wp = p.seat.s.horse.getWorldPosition(this.tmpO);
      cam.position.set(wp.x, wp.y + 0.95, wp.z);
    } else if (p.seat) cam.position.set(p.seat.pos.x, p.seat.pos.y + 0.75, p.seat.pos.z);
    else cam.position.set(p.pos.x, p.pos.y + CFG.eye, p.pos.z);
    cam.rotation.set(p.pitch, p.yaw, 0);
    cam.updateMatrixWorld();
    if (!this.paused) this.aim = this.target();
    this.updateViewModel(dt);
    const r = this.renderer;
    this.pixel.begin(cam);
    r.render(this.scene, cam);
    this.pixel.overlay();
    if (this.held) r.render(this.vscene, this.vcam);
    this.pixel.end();
    this.updateHud(dt);
  }

  updateViewModel(dt) {
    const rig = this.vrig, p = this.player;
    if (!this.held) return;
    const sp = p.seat ? 0 : Math.hypot(p.vel.x, p.vel.z), bobK = Math.min(1, sp / 4);
    rig.position.copy(this.vbase);
    rig.rotation.set(0, 0, 0);
    rig.position.x += Math.cos(p.bob) * 0.01 * bobK;
    rig.position.y += Math.abs(Math.sin(p.bob)) * 0.014 * bobK - this.getT * 0.3;
    rig.position.y += Math.sin(this.time * 1.3) * 0.004;           // breathing
    if (this.useT > 0) {
      const k = 1 - this.useT / this.useDur, s = Math.sin(k * Math.PI), kind = this.held.kind;
      if (kind === 'cocoa' || kind === 'cider') { rig.position.x -= s * 0.15; rig.position.y += s * 0.1; rig.position.z += s * 0.1; rig.rotation.x = s * 0.7; }
      else if (kind === 'snowglobe') { rig.position.x -= Math.min(1, k * 4) * 0.08 * (1 - k); rig.position.y += Math.sin(k * Math.PI * 6) * 0.04 * (1 - k) + s * 0.04; rig.rotation.z = Math.sin(k * Math.PI * 6) * 0.15 * (1 - k); }
      else if (kind === 'lantern') { const u = Math.min(1, Math.sin(k * Math.PI) * 1.6); rig.position.y += u * 0.16; rig.position.x -= u * 0.06; rig.position.z -= u * 0.08; }
      else if (kind === 'bell') { rig.position.y += Math.sin(k * Math.PI * 8) * 0.03 * (1 - k); rig.rotation.z = Math.sin(k * Math.PI * 8) * 0.25 * (1 - k); }
      else if (kind === 'musicbox') { const u = Math.min(1, Math.sin(k * Math.PI) * 2); rig.position.x -= u * 0.12; rig.position.y += u * 0.08; rig.position.z += u * 0.08; }
      else if (kind === 'teddy') { const u = Math.min(1, Math.sin(k * Math.PI) * 1.8); rig.position.x -= u * 0.2; rig.position.y += u * 0.02; rig.position.z += u * 0.3; rig.rotation.z = u * 0.3; }
      else if (kind === 'sparkler') { rig.position.x += Math.sin(k * Math.PI * 4) * 0.12; rig.position.y += Math.sin(k * Math.PI * 8) * 0.05 + s * 0.08; }
      else if (kind === 'mistletoe') { const u = Math.min(1, Math.sin(k * Math.PI) * 1.6); rig.position.y += u * 0.25; rig.position.x -= u * 0.1; rig.position.z -= u * 0.05; }
      else if (kind === 'ornament') { const u = Math.min(1, Math.sin(k * Math.PI) * 1.6); rig.position.x -= u * 0.17; rig.position.y += u * 0.16; rig.position.z += u * 0.12; }
      else { rig.position.x -= s * 0.14; rig.position.y += s * 0.08; rig.position.z += s * 0.12; rig.rotation.x = s * 0.3; }
    }
  }

  // ---------- HUD ----------
  setupHud() {
    this.$('mk-hud').classList.remove('hidden');
    this.$('mk-pause').classList.toggle('hidden', !this.paused);
    if (!this.opts.hunt) this.toast('Christmas Market', 'Wander, browse the stalls and enjoy the evening', 3.5);
  }
  set(id, html) { if (this._hud[id] !== html) { this._hud[id] = html; this.$(id).innerHTML = html; } }
  toast(big, small = '', t = 2.6) {
    this.$('mk-toast').innerHTML = `<div class="big">${big}</div>${small ? `<div class="small">${small}</div>` : ''}`;
    this.$('mk-toast').classList.add('show'); this.toastT = t;
  }
  say(who, line) { this.$('mk-say').innerHTML = `<b>${who}:</b> ${line}`; this.$('mk-say').classList.add('show'); this.sayT = 5; }
  updateHud(dt) {
    if ((this.toastT -= dt) <= 0) this.$('mk-toast').classList.remove('show');
    if ((this.sayT -= dt) <= 0) this.$('mk-say').classList.remove('show');
    const a = this.aim;
    let prompt = a ? (a.kind === 'cross' ? `<span class="cross-q">${a.text}</span><br><span class="sub"><b>Click</b> or <b>E</b></span>` : `<b>E</b> ${a.text}`) : '';
    if (this.held && !(a && a.kind === 'seat')) prompt += `${prompt ? '<br>' : ''}<span class="sub"><b>Click</b> ${this.held.info.verb.toLowerCase()} · <b>Q</b> put away</span>`;
    this.set('mk-prompt', prompt);
    if (this.hunt) { this.set('mk-hunt', this.hunt.hud()); this.set('mk-bag', this.hunt.bag()); }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    if (this.hunt) this.hunt.dispose();
    if (this.touch) this.touch.dispose();
    Carol.stop();
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    document.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('resize', this.onResize);
    if (document.pointerLockElement) document.exitPointerLock();
    this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.renderer.dispose();
    this.canvas.remove();
    this.$('mk-hud').classList.add('hidden');
    this.$('mk-pause').classList.add('hidden');
    this.$('mk-fade').style.opacity = 0;
  }
}
