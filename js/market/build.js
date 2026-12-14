// Christmas Market: the evening town square. Everything is built from simple shapes and small canvas textures so the
// pixel filter (shared/pixel.js) gives it the same look as Snowball Fight.
//   - a ring of 16 wooden chalet stalls around a big lit Christmas tree
//   - town houses with lit windows and a church closing off the square
//   - a carousel, Santa's sleigh, carol singers, braziers, benches, lamp posts, strings of fairy lights
import * as THREE from 'three';
import { makePineTree, makeLampPost, makeSnowman, shadowAll } from '../shared/winter.js';
import { church, nativity, rink, cottage, sledSign } from './places.js';

export const HALF = 46;            // walkable square: -HALF..HALF
const R = Math.random;
const pick = a => a[Math.floor(R() * a.length)];

// Shared materials: the same colour + settings gives the same material, so the static merge below can join meshes.
const matCache = new Map();
export function smat(c, o = {}) {
  const k = c + JSON.stringify(o);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o }));
  return matCache.get(k);
}

// Joins every static mesh that shares a material into one mesh (thousands of little props -> a few hundred draw calls).
// Anything under an object with userData.dynamic (the carousel, flames, the star) is left alone.
function mergeStatic(scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    for (let p = o; p; p = p.parent) if (p.userData.dynamic || !p.visible) return;   // hidden parts stay hidden (merging used to show them again)
    const m = o.material;
    if (Array.isArray(m) || !m.isMeshStandardMaterial || m.transparent || o.matrixWorld.determinant() < 0) return;
    const key = m.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '');
    if (!groups.has(key)) groups.set(key, { m, cast: o.castShadow, recv: o.receiveShadow, list: [] });
    groups.get(key).list.push(o);
  });
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const g of groups.values()) {
    if (g.list.length < 2) continue;
    let nv = 0, ni = 0;
    for (const o of g.list) { const geo = o.geometry; nv += geo.attributes.position.count; ni += geo.index ? geo.index.count : geo.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const o of g.list) {
      const geo = o.geometry, P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv;
      nm.getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        const j = vo + i;
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); pos[j * 3] = v.x; pos[j * 3 + 1] = v.y; pos[j * 3 + 2] = v.z;
        if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[j * 3] = v.x; nor[j * 3 + 1] = v.y; nor[j * 3 + 2] = v.z; }
        if (U) { uv[j * 2] = U.getX(i); uv[j * 2 + 1] = U.getY(i); }
      }
      if (geo.index) for (let i = 0; i < geo.index.count; i++) idx[io++] = geo.index.getX(i) + vo;
      else for (let i = 0; i < P.count; i++) idx[io++] = vo + i;
      vo += P.count;
      o.parent.remove(o);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, g.m); mesh.castShadow = g.cast; mesh.receiveShadow = g.recv; scene.add(mesh);
  }
}

// ---------- canvas textures ----------
export function canvasTex(w, h, draw, { repeat = null, nearest = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (nearest) { t.magFilter = THREE.NearestFilter; }
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
// Snowy cobblestones: rounded grey-blue stones, dark joints, snow in the gaps.
function cobbleTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#c9d2e2'; g.fillRect(0, 0, w, h);                // snow in the joints
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const x = col * 16 + (row % 2) * 8, y = row * 16;
      const v = 150 + R() * 30;
      g.fillStyle = `rgb(${v - 6},${v},${v + 14})`;
      for (const ox of [0, -w]) { const xx = x + ox; if (xx + 15 < 0) continue; g.fillRect(xx + 1, y + 2, 14, 12); g.fillRect(xx + 2, y + 1, 12, 14); }
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect((x + 3) % w, y + 3, 6, 2);
    }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(245,248,255,${0.55 + R() * 0.45})`; g.fillRect(R() * w, R() * h, 1 + R() * 4, 1 + R() * 2); }   // a dusting of snow
  }, { repeat: [188, 188] });
}
function plankTex(base = [122, 78, 44], vertical = true) {
  return canvasTex(64, 64, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      const k = 0.85 + R() * 0.3;
      g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
      if (vertical) g.fillRect(i * 8, 0, 8, h); else g.fillRect(0, i * 8, w, 8);
      g.fillStyle = 'rgba(30,15,5,0.55)';
      if (vertical) g.fillRect(i * 8, 0, 1, h); else g.fillRect(0, i * 8, w, 1);
      for (let k2 = 0; k2 < 6; k2++) { g.fillStyle = 'rgba(40,20,8,0.18)'; if (vertical) g.fillRect(i * 8 + 2 + R() * 4, R() * h, 1, 4 + R() * 10); else g.fillRect(R() * w, i * 8 + 2 + R() * 4, 4 + R() * 10, 1); }
    }
  }, { repeat: [1, 1] });
}
// Sign board: gold letters on a dark board with a little holly sprig.
export function signTex(text, bg) {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e9c46a'; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#ffe6a3'; g.font = 'bold 30px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 30; while (g.measureText(text).width > w - 44 && size > 14) { size -= 2; g.font = `bold ${size}px Georgia, serif`; }
    g.fillText(text, w / 2, h / 2 + 2);
    for (const x of [16, w - 16]) { g.fillStyle = '#2e7d3c'; g.beginPath(); g.ellipse(x - 4, 32, 6, 3, 0.6, 0, 7); g.ellipse(x + 4, 32, 6, 3, -0.6, 0, 7); g.fill(); g.fillStyle = '#d8232a'; g.beginPath(); g.arc(x, 30, 3, 0, 7); g.fill(); }
  }, { nearest: false });
}
// House front: plaster colour, window grid. Returns {map, emissiveMap}: lit windows glow, some are dark.
function facadeTex(color, cols, rows, door) {
  const W = 32 * cols, H = 48 * rows;
  const lit = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) lit.push(R() < 0.62);
  const draw = glow => (g) => {
    g.fillStyle = glow ? '#000' : color; g.fillRect(0, 0, W, H);
    if (!glow) { for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${R() * 0.06})`; g.fillRect(R() * W, R() * H, 2, 2); } g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, H - 6, W, 6); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * 32 + 8, y = r * 48 + 10;
      if (r === rows - 1 && c === door) {                         // door with a lit fanlight
        if (!glow) { g.fillStyle = '#4a2a18'; g.fillRect(x - 1, y + 6, 18, 32); g.fillStyle = '#2e7d3c'; g.beginPath(); g.arc(x + 8, y + 18, 5, 0, 7); g.fill(); }
        g.fillStyle = glow ? '#ffb347' : '#ffd28a'; g.fillRect(x + 1, y + 2, 14, 4);
        continue;
      }
      if (!glow) { g.fillStyle = '#e8e2d4'; g.fillRect(x - 2, y - 2, 20, 30); }
      const on = lit[r * cols + c];
      g.fillStyle = on ? (glow ? '#ffc068' : '#ffd890') : (glow ? '#000' : '#26304a');
      g.fillRect(x, y, 16, 26);
      if (!glow) { g.fillStyle = '#e8e2d4'; g.fillRect(x + 7, y, 2, 26); g.fillRect(x, y + 11, 16, 2); g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(x - 3, y + 26, 22, 3); }
    }
  };
  return { map: canvasTex(W, H, draw(false)), emissiveMap: canvasTex(W, H, draw(true)) };
}
function stripeTex(a, b, n = 12) {
  return canvasTex(128, 16, (g, w, h) => { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * w / n, 0, w / n + 1, h); } });
}

// ---------- geometry helpers ----------
// Triangle (gable) of width w, height h, extruded depth d along z, base at y=0, centred.
export function gableGeo(w, h, d) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g;
}
// A pitched roof: two slabs meeting at a ridge along z (eave height y0, ridge y0+rise, half-width hw incl. overhang).
export function roof(group, hw, rise, len, y0, mat, snowMat, thick = 0.12) {
  const L = Math.hypot(hw, rise), a = Math.atan2(rise, hw);
  for (const s of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(L, thick, len), mat);
    slab.position.set(s * hw / 2, y0 + rise / 2, 0); slab.rotation.z = -s * a; group.add(slab);
    const snow = new THREE.Mesh(new THREE.BoxGeometry(L * 0.98, thick * 1.3, len * 0.97), snowMat);
    snow.position.set(s * (hw / 2 - Math.sin(a) * thick), y0 + rise / 2 + Math.cos(a) * thick * 1.1, 0); snow.rotation.z = -s * a; group.add(snow);
  }
}

// ---------- the stalls ----------
// kind: what the stall sells. item = what you get (held), null = just to look at.
export const STALLS = [
  { name: 'Hot Chocolate', kind: 'cocoa', item: 'cocoa', sign: '#5a2d1a', say: 'Hot chocolate with whipped cream and a sprinkle of cinnamon.' },
  { name: 'Mulled Cider', kind: 'cider', item: 'cider', sign: '#7a1f17', say: 'Warm apple cider with cloves and orange.' },
  { name: 'Gingerbread', kind: 'ginger', item: 'gingerbread', sign: '#6b3e1e', say: 'Gingerbread hearts, iced by hand this morning.' },
  { name: 'Roast Chestnuts', kind: 'chestnut', item: 'chestnuts', sign: '#3b2b20', say: 'Fresh off the roaster. Careful, they are hot!' },
  { name: 'Candy Canes', kind: 'cane', item: 'candycane', sign: '#a0222a', say: 'Peppermint canes, pulled by hand.' },
  { name: 'Snow Globes', kind: 'globe', item: 'snowglobe', sign: '#23455f', say: 'Give it a shake and watch the snow fall.' },
  { name: 'Ornaments', kind: 'bauble', item: 'ornament', sign: '#1f5131', say: 'Glass baubles. Why not hang one on the big tree?' },
  { name: 'Lanterns', kind: 'lantern', item: 'lantern', sign: '#3a2f5a', say: 'Paper lanterns to light your way.' },
  { name: 'Toffee Apples', kind: 'apple', item: 'toffeeapple', sign: '#8a3b12', say: 'Crunchy toffee on a crisp red apple.' },
  { name: 'Wooden Toys', kind: 'toys', item: null, sign: '#5b4022', say: 'Hand-carved toys from the mountain villages.' },
  { name: 'Candles', kind: 'candles', item: null, sign: '#6a4a14', say: 'Beeswax candles. They smell of honey.' },
  { name: 'Scarves & Hats', kind: 'wool', item: null, sign: '#2a4a6a', say: 'Knitted by my grandmother. Very warm!' },
  { name: 'Pretzels', kind: 'pretzel', item: null, sign: '#6b4a22', say: 'Soft pretzels, salted or sugared.' },
  { name: 'Nutcrackers', kind: 'nutcracker', item: null, sign: '#7a1f17', say: 'Each one is painted by hand.' },
  { name: 'Christmas Cookies', kind: 'cookies', item: null, sign: '#2e5d3a', say: 'Stars, bells and little trees. Try one!' },
  { name: 'Cheese & Bread', kind: 'cheese', item: null, sign: '#5a4a1a', say: 'Mountain cheese and fresh rye bread.' },
  // the outer rows (west and east)
  { name: 'Waffles', kind: 'waffle', item: 'waffle', sign: '#7a4a1a', say: 'Fresh waffles dipped in chocolate.' },
  { name: 'Bratwurst', kind: 'wurst', item: 'bratwurst', sign: '#5a1f12', say: 'Grilled bratwurst with mustard, in a warm bun.' },
  { name: 'Candy Floss', kind: 'floss', item: 'cottoncandy', sign: '#a0407a', say: 'Pink and fluffy, spun right here.' },
  { name: 'Sleigh Bells', kind: 'bells', item: 'bell', sign: '#7a1f17', say: 'Give them a ring. Jingle all the way!' },
  { name: 'Music Boxes', kind: 'musicbox', item: 'musicbox', sign: '#3a2a5a', say: 'Wind it up and the little dancer twirls.' },
  { name: 'Teddy Bears', kind: 'teddy', item: 'teddy', sign: '#6b4a22', say: 'Every bear needs a good home for Christmas.' },
  { name: 'Sparklers', kind: 'sparkler', item: 'sparkler', sign: '#1f2a4a', say: 'Hold it out and write your name in the air!' },
  { name: 'Marshmallows', kind: 'marsh', item: 'marshmallow', sign: '#5a3a2a', say: 'Toasted over the coals, golden and gooey.' },
  { name: 'Wreaths & Mistletoe', kind: 'wreath', item: 'mistletoe', sign: '#1f5131', say: 'Hang a sprig over the door. You never know!' },
  { name: 'Christmas Trees', kind: 'trees', item: null, sign: '#23452f', say: 'Fresh from the forest. Take one to the Cozy Cottage and decorate it!' },
];
const SW = 3.4, SD = 2.3, WALL_H = 2.35;

function goods(kind, m, g) {
  const std = smat;
  const glow = (c, i = 1.4) => smat(c, { emissive: c, emissiveIntensity: i });
  const add = (geo, mat, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
  const counterY = 1.05, front = SD / 2 - 0.3, shelfZ = -SD / 2 + 0.25;
  const xs = n => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * (SW - 0.8) / Math.max(1, n - 1));
  const shelves = (rowFn, n = 7) => { for (const y of [1.35, 1.8]) for (const x of xs(n)) rowFn(x, y, shelfZ); };
  switch (kind) {
    case 'cocoa': case 'cider': {
      const c = kind === 'cocoa' ? 0xe9e1d2 : 0x8a2a20, mug = std(c), drink = std(kind === 'cocoa' ? 0x5a3220 : 0xb5651d);
      for (const x of xs(6)) { add(new THREE.CylinderGeometry(0.07, 0.06, 0.14, 8), mug, x, counterY + 0.07, front); }
      const pot = add(new THREE.CylinderGeometry(0.28, 0.25, 0.45, 10), std(0x8a8f99, { metalness: 0.5, roughness: 0.4 }), 0.9, counterY + 0.22, shelfZ + 0.2);
      add(new THREE.CylinderGeometry(0.27, 0.27, 0.02, 10), drink, 0.9, counterY + 0.45, shelfZ + 0.2);
      shelves((x, y, z) => add(new THREE.CylinderGeometry(0.07, 0.06, 0.14, 8), mug, x, y + 0.07, z), 8);
      return pot;
    }
    case 'ginger': {
      const heart = new THREE.Shape(); heart.moveTo(0, -0.12); heart.bezierCurveTo(0.2, 0.02, 0.1, 0.14, 0, 0.06); heart.bezierCurveTo(-0.1, 0.14, -0.2, 0.02, 0, -0.12);
      const hg = new THREE.ExtrudeGeometry(heart, { depth: 0.025, bevelEnabled: false });
      const cols = [0x9c5a2a, 0xa8642e, 0x8e4f22];
      for (const x of xs(7)) for (const y of [2.05, 1.7]) add(hg, std(pick(cols)), x, y, SD / 2 - 0.12);   // hanging from the header
      for (const x of xs(6)) add(hg, std(0x9c5a2a), x, counterY + 0.02, front).rotation.x = -Math.PI / 2;
      shelves((x, y, z) => add(new THREE.BoxGeometry(0.18, 0.12, 0.12), std(pick([0xc0392b, 0x2e8b57, 0xf2c14e])), x, y + 0.06, z));
      return;
    }
    case 'chestnut': {
      const drum = add(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 12), std(0x2c2f38, { metalness: 0.6, roughness: 0.5 }), -0.7, counterY + 0.45, front - 0.15);
      drum.rotation.z = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.35, 0.3, 0.25, 12), glow(0xff6a1a, 1.8), -0.7, counterY + 0.12, front - 0.15);
      const nut = new THREE.SphereGeometry(0.035, 6, 5), nm = std(0x5a2e14);
      for (let i = 0; i < 40; i++) add(nut, nm, 0.2 + (R() - 0.5) * 1.3, counterY + 0.04, front - 0.1 + (R() - 0.5) * 0.3);
      for (const x of xs(6)) add(new THREE.ConeGeometry(0.07, 0.2, 8), std(0xeadbb5), x, 1.45, shelfZ).rotation.x = Math.PI;
      return;
    }
    case 'cane': {
      const red = std(0xd8232a), white = std(0xffffff);
      for (const x of xs(5)) {
        const bucket = add(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 10), std(0xc0a060, { metalness: 0.3 }), x, counterY + 0.15, front);
        for (let k = 0; k < 6; k++) { const c = add(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 5), k % 2 ? red : white, x + (R() - 0.5) * 0.15, counterY + 0.4, front + (R() - 0.5) * 0.15); c.rotation.z = (R() - 0.5) * 0.3; }
        void bucket;
      }
      for (const x of xs(9)) { const t = add(new THREE.TorusGeometry(0.07, 0.018, 5, 8, Math.PI), red, x, 2.0, SD / 2 - 0.12); t.rotation.z = 0; }
      return;
    }
    case 'globe': {
      const glass = new THREE.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.45, roughness: 0.05, emissive: 0x223344 });
      const base = std(0x6b3e1e), sn = std(0xffffff);
      const one = (x, y, z, s = 1) => { add(new THREE.CylinderGeometry(0.09 * s, 0.1 * s, 0.06 * s, 10), base, x, y + 0.03 * s, z); add(new THREE.SphereGeometry(0.1 * s, 12, 8), glass, x, y + 0.14 * s, z); add(new THREE.ConeGeometry(0.035 * s, 0.09 * s, 6), std(0x2e8b57), x, y + 0.12 * s, z); add(new THREE.SphereGeometry(0.06 * s, 8, 4, 0, 7, Math.PI / 2, Math.PI / 2), sn, x, y + 0.075 * s, z); };
      for (const x of xs(6)) one(x, counterY, front);
      shelves((x, y, z) => one(x, y, z, 0.8));
      return;
    }
    case 'bauble': {
      const cols = [0xd8232a, 0xf2c14e, 0x2f6fd0, 0x2e8b57, 0xc0c8d8, 0x8e44ad];
      const sg = new THREE.SphereGeometry(0.075, 10, 8);
      for (const x of xs(8)) for (const y of [2.05, 1.75]) add(sg, std(pick(cols), { metalness: 0.6, roughness: 0.25 }), x, y, SD / 2 - 0.12);
      for (const x of xs(7)) add(new THREE.BoxGeometry(0.35, 0.08, 0.3), std(0x6b3e1e), x * 0.9, counterY + 0.04, front);
      for (const x of xs(9)) add(sg, std(pick(cols), { metalness: 0.6, roughness: 0.25 }), x * 0.9, counterY + 0.12, front + (R() - 0.5) * 0.15);
      shelves((x, y, z) => add(sg, std(pick(cols), { metalness: 0.6, roughness: 0.25 }), x, y + 0.08, z), 10);
      return;
    }
    case 'lantern': {
      const cols = [0xff9a3c, 0xff5a4a, 0xffd25a, 0xff7ad0];
      for (const x of xs(6)) for (const y of [2.0]) add(new THREE.SphereGeometry(0.15, 10, 8), glow(pick(cols), 1.6), x, y, SD / 2 - 0.15).scale.y = 1.2;
      for (const x of xs(5)) add(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 8), glow(pick(cols), 1.2), x, counterY + 0.13, front);
      shelves((x, y, z) => add(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 8), glow(pick(cols), 0.9), x, y + 0.1, z), 6);
      return;
    }
    case 'apple': {
      const ap = std(0x9a1a12, { roughness: 0.25 }), st = std(0xd9b98a);
      for (let i = 0; i < 16; i++) { const x = (i % 8 - 3.5) * 0.3, z = front - 0.1 + Math.floor(i / 8) * 0.16; add(new THREE.SphereGeometry(0.07, 10, 8), ap, x, counterY + 0.07, z); add(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 4), st, x, counterY + 0.2, z); }
      shelves((x, y, z) => add(new THREE.SphereGeometry(0.06, 8, 6), std(pick([0x9a1a12, 0x6aa832])), x, y + 0.06, z), 8);
      return;
    }
    case 'toys': {
      for (const x of xs(6)) {                                   // little soldiers + rocking horses
        if (R() < 0.5) { add(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), std(0xc0392b), x, counterY + 0.1, front); add(new THREE.SphereGeometry(0.04, 6, 4), std(0xf1c7a5), x, counterY + 0.24, front); add(new THREE.CylinderGeometry(0.04, 0.04, 0.08, 6), std(0x1b1b1f), x, counterY + 0.3, front); }
        else { add(new THREE.BoxGeometry(0.24, 0.12, 0.08), std(0xb5793a), x, counterY + 0.15, front); add(new THREE.BoxGeometry(0.08, 0.12, 0.08), std(0xb5793a), x + 0.12, counterY + 0.25, front); add(new THREE.TorusGeometry(0.14, 0.015, 4, 10, Math.PI), std(0x6b3e1e), x, counterY + 0.04, front).rotation.x = Math.PI; }
      }
      shelves((x, y, z) => add(new THREE.BoxGeometry(0.16, 0.16, 0.16), std(pick([0xc0392b, 0x2f6fd0, 0xf2c14e, 0x2e8b57])), x, y + 0.08, z));
      return;
    }
    case 'candles': {
      for (const x of xs(8)) { const h = 0.15 + R() * 0.2; add(new THREE.CylinderGeometry(0.04, 0.04, h, 8), std(pick([0xf3e5b5, 0xd8232a, 0xf6f1e4])), x, counterY + h / 2, front); add(new THREE.SphereGeometry(0.018, 5, 4), glow(0xffc040, 2.5), x, counterY + h + 0.03, front).scale.y = 1.8; }
      shelves((x, y, z) => { add(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 8), std(0xf3e5b5), x, y + 0.1, z); add(new THREE.SphereGeometry(0.018, 5, 4), glow(0xffc040, 2.5), x, y + 0.23, z); }, 6);
      return;
    }
    case 'wool': {
      const cols = [0xc0392b, 0x2e8b57, 0xf2c14e, 0x2f6fd0, 0xffffff, 0x8e44ad, 0xe67e22];
      for (const x of xs(7)) add(new THREE.BoxGeometry(0.12, 0.9, 0.03), std(pick(cols), { roughness: 1 }), x, 1.75, SD / 2 - 0.12);   // hanging scarves
      for (const x of xs(5)) for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.4, 0.07, 0.3), std(pick(cols), { roughness: 1 }), x * 0.9, counterY + 0.035 + k * 0.07, front);
      shelves((x, y, z) => add(new THREE.SphereGeometry(0.09, 8, 6, 0, 7, 0, Math.PI / 2), std(pick(cols), { roughness: 1 }), x, y, z), 7);
      return;
    }
    case 'pretzel': {
      const pm = std(0x8a4a1a, { roughness: 0.6 });
      for (const x of xs(8)) for (const y of [2.0, 1.65]) add(new THREE.TorusKnotGeometry(0.06, 0.018, 24, 4, 2, 3), pm, x, y, SD / 2 - 0.12);
      for (const x of xs(6)) add(new THREE.TorusKnotGeometry(0.06, 0.018, 24, 4, 2, 3), pm, x, counterY + 0.04, front).rotation.x = Math.PI / 2;
      return;
    }
    case 'nutcracker': {
      for (const x of xs(5)) for (const [y, z, s] of [[counterY, front, 1], [1.35, shelfZ, 0.8], [1.8, shelfZ, 0.8]]) {
        const c = pick([0xc0392b, 0x2f6fd0, 0x2e8b57]);
        add(new THREE.CylinderGeometry(0.06 * s, 0.06 * s, 0.22 * s, 8), std(c), x, y + 0.11 * s, z);
        add(new THREE.SphereGeometry(0.05 * s, 8, 6), std(0xf1c7a5), x, y + 0.26 * s, z);
        add(new THREE.CylinderGeometry(0.055 * s, 0.055 * s, 0.12 * s, 8), std(0x1b1b1f), x, y + 0.36 * s, z);
        add(new THREE.BoxGeometry(0.06 * s, 0.03 * s, 0.03 * s), std(0xffffff), x, y + 0.22 * s, z + 0.05 * s);
      }
      return;
    }
    case 'cookies': {
      const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = i % 2 ? 0.035 : 0.08; star[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
      const sg = new THREE.ExtrudeGeometry(star, { depth: 0.02, bevelEnabled: false });
      for (const x of xs(5)) { add(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12), std(0xffffff), x, counterY + 0.015, front); for (let k = 0; k < 4; k++) add(sg, std(pick([0xe8b86a, 0xf3e5b5, 0xc98a4a])), x + (R() - 0.5) * 0.2, counterY + 0.04, front + (R() - 0.5) * 0.2).rotation.x = -Math.PI / 2; }
      shelves((x, y, z) => add(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 8), std(pick([0xc0392b, 0x2e8b57, 0x2f6fd0])), x, y + 0.07, z), 7);
      return;
    }
    case 'waffle': {
      for (const x of xs(6)) { add(new THREE.BoxGeometry(0.16, 0.2, 0.03), std(0xd9a248), x, counterY + 0.14, front).rotation.x = -0.3; add(new THREE.BoxGeometry(0.16, 0.06, 0.035), std(0x4a2814), x, counterY + 0.22, front + 0.02).rotation.x = -0.3; }
      const iron = add(new THREE.BoxGeometry(0.5, 0.12, 0.4), std(0x2c2f38, { metalness: 0.6, roughness: 0.4 }), -0.9, counterY + 0.06, shelfZ + 0.3); void iron;
      shelves((x, y, z) => add(new THREE.BoxGeometry(0.16, 0.2, 0.03), std(0xd9a248), x, y + 0.1, z), 7);
      return;
    }
    case 'wurst': {
      const grill = add(new THREE.BoxGeometry(1.4, 0.08, 0.5), std(0x2c2f38, { metalness: 0.6 }), 0, counterY + 0.05, shelfZ + 0.35);
      add(new THREE.BoxGeometry(1.35, 0.02, 0.45), glow(0xff5a1a, 1.4), 0, counterY + 0.1, shelfZ + 0.35);
      for (let i = 0; i < 9; i++) add(new THREE.CapsuleGeometry(0.025, 0.25, 3, 6), std(0x8a3a1a, { roughness: 0.4 }), -0.6 + i * 0.15, counterY + 0.14, shelfZ + 0.35).rotation.x = Math.PI / 2;
      for (const x of xs(5)) add(new THREE.CapsuleGeometry(0.035, 0.18, 3, 8), std(0xc98a3e), x, counterY + 0.04, front).rotation.z = Math.PI / 2;
      void grill; return;
    }
    case 'floss': {
      const pm = std(0xff9ad0, { roughness: 1, emissive: 0x401028 }), bm = std(0x9ad8ff, { roughness: 1, emissive: 0x102840 });
      for (const x of xs(7)) for (const y of [1.95]) { add(new THREE.CylinderGeometry(0.006, 0.006, 0.25, 4), std(0xffffff), x, y - 0.15, SD / 2 - 0.12); add(new THREE.SphereGeometry(0.1, 8, 6), R() < 0.6 ? pm : bm, x, y, SD / 2 - 0.12); }
      add(new THREE.CylinderGeometry(0.3, 0.25, 0.3, 14), std(0xd8d8e0, { metalness: 0.6 }), 0.8, counterY + 0.15, front - 0.1);
      add(new THREE.SphereGeometry(0.22, 10, 8), pm, 0.8, counterY + 0.32, front - 0.1).scale.y = 0.5;
      return;
    }
    case 'bells': {
      const gold = std(0xf2c14e, { metalness: 0.85, roughness: 0.25 }), strap = std(0xb51f22);
      for (const x of xs(6)) { add(new THREE.BoxGeometry(0.04, 0.6, 0.01), strap, x, 1.85, SD / 2 - 0.12); for (let k = 0; k < 4; k++) add(new THREE.SphereGeometry(0.035, 8, 6), gold, x, 1.65 + k * 0.13, SD / 2 - 0.1); }
      for (const x of xs(8)) add(new THREE.SphereGeometry(0.05, 8, 6), gold, x, counterY + 0.05, front);
      shelves((x, y, z) => add(new THREE.ConeGeometry(0.07, 0.12, 10, 1, true), gold, x, y + 0.06, z), 8);
      return;
    }
    case 'musicbox': {
      for (const x of xs(5)) { add(new THREE.BoxGeometry(0.22, 0.12, 0.16), std(pick([0x7a2a1a, 0x2a4a6a, 0x2e5d3a])), x, counterY + 0.06, front); add(new THREE.BoxGeometry(0.22, 0.02, 0.16), std(0xf2c14e, { metalness: 0.8 }), x, counterY + 0.13, front); add(new THREE.ConeGeometry(0.025, 0.06, 8), std(0xff9ad0), x, counterY + 0.17, front); }
      shelves((x, y, z) => add(new THREE.BoxGeometry(0.18, 0.1, 0.14), std(pick([0x7a2a1a, 0x2a4a6a, 0x5a2a5a])), x, y + 0.05, z), 6);
      return;
    }
    case 'teddy': {
      const fur = [0xa0703a, 0x7a5232, 0xd8b080, 0xffffff];
      const bear = (x, y, z, s) => { const c = std(pick(fur), { roughness: 1 }); add(new THREE.SphereGeometry(0.09 * s, 8, 6), c, x, y + 0.09 * s, z); add(new THREE.SphereGeometry(0.07 * s, 8, 6), c, x, y + 0.22 * s, z); for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.025 * s, 6, 4), c, x + sx * 0.05 * s, y + 0.28 * s, z); add(new THREE.BoxGeometry(0.08 * s, 0.025 * s, 0.02 * s), std(0xb51f22), x, y + 0.16 * s, z + 0.06 * s); };
      for (const x of xs(5)) bear(x, counterY, front, 1.2);
      shelves((x, y, z) => bear(x, y, z, 0.9), 6);
      return;
    }
    case 'sparkler': {
      for (const x of xs(5)) { add(new THREE.CylinderGeometry(0.07, 0.07, 0.25, 10), std(pick([0x2f6fd0, 0xc0392b, 0xf2c14e])), x, counterY + 0.125, front); for (let k = 0; k < 6; k++) add(new THREE.CylinderGeometry(0.004, 0.004, 0.35, 3), std(0x777777, { metalness: 0.6 }), x + (R() - 0.5) * 0.08, counterY + 0.35, front + (R() - 0.5) * 0.08); }
      for (const x of xs(4)) add(new THREE.SphereGeometry(0.03, 6, 4), glow(0xfff2b0, 3), x, 2.0, SD / 2 - 0.12);
      return;
    }
    case 'marsh': {
      const brazier2 = add(new THREE.CylinderGeometry(0.3, 0.22, 0.2, 10), std(0x2c2f38, { metalness: 0.6 }), -0.8, counterY + 0.1, front - 0.15);
      add(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 10), glow(0xff5a1a, 1.8), -0.8, counterY + 0.2, front - 0.15);
      for (let i = 0; i < 12; i++) add(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 8), std(R() < 0.5 ? 0xf6efe0 : 0xc8904a), 0.1 + (i % 6) * 0.15, counterY + 0.02, front - 0.05 + Math.floor(i / 6) * 0.12);
      shelves((x, y, z) => add(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 8), std(0xf6efe0), x, y + 0.08, z), 7);
      void brazier2; return;
    }
    case 'wreath': {
      for (const x of xs(4)) { const wr = add(new THREE.TorusGeometry(0.17, 0.06, 6, 14), m.pine, x, 1.85, SD / 2 - 0.12); void wr; add(new THREE.BoxGeometry(0.1, 0.06, 0.03), std(0xb51f22), x, 1.68, SD / 2 - 0.08); }
      for (const x of xs(6)) add(new THREE.SphereGeometry(0.07, 6, 5), std(0x5a8a3a), x, counterY + 0.06, front);
      shelves((x, y, z) => add(new THREE.TorusGeometry(0.1, 0.035, 5, 10), m.pine, x, y + 0.12, z), 6);
      return;
    }
    case 'trees': {
      for (const x of xs(4)) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 7), m.pine); t.position.set(x, counterY + 0.4, front - 0.05); g.add(t); }
      for (const x of [-1.1, 1.1]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.4, 7), m.pine); t.position.set(x, 0.85, SD / 2 + 0.55); g.add(t); }
      return;
    }
    case 'cheese': {
      for (const x of xs(4)) { add(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12), std(0xf2c14e), x, counterY + 0.07, front); }
      shelves((x, y, z) => add(new THREE.SphereGeometry(0.11, 8, 6), std(0x8a5a2a), x, y + 0.06, z).scale.set(1.4, 0.7, 1), 6);
      return;
    }
  }
}

function stall(w, info, x, z, rotY, lightsOut) {
  const m = w.m, g = new THREE.Group();
  const wood = w.mk.plank, woodDark = w.mk.plankDark;
  const box = (sx, sy, sz, mat, px, py, pz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); o.position.set(px, py, pz); g.add(o); return o; };
  box(SW, 0.15, SD, woodDark, 0, 0.075, 0);                                   // floor
  box(SW, WALL_H, 0.1, wood, 0, WALL_H / 2, -SD / 2 + 0.05);                   // back wall
  for (const s of [-1, 1]) box(0.1, WALL_H, SD, wood, s * (SW / 2 - 0.05), WALL_H / 2, 0);
  box(SW, 1.05, 0.12, wood, 0, 0.525, SD / 2 - 0.1);                           // counter front
  box(SW + 0.1, 0.07, 0.55, woodDark, 0, 1.06, SD / 2 - 0.22);                // counter top
  box(SW, 0.3, 0.1, woodDark, 0, WALL_H - 0.15, SD / 2 - 0.05);                // header beam
  for (const y of [1.3, 1.75]) box(SW - 0.3, 0.05, 0.35, woodDark, 0, y, -SD / 2 + 0.25);   // shelves
  const gab = new THREE.Mesh(gableGeo(SW, 0.95, 0.1), wood); gab.position.set(0, WALL_H, SD / 2 - 0.05); g.add(gab);
  const gab2 = gab.clone(); gab2.position.z = -SD / 2 + 0.05; g.add(gab2);
  // roof: ridge runs front to back, so the gable (with the sign) faces the customer
  const rg = new THREE.Group(); g.add(rg);
  const eaveY = WALL_H - 0.95 * 0.3 / (SW / 2);
  roof(rg, SW / 2 + 0.3, 0.95 * (SW / 2 + 0.3) / (SW / 2), SD + 0.7, eaveY, woodDark, m.snow);
  // sign on the front gable
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(SW * 0.62, 0.42), new THREE.MeshStandardMaterial((() => { const t = signTex(info.name, info.sign); return { map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45 }; })()));
  sign.position.set(0, WALL_H + 0.36, SD / 2 + 0.01); g.add(sign);
  // warm light strip under the header, and a little holly/wreath
  const strip = box(SW - 0.3, 0.04, 0.04, w.mk.warmGlow, 0, WALL_H - 0.32, SD / 2 - 0.18); strip.castShadow = false;
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.06, 6, 12), m.pine); wreath.position.set(0, WALL_H + 0.78, SD / 2 + 0.03); g.add(wreath);
  const wreath2 = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 6, 14), m.pine); wreath2.position.set(0, WALL_H + 0.25, -SD / 2 - 0.04); g.add(wreath2);
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.05), m.red); bow.position.set(0, WALL_H - 0.02, -SD / 2 - 0.12); g.add(bow);
  goods(info.kind, m, g);
  shadowAll(g, true, true);
  strip.castShadow = false;
  w.add(g, x, 0, z, rotY);
  // stall keeper behind the counter
  const fwd = new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY));                    // the way the stall faces (customer side)
  const right = new THREE.Vector3(Math.cos(rotY), 0, -Math.sin(rotY));
  const at = (dx, dz) => new THREE.Vector3(x, 0, z).addScaledVector(right, dx).addScaledVector(fwd, dz);
  // collision: the whole stall up to the counter front (x/z swapped when turned 90 degrees)
  const turned = Math.abs(Math.sin(rotY)) > 0.5;
  const bx = turned ? SD : SW, bz = turned ? SW : SD;
  const b = { min: new THREE.Vector3(x - bx / 2, 0, z - bz / 2), max: new THREE.Vector3(x + bx / 2, 3.3, z + bz / 2), move: true, stall: info };
  w.boxes.push(b);
  // fairy lights along the front edge of the roof (an upside-down V)
  const eave = SD / 2 + 0.38;
  const p0 = at(-SW / 2 - 0.3, eave), p1 = at(0, eave), p2 = at(SW / 2 + 0.3, eave);
  w.fairy([[p0.x, eaveY - 0.05, p0.z], [p1.x, WALL_H + 1.0, p1.z], [p2.x, eaveY - 0.05, p2.z]], { spacing: 0.22, sag: 0, size: 0.045 });
  const q0 = at(-SW / 2 - 0.3, -eave), q1 = at(0, -eave), q2 = at(SW / 2 + 0.3, -eave);   // and round the back
  w.fairy([[q0.x, eaveY - 0.05, q0.z], [q1.x, WALL_H + 1.0, q1.z], [q2.x, eaveY - 0.05, q2.z]], { spacing: 0.3, sag: 0, size: 0.045 });
  lightsOut.push(at(0, SD / 2 + 0.2).setY(2.0));
  return { info, pos: new THREE.Vector3(x, 0, z), fwd, right, at, keeperPos: at(0, -0.25), front: at(0, SD / 2 + 1.0), box: b, rotY };
}

// ---------- big pieces ----------
function christmasTree(w) {
  const m = w.m, H = 13;
  const tree = makePineTree(m, H, 5); tree.position.set(0, -0.2, 0); w.scene.add(tree);
  w.cyl(0, 0, 4.9, 0, 3);                 // the fence, presents and lowest branches keep people out
  w.cyl(0, 0, 3.0, 3, 12.5, false);        // branches (for looking at the tree)
  // baubles all over (instanced)
  const cols = [0xd8232a, 0xf2c14e, 0x2f6fd0, 0xc0c8d8, 0x8e44ad, 0xe67e22];
  const n = 150, inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.6 }), n);
  const mt = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const y = 1.4 + R() * 9.6, a = R() * Math.PI * 2, r = treeR(y) + 0.05;
    mt.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r); inst.setMatrixAt(i, mt); inst.setColorAt(i, col.setHex(pick(cols)));
  }
  w.scene.add(inst);
  // spiral of fairy lights
  const pts = [];
  for (let t = 0; t <= 1; t += 0.006) { const y = 1.4 + t * 9.8, a = t * Math.PI * 2 * 7, r = treeR(y) + 0.12; pts.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  w.fairy(pts, { spacing: 0.32, sag: 0, size: 0.07 });
  // star on top
  const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = i % 2 ? 0.32 : 0.8; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xffe27a, emissive: 0xffc83a, emissiveIntensity: 2.2 }));
  star.geometry.translate(0, 0, -0.09); star.position.set(0, 12.75, 0); w.scene.add(star);
  w.spin.push({ obj: star, speed: 0.4 }); star.userData.dynamic = true;
  const glowL = new THREE.PointLight(0xffd08a, 30, 16, 1.6); glowL.position.set(0, 5, 0); w.scene.add(glowL);
  // presents round the base
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + R() * 0.2, r = 3.9 + R() * 0.4, sz = 0.4 + R() * 0.4;
    const box = new THREE.Mesh(new THREE.BoxGeometry(sz, sz * (0.6 + R() * 0.5), sz), smat(pick([0xc0392b, 0x2e8b57, 0x2f6fd0, 0xf2c14e, 0xffffff, 0x8e44ad]), { roughness: 0.6 }));
    box.position.set(Math.cos(a) * r, box.geometry.parameters.height / 2, Math.sin(a) * r); box.rotation.y = R() * 3;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(sz * 1.02, box.geometry.parameters.height * 1.02, 0.07), smat(pick([0xf2c14e, 0xffffff, 0xd8232a])));
    box.add(rib); shadowAll(box); w.scene.add(box);
  }
  // low fence ring with snow on top
  const fence = new THREE.Mesh(new THREE.TorusGeometry(4.75, 0.09, 6, 48), w.mk.plankDark); fence.rotation.x = Math.PI / 2; fence.position.y = 0.55; w.scene.add(fence);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.65, 0.12), w.mk.plankDark); post.position.set(Math.cos(a) * 4.75, 0.32, Math.sin(a) * 4.75); w.scene.add(post); }
  w.tree = { x: 0, z: 0, H, treeR };
  w.ornamentMesh = new THREE.Group(); w.scene.add(w.ornamentMesh);
}
// Radius of the big tree's branches at height y: the outside of makePineTree(13, 5)'s three cones (tree sunk 0.2 m).
export function treeR(y) {
  let r = 0.15;
  for (let i = 0; i < 3; i++) {
    const y0 = 0.9 + i * 13 * 0.22, hh = 13 * 0.42, R0 = 5 * (1 - i * 0.27);
    if (y >= y0 && y <= y0 + hh) r = Math.max(r, R0 * (1 - (y - y0) / hh));
  }
  return r;
}

function carousel(w, cx, cz) {
  const m = w.m, g = new THREE.Group(); g.position.set(cx, 0, cz); w.scene.add(g);
  const std = (c, o = {}) => smat(c, { roughness: 0.6, ...o });
  const gold = m.gold, Rr = 4.2;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(Rr + 0.3, Rr + 0.4, 0.35, 32), std(0x7a1f17)); base.position.y = 0.17; g.add(base);
  const rot = new THREE.Group(); rot.userData.dynamic = true; g.add(rot);
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(Rr, Rr, 0.1, 32), w.mk.plankDark); floor.position.y = 0.4; rot.add(floor);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 4.2, 16), std(0xf3e5b5)); pole.position.y = 2.4; rot.add(pole);
  const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.2, 16), std(0xe9c46a, { emissive: 0x6a4a10, emissiveIntensity: 0.8, metalness: 0.6 })); mirror.position.y = 3.4; rot.add(mirror);
  const canopyMat = new THREE.MeshStandardMaterial({ map: stripeTex('#c8262b', '#f4efe4', 16), roughness: 0.7, side: THREE.DoubleSide });
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(Rr + 0.6, 1.8, 32, 1, true), canopyMat); canopy.position.y = 5.4; rot.add(canopy);
  const valance = new THREE.Mesh(new THREE.CylinderGeometry(Rr + 0.6, Rr + 0.6, 0.55, 32, 1, true), canopyMat); valance.position.y = 4.25; rot.add(valance);
  const snowcap = new THREE.Mesh(new THREE.ConeGeometry(Rr * 0.75, 1.15, 32), m.snow); snowcap.position.y = 5.95; rot.add(snowcap);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), gold); top.position.y = 6.6; rot.add(top);
  // ring of bulbs round the valance
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), 48);
  const mt = new THREE.Matrix4();
  for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; mt.makeTranslation(Math.cos(a) * (Rr + 0.62), 4.0, Math.sin(a) * (Rr + 0.62)); bulbs.setMatrixAt(i, mt); }
  rot.add(bulbs);
  // horses on brass poles: rideable seats
  const seats = [];
  const horseCols = [0xffffff, 0x3b2a22, 0xc9a26a, 0x9aa3b8, 0xffffff, 0xc9a26a, 0x3b2a22, 0xe8e2d4];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, r = Rr - 0.9;
    const holder = new THREE.Group(); holder.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); holder.rotation.y = -a; rot.add(holder);
    const brass = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.8, 6), gold); brass.position.y = 2.3; holder.add(brass);
    const horse = new THREE.Group(); holder.add(horse);
    const hm = std(horseCols[i]), saddle = std(pick([0xc0392b, 0x2f6fd0, 0x2e8b57, 0x8e44ad]));
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 1.0), hm); body.position.y = 0; horse.add(body);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.25), hm); neck.position.set(0, 0.3, -0.48); neck.rotation.x = 0.5; horse.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.42), hm); head.position.set(0, 0.52, -0.68); horse.add(head);
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.16), saddle); mane.position.set(0, 0.42, -0.38); mane.rotation.x = 0.5; horse.add(mane);
    for (const [lx, lz, rx] of [[-0.1, -0.38, -0.7], [0.1, -0.38, -0.5], [-0.1, 0.38, 0.6], [0.1, 0.38, 0.4]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), hm); leg.position.set(lx, -0.38, lz); leg.rotation.x = rx; horse.add(leg); }
    const sad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.4), saddle); sad.position.set(0, 0.21, 0.05); horse.add(sad);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.35, 0.06), saddle); tail.position.set(0, 0.05, 0.55); tail.rotation.x = -0.5; horse.add(tail);
    horse.position.y = 1.3;                    // the holder's -z points the way the carousel turns: heads lead
    seats.push({ holder, horse, phase: i * 0.8, a, rider: null });
  }
  shadowAll(g, true, true); bulbs.castShadow = false;
  const light = new THREE.PointLight(0xffd9a0, 25, 12, 1.6); light.position.set(cx, 3.6, cz); w.scene.add(light);
  w.cyl(cx, cz, Rr + 0.4, 0, 6);
  w.carousel = { x: cx, z: cz, R: Rr, rot, seats, angle: 0, speed: 0.45 };
}

function sleigh(w, cx, cz, rotY) {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xb51f22, roughness: 0.45 }), gold = w.m.gold;
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 3.0), red); body.position.y = 0.85; g.add(body);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 0.25), red); back.position.set(0, 1.55, 1.3); back.rotation.x = -0.25; g.add(back);
  const front = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.8, 12, 1, false, 0, Math.PI), red); front.rotation.z = Math.PI / 2; front.position.set(0, 1.0, -1.5); g.add(front);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 1.0), new THREE.MeshStandardMaterial({ color: 0x2e5d3a })); seat.position.set(0, 1.3, 0.7); g.add(seat);
  for (const s of [-1, 1]) {
    const run = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3.6), gold); run.position.set(s * 0.8, 0.1, 0); g.add(run);
    const curl = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.04, 6, 12, Math.PI), gold); curl.position.set(s * 0.8, 0.45, -1.8); curl.rotation.y = Math.PI / 2; g.add(curl);
    for (const z of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), gold); st.position.set(s * 0.8, 0.35, z); g.add(st); }
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 3.0), gold); trim.position.set(s * 0.92, 1.25, 0); g.add(trim);
  }
  // a pile of presents in the back
  for (let i = 0; i < 9; i++) {
    const sz = 0.3 + R() * 0.3, b = new THREE.Mesh(new THREE.BoxGeometry(sz, sz, sz), new THREE.MeshStandardMaterial({ color: pick([0x2e8b57, 0x2f6fd0, 0xf2c14e, 0xffffff, 0x8e44ad]) }));
    b.position.set((R() - 0.5) * 1.2, 1.35 + sz / 2 + (i > 5 ? 0.35 : 0), -0.6 + (R() - 0.5) * 1.1); b.rotation.y = R(); g.add(b);
  }
  // a sack
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 1 })); sack.scale.set(1, 1.3, 1); sack.position.set(0.4, 1.8, -0.3); g.add(sack);
  shadowAll(g);
  w.add(g, cx, 0, cz, rotY);
  // two reindeer in front
  for (const s of [-1, 1]) {
    const d = reindeer(w); const off = new THREE.Vector3(s * 0.7, 0, -3.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    w.add(d, cx + off.x, 0, cz + off.z, rotY); w.cyl(cx + off.x, cz + off.z, 0.6, 0, 2);
  }
  w.box(cx, 0, cz, Math.abs(Math.sin(rotY)) > 0.5 ? 3.6 : 1.9, 1.3, Math.abs(Math.sin(rotY)) > 0.5 ? 1.9 : 3.6, null);
  const seatPos = new THREE.Vector3(0, 1.38, 0.7).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(new THREE.Vector3(cx, 0, cz));
  w.sleigh = { x: cx, z: cz, seat: seatPos, yaw: rotY };
}
function reindeer(w) {
  const g = new THREE.Group(), fur = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x3b2a1a });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 1.3), fur); body.position.y = 1.15; g.add(body);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.6, 0.3), fur); neck.position.set(0, 1.55, -0.6); neck.rotation.x = 0.4; g.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.5), fur); head.position.set(0, 1.85, -0.85); g.add(head);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshStandardMaterial({ color: 0xd8232a, emissive: 0xd8232a, emissiveIntensity: 1.2 })); nose.position.set(0, 1.83, -1.11); g.add(nose);
  for (const s of [-1, 1]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 4), dark); ant.position.set(s * 0.12, 2.15, -0.75); ant.rotation.z = s * 0.5; g.add(ant);
    const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.25, 4), dark); tine.position.set(s * 0.25, 2.3, -0.85); tine.rotation.x = 0.6; g.add(tine);
    for (const z of [-0.5, 0.5]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), fur); leg.position.set(s * 0.17, 0.45, z); g.add(leg); }
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 6, 12), new THREE.MeshStandardMaterial({ color: 0xc0392b })); collar.position.set(0, 1.45, -0.62); collar.rotation.x = 1.1; g.add(collar);
  return shadowAll(g);
}

function brazier(w, x, z) {
  const g = new THREE.Group();
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 0.45, 10), w.m.metal); bowl.position.y = 0.85; g.add(bowl);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 5), w.m.metal); leg.position.set(Math.cos(a) * 0.35, 0.42, Math.sin(a) * 0.35); leg.rotation.z = Math.cos(a) * 0.3; leg.rotation.x = -Math.sin(a) * 0.3; g.add(leg); }
  // a rim, a bed of glowing embers, crossed logs charred at the ends, then layered flames (red-orange outside, yellow, a white-hot core)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 6, 14), w.m.metal); rim.rotation.x = Math.PI / 2; rim.position.y = 1.07; g.add(rim);
  const emberMat = new THREE.MeshStandardMaterial({ color: 0xff5a1a, emissive: 0xff3a08, emissiveIntensity: 2 });
  const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 10), emberMat); coals.position.y = 1.05; coals.userData.dynamic = true; g.add(coals);
  for (let i = 0; i < 14; i++) { const c = new THREE.Mesh(new THREE.DodecahedronGeometry(0.05 + R() * 0.04), R() < 0.5 ? emberMat : smat(0x2a1a14)); const a = R() * 6.28, d = R() * 0.42; c.position.set(Math.cos(a) * d, 1.1, Math.sin(a) * d); g.add(c); }
  const logM = smat(0x4a2e1a, { roughness: 1 }), charM = smat(0x1a1210, { roughness: 1 });
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI + 0.3, lg = new THREE.Group(); lg.position.y = 1.16 + (i % 2) * 0.07; lg.rotation.y = a; g.add(lg);
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.85, 7), logM); log.rotation.z = Math.PI / 2; lg.add(log);
    for (const sx of [-1, 1]) { const end = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.1, 7), charM); end.rotation.z = Math.PI / 2; end.position.x = sx * 0.4; lg.add(end); }
  }
  const flames = [];
  const fm = (c, add) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: add ? 0.8 : 0.92, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false });
  const layers = [[7, 0.17, 0.62, 0.32, 0xe8501a, false], [6, 0.13, 0.5, 0.22, 0xff8a1a, false], [4, 0.09, 0.38, 0.12, 0xffd040, true], [2, 0.06, 0.26, 0.04, 0xfff2c0, true]];
  for (const [n, r, h, spread, col, add] of layers) for (let i = 0; i < n; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(r * (0.8 + R() * 0.4), h * (0.85 + R() * 0.3), 7), fm(col, add));
    const a = R() * 6.28, d = R() * spread; f.position.set(Math.cos(a) * d, 1.2 + h * 0.45, Math.sin(a) * d);
    f.userData = { dynamic: true, s: 1, x: f.position.x }; g.add(f); flames.push(f);
  }
  shadowAll(g, true, false); flames.forEach(f => f.castShadow = false);
  w.add(g, x, 0, z);
  const l = new THREE.PointLight(0xff8a3a, 14, 8, 1.7); l.position.set(x, 1.6, z); w.scene.add(l);
  w.cyl(x, z, 0.6, 0, 1.5);
  w.fires.push({ x, z, flames, light: l, embers: coals });
}

function bench(w, x, z, rotY) {
  const g = new THREE.Group(), wd = w.mk.plank;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.45), wd); seat.position.y = 0.45; g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 0.06), wd); back.position.set(0, 0.75, 0.22); back.rotation.x = -0.15; g.add(back);
  const snow = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.38), w.m.snow); snow.position.y = 0.51; g.add(snow);
  for (const s of [-0.8, 0.8]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.45), w.m.metal); leg.position.set(s, 0.22, 0); g.add(leg); }
  shadowAll(g); w.add(g, x, 0, z, rotY);
  (w.benches ||= []).push({ x, z, yaw: rotY });         // you sit facing the bench's -z (its front)
  const turned = Math.abs(Math.sin(rotY)) > 0.5;
  w.box(x, 0, z, turned ? 0.5 : 1.85, 0.55, turned ? 1.85 : 0.5, null);
}

function lamp(w, x, z, withLight) {
  w.add(makeLampPost(w.m), x, 0, z, Math.atan2(-x, -z)); w.cyl(x, z, 0.14, 0, 3.8);
  if (withLight) { const l = new THREE.PointLight(0xffd8a0, 10, 9, 1.7); l.position.set(x, 3.2, z); w.scene.add(l); }
}

// Town houses with stepped/pointed gables facing the square, along one side.
// side: 'n' | 's' | 'e' | 'w'; skip = [a0, a1] range left open (the church).
// Uses its own seeded random numbers so the houses (and their front doors, the Scavenger Hunt homes) are the same for everyone.
function houseRow(w, side, skip = null) {
  const R = w.houseRng, pick = a => a[Math.floor(R() * a.length)];
  const PAL = ['#d8a35a', '#c86a4a', '#e8dcc0', '#7fa7a0', '#b5525a', '#e3c27a', '#8a9ac8', '#d98c5f', '#f0e6d2', '#9c6b8e'];
  const E = HALF + 1.2;                       // facade line
  let a = -HALF - 10;
  while (a < HALF + 10) {
    if (skip && a >= skip[0] && a < skip[1]) { a = skip[1]; continue; }
    let wdt = 5.5 + R() * 3; const h = 8 + R() * 5, depth = 9;
    if (skip && a < skip[0] && a + wdt > skip[0]) wdt = Math.max(2.5, skip[0] - a);   // end the row at the church
    const mid = a + wdt / 2, colour = pick(PAL);
    const cols = Math.max(2, Math.round(wdt / 1.9)), rows = Math.max(2, Math.round(h / 2.9));
    const { map, emissiveMap } = facadeTex(colour, cols, rows, Math.floor(cols / 2));
    const frontMat = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffc070, emissiveIntensity: 1.1, roughness: 0.9 });
    const plain = smat(0x6a6070, { roughness: 0.9 });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(wdt, h, depth), [plain, plain, plain, plain, frontMat, plain]);   // +z face = front
    body.position.set(0, h / 2, -depth / 2); g.add(body);
    const gh = wdt * (0.45 + R() * 0.25);
    const gm = smat(colour, { roughness: 0.9 });
    const gable = new THREE.Mesh(gableGeo(wdt, gh, depth), gm); gable.position.set(0, h, -depth / 2); g.add(gable);
    const roofMat = smat(pick([0x5a2a24, 0x3a3f4a, 0x4a2e22]), { roughness: 0.8 });
    const rg = new THREE.Group(); rg.rotation.y = 0; rg.position.z = -depth / 2; g.add(rg);
    roof(rg, wdt / 2 + 0.25, gh * (wdt / 2 + 0.25) / (wdt / 2), depth + 0.4, h - gh * 0.25 / (wdt / 2) * 1, roofMat, w.m.snow, 0.16);
    // little round attic window in the gable
    const aw = new THREE.Mesh(new THREE.CircleGeometry(0.35, 12), R() < 0.6 ? w.mk.winGlow : w.mk.winDark); aw.position.set(0, h + gh * 0.35, 0.02); g.add(aw);
    // snow on the window ledges is in the texture; a snow drift along the foot of the wall
    const drift = new THREE.Mesh(new THREE.BoxGeometry(wdt, 0.25, 0.5), w.m.snow); drift.position.set(0, 0.12, 0.25); g.add(drift);
    shadowAll(g, false, true);
    let x, z, ry;
    if (side === 'n') { x = mid; z = -E; ry = 0; }
    else if (side === 's') { x = -mid; z = E; ry = Math.PI; }
    else if (side === 'w') { x = -E; z = -mid; ry = Math.PI / 2; }
    else { x = E; z = mid; ry = -Math.PI / 2; }
    w.add(g, x, 0, z, ry);
    // the front door: middle column of the bottom row of the facade texture (front face at local z = 0)
    const dc = Math.floor(cols / 2), lx = ((dc * 32 + 16) / (32 * cols) - 0.5) * wdt;
    w.doors.push({ x: x + lx * Math.cos(ry), z: z - lx * Math.sin(ry), ry, side, colour });
    a += wdt;
  }
}

function sky(scene) {
  // blue-hour sky: deep blue overhead fading to a violet-rose glow on the horizon
  const geo = new THREE.SphereGeometry(450, 24, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x0b1430) }, mid: { value: new THREE.Color(0x26305e) }, horizon: { value: new THREE.Color(0x6a4e78) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y, 0.0, 1.0); vec3 c = h < 0.18 ? mix(horizon, mid, h / 0.18) : mix(mid, top, pow((h - 0.18) / 0.82, 0.7)); gl_FragColor = vec4(c, 1.0); }',
  });
  const s = new THREE.Mesh(geo, mat); s.renderOrder = -1; scene.add(s);
  // stars
  const n = 700, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, e = 0.15 + R() * 1.3, r = 420; pos[i * 3] = Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xfff6e0, size: 1.6, sizeAttenuation: false, fog: false })));
  // moon
  const moon = new THREE.Mesh(new THREE.CircleGeometry(14, 24), new THREE.MeshBasicMaterial({ color: 0xfff4d8, fog: false }));
  moon.position.set(-160, 190, -300); moon.lookAt(0, 0, 0); scene.add(moon);
  scene.fog = new THREE.Fog(0x2a2a4a, 45, 150);
  scene.background = new THREE.Color(0x26305e);
  const hemi = new THREE.HemisphereLight(0x7f8fc8, 0x2a2238, 0.9); scene.add(hemi); scene.userData.hemi = hemi;
  const moonL = new THREE.DirectionalLight(0xb8c8ff, 0.9);
  moonL.position.set(-30, 50, -40); moonL.castShadow = true; moonL.shadow.mapSize.set(2048, 2048); scene.userData.moon = moonL;
  const c = moonL.shadow.camera; c.left = -58; c.right = 58; c.top = 58; c.bottom = -58; c.near = 1; c.far = 160;
  moonL.shadow.bias = -0.0006; moonL.shadow.normalBias = 0.03;
  scene.add(moonL);
}

// Points NPCs like to go to and spots for the player.
export function buildMarket(w) {
  const m = w.m;
  w.mk = {
    plank: new THREE.MeshStandardMaterial({ map: plankTex([122, 78, 44]), roughness: 0.85 }),
    plankDark: new THREE.MeshStandardMaterial({ map: plankTex([84, 52, 30], false), roughness: 0.85 }),
    warmGlow: new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffc060, emissiveIntensity: 2.2 }),
    winGlow: new THREE.MeshStandardMaterial({ color: 0xffd890, emissive: 0xffb347, emissiveIntensity: 1.4 }),
    winDark: new THREE.MeshStandardMaterial({ color: 0x26304a }),
  };
  w.spin = []; w.fires = []; w.links = [];
  w.half = 1e4;               // no hard clamp: the walls keep you in (the church and the nativity lie outside the square)
  sky(w.scene);
  const cob = new THREE.MeshStandardMaterial({ map: cobbleTex(), roughness: 0.9 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), cob); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; w.scene.add(ground);
  // snow banks along the house fronts + invisible walls
  const NW = HALF + 2, door = 2.8;     // the north edge stays open at the church tower door
  for (const [x, z, sx, sz] of [[-(door + NW) / 2, -HALF - 1, NW - door, 2], [(door + NW) / 2, -HALF - 1, NW - door, 2], [0, HALF + 1, HALF * 2 + 4, 2], [-HALF - 1, 0, 2, HALF * 2 + 4], [HALF + 1, 0, 2, HALF * 2 + 4]]) w.box(x, 0, z, sx, 8, sz, null);

  // the stalls: 4 rows of 4 round the tree, each row has a wide gap in the middle and the corners are open
  const stalls = [], lights = [];
  const order = [...STALLS];
  const rowXs = [-9.8, -6.2, 6.2, 9.8], D = 14;
  let k = 0;
  for (const [side, rot] of [['n', 0], ['s', Math.PI], ['w', Math.PI / 2], ['e', -Math.PI / 2]]) {
    for (const a of rowXs) {
      const info = order[k++];
      let x, z;
      if (side === 'n') { x = a; z = -D; } else if (side === 's') { x = -a; z = D; } else if (side === 'w') { x = -D; z = -a; } else { x = D; z = a; }
      stalls.push(stall(w, info, x, z, rot, lights));
    }
  }
  // the outer rows: five stalls down each of the west and east sides, facing in
  for (const [sx, rot] of [[-1, Math.PI / 2], [1, -Math.PI / 2]]) for (const zz of [-24, -12, 0, 12, 24]) {
    const info = order[k++]; if (!info) break;
    stalls.push(stall(w, info, sx * 38, sx > 0 ? -zz : zz, rot, []));
  }
  for (const sx of [-1, 1]) for (const zz of [-18, 0, 18]) { const l = new THREE.PointLight(0xffc880, 12, 11, 1.6); l.position.set(sx * 36.4, 2.2, zz); w.scene.add(l); }
  // one warm light for each pair of neighbouring stalls (keeps the light count down)
  for (let i = 0; i < lights.length; i += 2) {
    const p = lights[i + 1] ? lights[i].clone().add(lights[i + 1]).multiplyScalar(0.5) : lights[i].clone();
    const l = new THREE.PointLight(0xffc880, 12, 9, 1.6); l.position.copy(p); w.scene.add(l);
  }
  christmasTree(w);
  // strings of lights from the top of the tree out to the stall roofs
  const wireM = new THREE.LineBasicMaterial({ color: 0x1a1a22 });
  for (const s of stalls.slice(0, 16).filter((_, i) => i % 4 === 1 || i % 4 === 2)) {      // the stalls either side of each row's gap
    const top = new THREE.Vector3(0, 10.4, 0), end = s.at(0, 2.3 / 2 + 0.3).setY(3.3), pts = [];
    for (let k = 0; k <= 24; k++) { const t = k / 24, q = top.clone().lerp(end, t); q.y -= Math.sin(t * Math.PI) * 1.6; pts.push(q); }
    w.fairy(pts.map(q => [q.x, q.y, q.z]), { spacing: 0.3, sag: 0, size: 0.06 });
    w.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireM));
  }
  carousel(w, 24.5, 0);
  sleigh(w, -24, 0, Math.PI / 2);
  for (const [x, z] of [[-22, 22], [22, -22], [22, 22], [-22, -22]]) brazier(w, x, z);
  // benches round the braziers and along the outer walk
  for (const [x, z] of [[-22, 22], [22, -22], [22, 22], [-22, -22]]) {
    const sx = Math.sign(x), sz = Math.sign(z);
    bench(w, x + sx * 2.6, z, sx * Math.PI / 2); bench(w, x, z + sz * 2.6, sz > 0 ? 0 : Math.PI);
  }
  // lamp posts round the outer walk (every other one lights the snow around it)
  let li = 0;
  for (const a of [-27, -9, 9, 27]) for (const [x, z] of [[a, -19.5], [a, 19.5], [-19.5, a], [19.5, a]]) lamp(w, x, z, (li++ % 4) === 0);
  // snowmen
  w.add(makeSnowman(m), -6, 0, 24, Math.PI); w.cyl(-6, 24, 0.6, 0, 2.6);
  w.add(makeSnowman(m), 28, 0, -27, -Math.PI / 4); w.cyl(28, -27, 0.6, 0, 2.6);
  // little fir trees in tubs along the house fronts
  for (const [x, z] of [[-29, -29], [29, 29], [-29, 29], [10, -30], [-12, 30], [30, -12], [-30, 12]]) {
    const t = makePineTree(m, 3.2, 1.2); w.add(t, x, 0, z, R() * 6); w.cyl(x, z, 0.6, 0, 2);
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 0.6, 10), w.mk.plank); tub.position.set(x, 0.3, z); w.scene.add(tub);
  }
  w.doors = [];
  { let a = 12345; w.houseRng = () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; }
  houseRow(w, 'n', [-14.2, 14.2]); houseRow(w, 's'); houseRow(w, 'w'); houseRow(w, 'e');
  church(w);
  nativity(w);
  rink(w, 0, 37, 11, 6);
  cottage(w, -41, 36, Math.PI / 2);
  sledSign(w, 41, 38, -Math.PI / 2);

  // carol singers in front of the church
  w.singersAt = new THREE.Vector3(0, 0, -36);
  const sl = new THREE.PointLight(0xffd0a0, 12, 9, 1.6); sl.position.set(0, 3, -33); w.scene.add(sl);
  // more little fir trees in tubs and benches along the outer walk
  for (const [x, z] of [[-16, -29.5], [16, -29.5], [-22, 29.5], [4, 29.5], [20, 29.5], [-29.5, -20], [-29.5, 22], [29.5, 18], [29.5, -20]]) {
    const t = makePineTree(m, 3, 1.1); w.add(t, x, 0, z, R() * 6); w.cyl(x, z, 0.6, 0, 2);
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 0.6, 10), w.mk.plank); tub.position.set(x, 0.3, z); w.scene.add(tub);
    w.fairy(Array.from({ length: 30 }, (_, k) => { const tt = k / 29, a = tt * Math.PI * 7, y = 1.3 + tt * 2.4, r = 1.15 * (1 - tt) + 0.1; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; }), { spacing: 0.25, sag: 0, size: 0.04 });
  }
  for (const [x, z, r] of [[-8, 29.8, Math.PI], [12, 29.8, Math.PI], [-29.8, -5, -Math.PI / 2], [29.8, -10, Math.PI / 2], [-12, -29.8, 0]]) bench(w, x, z, r + Math.PI);

  mergeStatic(w.scene);
  return { stalls };
}
