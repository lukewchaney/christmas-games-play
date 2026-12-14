// Christmas Market: the bigger set pieces round the edge of the square.
//   church()   detailed outside, and you can walk in: pews, candles, chandeliers, an altar with a golden cross
//   nativity() the stable under the star (far away; reached from the altar cross, a door leads back)
//   rink()     the market's medium skating rink
//   cottage()  the Cozy Cottage (door -> Tree Decorating)   sledSign() the way up to the Sled Hill (-> Sled Race)
import * as THREE from 'three';
import { makePineTree, makeLampPost, makePerson, shadowAll } from '../shared/winter.js';
import { HALF, smat, canvasTex, gableGeo, roof, signTex } from './build.js';

const R = Math.random;
const pick = a => a[Math.floor(R() * a.length)];

// ---------- the church ----------
// Local frame: the nave's front wall is at z = 0 and the nave runs back to z = -ND; the tower stands in front (z 0..TD) with
// the door in its front face. Placed so the tower front lines up with the north edge of the square.
const CH = { W: 14, ND: 26, NH: 11, T: 0.6, TW: 5.6, TD: 4.5 };
function stainedTex(seed) {
  return canvasTex(32, 64, (g, w, h) => {
    const cs = ['#c8262b', '#2f6fd0', '#f2c14e', '#2e8b57', '#8e44ad', '#e67e22'];
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { g.fillStyle = cs[(x / 8 + y / 8 * 3 + seed) % cs.length]; g.fillRect(x, y, 8, 8); }
    g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(16, 22, 6, 0, 7); g.fill();
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 2;
    for (let y = 0; y <= h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let x = 0; x <= w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  });
}
// A pointed-arch (lancet) shape, base at y = 0, uv 0..1.
function lancetGeo(wd, ht) {
  const s = new THREE.Shape(), r = wd / 2;
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, ht - wd * 0.9); s.quadraticCurveTo(r, ht - wd * 0.2, 0, ht); s.quadraticCurveTo(-r, ht - wd * 0.2, -r, ht - wd * 0.9); s.closePath();
  const g = new THREE.ShapeGeometry(s), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + r) / wd, p.getY(i) / ht);
  return g;
}
const at = (mesh, x, y, z) => { mesh.position.set(x, y, z); return mesh; };

export function church(w) {
  const { W, ND, NH, T, TW, TD } = CH;
  const Z0 = -HALF - 0.6 - TD;                                   // world z of the nave front (tower front at -HALF - 0.6)
  const g = new THREE.Group(); g.position.set(0, 0, Z0); w.scene.add(g);
  const stoneTex = canvasTex(64, 64, (c, cw, chh) => {
    c.fillStyle = '#8f897c'; c.fillRect(0, 0, cw, chh);
    for (let y = 0; y < 64; y += 16) for (let x = (y / 16 % 2) * 12 - 24; x < 64; x += 24) { const v = 165 + R() * 30 | 0; c.fillStyle = `rgb(${v},${v - 6},${v - 18})`; c.fillRect(x + 1, y + 1, 22, 14); }
  }, { repeat: [1, 1] });
  const stone = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.95 });
  const stoneDark = smat(0x8a8478, { roughness: 0.95 });
  const slate = smat(0x3a3f4a, { roughness: 0.8 });
  const copper = smat(0x3f6f5f, { roughness: 0.6 });
  const wood = w.mk.plankDark, gold = w.m.gold;
  const hw = W / 2;
  // a wall block (local coords), stone texture scaled by size, optional collision
  const wall = (x0, x1, y0, y1, z0, z1, mat = stone, collide = true) => {
    const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
    const m = at(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.add(m);
    if (mat === stone) w._uvScale(m.geometry, sx, sy, sz);
    if (collide) w.boxes.push({ min: new THREE.Vector3(x0, y0, Z0 + z0), max: new THREE.Vector3(x1, y1, Z0 + z1), move: true });
    return m;
  };
  const glassMat = (seed, k) => { const t = stainedTex(seed); return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: k, side: THREE.DoubleSide }); };

  // ---- nave ----
  const dw = 1.6, dh = 3.8;                                       // the opening from the tower porch into the nave
  wall(-hw, -hw + T, 0, NH, -ND, 0); wall(hw - T, hw, 0, NH, -ND, 0);
  wall(-hw, hw, 0, NH, -ND - T, -ND);
  wall(-hw, -dw, 0, NH, -T, 0); wall(dw, hw, 0, NH, -T, 0); wall(-dw, dw, dh, NH, -T, 0, stone, false);
  // thick solid ground behind the outer walls: the stone walls are thin, and a squeeze into a corner could pop you outside
  for (const [x0, x1, z0, z1] of [[-hw - 4, -hw + 0.05, -ND - T - 4, 0], [hw - 0.05, hw + 4, -ND - T - 4, 0], [-hw - 4, hw + 4, -ND - T - 4, -ND - T + 0.05]])
    w.boxes.push({ min: new THREE.Vector3(x0, 0, Z0 + z0), max: new THREE.Vector3(x1, NH + 8, Z0 + z1), move: true });
  const rise = 6.5;
  for (const z of [-T / 2, -ND - T / 2]) g.add(at(new THREE.Mesh(gableGeo(W, rise, T), stone), 0, NH, z));
  const rg = new THREE.Group(); rg.position.z = -ND / 2 - T / 2; g.add(rg);
  roof(rg, hw + 0.6, rise * (hw + 0.6) / hw, ND + T + 0.8, NH - 0.6 * rise / hw, slate, w.m.snow, 0.22);
  // inside: a planked ceiling following the roof, and tie beams
  const a = Math.atan2(rise, hw), inW = hw - T, L = Math.hypot(inW, rise * inW / hw);
  for (const sd of [-1, 1]) {
    const ceil = at(new THREE.Mesh(new THREE.BoxGeometry(L, 0.06, ND - 0.1), wood), sd * inW / 2, NH + rise * (1 - inW / hw) + rise * inW / hw / 2 - 0.25, -ND / 2);
    ceil.rotation.z = -sd * a; g.add(ceil);
  }
  for (let z = -3; z > -ND; z -= 4.5) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W - 2 * T, 0.3, 0.3), wood), 0, NH - 0.2, z));
  // stained-glass lancet windows (lit, seen from both sides) with buttresses between them
  const winZ = [-3.6, -8.3, -13, -17.7, -22.4];
  winZ.forEach((z, i) => {
    for (const sd of [-1, 1]) {
      const x = sd * hw;
      const outW = at(new THREE.Mesh(lancetGeo(1.4, 4.6), glassMat(i + (sd > 0 ? 3 : 0), 0.9)), x + sd * 0.012, 3.6, z); outW.rotation.y = sd * Math.PI / 2; g.add(outW);
      const inWn = at(new THREE.Mesh(lancetGeo(1.4, 4.6), glassMat(i + (sd > 0 ? 3 : 0), 1.25)), x - sd * (T + 0.012), 3.6, z); inWn.rotation.y = -sd * Math.PI / 2; g.add(inWn);
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 1.7), w.m.snow), x + sd * 0.12, 3.55, z));
      const bz = z - 2.35;
      if (bz > -ND + 0.3) {
        g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.0, 7.5, 0.9), stoneDark), x + sd * 0.5, 3.75, bz));
        g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.5, 0.8), stoneDark), x + sd * 0.3, 8.6, bz));
        g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.15, 0.95), w.m.snow), x + sd * 0.5, 7.55, bz));
        w.boxes.push({ min: new THREE.Vector3(Math.min(x, x + sd), 0, Z0 + bz - 0.45), max: new THREE.Vector3(Math.max(x, x + sd), 7.5, Z0 + bz + 0.45), move: true });
      }
    }
  });
  // the tall window behind the altar
  g.add(at(new THREE.Mesh(lancetGeo(3.0, 6.5), glassMat(7, 1.3)), 0, 3.6, -ND + 0.012));
  const eastOut = at(new THREE.Mesh(lancetGeo(3.0, 6.5), glassMat(7, 0.9)), 0, 3.6, -ND - T - 0.012); eastOut.rotation.y = Math.PI; g.add(eastOut);
  for (const sd of [-1, 1]) { const pn = at(new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.8, 4), stoneDark), sd * hw, NH + 0.9, -ND - T / 2); pn.rotation.y = Math.PI / 4; g.add(pn); }

  // ---- tower: hollow porch at the bottom, belfry, clock, rose window, pinnacles, spire, cross ----
  const tx = TW / 2, TH = 22, tdw = 1.25, tdh = 3.6;
  wall(-tx, -tx + T, 0, TH, 0, TD); wall(tx - T, tx, 0, TH, 0, TD);
  wall(-tx, -tdw, 0, TH, TD - T, TD); wall(tdw, tx, 0, TH, TD - T, TD); wall(-tdw, tdw, tdh, TH, TD - T, TD, stone, false);
  wall(-tx, tx, NH, TH, 0, T, stone, false);
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(TW - 2 * T, 0.2, TD), wood), 0, 4.6, TD / 2));
  const lip = y => { g.add(at(new THREE.Mesh(new THREE.BoxGeometry(TW + 0.3, 0.25, TD + 0.3), stoneDark), 0, y, TD / 2)); g.add(at(new THREE.Mesh(new THREE.BoxGeometry(TW + 0.32, 0.08, TD + 0.32), w.m.snow), 0, y + 0.16, TD / 2)); };
  lip(NH); lip(16); lip(TH);
  const dark = smat(0x141826);
  for (const [px, pz, ry] of [[0, TD + 0.01, 0], [0, -0.01, Math.PI], [tx + 0.01, TD / 2, Math.PI / 2], [-tx - 0.01, TD / 2, -Math.PI / 2]]) {
    for (const o of [-0.9, 0.9]) {
      const front = ry === 0 || ry === Math.PI;
      const op = at(new THREE.Mesh(lancetGeo(0.9, 2.8), dark), px + (front ? o : 0), 16.6, pz + (front ? 0 : o)); op.rotation.y = ry; g.add(op);
    }
  }
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 1.2, 14, 1, true), smat(0xb08a3a, { metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide })), 0, 18, TD / 2));
  const clockTex = canvasTex(64, 64, g2 => {
    g2.fillStyle = '#fff4d6'; g2.beginPath(); g2.arc(32, 32, 30, 0, 7); g2.fill(); g2.strokeStyle = '#3a2a1a'; g2.lineWidth = 3; g2.stroke();
    for (let i = 0; i < 12; i++) { const an = i / 12 * Math.PI * 2; g2.fillStyle = '#3a2a1a'; g2.fillRect(32 + Math.sin(an) * 24 - 1.5, 32 - Math.cos(an) * 24 - 1.5, 3, 3); }
    g2.lineWidth = 3; g2.beginPath(); g2.moveTo(32, 32); g2.lineTo(32, 14); g2.moveTo(32, 32); g2.lineTo(44, 36); g2.stroke();
  });
  g.add(at(new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), new THREE.MeshStandardMaterial({ map: clockTex, emissive: 0xffe0a0, emissiveMap: clockTex, emissiveIntensity: 0.9 })), 0, 13.6, TD + 0.02));
  g.add(at(new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.1, 6, 24), gold), 0, 13.6, TD + 0.05));
  const roseTex = canvasTex(64, 64, g2 => {
    g2.fillStyle = '#000'; g2.fillRect(0, 0, 64, 64);
    const cs = ['#d8232a', '#2f6fd0', '#f2c14e', '#2e8b57', '#8e44ad'];
    for (let i = 0; i < 12; i++) { g2.fillStyle = cs[i % cs.length]; g2.beginPath(); g2.moveTo(32, 32); g2.arc(32, 32, 30, i / 12 * Math.PI * 2, (i + 1) / 12 * Math.PI * 2); g2.fill(); }
    g2.strokeStyle = '#222'; g2.lineWidth = 3; for (let i = 0; i < 12; i++) { const an = i / 12 * Math.PI * 2; g2.beginPath(); g2.moveTo(32, 32); g2.lineTo(32 + Math.cos(an) * 30, 32 + Math.sin(an) * 30); g2.stroke(); }
    g2.fillStyle = '#ffe27a'; g2.beginPath(); g2.arc(32, 32, 7, 0, 7); g2.fill();
  });
  g.add(at(new THREE.Mesh(new THREE.CircleGeometry(1.2, 24), new THREE.MeshStandardMaterial({ map: roseTex, emissive: 0xffffff, emissiveMap: roseTex, emissiveIntensity: 1.2 })), 0, 7.6, TD + 0.02));
  g.add(at(new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.12, 6, 24), stoneDark), 0, 7.6, TD + 0.04));
  g.add(at(new THREE.Mesh(new THREE.TorusGeometry(tdw + 0.15, 0.18, 6, 16, Math.PI), stoneDark), 0, tdh - 0.3, TD + 0.05));
  for (const sd of [-1, 1]) {
    // the two door leaves stand open against the porch walls, each with a wreath
    const leaf = at(new THREE.Mesh(new THREE.BoxGeometry(tdw, tdh - 0.1, 0.1), smat(0x5a2e18, { roughness: 0.8 })), sd * (tx - T - 0.06), (tdh - 0.1) / 2, TD - T - tdw / 2 - 0.05); leaf.rotation.y = Math.PI / 2; g.add(leaf);
    const wr = at(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 6, 12), w.m.pine), sd * (tx - T - 0.14), 2.1, TD - T - tdw / 2 - 0.05); wr.rotation.y = Math.PI / 2; g.add(wr);
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45, 0.3), w.mk.warmGlow), sd * 1.95, 2.6, TD + 0.25));
    const lcap = at(new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.2, 4), smat(0x222222)), sd * 1.95, 2.92, TD + 0.25); lcap.rotation.y = Math.PI / 4; g.add(lcap);
  }
  for (const sx of [-1, 1]) for (const sz of [0, 1]) { const pn = at(new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4, 4), copper), sx * (tx - 0.2), TH + 1.2, sz ? TD - 0.2 : 0.2); pn.rotation.y = Math.PI / 4; g.add(pn); }
  g.add(at(new THREE.Mesh(new THREE.ConeGeometry(TW * 0.62, 13, 8), copper), 0, TH + 6.5, TD / 2));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), gold), 0, TH + 13.7, TD / 2));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, 0.16), gold), 0, TH + 13.9, TD / 2));
  for (let i = 0; i < 2; i++) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(4.4 - i * 0.6, 0.15, 0.8 - i * 0.3), stoneDark), 0, 0.075 + i * 0.15, TD + 0.45 - i * 0.12));
  const outL = new THREE.PointLight(0xffc880, 8, 9, 1.6); outL.position.set(0, 3.2, TD + 2); g.add(outL);

  // ---- inside ----
  const floorTex = canvasTex(32, 32, c => { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { c.fillStyle = (x + y) % 2 ? '#d8d0bc' : '#7a3a2a'; c.fillRect(x * 16, y * 16, 16, 16); } }, { repeat: [W / 1.2, (ND + TD) / 1.2] });
  const fl = at(new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * T, ND + TD), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6 })), 0, 0.012, -(ND - TD) / 2);
  fl.rotation.x = -Math.PI / 2; g.add(fl);
  const carpetM = smat(0x8a1a1a, { roughness: 1 });
  const carpet = at(new THREE.Mesh(new THREE.PlaneGeometry(1.5, ND - 6.5 + TD), carpetM), 0, 0.02, -(ND - 6.5) / 2 + TD / 2); carpet.rotation.x = -Math.PI / 2; g.add(carpet);
  const CZ = -ND + 6;                                            // front edge of the raised chancel
  const chancel = (z0, z1, h) => {
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W - 2 * T, h, z1 - z0), smat(0xc8bca4, { roughness: 0.7 })), 0, h / 2, (z0 + z1) / 2));
    w.boxes.push({ min: new THREE.Vector3(-hw + T, 0, Z0 + z0), max: new THREE.Vector3(hw - T, h, Z0 + z1), move: true });
  };
  chancel(-ND, CZ, 0.44); chancel(CZ, CZ + 0.45, 0.22);
  const chC = at(new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * T - 1, 5.2), carpetM), 0, 0.452, -ND + 3); chC.rotation.x = -Math.PI / 2; g.add(chC);
  // the altar: stone, white cloth with gold trim, a red frontal; the golden cross stands on it
  const AZ = -ND + 2.0, AY = 0.44;
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 1.0), stoneDark), 0, AY + 0.5, AZ));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.04, 1.08), smat(0xffffff, { roughness: 0.9 })), 0, AY + 1.02, AZ));
  const frontTex = canvasTex(96, 64, (c, cw, ch) => {     // red frontal: gold border and fringe, a gold Latin cross in the middle
    c.fillStyle = '#a5181c'; c.fillRect(0, 0, cw, ch);
    c.fillStyle = '#e0b440'; c.fillRect(0, 0, cw, 4); c.fillRect(0, 0, 4, ch - 6); c.fillRect(cw - 4, 0, 4, ch - 6); c.fillRect(0, ch - 10, cw, 3);
    for (let x = 1; x < cw; x += 3) c.fillRect(x, ch - 7, 1, 7);
    c.fillStyle = '#f2cc58'; c.fillRect(cw / 2 - 3, 12, 6, 38); c.fillRect(cw / 2 - 12, 22, 24, 6);
    c.fillStyle = '#b8902c'; c.fillRect(cw / 2 + 1, 12, 2, 38); c.fillRect(cw / 2 - 12, 26, 24, 2);
  });
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.95), new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.9 })), 0, AY + 0.5, AZ + 0.515));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.08, 0.02), gold), 0, AY + 0.98, AZ + 0.55));
  w.boxes.push({ min: new THREE.Vector3(-1.3, 0, Z0 + AZ - 0.5), max: new THREE.Vector3(1.3, AY + 1.05, Z0 + AZ + 0.5), move: true });
  const crossMat = new THREE.MeshStandardMaterial({ color: 0xffd76a, metalness: 0.9, roughness: 0.22, emissive: 0x7a5410, emissiveIntensity: 0.7 });
  const cg = new THREE.Group(); cg.position.set(0, AY + 1.04, AZ); g.add(cg);
  cg.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.12, 12), crossMat), 0, 0.06, 0));
  cg.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.1, 12), crossMat), 0, 0.17, 0));
  cg.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 0.1), crossMat), 0, 0.78, 0));
  cg.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.1), crossMat), 0, 1.02, 0));
  w.altarCross = { pos: new THREE.Vector3(0, AY + 1.04 + 0.8, Z0 + AZ), r: 0.5, mat: crossMat };
  const flames = [];
  const candle = (x, z, y0, h, r = 0.05) => {
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), smat(0xf6f1e4, { roughness: 0.5 })), x, y0 + h / 2, z));
    const f = at(new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffd060 })), x, y0 + h + 0.045, z);
    f.scale.y = 1.9; f.userData.dynamic = true; g.add(f); flames.push(f);
  };
  for (const sd of [-1, 1]) {
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.08, 10), gold), sd * 0.95, AY + 1.08, AZ));
    candle(sd * 0.95, AZ, AY + 1.12, 0.55);
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.12, 1.3, 8), gold), sd * 2.4, AY + 0.65, AZ + 0.6));
    candle(sd * 2.4, AZ + 0.6, AY + 1.3, 0.4, 0.06);
    for (const dz of [0.9, 2.2]) {
      g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.3, 10), gold), sd * 3.6, AY + 0.15, AZ + dz));
      for (let k = 0; k < 7; k++) { const an = k / 7 * Math.PI * 2; const lf = at(new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 4), smat(0xc0141c)), sd * 3.6 + Math.cos(an) * 0.15, AY + 0.42, AZ + dz + Math.sin(an) * 0.15); lf.scale.set(1, 0.25, 0.5); lf.rotation.y = -an; g.add(lf); }
    }
    const t = makePineTree(w.m, 3.6, 1.3); t.position.set(sd * 5.3, AY - 0.1, -ND + 1.4); g.add(t);
    const tw = new THREE.Vector3(sd * 5.3, 0, Z0 - ND + 1.4);
    // lights spiral up the branches: makePineTree(h 3.6, r 1.3) has 3 cones starting 1.1 m up; follow the outside of whichever cone is widest
    const TH = 3.6, TR = 1.3, base = AY - 0.1;
    const rad = y => { let r = 0; for (let i = 0; i < 3; i++) { const y0 = 1.1 + i * TH * 0.22, hh = TH * 0.42, rr = TR * (1 - i * 0.27); if (y >= y0 && y <= y0 + hh) r = Math.max(r, rr * (1 - (y - y0) / hh)); } return r; };
    w.fairy(Array.from({ length: 70 }, (_, k) => { const tt = k / 69, an = tt * Math.PI * 9, y = 1.2 + tt * 2.75, r = rad(y) * 0.92 + 0.06; return [tw.x + Math.cos(an) * r, base + y, tw.z + Math.sin(an) * r]; }), { spacing: 0.22, sag: 0, size: 0.04 });
    w.boxes.push({ min: new THREE.Vector3(sd * 5.3 - 1.0, 0, Z0 - ND + 0.4), max: new THREE.Vector3(sd * 5.3 + 1.0, 3, Z0 - ND + 2.4), move: true });
  }
  // a pulpit on the left, a brass lectern with the big book on the right
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 1.3, 8), wood), -4.2, 0.65 + 0.22, CZ + 1.4));
  w.cyl(-4.2, Z0 + CZ + 1.4, 0.65, 0, 2);
  const lect = at(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.4), gold), 4.2, 1.5, CZ + 1.2); lect.rotation.x = 0.4; g.add(lect);
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.15, 1.3, 8), gold), 4.2, 0.87, CZ + 1.2));
  const book = at(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.32), smat(0x6a1010)), 4.2, 1.55, CZ + 1.2); book.rotation.x = 0.4; g.add(book);
  w.cyl(4.2, Z0 + CZ + 1.2, 0.35, 0, 2);
  // pews either side of the aisle, a candle on the aisle end of every other row
  for (let z = -3.2, row = 0; z > CZ + 1.2; z -= 1.45, row++) {
    for (const sd of [-1, 1]) {
      const x0 = sd * 1.1, x1 = sd * (hw - T - 0.35), cx = (x0 + x1) / 2, len = Math.abs(x1 - x0);
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.45), wood), cx, 0.46, z));
      const back = at(new THREE.Mesh(new THREE.BoxGeometry(len, 0.55, 0.07), wood), cx, 0.8, z + 0.24); back.rotation.x = -0.1; g.add(back);   // you sit facing the altar (-z)
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(len, 0.4, 0.05), wood), cx, 0.3, z - 0.2));
      for (const ex of [x0, x1]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 0.6), wood), ex, 0.5, z - 0.02));
      w.boxes.push({ min: new THREE.Vector3(Math.min(x0, x1), 0, Z0 + z - 0.3), max: new THREE.Vector3(Math.max(x0, x1), 1.0, Z0 + z + 0.25), move: true });
      if (row % 2 === 0) { g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 8), gold), x0, 1.04, z - 0.02)); candle(x0, z - 0.02, 1.08, 0.18, 0.035); }
    }
  }
  // chandeliers: rings of candles on chains; their lights only shine while you're inside (the game turns them up)
  w.churchLights = [];
  for (const z of [-7, -16]) {
    const ring = at(new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.05, 6, 20), gold), 0, 6.0, z); ring.rotation.x = Math.PI / 2; g.add(ring);
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, NH + 2 - 6.0, 4), smat(0x333333)), 0, 6.0 + (NH + 2 - 6.0) / 2, z));
    for (let k = 0; k < 8; k++) { const an = k / 8 * Math.PI * 2; candle(Math.cos(an) * 0.9, z + Math.sin(an) * 0.9, 6.03, 0.18, 0.03); }
    const l = new THREE.PointLight(0xffc878, 0, 18, 1.4); l.position.set(0, 5.4, z); g.add(l); w.churchLights.push(l);
  }
  const altarL = new THREE.PointLight(0xffd08a, 0, 9, 1.5); altarL.position.set(0, 3.2, AZ + 2.2); g.add(altarL); w.churchLights.push(altarL);
  for (const z of [-6, -15.3]) for (const sd of [-1, 1]) {
    const wr = at(new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.12, 6, 14), w.m.pine), sd * (hw - T - 0.08), 3.0, z); wr.rotation.y = Math.PI / 2; g.add(wr);
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.3), w.m.red), sd * (hw - T - 0.12), 2.55, z));
  }
  w.churchFlames = flames;
  // churchyards either side of the tower: a low iron railing along the square, snowy firs, a lamp
  const iron = smat(0x1e1e24, { metalness: 0.5 });
  for (const sd of [-1, 1]) {
    const x0 = sd * (tx + 0.1), x1 = sd * 14, zf = TD + 0.6;
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), 0.06, 0.06), iron), (x0 + x1) / 2, 1.0, zf));
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), 0.06, 0.06), iron), (x0 + x1) / 2, 0.2, zf));
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 0.3) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.1, 0.04), iron), x, 0.55, zf));
    for (const [px, pz, h] of [[sd * 10.5, -1.5, 3.4], [sd * 12.6, -6, 4.2], [sd * 10.2, -11, 3.0], [sd * 12.4, -16, 3.8], [sd * 10.8, -21, 3.2]]) g.add(at(makePineTree(w.m, h, h * 0.36), px, 0, pz));
    const snow = at(new THREE.Mesh(new THREE.BoxGeometry(14 - hw - 1, 0.12, ND + TD), w.m.snow), sd * (hw + 1 + (14 - hw - 1) / 2), 0.06, -(ND - TD) / 2); g.add(snow);
    g.add(at(makeLampPost(w.m), sd * 9.2, 0, TD - 0.2));
  }
  shadowAll(g, true, true);
  fl.castShadow = carpet.castShadow = false;
  // inside = between the walls, behind the tower door (the game dims the moonlight in here)
  w.churchInside = { x0: -hw + T, x1: hw - T, z0: Z0 - ND, z1: Z0 + TD - T, porchX: tx - T, naveZ: Z0 };
  w.churchFront = Z0 + TD;
  w.churchAisle = new THREE.Vector3(0, 0, Z0 + CZ + 3);           // where you come back to from the nativity
  return Z0;
}

// ---------- the nativity: a stable under the star, far from the market (from the altar cross; a door leads back) ----------
export const NATIVITY = { x: 400, z: 0 };
export function nativity(w) {
  const { x: NX, z: NZ } = NATIVITY, m = w.m;
  const g = new THREE.Group(); g.position.set(NX, 0, NZ); w.scene.add(g);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 40), smat(0x6e6a54, { roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  for (let i = 0; i < 18; i++) {
    const an = i / 18 * Math.PI * 2, d = 42 + R() * 20;
    const h = new THREE.Mesh(new THREE.SphereGeometry(10 + R() * 8, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), smat(pick([0x5a5a44, 0x6a6448, 0x50503e]), { roughness: 1 }));
    h.scale.y = 0.35 + R() * 0.3; h.position.set(Math.cos(an) * d, -0.5, Math.sin(an) * d); g.add(h);
  }
  // Bethlehem: a little town of flat-roofed houses on the hill behind, a few windows lit
  for (let i = 0; i < 16; i++) {
    const lx = -34 + i * 4.4 + R() * 2, lz = -50 + R() * 6, hy = 3 + R() * 3;
    const house = new THREE.Mesh(new THREE.BoxGeometry(2.4 + R() * 2, 2 + R() * 2, 2.4), smat(pick([0xc8b48a, 0xb8a47a, 0xd4c49a]))); house.position.set(lx, hy, lz); g.add(house);
    if (R() < 0.7) { const win = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.55), w.mk.winGlow); win.position.set(lx + (R() - 0.5), hy, lz + 1.21); g.add(win); }
  }
  for (const [px, pz] of [[-12, -10], [13, -8], [-16, 6], [17, 9]]) {          // palm trees
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 5, 6), smat(0x6b4a2a)); trunk.position.set(px, 2.5, pz); trunk.rotation.z = (R() - 0.5) * 0.2; g.add(trunk);
    for (let k = 0; k < 7; k++) { const fr = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.5), smat(0x3a5a2a)); fr.position.set(px + Math.cos(k) * 1.0, 5.0, pz + Math.sin(k) * 1.0); fr.rotation.y = -k; fr.rotation.z = -0.4; g.add(fr); }
  }
  // the stable: posts, plank walls, a sloping thatched roof, straw, bales, a lantern
  const plank = w.mk.plank, dk = w.mk.plankDark, straw = smat(0xc8a24a, { roughness: 1 });
  const SW = 8, SD = 5, SH = 3.4;
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(SW, SH + 0.6, 0.2), plank), 0, (SH + 0.6) / 2, -SD / 2));
  for (const sd of [-1, 1]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.2, SH, SD * 0.6), plank), sd * SW / 2, SH / 2, -SD * 0.2));
  for (const px of [-SW / 2, 0, SW / 2]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.25, SH, 0.25), dk), px, SH / 2, SD / 2));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(SW + 0.6, 0.25, 0.3), dk), 0, SH, SD / 2));
  const rf = at(new THREE.Mesh(new THREE.BoxGeometry(SW + 1.2, 0.35, SD + 1.4), straw), 0, SH + 0.5, 0); rf.rotation.x = -0.2; g.add(rf);
  const sf = at(new THREE.Mesh(new THREE.CircleGeometry(4.5, 20), straw), 0, 0.02, 0); sf.rotation.x = -Math.PI / 2; sf.scale.y = 0.65; g.add(sf);
  for (let i = 0; i < 4; i++) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.5, 0.6), straw), -3.2 + (i % 2) * 0.2, 0.25 + Math.floor(i / 2) * 0.5, -1.6 + (i % 2) * 0.7));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, 0.25), w.mk.warmGlow), 1.4, SH - 0.4, SD / 2 - 0.1));
  const stL = new THREE.PointLight(0xffc070, 18, 12, 1.5); stL.position.set(0.5, 2.6, 1.0); g.add(stL);
  // the manger with the baby Jesus wrapped in white, a soft glow and a halo
  const manger = new THREE.Group(); manger.position.set(0, 0, 0.2); g.add(manger);
  for (const sd of [-1, 1]) { const legs = at(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.9), dk), sd * 0.55, 0.35, 0); legs.rotation.z = sd * 0.25; manger.add(legs); }
  manger.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 0.55), dk), 0, 0.65, 0));
  manger.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.5), straw), 0, 0.84, 0));
  const baby = at(new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 4, 10), smat(0xfaf6ec, { roughness: 1, emissive: 0x3a3424 })), -0.04, 0.95, 0); baby.rotation.z = Math.PI / 2; manger.add(baby);
  manger.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), smat(0xe8b890)), 0.24, 0.98, 0));
  const halo = at(new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 4, 20), new THREE.MeshBasicMaterial({ color: 0xffe9a0 })), 0.3, 1.0, 0); halo.rotation.y = Math.PI / 2; manger.add(halo);
  const babyL = new THREE.PointLight(0xfff0c0, 4, 3, 1.5); babyL.position.set(0, 1.5, 0.6); manger.add(babyL);
  // Mary, Joseph, shepherds and the wise men (simple robed figures), the animals
  const robe = (o) => {
    const P = makePerson({ coat: o.coat, hat: o.hood, scarf: o.hood, skin: o.skin ?? 0xd8a878, pants: o.coat });
    const skirt = at(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 0.85, 10), smat(o.coat, { roughness: 0.9 })), 0, 0.42, 0); P.root.add(skirt); P.skirt = skirt; P.robeM = skirt.material;
    const hood = at(new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), smat(o.hood, { roughness: 0.9 })), 0, 0.02, 0.02); P.head.add(hood);
    if (o.crown) P.head.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.12, 8, 1, true), w.m.gold), 0, 0.2, 0));
    if (o.beard) P.head.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), smat(o.beard)), 0, -0.1, -0.08));
    P.pom.visible = false; P.band.visible = false; P.tail.visible = false;     // a head cloth, not a bobble hat
    P.root.traverse(q => { q.castShadow = true; });
    return P;
  };
  const place = (P, x, z, faceX, faceZ, kneel = false) => {
    P.root.position.set(x, kneel ? -0.38 : 0, z); P.root.rotation.y = Math.atan2(-(faceX - x), -(faceZ - z));
    if (kneel) {               // kneeling on the straw: a short robe to the ground, knees forward under it, hands together, looking down at the baby
      // (the legs are hidden: one-piece legs can't bend at the knee, and swinging them forward left the standing skirt
      // sticking out behind like a cone)
      P.root.position.y = -0.35; P.legL.visible = P.legR.visible = false; P.root.remove(P.skirt);
      P.root.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.36, 0.5, 10), P.robeM), 0, 0.6, 0.04));     // hips to the ground
      for (const sx of [-1, 1]) {                                                                                     // thighs, knees forward
        const th = at(new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.3, 4, 10), P.robeM), sx * 0.12, 0.49, -0.2);
        th.rotation.x = Math.PI / 2; th.castShadow = true; P.root.add(th);
      }
      P.upper.rotation.x = 0.12;
      P.armL.rotation.x = P.armR.rotation.x = 1.15; P.armL.rotation.z = -0.42; P.armR.rotation.z = 0.42;
      P.head.rotation.x = 0.35;
    }
    g.add(P.root); return P;
  };
  const mary = place(robe({ coat: 0x2f5fb0, hood: 0x3a70c8, skin: 0xe0b088 }), -0.95, 0.15, 0, 0.2, true);
  const joseph = place(robe({ coat: 0x7a5232, hood: 0xa0703a, beard: 0x5a3a20 }), 1.05, -0.2, 0, 0.2);
  joseph.armR.rotation.x = 0.5;
  const staff = at(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 5), dk), 0, -0.5, -0.08); joseph.hand.add(staff);
  const sh1 = place(robe({ coat: 0x8a7a5a, hood: 0xd8c8a0, beard: 0x7a6a50 }), -2.6, 1.9, 0, 0.2); sh1.armR.rotation.x = 0.6;
  sh1.hand.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.8, 5), dk), 0, -0.4, -0.06));
  place(robe({ coat: 0x6a5a40, hood: 0x9a8a6a }), -3.3, 0.9, 0, 0.2, true);
  const kings = [[0x7a1f6a, 0xf2c14e], [0x1f5a7a, 0xb51f22], [0x2e6b3a, 0xf2f2f2]];
  kings.forEach(([c, h], i) => {
    const K = place(robe({ coat: c, hood: h, crown: true, skin: [0xe8c098, 0x8a5a3a, 0xc89870][i], beard: i === 0 ? 0xeeeeee : null }), 2.4 + i * 0.85, 1.2 + i * 0.75, 0, 0.2);
    K.armR.rotation.x = K.armL.rotation.x = 0.9;
    const gift = at(new THREE.Mesh(i === 1 ? new THREE.CylinderGeometry(0.08, 0.08, 0.2, 10) : new THREE.BoxGeometry(0.18, 0.15, 0.18), i === 0 ? w.m.gold : smat([0, 0x8a5a2a, 0x6a2a6a][i], { metalness: 0.4 })), 0, -0.05, -0.12);
    K.hand.add(gift);
  });
  // ox, donkey, a few sheep (box animals)
  const animal = (x, z, ry, body, col, legs = 0.5, headUp = 0.3) => {
    const a2 = new THREE.Group(); a2.position.set(x, 0, z); a2.rotation.y = ry; g.add(a2);
    const mt = smat(col, { roughness: 1 });
    a2.add(at(new THREE.Mesh(new THREE.BoxGeometry(body[0], body[1], body[2]), mt), 0, legs + body[1] / 2, 0));
    a2.add(at(new THREE.Mesh(new THREE.BoxGeometry(body[0] * 0.6, body[1] * 0.6, body[2] * 0.35), mt), 0, legs + body[1] * 0.75 + headUp, -body[2] * 0.6));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a2.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.1, legs, 0.1), mt), sx * body[0] * 0.35, legs / 2, sz * body[2] * 0.35));
    return a2;
  };
  const ox = animal(-2.3, -1.4, -1.0, [0.7, 0.7, 1.5], 0x8a6a4a, 0.55);
  for (const sx of [-1, 1]) ox.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 5), smat(0xeee8d8)), sx * 0.22, 1.45, -1.0));
  const donkey = animal(2.4, -1.5, 1.1, [0.45, 0.5, 1.1], 0x8a8a8a, 0.6, 0.35);
  for (const sx of [-1, 1]) donkey.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.08), smat(0x8a8a8a)), sx * 0.08, 1.55, -0.62));
  const wool = smat(0xf2eee0, { roughness: 1 }), face = smat(0x2e2a28, { roughness: 1 });
  const sheep = (x, z, ry, grazing) => {
    const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = ry; g.add(s);
    for (const [bx, by, bz, r] of [[0, 0.5, 0, 0.27], [0, 0.52, 0.22, 0.25], [0, 0.52, -0.2, 0.24], [0.12, 0.62, 0.02, 0.2], [-0.12, 0.62, 0.02, 0.2], [0, 0.66, -0.06, 0.2]]) s.add(at(new THREE.Mesh(new THREE.SphereGeometry(r, 9, 7), wool), bx, by, bz));
    const hd = new THREE.Group(); hd.position.set(0, grazing ? 0.32 : 0.6, -0.42); hd.rotation.x = grazing ? 0.9 : 0.15; s.add(hd);
    hd.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.26), face), 0, 0, -0.06));
    hd.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), wool), 0, 0.1, 0.03));
    for (const sx of [-1, 1]) { const ear = at(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.06), face), sx * 0.12, 0.04, 0.02); ear.rotation.z = sx * -0.4; hd.add(ear); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.07), face), sx * 0.13, 0.17, sz * 0.2));
    s.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), wool), 0, 0.56, 0.42));
    s.traverse(q => { q.castShadow = true; });
  };
  for (let i = 0; i < 6; i++) sheep(-5 + R() * 2.5, 2.5 + R() * 3, R() * 6, i % 2 === 0);
  // the star of Bethlehem high above, with a pale beam of light down to the stable
  const s = new THREE.Shape(); for (let i = 0; i < 16; i++) { const an = i / 16 * Math.PI * 2, r = i % 2 ? 0.5 : (i % 4 === 0 ? 2.4 : 1.1); s[i ? 'lineTo' : 'moveTo'](Math.sin(an) * r, Math.cos(an) * r); }
  const star = at(new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0xfff6d0, fog: false })), 0, 24, -10); g.add(star);
  {                            // the beam starts at the star and spreads down onto the stable roof
    const top = new THREE.Vector3(0, 24, -10), bot = new THREE.Vector3(0, 0.5, 0), v = top.clone().sub(bot), L = v.length();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 3.5, L, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3c0, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.position.copy(bot).addScaledVector(v, 0.5); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); g.add(beam);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: w.m.dot || null, color: 0xfff0b0, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.position.copy(top); glow.scale.setScalar(7); g.add(glow);
  }
  // angels in the sky either side of the star: white robes, gold halos, feathered wings, some with trumpets
  w.angels = [];
  const robeW = new THREE.MeshBasicMaterial({ color: 0xf4f0e2, fog: false }), skinA = new THREE.MeshBasicMaterial({ color: 0xe8c09a, fog: false }), hair = new THREE.MeshBasicMaterial({ color: 0xe8c060, fog: false }), wingM = new THREE.MeshBasicMaterial({ color: 0xfffdf4, side: THREE.DoubleSide, fog: false });   // lit by the star: they glow softly
  const wingShape = new THREE.Shape(); wingShape.moveTo(0, 0); wingShape.quadraticCurveTo(0.9, 0.5, 1.5, 1.4); wingShape.quadraticCurveTo(1.1, 0.5, 1.3, 0.3); wingShape.quadraticCurveTo(0.9, 0.1, 1.0, -0.4); wingShape.quadraticCurveTo(0.5, -0.1, 0, -0.3);
  const wingGeo = new THREE.ShapeGeometry(wingShape);
  for (const [ax, ay, az, ry, trumpet] of [[-7, 19, -9, 0.5, true], [7, 19, -9, -0.5, true], [-11, 15, -6, 0.8, false], [11, 15, -6, -0.8, false], [-4, 22.5, -11, 0.3, false], [4, 22.5, -11, -0.3, false]]) {
    const A = new THREE.Group(); A.position.set(ax, ay, az); A.rotation.y = ry; g.add(A);
    A.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.7, 10), robeW), 0, -0.4, 0));
    A.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skinA), 0, 0.62, 0));
    A.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.235, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair), 0, 0.66, 0.03));
    const halo = at(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 6, 18), new THREE.MeshBasicMaterial({ color: 0xffe27a, fog: false })), 0, 0.98, 0.05); halo.rotation.x = Math.PI / 2 - 0.3; A.add(halo);
    for (const sd of [-1, 1]) { const arm = at(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.12), robeW), sd * 0.28, 0.1, -0.15); arm.rotation.x = trumpet ? 1.3 : 0.9; arm.rotation.z = sd * (trumpet ? -0.25 : 0.4); A.add(arm); }
    if (trumpet) { const tr = at(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.12, 0.9, 10), w.m.gold), 0, 0.45, -0.55); tr.rotation.x = -1.2; A.add(tr); }
    const wings = [];
    for (const sd of [-1, 1]) { const wg = new THREE.Mesh(wingGeo, wingM); wg.position.set(sd * 0.1, 0.35, 0.18); wg.scale.set(sd, 1, 1); wg.userData.base = sd * 0.5; wg.rotation.y = wg.userData.base; A.add(wg); wings.push(wg); }
    A.traverse(q => { q.userData.dynamic = true; });
    w.angels.push({ g: A, y: ay, ph: ax, wings });
  }
  w.nativityStar = star;
  // the door back to the church: a stone arch with a wooden door, a little way off
  const door = new THREE.Group(); door.position.set(0, 0, 12); g.add(door);
  const stoneM = smat(0xa9a294, { roughness: 0.95 });
  for (const sd of [-1, 1]) door.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.5, 3, 0.6), stoneM), sd * 1.0, 1.5, 0));
  door.add(at(new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.25, 6, 14, Math.PI), stoneM), 0, 3.0, 0));
  door.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.9, 0.12), smat(0x5a2e18)), 0, 1.45, 0));
  door.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), m.gold), -0.5, 1.4, -0.08));
  const fan = at(new THREE.Mesh(new THREE.CircleGeometry(0.75, 16, 0, Math.PI), w.mk.winGlow), 0, 2.9, -0.07); fan.rotation.y = Math.PI; door.add(fan);
  const doorL = new THREE.PointLight(0xffd090, 5, 6, 1.6); doorL.position.set(0, 2.4, -1); door.add(doorL);
  w.nativityDoor = { x: NX, z: NZ + 12 };
  // collisions: stable walls, manger, people, the door; a ring of rocks you can't leave
  w.box(NX, 0, NZ - SD / 2, SW, 4, 0.3, null);
  for (const sd of [-1, 1]) w.box(NX + sd * SW / 2, 0, NZ - SD * 0.2, 0.3, 4, SD * 0.6, null);
  w.box(NX, 0, NZ + 0.2, 1.3, 1.0, 0.7, null);
  w.box(NX, 0, NZ + 12, 2.6, 3, 0.7, null);
  for (const [px, pz] of [[-0.95, 0.15], [1.05, -0.2], [-2.6, 1.9], [-3.3, 0.9], [2.4, 1.2], [3.25, 1.95], [4.1, 2.7], [-2.3, -1.4], [2.4, -1.5]]) w.cyl(NX + px, NZ + pz, 0.45, 0, 1.8);
  for (let i = 0; i < 28; i++) {
    const an = i / 28 * Math.PI * 2, rx = NX + Math.cos(an) * 22, rz = NZ + Math.sin(an) * 22;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6 + R()), smat(0x7a7464, { roughness: 1, flatShading: true })); rock.position.set(rx, 0.4, rz); rock.scale.y = 0.6; w.scene.add(rock);
    w.cyl(rx, rz, 2.6, 0, 6);
  }
  w.nativityAt = { x: NX, z: NZ + 8, yaw: 0 };                    // you arrive facing the stable
  shadowAll(g, false, true);
}

// ---------- the market's skating rink (medium) ----------
export function rink(w, cx, cz, hx, hz) {
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2), w.m.pond); ice.rotation.x = -Math.PI / 2; ice.position.set(cx, 0.03, cz); ice.receiveShadow = true; w.scene.add(ice);
  w.iceZones.push({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz });
  const white = smat(0xf4f4f4), red = smat(0xc0392b), gate = 2.4;
  const board = (x, z, sx, sz) => { w.box(x, 0, z, sx, 1.0, sz, white); w.scene.add(at(new THREE.Mesh(new THREE.BoxGeometry(sx + 0.04, 0.1, sz + 0.04), red), x, 1.05, z)); };
  for (const sd of [-1, 1]) {
    const L = hx - gate / 2;
    board(cx - gate / 2 - L / 2, cz + sd * hz, L, 0.2); board(cx + gate / 2 + L / 2, cz + sd * hz, L, 0.2);
    board(cx + sd * hx, cz, 0.2, hz * 2);
  }
  for (let i = 0; i <= 4; i++) { const x = cx - hx + i * hx / 2; w.fairy([[x, 3.6, cz - hz - 0.6], [x, 3.6, cz + hz + 0.6]], { sag: 1.0, spacing: 0.4 }); }
  for (const [x, z] of [[cx - hx - 0.6, cz - hz - 0.6], [cx + hx + 0.6, cz - hz - 0.6], [cx - hx - 0.6, cz + hz + 0.6], [cx + hx + 0.6, cz + hz + 0.6]]) { w.add(makeLampPost(w.m), x, 0, z); w.cyl(x, z, 0.14, 0, 3.8); }
  for (let i = 1; i < 4; i++) { const x = cx - hx + i * hx / 2; for (const sd of [-1, 1]) { w.scene.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.6, 5), w.m.metal), x, 1.8, cz + sd * (hz + 0.6))); w.cyl(x, cz + sd * (hz + 0.6), 0.1, 0, 3.6); } }
  const t = signTex('Skating Rink', '#23455f');
  w.scene.add(at(new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.7), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45 })), cx, 2.4, cz - hz - 0.25));
  for (const sd of [-1, 1]) { w.scene.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.75, 0.12), w.mk.plankDark), cx + sd * 1.55, 1.37, cz - hz - 0.3)); w.cyl(cx + sd * 1.55, cz - hz - 0.3, 0.1, 0, 2.7); }
  const l = new THREE.PointLight(0xdfe8ff, 14, 16, 1.5); l.position.set(cx, 5, cz); w.scene.add(l);
  w.rink = { x: cx, z: cz, hx, hz };
}

// ---------- the Cozy Cottage (-> Tree Decorating) ----------
export function cottage(w, x, z, rotY) {
  const g = new THREE.Group(), m = w.m;
  const L = 6, D = 5, Hw = 2.8;
  const log = smat(0x6b4a2a, { roughness: 0.9 });
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(L, Hw, D), log), 0, Hw / 2, 0));
  for (let y = 0.25; y < Hw; y += 0.4) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(L + 0.1, 0.06, D + 0.1), smat(0x4a301a)), 0, y, 0));
  const gb = at(new THREE.Mesh(gableGeo(D, 1.9, L), log), 0, Hw, 0); gb.rotation.y = Math.PI / 2; g.add(gb);
  const rg = new THREE.Group(); rg.rotation.y = Math.PI / 2; g.add(rg);
  roof(rg, D / 2 + 0.45, 1.9 * (D / 2 + 0.45) / (D / 2), L + 0.8, Hw - 0.3, smat(0x7a2a1a), m.snow, 0.16);
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.4, 0.7), m.stone), L / 2 - 1.2, Hw + 1.3, -0.9));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.08), smat(0x7a1f17)), 0, 1.0, D / 2 + 0.04));
  g.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 6, 12), m.pine), 0, 1.6, D / 2 + 0.1));
  for (const wx of [-1.9, 1.9]) { g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 0.06), w.mk.winGlow), wx, 1.5, D / 2 + 0.03)); g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.2), m.snow), wx, 1.02, D / 2 + 0.08)); }
  const t = signTex('Cozy Cottage', '#5a1f12');
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.6), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45 })), 0, 2.45, D / 2 + 0.06));
  shadowAll(g);
  w.add(g, x, 0, z, rotY);
  const turned = Math.abs(Math.sin(rotY)) > 0.5;
  w.box(x, 0, z, turned ? D : L, 3.2, turned ? L : D, null);
  const fwd = new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY));
  const door = new THREE.Vector3(x, 0, z).addScaledVector(fwd, D / 2 + 0.3);
  const l = new THREE.PointLight(0xffb060, 6, 6, 1.6); l.position.copy(door).setY(2.4).addScaledVector(fwd, 0.6); w.scene.add(l);
  (w.links ||= []).push({ x: door.x, z: door.z, kind: 'tree', text: 'Go into the Cozy Cottage and decorate the tree', r: 2.6 });
}

// ---------- the signpost up to the Sled Hill (-> Sled Race) ----------
export function sledSign(w, x, z, rotY) {
  const g = new THREE.Group(), dk = w.mk.plankDark;
  for (const sd of [-1, 1]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.4, 0.22), dk), sd * 1.7, 1.7, 0));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.25, 0.3), dk), 0, 3.4, 0));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.12, 0.38), w.m.snow), 0, 3.58, 0));
  const t = signTex('Sled Hill', '#23455f');
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.65), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.5 })), 0, 2.85, 0.16));
  for (const sd of [-1, 1]) {
    const sled = new THREE.Group(); sled.position.set(sd * 2.3, 0.75, 0.3); sled.rotation.set(-0.3, 0, sd * 0.1); g.add(sled);
    sled.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.3, 0.06), smat(0xb51f22)));
    for (const rx of [-0.22, 0.22]) sled.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 0.1), w.m.metal), rx, 0, -0.08));
  }
  shadowAll(g); w.add(g, x, 0, z, rotY);
  const c = Math.cos(rotY), s = Math.sin(rotY);
  w.fairy([[x - c * 1.9, 3.3, z + s * 1.9], [x + c * 1.9, 3.3, z - s * 1.9]], { sag: 0.3, spacing: 0.25 });
  w.cyl(x + c * 1.7, z - s * 1.7, 0.2, 0, 3.4); w.cyl(x - c * 1.7, z + s * 1.7, 0.2, 0, 3.4);
  (w.links ||= []).push({ x, z, kind: 'sled', text: 'Go up to the Sled Hill', r: 3.4 });
}
