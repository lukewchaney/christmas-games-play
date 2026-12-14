// Recast / Detour navigation (recast-navigation-js, MIT, vendor/recast-navigation.mjs): builds a navmesh from the
// World's boxes, cylinders and ground, with dug snow forts as tile-cache obstacles. Same path() answer as grid.js, plus
// a DetourCrowd for the Christmas Market shoppers. Loaded only when used (the library is ~0.8 MB).
let R = null;
export async function loadRecast() {
  if (!R) { R = await import('../../../vendor/recast-navigation.mjs'); await R.init(); }
  return R;
}

// Triangles of everything solid in the world (+ the ground). flat: market style (only things in the `band` heights,
// standing on the ground, count; they are raised to 3 m so their tops are never walked on).
function worldTriangles(world, half, { flat = false, band = [0.25, 1.4] } = {}) {
  const pos = [], idx = [];
  const v = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
  const quadUp = (a, b, c, d) => idx.push(a, b, d, a, d, c);           // a=(x0,z0) b=(x0,z1) c=(x1,z0) d=(x1,z1): faces up
  // ground
  const H = half + 1, step = world.hf ? 1 : H * 2;
  for (let x = -H; x < H - 1e-6; x += step) for (let z = -H; z < H - 1e-6; z += step) {
    const x1 = Math.min(H, x + step), z1 = Math.min(H, z + step);
    quadUp(v(x, world.groundY(x, z), z), v(x, world.groundY(x, z1), z1), v(x1, world.groundY(x1, z), z), v(x1, world.groundY(x1, z1), z1));
  }
  const box = (x0, y0, z0, x1, y1, z1) => {
    const a = v(x0, y0, z0), b = v(x0, y0, z1), c = v(x1, y0, z0), d = v(x1, y0, z1);
    const e = v(x0, y1, z0), f = v(x0, y1, z1), g = v(x1, y1, z0), h = v(x1, y1, z1);
    quadUp(e, f, g, h);                                                // top
    idx.push(a, e, g, a, g, c, c, g, h, c, h, d, d, h, f, d, f, b, b, f, e, b, e, a);   // sides
  };
  for (const b of world.boxes) {
    if (!b.move || b.building) continue;
    if (flat) { if (b.max.y <= band[0] || b.min.y >= band[1]) continue; box(b.min.x, 0, b.min.z, b.max.x, 3, b.max.z); }
    else box(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z);
  }
  for (const c of world.cyls) {
    if (!c.move) continue;
    if (flat && (c.y1 <= band[0] || c.y0 >= band[1])) continue;
    const y0 = flat ? 0 : c.y0, y1 = flat ? 3 : c.y1, n = 10, bot = [], top = [];
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, r = c.r / Math.cos(Math.PI / n); bot.push(v(c.x + Math.cos(a) * r, y0, c.z + Math.sin(a) * r)); top.push(v(c.x + Math.cos(a) * r, y1, c.z + Math.sin(a) * r)); }
    for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; idx.push(bot[k], top[k], top[k2], bot[k], top[k2], bot[k2]); }
    for (let k = 1; k < n - 1; k++) idx.push(top[0], top[k + 1], top[k]);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

export class RecastNav {
  // radius / height / climb in metres, like grid.js.
  static async create(world, opts) { await loadRecast(); return new RecastNav(world, opts); }
  constructor(world, { half, radius = 0.4, height = 1.75, climb = 0.42, flat = false, band, cs = 0.2, ch = 0.1 } = {}) {
    // Recast keeps the radius away from walls AND from drops; on 1.2 m stairs and wall-walks that leaves nothing at a
    // body's real radius, so the walk map uses a thinner person (the game's own collision keeps bodies off the walls).
    radius = +(new URLSearchParams(location.search).get('rr') || (flat ? radius : Math.min(radius, 0.2)));
    this.world = world; this.flat = flat;
    const t0 = performance.now();
    const { positions, indices } = worldTriangles(world, half, { flat, band });
    const res = R.generateTileCache(positions, indices, {
      cs, ch, tileSize: 48, expectedLayersPerTile: 8, maxObstacles: 256,
      walkableRadius: Math.ceil(radius / cs), walkableHeight: Math.ceil(height / ch), walkableClimb: Math.floor((flat ? 0.2 : climb) / ch),
      walkableSlopeAngle: 60, maxSimplificationError: 1.1, maxEdgeLen: 12, minRegionArea: 4, mergeRegionArea: 20, detailSampleDist: 3, detailSampleMaxError: 0.5,
    });
    if (!res.success) throw new Error('recast build failed: ' + res.error);
    this.tileCache = res.tileCache; this.navMesh = res.navMesh;
    this.query = new R.NavMeshQuery(this.navMesh);
    this.obstacles = new Map();
    this.buildMs = performance.now() - t0;
  }
  ext(y) { return y === undefined ? { x: 3, y: 30, z: 3 } : { x: 3, y: 1.6, z: 3 }; }
  // [{x, y, z}, ...] (corners, ending at the goal), or null.
  path(ax, ay, az, bx, by, bz) {
    const g = this.world.groundY.bind(this.world);
    const s = { x: ax, y: ay === undefined ? g(ax, az) : ay, z: az }, e = { x: bx, y: by === undefined ? g(bx, bz) : by, z: bz };
    const sp = this.query.findClosestPoint(s, { halfExtents: this.ext(ay) }), ep = this.query.findClosestPoint(e, { halfExtents: this.ext(by) });
    if (!sp.success || !ep.success || !sp.polyRef || !ep.polyRef) return null;
    const r = this.query.computePath(sp.point, ep.point, { halfExtents: { x: 0.5, y: 0.5, z: 0.5 } });
    if (!r.success || !r.path || r.path.length < 1) return null;
    const out = r.path.slice(1).map(p => ({ x: p.x, y: p.y, z: p.z }));
    if (!out.length) out.push({ x: ep.point.x, y: ep.point.y, z: ep.point.z });
    // a goal off the mesh by more than a couple of metres = no way there (partial paths stop short)
    const last = out[out.length - 1];
    if (Math.hypot(last.x - ep.point.x, last.z - ep.point.z) > 0.5) return null;
    return out;
  }
  snap(x, y, z) { const p = this.query.findClosestPoint({ x, y, z }, { halfExtents: { x: 3, y: 1, z: 3 } }); return p.success && p.polyRef ? p.point : null; }
  free(x, z, y) { const p = this.query.findClosestPoint({ x, y: y === undefined ? this.world.groundY(x, z) : y, z }, { halfExtents: { x: 0.05, y: 1, z: 0.05 } }); return p.success && !!p.polyRef && Math.hypot(p.point.x - x, p.point.z - z) < 0.05; }
  // dug snow forts
  addBox(key, b) {
    const top = b.building ? b.base + b.h : b.max.y;
    const r = this.tileCache.addBoxObstacle({ x: (b.min.x + b.max.x) / 2, y: (b.min.y + top) / 2, z: (b.min.z + b.max.z) / 2 }, { x: (b.max.x - b.min.x) / 2, y: (top - b.min.y) / 2, z: (b.max.z - b.min.z) / 2 }, 0);
    if (r.success) this.obstacles.set(key, r.obstacle);
    this.flush();
  }
  removeBox(key) { const o = this.obstacles.get(key); if (o) { this.tileCache.removeObstacle(o); this.obstacles.delete(key); this.flush(); } }
  flush() { for (let k = 0; k < 20; k++) { const u = this.tileCache.update(this.navMesh); if (u.upToDate) break; } }
}

// DetourCrowd wrapper: agents walk themselves along the navmesh and steer round each other.
export class RecastCrowd {
  constructor(nav, { maxAgents = 64, radius = 0.3 } = {}) {
    this.nav = nav; this.crowd = new R.Crowd(nav.navMesh, { maxAgents, maxAgentRadius: radius * 2 });
  }
  add(p, { radius = 0.3, speed = 1.2 } = {}) {
    return this.crowd.addAgent({ x: p.x, y: 0, z: p.z }, {
      radius, height: 1.7, maxSpeed: speed, maxAcceleration: 6, collisionQueryRange: radius * 12, pathOptimizationRange: radius * 30,
      separationWeight: 2, updateFlags: 1 | 2 | 4 | 8 | 16, obstacleAvoidanceType: 3, queryFilterType: 0,
    });
  }
  update(dt) { this.crowd.update(dt); }
}
