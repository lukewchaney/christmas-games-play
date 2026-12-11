// Shared winter look: materials, sky, falling snow, trees, people, lamps, fairy lights.
import * as THREE from 'three';

// ---------- canvas textures (no image files needed) ----------
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}

function snowTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      const v = 225 + Math.random() * 30;
      g.fillStyle = `rgba(${v - 8},${v - 2},${Math.min(255, v + 10)},0.35)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
    for (let i = 0; i < 120; i++) { // tiny sparkles
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.fillRect(Math.random() * w, Math.random() * h, 1, 1);
    }
  }, [40, 40]);
}

function snowBrickTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#eef4fc'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(150,175,210,0.55)'; g.lineWidth = 3;
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const y = r * h / rows;
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      const off = (r % 2) * w / 4;
      for (let x = off; x < w + 1; x += w / 2) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h / rows); g.stroke(); }
    }
    for (let i = 0; i < 800; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.5})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
}

function logTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    const logs = 8;
    for (let i = 0; i < logs; i++) {
      const y = i * h / logs;
      const grad = g.createLinearGradient(0, y, 0, y + h / logs);
      grad.addColorStop(0, '#5b3620'); grad.addColorStop(0.5, '#8a5a35'); grad.addColorStop(1, '#4a2a17');
      g.fillStyle = grad; g.fillRect(0, y, w, h / logs);
    }
    for (let i = 0; i < 300; i++) {
      g.fillStyle = `rgba(40,20,10,${Math.random() * 0.25})`;
      g.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 20, 1);
    }
  });
}

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- materials ----------
export function makeMaterials() {
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });
  const snowTex = snowTexture();
  const brick = snowBrickTexture();
  const log = logTexture();
  return {
    snowGround: std(0xffffff, { map: snowTex, roughness: 0.95 }),
    snow: std(0xf6f9ff, { roughness: 0.95 }),
    snowBrick: std(0xffffff, { map: brick, roughness: 0.9 }),
    snowBrickTex: brick,
    ice: new THREE.MeshStandardMaterial({ color: 0xa9dcff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.72, emissive: 0x16324a, emissiveIntensity: 0.6 }),
    iceSolid: std(0xc4e8ff, { roughness: 0.15, emissive: 0x0e2a40, emissiveIntensity: 0.5 }),
    icicle: new THREE.MeshStandardMaterial({ color: 0xd8f1ff, roughness: 0.05, emissive: 0x5fa8d8, emissiveIntensity: 0.55, transparent: true, opacity: 0.9 }),
    pond: std(0x9fd0ee, { roughness: 0.05, metalness: 0.2 }),
    log: std(0xffffff, { map: log }),
    wood: std(0x7a4b2a),
    woodDark: std(0x4a2c18),
    bark: std(0x5a3a22),
    pine: std(0x2c6a3f, { flatShading: true }),
    pineDark: std(0x1f5131, { flatShading: true }),
    roofRed: std(0x9b2d2d),
    stone: std(0x8d8f99),
    metal: std(0x2c2f38, { roughness: 0.5, metalness: 0.6 }),
    gold: std(0xf2c14e, { roughness: 0.3, metalness: 0.7, emissive: 0x5a3c00, emissiveIntensity: 0.4 }),
    windowGlow: new THREE.MeshStandardMaterial({ color: 0xffd28a, emissive: 0xffb347, emissiveIntensity: 1.4 }),
    lampGlow: new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffd27a, emissiveIntensity: 2.0 }),
    coal: std(0x1b1b1f),
    carrot: std(0xff8a2a),
    red: std(0xc0392b), green: std(0x2e8b57), white: std(0xffffff),
    dot: dotTexture(),
  };
}

// ---------- sky, fog, lights ----------
export function setupSky(scene, { top = 0x6f9fd8, horizon = 0xf6dde3, sun = 0xffe6c4 } = {}) {
  const geo = new THREE.SphereGeometry(450, 24, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, horizon: { value: new THREE.Color(horizon) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y*1.6, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, pow(h,0.8)), 1.0); }',
  });
  const sky = new THREE.Mesh(geo, mat); sky.renderOrder = -1;
  scene.add(sky);
  scene.fog = new THREE.Fog(horizon, 30, 120);
  scene.background = new THREE.Color(horizon);

  scene.add(new THREE.HemisphereLight(0xdde8ff, 0x9aa3b8, 1.25));
  const dir = new THREE.DirectionalLight(sun, 2.2);
  dir.position.set(-40, 45, 25);
  dir.castShadow = true;
  dir.shadow.mapSize.set(2048, 2048);
  const s = dir.shadow.camera; s.left = -60; s.right = 60; s.top = 60; s.bottom = -60; s.near = 1; s.far = 160;
  dir.shadow.bias = -0.0006; dir.shadow.normalBias = 0.03;
  scene.add(dir);
  return { sky, sun: dir };
}

// ---------- falling snow ----------
export class Snowfall {
  constructor(scene, mats, { count = 3500, size = 0.13, area = 70, height = 30 } = {}) {
    this.area = area; this.height = height;
    const pos = new Float32Array(count * 3);
    this.drift = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * area;
      pos[i * 3 + 1] = Math.random() * height;
      pos[i * 3 + 2] = (Math.random() - 0.5) * area;
      this.drift[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ size, map: mats.dot, transparent: true, depthWrite: false, opacity: 0.95 });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.t = 0;
  }
  update(dt, center) {
    this.t += dt;
    const a = this.points.geometry.attributes.position, p = a.array, half = this.area / 2;
    for (let i = 0; i < p.length; i += 3) {
      const k = i / 3;
      p[i + 1] -= dt * (1.1 + (k % 7) * 0.08);
      p[i] += Math.sin(this.t * 0.7 + this.drift[k]) * dt * 0.35;
      p[i + 2] += Math.cos(this.t * 0.5 + this.drift[k]) * dt * 0.25;
      if (p[i + 1] < 0) p[i + 1] += this.height;
      // keep flakes in a box around the camera
      if (p[i] - center.x > half) p[i] -= this.area; else if (p[i] - center.x < -half) p[i] += this.area;
      if (p[i + 2] - center.z > half) p[i + 2] -= this.area; else if (p[i + 2] - center.z < -half) p[i + 2] += this.area;
    }
    a.needsUpdate = true;
  }
}

// ---------- scenery pieces ----------
const shared = {};
function geo(key, make) { return shared[key] || (shared[key] = make()); }

export function shadowAll(obj, cast = true, receive = true) {
  obj.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
  return obj;
}

// Snowy pine. Returns the group; its lowest ring sits at y=1.1 with radius r.
export function makePineTree(m, h = 6, r = 2.2) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(geo('trunk', () => new THREE.CylinderGeometry(0.2, 0.3, 1.6, 7)), m.bark);
  trunk.position.y = 0.8; g.add(trunk);
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const rr = r * (1 - i * 0.27), hh = h * 0.42;
    const y = 1.1 + i * h * 0.22;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rr, hh, 8), i % 2 ? m.pineDark : m.pine);
    cone.position.y = y + hh / 2; cone.rotation.y = i * 0.4; g.add(cone);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(rr * 0.62, hh * 0.5, 8), m.snow);
    cap.position.y = y + hh * 0.77; cap.rotation.y = i * 0.4 + 0.2; g.add(cap);
  }
  return shadowAll(g);
}

export function makeLampPost(m) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(geo('lpost', () => new THREE.CylinderGeometry(0.07, 0.1, 3.2, 8)), m.metal);
  post.position.y = 1.6; g.add(post);
  const head = new THREE.Mesh(geo('lhead', () => new THREE.CylinderGeometry(0.22, 0.12, 0.45, 6)), m.lampGlow);
  head.position.y = 3.35; g.add(head);
  const cap = new THREE.Mesh(geo('lcap', () => new THREE.ConeGeometry(0.3, 0.25, 6)), m.metal);
  cap.position.y = 3.7; g.add(cap);
  const snowcap = new THREE.Mesh(geo('lsnow', () => new THREE.ConeGeometry(0.26, 0.12, 6)), m.snow);
  snowcap.position.y = 3.86; g.add(snowcap);
  // wreath with a bow
  const wreath = new THREE.Mesh(geo('wreath', () => new THREE.TorusGeometry(0.2, 0.07, 6, 12)), m.pine);
  wreath.position.set(0, 2.4, 0.12); g.add(wreath);
  const bow = new THREE.Mesh(geo('bow', () => new THREE.BoxGeometry(0.16, 0.1, 0.05)), m.red);
  bow.position.set(0, 2.24, 0.18); g.add(bow);
  return shadowAll(g, true, false);
}

export function makeSnowman(m) {
  const g = new THREE.Group();
  const s = [[0.6, 0.55], [0.45, 1.45], [0.32, 2.1]];
  s.forEach(([r, y]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m.snow); b.position.y = y; g.add(b); });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 6), m.carrot);
  nose.rotation.x = Math.PI / 2; nose.position.set(0, 2.1, 0.42); g.add(nose);
  for (const x of [-0.11, 0.11]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), m.coal); e.position.set(x, 2.2, 0.28); g.add(e); }
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), m.coal); b.position.set(0, 1.25 + i * 0.2, 0.44 - Math.abs(i - 1) * 0.02); g.add(b); }
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.35, 12), m.coal); hat.position.y = 2.53; g.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 12), m.coal); brim.position.y = 2.37; g.add(brim);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 6, 14), m.red); scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.8; g.add(scarf);
  for (const sgn of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.9, 5), m.bark);
    arm.position.set(sgn * 0.75, 1.6, 0); arm.rotation.z = sgn * -1.0; g.add(arm);
  }
  return shadowAll(g);
}

const LIGHT_COLORS = [0xff4040, 0x40ff70, 0xffd040, 0x4aa8ff, 0xff70d0];

// A string of fairy lights hanging between points (sags between each pair).
// Returns an InstancedMesh; call twinkleLights(mesh, t) to animate.
export function makeFairyLights(points, { spacing = 0.35, sag = 0.25, size = 0.06 } = {}) {
  const pos = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const len = a.distanceTo(b), n = Math.max(2, Math.floor(len / spacing));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      pos.push(p);
    }
  }
  const mesh = new THREE.InstancedMesh(geo('bulb', () => new THREE.SphereGeometry(1, 6, 4)), new THREE.MeshBasicMaterial({ color: 0xffffff }), pos.length);
  const mtx = new THREE.Matrix4(), col = new THREE.Color();
  pos.forEach((p, i) => {
    mtx.makeScale(size, size * 1.3, size); mtx.setPosition(p);
    mesh.setMatrixAt(i, mtx);
    mesh.setColorAt(i, col.setHex(LIGHT_COLORS[i % LIGHT_COLORS.length]));
  });
  mesh.userData.base = pos.map((_, i) => LIGHT_COLORS[i % LIGHT_COLORS.length]);
  mesh.userData.phase = pos.map(() => Math.random() * 10);
  return mesh;
}

export function twinkleLights(mesh, t) {
  const col = new THREE.Color();
  const { base, phase } = mesh.userData;
  for (let i = 0; i < base.length; i++) {
    const k = 0.55 + 0.45 * Math.max(0, Math.sin(t * 1.7 + phase[i]));
    col.setHex(base[i]).multiplyScalar(k);
    mesh.setColorAt(i, col);
  }
  mesh.instanceColor.needsUpdate = true;
}

// ---------- people ----------
export const SKIN_TONES = [0xf1c7a5, 0xe0ac87, 0xc68863, 0x9a6440, 0x6e4529, 0xf5d5bd];

// A cheerful low-poly person in winter clothes. Faces -Z. Feet at y=0.
export function makePerson({ coat = 0xc0392b, hat = 0xffffff, scarf = 0x2e8b57, skin = 0xf1c7a5, pants = 0x353a50 } = {}) {
  const std = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const mCoat = std(coat), mHat = std(hat), mScarf = std(scarf), mSkin = std(skin), mPants = std(pants);
  const mBoot = std(0x3b2a22), mWhite = std(0xffffff), mEye = std(0x1a1a1a), mCheek = std(0xf08a8a);

  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.8; root.add(hips);

  const legGeo = geo('leg', () => new THREE.BoxGeometry(0.17, 0.8, 0.2));
  const bootGeo = geo('boot', () => new THREE.BoxGeometry(0.19, 0.16, 0.28));
  const mkLeg = x => {
    const l = new THREE.Group(); l.position.set(x, 0, 0);
    const m = new THREE.Mesh(legGeo, mPants); m.position.y = -0.4; l.add(m);
    const b = new THREE.Mesh(bootGeo, mBoot); b.position.set(0, -0.74, -0.04); l.add(b);
    hips.add(l); return l;
  };
  const legL = mkLeg(-0.11), legR = mkLeg(0.11);

  const upper = new THREE.Group(); hips.add(upper);
  const torso = new THREE.Mesh(geo('torso', () => new THREE.CylinderGeometry(0.25, 0.31, 0.62, 10)), mCoat);
  torso.position.y = 0.31; upper.add(torso);
  const hem = new THREE.Mesh(geo('hem', () => new THREE.CylinderGeometry(0.32, 0.33, 0.08, 10)), mWhite);
  hem.position.y = 0.02; upper.add(hem);
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(geo('btn', () => new THREE.SphereGeometry(0.03, 6, 4)), mWhite);
    btn.position.set(0, 0.15 + i * 0.15, -0.27 + i * 0.015); upper.add(btn);
  }
  const head = new THREE.Mesh(geo('head', () => new THREE.SphereGeometry(0.19, 14, 10)), mSkin);
  head.position.y = 0.83; upper.add(head);
  for (const x of [-0.07, 0.07]) {
    const e = new THREE.Mesh(geo('eye', () => new THREE.SphereGeometry(0.025, 6, 4)), mEye); e.position.set(x, 0.86, -0.17); upper.add(e);
    const c = new THREE.Mesh(geo('cheek', () => new THREE.SphereGeometry(0.035, 6, 4)), mCheek); c.position.set(x * 1.5, 0.79, -0.15); c.scale.z = 0.4; upper.add(c);
  }
  const beanie = new THREE.Mesh(geo('beanie', () => new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), mHat);
  beanie.position.y = 0.88; beanie.scale.y = 1.1; upper.add(beanie);
  const band = new THREE.Mesh(geo('band', () => new THREE.CylinderGeometry(0.205, 0.205, 0.07, 12)), mWhite);
  band.position.y = 0.9; upper.add(band);
  const pom = new THREE.Mesh(geo('pom', () => new THREE.SphereGeometry(0.07, 8, 6)), mWhite);
  pom.position.y = 1.11; upper.add(pom);
  const scarfRing = new THREE.Mesh(geo('scarf', () => new THREE.TorusGeometry(0.17, 0.065, 6, 14)), mScarf);
  scarfRing.rotation.x = Math.PI / 2; scarfRing.position.y = 0.64; upper.add(scarfRing);
  const tail = new THREE.Mesh(geo('tail', () => new THREE.BoxGeometry(0.1, 0.3, 0.04)), mScarf);
  tail.position.set(0.1, 0.5, -0.2); tail.rotation.z = 0.15; upper.add(tail);

  const armGeo = geo('arm', () => new THREE.BoxGeometry(0.13, 0.52, 0.14));
  const mitGeo = geo('mitten', () => new THREE.SphereGeometry(0.085, 8, 6));
  const mkArm = x => {
    const a = new THREE.Group(); a.position.set(x, 0.56, 0);
    const m = new THREE.Mesh(armGeo, mCoat); m.position.y = -0.25; a.add(m);
    const mit = new THREE.Mesh(mitGeo, mScarf); mit.position.y = -0.54; a.add(mit);
    upper.add(a); return a;
  };
  const armL = mkArm(-0.33), armR = mkArm(0.33);
  const hand = new THREE.Group(); hand.position.y = -0.58; armR.add(hand);

  shadowAll(root, true, false);
  return { root, hips, upper, legL, legR, armL, armR, hand, head, beanie, band, pom, scarfRing, tail, mats: [mCoat, mHat, mScarf, mSkin, mPants] };
}
