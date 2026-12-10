// The 3D snow shovel, matched to the approved shovel hand picture (art/APPROVED/shovel_hand): a pale wooden pole with
// grain and a rounded end, a black metal collar with two rivets, a red tube neck, and a red spade blade (straight top
// edge, curved, rounded point). Origin = where the mitten grips; the pole runs along +Y to the
// blade at the far end (local -Y is the top of the pole). Total length ~1.1 m.
import * as THREE from 'three';

function woodTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d2ac78'; g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 26; i++) {                           // long grain streaks
    const x = Math.random() * 64, w = 1 + Math.random() * 2.5;
    g.fillStyle = `rgba(${120 + Math.random() * 40},${80 + Math.random() * 30},${40 + Math.random() * 20},${0.25 + Math.random() * 0.3})`;
    g.fillRect(x, 0, w, 256);
  }
  for (let i = 0; i < 5; i++) {                            // a few small knots
    g.fillStyle = 'rgba(90,55,25,0.55)';
    g.beginPath(); g.ellipse(Math.random() * 64, Math.random() * 256, 2.5, 5, 0, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// curve = how much the blade bends (0 = flat): across its width (a dish) and along its length toward the point.
let woodTex = null;                                       // one grain texture shared by every shovel
export function makeShovel({ curve = 1.5 } = {}) {   // 1.5 = option 3, APPROVED by the user 2026-12-10
  const root = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: woodTex || (woodTex = woodTexture()), roughness: 0.8 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.4, metalness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 0.8 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd8222a, roughness: 0.35, metalness: 0.25, side: THREE.DoubleSide });

  // pole: from y = -0.35 (rounded top end, behind the hand) to y = 0.55 (into the collar)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.9, 12), wood); pole.position.y = 0.1; root.add(pole);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), wood);
  cap.position.y = -0.35; root.add(cap);

  // black collar with two rivets
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.07, 14), black); collar.position.y = 0.58; root.add(collar);
  for (const s of [1, -1]) {
    const rv = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), steel); rv.position.set(0, 0.58, 0.023 * s); root.add(rv);
  }
  // red tube neck, widening into the blade
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.12, 14), red); neck.position.y = 0.675; root.add(neck);

  // blade: a fine grid (so the bend is smooth, no flat panels), front + back faces 5 mm apart and a rim joining them.
  // Outline: straight top edge, slight shoulders, then a rounded point at y = tip.
  const W = 0.125, top = 0.72, sh = 0.78, tip = 1.07, T = 0.005, NU = 24, NV = 48;
  const halfW = y => {
    if (y <= sh) return W * (0.92 + 0.08 * Math.sin((y - top) / (sh - top) * Math.PI / 2));
    const t = (y - sh) / (tip - sh);
    return W * Math.pow(Math.max(0, 1 - Math.pow(t, 2.2)), 0.62);
  };
  const surf = (x, y) => curve * ((x / W) ** 2 * 0.03 + (y - top) ** 2 * 0.45);   // dish across + bow along
  const pos = [], idx = [];
  const vtx = (x, y, z) => (pos.push(x, y, z), pos.length / 3 - 1);
  const grid = side => {                                    // side +1 = front face, -1 = back face
    const base = pos.length / 3;
    for (let j = 0; j <= NV; j++) {
      const y = top + (tip - top) * j / NV, w = Math.max(halfW(y), 0.0005);
      for (let i = 0; i <= NU; i++) { const x = -w + 2 * w * i / NU; vtx(x, y, surf(x, y) + side * T / 2); }
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const a = base + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
      if (side > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    return base;
  };
  const f0 = grid(1), b0 = grid(-1);
  const ring = [];                                          // outline vertex indices (front grid) going round
  for (let i = 0; i <= NU; i++) ring.push(i);
  for (let j = 1; j <= NV; j++) ring.push(j * (NU + 1) + NU);
  for (let i = NU - 1; i >= 0; i--) ring.push(NV * (NU + 1) + i);
  for (let j = NV - 1; j >= 1; j--) ring.push(j * (NU + 1));
  for (let k = 0; k < ring.length; k++) {
    const a = f0 + ring[k], b = f0 + ring[(k + 1) % ring.length], c = b0 + ring[k], d = b0 + ring[(k + 1) % ring.length];
    idx.push(a, c, b, b, c, d);
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setIndex(idx); bg.computeVertexNormals();
  root.add(new THREE.Mesh(bg, red));

  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return root;
}
