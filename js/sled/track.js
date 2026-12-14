// Sled Race: the tracks. Each track runs straight down a hill from the start gate (z = 0) to the finish (z = -L).
// Everything is made from a seed, so a track is the same every time (ghost runs and online races need that).
//   obstacles: pine trees, snowmen, rocks, small cottages (crash = tumble, back to the lowest speed)
//   ravines:   right across the track; cross on the narrow bridge, or jump off a ramp (needs speed); fall in = pulled out
//   ice:       shiny patches that give a short speed boost (some sit on the high paths)
//   paths:     raised wooden runs on posts: ride up the ramp, stay on (no obstacles up there, they can span a ravine), ride down; slide off the side = drop
import * as THREE from 'three';
import { makePineTree, makeSnowman, makeFairyLights, shadowAll } from '../shared/winter.js';

export const SLOPE = 0.27;                 // drop per metre down the hill
export const groundY = z => z * SLOPE;     // z is negative going down
// the real ground, run-out included: 8 m past the finish (z = -L) the hill flattens out and rises very gently
export const groundAt = (z, L) => z >= -L - 8 ? groundY(z) : groundY(-L - 8) - (z + L + 8) * 0.02;
export const HALFW = 15;                   // track half-width

export const TRACKS = [
  { id: 'bunny', name: 'Bunny Hill', blurb: 'Short and gentle: a few trees and snowmen, one ravine with a wide bridge.', seed: 11, L: 620, trees: 0.6, snowmen: 1.2, rocks: 0.3, cottages: 0.2, ravines: 1, bridgeW: 4.4, ice: 0.5 },
  { id: 'pines', name: 'Pine Forest', blurb: 'Weave through a thick pine forest and rocks. Two ravines.', seed: 27, L: 880, trees: 2.6, snowmen: 0.5, rocks: 0.8, cottages: 0.2, ravines: 2, bridgeW: 3.4, ice: 0.6, sideTrees: 2.2 },
  { id: 'village', name: 'Cottage Run', blurb: 'Down through a hillside village: cottages everywhere, snowmen and fences of trees.', seed: 53, L: 940, trees: 0.8, snowmen: 1.0, rocks: 0.4, cottages: 1.7, ravines: 2, bridgeW: 3.4, ice: 0.6, sideHouses: true },
  { id: 'ridge', name: 'Ravine Ridge', blurb: 'The long one: seven ravines, narrow bridges and big jumps.', seed: 91, L: 1180, trees: 1.1, snowmen: 0.6, rocks: 1.0, cottages: 0.4, ravines: 7, bridgeW: 3.0, ice: 0.7 },
  { id: 'trestle', name: 'Trestle Heights', blurb: 'Wooden runs on stilts climb above the hill and over the ravines. Stay on top, and grab the ice.', seed: 137, L: 1060, trees: 1.3, snowmen: 0.5, rocks: 0.8, cottages: 0.3, ravines: 3, bridgeW: 3.0, ice: 1.0, paths: 5 },
];

export function rng(seed) {             // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// The layout only (no meshes): used by the game, the computer racers and the online code.
export function layout(T) {
  const R = rng(T.seed), L = T.L;
  const ravines = [];
  for (let i = 0; i < T.ravines; i++) {
    const zTop = -L * (i + 1) / (T.ravines + 1) + (R() - 0.5) * 30;          // the uphill edge
    const gap = 6 + R() * 2.5;
    const bx = (R() - 0.5) * (HALFW * 2 - 8);
    let rx; do { rx = (R() - 0.5) * (HALFW * 2 - 8); } while (Math.abs(rx - bx) < 7);
    ravines.push({ zTop, zBot: zTop - gap, gap, bridge: { x: bx, w: T.bridgeW }, ramp: { x: rx, w: 4.4, len: 4.5 } });
  }
  // raised paths: up-ramp (rl long) from z0, deck H above the slope, down-ramp ending at z1. The first ones span the ravines.
  const paths = [];
  const nearRav = (z0, z1) => ravines.some(v => z0 > v.zBot - 6 && z1 < v.zTop + 9);
  for (let i = 0, tries = 0; i < (T.paths || 0) && tries < 200; tries++) {
    const w = 4.6, rl = 11, H = 3.2;
    let z0, z1;
    const v = ravines[i];
    if (v && tries < 40) { z0 = v.zTop + 32 + R() * 14; z1 = v.zBot - 26 - R() * 14; }
    else { z0 = -40 - R() * (L - 180); z1 = z0 - 70 - R() * 50; if (nearRav(z0 + 8, z1 - 8)) continue; }
    if (z0 > -30 || z1 < -L + 30) continue;
    if (paths.some(q => z0 > q.z1 - 25 && z1 < q.z0 + 25)) continue;
    const x = (R() - 0.5) * (HALFW * 2 - w - 4);
    if (v && tries < 40 && (Math.abs(x - v.bridge.x) < w / 2 + v.bridge.w / 2 + 1.5 || Math.abs(x - v.ramp.x) < w / 2 + 3.5)) continue;
    paths.push({ x, w, z0, z1, rl, H }); i++;
  }
  const underPath = (x, z, r) => paths.some(q => Math.abs(x - q.x) < q.w / 2 + 1.6 + r && z < q.z0 + 16 && z > q.z1 - 6);
  // ice patches: on the snow (clear of ravines, path footprints and obstacles), and one on most raised decks
  const ice = [];
  for (const q of paths) if (R() < 0.8) ice.push({ x: q.x, z: (q.z0 + q.z1) / 2 + (R() - 0.5) * 20, w: q.w - 0.9, len: 7 + R() * 4, h: q.H });
  const nIce = Math.round((T.ice || 0) * L / 100 * 2);
  for (let i = 0, tries = 0; i < nIce && tries < nIce * 40; tries++) {
    const w = 2.6 + R() * 2.2, len = 6 + R() * 6, x = (R() - 0.5) * (HALFW * 2 - w - 2), z = -40 - R() * (L - 70);
    if (nearRav(z + len / 2, z - len / 2) || underPath(x, z, w / 2)) continue;
    if (ice.some(c => c.h === 0 && Math.abs(c.z - z) < (c.len + len) / 2 + 12)) continue;
    ice.push({ x, z, w, len, h: 0 }); i++;
  }
  const obs = [];
  const clearOf = (x, z, r) => {
    if (z > -22 || z < -L + 12) return false;                                // start and finish areas stay open
    if (underPath(x, z, r)) return false;                                    // nothing under (or in front of) a raised path
    for (const c of ice) if (c.h === 0 && Math.abs(x - c.x) < c.w / 2 + r + 1.8 && z < c.z + c.len / 2 + r + 3 && z > c.z - c.len / 2 - r - 18) return false;   // a clear run-out below the ice
    for (const v of ravines) {
      if (z < v.zTop + 9 && z > v.zBot - 6) return false;                    // keep the run-up and landing clear
      if (z < v.zTop + 26 && z > v.zTop && (Math.abs(x - v.bridge.x) < v.bridge.w / 2 + 2.2 || Math.abs(x - v.ramp.x) < 3.6)) return false;
    }
    for (const o of obs) if (Math.hypot(o.x - x, o.z - z) < o.r + r + 2.6) return false;
    return true;
  };
  const scatter = (kind, per100, rMin, rMax) => {
    const n = Math.round(per100 * L / 100 * 3);
    for (let i = 0, tries = 0; i < n && tries < n * 30; tries++) {
      const r = rMin + R() * (rMax - rMin), x = (R() - 0.5) * (HALFW * 2 - 2 * r - 1), z = -R() * L;
      if (!clearOf(x, z, r)) continue;
      obs.push({ kind, x, z, r, ry: R() * 6, s: R() }); i++;
    }
  };
  // cottages first (they're big), then rocks, trees, snowmen
  scatter('cottage', T.cottages, 2.6, 2.6);
  scatter('rock', T.rocks, 0.7, 1.3);
  scatter('tree', T.trees, 0.55, 0.75);
  scatter('snowman', T.snowmen, 0.55, 0.55);
  // the raised paths stand on posts (2 a row, every 4 m): crash into one if you ride underneath carelessly
  for (const q of paths) for (let z = q.z0 - 3; z > q.z1 + 2; z -= 4) {
    if (pathH(q, z) < 0.9 || ravines.some(v => z < v.zTop + 0.5 && z > v.zBot - 0.5)) continue;
    for (const sx of [-1, 1]) obs.push({ kind: 'post', x: q.x + sx * (q.w / 2 - 0.2), z, r: 0.2, ry: 0, s: 0, path: q });
  }
  return { L, ravines, obs, paths, ice };
}

// Ground height under (x, z), or -Infinity over a ravine (outside the bridge).
export function inRavine(lay, x, z) {
  for (const v of lay.ravines) if (z < v.zTop && z > v.zBot) return Math.abs(x - v.bridge.x) < v.bridge.w / 2 - 0.25 ? null : v;
  return null;
}
export function onBridge(lay, x, z) {
  for (const v of lay.ravines) if (z < v.zTop && z > v.zBot && Math.abs(x - v.bridge.x) < v.bridge.w / 2 - 0.25) return v;
  return null;
}
export function onRamp(lay, x, z) {
  for (const v of lay.ravines) { const r = v.ramp; if (Math.abs(x - r.x) < r.w / 2 && z < v.zTop + r.len && z > v.zTop) return { v, k: (v.zTop + r.len - z) / r.len }; }
  return null;
}

// Raised paths: height of the deck above the slope at z (0 at the ramp feet), and which path (x, z) is over.
export function pathH(q, z) { return q.H * Math.max(0, Math.min(1, (q.z0 - z) / q.rl, (z - q.z1) / q.rl)); }
export function pathAt(lay, x, z) {
  for (const q of lay.paths || []) if (Math.abs(x - q.x) < q.w / 2 && z <= q.z0 && z >= q.z1) return q;
  return null;
}
// the ice patch under a sled at height h (above the slope), if any
export function iceAt(lay, x, z, h) {
  for (const c of lay.ice || []) if (Math.abs(x - c.x) < c.w / 2 && Math.abs(z - c.z) < c.len / 2 && Math.abs(h - c.h) < 0.5) return c;
  return null;
}

// ---------- meshes ----------
const smat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
function snowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#eef2fb'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) { const v = 215 + Math.random() * 40 | 0; g.fillStyle = `rgb(${v - 8},${v - 3},${Math.min(255, v + 10)})`; g.fillRect(Math.random() * 64, Math.random() * 64, 2, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter;
  return t;
}

// Builds the whole hill into `scene`. Returns { lay, finishZ }.
export function buildTrack(scene, m, T) {
  const lay = layout(T), L = lay.L, R = rng(T.seed * 7 + 3);
  const tex = snowTex(); tex.repeat.set(12, 1);
  const snowM = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
  // the hill in pieces between the ravines (z from +40 at the top to -L-60 at the bottom, then flat)
  const edges = [40]; for (const v of lay.ravines) edges.push(v.zTop, v.zBot); edges.push(-L - 70);
  for (let i = 0; i < edges.length; i += 2) {
    const z0 = edges[i], z1 = edges[i + 1], len = z0 - z1;
    const geo = new THREE.PlaneGeometry(HALFW * 2 + 90, len, 30, Math.max(2, Math.ceil(len / 4)));
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k) + (z0 + z1) / 2, ax = Math.abs(x);
      let y = groundY(Math.max(z, -L - 8));
      if (z < -L - 8) y = groundY(-L - 8) - (z + L + 8) * 0.02;                // the run-out flattens
      if (ax > HALFW) y += Math.min(4, (ax - HALFW) * 0.35) + Math.sin(x * 0.3 + z * 0.17) * 0.4 * Math.min(1, (ax - HALFW) / 6);   // banks up at the sides
      p.setXYZ(k, x, y, z);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, snowM); mesh.receiveShadow = true; scene.add(mesh);     // vertices already in world z
  }

  // ravines: dark rock walls going down, a misty bottom, the bridge and the ramp
  const rockM = smat(0x4a4f5e, { flatShading: true }), dark = new THREE.MeshBasicMaterial({ color: 0x141826 });
  const woodM = smat(0x7a5232), ropeM = smat(0xc8a46a);
  for (const v of lay.ravines) {
    const yT = groundY(v.zTop), yB = groundY(v.zBot), mid = (v.zTop + v.zBot) / 2;
    const bottom = new THREE.Mesh(new THREE.PlaneGeometry(HALFW * 2 + 90, v.gap), dark); bottom.rotation.x = -Math.PI / 2; bottom.position.set(0, (yT + yB) / 2 - 9, mid); scene.add(bottom);
    for (const [z, y, s] of [[v.zTop, yT, -1], [v.zBot, yB, 1]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(HALFW * 2 + 90, 9, 0.8), rockM); wall.position.set(0, y - 4.5, z + s * 0.4); scene.add(wall);
      for (let i = 0; i < 24; i++) { const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6 + R() * 0.8), rockM); rk.position.set((R() - 0.5) * (HALFW * 2 + 20), y - 1 - R() * 6, z + s * (0.6 + R() * 0.6)); scene.add(rk); }
      const lip = new THREE.Mesh(new THREE.BoxGeometry(HALFW * 2 + 90, 0.3, 0.6), snowM); lip.position.set(0, y - 0.1, z); scene.add(lip);
    }
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(HALFW * 2 + 90, v.gap), new THREE.MeshBasicMaterial({ color: 0xc8d4f0, transparent: true, opacity: 0.25, depthWrite: false })); mist.rotation.x = -Math.PI / 2; mist.position.set(0, (yT + yB) / 2 - 5, mid); scene.add(mist);
    // warning flags along the edge
    for (let x = -HALFW + 1; x <= HALFW - 1; x += 3) {
      if (Math.abs(x - v.bridge.x) < v.bridge.w / 2 + 0.5 || Math.abs(x - v.ramp.x) < v.ramp.w / 2 + 0.5) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 5), smat(0x333333)); pole.position.set(x, yT + 0.7, v.zTop + 1.2); scene.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), smat(0xe84a1a, { side: THREE.DoubleSide })); flag.position.set(x + 0.25, yT + 1.25, v.zTop + 1.2); scene.add(flag);
    }
    // the bridge: planks on two beams, rope rails on posts
    const b = v.bridge, bg = new THREE.Group(); bg.position.set(b.x, 0, 0); scene.add(bg);
    const len = v.gap + 1.6, slope = Math.atan2(yT - yB, v.gap);
    const deck = new THREE.Group(); deck.position.set(0, (yT + yB) / 2 - 0.05, mid); deck.rotation.x = -slope;   // uphill end (+z) high, like the hill
    bg.add(deck);
    for (let i = 0; i < Math.ceil(len / 0.35); i++) { const pl = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.1, 0.3), woodM); pl.position.set(0, 0, -len / 2 + 0.17 + i * 0.35); pl.rotation.y = (R() - 0.5) * 0.04; deck.add(pl); }
    for (const sx of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, len), smat(0x5a3a22)); beam.position.set(sx * (b.w / 2 - 0.15), -0.2, 0); deck.add(beam);
      for (const zz of [-len / 2, -len / 6, len / 6, len / 2]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 0.12), smat(0x5a3a22)); post.position.set(sx * (b.w / 2), 0.5, zz); deck.add(post); }
      const rope = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, len), ropeM); rope.position.set(sx * (b.w / 2), 0.95, 0); deck.add(rope);
    }
    const bl = makeFairyLights([new THREE.Vector3(b.x - b.w / 2, yT + 1.0, v.zTop + 0.8), new THREE.Vector3(b.x - b.w / 2, yB + 1.0, v.zBot - 0.8)], { spacing: 0.5, sag: 0.3, size: 0.06 });
    scene.add(bl);
    // the ramp: a wooden wedge rising to the edge, with stripes
    const r = v.ramp, rise = 1.3;
    const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(r.len, 0); shape.lineTo(r.len, rise); shape.closePath();
    const wedge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: r.w, bevelEnabled: false }), smat(0xb8864a));
    // the wedge sits on the hill (tilted with the slope), rising to the ravine edge
    const rg = new THREE.Group(); rg.position.set(r.x, groundY(v.zTop + r.len), v.zTop + r.len); rg.rotation.x = -Math.atan(SLOPE); scene.add(rg);
    wedge.position.set(-r.w / 2, 0, 0); wedge.rotation.set(0, Math.PI / 2, 0); rg.add(wedge);
    for (const sx of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, Math.hypot(r.len, rise)), smat(0xd8232a)); st.position.set(sx * (r.w / 2 - 0.2), rise / 2 + 0.03, -r.len / 2); st.rotation.x = Math.atan2(rise, r.len); rg.add(st); }
    const edge = new THREE.Mesh(new THREE.BoxGeometry(r.w + 0.04, 0.08, 0.3), smat(0xffffff)); edge.position.set(0, rise + 0.02, -r.len + 0.15); rg.add(edge);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.9, 3), smat(0xffd040, { emissive: 0x6a4a00 })); arrow.rotation.x = -Math.PI / 2; arrow.position.set(0, 0.05, 2.5); rg.add(arrow);
  }
  // obstacles
  for (const o of lay.obs) {
    if (o.kind === 'post') continue;
    const y = groundY(o.z);
    let obj;
    if (o.kind === 'tree') { obj = makePineTree(m, 3.6 + o.s * 2.4, 1.3 + o.s * 0.5); obj.position.set(o.x, y - 0.2, o.z); }
    else if (o.kind === 'snowman') { obj = makeSnowman(m); obj.scale.setScalar(0.85); obj.position.set(o.x, y - 0.1, o.z); obj.rotation.y = Math.PI * (0.8 + o.s * 0.4); }
    else if (o.kind === 'rock') {
      obj = new THREE.Group(); obj.position.set(o.x, y, o.z);
      const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(o.r * 1.05), smat(0x7a7f8e, { flatShading: true })); rk.scale.y = 0.7; rk.rotation.set(o.s * 3, o.ry, 0); obj.add(rk);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(o.r * 0.8, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2.5), m.snow); cap.position.y = o.r * 0.35; obj.add(cap);
    } else if (o.kind === 'cottage') obj = cottage(m, o, y, R);
    shadowAll(obj); scene.add(obj); o.obj = obj;
  }
  // forest along both sides, beyond the banks (thicker on the forest map); the village has rows of houses facing the run
  const bankY = (x, z) => groundY(Math.max(z, -L - 8)) + Math.min(4, (Math.abs(x) - HALFW) * 0.35);
  const step = 4.5 / (T.sideTrees || 1);
  for (let z = 20; z > -L - 60; z -= step) for (const sx of [-1, 1]) {
    if (R() < 0.15) continue;
    const x = sx * (HALFW + 3 + R() * (T.sideTrees ? 24 : 16)), t = makePineTree(m, 4 + R() * 4, 1.5 + R());
    t.position.set(x, bankY(x, z) - 0.3, z); scene.add(t);
  }
  if (T.sideHouses) for (let z = 0; z > -L - 30; z -= 9 + R() * 5) for (const sx of [-1, 1]) {
    if (R() < 0.2) continue;
    const x = sx * (HALFW + 6.5 + R() * 3), h = cottage(m, { x, z, ry: -sx * Math.PI / 2, s: R() * 0.999 }, bankY(x, z) - 0.4, R);
    scene.add(h);
    if (R() < 0.5) { const x2 = sx * (HALFW + 15 + R() * 4), h2 = cottage(m, { x: x2, z: z - 4, ry: -sx * Math.PI / 2, s: R() * 0.999 }, bankY(x2, z - 4) - 0.4, R); scene.add(h2); }
  }
  // ice patches: glossy pale-blue sheets with a few sparkles
  const iceM = new THREE.MeshStandardMaterial({ color: 0xa6dcff, roughness: 0.08, metalness: 0.2, emissive: 0x4f94c8, emissiveIntensity: 0.6, transparent: true, opacity: 0.88 });
  const sparkM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const c of lay.ice) {
    const g = new THREE.Group(); g.position.set(c.x, groundY(c.z) + c.h + 0.035, c.z); g.rotation.x = -Math.atan(SLOPE); scene.add(g);
    const sh = new THREE.Shape(), hw = c.w / 2, hl = c.len / 2;            // a rounded, slightly wobbly sheet
    for (let k = 0; k < 14; k++) { const an = k / 14 * Math.PI * 2, f = 0.85 + R() * 0.15; const px = Math.cos(an) * hw * f, pz = Math.sin(an) * hl * f; k ? sh.lineTo(px, pz) : sh.moveTo(px, pz); }
    const sheet = new THREE.Mesh(new THREE.ShapeGeometry(sh), iceM); sheet.rotation.x = -Math.PI / 2; g.add(sheet);
    for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.12), sparkM); sp.position.set((R() - 0.5) * c.w * 0.7, 0.01, (R() - 0.5) * c.len * 0.7); sp.rotation.y = 0.8; g.add(sp); }
  }
  // raised paths: plank decks with a snowy top and red edges, on posts (long ones down into a ravine), lights along both edges
  const plankM = smat(0x8a5a32), postM = smat(0x5a3a22), edgeM = smat(0xd8232a), deckSnow = smat(0xf2f6ff, { roughness: 0.9 });
  for (const q of lay.paths) {
    const seg = (zA, zB) => {
      const hA = pathH(q, zA), hB = pathH(q, zB), yA = groundY(zA) + hA, yB = groundY(zB) + hB, len = Math.hypot(zA - zB, yA - yB);
      const g = new THREE.Group(); g.position.set(q.x, (yA + yB) / 2, (zA + zB) / 2); g.rotation.x = -Math.atan2(yA - yB, zA - zB); scene.add(g);
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(q.w, 0.3, len), plankM), 0, -0.2, 0));
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(q.w - 0.3, 0.06, len), deckSnow), 0, -0.02, 0));
      for (const sx of [-1, 1]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, len), edgeM), sx * (q.w / 2 - 0.08), 0.0, 0));
      shadowAll(g);
    };
    seg(q.z0, q.z0 - q.rl); seg(q.z0 - q.rl, q.z1 + q.rl); seg(q.z1 + q.rl, q.z1);
    for (let z = q.z0 - 3; z > q.z1 + 2; z -= 4) {
      const h = pathH(q, z); if (h < 0.9) continue;
      const deep = lay.ravines.some(v => z < v.zTop + 0.5 && z > v.zBot - 0.5) ? 10 : 0, y0 = groundY(z) - deep, ht = h - 0.3 + deep;
      for (const sx of [-1, 1]) scene.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.28, ht, 0.28), postM), q.x + sx * (q.w / 2 - 0.2), y0 + ht / 2, z));
      if (h > 2) scene.add(at(new THREE.Mesh(new THREE.BoxGeometry(q.w - 0.4, 0.16, 0.16), postM), q.x, groundY(z) + h * 0.55, z));
    }
    for (const sx of [-1, 1]) {
      const pts = [q.z0, q.z0 - q.rl, q.z1 + q.rl, q.z1].map(z => new THREE.Vector3(q.x + sx * (q.w / 2), groundY(z) + pathH(q, z) + 0.12, z));
      scene.add(makeFairyLights(pts, { spacing: 0.7, sag: 0, size: 0.07 }));
    }
    const arrow = at(new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.9, 3), smat(0xffd040, { emissive: 0x6a4a00 })), q.x, groundY(q.z0 + 3) + 0.05, q.z0 + 3); arrow.rotation.x = -Math.PI / 2; scene.add(arrow);
  }
  // start gate and finish arch with banners
  const gate = (z, text, col) => {
    const g = new THREE.Group(), y = groundY(z); g.position.set(0, y, z); scene.add(g);
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.6, 0.4), smat(0x7a5232)); p.position.set(sx * (HALFW - 0.5), 2.3, 0); g.add(p); }
    const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x2 = c.getContext('2d');
    x2.fillStyle = col; x2.fillRect(0, 0, 512, 64); x2.fillStyle = '#fff'; x2.font = 'bold 40px Georgia, serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(text, 256, 34);
    if (text === 'FINISH') for (let i = 0; i < 32; i++) { x2.fillStyle = i % 2 ? '#111' : '#fff'; x2.fillRect(i * 16, 0, 16, 8); x2.fillRect(i * 16 + 8, 56, 8, 8); x2.fillStyle = i % 2 ? '#fff' : '#111'; x2.fillRect(i * 16 + 8, 0, 8, 8); x2.fillRect(i * 16, 56, 8, 8); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(HALFW * 2 - 1, 1.6), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 })); ban.position.set(0, 4.0, 0); ban.rotation.x = -0.6; g.add(ban);
    scene.add(makeFairyLights([new THREE.Vector3(-HALFW + 0.5, y + 4.6, z), new THREE.Vector3(HALFW - 0.5, y + 4.6, z)], { spacing: 0.6, sag: 0.4, size: 0.09 }));
    const line = new THREE.Mesh(new THREE.PlaneGeometry(HALFW * 2, 0.6), new THREE.MeshBasicMaterial({ color: text === 'FINISH' ? 0x111111 : 0xc0392b })); line.rotation.x = -Math.PI / 2 + Math.atan(SLOPE); line.position.set(0, y + 0.03, z); scene.add(line);
  };
  gate(12, 'START', '#2e6b3a');   // just behind the start line, so it never hides the racers
  gate(-L, 'FINISH', '#b51f22');
  // a cabin and a crowd-ish of flags at the bottom, a lodge at the top
  for (let i = 0; i < 14; i++) { const x = -HALFW + 1 + i * (HALFW * 2 - 2) / 13; const f = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), smat([0xd8232a, 0x2f6fd0, 0xf2c14e, 0x2e8b57][i % 4], { side: THREE.DoubleSide })); f.position.set(x, groundY(-L - 6) + 2.4, -L - 6); scene.add(f); }
  return { lay, finishZ: -L };
}

function cottage(m, o, y, R) {
  const g = new THREE.Group(); g.position.set(o.x, y - 0.3, o.z); g.rotation.y = Math.round(o.ry / (Math.PI / 2)) * Math.PI / 2;
  const W = 3.6, D = 3.2, H = 2.3;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), smat([0x7a4a2a, 0x8a5a32, 0xc8a87a][Math.floor(o.s * 3)])); wall.position.y = H / 2; g.add(wall);
  const slope = 0.6, half = D / 2 + 0.4, slab = half / Math.cos(slope);
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.18, slab), smat(0x8a2a1a)); r.position.set(0, H + Math.tan(slope) * half / 2, s * half / 2); r.rotation.x = s * slope; g.add(r);
    const sn = new THREE.Mesh(new THREE.BoxGeometry(W + 0.65, 0.16, slab * 0.98), m.snow); sn.position.set(0, H + Math.tan(slope) * half / 2 + 0.15, s * half / 2 - s * 0.05); sn.rotation.x = s * slope; g.add(sn);
  }
  const tri = new THREE.Shape(); tri.moveTo(-D / 2, 0); tri.lineTo(D / 2, 0); tri.lineTo(0, Math.tan(slope) * D / 2); tri.closePath();
  for (const s of [-1, 1]) { const gb = new THREE.Mesh(new THREE.ShapeGeometry(tri), smat(0x6a3a1a, { side: THREE.DoubleSide })); gb.rotation.y = Math.PI / 2; gb.position.set(s * W / 2, H, 0); g.add(gb); }
  for (const s of [-1, 1]) for (const wx of [-0.9, 0.9]) { const win = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.05), m.windowGlow); win.position.set(wx, 1.3, s * (D / 2 + 0.02)); g.add(win); }
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.5), m.stone); ch.position.set(W / 2 - 0.8, H + 1.1, -0.5); g.add(ch);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.06), smat(0x5a2e18)); door.position.set(0, 0.8, D / 2 + 0.03); g.add(door);
  void R;
  return g;
}
