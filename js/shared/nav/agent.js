// Walking helpers shared by the NPCs of Snowball Fight and the Christmas Market, whichever walk map they use
// (grid.js or recast.js: both answer nav.path(ax, ay, az, bx, by, bz) with [{x, y, z}, ...] or null).
//
// Follower: keeps an NPC's planned way to its goal, hands out the next corner to walk to, and plans again when the goal
//   moves, every few seconds, and when the NPC stops getting closer to its next corner.
// avoid(): bends a walking direction round other people (personal space + a sidestep for anyone it would walk into).
// separate(): after moving, pushes overlapping people apart so two bodies never stand in the same place.

export class Follower {
  constructor() { this.path = null; this.goal = null; this.planT = -99; this.best = Infinity; this.bestT = 0; this.stalls = 0; }
  reset() { this.path = null; this.goal = null; }
  // Next spot on the way from pos to goal at time `now` (seconds): {x, y, z, via}; via = a corner on the way, not the goal.
  // none = true when there is no way there (then it is the goal itself, as a fallback).
  next(nav, pos, goal, now) {
    const dGoal = Math.hypot(goal.x - pos.x, goal.z - pos.z);
    const moved = !this.goal || Math.hypot(goal.x - this.goal.x, goal.z - this.goal.z) > Math.max(1, 0.15 * dGoal)
      || (goal.y !== undefined && this.goal.y !== undefined && Math.abs(goal.y - this.goal.y) > 1);
    const age = now - this.planT;
    if ((moved && age > 0.25) || age > 3 || (!this.path && age > 0.5)) this.plan(nav, pos, goal, now);
    if (!this.path || !this.path.length) return { x: goal.x, y: goal.y, z: goal.z, via: false, none: !this.path };
    const P = this.path;
    // corners already reached (or walked past) drop off the front
    while (P.length > 1) {
      const w = P[0], nx = P[1], d = Math.hypot(w.x - pos.x, w.z - pos.z), dy = pos.y === undefined ? 0 : Math.abs(pos.y - w.y);
      // (on the right floor only: standing beside a stair under its third step is not being on it)
      const past = (pos.x - w.x) * (nx.x - w.x) + (pos.z - w.z) * (nx.z - w.z) > 0 && d < 0.9;
      if (dy < 0.5 && (d < 0.45 || past)) { P.shift(); this.best = Infinity; } else break;
    }
    const w = P[0], d = Math.hypot(w.x - pos.x, w.z - pos.z);
    // stopped getting closer to the next corner for 1.5 s: plan again from here
    if (d < this.best - 0.2) { this.best = d; this.bestT = now; }
    else if (now - this.bestT > 1.5 && d > 0.6) { this.stalls++; this.best = Infinity; this.bestT = now; this.plan(nav, pos, goal, now); return this.next(nav, pos, goal, now); }
    return { x: w.x, y: w.y, z: w.z, via: P.length > 1 };
  }
  plan(nav, pos, goal, now) {
    this.path = nav.path(pos.x, pos.y, pos.z, goal.x, goal.y, goal.z);
    this.goal = { x: goal.x, y: goal.y, z: goal.z }; this.planT = now; this.best = Infinity; this.bestT = now;
  }
}

// Bend the unit walking direction (wx, wz) of `me` round the people in `others` ({pos, vel}). Returns [wx, wz].
// Everyone sidesteps to their own right when two would meet head on, so they never both dodge the same way.
export function avoid(me, wx, wz, speed, others, { radius = 0.36, ignore = null, look = 1.5 } = {}) {
  const len = Math.hypot(wx, wz);
  if (len < 0.1) return [wx, wz];
  const hx = wx / len, hz = wz / len, vx = hx * speed, vz = hz * speed, R = radius * 2 + 0.12;
  let ax = 0, az = 0;
  for (const o of others) {
    if (o === me || o === ignore || o.out) continue;
    if (me.pos.y !== undefined && o.pos.y !== undefined && Math.abs(o.pos.y - me.pos.y) > 1.2) continue;
    const dx = o.pos.x - me.pos.x, dz = o.pos.z - me.pos.z, d = Math.hypot(dx, dz);
    if (d > 5 || d < 1e-6) continue;
    if (d < R + 0.35 && dx * hx + dz * hz > 0) {               // personal space: ease off someone just ahead
      const k = (R + 0.35 - d) / (R + 0.35); ax -= dx / d * k * 1.2; az -= dz / d * k * 1.2;
    }
    const ovx = o.vel ? o.vel.x : 0, ovz = o.vel ? o.vel.z : 0;
    const rvx = ovx - vx, rvz = ovz - vz, rv2 = rvx * rvx + rvz * rvz;
    if (rv2 < 1e-4) continue;
    const t = -(dx * rvx + dz * rvz) / rv2;                    // when we'd be closest
    if (t <= 0 || t > look) continue;
    const cx = dx + rvx * t, cz = dz + rvz * t, cd = Math.hypot(cx, cz);
    if (cd > R) continue;
    // which side will they pass on? step the other way; dead ahead -> step right. right of heading = (-hz, hx)
    const side = -hz * cx + hx * cz;                           // > 0: they'd be on our right
    const s = Math.abs(side) < 0.15 ? 1 : (side > 0 ? -1 : 1);
    const k = (1 - t / look) * (1 - cd / R) * 2.2;
    ax += -hz * s * k; az += hx * s * k;
  }
  let nx = hx + ax, nz = hz + az;
  const l = Math.hypot(nx, nz);
  if (l < 0.05) return [0, 0];
  const m = Math.min(1, l) * len / l;
  return [nx * m, nz * m];
}

// Push apart any two of `list` ({pos}) closer than their two radii. move(a) = may a be pushed? (the player and remote
// players are not). Two at exactly the same spot are split along a fixed direction so they can't stay stuck together.
// Squeezing past: two people both walking INTO each other for over a second (head on in a 1.2 m stair or doorway,
// where there is no room to step aside) are let through each other instead of standing there for ever. wish(a) = {x, z}
// direction a wants to go (or null). dt = time step for that timer. mayPass(a, b) = may these two squeeze past at all?
const contact = new Map();
let nextSepId = 1;
export function separate(list, radius, move = () => true, after = null, wish = null, dt = 0, mayPass = null) {
  // a few passes: in a huddle, pushing one pair apart can push one of them into a third
  for (let pass = 0; pass < 4; pass++) if (!separatePass(list, radius, move, after, pass ? null : wish, pass ? 0 : dt, mayPass)) break;
}
function separatePass(list, radius, move, after, wish, dt, mayPass) {
  const R = radius * 2;
  let moved = false;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.pos.y !== undefined && b.pos.y !== undefined && Math.abs(a.pos.y - b.pos.y) > 1.4) continue;
    const ma = move(a), mb = move(b);
    if (!ma && !mb) continue;
    let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
    const key = (a._sep || (a._sep = nextSepId++)) * 100003 + (b._sep || (b._sep = nextSepId++));
    if (d >= R + 0.05) { contact.delete(key); continue; }
    if (wish && dt && (!mayPass || mayPass(a, b))) {
      const wa = wish(a), wb = wish(b), ux = d > 1e-4 ? dx / d : 0, uz = d > 1e-4 ? dz / d : 0;
      const into = (wa ? wa.x * ux + wa.z * uz : 0) > 0.3 && (wb ? -(wb.x * ux + wb.z * uz) : 0) > 0.3;   // BOTH pushing
      const t = into ? (contact.get(key) || 0) + dt : 0;
      contact.set(key, t);
      if (t > 1.0) continue;                                   // squeezing past
    } else if (contact.get(key) > 1.0) continue;               // (later passes: still squeezing past)
    if (d >= R) continue;
    if (d < 1e-4) { const ang = (i * 2.399 + j * 0.7); dx = Math.cos(ang); dz = Math.sin(ang); d = 0; } else { dx /= d; dz /= d; }
    const push = R - d, sa = ma && mb ? 0.5 : ma ? 1 : 0, sb = ma && mb ? 0.5 : mb ? 1 : 0;
    a.pos.x -= dx * push * sa; a.pos.z -= dz * push * sa;
    b.pos.x += dx * push * sb; b.pos.z += dz * push * sb;
    if (after) { if (sa) after(a); if (sb) after(b); }
    moved = true;
  }
  return moved;
}
