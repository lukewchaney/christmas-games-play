// Walk grid for the Christmas Market shoppers: the square cut into 0.5 m cells, with the cells under stalls, the tree,
// benches and so on marked blocked (grown by a person's radius). A* finds a path, then the path is pulled tight so
// people walk in straight lines between corners instead of zig-zagging cell to cell.
export class NavGrid {
  constructor(world, half, { cell = 0.5, radius = 0.42 } = {}) {
    this.cell = cell; this.half = half;
    this.n = Math.ceil(half * 2 / cell);
    this.blocked = new Uint8Array(this.n * this.n);
    const r = radius;
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) {
      const x = this.cx(i), z = this.cz(j);
      let b = Math.abs(x) > half - r || Math.abs(z) > half - r;
      if (!b) for (const bx of world.boxes) {
        if (!bx.move || bx.min.y > 1.4 || bx.max.y < 0.25) continue;
        if (x > bx.min.x - r && x < bx.max.x + r && z > bx.min.z - r && z < bx.max.z + r) { b = true; break; }
      }
      if (!b) for (const c of world.cyls) {
        if (!c.move || c.y0 > 1.4 || c.y1 < 0.25) continue;
        if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) { b = true; break; }
      }
      this.blocked[j * this.n + i] = b ? 1 : 0;
    }
  }
  cx(i) { return -this.half + (i + 0.5) * this.cell; }
  cz(j) { return -this.half + (j + 0.5) * this.cell; }
  ix(x) { return Math.max(0, Math.min(this.n - 1, Math.floor((x + this.half) / this.cell))); }
  iz(z) { return Math.max(0, Math.min(this.n - 1, Math.floor((z + this.half) / this.cell))); }
  free(x, z) { return !this.blocked[this.iz(z) * this.n + this.ix(x)]; }
  // Nearest free cell centre to (x, z) (searching outward ring by ring).
  nearestFree(x, z) {
    const i0 = this.ix(x), j0 = this.iz(z);
    for (let rr = 0; rr < 12; rr++) for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== rr) continue;
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= this.n || j >= this.n) continue;
      if (!this.blocked[j * this.n + i]) return { x: this.cx(i), z: this.cz(j) };
    }
    return null;
  }
  // Straight line clear of blocked cells? (samples every quarter cell)
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), steps = Math.ceil(d / (this.cell * 0.25));
    for (let k = 1; k < steps; k++) { const t = k / steps; if (!this.free(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
    return true;
  }
  // A* from (ax, az) to (bx, bz). Returns [{x, z}, ...] ending at the goal, or null.
  path(ax, az, bx, bz) {
    const n = this.n, s = this.nearestFree(ax, az), g = this.nearestFree(bx, bz);
    if (!s || !g) return null;
    const si = this.iz(s.z) * n + this.ix(s.x), gi = this.iz(g.z) * n + this.ix(g.x);
    const gx = gi % n, gz = (gi / n) | 0;
    const cost = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1), closed = new Uint8Array(n * n);
    const heap = new Heap();
    cost[si] = 0; heap.push(si, 0);
    const h = k => { const dx = Math.abs(k % n - gx), dz = Math.abs(((k / n) | 0) - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    let found = false, iter = 0;
    while (heap.size && iter++ < 40000) {
      const k = heap.pop();
      if (closed[k]) continue; closed[k] = 1;
      if (k === gi) { found = true; break; }
      const kx = k % n, kz = (k / n) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const x = kx + dx, z = kz + dz;
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        const nk = z * n + x;
        if (this.blocked[nk] || closed[nk]) continue;
        if (dx && dz && (this.blocked[kz * n + x] || this.blocked[z * n + kx])) continue;   // no cutting corners
        const c = cost[k] + (dx && dz ? 1.414 : 1);
        if (c < cost[nk]) { cost[nk] = c; from[nk] = k; heap.push(nk, c + h(nk)); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let k = gi; k !== -1; k = from[k]) cells.push({ x: this.cx(k % n), z: this.cz((k / n) | 0) });
    cells.reverse();
    cells[cells.length - 1] = { x: bx, z: bz };
    if (!this.free(bx, bz)) cells[cells.length - 1] = g;
    // pull the string tight
    const out = []; let cur = { x: ax, z: az }, i = 0;
    while (i < cells.length - 1) {
      let j = cells.length - 1;
      while (j > i + 1 && !this.clear(cur.x, cur.z, cells[j].x, cells[j].z)) j--;
      out.push(cells[j]); cur = cells[j]; i = j;
    }
    if (!out.length) out.push(cells[cells.length - 1]);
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
