// Walk grid for NPCs (Snowball Fight + Christmas Market): the map cut into square cells, each cell holding every floor a
// person can stand on there (the ground, a wall-walk, a stair step, the keep's floors...). A floor counts when there is
// room for a standing person of `radius` on it (nothing solid within the radius between knee and head height).
// Neighbouring floors join when the step between them is small enough (up: `climb`, down: `drop`; hill ground joins any
// slope). A* finds a way through the floors, then the path is pulled tight into straight lines between corners.
//
// It reads the World's boxes / cylinders / ground height (snowball/maps.js) and can rebuild a patch when a snow fort is
// dug or knocked down (rebuild). `flat` = ground only (Christmas Market), with anything between `band` heights blocking.
export class LayerNav {
  constructor(world, { half, cell = 0.5, radius = 0.4, height = 1.75, climb = 0.42, drop = 0.6, flat = false, band = [0.25, 1.4], cost = null } = {}) {
    Object.assign(this, { world, half, cell, radius, height, climb, drop, flat, band, costFn: cost });
    this.n = Math.ceil(half * 2 / cell);
    const N = this.n * this.n;
    this.cells = new Array(N);               // per cell: array of floors {y, cost, ground}
    for (let k = 0; k < N; k++) this.cells[k] = this.floorsAt(k % this.n, (k / this.n) | 0);
    this.index();
  }
  cx(i) { return -this.half + (i + 0.5) * this.cell; }
  cz(j) { return -this.half + (j + 0.5) * this.cell; }
  ix(x) { return Math.max(0, Math.min(this.n - 1, Math.floor((x + this.half) / this.cell))); }
  iz(z) { return Math.max(0, Math.min(this.n - 1, Math.floor((z + this.half) / this.cell))); }
  boxTop(b) { return b.building ? b.base + b.h : b.max.y; }      // a snow fort being dug counts at full height straight away

  // Every floor in cell (i, j).
  floorsAt(i, j) {
    const w = this.world, x = this.cx(i), z = this.cz(j), r = this.radius;
    if (Math.abs(x) > this.half - r || Math.abs(z) > this.half - r) return [];
    const cand = [{ y: w.groundY(x, z), ground: true }];
    if (!this.flat) for (const b of w.boxes) {
      if (!b.move || b.building) continue;
      if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) cand.push({ y: b.max.y, ground: false });
    }
    cand.sort((a, b) => a.y - b.y);
    const out = [];
    for (const c of cand) {
      if (out.length && Math.abs(out[out.length - 1].y - c.y) < 0.05) { if (!c.ground) out[out.length - 1].ground = false; continue; }
      if (!this.roomAt(x, c.y, z)) continue;
      const cost = this.costFn ? this.costFn(x, c.y, z) : 1;
      if (!(cost < Infinity)) continue;
      out.push({ y: c.y, ground: c.ground, cost });
    }
    // a floor directly under another one by less than a person's height is not a floor (the upper one is the real one)
    return out.filter((f, k) => k === out.length - 1 || out[k + 1].y - f.y >= this.height);
  }
  // Room for a standing person at (x, y, z)?
  roomAt(x, y, z) {
    const w = this.world, r = this.radius;
    const lo = this.flat ? this.band[0] : y + this.climb, hi = this.flat ? this.band[1] : y + this.height;
    for (const b of w.boxes) {
      if (!b.move) continue;
      const top = this.boxTop(b);
      if (top <= lo || b.min.y >= hi) continue;
      if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) {
        // inside the grown box: blocked unless only the rounded corner region (true circle test)
        const cx = Math.max(b.min.x, Math.min(x, b.max.x)), cz = Math.max(b.min.z, Math.min(z, b.max.z));
        if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return false;
      }
    }
    for (const c of w.cyls) {
      if (!c.move || c.y1 <= lo || c.y0 >= hi) continue;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return false;
    }
    return true;
  }
  // Flat node arrays for the search: node k = (cell, floor).
  index() {
    const N = this.cells.length;
    this.start = new Int32Array(N + 1);
    let c = 0;
    for (let k = 0; k < N; k++) { this.start[k] = c; c += this.cells[k].length; }
    this.start[N] = c;
    this.nodeY = new Float32Array(c); this.nodeCost = new Float32Array(c); this.nodeGround = new Uint8Array(c); this.nodeCell = new Int32Array(c);
    for (let k = 0; k < N; k++) this.cells[k].forEach((f, q) => { const id = this.start[k] + q; this.nodeY[id] = f.y; this.nodeCost[id] = f.cost; this.nodeGround[id] = f.ground ? 1 : 0; this.nodeCell[id] = k; });
    this.gCost = new Float32Array(c); this.from = new Int32Array(c); this.stamp = new Uint32Array(c); this.closed = new Uint32Array(c); this.gen = 0;
  }
  // A snow fort went up or came down: work the cells round it out again.
  rebuild(x0, z0, x1, z1) {
    const m = this.radius + this.cell;
    const i0 = this.ix(x0 - m), i1 = this.ix(x1 + m), j0 = this.iz(z0 - m), j1 = this.iz(z1 + m);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cells[j * this.n + i] = this.floorsAt(i, j);
    this.index();
  }

  // Can you step from floor a to floor b (neighbouring cells)?
  link(a, b) {
    const dy = this.nodeY[b] - this.nodeY[a];
    if (this.nodeGround[a] && this.nodeGround[b] && !this.flat) {
      if (Math.abs(dy) < 1.2) return true;                       // hill slopes (and the moat ditch)
    }
    return dy <= this.climb && -dy <= this.drop;
  }
  // A change of floor height that is a step (not just the hill's slope)?
  raised(a, b) { return Math.abs(this.nodeY[b] - this.nodeY[a]) > 0.05 && !(this.nodeGround[a] && this.nodeGround[b]); }
  // The floor in cell k you'd step onto from floor a (or -1).
  stepTo(a, k) {
    let best = -1, bd = Infinity;
    for (let id = this.start[k]; id < this.start[k + 1]; id++) {
      if (!this.link(a, id)) continue;
      const d = Math.abs(this.nodeY[id] - this.nodeY[a]);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }
  // Nearest floor to a point (y optional: then the lowest floor = the ground).
  nearest(x, y, z, maxR = 8) {
    const i0 = this.ix(x), j0 = this.iz(z), R = Math.ceil(maxR / this.cell);
    let best = -1, bd = Infinity;
    for (let rr = 0; rr <= R; rr++) {
      if (best >= 0 && (rr - 1) * this.cell > bd) break;
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== rr) continue;
        const i = i0 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= this.n || j >= this.n) continue;
        const k = j * this.n + i;
        for (let id = this.start[k]; id < this.start[k + 1]; id++) {
          const dh = Math.hypot(this.cx(i) - x, this.cz(j) - z);
          const dv = y === undefined ? (id - this.start[k]) * 3 : Math.abs(this.nodeY[id] - y) * 2.5;
          if (y !== undefined && Math.abs(this.nodeY[id] - y) > 2.5) continue;
          if (dh + dv < bd) { bd = dh + dv; best = id; }
        }
      }
    }
    return best;
  }
  free(x, z, y) { return this.nearest(x, y, z, 0.01) >= 0; }
  point(id) { const k = this.nodeCell[id]; return { x: this.cx(k % this.n), y: this.nodeY[id], z: this.cz((k / this.n) | 0) }; }

  // Straight walk from floor a's spot to (bx, bz) on floor b, staying on joined floors with no costly cells in between.
  clear(a, ax, az, b, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), steps = Math.ceil(d / (this.cell * 0.25));
    const ux = d > 1e-6 ? (bx - ax) / d : 0, uz = d > 1e-6 ? (bz - az) / d : 0;
    const maxCost = Math.max(this.nodeCost[a], this.nodeCost[b]);
    let cur = a, curK = this.nodeCell[a];
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const k = this.iz(z) * this.n + this.ix(x);
      if (k === curK) continue;
      // moving diagonally across a cell corner: both side cells must be walkable too
      const ci = curK % this.n, cj = (curK / this.n) | 0, ki = k % this.n, kj = (k / this.n) | 0;
      if (Math.abs(ci - ki) + Math.abs(cj - kj) > 1) {
        if (this.stepTo(cur, cj * this.n + ki) < 0 || this.stepTo(cur, kj * this.n + ci) < 0) return false;
      }
      const nx = this.stepTo(cur, k);
      if (nx < 0 || this.nodeCost[nx] > maxCost + 1e-3) return false;
      // onto a step / off a ledge: only head on (a body walking across a stair's side at a slant bumps the higher steps)
      if (this.raised(cur, nx) && (Math.abs(ci - ki) + Math.abs(cj - kj) > 1 || Math.abs(ci !== ki ? ux : uz) < 0.85)) return false;
      cur = nx; curK = k;
    }
    return cur === b || Math.abs(this.nodeY[cur] - this.nodeY[b]) < 0.3;
  }

  // A* from (ax, ay, az) to (bx, by, bz) -> [{x, y, z}, ...] ending at the goal, or null when there is no way.
  path(ax, ay, az, bx, by, bz) {
    const s = this.nearest(ax, ay, az, 3), g = this.nearest(bx, by, bz, 6);
    if (s < 0 || g < 0) return null;
    const n = this.n, gen = ++this.gen;
    const gk = this.nodeCell[g], gx = gk % n, gz = (gk / n) | 0;
    const h = id => { const k = this.nodeCell[id], dx = Math.abs(k % n - gx), dz = Math.abs(((k / n) | 0) - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const heap = new Heap();
    this.gCost[s] = 0; this.stamp[s] = gen; this.from[s] = -1; heap.push(s, h(s));
    let found = false, iter = 0;
    while (heap.size && iter++ < 120000) {
      const a = heap.pop();
      if (this.closed[a] === gen) continue;
      this.closed[a] = gen;
      if (a === g) { found = true; break; }
      const k = this.nodeCell[a], kx = k % n, kz = (k / n) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const x = kx + dx, z = kz + dz;
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        const b = this.stepTo(a, z * n + x);
        if (b < 0 || this.closed[b] === gen) continue;
        if (dx && dz && (this.stepTo(a, kz * n + x) < 0 || this.stepTo(a, z * n + kx) < 0 || this.raised(a, b))) continue;   // no cutting corners, steps head on
        const c = this.gCost[a] + (dx && dz ? 1.414 : 1) * (this.nodeCost[a] + this.nodeCost[b]) / 2;
        if (this.stamp[b] !== gen || c < this.gCost[b]) { this.stamp[b] = gen; this.gCost[b] = c; this.from[b] = a; heap.push(b, c + h(b)); }
      }
    }
    if (!found) return null;
    const ids = [];
    for (let id = g; id !== -1; id = this.from[id]) ids.push(id);
    ids.reverse();
    const pts = ids.map(id => this.point(id));
    // the real goal spot when it is on the goal floor, else the floor's centre
    const end = pts[pts.length - 1];
    if (Math.hypot(end.x - bx, end.z - bz) < this.cell * 0.75) { end.x = bx; end.z = bz; }
    // pull the string tight
    const out = []; let cur = { x: ax, z: az }, curId = s, i = 0;
    while (i < ids.length - 1) {
      let j = ids.length - 1;
      while (j > i + 1 && !this.clear(curId, cur.x, cur.z, ids[j], pts[j].x, pts[j].z)) j--;
      out.push(pts[j]); cur = pts[j]; curId = ids[j]; i = j;
    }
    if (!out.length) out.push(end);
    return out;
  }
}

class Heap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(k, p) {
    const K = this.k, P = this.p; let i = K.length; K.push(k); P.push(p);
    while (i > 0) { const pa = (i - 1) >> 1; if (P[pa] <= p) break; K[i] = K[pa]; P[i] = P[pa]; i = pa; }
    K[i] = k; P[i] = p;
  }
  pop() {
    const K = this.k, P = this.p, top = K[0], lk = K.pop(), lp = P.pop();
    if (K.length) {
      let i = 0; const n = K.length;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && P[c + 1] < P[c]) c++; if (P[c] >= lp) break; K[i] = K[c]; P[i] = P[c]; i = c; }
      K[i] = lk; P[i] = lp;
    }
    return top;
  }
}
