// Things you can buy at the Christmas Market and hold in your (red knitted) glove.
// Every model has its grip on the local Y axis through the origin, so makeGloveArm's fist closes round it
// (grip radius = ITEMS[kind].grip). Sizes are in metres.
import * as THREE from 'three';

const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
const glow = (c, i = 1.5) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i });
function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; }
function stripes(a, b) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = b; g.fillRect(0, 0, 16, 64);
  g.fillStyle = a; for (let y = -16; y < 64; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(16, y + 8); g.lineTo(16, y + 14); g.lineTo(0, y + 6); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 2); t.magFilter = THREE.NearestFilter;
  return t;
}
function heartShape(s) {
  const h = new THREE.Shape(); h.moveTo(0, -s); h.bezierCurveTo(1.6 * s, 0.15 * s, 0.85 * s, 1.15 * s, 0, 0.5 * s); h.bezierCurveTo(-0.85 * s, 1.15 * s, -1.6 * s, 0.15 * s, 0, -s);
  return h;
}

// uses: how many sips / bites (Infinity = never runs out). verb: what a click does.
export const ITEMS = {
  cocoa: { name: 'hot chocolate', grip: 0.011, at: [0, 0.03, 0], uses: 5, verb: 'Sip', done: 'All gone. Lovely and warm!' },
  cider: { name: 'mulled cider', grip: 0.011, at: [0, 0.03, 0], uses: 5, verb: 'Sip', done: 'All gone. You feel nice and toasty.' },
  gingerbread: { name: 'gingerbread heart', grip: 0.009, uses: 4, verb: 'Bite', done: 'Delicious! Not a crumb left.' },
  chestnuts: { name: 'bag of roast chestnuts', grip: 0.026, uses: 6, verb: 'Eat one', done: 'Every last chestnut eaten.' },
  candycane: { name: 'candy cane', grip: 0.01, uses: 5, verb: 'Bite', done: 'Minty fresh. All gone!' },
  toffeeapple: { name: 'toffee apple', grip: 0.009, uses: 5, verb: 'Bite', done: 'Just the stick left. Crunchy!' },
  snowglobe: { name: 'snow globe', grip: 0.03, at: [0, 0.01, -0.02], uses: Infinity, verb: 'Shake' },
  ornament: { name: 'glass ornament', grip: 0.006, at: [-0.07, 0.19, -0.04], uses: Infinity, verb: 'Look at it' },
  lantern: { name: 'paper lantern', grip: 0.01, at: [0, -0.04, -0.05], uses: Infinity, verb: 'Hold it up' },
  waffle: { name: 'waffle on a stick', grip: 0.008, uses: 5, verb: 'Bite', done: 'Sticky fingers. All gone!' },
  bratwurst: { name: 'bratwurst in a bun', grip: 0.022, at: [0, -0.02, 0], uses: 4, verb: 'Bite', done: 'That hit the spot.' },
  cottoncandy: { name: 'candy floss', grip: 0.008, uses: 6, verb: 'Nibble', done: 'Just the stick left.' },
  bell: { name: 'sleigh bell', grip: 0.012, uses: Infinity, verb: 'Ring it' },
  musicbox: { name: 'music box', grip: 0.012, at: [0, -0.04, -0.02], uses: Infinity, verb: 'Wind it up' },
  teddy: { name: 'teddy bear', grip: 0.014, at: [0, -0.03, -0.02], uses: Infinity, verb: 'Hug it' },
  sparkler: { name: 'sparkler', grip: 0.005, uses: 8, verb: 'Wave it', done: 'The sparkler has burnt out.' },
  marshmallow: { name: 'toasted marshmallows', grip: 0.007, uses: 3, verb: 'Eat one', done: 'Gooey and gone!' },
  mistletoe: { name: 'sprig of mistletoe', grip: 0.007, uses: Infinity, verb: 'Hold it up' },
};

// Builds the held model. Returns { group, use(k) } where use(left/max) updates how much is left; tick(dt, shaking) animates.
export function makeHeld(kind) {
  const g = new THREE.Group(), st = { group: g, tick: () => {}, left: () => {} };
  switch (kind) {
    case 'cocoa': case 'cider': {
      const mugM = std(kind === 'cocoa' ? 0xf1e8d8 : 0x8a2a20), drinkM = std(kind === 'cocoa' ? 0x5a3220 : 0xb5651d, { roughness: 0.3 });
      const R = 0.048, H = 0.1, cx = -0.07;
      const body = mesh(new THREE.CylinderGeometry(R, R * 0.9, H, 16, 1, true), mugM, cx, 0, 0); body.material.side = THREE.DoubleSide; g.add(body);
      g.add(mesh(new THREE.CylinderGeometry(R * 0.9, R * 0.9, 0.008, 16), mugM, cx, -H / 2, 0));
      const band = mesh(new THREE.CylinderGeometry(R * 1.01, R * 0.98, 0.02, 16, 1, true), std(kind === 'cocoa' ? 0xc0392b : 0xf2c14e), cx, 0.01, 0); g.add(band);
      const drink = mesh(new THREE.CircleGeometry(R * 0.95, 16), drinkM, cx, H / 2 - 0.012, 0); drink.rotation.x = -Math.PI / 2; g.add(drink);
      // handle: the grip post plus two arms back to the mug
      g.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.085, 8), mugM, 0, 0, 0));
      for (const y of [-0.035, 0.035]) { const a = mesh(new THREE.BoxGeometry(0.03, 0.016, 0.016), mugM, -0.016, y, 0); g.add(a); }
      let cream = null;
      if (kind === 'cocoa') { cream = mesh(new THREE.SphereGeometry(R * 0.75, 12, 8), std(0xfffaf0, { roughness: 0.9 }), cx, H / 2 - 0.005, 0); cream.scale.y = 0.55; g.add(cream); }
      else { const sl = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 10), std(0xf39c12), cx + 0.015, H / 2 - 0.008, 0.01); g.add(sl); cream = sl; }
      // steam: little white puffs that rise and fade
      const puffs = [];
      for (let i = 0; i < 5; i++) { const p = mesh(new THREE.SphereGeometry(0.012, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false })); g.add(p); puffs.push({ p, t: i / 5 }); }
      let level = 1;
      st.left = k => { level = k; drink.position.y = -H / 2 + 0.01 + (H - 0.025) * k; if (cream) cream.visible = k > 0.7; drink.visible = k > 0.02; };
      st.tick = dt => { for (const q of puffs) { q.t = (q.t + dt * 0.45) % 1; q.p.position.set(cx + Math.sin(q.t * 9 + q.p.id) * 0.012, H / 2 + q.t * 0.12, 0); q.p.material.opacity = 0.45 * (1 - q.t) * (level > 0.02 ? 1 : 0); q.p.scale.setScalar(1 + q.t * 1.6); } };
      break;
    }
    case 'gingerbread': {
      g.add(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.16, 6), std(0xe8d8b0), 0, 0.04, 0));
      const cookie = new THREE.Group(); cookie.position.set(0, 0.17, 0); g.add(cookie);
      cookie.add(new THREE.Mesh(new THREE.ExtrudeGeometry(heartShape(0.055), { depth: 0.012, bevelEnabled: false }), std(0x9c5a2a, { roughness: 0.9 })));
      const icing = new THREE.Shape(heartShape(0.047).getPoints(30)); icing.holes.push(new THREE.Path(heartShape(0.039).getPoints(30).reverse()));
      const ic = new THREE.Mesh(new THREE.ShapeGeometry(icing), std(0xffffff)); ic.position.z = 0.0125; cookie.add(ic);
      const dot = mesh(new THREE.SphereGeometry(0.006, 6, 4), std(0xd8232a), 0, 0.01, 0.014); cookie.add(dot); cookie.add(mesh(dot.geometry, std(0x2e8b57), 0.015, 0.0, 0.014));
      cookie.rotation.y = 0.3;                 // face toward you (the holder is turned 0.3 the other way)
      st.left = k => { cookie.scale.setScalar(0.35 + 0.65 * k); cookie.visible = k > 0.01; };
      break;
    }
    case 'candycane': {
      const tex = stripes('#d8232a', '#ffffff'), m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3 });
      const stick = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 10), m, 0, 0.06, 0); g.add(stick);
      const hook = mesh(new THREE.TorusGeometry(0.03, 0.01, 8, 14, Math.PI), m, -0.03, 0.16, 0); g.add(hook);
      st.left = k => { const s = k > 0.8 ? 1 : 0.3 + 0.7 * k / 0.8; stick.scale.y = s; stick.position.y = -0.04 + 0.1 * s; hook.visible = k > 0.8; };
      break;
    }
    case 'toffeeapple': {
      g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), std(0xd9b98a), 0, 0.04, 0));
      const apple = mesh(new THREE.SphereGeometry(0.045, 14, 10), std(0x8a1410, { roughness: 0.15, metalness: 0.1 }), 0, 0.15, 0); apple.scale.y = 0.9; g.add(apple);
      const drip = mesh(new THREE.CylinderGeometry(0.047, 0.04, 0.02, 14), std(0x6a1008, { roughness: 0.1 }), 0, 0.12, 0); g.add(drip);
      st.left = k => { apple.scale.set(0.35 + 0.65 * k, (0.35 + 0.65 * k) * 0.9, 0.35 + 0.65 * k); drip.visible = k > 0.4; apple.visible = k > 0.01; };
      break;
    }
    case 'chestnuts': {
      const cone = mesh(new THREE.ConeGeometry(0.05, 0.15, 12, 1, true), std(0xeadbb5, { side: THREE.DoubleSide, roughness: 1 }), 0, 0.02, 0); cone.rotation.x = Math.PI; g.add(cone);
      const nuts = [];
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const n = mesh(new THREE.SphereGeometry(0.016, 8, 6), std(0x5a2e14, { roughness: 0.5 }), Math.cos(a) * 0.022, 0.1 + (i % 2) * 0.012, Math.sin(a) * 0.022); n.scale.y = 0.8; g.add(n); nuts.push(n); }
      st.left = k => { const left = Math.round(k * 6); nuts.forEach((n, i) => n.visible = i < left); };
      break;
    }
    case 'snowglobe': {
      g.add(mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.05, 14), std(0x6b3e1e), 0, 0, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.042, 0.03, 0.02, 14), std(0x6b3e1e), 0, 0.034, 0));
      const glass = mesh(new THREE.SphereGeometry(0.065, 18, 14), new THREE.MeshStandardMaterial({ color: 0xd8eeff, transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false }), 0, 0.1, 0); glass.renderOrder = 2; g.add(glass);
      g.add(mesh(new THREE.SphereGeometry(0.06, 14, 6, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), std(0xffffff), 0, 0.1, 0));   // snow in the bottom of the globe
      g.add(mesh(new THREE.ConeGeometry(0.018, 0.05, 8), std(0x2e8b57), -0.015, 0.105, 0));
      const hs = mesh(new THREE.BoxGeometry(0.025, 0.02, 0.022), std(0xc0392b), 0.018, 0.09, 0); g.add(hs);
      g.add(mesh(new THREE.ConeGeometry(0.022, 0.014, 4), std(0xffffff), 0.018, 0.107, 0).rotateY(Math.PI / 4));
      // flakes inside: settle to the bottom, swirl when shaken
      const N = 60, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3);
      const rnd = () => { let x, y, z; do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; } while (x * x + y * y + z * z > 1); return [x * 0.055, y * 0.055, z * 0.055]; };
      for (let i = 0; i < N; i++) { const [x, , z] = rnd(); pos.set([x, -0.045, z], i * 3); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.006 })); pts.position.y = 0.1; g.add(pts);
      st.shake = () => { for (let i = 0; i < N; i++) { const [x, y, z] = rnd(); pos.set([x, y, z], i * 3); vel.set([(Math.random() - 0.5) * 0.12, Math.random() * 0.1, (Math.random() - 0.5) * 0.12], i * 3); } };
      st.tick = dt => {
        for (let i = 0; i < N; i++) {
          const j = i * 3; vel[j + 1] -= dt * 0.02; vel[j] *= 1 - dt * 1.5; vel[j + 2] *= 1 - dt * 1.5; vel[j + 1] = Math.max(vel[j + 1], -0.012);
          pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
          const r = Math.hypot(pos[j], pos[j + 1], pos[j + 2]); if (r > 0.058) { const s = 0.058 / r; pos[j] *= s; pos[j + 1] *= s; pos[j + 2] *= s; vel[j] *= -0.3; vel[j + 2] *= -0.3; }
          const floor = -0.045 + 0.02 * Math.hypot(pos[j], pos[j + 2]) / 0.055; if (pos[j + 1] < floor) { pos[j + 1] = floor; vel[j + 1] = 0; vel[j] = vel[j + 2] = 0; }
        }
        geo.attributes.position.needsUpdate = true;
      };
      break;
    }
    case 'ornament': {
      const col = [0xd8232a, 0xf2c14e, 0x2f6fd0, 0x2e8b57, 0x8e44ad, 0xc0c8d8][Math.floor(Math.random() * 6)];
      st.color = col;
      g.add(mesh(new THREE.TorusGeometry(0.008, 0.002, 4, 8), std(0xf2c14e, { metalness: 0.8 }), 0, 0, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.06, 4), std(0xf2c14e), 0, -0.035, 0));
      const ball = new THREE.Group(); ball.position.y = -0.065; g.add(ball);
      ball.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8), std(0xf2c14e, { metalness: 0.8, roughness: 0.3 }), 0, -0.004, 0));
      ball.add(mesh(new THREE.SphereGeometry(0.04, 16, 12), std(col, { metalness: 0.6, roughness: 0.2 }), 0, -0.045, 0));
      for (const y of [-0.035, -0.055]) ball.add(mesh(new THREE.TorusGeometry(0.0395, 0.003, 4, 20), std(0xffffff, { metalness: 0.3 }), 0, y, 0).rotateX(Math.PI / 2));
      st.tick = (dt, t) => { ball.rotation.y += dt * 0.8; g.rotation.z = Math.sin(t * 1.3) * 0.06; };
      break;
    }
    case 'lantern': {
      const stick = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), std(0x6b3e1e), 0, 0.09, 0); g.add(stick);
      const hookArm = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.12, 5), std(0x6b3e1e), -0.05, 0.235, 0); hookArm.rotation.z = Math.PI / 2; g.add(hookArm);
      g.add(mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.04, 4), std(0x222222), -0.1, 0.215, 0));
      const lan = new THREE.Group(); lan.position.set(-0.1, 0.13, 0); g.add(lan);
      const paper = mesh(new THREE.SphereGeometry(0.06, 14, 10), glow(0xff8a3c, 1.3)); paper.scale.y = 1.15; lan.add(paper);
      for (const y of [-0.068, 0.068]) lan.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 10), std(0x222222), 0, y, 0));
      for (let i = 0; i < 4; i++) lan.add(mesh(new THREE.TorusGeometry(0.06 * Math.cos((i - 1.5) * 0.35), 0.002, 3, 16), std(0x8a3a10), 0, (i - 1.5) * 0.035, 0).rotateX(Math.PI / 2));
      st.tick = (dt, t) => { lan.rotation.z = Math.sin(t * 1.7) * 0.12; paper.material.emissiveIntensity = 1.2 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.08; };
      break;
    }
    case 'waffle': {
      g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), std(0xe8d8b0), 0, 0.04, 0));
      const c = document.createElement('canvas'); c.width = c.height = 32; const x2 = c.getContext('2d');
      x2.fillStyle = '#d9a248'; x2.fillRect(0, 0, 32, 32); x2.fillStyle = '#a86a22'; for (let i = 0; i < 32; i += 8) { x2.fillRect(i, 0, 2, 32); x2.fillRect(0, i, 32, 2); }
      x2.fillStyle = 'rgba(255,255,255,0.85)'; for (let i = 0; i < 40; i++) x2.fillRect(Math.random() * 32, Math.random() * 32, 1, 1);
      const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
      const waf = mesh(new THREE.BoxGeometry(0.09, 0.12, 0.018), std(0xffffff, { map: t, roughness: 0.8 }), 0, 0.17, 0); waf.rotation.y = 0.3; g.add(waf);
      const choc = mesh(new THREE.BoxGeometry(0.092, 0.04, 0.02), std(0x4a2814, { roughness: 0.3 }), 0, 0.215, 0); choc.rotation.y = 0.3; g.add(choc);
      st.left = k => { waf.scale.y = 0.25 + 0.75 * k; waf.position.y = 0.11 + 0.06 * (0.25 + 0.75 * k) / 1; choc.visible = k > 0.7; waf.visible = k > 0.01; };
      break;
    }
    case 'bratwurst': {
      const bun = mesh(new THREE.CapsuleGeometry(0.024, 0.13, 4, 10), std(0xc98a3e, { roughness: 0.9 }), 0, 0.05, 0); g.add(bun);
      const napkin = mesh(new THREE.CylinderGeometry(0.03, 0.028, 0.06, 10, 1, true), std(0xffffff, { side: THREE.DoubleSide, roughness: 1 }), 0, -0.01, 0); g.add(napkin);
      const sausage = mesh(new THREE.CapsuleGeometry(0.014, 0.17, 4, 10), std(0x8a3a1a, { roughness: 0.4 }), -0.012, 0.07, 0.006); g.add(sausage);
      const mustard = mesh(new THREE.BoxGeometry(0.006, 0.15, 0.004), std(0xf2c14e), -0.012, 0.075, 0.021); g.add(mustard);
      st.left = k => { const s = 0.3 + 0.7 * k; for (const o of [bun, sausage, mustard]) { o.scale.y = s; } bun.position.y = -0.02 + 0.07 * s; sausage.position.y = -0.02 + 0.09 * s; mustard.position.y = sausage.position.y; mustard.visible = k > 0.5; };
      break;
    }
    case 'cottoncandy': {
      g.add(mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.2, 6), std(0xffffff), 0, 0.06, 0));
      const fluff = new THREE.Group(); fluff.position.y = 0.2; g.add(fluff);
      const pm = std(0xff9ad0, { roughness: 1, emissive: 0x401028 });
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? 0.035 : 0; fluff.add(mesh(new THREE.SphereGeometry(0.045 - (i ? 0.012 : 0), 10, 8), pm, Math.cos(a) * r, (i % 3 - 1) * 0.025, Math.sin(a) * r)); }
      st.left = k => { fluff.scale.setScalar(0.3 + 0.7 * k); fluff.visible = k > 0.01; };
      break;
    }
    case 'bell': {
      g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8), std(0x6b3e1e), 0, 0, 0));          // wooden handle
      const strap = mesh(new THREE.BoxGeometry(0.03, 0.16, 0.008), std(0xb51f22), 0, 0.12, 0); g.add(strap);
      const bells = [];
      for (let i = 0; i < 4; i++) { const b = mesh(new THREE.SphereGeometry(0.017, 10, 8), std(0xf2c14e, { metalness: 0.85, roughness: 0.25 }), 0, 0.065 + i * 0.038, 0.014); g.add(b); bells.push(b);
        b.add(mesh(new THREE.BoxGeometry(0.02, 0.003, 0.004), std(0x3a2a10), 0, 0, 0.016)); }
      st.ring = () => { st.ringT = 1; };
      st.tick = (dt) => { st.ringT = Math.max(0, (st.ringT || 0) - dt * 1.5); bells.forEach((b, i) => { b.position.x = Math.sin((st.ringT || 0) * 40 + i) * 0.004 * (st.ringT || 0); }); };
      break;
    }
    case 'musicbox': {
      g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8), std(0x6b3e1e), 0, 0, 0));
      const box = new THREE.Group(); box.position.y = 0.06; box.rotation.y = 0.3; g.add(box);
      box.add(mesh(new THREE.BoxGeometry(0.1, 0.05, 0.075), std(0x7a2a1a, { roughness: 0.4 }), 0, 0, 0));
      box.add(mesh(new THREE.BoxGeometry(0.104, 0.008, 0.079), std(0xf2c14e, { metalness: 0.8 }), 0, 0.02, 0));
      const lid = new THREE.Group(); lid.position.set(0, 0.025, -0.0375); box.add(lid);
      lid.add(mesh(new THREE.BoxGeometry(0.1, 0.012, 0.075), std(0x7a2a1a, { roughness: 0.4 }), 0, 0.006, 0.0375));
      const dancer = new THREE.Group(); dancer.position.y = 0.027; box.add(dancer);
      dancer.add(mesh(new THREE.ConeGeometry(0.014, 0.03, 8), std(0xff9ad0), 0, 0.015, 0));
      dancer.add(mesh(new THREE.SphereGeometry(0.007, 8, 6), std(0xf1c7a5), 0, 0.036, 0));
      const key = mesh(new THREE.BoxGeometry(0.004, 0.02, 0.012), std(0xf2c14e, { metalness: 0.8 }), 0.056, 0, 0); box.add(key);
      dancer.visible = false;
      st.play = () => { st.playT = 3.2; };
      st.tick = (dt) => { st.playT = Math.max(0, (st.playT || 0) - dt); const open = st.playT > 0; lid.rotation.x += ((open ? -1.6 : 0) - lid.rotation.x) * Math.min(1, dt * 6); dancer.visible = lid.rotation.x < -0.6; dancer.rotation.y += dt * 4; if (open) key.rotation.x += dt * 3; };
      break;
    }
    case 'teddy': {
      const fur = std(0xa0703a, { roughness: 1 }), light = std(0xe0b880, { roughness: 1 });
      const bear = new THREE.Group(); bear.position.y = 0.08; bear.rotation.y = 0.3; g.add(bear);
      g.add(mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.06, 8), fur, 0, 0, 0));          // a leg in your fist
      const body = mesh(new THREE.SphereGeometry(0.045, 12, 10), fur, 0, 0, 0); body.scale.set(1, 1.15, 0.85); bear.add(body);
      bear.add(mesh(new THREE.SphereGeometry(0.028, 10, 8), light, 0, -0.005, 0.03));
      const head = mesh(new THREE.SphereGeometry(0.036, 12, 10), fur, 0, 0.07, 0); bear.add(head);
      for (const s of [-1, 1]) { head.add(mesh(new THREE.SphereGeometry(0.013, 8, 6), fur, s * 0.027, 0.028, 0)); head.add(mesh(new THREE.SphereGeometry(0.005, 6, 4), std(0x111111), s * 0.012, 0.008, 0.032)); bear.add(mesh(new THREE.CapsuleGeometry(0.012, 0.03, 3, 6), fur, s * 0.05, 0.01, 0.01)); }
      head.add(mesh(new THREE.SphereGeometry(0.014, 8, 6), light, 0, -0.008, 0.03));
      head.add(mesh(new THREE.SphereGeometry(0.005, 6, 4), std(0x111111), 0, -0.004, 0.044));
      const bow = mesh(new THREE.BoxGeometry(0.04, 0.012, 0.01), std(0xb51f22), 0, 0.04, 0.03); bear.add(bow);
      break;
    }
    case 'sparkler': {
      const wire = mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.28, 4), std(0x888888, { metalness: 0.7 }), 0, 0.1, 0); g.add(wire);
      const coat = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 6), std(0x5a5a52, { roughness: 1 }), 0, 0.16, 0); g.add(coat);
      const tip = mesh(new THREE.SphereGeometry(0.01, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }), 0, 0.24, 0); g.add(tip);
      const N = 40, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N);
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe08a, size: 0.006, transparent: true, depthWrite: false })); g.add(pts);
      let top = 0.24, i0 = 0;
      st.left = k => { top = 0.08 + 0.16 * k; coat.scale.y = Math.max(0.01, k); coat.position.y = 0.08 + 0.08 * k; tip.position.y = top; tip.visible = pts.visible = k > 0.01; };
      st.tick = (dt, t) => {
        for (let n = 0; n < 3; n++) { const j = (i0 = (i0 + 1) % N) * 3; pos[j] = 0; pos[j + 1] = top; pos[j + 2] = 0; const a = Math.random() * 6.3, e = Math.random() * 2 - 1, sp = 0.15 + Math.random() * 0.25; vel[j] = Math.cos(a) * sp; vel[j + 1] = e * sp; vel[j + 2] = Math.sin(a) * sp; life[j / 3] = 0.2 + Math.random() * 0.25; }
        for (let n = 0; n < N; n++) { const j = n * 3; life[n] -= dt; if (life[n] <= 0) { pos[j + 1] = -9; continue; } vel[j + 1] -= dt * 0.6; pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt; }
        geo.attributes.position.needsUpdate = true; tip.scale.setScalar(1 + Math.sin(t * 40) * 0.3);
      };
      st.light = 0xffd070;
      break;
    }
    case 'marshmallow': {
      g.add(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.26, 6), std(0x8a6a42), 0, 0.08, 0));
      const mm = [];
      for (let i = 0; i < 3; i++) { const m2 = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 10), std(i === 2 ? 0xf6efe0 : 0xc8904a, { roughness: 0.9 }), 0, 0.15 + i * 0.034, 0); g.add(m2); mm.push(m2); }
      st.left = k => { const n = Math.round(k * 3); mm.forEach((m2, i) => m2.visible = i < n); };
      break;
    }
    case 'mistletoe': {
      g.add(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.1, 6), std(0xb51f22), 0, 0, 0));        // ribbon handle
      const bowM = std(0xb51f22);
      for (const s of [-1, 1]) g.add(mesh(new THREE.TorusGeometry(0.016, 0.006, 4, 8), bowM, s * 0.018, 0.06, 0));
      const sprig = new THREE.Group(); sprig.position.y = 0.06; g.add(sprig);
      const leaf = std(0x5a8a3a, { roughness: 0.7, side: THREE.DoubleSide }), berry = std(0xf6f6ea, { roughness: 0.3 });
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const l = mesh(new THREE.SphereGeometry(0.02, 6, 4), leaf, Math.cos(a) * 0.025, 0.035 + (i % 2) * 0.01, Math.sin(a) * 0.025); l.scale.set(0.5, 1.4, 0.25); l.rotation.z = Math.cos(a) * 0.8; l.rotation.x = -Math.sin(a) * 0.8; sprig.add(l); }
      for (let i = 0; i < 5; i++) sprig.add(mesh(new THREE.SphereGeometry(0.007, 6, 4), berry, (Math.random() - 0.5) * 0.02, 0.02 + Math.random() * 0.01, (Math.random() - 0.5) * 0.02));
      st.tick = (dt, t) => { sprig.rotation.z = Math.sin(t * 1.4) * 0.08; };
      break;
    }
  }
  return st;
}

// Small versions for NPC shoppers to carry (no grip detail; origin = the mitten).
export function makeNpcHeld(kind) {
  const g = new THREE.Group();
  if (kind === 'mug') { const m = mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.11, 8), std(Math.random() < 0.5 ? 0xf1e8d8 : 0x8a2a20), 0, 0.02, -0.06); g.add(m); }
  else if (kind === 'lantern') { g.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 5), std(0x6b3e1e), 0, 0.2, -0.05)); const l = mesh(new THREE.SphereGeometry(0.08, 8, 6), glow(0xff8a3c, 1.6), 0, 0.42, -0.18); l.scale.y = 1.2; g.add(l); }
  else if (kind === 'apple') { g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 4), std(0xd9b98a), 0, 0.06, -0.04)); g.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), std(0x8a1410, { roughness: 0.2 }), 0, 0.16, -0.04)); }
  else if (kind === 'bag') { g.add(mesh(new THREE.BoxGeometry(0.22, 0.26, 0.1), std([0xc0392b, 0x2e8b57, 0xe8d8b0][Math.floor(Math.random() * 3)]), 0, -0.14, 0)); }
  else if (kind === 'book') { g.add(mesh(new THREE.BoxGeometry(0.2, 0.26, 0.03), std(0x7a1f17), 0, 0.02, -0.12)); }
  return g;
}
