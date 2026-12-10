// 3D red knitted glove + white fluffy cuff + dark green quilted coat sleeve, matched to the approved hand sprites
// (art/APPROVED/*_hand). The glove makes a fist around a round pole on the local Y axis (radius `pole`, the shovel's
// handle by default): four curled finger rolls wrap round the pole, the thumb crosses over them, the palm and back of
// the hand sit on the +X side, and the wrist, cuff and sleeve run off along +X toward the elbow.
import * as THREE from 'three';

const RED = '#c8262b';
let knitTex = null, ribTex = null, fluffTex = null;

// V-stitch knit: columns of small chevrons, light on top, dark in the gaps.
function knit() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#8f1418'; g.fillRect(0, 0, 64, 64);
  for (let col = 0; col < 8; col++) for (let row = 0; row < 8; row++) {
    const x = col * 8, y = row * 8;
    for (const [dx, sx] of [[0, 1], [8, -1]]) {               // the two legs of a V
      g.fillStyle = '#d8333a';
      g.beginPath(); g.moveTo(x + dx, y); g.lineTo(x + 4, y + 7); g.lineTo(x + 4 + sx * 1.5, y + 8.5); g.lineTo(x + dx + sx * 2.2, y + 0.5); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,150,150,0.35)';
      g.fillRect(x + dx + sx * (dx ? 1.5 : 0.5) - (dx ? 1 : 0), y + 1.5, 1, 2);
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  return t;
}
// Ribbing for the glove's wrist: vertical ridges.
function rib() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 8;
  const g = c.getContext('2d');
  for (let x = 0; x < 32; x++) { const k = Math.sin(x / 32 * Math.PI * 8); g.fillStyle = k > 0 ? `rgb(${200 + k * 30},40,46)` : `rgb(${130 + k * 30},18,22)`; g.fillRect(x, 0, 1, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// Fluffy white fur for the coat cuff.
function fluff() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e9edf3'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) {
    const v = 200 + Math.random() * 55;
    g.fillStyle = `rgba(${v},${v},${v + 4},0.8)`;
    g.beginPath(); g.arc(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 2.5, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function mat(tex, rx, ry, extra = {}) {
  const t = tex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
  return new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 1.2, roughness: 1, ...extra });
}

// Lumpy displacement so the fur cuff and puffy sleeve aren't perfect tubes.
function lumpy(geo, amt, freq) {
  const P = geo.attributes.position, n = new THREE.Vector3();
  geo.computeVertexNormals();
  const N = geo.attributes.normal;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const k = Math.sin(x * freq + Math.cos(y * freq * 1.3)) * Math.sin(z * freq * 0.9 + y * 0.7) * amt;
    n.fromBufferAttribute(N, i);
    P.setXYZ(i, x + n.x * k, y + n.y * k, z + n.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

export function makeGloveArm({ pole = 0.019, sleeveLen = 0.42, coat = 0x4e5f45 } = {}) {
  knitTex = knitTex || knit(); ribTex = ribTex || rib(); fluffTex = fluffTex || fluff();
  const root = new THREE.Group();
  const glove = mat(knitTex, 3, 2);
  const tube = (pts, r, m, rEnd = r) => {                        // a rounded tube through points, with ball ends
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, 24, 1, 12, false);
    const P = g.attributes.position;                             // taper the radius from r to rEnd along the tube
    for (let i = 0; i < P.count; i++) {
      const seg = Math.floor(i / 13) / 24, c = curve.getPointAt(Math.min(1, seg)), rr = r + (rEnd - r) * seg;
      P.setXYZ(i, c.x + (P.getX(i) - c.x) * rr, c.y + (P.getY(i) - c.y) * rr, c.z + (P.getZ(i) - c.z) * rr);
    }
    g.computeVertexNormals();
    const grp = new THREE.Group(); grp.add(new THREE.Mesh(g, m));
    const a = curve.getPointAt(0), b = curve.getPointAt(1);
    const ca = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), m); ca.position.copy(a); grp.add(ca);
    const cb = new THREE.Mesh(new THREE.SphereGeometry(rEnd, 12, 10), m); cb.position.copy(b); grp.add(cb);
    return grp;
  };

  // four curled fingers: each starts at its knuckle on the palm side (+X, slightly toward -Z), wraps round the front of
  // the pole (-X) and tucks its tip back in toward the palm on the +Z side.
  const fingers = [[0.033, 0.0128], [0.0105, 0.0132], [-0.012, 0.0128], [-0.032, 0.0112]];   // [height on the pole, thickness]
  for (const [y, r] of fingers) {
    const R = pole + r * 0.82, pts = [];                     // tight wrap: fingers hug the handle
    for (let k = 0; k <= 8; k++) {
      const a = -0.36 * Math.PI - k / 8 * 1.2 * Math.PI;       // from the knuckle (+X, -Z side) round the front (-X) to the tip (+Z side)
      pts.push([Math.cos(a) * R * (k === 0 ? 1.08 : 1), y - k * 0.0008, Math.sin(a) * R]);
    }
    pts.unshift([0.024, y + 0.001, -0.017]);                       // knuckle joint on the back of the hand (short: user 2026-12-10)
    root.add(tube(pts, r * 1.05, glove, r * 0.9));
  }
  // palm + back of the hand: a rounded block on the +X side
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), glove);
  palm.scale.set(0.042, 0.052, 0.032); palm.position.set(0.05, 0.003, -0.002); root.add(palm);
  // thumb: from the base of the palm (+Z side), over the top of the fingers, tip resting on the index/middle finger
  root.add(tube([[0.06, 0.012, 0.03], [0.035, 0.03, 0.04], [0.006, 0.042, 0.036], [-0.014, 0.036, 0.024]], 0.0135, glove, 0.0115));
  // knitted wrist with ribbing
  const wristG = new THREE.CylinderGeometry(0.034, 0.03, 0.05, 20, 1, true); wristG.rotateZ(Math.PI / 2);
  const ribM = mat(ribTex, 6, 1, { side: THREE.DoubleSide, bumpScale: 3 });
  const wrist = new THREE.Mesh(wristG, ribM);
  wrist.position.set(0.1, 0.002, 0); root.add(wrist);
  // white fluffy coat cuff
  const cuffG = lumpy(new THREE.TorusGeometry(0.038, 0.017, 12, 28), 0.0035, 160); cuffG.rotateY(Math.PI / 2);
  const cuff = new THREE.Mesh(cuffG, mat(fluffTex, 6, 1, { bumpScale: 2 })); cuff.position.set(0.128, 0.002, 0); root.add(cuff);
  // puffy dark green coat sleeve with quilted bands
  const coatM = new THREE.MeshStandardMaterial({ color: coat, roughness: 0.75 });
  const sl = new THREE.CylinderGeometry(0.046, 0.058, sleeveLen, 24, 16, false);
  const P = sl.attributes.position;
  for (let i = 0; i < P.count; i++) {                            // puff between quilt seams every 9 cm
    const y = P.getY(i), puff = 1 + 0.07 * Math.abs(Math.sin((y + sleeveLen / 2) / 0.09 * Math.PI));
    P.setX(i, P.getX(i) * puff); P.setZ(i, P.getZ(i) * puff);
  }
  sl.computeVertexNormals(); sl.rotateZ(Math.PI / 2);
  const sleeve = new THREE.Mesh(sl, coatM); sleeve.position.set(0.13 + sleeveLen / 2, 0.002, 0); root.add(sleeve);

  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return root;
}
