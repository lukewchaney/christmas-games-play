// Christmas Tree: decorate the tree in the Cozy Cottage (first person, solo, no score).
//   Right-click a box = take that decoration in your hand (right-click another box to swap).
//   Left-click the tree = put one on (you keep holding it, so you can keep going).
//   Strings (lights, garland, tinsel, beads): each click adds a point and the string runs on from the last one.
//   Crouch (C) = stop holding.  Right-click a decoration on the tree = take it off.  Z = undo.  P = photo.
// The tree is saved in this browser (localStorage) and is there next time.
import * as THREE from 'three';
import { makeMaterials, makeFairyLights, twinkleLights } from '../shared/winter.js';
import { Sfx, Music } from '../shared/audio.js';
import { World } from '../snowball/maps.js';
import { makeGloveArm } from '../shared/glove.js';
import { PixelPass } from '../shared/pixel.js';
import { TouchControls, isTouch } from '../shared/touch.js';
import { KINDS, makeDeco, makeString, mat } from './items.js';

const CFG = { walk: 2.6, accel: 26, jumpV: 4.2, gravity: 14, eye: 1.6, crouchEye: 1.0, radius: 0.3, reach: 3.0 };
const SAVE_KEY = 'ct_tree_v1';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const V = () => new THREE.Vector3();
// the tree: 5 tiers of cones (no snow indoors) standing at TX, TZ
const TX = 0, TZ = -1.4, TH = 2.1, TRAD = 1.0, TBASE = 0.45;   // with the star on top it reaches ~2.7 m (the ceiling is 3 m)
const OLD_TREE = { TH: 2.75, TRAD: 1.12 };                       // saves from before the tree was made shorter get moved onto it
const TIERS = Array.from({ length: 5 }, (_, i) => ({ r: TRAD * (1 - i * 0.17), h: TH * 0.36, y0: TBASE + i * TH * 0.15 }));
const TOP = TBASE + 4 * TH * 0.15 + TH * 0.36;
// A string's clicked points, filled in so it wraps round the cone's surface (a straight line between two clicks cuts through the tree).
function wrapString(pts, off = 0.035) {
  if (pts.length < 2) return pts;
  const out = [], cyl = p => ({ a: Math.atan2(p.z - TZ, p.x - TX), r: Math.hypot(p.x - TX, p.z - TZ), y: p.y });
  for (let i = 0; i < pts.length - 1; i++) {
    const A = cyl(pts[i]), B = cyl(pts[i + 1]);
    let da = B.a - A.a; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
    const len = Math.hypot(da * (A.r + B.r) / 2, B.y - A.y, B.r - A.r), n = Math.max(1, Math.ceil(len / 0.08));
    for (let k = 0; k < n; k++) {
      const t = k / n, a = A.a + da * t, y = A.y + (B.y - A.y) * t;
      const r = Math.max(A.r + (B.r - A.r) * t, treeRadius(y) + off);
      out.push(new THREE.Vector3(TX + Math.cos(a) * r, y, TZ + Math.sin(a) * r));
    }
  }
  out.push(pts[pts.length - 1].clone());
  return out;
}
export function treeRadius(y) {
  let r = 0;
  for (const t of TIERS) if (y >= t.y0 && y <= t.y0 + t.h) r = Math.max(r, t.r * (1 - (y - t.y0) / t.h));
  return r;
}

function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const planks = (base, rep, vertical = false) => canvasTex(64, 64, (g, w, h) => {
  for (let i = 0; i < 8; i++) {
    const k = 0.85 + Math.random() * 0.3; g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
    if (vertical) g.fillRect(i * 8, 0, 8, h); else g.fillRect(0, i * 8, w, 8);
    g.fillStyle = 'rgba(30,15,5,0.5)'; if (vertical) g.fillRect(i * 8, 0, 1, h); else g.fillRect(0, i * 8, w, 1);
  }
}, rep);
function labelTex(text, bg) {
  return canvasTex(128, 48, (g, w, h) => {
    g.fillStyle = '#f4ead2'; g.fillRect(0, 0, w, h);
    g.strokeStyle = bg; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#2a1a10'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 22; g.font = `bold ${size}px Georgia, serif`;
    while (g.measureText(text).width > w - 16 && size > 10) { size--; g.font = `bold ${size}px Georgia, serif`; }
    g.fillText(text, w / 2, h / 2 + 1);
  });
}

// a random spot outside the cottage (for the falling snow seen through the windows)
function outsideXZ() { for (;;) { const x = (Math.random() - 0.5) * 30, z = (Math.random() - 0.5) * 30; if (Math.abs(x) > 5.6 || Math.abs(z) > 4.6) return [x, z]; } }

export class TreeGame {
  constructor(opts) {
    this.opts = opts;
    this.root = document.getElementById('game-root');
    this.$ = id => document.getElementById(id);
    this.keys = new Set(); this.paused = true; this.time = 0; this._hud = {};
    this.player = { pos: new THREE.Vector3(0, 0, 2.6), vel: V(), yaw: 0, pitch: -0.12, onGround: true, wantJump: false, crouch: false, eyeY: CFG.eye, bob: 0 };
    this.held = null; this.chain = null; this.placeT = 0;
    this.decos = []; this.strings = []; this.history = [];
    this.tmpO = V(); this.tmpD = V();
    this.setupRenderer(); this.setupRoom(); this.setupViewModel(); this.bindInput(); this.setupHud();
    this.load();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  setupRenderer() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75)); r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; r.autoClear = false;
    this.pixel = new PixelPass(r, { lines: this.opts.pixelLines || 540 });
    this.canvas = r.domElement; this.canvas.id = 'game-canvas'; this.root.prepend(this.canvas);
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.03, 100); this.camera.rotation.order = 'YXZ';
    this.onResize = () => { r.setSize(innerWidth, innerHeight); this.pixel.resize(); this.camera.aspect = this.vcam.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.vcam.updateProjectionMatrix(); };
    addEventListener('resize', this.onResize);
  }

  // ---------- the cottage room ----------
  setupRoom() {
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1420);
    this.mats = makeMaterials();
    const w = this.world = new World(scene, this.mats); w.half = 50;
    const RX = 5, RZ = 4, RH = 3.0;
    const floorM = new THREE.MeshStandardMaterial({ map: planks([120, 78, 46], [3, 3], true), roughness: 0.8 });
    const wallM = new THREE.MeshStandardMaterial({ map: planks([140, 96, 58], [3, 1.5]), roughness: 0.9 });
    const add = (o, x, y, z) => { o.position.set(x, y, z); scene.add(o); return o; };
    const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RZ * 2), floorM), 0, 0, 0); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    const ceil = add(new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RZ * 2), new THREE.MeshStandardMaterial({ map: planks([110, 72, 42], [3, 3], true), roughness: 0.9 })), 0, RH, 0); ceil.rotation.x = Math.PI / 2;
    for (let x = -RX + 1; x < RX; x += 2) add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, RZ * 2), mat(0x4a2e18, { roughness: 0.9 })), x, RH - 0.11, 0);
    // walls (with a window in the back wall and one in the east wall)
    const wallBox = (x, z, sx, sz, h = RH, y0 = 0) => { const m = add(new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wallM), x, y0 + h / 2, z); m.receiveShadow = true; w.boxes.push({ min: new THREE.Vector3(x - sx / 2, y0, z - sz / 2), max: new THREE.Vector3(x + sx / 2, y0 + h, z + sz / 2), move: true }); return m; };
    const WX = 2.6, WW = 1.4, WY0 = 0.95, WY1 = 2.15;          // back-wall window
    wallBox(-RX - 0.1, 0, 0.2, RZ * 2 + 0.4);
    wallBox(0, RZ + 0.1, RX * 2, 0.2);
    // back wall in pieces round the window
    wallBox((-RX + WX - WW / 2) / 2, -RZ - 0.1, WX - WW / 2 + RX, 0.2);
    wallBox((WX + WW / 2 + RX) / 2, -RZ - 0.1, RX - WX - WW / 2, 0.2);
    wallBox(WX, -RZ - 0.1, WW, 0.2, WY0); wallBox(WX, -RZ - 0.1, WW, 0.2, RH - WY1, WY1);
    // east wall round a second window
    const EZ = 0.6;
    wallBox(RX + 0.1, (-RZ + EZ - WW / 2) / 2, 0.2, EZ - WW / 2 + RZ);
    wallBox(RX + 0.1, (EZ + WW / 2 + RZ) / 2, 0.2, RZ - EZ - WW / 2);
    wallBox(RX + 0.1, EZ, 0.2, WW, WY0); wallBox(RX + 0.1, EZ, 0.2, WW, RH - WY1, WY1);
    // window frames + snowy night outside (a dark blue backdrop, snowy ground, pines, falling snow)
    const frameM = mat(0xf2ead8);
    const frame = (x, z, ry) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
      for (const [fx, fy, sx, sy] of [[0, WY0, WW + 0.12, 0.08], [0, WY1, WW + 0.12, 0.08], [-WW / 2, (WY0 + WY1) / 2, 0.08, WY1 - WY0], [WW / 2, (WY0 + WY1) / 2, 0.08, WY1 - WY0], [0, (WY0 + WY1) / 2, 0.04, WY1 - WY0], [0, (WY0 + WY1) / 2, WW, 0.04]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.26), frameM); b.position.set(fx, fy, 0); g.add(b);
      }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(WW + 0.3, 0.06, 0.4), frameM); sill.position.set(0, WY0 - 0.04, 0.1); g.add(sill);
      const snowL = new THREE.Mesh(new THREE.BoxGeometry(WW, 0.08, 0.12), this.mats.snow); snowL.position.set(0, WY0 + 0.04, -0.05); g.add(snowL);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(WW, WY1 - WY0), new THREE.MeshStandardMaterial({ color: 0x9ab8e0, transparent: true, opacity: 0.12, roughness: 0.05 })); glass.position.set(0, (WY0 + WY1) / 2, 0); g.add(glass);
    };
    frame(WX, -RZ - 0.1, 0); frame(RX + 0.1, EZ, -Math.PI / 2);
    const outside = new THREE.Group(); scene.add(outside);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 8), new THREE.MeshBasicMaterial({ color: 0x1a2a50, side: THREE.BackSide, fog: false })); outside.add(sky);
    const snowG = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshLambertMaterial({ color: 0x8a9ac8 })); snowG.rotation.x = -Math.PI / 2; snowG.position.y = -0.02; outside.add(snowG);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, d = 9 + Math.random() * 18, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(x) < RX + 2 && Math.abs(z) < RZ + 2) continue;
      const t = new THREE.Mesh(new THREE.ConeGeometry(1 + Math.random(), 3 + Math.random() * 3, 7), new THREE.MeshLambertMaterial({ color: 0x1f3a3a })); t.position.set(x, 2, z); outside.add(t);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.2, 7), new THREE.MeshLambertMaterial({ color: 0xc8d4f0 })); cap.position.set(x, 3.2, z); outside.add(cap);
    }
    const moon = new THREE.Mesh(new THREE.CircleGeometry(2, 20), new THREE.MeshBasicMaterial({ color: 0xfff4d8 })); moon.position.set(12, 14, -30); moon.lookAt(0, 1.5, 0); outside.add(moon);
    const nFl = 500, fp = new Float32Array(nFl * 3);
    for (let i = 0; i < nFl; i++) { const [x, z] = outsideXZ(); fp[i * 3] = x; fp[i * 3 + 1] = Math.random() * 8; fp[i * 3 + 2] = z; }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    this.flakes = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.06, map: this.mats.dot, transparent: true, depthWrite: false }));
    scene.add(this.flakes);
    // fireplace on the west wall: stone chimney breast, a dark opening, logs, flames, a mantel with stockings and garland
    const stone = mat(0x8a8478, { roughness: 1 });
    const fx = -RX + 0.35, fz = 0.3;
    // chimney breast built round an open firebox (0.9 m wide, 0.8 m high, 0.5 m deep) so the fire shows
    const OW = 0.9, OH = 0.8, BX = -RX + 0.7;
    for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.7, RH, (2.0 - OW) / 2), stone), -RX + 0.35, RH / 2, fz + s * (OW / 2 + (2.0 - OW) / 4));
    add(new THREE.Mesh(new THREE.BoxGeometry(0.7, RH - OH, OW), stone), -RX + 0.35, OH + (RH - OH) / 2, fz);
    const soot = mat(0x1a1210, { roughness: 1 });
    add(new THREE.Mesh(new THREE.BoxGeometry(0.06, OH, OW), soot), -RX + 0.2, OH / 2, fz);                                   // back
    for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.5, OH, 0.04), soot), -RX + 0.45, OH / 2, fz + s * (OW / 2 - 0.02));
    add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, OW), soot), -RX + 0.45, OH - 0.02, fz);                                // smoke shelf
    const arch = add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, OW + 0.16), mat(0x6e675c, { roughness: 1 })), BX + 0.02, OH + 0.04, fz); void arch;
    w.boxes.push({ min: new THREE.Vector3(-RX, 0, fz - 1.0), max: new THREE.Vector3(-RX + 0.72, RH, fz + 1.0), move: true });
    const hearth = add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 2.1), stone), BX + 0.2, 0.04, fz); void hearth;
    add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, OW - 0.1), mat(0x2a1a12, { roughness: 1 })), -RX + 0.45, 0.095, fz);  // ash bed
    // iron grate
    const iron = mat(0x2a2a2e, { metalness: 0.6, roughness: 0.5 });
    for (let i = 0; i < 5; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.025), iron), -RX + 0.45, 0.16, fz - 0.24 + i * 0.12);
    for (const s of [-1, 1]) { add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.03), iron), BX - 0.08, 0.2, fz + s * 0.3); add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat(0xb08a3a, { metalness: 0.8, roughness: 0.3 })), BX - 0.08, 0.33, fz + s * 0.3); }
    // logs: two along the grate and two crossed on top, bark with pale cut ends
    const bark = mat(0x4a3018, { roughness: 1 }), cut = mat(0xc89a62, { roughness: 1 }), charred = mat(0x1a120c, { roughness: 1 });
    const log = (x, y, z, len, r, ry, rz) => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(0, ry, rz); this.scene.add(g);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, len, 8), bark); b.rotation.x = Math.PI / 2; g.add(b);
      for (const e of [-1, 1]) { const c = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 8), e > 0 ? cut : charred); c.position.z = e * len / 2 + e * 0.001; if (e < 0) c.rotation.y = Math.PI; g.add(c); }
    };
    log(-RX + 0.38, 0.22, fz, 0.62, 0.06, 0, 0); log(-RX + 0.52, 0.22, fz, 0.6, 0.055, 0, 0);
    log(-RX + 0.45, 0.32, fz - 0.1, 0.55, 0.05, 0.6, 0.15); log(-RX + 0.45, 0.32, fz + 0.1, 0.55, 0.05, -0.6, -0.15);
    // glowing embers under and between the logs
    this.embers = [];
    for (let i = 0; i < 16; i++) { const e = add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.02 + Math.random() * 0.02, 0), new THREE.MeshBasicMaterial({ color: [0xff4a10, 0xff7a20, 0xffb040][i % 3] })), -RX + 0.3 + Math.random() * 0.32, 0.12 + Math.random() * 0.05, fz + (Math.random() - 0.5) * 0.6); this.embers.push(e); }
    // flames: tall outer licks, brighter cores, a white-hot heart (additive, so they glow)
    this.flames = [];
    const fl = (c, op, add_) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, blending: add_ ? THREE.AdditiveBlending : THREE.NormalBlending });
    const layers = [[0.09, 0.42, fl(0xff5a10, 0.85, false), 5], [0.065, 0.34, fl(0xff9a20, 0.8, true), 5], [0.045, 0.24, fl(0xffd060, 0.85, true), 4], [0.03, 0.15, fl(0xfff4c0, 0.9, true), 3]];
    for (const [r, h, m, n] of layers) for (let i = 0; i < n; i++) {
      const f = add(new THREE.Mesh(new THREE.ConeGeometry(r * (0.8 + Math.random() * 0.4), h, 7, 1, true), m), -RX + 0.45 + (Math.random() - 0.5) * 0.12, 0.3 + h / 2, fz + (i / Math.max(1, n - 1) - 0.5) * 0.48);
      f.geometry.translate(0, 0, 0); f.userData.base = f.position.y; this.flames.push(f);
    }
    this.nFire = this.flames.length;
    const mantel = add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 2.3), mat(0x5a3418)), -RX + 0.85, 1.2, fz);
    void mantel;
    for (let i = 0; i < 3; i++) {
      const sc = [0xc0392b, 0x2e8b57, 0xc0392b][i], z = fz - 0.6 + i * 0.6;
      add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.16), mat(sc, { roughness: 1 })), -RX + 1.0, 0.98, z);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.22), mat(sc, { roughness: 1 })), -RX + 1.0, 0.87, z + 0.04);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.17), mat(0xffffff, { roughness: 1 })), -RX + 1.0, 1.12, z);
    }
    const mg = []; for (let i = 0; i <= 12; i++) { const t = i / 12; mg.push(new THREE.Vector3(-RX + 1.05, 1.25 - Math.sin(t * Math.PI * 3) ** 2 * 0.12, fz - 1.1 + t * 2.2)); }
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mg), 40, 0.04, 6), mat(0x2e6b3a, { roughness: 1 })));
    const mantelLights = makeFairyLights(mg.map(p => p.clone().add(new THREE.Vector3(0.03, -0.02, 0))), { spacing: 0.15, sag: 0, size: 0.018 }); scene.add(mantelLights);
    this.twinkles = [mantelLights];
    for (const z of [fz - 0.95, fz + 0.95]) { add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), mat(0xf6f1e4)), -RX + 0.85, 1.35, z); this.flames.push(add(new THREE.Mesh(new THREE.SphereGeometry(0.018, 5, 4), new THREE.MeshBasicMaterial({ color: 0xffd060 })), -RX + 0.85, 1.47, z)); }
    this.fireLight = new THREE.PointLight(0xff8a3a, 6, 8, 1.4); this.fireLight.position.set(-RX + 1.2, 0.7, fz); scene.add(this.fireLight);
    // armchair by the fire with a mug on a side table, a rug, a bookshelf, a rocking horse
    const chair = new THREE.Group(); chair.position.set(-3.0, 0, 2.6); chair.rotation.y = Math.atan2(1.5, 2.3); scene.add(chair);   // facing the fire
    const cm = mat(0x7a1f17, { roughness: 1 });
    for (const [x, y, z, sx, sy, sz] of [[0, 0.3, 0, 0.8, 0.3, 0.75], [0, 0.75, 0.33, 0.8, 0.7, 0.18], [-0.38, 0.5, 0, 0.14, 0.4, 0.75], [0.38, 0.5, 0, 0.14, 0.4, 0.75]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), cm); b.position.set(x, y, z); chair.add(b); }
    w.cyl(-3.0, 2.6, 0.5, 0, 1);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 10), mat(0x5a3418)), -3.8, 0.25, 1.6);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 8), mat(0xf1e8d8)), -3.8, 0.55, 1.6);
    w.cyl(-3.8, 1.6, 0.3, 0, 0.6);
    const rug = add(new THREE.Mesh(new THREE.CircleGeometry(1.7, 24), mat(0x8a1a1a, { roughness: 1 })), TX, 0.01, TZ + 0.2); rug.rotation.x = -Math.PI / 2;
    const rug2 = add(new THREE.Mesh(new THREE.RingGeometry(1.45, 1.6, 24), mat(0xe8c060, { roughness: 1 })), TX, 0.012, TZ + 0.2); rug2.rotation.x = -Math.PI / 2;
    const shelf = new THREE.Group(); shelf.position.set(RX - 0.25, 0, -2.6); scene.add(shelf);
    { const sh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.0, 1.2), mat(0x5a3418)); sh.position.y = 1.0; shelf.add(sh); }
    for (let r2 = 0; r2 < 4; r2++) for (let k = 0; k < 7; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3 + Math.random() * 0.06, 0.1), mat([0x8a1a1a, 0x1f4a6a, 0x2e5d3a, 0x8a6a2a][(k + r2) % 4])); b.position.set(-0.22, 0.25 + r2 * 0.48, -0.45 + k * 0.14); shelf.add(b); }
    w.boxes.push({ min: new THREE.Vector3(RX - 0.5, 0, -3.2), max: new THREE.Vector3(RX, 2, -2.0), move: true });
    // the tree: stand, trunk, five tiers of pine
    const tree = new THREE.Group(); tree.position.set(TX, 0, TZ); scene.add(tree);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.28, 12), mat(0x8a1a1a)); stand.position.y = 0.14; tree.add(stand);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.6, 8), this.mats.bark); trunk.position.y = 0.4; tree.add(trunk);
    TIERS.forEach((t, i) => { const c = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 10), i % 2 ? this.mats.pineDark : this.mats.pine); c.position.y = t.y0 + t.h / 2; c.rotation.y = i * 0.5; c.castShadow = true; c.receiveShadow = true; tree.add(c); });
    w.cyl(TX, TZ, 0.95, 0, 0.9); w.cyl(TX, TZ, 0.6, 0.9, 2.5);
    this.decoGroup = new THREE.Group(); scene.add(this.decoGroup);
    // two low tables either side of the tree with the labelled boxes on them, and a crate of presents
    const tableM = mat(0x6b4426, { roughness: 0.8 });
    const left = ['red', 'gold', 'blue', 'silver', 'cane', 'ginger', 'bell', 'flake'], right = ['lights', 'white', 'garland', 'tinsel', 'beads', 'star', 'bow', 'pine'];
    this.boxes = [];
    for (const [side, list] of [[-1, left], [1, right]]) {
      const tx = side * 2.3, tz0 = 0.9, len = 2.4;
      add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, len), tableM), tx, 0.62, tz0);
      for (const [lx, lz] of [[-0.26, -len / 2 + 0.06], [0.26, -len / 2 + 0.06], [-0.26, len / 2 - 0.06], [0.26, len / 2 - 0.06]]) add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), tableM), tx + lx, 0.31, tz0 + lz);
      w.boxes.push({ min: new THREE.Vector3(tx - 0.31, 0, tz0 - len / 2), max: new THREE.Vector3(tx + 0.31, 0.65, tz0 + len / 2), move: true });
      list.forEach((kind, i) => this.makeBox(kind, tx, 0.65, tz0 - len / 2 + 0.15 + i * (len - 0.3) / (list.length - 1), side));
    }
    this.makeBox('present', 1.1, 0, 0.25, 0, 0.5);
    // lights: warm lamp, fire, a cool spill of moonlight from the windows, soft fill
    scene.add(new THREE.HemisphereLight(0xffe2c0, 0x3a2418, 0.55));
    const lamp = new THREE.PointLight(0xffd8a0, 9, 12, 1.3); lamp.position.set(0.5, 2.6, 1.0); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.002; scene.add(lamp);
    const shade = add(new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.25, 10, 1, true), mat(0xf2d8a0, { emissive: 0xffc070, emissiveIntensity: 0.8, side: THREE.DoubleSide })), 0.5, 2.75, 1.0); void shade;
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.25, 4), mat(0x222222)), 0.5, 2.88, 1.0);
    const moonL = new THREE.DirectionalLight(0x8aa8ff, 0.5); moonL.position.set(6, 6, -8); scene.add(moonL);
    this.treeGlow = new THREE.PointLight(0xffc880, 0, 4, 1.5); this.treeGlow.position.set(TX, 1.4, TZ + 0.9); scene.add(this.treeGlow);
    // preview marker + a line from the last string point
    this.marker = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 4, 16), new THREE.MeshBasicMaterial({ color: 0x9aff9a, depthTest: false, transparent: true, opacity: 0.85 })); this.marker.renderOrder = 10; scene.add(this.marker);
    this.chainLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: 0x9aff9a, depthTest: false, transparent: true, opacity: 0.7 })); this.chainLine.renderOrder = 10; this.chainLine.frustumCulled = false; scene.add(this.chainLine);
  }

  // A small open box with a label on its front and a few of the decorations inside.
  makeBox(kind, x, y, z, side, scale = 1) {
    const K = KINDS[kind], g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = side < 0 ? Math.PI / 2 : side > 0 ? -Math.PI / 2 : 0; this.scene.add(g);
    const W = 0.24 * (scale > 1 ? scale : 1) * (kind === 'present' ? 2.4 : 1), D = 0.2 * (kind === 'present' ? 2.4 : 1), H = 0.11 * (kind === 'present' ? 2.2 : 1);
    const bm = mat(K.box, { roughness: 0.85 });
    for (const [bx, bz, sx, sz] of [[0, D / 2, W, 0.012], [0, -D / 2, W, 0.012], [W / 2, 0, 0.012, D], [-W / 2, 0, 0.012, D]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, H, sz), bm); b.position.set(bx, H / 2, bz); g.add(b); }
    const bot = new THREE.Mesh(new THREE.BoxGeometry(W, 0.01, D), bm); bot.position.y = 0.005; g.add(bot);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.92, H * 0.62), new THREE.MeshStandardMaterial({ map: labelTex(K.label, '#' + K.box.toString(16).padStart(6, '0')), roughness: 0.9 })); lab.position.set(0, H / 2, D / 2 + 0.008); g.add(lab);
    // samples peeking out of the top
    for (let i = 0; i < (kind === 'present' ? 3 : 3); i++) {
      const d = makeDeco(kind, Math.random()); d.scale.setScalar(kind === 'present' ? 0.7 : kind === 'star' ? 0.4 : 0.8);
      d.position.set((i - 1) * W * 0.28, kind === 'present' ? 0.02 : H + 0.02, (Math.random() - 0.5) * D * 0.3);
      if (kind !== 'present') d.rotation.z = (Math.random() - 0.5) * 0.6; g.add(d);
    }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const wp = new THREE.Vector3(); g.getWorldPosition(wp);
    const turned = Math.abs(Math.sin(g.rotation.y)) > 0.5, bx = turned ? D : W, bz = turned ? W : D;
    const box = { min: new THREE.Vector3(wp.x - bx / 2 - 0.02, y, wp.z - bz / 2 - 0.02), max: new THREE.Vector3(wp.x + bx / 2 + 0.02, y + H + 0.08, wp.z + bz / 2 + 0.02), move: false, kind };
    this.world.boxes.push(box); this.boxes.push(box);
  }

  setupViewModel() {
    const vs = this.vscene = new THREE.Scene();
    vs.add(new THREE.HemisphereLight(0xffe2c0, 0x3a2418, 1.1));
    const key = new THREE.DirectionalLight(0xffd8a8, 1.5); key.position.set(-1, 1.5, 1); vs.add(key);
    this.vcam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 10);
    this.vrig = new THREE.Group(); vs.add(this.vrig);
    this.vbase = new THREE.Vector3(0.2, -0.2, -0.5);
  }
  setHeld(kind) {
    if (this.heldObj) this.vrig.remove(this.heldObj);
    this.heldObj = null; this.held = kind; this.chain = null;
    if (!kind) return;
    const holder = new THREE.Group();
    const d = makeDeco(kind, 0.6); d.scale.setScalar(kind === 'present' ? 0.26 : kind === 'star' ? 0.5 : 1.1);
    d.position.set(-0.02, kind === 'present' ? 0.0 : 0.02, 0); holder.add(d);
    const AS = 1.25, arm = makeGloveArm({ sleeveLen: 1.4, pole: 0.012 / AS }); arm.scale.setScalar(AS); arm.rotation.y = Math.atan2(-1.3, 1); holder.add(arm);
    holder.rotation.set(0.35, -0.3, -0.05);
    this.vrig.add(holder); this.heldObj = holder; this.getT = 1;
  }

  // ---------- input ----------
  bindInput() {
    const c = this.canvas;
    this.onKeyDown = e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.player.wantJump = true;
      if (e.code === 'KeyC' || e.code === 'ControlLeft') this.crouch();
      if (e.code === 'KeyZ') this.undo();
      if (e.code === 'KeyP') this.photo();
      if (e.code === 'KeyM') Music.toggle();
    };
    this.onKeyUp = e => this.keys.delete(e.code);
    this.onMouseMove = e => { if (document.pointerLockElement !== c) return; this.look(e.movementX, e.movementY); };
    this.onMouseDown = e => {
      if (!this.touch && document.pointerLockElement !== c) { c.requestPointerLock(); return; }
      Sfx.unlock();
      if (e.button === 0) this.primary();
      if (e.button === 2) this.secondary();
    };
    this.onLockChange = () => { if (!this.touch) this.setPaused(document.pointerLockElement !== c); };
    this.onContext = e => e.preventDefault();
    document.addEventListener('keydown', this.onKeyDown); document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('mousemove', this.onMouseMove); c.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('pointerlockchange', this.onLockChange); document.addEventListener('contextmenu', this.onContext);
    if (isTouch()) {
      this.touch = new TouchControls({
        onLook: (dx, dy) => this.look(dx, dy), onJump: () => { this.player.wantJump = true; }, onCrouch: () => this.crouch(),
        onPrimary: d => d && this.primary(), onSecondary: d => d && this.secondary(), onPause: () => this.setPaused(true),
        labels: { primary: 'Place', secondary: 'Pick up' }, extra: [{ label: 'Undo', on: () => this.undo() }, { label: '📷 Photo', on: () => this.photo() }],
      });
    }
  }
  look(dx, dy) { const s = 0.0022 * (this.opts.sensitivity || 1), p = this.player; p.yaw -= dx * s; p.pitch = clamp(p.pitch - dy * s, -1.45, 1.45); }
  crouch() {
    const p = this.player; p.crouch = !p.crouch;
    if (this.held) { this.toast('Hands free', ''); this.setHeld(null); Sfx.play('pickup'); }
  }
  setPaused(p) {
    this.paused = p; this.$('tr-pause').classList.toggle('hidden', !p); this.keys.clear();
    if (this.touch) this.touch.show(!p);
  }

  // ---------- aiming ----------
  // First hit of the look ray on the tree's cones: {point, out (unit vector away from the trunk)} or null.
  rayTree(o, d, maxT) {
    const inside = q => { const y = q.y; if (y < TBASE || y > TOP) return false; return Math.hypot(q.x - TX, q.z - TZ) < treeRadius(y); };
    const q = V();
    let prev = 0;
    for (let t = 0.05; t < maxT; t += 0.025) {
      q.copy(o).addScaledVector(d, t);
      if (inside(q)) {
        let a = prev, b = t;
        for (let k = 0; k < 8; k++) { const m = (a + b) / 2; q.copy(o).addScaledVector(d, m); if (inside(q)) b = m; else a = m; }
        q.copy(o).addScaledVector(d, b);
        const out = new THREE.Vector3(q.x - TX, 0, q.z - TZ); if (out.lengthSq() < 1e-6) out.set(0, 0, 1); out.normalize();
        return { point: q.clone(), out, t: b };
      }
      prev = t;
    }
    return null;
  }
  target() {
    const o = this.tmpO.copy(this.camera.position), d = this.camera.getWorldDirection(this.tmpD);
    const w = this.world;
    const hit = w.raycast(o, d, CFG.reach);
    let boxHit = null;
    if (hit && hit.box && hit.box.kind) boxHit = hit;
    const tr = this.rayTree(o, d, CFG.reach + 0.6);
    // a decoration under the crosshair (to take it off)
    let deco = null, dBest = 0.11;
    for (const D of this.decos) {
      const c = D.obj.getWorldPosition(V()); c.y -= D.kind === 'present' ? -0.1 : 0.06;
      const t = (c.x - o.x) * d.x + (c.y - o.y) * d.y + (c.z - o.z) * d.z; if (t < 0 || t > CFG.reach + 0.6) continue;
      const miss = c.clone().sub(o).addScaledVector(d, -t).length(); const lim = D.kind === 'present' ? 0.25 : D.kind === 'star' ? 0.2 : 0.09;
      if (miss < lim && miss / lim < dBest / 0.11 && (!tr || t < tr.t + 0.25)) { dBest = miss / lim * 0.11; deco = D; }
    }
    let str = null;
    if (!deco && tr) for (const S of this.strings) for (const p of S.pts) if (p.distanceTo(tr.point) < 0.1) { str = S; break; }
    if (boxHit && (!tr || boxHit.t < tr.t)) return { kind: 'box', box: boxHit.box };
    if (deco) return { kind: 'deco', deco, tree: tr };
    if (str) return { kind: 'string', str, tree: tr };
    if (tr) return { kind: 'tree', ...tr };
    // floor round the tree (presents)
    if (d.y < -0.05) { const t = -o.y / d.y; if (t < CFG.reach + 1) { const p = o.clone().addScaledVector(d, t); const r = Math.hypot(p.x - TX, p.z - TZ); if (r < 2.0 && r > 0.4) return { kind: 'floor', point: p }; } }
    return null;
  }

  // ---------- actions ----------
  secondary() {
    if (this.paused) return;
    const a = this.aim;
    if (!a) return;
    if (a.kind === 'box') {
      if (this.held === a.box.kind) return;
      this.setHeld(a.box.kind); Sfx.play('pickup');
      const K = KINDS[a.box.kind];
      this.toast(K.label, K.type === 'string' ? 'Left-click the tree, again and again: the string runs from point to point' : K.type === 'top' ? 'Left-click the tree to put it on top' : K.type === 'floor' ? 'Left-click the floor under the tree' : 'Left-click the tree to hang one');
      return;
    }
    if (a.kind === 'deco') { this.removeDeco(a.deco); Sfx.play('pickup'); return; }
    if (a.kind === 'string') { this.removeString(a.str); Sfx.play('pickup'); }
  }
  primary() {
    if (this.paused || !this.held) return;
    const a = this.aim, K = KINDS[this.held];
    if (!a) return;
    if (K.type === 'floor') {
      const p = a.kind === 'floor' ? a.point : null;
      if (!p) return this.toast('Put presents on the floor', 'round the bottom of the tree');
      this.addDeco({ kind: this.held, x: p.x, y: 0.015, z: p.z, ry: Math.random() * 6, seed: Math.random() });
      return;
    }
    const tr = a.kind === 'tree' ? a : a.tree;
    if (!tr) return;
    if (K.type === 'top') {
      const old = this.decos.find(D => D.kind === 'star'); if (old) this.removeDeco(old, true);
      this.addDeco({ kind: 'star', x: TX, y: TOP - 0.08, z: TZ, ry: 0, seed: 0.5 });
      this.toast('The star is on top!', ''); return;
    }
    const p = tr.point.clone().addScaledVector(tr.out, 0.02);
    if (K.type === 'hang') { this.addDeco({ kind: this.held, x: p.x, y: p.y, z: p.z, ry: Math.atan2(tr.out.x, tr.out.z), seed: Math.random() }); return; }
    // strings
    const sp = tr.point.clone().addScaledVector(tr.out, 0.035);
    if (!this.chain) {
      const S = { kind: this.held, pts: [sp], obj: null };
      this.strings.push(S); this.chain = S; this.history.push({ type: 'string', S, n: 1 });
      Sfx.play('place'); this.toast('Started a string', 'Click round the tree to run it on · crouch (C) to finish'); return;
    }
    const S = this.chain, last = S.pts[S.pts.length - 1];
    if (last.distanceTo(sp) < 0.05) return;
    // drape from the last point to this one, kept outside the branches
    const n = Math.max(2, Math.ceil(last.distanceTo(sp) / 0.12));
    const la = Math.atan2(last.z - TZ, last.x - TX); let ba = Math.atan2(sp.z - TZ, sp.x - TX);
    while (ba - la > Math.PI) ba -= Math.PI * 2; while (ba - la < -Math.PI) ba += Math.PI * 2;
    for (let i = 1; i <= n; i++) {
      const t = i / n, y = last.y + (sp.y - last.y) * t - Math.sin(t * Math.PI) * Math.min(0.12, last.distanceTo(sp) * 0.08);
      const ang = la + (ba - la) * t, r = Math.max(treeRadius(y) + 0.035, Math.hypot(last.x - TX, last.z - TZ) * (1 - t) + Math.hypot(sp.x - TX, sp.z - TZ) * t);
      S.pts.push(new THREE.Vector3(TX + Math.cos(ang) * r, y, TZ + Math.sin(ang) * r));
    }
    this.history.push({ type: 'extend', S, n: S.pts.length - n });
    this.buildString(S); Sfx.play('place'); this.save();
  }
  addDeco(data, quiet = false) {
    const obj = makeDeco(data.kind, data.seed); obj.position.set(data.x, data.y, data.z); obj.rotation.y = data.ry;
    if (KINDS[data.kind] && KINDS[data.kind].type === 'hang') {
      // the ornament hangs below where it was clicked, where the tree is wider: move it out until none of it is inside the branches
      const bb = new THREE.Box3().setFromObject(makeDeco(data.kind, data.seed)), back = Math.max(0, -bb.min.z), side = Math.max(-bb.min.x, bb.max.x);
      let need = 0;
      for (let k = 0; k <= 6; k++) { const y = data.y + bb.min.y + (bb.max.y - bb.min.y) * k / 6; need = Math.max(need, Math.hypot(treeRadius(y) + back + 0.012, side * 0.5)); }
      const dx = data.x - TX, dz = data.z - TZ, r0 = Math.hypot(dx, dz) || 1;
      if (need > r0) obj.position.set(TX + dx / r0 * need, data.y, TZ + dz / r0 * need);
    }
    obj.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.decoGroup.add(obj);
    const D = { ...data, obj }; this.decos.push(D);
    if (!quiet) { this.history.push({ type: 'deco', D }); Sfx.play(data.kind === 'present' ? 'land' : data.kind === 'bell' ? 'jingle' : 'place'); this.save(); }
    return D;
  }
  removeDeco(D, quiet = false) {
    this.decoGroup.remove(D.obj); this.decos.splice(this.decos.indexOf(D), 1);
    if (!quiet) { this.history.push({ type: 'remove', D }); this.save(); }
  }
  buildString(S) {
    if (S.obj) { this.decoGroup.remove(S.obj); this.twinkles = this.twinkles.filter(t => t !== S.obj.userData.bulbs); }
    S.obj = makeString(S.kind, wrapString(S.pts)); this.decoGroup.add(S.obj);
    if (S.obj.userData.bulbs) this.twinkles.push(S.obj.userData.bulbs);
  }
  removeString(S, quiet = false) {
    if (S.obj) { this.decoGroup.remove(S.obj); this.twinkles = this.twinkles.filter(t => t !== S.obj.userData.bulbs); }
    this.strings.splice(this.strings.indexOf(S), 1); if (this.chain === S) this.chain = null;
    if (!quiet) { this.history.push({ type: 'removeString', S }); this.save(); }
  }
  undo() {
    const h = this.history.pop(); if (!h) return;
    if (h.type === 'deco') this.removeDeco(h.D, true);
    else if (h.type === 'remove') { const D = this.addDeco(h.D, true); h.D.obj = D.obj; }
    else if (h.type === 'string') this.removeString(h.S, true);
    else if (h.type === 'extend') { h.S.pts.length = h.n; this.buildString(h.S); }
    else if (h.type === 'removeString') { this.strings.push(h.S); this.buildString(h.S); }
    Sfx.play('click'); this.save();
  }
  clearTree() {
    for (const D of [...this.decos]) this.removeDeco(D, true);
    for (const S of [...this.strings]) this.removeString(S, true);
    this.history = []; this.chain = null; this.save();
  }

  // ---------- saving ----------
  save() {
    const r = v => Math.round(v * 1000) / 1000;
    const data = { v: 2, decos: this.decos.map(D => ({ kind: D.kind, x: r(D.x), y: r(D.y), z: r(D.z), ry: r(D.ry), seed: r(D.seed) })), strings: this.strings.filter(S => S.pts.length > 1 || S === this.chain).map(S => ({ kind: S.kind, pts: S.pts.map(p => [r(p.x), r(p.y), r(p.z)]) })) };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch {}
  }
  load() {
    let data = null; try { data = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch {}
    if (!data) return;
    if (!data.v) {                                         // an older, taller tree: squash its decorations onto this one
      const ky = TH / OLD_TREE.TH, kr = TRAD / OLD_TREE.TRAD;
      const fit = (x, y, z) => y <= TBASE ? [x, y, z] : [TX + (x - TX) * kr, TBASE + (y - TBASE) * ky, TZ + (z - TZ) * kr];
      for (const d of data.decos || []) { if (d.kind === 'present') continue; if (d.kind === 'star') { d.y = TOP - 0.08; continue; } [d.x, d.y, d.z] = fit(d.x, d.y, d.z); }
      for (const st of data.strings || []) st.pts = st.pts.map(q => fit(...q));
    }
    for (const d of data.decos || []) this.addDeco(d, true);
    for (const s of data.strings || []) { const S = { kind: s.kind, pts: s.pts.map(p => new THREE.Vector3(...p)), obj: null }; this.strings.push(S); this.buildString(S); }
    if ((data.decos || []).length + (data.strings || []).length) this.toast('Welcome back!', 'Your tree is just as you left it', 3.5);
  }
  photo() {
    this.wantPhoto = true; Sfx.play('camera');
    this.$('tr-flash').classList.remove('go'); void this.$('tr-flash').offsetWidth; this.$('tr-flash').classList.add('go');
  }

  // ---------- loop ----------
  frame = now => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (!this.paused) this.update(dt);
    this.render(dt);
  };
  update(dt) {
    this.time += dt;
    const p = this.player, w = this.world;
    const k = this.keys, mv = this.touch ? this.touch.move : { f: 0, s: 0 };
    const f = clamp((k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + mv.f, -1, 1);
    const s = clamp((k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + mv.s, -1, 1);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const wish = V().set(fx * f + rx * s, 0, fz * f + rz * s); if (wish.lengthSq() > 1) wish.normalize();
    const speed = p.crouch ? CFG.walk * 0.55 : CFG.walk, acc = CFG.accel * dt;
    const dvx = wish.x * speed - p.vel.x, dvz = wish.z * speed - p.vel.z, dl = Math.hypot(dvx, dvz);
    if (dl > 0) { const kk = Math.min(1, acc / dl); p.vel.x += dvx * kk; p.vel.z += dvz * kk; }
    if (p.wantJump && p.onGround) { if (p.crouch) p.crouch = false; else { p.vel.y = CFG.jumpV; p.onGround = false; Sfx.play('jump'); } }
    p.wantJump = false;
    p.vel.y -= CFG.gravity * dt;
    const prevY = p.pos.y;
    p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt;
    w.collideCircle(p.pos, CFG.radius, p.pos.y + 0.3, p.pos.y + 1.7);
    p.pos.y += p.vel.y * dt;
    const floor = w.floorAt(p.pos.x, p.pos.z, CFG.radius, Math.max(prevY, p.pos.y) + 0.3);
    if (p.pos.y <= floor) { p.pos.y = floor; p.vel.y = 0; p.onGround = true; } else p.onGround = p.pos.y - floor < 0.03;
    p.eyeY += ((p.crouch ? CFG.crouchEye : CFG.eye) - p.eyeY) * Math.min(1, dt * 10);
    const sp = Math.hypot(p.vel.x, p.vel.z); if (p.onGround) p.bob += dt * sp * 2.2;
    // fire, candles, twinkling lights, snow outside
    this.fireLight.intensity = 6 + Math.sin(this.time * 11) * 0.8 + Math.sin(this.time * 23.7) * 0.6;
    this.flames.forEach((fl, i) => {
      if (i < this.nFire) { const k = 0.75 + 0.45 * Math.abs(Math.sin(this.time * (6 + i * 0.7) + i * 1.3)) + 0.15 * Math.sin(this.time * 17 + i); fl.scale.set(1 + Math.sin(this.time * 9 + i) * 0.12, k, 1 + Math.cos(this.time * 8 + i) * 0.12); fl.position.y = fl.userData.base + (k - 1) * fl.geometry.parameters.height * 0.5; fl.rotation.y += 0.02; }
      else fl.scale.y = 1.4 + 0.35 * Math.abs(Math.sin(this.time * (5 + i) + i));
    });
    if (this.embers) this.embers.forEach((e, i) => e.material.color.setHSL(0.03 + 0.04 * (0.5 + 0.5 * Math.sin(this.time * (2 + i % 5) + i)), 1, 0.5));
    if (Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4)) for (const t of this.twinkles) twinkleLights(t, this.time);
    const lit = this.strings.some(S => S.kind === 'lights' || S.kind === 'white');
    this.treeGlow.intensity = lit ? 2.5 + Math.sin(this.time * 2) * 0.3 : 0;
    const fp = this.flakes.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) { let y = fp.getY(i) - dt * 0.6; if (y < 0) { y = 8; const [x, z] = outsideXZ(); fp.setX(i, x); fp.setZ(i, z); } fp.setY(i, y); }
    fp.needsUpdate = true;
    for (const D of this.decos) if (D.obj.userData.spin) D.obj.userData.spin.rotation.y += dt * 0.6;
    this.getT = Math.max(0, (this.getT || 0) - dt * 3);
  }
  render(dt) {
    const p = this.player, cam = this.camera;
    cam.position.set(p.pos.x, p.pos.y + p.eyeY, p.pos.z); cam.rotation.set(p.pitch, p.yaw, 0); cam.updateMatrixWorld();
    if (!this.paused) this.aim = this.target();
    // marker on the tree where the decoration would go, and the line on from the last string point
    const a = this.aim, K = this.held && KINDS[this.held];
    let mp = null;
    if (K && a) { const tr = a.kind === 'tree' ? a : a.tree; if (K.type === 'floor' && a.kind === 'floor') mp = a.point; else if (K.type !== 'floor' && tr) mp = K.type === 'top' ? new THREE.Vector3(TX, TOP, TZ) : tr.point; }
    this.marker.visible = !!mp; if (mp) { this.marker.position.copy(mp); this.marker.lookAt(cam.position); }
    this.chainLine.visible = !!(this.chain && mp && K.type === 'string');
    if (this.chainLine.visible) { const last = this.chain.pts[this.chain.pts.length - 1]; this.chainLine.geometry.setFromPoints([last, mp]); }
    // the hand
    const rig = this.vrig;
    if (this.heldObj) {
      const bobK = Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 3);
      rig.position.copy(this.vbase); rig.position.x += Math.cos(p.bob) * 0.01 * bobK; rig.position.y += Math.abs(Math.sin(p.bob)) * 0.012 * bobK - this.getT * 0.3 + Math.sin(this.time * 1.3) * 0.004;
    }
    const r = this.renderer;
    this.pixel.begin(cam); r.render(this.scene, cam); this.pixel.overlay(); if (this.heldObj) r.render(this.vscene, this.vcam); this.pixel.end();
    if (this.wantPhoto) {
      this.wantPhoto = false;
      const url = this.canvas.toDataURL('image/png'), aEl = document.createElement('a');
      aEl.href = url; aEl.download = 'my-christmas-tree.png'; document.body.appendChild(aEl); aEl.click(); aEl.remove();
      this.lastPhoto = url.length;
      this.toast('Photo saved', 'my-christmas-tree.png');
    }
    this.updateHud(dt);
  }

  // ---------- HUD ----------
  setupHud() {
    this.$('tr-hud').classList.remove('hidden'); this.$('tr-pause').classList.toggle('hidden', !this.paused);
    this.toast('The Cozy Cottage', 'Right-click a box to pick up a decoration, left-click the tree to put it on', 4.5);
  }
  set(id, html) { if (this._hud[id] !== html) { this._hud[id] = html; this.$(id).innerHTML = html; } }
  toast(big, small = '', t = 2.6) { this.$('tr-toast').innerHTML = `<div class="big">${big}</div>${small ? `<div class="small">${small}</div>` : ''}`; this.$('tr-toast').classList.add('show'); this.toastT = t; }
  updateHud(dt) {
    if ((this.toastT -= dt) <= 0) this.$('tr-toast').classList.remove('show');
    const a = this.aim, R = this.touch ? 'Pick up' : 'Right-click', L = this.touch ? 'Place' : 'Click';
    let pr = '';
    if (a && a.kind === 'box') pr = this.held === a.box.kind ? `${KINDS[a.box.kind].label}` : `<b>${R}</b> take ${KINDS[a.box.kind].label.toLowerCase()}`;
    else if (a && a.kind === 'deco') pr = `<b>${R}</b> take it off` + (this.held ? ` · <b>${L}</b> put one on` : '');
    else if (a && a.kind === 'string') pr = `<b>${R}</b> take the string off` + (this.held ? ` · <b>${L}</b> put on` : '');
    else if (this.held && a) pr = `<b>${L}</b> ${KINDS[this.held].type === 'string' ? (this.chain ? 'run the string here' : 'start a string here') : 'put it here'}`;
    this.set('tr-prompt', pr);
    this.set('tr-held', this.held ? `Holding: <b>${KINDS[this.held].label}</b> <span>${this.touch ? 'double-tap ⤒' : 'C'} to put down</span>` : '');
    this.set('tr-count', `${this.decos.length + this.strings.reduce((n, S) => n + Math.max(0, S.pts.length - 1) * 0 + 1, 0)} decorations`);
  }

  dispose() {
    cancelAnimationFrame(this.raf); this.save();
    document.removeEventListener('keydown', this.onKeyDown); document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('mousemove', this.onMouseMove); document.removeEventListener('pointerlockchange', this.onLockChange);
    document.removeEventListener('contextmenu', this.onContext); removeEventListener('resize', this.onResize);
    if (document.pointerLockElement) document.exitPointerLock();
    if (this.touch) this.touch.dispose();
    this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.renderer.dispose(); this.canvas.remove();
    this.$('tr-hud').classList.add('hidden'); this.$('tr-pause').classList.add('hidden');
  }
}
