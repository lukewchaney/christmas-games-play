// Tree Decorating: the decorations. Each kind has a label (written on its box), a type, and a model maker.
//   type 'hang'    hangs on a branch where you click (baubles, candy canes, gingerbread, bells, snowflakes, bows, pinecones)
//   type 'string'  click, click, click: a string runs from point to point round the tree (lights, garland, tinsel, beads)
//   type 'top'     always goes on the very top (the star)
//   type 'floor'   goes on the floor round the tree (presents)
import * as THREE from 'three';

const mats = new Map();
export const mat = (c, o = {}) => { const k = c + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, ...o })); return mats.get(k); };
const glowM = c => mat(c, { emissive: c, emissiveIntensity: 1.6 });
const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; };

export const KINDS = {
  red: { label: 'Red Baubles', type: 'hang', box: 0xb51f22 },
  gold: { label: 'Gold Baubles', type: 'hang', box: 0xc89a2a },
  blue: { label: 'Blue Baubles', type: 'hang', box: 0x2a5aa8 },
  silver: { label: 'Silver Baubles', type: 'hang', box: 0x8a94a8 },
  cane: { label: 'Candy Canes', type: 'hang', box: 0xd8d8d8 },
  ginger: { label: 'Gingerbread', type: 'hang', box: 0x8a5a2a },
  bell: { label: 'Bells', type: 'hang', box: 0xa07a20 },
  flake: { label: 'Snowflakes', type: 'hang', box: 0x6a9ac8 },
  lights: { label: 'Fairy Lights', type: 'string', box: 0x2e5d3a },
  white: { label: 'White Lights', type: 'string', box: 0x4a4a5a },
  garland: { label: 'Garland', type: 'string', box: 0x1f4a2a },
  tinsel: { label: 'Gold Tinsel', type: 'string', box: 0xa07a20 },
  beads: { label: 'Red Beads', type: 'string', box: 0x7a1f17 },
  star: { label: 'Star', type: 'top', box: 0x5a3a8a },
  bow: { label: 'Bows', type: 'hang', box: 0xb51f22 },
  pine: { label: 'Pinecones', type: 'hang', box: 0x5a3a1a },
  present: { label: 'Presents', type: 'floor', box: 0x2e6b3a },
};

const BAUBLE = { red: 0xd8232a, gold: 0xe8b830, blue: 0x2f6fd0, silver: 0xd0d8e8 };

// The decoration as it hangs on the tree (origin = where it touches the branch; it hangs down from there).
export function makeDeco(kind, seed = Math.random()) {
  const g = new THREE.Group();
  switch (kind) {
    case 'red': case 'gold': case 'blue': case 'silver': {
      const c = BAUBLE[kind], r = 0.055 + seed * 0.025;
      g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 8), mat(0xd8c070, { metalness: 0.8, roughness: 0.3 }), 0, -0.012, 0));
      g.add(mesh(new THREE.SphereGeometry(r, 14, 10), mat(c, { metalness: 0.65, roughness: 0.18 }), 0, -0.02 - r, 0));
      if (seed > 0.5) g.add(mesh(new THREE.TorusGeometry(r * 1.0, 0.005, 4, 18), mat(0xffffff, { metalness: 0.3 }), 0, -0.02 - r, 0).rotateX(Math.PI / 2));
      break;
    }
    case 'cane': {
      const m1 = mat(0xffffff), m2 = mat(0xd8232a);
      for (let i = 0; i < 6; i++) g.add(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.025, 6), i % 2 ? m2 : m1, 0.03, -0.03 - i * 0.025, 0));
      const hook = mesh(new THREE.TorusGeometry(0.015, 0.009, 6, 10, Math.PI), m2, 0.015, -0.02, 0); g.add(hook);
      break;
    }
    case 'ginger': {
      const m1 = mat(0x9c5a2a, { roughness: 0.9 }), ic = mat(0xffffff);
      const body = new THREE.Group(); body.position.y = -0.07; g.add(body);
      body.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12).rotateX(Math.PI / 2), m1, 0, 0.045, 0));
      body.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.012), m1, 0, 0, 0));
      for (const s of [-1, 1]) { body.add(mesh(new THREE.BoxGeometry(0.035, 0.016, 0.012), m1, s * 0.04, 0.012, 0)); body.add(mesh(new THREE.BoxGeometry(0.018, 0.04, 0.012), m1, s * 0.015, -0.04, 0)); body.add(mesh(new THREE.SphereGeometry(0.004, 4, 3), ic, s * 0.01, 0.05, 0.007)); }
      body.add(mesh(new THREE.SphereGeometry(0.005, 4, 3), mat(0xd8232a), 0, 0.005, 0.007));
      body.add(mesh(new THREE.SphereGeometry(0.005, 4, 3), mat(0x2e8b57), 0, -0.012, 0.007));
      break;
    }
    case 'bell': {
      const gm = mat(0xf2c14e, { metalness: 0.85, roughness: 0.25 });
      g.add(mesh(new THREE.TorusGeometry(0.01, 0.003, 4, 8), gm, 0, -0.008, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.018, 0.045, 0.06, 12, 1, true), mat(0xf2c14e, { metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide }), 0, -0.05, 0));
      g.add(mesh(new THREE.SphereGeometry(0.018, 8, 6), gm, 0, -0.025, 0));
      g.add(mesh(new THREE.SphereGeometry(0.01, 6, 4), mat(0x8a6a10), 0, -0.083, 0));
      g.add(mesh(new THREE.BoxGeometry(0.04, 0.012, 0.01), mat(0xb51f22), 0, -0.012, 0.01));
      break;
    }
    case 'flake': {
      const wm = mat(0xf4faff, { emissive: 0x6080a0, emissiveIntensity: 0.4 });
      const f = new THREE.Group(); f.position.y = -0.06; g.add(f);
      for (let i = 0; i < 6; i++) { const arm = mesh(new THREE.BoxGeometry(0.008, 0.06, 0.004), wm, 0, 0, 0); arm.rotation.z = i / 6 * Math.PI; f.add(arm); }
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const tip = mesh(new THREE.BoxGeometry(0.022, 0.006, 0.004), wm, Math.sin(a) * 0.02, Math.cos(a) * 0.02, 0); tip.rotation.z = -a; f.add(tip); }
      break;
    }
    case 'bow': {
      const bm = mat(seed < 0.5 ? 0xc8121c : 0xd8a830, { roughness: 0.4 });
      for (const s of [-1, 1]) { const loop = mesh(new THREE.TorusGeometry(0.025, 0.01, 5, 10), bm, s * 0.026, -0.02, 0); loop.scale.y = 0.7; g.add(loop); const tail = mesh(new THREE.BoxGeometry(0.014, 0.05, 0.006), bm, s * 0.012, -0.05, 0); tail.rotation.z = s * 0.3; g.add(tail); }
      g.add(mesh(new THREE.SphereGeometry(0.012, 6, 4), bm, 0, -0.02, 0.004));
      break;
    }
    case 'pine': {
      const pm = mat(0x7a4a22, { roughness: 1 });
      const c = new THREE.Group(); c.position.y = -0.045; g.add(c);
      const core = mesh(new THREE.SphereGeometry(0.03, 8, 6), pm); core.scale.set(1, 1.5, 1); c.add(core);
      for (let i = 0; i < 4; i++) c.add(mesh(new THREE.TorusGeometry(0.03 - i * 0.004, 0.008, 4, 10), mat(0x5a3418, { roughness: 1 }), 0, 0.02 - i * 0.015, 0).rotateX(Math.PI / 2));
      c.add(mesh(new THREE.SphereGeometry(0.01, 6, 4), mat(0xffffff, { roughness: 1 }), 0, 0.035, 0));
      break;
    }
    case 'star': {
      const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = i % 2 ? 0.07 : 0.17; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
      const st = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }).translate(0, 0, -0.02), mat(0xffe27a, { emissive: 0xffc83a, emissiveIntensity: 1.8, metalness: 0.5 }), 0, 0.17, 0); g.add(st);
      g.add(mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.12, 8), mat(0xe8b830, { metalness: 0.8 }), 0, 0.03, 0));
      g.userData.spin = st;
      break;
    }
    case 'present': {
      const cols = [0xc0392b, 0x2e8b57, 0x2f6fd0, 0xf2c14e, 0xffffff, 0x8e44ad], rib = [0xf2c14e, 0xffffff, 0xd8232a];
      const sx = 0.25 + seed * 0.2, sy = 0.15 + ((seed * 7) % 1) * 0.2, sz = 0.22 + ((seed * 13) % 1) * 0.2;
      const box = mesh(new THREE.BoxGeometry(sx, sy, sz), mat(cols[Math.floor(seed * 6)]), 0, sy / 2, 0); g.add(box);
      const rm = mat(rib[Math.floor(seed * 30) % 3]);
      g.add(mesh(new THREE.BoxGeometry(sx * 1.01, sy * 1.01, 0.04), rm, 0, sy / 2, 0)); g.add(mesh(new THREE.BoxGeometry(0.04, sy * 1.01, sz * 1.01), rm, 0, sy / 2, 0));
      for (const s of [-1, 1]) { const l = mesh(new THREE.TorusGeometry(0.035, 0.012, 5, 10), rm, s * 0.03, sy + 0.02, 0); l.rotation.y = Math.PI / 2; l.scale.y = 0.6; g.add(l); }
      break;
    }
    // strings: the hand model shows a little coil (the string itself is built by makeString)
    case 'lights': case 'white': case 'garland': case 'tinsel': case 'beads': {
      const col = { lights: 0x2e5d3a, white: 0x2e5d3a, garland: 0x2e6b3a, tinsel: 0xe8b830, beads: 0xc0141c }[kind];
      const coil = mesh(new THREE.TorusGeometry(0.045, kind === 'garland' || kind === 'tinsel' ? 0.016 : 0.006, 6, 18), mat(col, kind === 'tinsel' ? { metalness: 0.9, roughness: 0.3 } : {}), 0, -0.05, 0);
      g.add(coil);
      if (kind === 'lights' || kind === 'white') for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(mesh(new THREE.SphereGeometry(0.009, 5, 4), glowM(kind === 'white' ? 0xfff6d8 : [0xff4040, 0x40ff70, 0xffd040, 0x4aa8ff][i % 4]), Math.cos(a) * 0.045, -0.05 + Math.sin(a) * 0.045, 0.006)); }
      if (kind === 'beads') for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.add(mesh(new THREE.SphereGeometry(0.01, 5, 4), mat(0xd8232a, { roughness: 0.2 }), Math.cos(a) * 0.045, -0.05 + Math.sin(a) * 0.045, 0)); }
      break;
    }
  }
  return g;
}

const LIGHT_COLS = [0xff4040, 0x40ff70, 0xffd040, 0x4aa8ff, 0xff70d0];
// A string (lights / garland / tinsel / beads) through the given points (Vector3, already on the tree's surface).
export function makeString(kind, pts) {
  const g = new THREE.Group();
  if (pts.length < 2) return g;
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const len = curve.getLength();
  if (kind === 'garland' || kind === 'tinsel') {
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, Math.floor(len * 18)), kind === 'garland' ? 0.035 : 0.025, 6, false),
      kind === 'garland' ? mat(0x2e6b3a, { roughness: 1 }) : mat(0xe8b830, { metalness: 0.9, roughness: 0.25, emissive: 0x3a2a08 }));
    g.add(tube);
    if (kind === 'garland') {                                                // little red berries along the garland
      const n = Math.floor(len / 0.18), inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 5, 4), mat(0xd8232a), n), m4 = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { const p = curve.getPointAt((i + 0.5) / n); m4.makeTranslation(p.x, p.y + 0.02, p.z); inst.setMatrixAt(i, m4); }
      g.add(inst);
    } else {                                                                  // tinsel sparkle strands
      const n = Math.floor(len / 0.05), inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.006, 0.06, 0.006), mat(0xffe08a, { metalness: 1, roughness: 0.2, emissive: 0x504010 }), n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (let i = 0; i < n; i++) { const p = curve.getPointAt((i + 0.5) / n); e.set((Math.random() - 0.5) * 1.5, Math.random() * 3, (Math.random() - 0.5) * 1.5); q.setFromEuler(e); m4.compose(p, q, new THREE.Vector3(1, 1, 1)); inst.setMatrixAt(i, m4); }
      g.add(inst);
    }
    return g;
  }
  // wire + bulbs / beads
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(Math.max(8, Math.floor(len * 20)))), new THREE.LineBasicMaterial({ color: kind === 'beads' ? 0x8a1010 : 0x1f3a22 })));
  const step = kind === 'beads' ? 0.035 : 0.09, n = Math.max(1, Math.floor(len / step));
  const geo = kind === 'beads' ? new THREE.SphereGeometry(0.014, 6, 4) : new THREE.SphereGeometry(1, 6, 4);
  const inst = new THREE.InstancedMesh(geo, kind === 'beads' ? mat(0xd8232a, { roughness: 0.15, metalness: 0.2 }) : new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), base = [];
  for (let i = 0; i < n; i++) {
    const p = curve.getPointAt((i + 0.5) / n);
    if (kind === 'beads') m4.makeTranslation(p.x, p.y, p.z);
    else { m4.makeScale(0.022, 0.03, 0.022); m4.setPosition(p.x, p.y - 0.015, p.z); }
    inst.setMatrixAt(i, m4);
    if (kind !== 'beads') { const c = kind === 'white' ? 0xfff2c8 : LIGHT_COLS[i % LIGHT_COLS.length]; base.push(c); inst.setColorAt(i, col.setHex(c)); }
  }
  if (kind !== 'beads') { inst.userData.base = base; inst.userData.phase = base.map(() => Math.random() * 10); g.userData.bulbs = inst; }
  g.add(inst);
  return g;
}
