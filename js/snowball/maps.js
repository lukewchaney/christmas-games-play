// Snowball Fight maps + a tiny collision world (axis-aligned boxes and upright cylinders).
import * as THREE from 'three';
import { makePineTree, makeLampPost, makeSnowman, makeFairyLights, shadowAll } from '../shared/winter.js';

const EPS = 1e-6;

export const DUG_H = 1.4;   // snow fort wall height: crouch (eye 1.12) hides you, standing (eye 1.62) you throw over

export class World {
  constructor(scene, mats) {
    this.scene = scene; this.m = mats;
    this.boxes = [];      // {min, max, snow, move, mesh, wall}
    this.cyls = [];       // {x, z, r, y0, y1, move}
    this.icicles = [];    // {mesh, pos, available, respawn}
    this.iceZones = [];   // {x, z, r} frozen ponds: no snow to scoop
    this.lights = [];     // fairy-light InstancedMeshes
    this.spawns = { A: [], B: [], all: [] };
    this.half = 40;
    this.walls = [];      // snow walls built with the shovel
    this.hf = null;       // ground height (x, z) => y for maps with hills; null = flat ground at y 0
  }
  groundY(x, z) { return this.hf ? this.hf(x, z) : 0; }
  // Lowest ground under a footprint (so a box placed there never floats) and how uneven it is.
  baseUnder(x0, x1, z0, z1) {
    if (!this.hf) return { lo: 0, hi: 0 };
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const y = this.hf(x0 + (x1 - x0) * i / 4, z0 + (z1 - z0) * j / 4); lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return { lo, hi };
  }

  // ----- building helpers -----
  // Box with its bottom at y0. Returns the mesh (or null when invisible).
  box(cx, y0, cz, sx, sy, sz, mat, { collide = true, move = true, snow = false, shadow = true } = {}) {
    let mesh = null;
    if (mat) {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      mesh.position.set(cx, y0 + sy / 2, cz);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      if (mat.map && mat.map.repeat) this._uvScale(mesh.geometry, sx, sy, sz);
      this.scene.add(mesh);
    }
    if (collide) this.boxes.push({ min: new THREE.Vector3(cx - sx / 2, y0, cz - sz / 2), max: new THREE.Vector3(cx + sx / 2, y0 + sy, cz + sz / 2), snow, move, mesh });
    return mesh;
  }
  // Repeat brick/log textures by size so blocks keep the same scale on every wall.
  _uvScale(g, sx, sy, sz) {
    const uv = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      const w = ax > 0.5 ? sz : sx, h = ay > 0.5 ? sz : sy;
      uv.setXY(i, uv.getX(i) * w / 2, uv.getY(i) * h / 1.2);
    }
  }
  cyl(x, z, r, y0, y1, move = true) { this.cyls.push({ x, z, r, y0, y1, move }); }
  add(obj, x = 0, y = 0, z = 0, rotY = 0) { obj.position.set(x, y, z); obj.rotation.y = rotY; this.scene.add(obj); return obj; }

  icicle(x, y, z, s = 1) {
    const mesh = new THREE.Mesh(this._icicleGeo || (this._icicleGeo = new THREE.ConeGeometry(0.07, 0.55, 6)), this.m.icicle);
    mesh.rotation.x = Math.PI; mesh.scale.set(s, s, s);
    mesh.position.set(x, y - 0.27 * s, z);
    this.scene.add(mesh);
    this.icicles.push({ mesh, pos: mesh.position.clone(), available: true, respawn: 0 });
  }

  tree(x, z, h = 6, r = 2.2, icicles = 0) {
    const g = this.groundY(x, z) - 0.15;
    this.add(makePineTree(this.m, h, r), x, g, z, Math.random() * 6);
    this.cyl(x, z, 0.32, g, g + 2, true);               // trunk blocks people
    this.cyl(x, z, r * 0.5, g + 1.9, g + h + 1, false);  // branches stop snowballs
    for (let i = 0; i < icicles; i++) {
      const a = Math.random() * Math.PI * 2;
      this.icicle(x + Math.cos(a) * r * 0.82, g + 1.15, z + Math.sin(a) * r * 0.82, 0.9);
    }
  }

  fairy(points, opts) { const l = makeFairyLights(points.map(p => new THREE.Vector3(...p)), opts); this.scene.add(l); this.lights.push(l); return l; }

  ground(size, mat, hill = 0) {
    if (this.hf && hill) {               // hill = size of the shaped part (0.5 m grid); flat plain around it
      const n = Math.round(hill * 2), geo = new THREE.PlaneGeometry(hill, hill, n, n), p = geo.attributes.position;
      geo.rotateX(-Math.PI / 2);
      for (let i = 0; i < p.count; i++) p.setY(i, this.hf(p.getX(i), p.getZ(i)));
      geo.computeVertexNormals();
      const h = new THREE.Mesh(geo, mat); h.receiveShadow = true; this.scene.add(h);
    }
    const g = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 1, 1), mat);
    g.rotation.x = -Math.PI / 2; g.position.y = this.hf && hill ? -0.02 : 0; g.receiveShadow = true; this.scene.add(g);
  }

  // A row of drifts along the edge so the map looks closed off; invisible walls keep everyone in.
  border(half) {
    this.half = half;
    const H = 8;
    this.box(0, 0, -half - 1, half * 2 + 4, H, 2, null);
    this.box(0, 0, half + 1, half * 2 + 4, H, 2, null);
    this.box(-half - 1, 0, 0, 2, H, half * 2 + 4, null);
    this.box(half + 1, 0, 0, 2, H, half * 2 + 4, null);
    const drift = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    for (let i = -half; i <= half; i += 3.2) {
      for (const [x, z] of [[i, -half - 1.5], [i, half + 1.5], [-half - 1.5, i], [half + 1.5, i]]) {
        const d = new THREE.Mesh(drift, this.m.snow);
        d.position.set(x + (Math.random() - 0.5), 0, z + (Math.random() - 0.5));
        d.scale.set(2.2 + Math.random(), 1 + Math.random() * 1.2, 2.2 + Math.random());
        d.receiveShadow = true; this.scene.add(d);
      }
    }
    // distant snowy mountains (no fog, so they stay crisp against the sky)
    const rock = new THREE.MeshLambertMaterial({ color: 0x8e9cb8, fog: false, flatShading: true });
    const cap = new THREE.MeshLambertMaterial({ color: 0xeef2fb, fog: false, flatShading: true });
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * Math.PI * 2 + Math.random() * 0.15, d = 190 + Math.random() * 60;
      const h = 50 + Math.random() * 70, rr = 45 + Math.random() * 35;
      const m = new THREE.Mesh(new THREE.ConeGeometry(rr, h, 5 + (i % 3)), rock);
      m.position.set(Math.cos(a) * d, h / 2 - 8, Math.sin(a) * d); m.rotation.y = Math.random() * 3;
      const c = new THREE.Mesh(new THREE.ConeGeometry(rr * 0.42, h * 0.42, 5 + (i % 3)), cap);
      c.position.set(0, h * 0.29 + 0.5, 0); m.add(c);
      this.scene.add(m);
    }
    // distant pine forest
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2, rr = half + 8 + Math.random() * 14;
      this.add(makePineTree(this.m, 7 + Math.random() * 5, 2.6 + Math.random()), Math.cos(a) * rr, 0, Math.sin(a) * rr);
    }
  }

  // ----- snow forts (shovel): a C of three snow walls -----
  // dir 0..3 = the closed side faces +x, +z, -x, -z. Returns the three wall footprints {x0, x1, z0, z1}.
  dugoutSegs(x, z, dir) {
    const dx = [1, 0, -1, 0][dir], dz = [0, 1, 0, -1][dir], px = -dz, pz = dx;
    const seg = (d0, d1, p0, p1) => {
      const xs = [d0, d1].flatMap(d => [p0, p1].map(p => x + dx * d + px * p));
      const zs = [d0, d1].flatMap(d => [p0, p1].map(p => z + dz * d + pz * p));
      return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    };
    return [seg(0.5, 1.1, -1.4, 1.4), seg(-0.9, 0.5, 0.8, 1.4), seg(-0.9, 0.5, -1.4, -0.8)];
  }
  // flat, open snow: inside the map, nothing on the ground there (not even low things), no trees/posts, not on ice
  segFits(s) {
    if (Math.max(Math.abs(s.x0), Math.abs(s.x1), Math.abs(s.z0), Math.abs(s.z1)) > this.half) return false;
    if (this.onIce((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2)) return false;
    const { lo, hi } = this.baseUnder(s.x0, s.x1, s.z0, s.z1);
    if (hi - lo > 0.8) return false;                                   // too steep (gentle slopes are fine: the wall sinks in uphill)
    for (const b of this.boxes) {
      if (b.max.y < lo + 0.05 || b.min.y > lo + DUG_H) continue;
      if (s.x1 > b.min.x && s.x0 < b.max.x && s.z1 > b.min.z && s.z0 < b.max.z) return false;
    }
    for (const c of this.cyls) {
      if (c.y0 > lo + DUG_H || c.y1 < lo + 0.05) continue;
      const cx = Math.max(s.x0, Math.min(c.x, s.x1)), cz = Math.max(s.z0, Math.min(c.z, s.z1));
      if ((cx - c.x) ** 2 + (cz - c.z) ** 2 < c.r * c.r) return false;
    }
    return true;
  }
  // The walls start flat and rise with setDugout(group, k) while the owner digs.
  addDugout(segs, owner) {
    const group = [];
    for (const s of segs) {
      const sx = s.x1 - s.x0, sz = s.z1 - s.z0, { lo: base, hi } = this.baseUnder(s.x0, s.x1, s.z0, s.z1), h = DUG_H + hi - base;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), this.m.snowBrick);
      this._uvScale(mesh.geometry, sx, h, sz);
      mesh.position.set((s.x0 + s.x1) / 2, 0, (s.z0 + s.z1) / 2); mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
      const b = { min: new THREE.Vector3(s.x0, base, s.z0), max: new THREE.Vector3(s.x1, base + 0.05, s.z1), snow: true, move: true, mesh, wall: true, owner, group, building: true, base, h };
      group.push(b); this.boxes.push(b); this.walls.push(b);
    }
    this.setDugout(group, 0.03);
    while (this.walls.length > 45) this.removeWall(this.walls[0]);
    return group;
  }
  setDugout(group, k) {
    for (const b of group) { b.mesh.scale.y = Math.max(0.03, k); b.mesh.position.y = b.base + b.h / 2 * b.mesh.scale.y; b.max.y = b.base + Math.max(0.05, b.h * k); }
  }

  // ----- single snow walls (old shovel; kept for reference) -----
  addSnowWall(x, z, alongX, owner) {
    const L = 2.2, T = 0.6, H = 1.4;
    const sx = alongX ? L : T, sz = alongX ? T : L;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, H, sz), this.m.snowBrick);
    this._uvScale(mesh.geometry, sx, H, sz);
    mesh.position.set(x, H / 2, z); mesh.castShadow = mesh.receiveShadow = true;
    mesh.scale.y = 0.05; mesh.userData.grow = 0;
    this.scene.add(mesh);
    const b = { min: new THREE.Vector3(x - sx / 2, 0, z - sz / 2), max: new THREE.Vector3(x + sx / 2, H, z + sz / 2), snow: true, move: true, mesh, wall: true, owner };
    this.boxes.push(b); this.walls.push(b);
    if (this.walls.length > 36) this.removeWall(this.walls[0]);
    return b;
  }
  removeWall(b) {                       // a snow fort comes down all at once
    for (const w of b.group ? [...b.group] : [b]) {
      if (!this.walls.includes(w)) continue;
      this.boxes.splice(this.boxes.indexOf(w), 1);
      this.walls.splice(this.walls.indexOf(w), 1);
      this.scene.remove(w.mesh); w.mesh.geometry.dispose();
    }
  }
  wallFits(x, z, alongX) {
    const L = 2.2, T = 0.6, hx = (alongX ? L : T) / 2, hz = (alongX ? T : L) / 2;
    if (Math.abs(x) + hx > this.half || Math.abs(z) + hz > this.half) return false;
    for (const b of this.boxes) {
      if (b.max.y < 0.3 || b.min.y > 1.4) continue;
      if (x + hx > b.min.x && x - hx < b.max.x && z + hz > b.min.z && z - hz < b.max.z) return false;
    }
    for (const c of this.cyls) {
      if (!c.move || c.y0 > 1.3) continue;
      const cx = Math.max(x - hx, Math.min(c.x, x + hx)), cz = Math.max(z - hz, Math.min(c.z, z + hz));
      if ((cx - c.x) ** 2 + (cz - c.z) ** 2 < c.r * c.r) return false;
    }
    return true;
  }

  // ----- queries -----
  // Push a standing circle (feet..head = y0..y1) out of solids.
  collideCircle(p, r, y0, y1) {
    for (const b of this.boxes) {
      if (!b.move || b.max.y <= y0 || b.min.y >= y1) continue;
      const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)), cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > EPS) { const d = Math.sqrt(d2); p.x += dx / d * (r - d); p.z += dz / d * (r - d); }
      else { // centre inside: leave by the nearest side
        const opts = [[b.min.x - r - p.x, 0], [b.max.x + r - p.x, 0], [0, b.min.z - r - p.z], [0, b.max.z + r - p.z]];
        opts.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]));
        p.x += opts[0][0]; p.z += opts[0][1];
      }
    }
    for (const c of this.cyls) {
      if (!c.move || c.y1 <= y0 || c.y0 >= y1) continue;
      const dx = p.x - c.x, dz = p.z - c.z, rr = r + c.r, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 0.001;
      p.x = c.x + dx / d * rr; p.z = c.z + dz / d * rr;
    }
    const h = this.half - r;
    p.x = Math.max(-h, Math.min(h, p.x)); p.z = Math.max(-h, Math.min(h, p.z));
  }

  // Highest floor under (x,z) that is no higher than maxY (so you can step up small ledges).
  floorAt(x, z, r, maxY) {
    let y = this.groundY(x, z);
    for (const b of this.boxes) {
      if (!b.move || b.max.y > maxY || b.max.y <= y) continue;
      if (x + r * 0.5 > b.min.x && x - r * 0.5 < b.max.x && z + r * 0.5 > b.min.z && z - r * 0.5 < b.max.z) y = b.max.y;
    }
    return y;
  }

  solidAt(p, r = 0) {
    if (p.y < this.groundY(p.x, p.z)) return true;
    for (const b of this.boxes) {
      if (p.x > b.min.x - r && p.x < b.max.x + r && p.y > b.min.y - r && p.y < b.max.y + r && p.z > b.min.z - r && p.z < b.max.z + r) return true;
    }
    for (const c of this.cyls) {
      if (p.y < c.y0 || p.y > c.y1) continue;
      if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 < (c.r + r) ** 2) return true;
    }
    return false;
  }

  // Ray against everything solid + the ground. Returns {t, point, box, ground} or null.
  raycast(o, d, maxT) {
    let best = maxT, hitBox = null, ground = false, hit = false;
    const tg = this.hf ? this.rayGround(o, d, best) : (d.y < -EPS ? -o.y / d.y : Infinity);
    if (tg < best) { best = tg; ground = true; hit = true; }
    for (const b of this.boxes) {
      const t = rayBox(o, d, b, best);
      if (t < best) { best = t; hitBox = b; ground = false; hit = true; }
    }
    for (const c of this.cyls) {
      const t = rayCyl(o, d, c, best);
      if (t < best) { best = t; hitBox = null; ground = false; hit = true; }
    }
    if (!hit) return null;
    return { t: best, point: o.clone().addScaledVector(d, best), box: hitBox, ground };
  }

  // First time t <= tMax where the ray o + d t goes under the height-function ground (Infinity if never).
  rayGround(o, d, tMax) {
    const below = t => o.y + d.y * t < this.hf(o.x + d.x * t, o.z + d.z * t);
    if (below(0)) return 0;
    const step = 0.4;
    for (let t = step; t < tMax + step; t += step) {
      const tt = Math.min(t, tMax);
      if (below(tt)) { let a = tt - step, b = tt; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; } return b; }
      if (tt >= tMax) break;
    }
    return Infinity;
  }

  blocked(a, b) {
    const d = b.clone().sub(a); const len = d.length(); d.divideScalar(len);
    if (this.hf && this.rayGround(a, d, len) < len) return true;          // the hill is in the way
    for (const bx of this.boxes) if (rayBox(a, d, bx, len) < len) return true;
    for (const c of this.cyls) if (rayCyl(a, d, c, len) < len) return true;
    return false;
  }

  onIce(x, z) { return this.iceZones.some(i => i.r ? (x - i.x) ** 2 + (z - i.z) ** 2 < i.r * i.r : x > i.x0 && x < i.x1 && z > i.z0 && z < i.z1); }   // circles (ponds) or rectangles (the fort moat)

  update(dt, t) {
    for (const ic of this.icicles) {
      if (!ic.available && (ic.respawn -= dt) <= 0) { ic.available = true; ic.mesh.visible = true; ic.mesh.scale.setScalar(0.01); }
      if (ic.available && ic.mesh.scale.x < 0.9) ic.mesh.scale.setScalar(Math.min(0.9, ic.mesh.scale.x + dt * 0.6));
    }
    for (const w of this.walls.filter(w => w.building && w.owner.action !== 'build')) this.removeWall(w);   // digging was cut short
    for (const w of this.walls) if (!w.group && w.mesh.scale.y < 1) w.mesh.scale.y = Math.min(1, w.mesh.scale.y + dt * 3), w.mesh.position.y = 0.7 * w.mesh.scale.y;
  }
}

function rayBox(o, d, b, tMax) {
  let t0 = 0, t1 = tMax;
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(d[k]) < EPS) { if (o[k] < b.min[k] || o[k] > b.max[k]) return Infinity; continue; }
    let ta = (b.min[k] - o[k]) / d[k], tb = (b.max[k] - o[k]) / d[k];
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
    if (t0 > t1) return Infinity;
  }
  return t0;
}

function rayCyl(o, d, c, tMax) {
  const ox = o.x - c.x, oz = o.z - c.z;
  const a = d.x * d.x + d.z * d.z;
  if (a < EPS) return Infinity;
  const b = 2 * (ox * d.x + oz * d.z), cc = ox * ox + oz * oz - c.r * c.r;
  const disc = b * b - 4 * a * cc;
  if (disc < 0) return Infinity;
  const s = Math.sqrt(disc);
  if (cc < 0) return Infinity;          // starting inside (e.g. under a tree): ignore it
  const t = (-b - s) / (2 * a);
  if (t < 0 || t >= tMax) return Infinity;
  const y = o.y + d.y * t;
  return (y >= c.y0 && y <= c.y1) ? t : Infinity;
}

// ---------- shared props ----------
function bench(w, x, z, rotY) {
  const m = w.m, g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.5), m.wood); seat.position.y = 0.45; g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.06), m.wood); back.position.set(0, 0.75, 0.24); g.add(back);
  const snow = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.45), m.snow); snow.position.y = 0.52; g.add(snow);
  for (const sx of [-0.8, 0.8]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.45), m.metal); l.position.set(sx, 0.22, 0); g.add(l); }
  w.add(shadowAll(g), x, 0, z, rotY);
  const along = Math.abs(Math.sin(rotY)) < 0.5;
  w.box(x, 0, z, along ? 1.8 : 0.5, 0.55, along ? 0.5 : 1.8, null);
}

function snowman(w, x, z, rotY = 0) { w.add(makeSnowman(w.m), x, 0, z, rotY); w.cyl(x, z, 0.6, 0, 2.6); }
function lamp(w, x, z) { w.add(makeLampPost(w.m), x, 0, z, Math.atan2(-x, -z)); w.cyl(x, z, 0.12, 0, 3.8); }

function ring(n, r, ox = 0, oz = 0, a0 = 0) {
  return Array.from({ length: n }, (_, i) => { const a = a0 + i / n * Math.PI * 2; return [ox + Math.cos(a) * r, oz + Math.sin(a) * r, a]; });
}

function spawnsLine(list, x, z, dx, dz, n, faceYaw) { for (let i = 0; i < n; i++) list.push({ x: x + dx * (i - (n - 1) / 2), z: z + dz * (i - (n - 1) / 2), yaw: faceYaw }); }

// yaw that makes -Z face toward (tx,tz) from (x,z)
const faceTo = (x, z, tx = 0, tz = 0) => Math.atan2(-(tx - x), -(tz - z));


// Round gazebo (park): floor radius 3.8, 8 posts, rails between them except at the four doorways (N, E, S, W).
function gazebo(w, cx, cz) {
  const m = w.m, R0 = 3.8, RP = 3.55;
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(R0, R0, 0.3, 32), m.wood); floor.position.set(cx, 0.15, cz); floor.castShadow = floor.receiveShadow = true; w.scene.add(floor);
  for (const [hx, hz] of [[3.6, 1.4], [1.4, 3.6], [3.1, 2.4], [2.4, 3.1]]) w.box(cx, 0, cz, hx * 2, 0.3, hz * 2, null, { snow: false });   // round-ish step
  const lip = new THREE.Mesh(new THREE.TorusGeometry(R0, 0.06, 4, 40), m.white); lip.rotation.x = Math.PI / 2; lip.position.set(cx, 0.3, cz); w.scene.add(lip);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * Math.PI * 2, x = cx + Math.cos(a) * RP, z = cz + Math.sin(a) * RP;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.75, 8), m.white); post.position.set(x, 0.3 + 1.37, z); post.castShadow = true; w.scene.add(post);
    w.cyl(x, z, 0.16, 0, 3.05);
  }
  for (let i = 0; i < 8; i += 2) {              // rails on the four diagonal sides
    const a0 = (i + 0.5) / 8 * Math.PI * 2, a1 = (i + 1.5) / 8 * Math.PI * 2;
    for (const y of [0.75, 1.2]) {
      const rail = new THREE.Mesh(new THREE.TorusGeometry(RP, 0.05, 4, 12, a1 - a0), m.white);
      rail.rotation.set(Math.PI / 2, 0, a0); rail.position.set(cx, y, cz); w.scene.add(rail);
    }
    for (let k = 1; k < 6; k++) {
      const a = a0 + (a1 - a0) * k / 6, bx = cx + Math.cos(a) * RP, bz = cz + Math.sin(a) * RP;
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 5), m.white); bal.position.set(bx, 0.75, bz); w.scene.add(bal);
      w.cyl(bx, bz, 0.22, 0, 1.25);
    }
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.0, 2.3, 32), m.roofRed); roof.position.set(cx, 4.2, cz); roof.castShadow = true; w.scene.add(roof);
  const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(4.1, 1.7, 32), m.snow); roofSnow.position.set(cx, 4.62, cz); w.scene.add(roofSnow);
  const eave = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.0, 0.25, 32, 1, true), m.white); eave.position.set(cx, 3.1, cz); w.scene.add(eave);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), m.gold); ball.position.set(cx, 5.55, cz); w.scene.add(ball);
  w.cyl(cx, cz, 4.0, 3.0, 5.4, false);                                   // roof stops snowballs
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; w.icicle(cx + Math.cos(a) * 4.05, 3.0, cz + Math.sin(a) * 4.05, 0.9); }
  w.fairy(Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2; return [cx + Math.cos(a) * 4.1, 3.05, cz + Math.sin(a) * 4.1]; }), { sag: 0, spacing: 0.4 });
}

// A lumpy patch of slippery ice on the snow.
function icePatch(w, x, z, r) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2, rr = r * (1 + 0.12 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5)); shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
  const ice = new THREE.Mesh(new THREE.ShapeGeometry(shape), w.m.pond);
  ice.rotation.x = -Math.PI / 2; ice.position.set(x, 0.025, z); ice.receiveShadow = true; w.scene.add(ice);
  w.iceZones.push({ x, z, r: r * 0.95 });
}

// ---------- PARK ----------
function buildPark(w) {
  const m = w.m, H = 38;
  w.ground(220, m.snowGround);
  w.border(H);

  // Round gazebo: a round floor, 8 white posts, railings with four openings, a round snowy roof with icicles.
  gazebo(w, 0, 0);

  // Paths of lamp posts, benches, hedges for cover, snowmen.
  for (const [x, z] of ring(8, 13, 0, 0, Math.PI / 8)) lamp(w, x, z);
  for (const [x, z, a] of ring(6, 9.5, 0, 0, Math.PI / 6)) bench(w, x, z, -a + Math.PI / 2);
  for (const [x, z, rot] of [[-20, -8, 0], [-20, 8, 0], [20, -8, 0], [20, 8, 0], [-8, -22, 1], [8, -22, 1], [-8, 22, 1], [8, 22, 1], [-28, 0, 1], [28, 0, 1]]) {
    const along = rot === 1;
    w.box(x, 0, z, along ? 6 : 1.1, 1.1, along ? 1.1 : 6, m.pineDark, { snow: false });
    w.box(x, 1.1, z, along ? 6 : 1.1, 0.15, along ? 1.1 : 6, m.snow, { snow: true, collide: false });
  }
  snowman(w, -15, -16, 0.6); snowman(w, 16, 15, -2.4); snowman(w, 17, -17, -0.8);

  // Frozen pond (no snow to scoop on the ice).
  const pond = new THREE.Mesh(new THREE.CircleGeometry(6, 28), m.pond);
  pond.rotation.x = -Math.PI / 2; pond.position.set(-16, 0.02, 18); pond.receiveShadow = true; w.scene.add(pond);
  w.iceZones.push({ x: -16, z: 18, r: 6 });
  // A slippery ice patch beside the gazebo (between the benches)
  icePatch(w, 7.2, 0, 3.0);

  // Trees with icicles, kept away from the middle.
  const spots = [[-30, -28], [-24, -30], [-32, -16], [-27, 30], [-33, 22], [27, -30], [32, -22], [24, -26], [30, 28], [25, 33], [33, 16],
    [-12, -32], [12, -31], [0, -34], [-4, 33], [10, 32], [-34, -6], [34, 6], [-22, -20], [22, 20], [-5, 16], [6, -15], [-14, 6], [14, -5]];
  spots.forEach(([x, z], i) => w.tree(x, z, 5 + (i % 4) * 0.8, 1.9 + (i % 3) * 0.3, i % 2 ? 2 : 1));

  spawnsLine(w.spawns.A, -32, 0, 0, 2.5, 8, faceTo(-32, 0));
  spawnsLine(w.spawns.B, 32, 0, 0, 2.5, 8, faceTo(32, 0));
  for (const [x, z] of ring(12, 26, 0, 0, 0.2)) w.spawns.all.push({ x, z, yaw: faceTo(x, z) });
}

// ---------- SNOW FORT (a mansion of snow and ice) ----------
// A wall along X (from x0 to x1 at z) or along Z, with doorways (full-height gaps)
// and windows (a low wall + lintel, leaving a gap you can throw through).
function wallRun(w, axis, a0, a1, c, { doors = [], windows = [], H = 3.6, T = 0.9, mat }) {
  const cuts = [...doors.map(p => ({ p, door: true })), ...windows.map(p => ({ p, door: false }))].sort((a, b) => a.p - b.p);
  const piece = (from, to, y0, h) => {
    if (to - from < 0.05) return;
    const mid = (from + to) / 2, len = to - from;
    if (axis === 'x') w.box(mid, y0, c, len, h, T, mat, { snow: true });
    else w.box(c, y0, mid, T, h, len, mat, { snow: true });
  };
  let cur = a0;
  for (const cut of cuts) {
    const hw = cut.door ? 1.3 : 1.1;
    piece(cur, cut.p - hw, 0, H);
    if (cut.door) piece(cut.p - hw, cut.p + hw, 2.7, H - 2.7);
    else { piece(cut.p - hw, cut.p + hw, 0, 1.2); piece(cut.p - hw, cut.p + hw, 2.2, H - 2.2); }
    cur = cut.p + hw;
  }
  piece(cur, a1, 0, H);
  // Crenellations (decoration only).
  for (let p = a0 + 0.6; p < a1; p += 1.6) {
    const geo = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, T), mat);
    if (axis === 'x') geo.position.set(p, H + 0.25, c); else { geo.position.set(c, H + 0.25, p); geo.rotation.y = Math.PI / 2; }
    geo.castShadow = true; w.scene.add(geo);
  }
}

function iceTower(w, x, z, r = 2.4, h = 6.5, y0 = 0) {
  const m = w.m;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, h, 14), m.snowBrick);
  body.position.set(x, y0 + h / 2, z); body.castShadow = body.receiveShadow = true; w.scene.add(body);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(r * 1.2, 3.2, 14), m.ice);
  roof.position.set(x, y0 + h + 1.6, z); w.scene.add(roof);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 0.03), m.red); flag.position.set(x + 0.36, y0 + h + 3.6, z); w.scene.add(flag);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2), m.metal); pole.position.set(x, y0 + h + 3.4, z); w.scene.add(pole);
  w.cyl(x, z, r, y0 - 0.5, y0 + h + 3);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; w.icicle(x + Math.cos(a) * (r + 0.12), y0 + 3.1, z + Math.sin(a) * (r + 0.12), 1); }
}

// ---------- SNOW FORT: a concentric castle of snow and ice ----------
// Frozen moat -> outer curtain wall (wall-walk + merlons, west/east gatehouses for the two teams, posterns, round corner
// towers) -> outer bailey -> taller inner wall (gates north/south, offset from the outer gates) -> inner ward -> central keep
// with a ground floor, a second floor and a battlemented roof, joined by stairs. Steps are 0.29 m (players step up 0.38 m
// on their own, so stairs need no special code) and every floor has an open stairwell over its stairs (there is no ceiling
// bump in the movement code, so a slab over a stair would push climbers off).

// A straight wall along X (axis 'x', centre line z = c) or along Z (axis 'z', x = c) from a0 to a1, bottom y0, height H,
// thickness T, with openings [{ p, hw, y0, y1 }] (centre along the wall, half width, bottom, top: doors start at the
// wall's bottom, windows higher up).
function wallHoles(w, axis, a0, a1, c, y0, H, T, holes, mat) {
  const piece = (from, to, b, h) => {
    if (to - from < 0.05 || h < 0.05) return;
    const mid = (from + to) / 2, len = to - from;
    if (axis === 'x') w.box(mid, b, c, len, h, T, mat, { snow: true }); else w.box(c, b, mid, T, h, len, mat, { snow: true });
  };
  let cur = a0;
  for (const o of [...holes].sort((a, b) => a.p - b.p)) {
    piece(cur, o.p - o.hw, y0, H);
    piece(o.p - o.hw, o.p + o.hw, y0, o.y0 - y0);
    piece(o.p - o.hw, o.p + o.hw, o.y1, y0 + H - o.y1);
    cur = o.p + o.hw;
  }
  piece(cur, a1, y0, H);
}
// Merlons (the solid teeth of a battlement) along a wall top at height y: they block people and snowballs, the gaps don't.
function merlons(w, axis, a0, a1, c, y, T, mat, h = 0.9) {
  for (let p = a0 + 0.5; p + 0.4 <= a1; p += 1.7) {
    if (axis === 'x') w.box(p + 0.4, y, c, 0.8, h, T, mat, { snow: true }); else w.box(c, y, p + 0.4, T, h, 0.8, mat, { snow: true });
  }
}
// A straight flight of solid steps: starts at (x0, z0), climbs along (dx, dz) (one of the axes), `width` wide, from y base
// to y top in 0.29 m rises and 0.5 m treads. Returns where the top step ends.
function stairs(w, x0, z0, dx, dz, width, base, top, mat) {
  const n = Math.ceil((top - base) / 0.3), rise = (top - base) / n, D = 0.5;
  for (let i = 0; i < n; i++) {
    const along = (i + 0.5) * D, h = rise * (i + 1);
    const cx = x0 + dx * along, cz = z0 + dz * along;
    if (dx) w.box(cx, base, cz, D, h, width, mat, { snow: true }); else w.box(cx, base, cz, width, h, D, mat, { snow: true });
  }
  return [x0 + dx * n * D, z0 + dz * n * D];
}
function squareTower(w, x, z, s, h, mat, y0 = 0) {
  w.box(x, y0, z, s, h, s, mat, { snow: true });
  for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {   // crenellated top (decor)
    const mm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.7), mat);
    mm.position.set(x + ox * (s / 2 - 0.35), y0 + h + 0.3, z + oz * (s / 2 - 0.35)); mm.castShadow = true; w.scene.add(mm);
  }
}
function flag(w, x, y, z, mat, len = 2.2) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len), w.m.metal); pole.position.set(x, y + len / 2, z); w.scene.add(pole);
  const f = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.04), mat); f.position.set(x + 0.58, y + len - 0.4, z); w.scene.add(f);
  w.cyl(x, z, 0.08, y, y + len);
}

function buildFort(w) {
  const m = w.m, mat = m.snowBrick, HALF = 44;
  // ---- the hill: plain -> slope up -> moat terrace (GO) -> outer bailey rising to the inner ward (GI) ----
  // Square rings to match the walls. The moat is a ditch cut into the terrace; the keep on the top is the highest point.
  const GO = 4.5, GI = 8.5, M0 = 27.5, M1 = 31.5, BR = 1.8;
  const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  w.hf = (x, z) => {
    const ax = Math.abs(x), az = Math.abs(z), d = Math.max(ax, az);
    if (d <= 13.6) return GI;                                                       // inner ward (flat)
    if (d < 20.4) return GO + (GI - GO) * sm((20.4 - d) / 6.8);                     // outer bailey slopes up to it
    if (d < M0 - 0.3) return GO;                                                    // flat strip inside + outside the outer wall
    if (d <= M1 + 0.3) return GO - 0.8 * sm(Math.min(d - (M0 - 0.3), M1 + 0.3 - d) / 0.6);   // moat ditch
    if (d <= 32.5) return GO;
    const s = Math.hypot(Math.max(ax - 32.5, 0), Math.max(az - 32.5, 0));        // outside: rounded slope down to the plain
    return GO * (1 - sm(s / 10.5));
  };
  const at = (x, z) => w.groundY(x, z);
  // a box standing on the hillside: bottom just under the lowest ground below it, top h above the highest
  const boxOn = (x, z, sx, h, sz, bmat, opts = { snow: true }) => {
    const { lo, hi } = w.baseUnder(x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2);
    return w.box(x, lo - 0.1, z, sx, h + hi - lo + 0.1, sz, bmat, opts);
  };
  w.ground(240, m.snowGround, 100);
  w.border(HALF);

  // ---- frozen moat (ice in the bottom of the ditch) with a wooden bridge in front of each main gate ----
  const iceY = GO - 0.78;
  const pondRect = (x0, x1, z0, z1) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m.pond);
    p.rotation.x = -Math.PI / 2; p.position.set((x0 + x1) / 2, iceY, (z0 + z1) / 2); p.receiveShadow = true; w.scene.add(p);
    w.iceZones.push({ x0, x1, z0, z1 });
  };
  for (const s of [-1, 1]) {
    pondRect(-M1, M1, s > 0 ? M0 : -M1, s > 0 ? M1 : -M0);                          // north + south strips (full width)
    const xa = s > 0 ? M0 : -M1, xb = s > 0 ? M1 : -M0;
    pondRect(xa, xb, -M0, -BR); pondRect(xa, xb, BR, M0);                            // west + east strips, gap for the bridge
    const L = M1 - M0 + 1.6, bx = s * (M0 + M1) / 2;
    w.box(bx, GO - 0.08, 0, L, 0.2, BR * 2, m.wood, { snow: false });               // deck, level with the terrace
    for (const z of [-BR, BR]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(L, 0.5, 0.12), m.woodDark || m.wood); rail.position.set(bx, GO + 0.37, z); w.scene.add(rail);
      for (const x of [bx - L / 2 + 0.2, bx, bx + L / 2 - 0.2]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.4, 0.16), m.woodDark || m.wood); post.position.set(x, GO - 0.6, z); w.scene.add(post); }
    }
  }

  // ---- outer curtain wall (on the terrace, y = GO) ----
  const O = 24, OT = 1.6, OH = 3.2, oc = O - OT / 2, oTop = GO + OH;
  const gate = { p: 0, hw: 1.6, y0: GO, y1: GO + 2.6 }, post = p => ({ p, hw: 0.9, y0: GO, y1: GO + 2.3 }), slit = p => ({ p, hw: 0.45, y0: GO + 1.2, y1: GO + 2.0 });
  wallHoles(w, 'x', -O, O, -oc, GO, OH, OT, [post(-10), slit(4), slit(-4)], mat);   // north
  wallHoles(w, 'x', -O, O, oc, GO, OH, OT, [post(10), slit(4), slit(-4)], mat);     // south
  wallHoles(w, 'z', -O, O, -oc, GO, OH, OT, [gate, slit(9), slit(-9)], mat);        // west (team A's gate)
  wallHoles(w, 'z', -O, O, oc, GO, OH, OT, [gate, slit(9), slit(-9)], mat);         // east (team B's gate)
  for (const s of [-1, 1]) {
    merlons(w, 'x', -O + 3, O - 3, s * (O - 0.2), oTop, 0.4, mat);
    merlons(w, 'z', -O + 3, O - 3, s * (O - 0.2), oTop, 0.4, mat);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) iceTower(w, sx * O, sz * O, 2.8, 5.4, GO);
  // gatehouses: two square towers standing out in front of each main gate, a banner over the arch
  for (const s of [-1, 1]) {
    for (const z of [-3.3, 3.3]) { squareTower(w, s * (O + 1.1), z, 3.2, 5.2, mat, GO); flag(w, s * (O + 1.1), GO + 5.2, z, s < 0 ? m.red : m.green); }
    w.fairy([[s * (O + 0.1), GO + 2.7, -1.6], [s * (O + 0.1), GO + 2.7, 1.6]], { sag: 0.3 });
  }
  // a stair up to the wall-walk on each side (against the inside face)
  const oi = O - OT;
  stairs(w, 3, -(oi - 0.6), 1, 0, 1.2, GO, oTop, mat);                               // north, climbing east
  stairs(w, -3, oi - 0.6, -1, 0, 1.2, GO, oTop, mat);                                // south, climbing west
  stairs(w, -(oi - 0.6), -6, 0, -1, 1.2, GO, oTop, mat);                             // west, climbing north
  stairs(w, oi - 0.6, 6, 0, 1, 1.2, GO, oTop, mat);                                  // east, climbing south

  // ---- outer bailey (the slope up to the inner wall): well, barrels, snow piles, a few pines ----
  const wy = w.baseUnder(-18.2, -15.8, 15.8, 18.2).lo;
  const well = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 1.6, 14), m.stone); well.position.set(-17, wy + 0.5, 17); w.scene.add(well);
  w.cyl(-17, 17, 1.15, wy - 0.3, wy + 1.3);
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.4, 0.15), m.wood); p.position.set(-17 + sx * 1.0, wy + 1.6, 17); w.scene.add(p); }
  const wroof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.9, 4), m.wood); wroof.position.set(-17, wy + 3.2, 17); wroof.rotation.y = Math.PI / 4; w.scene.add(wroof);
  for (const [x, z] of [[16, -17.5], [17.2, -17], [16.5, -16], [-18, -6], [18, 7]]) {
    const y = at(x, z) - 0.15, b = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 10), m.wood); b.position.set(x, y + 0.5, z); b.castShadow = true; w.scene.add(b);
    w.cyl(x, z, 0.42, y, y + 1.0);
  }
  for (const [x, z, sx, sz] of [[-18, 10, 2.4, 1.2], [18, -10, 2.4, 1.2], [-8, -18, 1.2, 2.4], [8, 18, 1.2, 2.4], [0, -18.5, 2.6, 1.1], [0, 18.5, 2.6, 1.1], [-18.5, 0, 1.1, 2.6], [18.5, 0, 1.1, 2.6]]) {
    boxOn(x, z, sx, 1.0, sz, mat);
  }
  [[-19, -19], [19, 19]].forEach(([x, z]) => w.tree(x, z, 5, 1.8, 2));

  // ---- inner wall (taller, on the hilltop y = GI), gates north + south ----
  const I = 13, IT = 1.6, IH = 4.2, ic = I - IT / 2, iTop = GI + IH;
  const igate = { p: 0, hw: 1.5, y0: GI, y1: GI + 2.8 }, win = p => ({ p, hw: 0.55, y0: GI + 1.2, y1: GI + 2.2 });
  wallHoles(w, 'x', -I, I, -ic, GI, IH, IT, [igate, win(-7), win(7)], mat);          // north
  wallHoles(w, 'x', -I, I, ic, GI, IH, IT, [igate, win(-7), win(7)], mat);           // south
  wallHoles(w, 'z', -I, I, -ic, GI, IH, IT, [win(6), win(-7)], mat);                 // west
  wallHoles(w, 'z', -I, I, ic, GI, IH, IT, [win(-6), win(7)], mat);                  // east
  for (const s of [-1, 1]) {
    merlons(w, 'x', -I + 2, I - 2, s * (I - 0.2), iTop, 0.4, mat);
    merlons(w, 'z', -I + 2, I - 2, s * (I - 0.2), iTop, 0.4, mat);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) squareTower(w, sx * (I - 0.9), sz * (I - 0.9), 3.6, 5.4, mat, GI - 0.3);
  for (const s of [-1, 1]) w.fairy([[-1.5, GI + 2.9, s * (I + 0.05)], [1.5, GI + 2.9, s * (I + 0.05)]], { sag: 0.3 });
  const ii = I - IT;
  stairs(w, -(ii - 0.6), 2, 0, -1, 1.2, GI, iTop, mat);                               // west, climbing north
  stairs(w, ii - 0.6, -2, 0, 1, 1.2, GI, iTop, mat);                                  // east, climbing south

  // ---- central keep on the summit: ground floor, second floor, roof ----
  const K = 4.5, KT = 0.7, F1 = GI + 3.2, F2 = GI + 6.4, KH = 6.4, kc = K - KT / 2, ki = K - KT;
  const kdoor = { p: 0, hw: 1.1, y0: GI, y1: GI + 2.5 }, kw1 = p => ({ p, hw: 0.5, y0: GI + 1.2, y1: GI + 2.2 }), kw2 = p => ({ p, hw: 0.55, y0: F1 + 1.1, y1: F1 + 2.2 });
  wallHoles(w, 'x', -K, K, kc, GI, KH, KT, [kdoor, kw2(-2), kw2(2)], mat);           // south: the door
  wallHoles(w, 'x', -K, K, -kc, GI, KH, KT, [kw1(0), kw2(-2), kw2(2)], mat);         // north
  wallHoles(w, 'z', -ki, ki, -kc, GI, KH, KT, [kw2(-1.5), kw2(1.5)], mat);           // west (stairs inside)
  wallHoles(w, 'z', -ki, ki, kc, GI, KH, KT, [kw1(0), kw2(-1.5), kw2(1.5)], mat);    // east
  // second floor (wooden planks), open over the first stair
  w.box((-2.4 + ki) / 2, F1 - 0.2, 0, ki + 2.4, 0.2, ki * 2, m.wood, { snow: false });
  w.box((-ki - 2.4) / 2, F1 - 0.2, (-ki - 2.2) / 2, ki - 2.4, 0.2, ki - 2.2, m.wood, { snow: false });
  stairs(w, -ki + 0.6, 3.3, 0, -1, 1.2, GI, F1, m.wood);                              // ground -> second floor (west side)
  // roof, open over the second stair
  w.box((-ki + 2.4) / 2, F2 - 0.2, 0, ki + 2.4, 0.2, ki * 2, mat, { snow: true });
  w.box((ki + 2.4) / 2, F2 - 0.2, (ki + 2.2) / 2, ki - 2.4, 0.2, ki - 2.2, mat, { snow: true });
  stairs(w, ki - 0.6, -3.3, 0, 1, 1.2, F1, F2, m.wood);                               // second floor -> roof (east side)
  // battlement round the roof, a flag in the middle, icicles hanging from the roof edge, lights
  for (const s of [-1, 1]) { merlons(w, 'x', -K, K, s * (K - 0.2), F2, 0.4, mat, 1.0); merlons(w, 'z', -K + 0.4, K - 0.4, s * (K - 0.2), F2, 0.4, mat, 1.0); }
  flag(w, 0, F2, 0, m.gold, 3.2);
  for (const s of [-1, 1]) for (const p of [-3, -1, 1, 3]) { w.icicle(p, F2 - 0.3, s * (K + 0.15), 1); w.icicle(s * (K + 0.15), F2 - 0.3, p, 1); }
  w.fairy([[-K, F2 - 0.1, K + 0.05], [K, F2 - 0.1, K + 0.05]], { sag: 0.4 });
  w.fairy([[-K, F2 - 0.1, -K - 0.05], [K, F2 - 0.1, -K - 0.05]], { sag: 0.4 });
  // inner ward cover
  for (const [x, z, sx, sz] of [[-8, -8, 1.2, 2.2], [8, 8, 1.2, 2.2], [-8, 8, 2.2, 1.2], [8, -8, 2.2, 1.2]]) w.box(x, GI, z, sx, 1.0, sz, mat, { snow: true });

  // ---- icicles on the outside of the curtain wall (to grab and bonk with) ----
  for (let p = -19; p <= 19; p += 3.1) for (const s of [-1, 1]) {
    if (Math.abs(p) > 2.5) w.icicle(s * (O + 0.15), oTop - 0.3, p, 1);
    if (Math.abs(p - 10 * s) > 1.5) w.icicle(p, oTop - 0.3, s * (O + 0.15), 1);
  }

  // ---- outside: drifts and pines on the slope and the plain ----
  for (const [x, z, sx, sz] of [[-36, -12, 1.2, 4], [-36, 12, 1.2, 4], [36, -12, 1.2, 4], [36, 12, 1.2, 4], [-12, -36, 4, 1.2], [12, 36, 4, 1.2], [14, -36, 4, 1.2], [-14, 36, 4, 1.2]]) {
    boxOn(x, z, sx, 1.0, sz, mat);
  }
  [[-38, -36], [-34, 38], [38, 35], [37, -38], [-40, 24], [40, -24], [-22, 39], [22, -40], [-40, -4], [40, 6]].forEach(([x, z]) => w.tree(x, z, 5.5, 2.1, 2));

  // ---- NPC route guide ----
  // On the ground the castle is rings (outside, outer bailey, inner ward, keep) joined only by gates: an NPC whose goal is in
  // another ring walks to the nearest gate of the wall in between, lines up with it, then goes through.
  const gates = [
    [{ x: -O + OT / 2, z: 0, nx: 1, nz: 0 }, { x: O - OT / 2, z: 0, nx: -1, nz: 0 }, { x: -10, z: -O + OT / 2, nx: 0, nz: 1 }, { x: 10, z: O - OT / 2, nx: 0, nz: -1 }],
    [{ x: 0, z: -ic, nx: 0, nz: 1 }, { x: 0, z: ic, nx: 0, nz: -1 }],
    [{ x: 0, z: kc, nx: 0, nz: -1 }],
  ];
  const ringOf = (x, z) => { const ax = Math.abs(x), az = Math.abs(z), d = Math.max(ax, az); return d > oc ? 0 : d > ic ? 1 : (ax < kc && az < kc) ? 3 : 2; };
  // Inside one ring the way can still be blocked: by the keep (inner ward), by the inner wall and its corner towers (outer
  // bailey) or by the whole castle (outside). Then go round by the nearest free corner of that square.
  // KB = half-size of the square in the way, C = where its corner waypoints are.
  const squares = [{ KB: O + 0.3, C: 34 },   // (outside: corners past the moat, off the ice; at 29.5 NPCs slid back and forth over the icy corner)
                   { KB: I + 1.4, C: 15.2 }, { KB: K + 0.7, C: K + 1.3 }];
  const crosses = (p, q, KB) => {                                     // does the segment p -> q pass through the square?
    let t0 = 0, t1 = 1;
    for (const [o, d] of [[p.x, q.x - p.x], [p.z, q.z - p.z]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) >= KB) return false; continue; }
      let ta = (-KB - o) / d, tb = (KB - o) / d; if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 >= t1) return false;
    }
    return true;
  };
  const roundSquare = (p, q) => {
    const ra = ringOf(p.x, p.z);
    // Going in through a gate: straight on. Going OUT (to a gate in the wall round this ring) still goes round this
    // ring's obstacle: aiming straight at the outer gate from the keep door used to walk back into the keep, and out, and in.
    if (ra === 3 || ringOf(q.x, q.z) > ra) return q;
    const { KB, C } = squares[ra];
    if (!crosses(p, q, KB)) return q;
    // Close to the obstacle (inside its square, which is a bit bigger than the walls): plan from / to just off that side
    // of it. Both ends, or an NPC by the wall and a goal by the same wall kept hopping between "corner" and "goal".
    const offSide = a => Math.abs(a.x) > Math.abs(a.z) ? { x: Math.sign(a.x) * (KB + 0.01), z: a.z } : { x: a.x, z: Math.sign(a.z) * (KB + 0.01) };
    const inSq = a => Math.abs(a.x) < KB && Math.abs(a.z) < KB, q0 = q;
    if (inSq(p)) p = offSide(p);
    if (inSq(q)) q = offSide(q);
    if (!crosses(p, q, KB)) return q0;
    // Via one corner, or two neighbouring corners when the goal is still hidden from the first (diagonally across).
    // Once at a corner, head for whatever comes after it: picking only the nearest corner used to send an NPC that had
    // reached a corner, with the goal still behind the square, back to that same corner, so it ran back and forth on the spot.
    const cs = [[-C, -C], [C, -C], [-C, C], [C, C]].map(([x, z]) => ({ x, z })), hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    let best = null, bd = Infinity;
    for (const c of cs) {
      if (crosses(p, c, KB)) continue;
      const pc = hyp(p, c);
      const legs = !crosses(c, q, KB) ? [{ next: q, d: hyp(c, q) }]
        : cs.filter(c2 => (c2.x === c.x) !== (c2.z === c.z) && !crosses(c2, q, KB)).map(c2 => ({ next: c2, d: 2 * C + hyp(c2, q) }));
      for (const l of legs) {
        if (pc + l.d < bd) { bd = pc + l.d; best = pc < 0.8 ? l.next : c; }
      }
    }
    if (!best || best === q) return q0;
    return { x: best.x, z: best.z, via: true };
  };
  const groundNav = (p, goal) => { const q = ringNav(p, goal); return roundSquare(p, q); };
  const ringNav = (p, goal) => {
    const a = ringOf(p.x, p.z), b = ringOf(goal.x, goal.z);
    if (a === b) return goal;
    const wall = b > a ? a : a - 1, s = b > a ? 1 : -1;               // s: +1 going in (along the gate's normal), -1 going out
    let g = null, bd = Infinity;
    for (const q of gates[wall]) { const d = Math.hypot(q.x - p.x, q.z - p.z) + Math.hypot(goal.x - q.x, goal.z - q.z); if (d < bd) { bd = d; g = q; } }
    const lat = Math.abs((p.x - g.x) * g.nz - (p.z - g.z) * g.nx);   // how far off the gate's centre line
    const out = wall === 0 && s < 0 ? 4.2 : 2.4, inn = wall === 0 && s > 0 ? 4.2 : 2.4;   // outside the outer gates: clear of the gatehouse
    const k = lat < 0.45 ? out : -inn;                                 // lined up: through to the far side; else to the near side
    return { x: g.x + g.nx * s * k, z: g.z + g.nz * s * k, via: true };
  };
  // Raised levels, each reached by one stair from its parent level: the four outer wall-walks, the two inner wall-walks
  // with stairs, the keep's second floor and its roof. A stair: from (x0, z0) climbing along (dx, dz), base -> top;
  // (ox, oz) = the way to step off the top step onto the level. inside(p) = is p on this level.
  const levels = {};
  const level = (name, parent, x0, z0, dx, dz, base, top, ox, oz, inside) => {
    const L = Math.ceil((top - base) / 0.3) * 0.5, ex = x0 + dx * (L - 0.25), ez = z0 + dz * (L - 0.25);
    const xa = x0, xb = x0 + dx * L, za = z0, zb = z0 + dz * L;
    levels[name] = {
      name, parent, base, inside,
      bottom: { x: x0 - dx * 0.7, z: z0 - dz * 0.7 }, topEnd: { x: ex, z: ez }, entry: { x: ex + ox * 1.3, z: ez + oz * 1.3 },
      rect: { x0: Math.min(xa, xb) - (dx ? 0 : 0.6), x1: Math.max(xa, xb) + (dx ? 0 : 0.6), z0: Math.min(za, zb) - (dz ? 0 : 0.6), z1: Math.max(za, zb) + (dz ? 0 : 0.6) },
    };
  };
  const onOW = p => p.y > oTop - 0.6, onIW = p => p.y > iTop - 0.6, inKeep = p => Math.abs(p.x) < kc && Math.abs(p.z) < kc;
  level('owN', 'ground', 3, -(oi - 0.6), 1, 0, GO, oTop, 0, -1, p => onOW(p) && p.z > -O && p.z < -oi + 0.2 && Math.abs(p.x) < 21);
  level('owS', 'ground', -3, oi - 0.6, -1, 0, GO, oTop, 0, 1, p => onOW(p) && p.z < O && p.z > oi - 0.2 && Math.abs(p.x) < 21);
  level('owW', 'ground', -(oi - 0.6), -6, 0, -1, GO, oTop, -1, 0, p => onOW(p) && p.x > -O && p.x < -oi + 0.2 && Math.abs(p.z) < 21);
  level('owE', 'ground', oi - 0.6, 6, 0, 1, GO, oTop, 1, 0, p => onOW(p) && p.x < O && p.x > oi - 0.2 && Math.abs(p.z) < 21);
  level('iwW', 'ground', -(ii - 0.6), 2, 0, -1, GI, iTop, -1, 0, p => onIW(p) && p.x > -I && p.x < -ii + 0.2 && Math.abs(p.z) < 10.5);
  level('iwE', 'ground', ii - 0.6, -2, 0, 1, GI, iTop, 1, 0, p => onIW(p) && p.x < I && p.x > ii - 0.2 && Math.abs(p.z) < 10.5);
  level('keep2', 'ground', -ki + 0.6, 3.3, 0, -1, GI, F1, 0, -1, p => inKeep(p) && p.y > F1 - 0.4 && p.y < F2 - 0.4);
  level('roof', 'keep2', ki - 0.6, -3.3, 0, 1, F1, F2, 0, 1, p => inKeep(p) && p.y >= F2 - 0.4);
  const levelOf = p => {
    if (p.y === undefined) return { level: 'ground' };
    for (const L of Object.values(levels)) {
      const r = L.rect;
      if (p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && p.y > L.base + 0.15 && p.y < L.base + 5) return { stair: L };
    }
    for (const L of Object.values(levels)) if (L.inside(p)) return { level: L.name };
    return { level: 'ground' };
  };
  const chain = n => { const c = []; for (let k = n; k; k = k === 'ground' ? null : levels[k].parent) c.push(k); return c; };
  const near = (p, q, r = 0.6) => Math.hypot(p.x - q.x, p.z - q.z) < r;
  const via = q => ({ x: q.x, z: q.z, via: true });
  w.navLevel = p => { const l = levelOf(p); return l.stair ? 'stair' : l.level; };
  w.nav = (p, goal) => {
    const A = levelOf(p), B0 = levelOf(goal);
    const B = { level: B0.stair ? B0.stair.parent : B0.level }, cb = chain(B.level);   // a goal on a stair counts as the level the stair starts from
    if (A.stair) {                                                    // on a stair: carry on up, or go back down
      const L = A.stair;
      if (cb.includes(L.name)) return near(p, L.topEnd) ? via(L.entry) : via(L.topEnd);
      return via(L.bottom);
    }
    const la = A.level;
    if (la === B.level) return la === 'ground' ? groundNav(p, goal) : goal;
    const i = cb.indexOf(la);
    if (i > 0) {                                                      // the goal is above: go to the next stair up
      const C = levels[cb[i - 1]];
      if (near(p, C.bottom)) return via(C.topEnd);
      return via(la === 'ground' ? groundNav(p, C.bottom) : C.bottom);
    }
    const L = levels[la];                                             // the goal is elsewhere: go down this level's stair
    if (!L) return groundNav(p, goal);
    return near(p, L.entry) ? via(L.topEnd) : via(L.entry);
  };
  // Lookout spots NPCs sometimes climb to (yaw = which way to look out).
  w.perches = [
    { x: 12, y: oTop, z: -oc, yaw: 0 }, { x: -12, y: oTop, z: oc, yaw: Math.PI }, { x: -oc, y: oTop, z: -15, yaw: Math.PI / 2 }, { x: oc, y: oTop, z: 15, yaw: -Math.PI / 2 },
    { x: -ic, y: iTop, z: -8, yaw: Math.PI / 2 }, { x: ic, y: iTop, z: 8, yaw: -Math.PI / 2 },
    { x: 1.5, y: F1, z: -3.2, yaw: 0 }, { x: 1.5, y: F1, z: 3.2, yaw: Math.PI },
    { x: -2.5, y: F2, z: -2.5, yaw: Math.PI / 4 }, { x: -2.5, y: F2, z: 2.5, yaw: Math.PI * 0.75 },
  ];

  spawnsLine(w.spawns.A, -38, 0, 0, 2.6, 8, faceTo(-38, 0));
  spawnsLine(w.spawns.B, 38, 0, 0, 2.6, 8, faceTo(38, 0));
  for (const [x, z] of [...ring(8, 37, 0, 0, 0.4), [-21, -12], [21, 12], [-12, 21], [12, -21], [-9, 0], [9, 0], [0, -9.5], [0, 9.5], [0, 2]]) {
    w.spawns.all.push({ x, z, yaw: faceTo(x, z) });
  }
}

// ---------- SNOW VILLAGE (igloos and log cabins) ----------
function cabin(w, x, z, rotated) {
  const m = w.m;
  const L = 7, D = 5, Hw = 2.8; // length along X (or Z when rotated), depth, wall height
  const sx = rotated ? D : L, sz = rotated ? L : D;
  w.box(x, 0, z, sx, Hw, sz, m.log);
  const g = new THREE.Group();
  // gable roof: two slanted slabs, red with a snow layer
  const slope = 0.6, half = D / 2 + 0.5, slabLen = half / Math.cos(slope);
  for (const s of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(L + 0.8, 0.2, slabLen), m.roofRed);
    slab.position.set(0, Hw + Math.tan(slope) * half / 2, s * half / 2); slab.rotation.x = s * slope; g.add(slab);
    const sn = new THREE.Mesh(new THREE.BoxGeometry(L + 0.85, 0.18, slabLen * 0.98), m.snow);
    sn.position.set(0, Hw + Math.tan(slope) * half / 2 + 0.17, s * half / 2 - s * 0.06); sn.rotation.x = s * slope; g.add(sn);
  }
  // gable ends
  const tri = new THREE.Shape(); tri.moveTo(-D / 2, 0); tri.lineTo(D / 2, 0); tri.lineTo(0, Math.tan(slope) * D / 2); tri.lineTo(-D / 2, 0);
  for (const s of [-1, 1]) {
    const gable = new THREE.Mesh(new THREE.ShapeGeometry(tri), m.wood); gable.material.side = THREE.DoubleSide;
    gable.rotation.y = Math.PI / 2; gable.position.set(s * L / 2, Hw, 0); g.add(gable);
  }
  // chimney, door, glowing windows, wreath
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2, 0.7), m.stone); ch.position.set(L / 2 - 1.2, Hw + 1.2, -0.8); g.add(ch);
  const chs = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.15, 0.75), m.snow); chs.position.set(L / 2 - 1.2, Hw + 2.25, -0.8); g.add(chs);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2, 0.08), m.woodDark); door.position.set(0, 1, D / 2 + 0.03); g.add(door);
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 6, 12), m.pine); wreath.position.set(0, 1.55, D / 2 + 0.1); g.add(wreath);
  for (const wx of [-2.3, 2.3]) for (const s of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.06), m.windowGlow); win.position.set(wx, 1.5, s * (D / 2 + 0.02)); g.add(win);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.2), m.snow); sill.position.set(wx, 1.02, s * (D / 2 + 0.08)); g.add(sill);
  }
  shadowAll(g); w.add(g, x, 0, z, rotated ? Math.PI / 2 : 0);
  // roof blocks snowballs
  w.box(x, Hw, z, sx + 0.6, Math.tan(slope) * half, sz + 0.6, null, { move: false });
  // icicles under both eaves, plus fairy lights
  const eaveOut = D / 2 + 0.55;
  for (let i = -L / 2 + 0.7; i <= L / 2 - 0.5; i += 1.15) for (const s of [-1, 1]) {
    if (rotated) w.icicle(x + s * eaveOut, Hw + 0.05, z + i, 1); else w.icicle(x + i, Hw + 0.05, z + s * eaveOut, 1);
  }
  const ey = Hw + 0.12;
  if (rotated) w.fairy([[x + eaveOut, ey, z - L / 2], [x + eaveOut, ey, z + L / 2]], { sag: 0.15 });
  else w.fairy([[x - L / 2, ey, z + eaveOut], [x + L / 2, ey, z + eaveOut]], { sag: 0.15 });
}

function igloo(w, x, z, rotY, r = 2.2) {
  const m = w.m, g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.snowBrick); g.add(dome);
  const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.6, 12, 1, false, 0, Math.PI), m.snowBrick);
  tunnel.rotation.z = Math.PI / 2; tunnel.rotation.y = Math.PI / 2; tunnel.position.set(0, 0, r - 0.1); g.add(tunnel);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.6, 12, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x1d2633 }));
  hole.position.set(0, 0.01, r + 0.71); g.add(hole);
  shadowAll(g); w.add(g, x, 0, z, rotY);
  w.cyl(x, z, r * 0.92, 0, r * 0.85);
  w.cyl(x + Math.sin(rotY) * (r + 0.3), z + Math.cos(rotY) * (r + 0.3), 0.8, 0, 0.85);
}

function buildVillage(w) {
  const m = w.m, H = 42;
  w.ground(220, m.snowGround);
  w.border(H);
  // Central plaza with the big tree.
  const big = makePineTree(m, 11, 3.6); w.add(big, 0, 0, 0);
  w.cyl(0, 0, 0.45, 0, 2); w.cyl(0, 0, 2.2, 1.9, 11, false);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), m.gold); star.position.set(0, 10.9, 0); w.scene.add(star);
  for (let k = 0; k < 4; k++) {
    const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2 * 1.6 + k; const y = 1.6 + k * 2.1 + i / 40 * 1.8; const rr = 3.6 * (1 - (y - 1.1) / 9.5) + 0.2; pts.push([Math.cos(a) * rr, y, Math.sin(a) * rr]); }
    w.fairy(pts, { sag: 0, spacing: 0.5, size: 0.065 });
  }
  for (const [x, z] of ring(6, 6.5, 0, 0, 0.5)) lamp(w, x, z);
  // Presents under the tree.
  [[1.8, 1.2, m.red], [-1.6, 1.4, m.green], [0.4, -2, m.gold], [-1.2, -1.6, m.red]].forEach(([x, z, mat]) => w.box(x, 0, z, 0.7, 0.55, 0.7, mat));

  // Log cabins around the plaza.
  cabin(w, -16, -14, false); cabin(w, 16, -14, false); cabin(w, -16, 14, false); cabin(w, 16, 14, false);
  cabin(w, -30, 0, true); cabin(w, 30, 0, true);
  // Igloos in between.
  igloo(w, 0, -17, 0); igloo(w, 0, 17, Math.PI); igloo(w, -27, -24, 0.6); igloo(w, 27, 24, 3.7);
  igloo(w, -27, 24, 2.5); igloo(w, 27, -24, -0.6); igloo(w, -8, 30, Math.PI); igloo(w, 8, -30, 0);
  // Woodpiles and fences for cover.
  for (const [x, z, along] of [[-8, -8, true], [8, 8, true], [-9, 9, false], [9, -9, false], [-22, -6, false], [22, 6, false]]) {
    w.box(x, 0, z, along ? 2.6 : 1.1, 1.0, along ? 1.1 : 2.6, m.log);
    w.box(x, 1.0, z, along ? 2.6 : 1.1, 0.12, along ? 1.1 : 2.6, m.snow, { collide: false });
  }
  for (const [x, z, along] of [[-22, -32, true], [22, 32, true], [-36, -14, false], [36, 14, false]]) {
    w.box(x, 0, z, along ? 8 : 0.2, 1.0, along ? 0.2 : 8, m.wood);
  }
  [[-35, -35], [35, -35], [-35, 35], [35, 35], [-14, -32], [14, 32], [-38, 8], [38, -8], [-20, 28], [20, -28]].forEach(([x, z], i) => w.tree(x, z, 5.5 + (i % 3), 2.1, 2));
  snowman(w, -6, 12, 2.5); snowman(w, 6, -12, -0.6);

  spawnsLine(w.spawns.A, 0, -36, 2.6, 0, 8, faceTo(0, -36));
  spawnsLine(w.spawns.B, 0, 36, 2.6, 0, 8, faceTo(0, 36));
  for (const [x, z] of [...ring(10, 33, 0, 0, 0.3), [-10, 0], [10, 0]]) w.spawns.all.push({ x, z, yaw: faceTo(x, z) });
}


// ---------- ICE RINK (a big outdoor skating rink) ----------
// A 64 x 32 m rink with low boards and four gates. The ice is slippery (shared/ice.js) and has no snow to scoop, so you
// skate out to the snow banks to reload. Cover on the ice: hockey goals, a warming tree island, snow-pile mounds.
function buildRink(w) {
  const m = w.m, H = 46, RX = 32, RZ = 16;
  w.ground(240, m.snowGround);
  w.border(H);
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RZ * 2), m.pond);
  ice.rotation.x = -Math.PI / 2; ice.position.y = 0.03; ice.receiveShadow = true; w.scene.add(ice);
  w.iceZones.push({ x0: -RX, x1: RX, z0: -RZ, z1: RZ });
  // painted lines (red centre line, blue lines, centre circle)
  const line = (x, z, sx, sz, c) => { const l = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 })); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.035, z); w.scene.add(l); };
  line(0, 0, 0.35, RZ * 2, 0xc0392b); line(-11, 0, 0.3, RZ * 2, 0x2f6fd0); line(11, 0, 0.3, RZ * 2, 0x2f6fd0);
  const circ = new THREE.Mesh(new THREE.RingGeometry(4.3, 4.6, 40), new THREE.MeshStandardMaterial({ color: 0x2f6fd0 })); circ.rotation.x = -Math.PI / 2; circ.position.y = 0.036; w.scene.add(circ);
  // boards: white with a red top rail, gates in the middle of each side and at both ends
  const board = (x, z, sx, sz) => { w.box(x, 0, z, sx, 1.05, sz, m.white); w.box(x, 1.05, z, sx + 0.04, 0.1, sz + 0.04, m.red, { collide: false }); };
  for (const s of [-1, 1]) {
    board(-RX / 2 - 2.2, s * RZ, RX - 4.4 + 0.01, 0.25); board(RX / 2 + 2.2, s * RZ, RX - 4.4, 0.25);   // long sides, 4.4 m gate in the middle
    board(s * RX, -RZ / 2 - 1.6, 0.25, RZ - 3.2); board(s * RX, RZ / 2 + 1.6, 0.25, RZ - 3.2);           // ends, gate in the middle
  }
  // hockey goals (cover), a tree island with a fence in the middle, snow mounds
  for (const s of [-1, 1]) {
    const gx = s * (RX - 5);
    w.box(gx + s * 0.6, 0, 0, 0.15, 1.2, 3.0, m.red);
    for (const z of [-1.5, 1.5]) w.box(gx, 0, z, 1.2, 1.2, 0.12, m.red);
    const net = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 2.9), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })); net.position.set(gx, 0.6, 0); w.scene.add(net);
  }
  const big = makePineTree(m, 9, 3); w.add(big, 0, 0, 0);
  w.cyl(0, 0, 2.2, 0, 2); w.cyl(0, 0, 1.6, 1.9, 9, false);
  const island = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.35, 24), m.snow); island.position.y = 0.17; w.scene.add(island);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), m.gold); star.position.set(0, 9, 0); w.scene.add(star);
  for (let k = 0; k < 3; k++) {
    const pts = []; for (let i = 0; i <= 36; i++) { const a = i / 36 * Math.PI * 3 + k * 2; const y = 1.4 + k * 2.2 + i / 36 * 2; const rr = 3 * (1 - (y - 1) / 8) + 0.2; pts.push([Math.cos(a) * rr, y, Math.sin(a) * rr]); }
    w.fairy(pts, { sag: 0, spacing: 0.5, size: 0.065 });
  }
  for (const [x, z] of [[-20, -8], [-20, 8], [20, -8], [20, 8], [-8, -10], [8, 10], [-6, 9], [6, -9]]) {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.snow); mound.scale.set(1.5, 0.9, 1.1); mound.position.set(x, 0, z); mound.castShadow = mound.receiveShadow = true; w.scene.add(mound);
    w.box(x, 0, z, 3.0, 1.05, 2.0, null, { snow: true });
  }
  // round the rink: lamp posts + strings of lights across, benches, a skate hut, trees, snowmen
  const lampsAt = [];
  for (let x = -RX; x <= RX; x += 16) for (const s of [-1, 1]) { lamp(w, x, s * (RZ + 2)); lampsAt.push([x, s * (RZ + 2)]); }
  for (let i = 0; i < lampsAt.length - 2; i += 2) {
    const [x0, z0] = lampsAt[i], [x1, z1] = lampsAt[i + 1];
    w.fairy([[x0, 3.6, z0], [x1, 3.6, z1]], { sag: 1.6, spacing: 0.5 });
  }
  for (const [x, z, r] of [[-12, -RZ - 4, 0], [12, -RZ - 4, 0], [-12, RZ + 4, Math.PI], [12, RZ + 4, Math.PI], [-RX - 4, -8, Math.PI / 2], [RX + 4, 8, -Math.PI / 2]]) bench(w, x, z, r);
  cabin(w, 0, -RZ - 9, false);           // the skate hut
  cabin(w, 0, RZ + 9, false);            // and the cocoa hut opposite
  snowman(w, -RX - 5, 12, 2.2); snowman(w, RX + 5, -12, -0.8); snowman(w, -26, -RZ - 6, 0.3);
  [[-40, -30], [40, -30], [-40, 30], [40, 30], [-24, -34], [24, 34], [-42, 0], [42, 0], [-30, 36], [30, -36], [0, -38], [0, 40]].forEach(([x, z], i) => w.tree(x, z, 5.5 + (i % 3), 2.1, 2));
  // getting on and off the ice: through the gates in the boards (middle of each side and each end)
  const gates = [{ x: 0, z: -RZ, nx: 0, nz: -1 }, { x: 0, z: RZ, nx: 0, nz: 1 }, { x: -RX, z: 0, nx: -1, nz: 0 }, { x: RX, z: 0, nx: 1, nz: 0 }];
  const inRink = p => Math.abs(p.x) < RX && Math.abs(p.z) < RZ;
  w.rinkInside = (x, z, m = 3) => ({ x: Math.max(-RX + m, Math.min(RX - m, x)), z: Math.max(-RZ + m, Math.min(RZ - m, z)) });
  // Off the ice, the rink (boards) is in the way: go round it by its corners, by two when the goal is diagonally across.
  // Without this, an NPC that had just come out through a gate and wanted the far side walked straight back in, and out.
  const BX = RX + 0.6, BZ = RZ + 0.6, CX = RX + 2.6, CZ = RZ + 2.6;
  const crossesRink = (p, q) => {
    let t0 = 0, t1 = 1;
    for (const [o, d, K] of [[p.x, q.x - p.x, BX], [p.z, q.z - p.z, BZ]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) >= K) return false; continue; }
      let ta = (-K - o) / d, tb = (K - o) / d; if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 >= t1) return false;
    }
    return true;
  };
  const offRink = a => (Math.abs(a.x) < BX && Math.abs(a.z) < BZ) ? (Math.abs(a.x) - RX > Math.abs(a.z) - RZ ? { x: Math.sign(a.x) * (BX + 0.01), z: a.z } : { x: a.x, z: Math.sign(a.z) * (BZ + 0.01) }) : a;
  const roundRink = (p0, q0) => {
    const p = offRink(p0), q = offRink(q0);
    if (!crossesRink(p, q)) return q0;
    const cs = [[-CX, -CZ], [CX, -CZ], [-CX, CZ], [CX, CZ]].map(([x, z]) => ({ x, z })), hyp = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    let best = null, bd = Infinity;
    for (const c of cs) {
      if (crossesRink(p, c)) continue;
      const pc = hyp(p, c);
      const legs = !crossesRink(c, q) ? [{ next: q, d: hyp(c, q) }] : cs.filter(c2 => (c2.x === c.x) !== (c2.z === c.z) && !crossesRink(c2, q)).map(c2 => ({ next: c2, d: hyp(c, c2) + hyp(c2, q) }));
      for (const l of legs) if (pc + l.d < bd) { bd = pc + l.d; best = pc < 0.8 ? l.next : c; }
    }
    if (!best || best === q) return q0;
    return { x: best.x, z: best.z, via: true };
  };
  w.nav = (p, goal) => {
    const a = inRink(p), b = inRink(goal);
    if (a && b) return goal;
    if (!a && !b) return roundRink(p, goal);
    let best = null, bd = Infinity;
    for (const g of gates) { const d = Math.hypot(g.x - p.x, g.z - p.z) + Math.hypot(g.x - goal.x, g.z - goal.z); if (d < bd) { bd = d; best = g; } }
    const s = a ? -1 : 1;                                   // -1: we're on the ice, going out
    const along = (p.x - best.x) * best.nx + (p.z - best.z) * best.nz, lat = best.nx ? Math.abs(p.z - best.z) : Math.abs(p.x - best.x);
    if (lat < 1.5 && along * s > -0.5 && along * s < 2.6) return { x: best.x - best.nx * 2.5 * s, z: best.z - best.nz * 2.5 * s, via: true };   // in the gate: through it
    const mouth = { x: best.x + best.nx * 1.8 * s, z: best.z + best.nz * 1.8 * s, via: true };                                                  // to the gate mouth on our side
    if (a) return mouth;
    const r = roundRink(p, mouth); return r === mouth ? mouth : r;                                                                               // (outside: round the rink to it)
  };
  spawnsLine(w.spawns.A, -40, 0, 0, 2.6, 8, faceTo(-40, 0));
  spawnsLine(w.spawns.B, 40, 0, 0, 2.6, 8, faceTo(40, 0));
  for (const [x, z] of [...ring(12, 38, 0, 0, 0.25), [-16, 0], [16, 0], [0, -12], [0, 12]]) w.spawns.all.push({ x, z, yaw: faceTo(x, z) });
}

export const MAPS = {
  park: { name: 'Park', blurb: 'Open snowy park with pine trees, hedges and a gazebo to hide behind.', build: buildPark, sky: { top: 0x9d8fd0, horizon: 0xe6dcef } },
  fort: { name: 'Snow Fort', blurb: 'A snow castle on a hill: frozen moat, outer and inner walls with ramparts, and a two-storey keep on the summit.', build: buildFort, sky: { top: 0x8f9bd6, horizon: 0xdde4f3 } },
  rink: { name: 'Ice Rink', blurb: 'A huge outdoor skating rink, icicles only: right-click the ice to chip one out, then skate in and bonk.', build: buildRink, sky: { top: 0x8a94d0, horizon: 0xe8dcec } },
  village: { name: 'Snow Village', blurb: 'Igloos and log cabins around a big Christmas tree. Icicles on every roof.', build: buildVillage, sky: { top: 0xa08cc8, horizon: 0xf0d8d8 } },
};
