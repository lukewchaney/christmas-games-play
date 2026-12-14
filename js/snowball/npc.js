// NPC brains for Snowball Fight. Simple modes: hunt, attack, gather, icicle, melee, dig, hide.
import * as THREE from 'three';
import { CFG } from './game.js';
import { Follower, avoid } from '../shared/nav/agent.js';

const DIFF = {
  easy:   { perch: 0.03, react: 0.9, cd: [2.0, 3.2], err: 0.09, lead: 0,   range: 20, turn: 3.5, icicle: 0.15, dig: 0.1,  strafe: 0.5 },
  normal: { perch: 0.07, react: 0.5, cd: [1.2, 2.0], err: 0.045, lead: 0.6, range: 26, turn: 6,   icicle: 0.35, dig: 0.25, strafe: 0.8 },
  hard:   { perch: 0.1, react: 0.25, cd: [0.7, 1.2], err: 0.022, lead: 1,  range: 30, turn: 10,  icicle: 0.55, dig: 0.35, strafe: 1 },
};
const rand = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

export function initNpc(f, diff) {
  f.ai = {
    D: DIFF[diff] || DIFF.normal, mode: 'hunt', target: null, visible: false, dist: 99,
    think: Math.random() * 0.4, react: 0, throwT: rand(1, 2), strafeDir: 1, strafeT: 0,
    goal: null, lastSeen: null, stuckT: 0.7, lastPos: new THREE.Vector3(), side: 0, sideX: 0, sideZ: 0,
    hitT: 99, wallT: 0, perch: null, perchT: 0, errY: gauss(), errP: gauss(), fails: 0, wander: null, wantYaw: null, wantPitch: 0, reset: false,
  };
}

const eyeV = new THREE.Vector3(), tgtV = new THREE.Vector3();
function canSee(game, f, e) {
  eyeV.set(f.pos.x, f.eye, f.pos.z);
  tgtV.set(e.pos.x, e.pos.y + e.height * 0.78, e.pos.z);
  return !game.world.blocked(eyeV, tgtV);
}

export function npcOnHit(game, f, by) {
  const ai = f.ai;
  ai.hitT = 0;
  if (game.isEnemy(f, by) && (!ai.target || !ai.visible)) { ai.target = by; ai.react = ai.D.react * 0.5; }
}

// Where to walk next on the way to goal: the next corner of the planned way on the walk map (shared/nav). Returns
// {x, z, via}; via = a corner on the way, keep walking; none = no way there. (Straight at the goal until the walk map
// is ready, in the first moment of the countdown.)
function route(game, f, goal) {
  if (!game.nav) return goal;
  if (!f.ai.fol) f.ai.fol = new Follower();
  return f.ai.fol.next(game.nav, f.pos, goal, game.time);
}

function think(game, f) {
  const ai = f.ai, D = ai.D;
  if (ai.testGoal) { ai.mode = 'goto'; return; }                    // test harness: just walk there
  if (ai.reset) { ai.reset = false; ai.target = null; ai.mode = 'hunt'; ai.lastSeen = null; }
  let best = null, bestScore = Infinity, bestVis = false, bestD = 99;
  for (const e of game.fighters) {
    if (e.out || !game.isEnemy(f, e)) continue;
    const d = Math.hypot(e.pos.x - f.pos.x, e.pos.z - f.pos.z);
    const vis = d < 45 && canSee(game, f, e);
    const score = d - (vis ? 15 : 0) - (e === ai.target ? 5 : 0);
    if (score < bestScore) { bestScore = score; best = e; bestVis = vis; bestD = d; }
  }
  if (best !== ai.target) { ai.target = best; ai.react = D.react * rand(0.6, 1.4); }
  ai.visible = bestVis; ai.dist = bestD;
  if (best && bestVis) ai.lastSeen = best.pos.clone();
  if (f.busy) return;

  const prev = ai.mode;
  if (game.meleeOnly) {                 // Ice Rink: chip an icicle from the ice ('gather' looks down + right-clicks), then go bonk
    ai.mode = f.icicle ? (best && bestVis ? 'melee' : 'hunt') : 'gather';
    if (ai.mode !== prev) ai.fails = 0;
    return;
  }
  if (prev === 'hide' && f.snow < 2 && ai.hitT < 6) return;          // stay behind the wall and restock
  if (f.icicle && best && bestVis && bestD < 14 && (f.snow === 0 || bestD < 6)) ai.mode = 'melee';
  else if (f.snow === 0) {
    const ic = nearestIcicle(game, f, 14);
    if (prev === 'icicle' && ai.goal && ai.goal.available) ai.mode = 'icicle';
    else if (ic && !f.icicle && Math.random() < D.icicle && !(bestVis && bestD < 7)) { ai.mode = 'icicle'; ai.goal = ic; ai.fails = 0; }
    else if (ai.hitT < 2 && bestVis && bestD > 6 && ai.wallT <= 0 && Math.random() < D.dig && !wallNear(game, f)) { ai.mode = 'dig'; ai.fails = 0; }
    else ai.mode = 'gather';
  } else if (ai.hitT < 1.5 && f.cold >= game.opts.maxCold * 0.4 && bestVis && bestD > 7 && ai.wallT <= 0 && Math.random() < D.dig && !wallNear(game, f)) { ai.mode = 'dig'; ai.fails = 0; }
  else if (best && bestVis && bestD < D.range) ai.mode = 'attack';
  else if (ai.perch) ai.mode = 'perch';
  else if (game.world.perches && f.snow >= 2 && Math.random() < D.perch) {       // climb up somewhere high for a while
    const free = game.world.perches.filter(q => !game.fighters.some(g => g !== f && g.ai && g.ai.perch === q));
    if (free.length) { ai.perch = free[Math.floor(Math.random() * free.length)]; ai.perchT = rand(15, 30); ai.mode = 'perch'; }
    else ai.mode = 'hunt';
  }
  else if (f.snow < CFG.maxSnow && (!best || bestD > 18 || !bestVis) && (prev === 'gather' || Math.random() < 0.4)) ai.mode = 'gather';
  else ai.mode = 'hunt';
  if (ai.mode !== prev) ai.fails = 0;
}

// Where to stand to reach an icicle: a free spot just off it on the open side (an icicle on the outside of a wall is
// reached from outside: the nearest floor to it is often the wrong side of the wall). Worked out once per icicle.
function standSpot(game, ic) {
  if (ic.stand) return ic.stand;
  const w = game.world, R = CFG.radius, eye = new THREE.Vector3(), tip = ic.pos;
  let best = null, bd = Infinity;
  for (const r of [0.6, 0.85]) for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2, x = tip.x + Math.cos(a) * r, z = tip.z + Math.sin(a) * r, y = w.floorAt(x, z, R, tip.y - 0.3);
    if (w.solidAt({ x, y: y + 0.6, z }, R) || w.solidAt({ x, y: y + 1.5, z }, R)) continue;
    eye.set(x, y + 1.5, z);
    if (w.blocked(eye, tip)) continue;
    const dy = Math.abs(tip.y - (y + 1.6));
    if (r + dy < bd) { bd = r + dy; best = { x, y, z }; }
  }
  return (ic.stand = best || { x: tip.x, z: tip.z });
}

function nearestIcicle(game, f, maxD) {
  let best = null, bd = maxD;
  for (const c of game.world.icicles) {
    if (!c.available) continue;
    const d = Math.hypot(c.pos.x - f.pos.x, c.pos.z - f.pos.z);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function wallNear(game, f) {
  return game.world.walls.some(w => Math.hypot(w.mesh.position.x - f.pos.x, w.mesh.position.z - f.pos.z) < 3);
}

// Ballistic aim at the target's chest, with lead and a difficulty-based error.
function aimAt(f, t, D) {
  const v = CFG.throwSpeed, g = CFG.ballGravity;
  let tx = t.pos.x, tz = t.pos.z, flight = 0;
  for (let k = 0; k < 2; k++) {
    const dx = tx - f.pos.x, dz = tz - f.pos.z, dh = Math.hypot(dx, dz);
    flight = dh / v;
    tx = t.pos.x + t.vel.x * flight * D.lead; tz = t.pos.z + t.vel.z * flight * D.lead;
  }
  const dx = tx - f.pos.x, dz = tz - f.pos.z, dh = Math.max(0.5, Math.hypot(dx, dz));
  const dy = (t.pos.y + t.height * 0.6) - (f.eye - 0.1);
  const v2 = v * v, disc = v2 * v2 - g * (g * dh * dh + 2 * dy * v2);
  let pitch = disc < 0 ? Math.PI / 4 : Math.atan((v2 - Math.sqrt(disc)) / (g * dh));
  const spread = D.err * (0.6 + dh / 25);
  return { yaw: yawTo(dx, dz) + f.ai.errY * spread, pitch: pitch + f.ai.errP * spread * 0.7 };
}

export function updateNpc(game, f, dt) {
  const ai = f.ai, D = ai.D;
  if (ai.perch && (ai.perchT -= dt) <= 0) ai.perch = null;
  const perched = ai.perch && Math.hypot(ai.perch.x - f.pos.x, ai.perch.z - f.pos.z) < 1.5 && Math.abs(ai.perch.y - f.pos.y) < 0.8;
  const high = f.pos.y > game.world.groundY(f.pos.x, f.pos.z) + 1;   // on a wall-walk / in the keep: don't walk off
  ai.think -= dt; ai.hitT += dt; ai.react -= dt; ai.throwT -= dt; ai.wallT -= dt;
  if (ai.think <= 0) { ai.think = rand(0.25, 0.45); think(game, f); }
  const t = ai.target && !ai.target.out ? ai.target : null;
  let wx = 0, wz = 0;
  ai.wantYaw = null; ai.wantPitch = 0;
  f.crouch = false;

  switch (ai.mode) {
    case 'attack': {
      if (!t) { ai.mode = 'hunt'; break; }
      game.selectSlot(f, 0);
      const dx = t.pos.x - f.pos.x, dz = t.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
      const ux = dx / d, uz = dz / d;
      const fwd = d > 16 ? 1 : d < 8 ? -0.7 : 0;
      if ((ai.strafeT -= dt) <= 0) { ai.strafeT = rand(0.8, 2.2); ai.strafeDir = Math.random() < 0.2 ? 0 : Math.random() < 0.5 ? -1 : 1; }
      wx = ux * fwd - uz * ai.strafeDir * D.strafe; wz = uz * fwd + ux * ai.strafeDir * D.strafe;
      if (perched) wx = wz = 0; else if (high) { wx = -uz * ai.strafeDir * D.strafe; wz = ux * ai.strafeDir * D.strafe; }
      const aim = aimAt(f, t, D);
      ai.wantYaw = aim.yaw; ai.wantPitch = aim.pitch;
      if (ai.react <= 0 && ai.throwT <= 0 && ai.visible && Math.abs(wrap(f.yaw - aim.yaw)) < 0.06) {
        f.yaw = aim.yaw; f.pitch = aim.pitch;
        if (game.primary(f)) { ai.throwT = rand(D.cd[0], D.cd[1]); ai.errY = gauss(); ai.errP = gauss(); }
      }
      if (!high && Math.random() < dt * 0.3) f.wantJump = true;
      break;
    }
    case 'perch': {                                    // walk (and climb) to the lookout, then watch from there
      if (!ai.perch) { ai.mode = 'hunt'; break; }
      if (f.slot === 2) game.selectSlot(f, 0);
      if (perched) { ai.wantYaw = ai.perch.yaw; ai.wantPitch = -0.1; break; }
      const goal = route(game, f, ai.perch);
      const dx = goal.x - f.pos.x, dz = goal.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
      wx = dx / d; wz = dz / d;
      break;
    }
    case 'melee': {
      if (!t || !f.icicle) { ai.mode = 'hunt'; break; }
      game.selectSlot(f, 1);
      const dx = t.pos.x - f.pos.x, dz = t.pos.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
      ai.wantYaw = yawTo(dx, dz);
      if (d > 1.4) { const gl = route(game, f, t.pos); const gx = gl.x - f.pos.x, gz = gl.z - f.pos.z, gd = Math.hypot(gx, gz) || 1; wx = gx / gd; wz = gz / gd; if (gl.via) ai.wantYaw = yawTo(gx, gz); }
      if (d < CFG.icicleRange - 0.4 && f.swingT <= 0 && Math.abs(wrap(f.yaw - ai.wantYaw)) < 0.3) game.primary(f);
      break;
    }
    case 'gather': {
      if (f.busy) break;
      if (game.meleeOnly && !f.icicle && !game.world.onIce(f.pos.x, f.pos.z) && game.world.rinkInside) {   // Ice Rink: get onto the ice first
        const ice = game.world.rinkInside(f.pos.x, f.pos.z), gl = route(game, f, ice);
        const gx = gl.x - f.pos.x, gz = gl.z - f.pos.z, gd = Math.hypot(gx, gz) || 1;
        wx = gx / gd; wz = gz / gd; break;
      }
      if (t && ai.visible && ai.dist < 7 && !game.meleeOnly) {           // too close: back off first
        const dx = f.pos.x - t.pos.x, dz = f.pos.z - t.pos.z, d = Math.hypot(dx, dz) || 1;
        wx = dx / d; wz = dz / d; ai.wantYaw = yawTo(wx, wz); break;
      }
      if (f.snow >= CFG.maxSnow || (game.meleeOnly && f.icicle)) { ai.mode = 'hunt'; break; }
      game.selectSlot(f, 0);
      ai.wantPitch = -0.85;
      if (ai.side <= 0 && Math.abs(f.pitch + 0.85) < 0.1) {
        f.pitch = -0.85;
        if (!game.secondary(f) && ++ai.fails > 2) { startSidestep(ai, f, 0.8); ai.fails = 0; }
      }
      break;
    }
    case 'icicle': {
      const ic = ai.goal;
      if (!ic || !ic.available || f.icicle) { ai.mode = 'gather'; break; }
      if (f.slot === 2) game.selectSlot(f, 1);
      const dx = ic.pos.x - f.pos.x, dz = ic.pos.z - f.pos.z, d = Math.hypot(dx, dz);
      const st = standSpot(game, ic), via = route(game, f, st);
      if (via.none) { ai.mode = 'gather'; ai.goal = null; break; }       // no way to it from here
      if (via && (via.via || (Math.hypot(st.x - f.pos.x, st.z - f.pos.z) > 0.4 && d > 0.9))) { const vx = via.x - f.pos.x, vz = via.z - f.pos.z, vd = Math.hypot(vx, vz) || 1; wx = vx / vd; wz = vz / vd; ai.wantYaw = yawTo(vx, vz); break; }
      if (d > 0.9) { wx = dx / d; wz = dz / d; ai.wantYaw = yawTo(dx, dz); break; }
      const dy = ic.pos.y - f.eye;
      ai.wantYaw = yawTo(dx, dz); ai.wantPitch = Math.atan2(dy, Math.max(0.05, d));
      f.yaw = ai.wantYaw; f.pitch = ai.wantPitch;
      if (!f.busy && !game.secondary(f) && ++ai.fails > 8) { ai.mode = 'gather'; ai.fails = 0; }
      break;
    }
    case 'dig': {
      if (f.busy) break;
      game.selectSlot(f, 2);
      if (t) ai.wantYaw = yawTo(t.pos.x - f.pos.x, t.pos.z - f.pos.z);
      ai.wantPitch = -0.55;
      if (Math.abs(f.pitch + 0.55) < 0.08 && (ai.wantYaw === null || Math.abs(wrap(f.yaw - ai.wantYaw)) < 0.1)) {
        if (game.primary(f)) { ai.wallT = 14; ai.mode = 'hide'; }
        else if (++ai.fails > 3) { ai.mode = 'gather'; ai.wallT = 4; }
      }
      break;
    }
    case 'hide': {
      if (f.busy) { f.crouch = true; break; }
      if (f.snow >= 2 || ai.hitT > 6) { ai.mode = t && ai.visible ? 'attack' : 'hunt'; break; }
      f.crouch = true;
      game.selectSlot(f, 0);
      ai.wantPitch = -0.95;
      if (Math.abs(f.pitch + 0.95) < 0.1 && !game.secondary(f) && ++ai.fails > 3) ai.mode = 'gather';
      break;
    }
    case 'goto': {                                     // test harness: walk to ai.testGoal and stay there
      const g = ai.testGoal; if (!g) { ai.mode = 'hunt'; break; }
      const gl = route(game, f, g), dx = gl.x - f.pos.x, dz = gl.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
      if (d > 0.5 || gl.via) { wx = dx / d; wz = dz / d; } else ai.testDone = true;
      break;
    }
    default: { // hunt
      let goal = t ? (ai.visible ? t.pos : ai.lastSeen || t.pos) : null;
      if (!goal) {
        if (!ai.wander || Math.hypot(ai.wander.x - f.pos.x, ai.wander.z - f.pos.z) < 2) {
          const h = game.world.half * 0.8; ai.wander = game.meleeOnly && game.world.rinkInside ? game.world.rinkInside(rand(-40, 40), rand(-20, 20)) : { x: rand(-h, h), z: rand(-h, h) };
        }
        goal = ai.wander;
      }
      goal = route(game, f, goal);
      const dx = goal.x - f.pos.x, dz = goal.z - f.pos.z, d = Math.hypot(dx, dz) || 1;
      if (d > 1.5 || goal.via) { wx = dx / d; wz = dz / d; }
      else if (t) ai.lastSeen = null;
      if (f.slot === 2) game.selectSlot(f, f.snow ? 0 : 1);
    }
  }

  // Unstick: if trying to move but not getting anywhere, sidestep for a moment.
  if ((ai.stuckT -= dt) <= 0) {
    ai.stuckT = 0.7;
    const moved = Math.hypot(f.pos.x - ai.lastPos.x, f.pos.z - ai.lastPos.z);
    if (Math.hypot(wx, wz) > 0.5 && moved < 0.35 && ai.side <= 0) { startSidestep(ai, f, rand(0.7, 1.4)); if (Math.random() < 0.5) f.wantJump = true; }
    ai.lastPos.copy(f.pos);
  }
  if (ai.side > 0) { ai.side -= dt; wx = ai.sideX; wz = ai.sideZ; }
  else [wx, wz] = avoid(f, wx, wz, CFG.walk, game.fighters, { radius: CFG.radius, ignore: ai.mode === 'melee' ? t : null });

  // Face where we want to (or where we're walking), at a limited turn speed.
  let wantYaw = ai.wantYaw;
  if (wantYaw === null && Math.hypot(wx, wz) > 0.1) wantYaw = yawTo(wx, wz);
  if (wantYaw !== null) {
    const diff = wrap(wantYaw - f.yaw), step = D.turn * dt;
    f.yaw = wrap(f.yaw + Math.max(-step, Math.min(step, diff)));
  }
  const pd = ai.wantPitch - f.pitch, ps = D.turn * 0.6 * dt;
  f.pitch += Math.max(-ps, Math.min(ps, pd));

  const len = Math.hypot(wx, wz);
  if (len > 1) { wx /= len; wz /= len; }
  f.wish.set(wx, 0, wz);
}

function startSidestep(ai, f, dur) {
  const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), s = Math.random() < 0.5 ? -1 : 1;
  ai.side = dur; ai.sideX = -fz * s - fx * 0.3; ai.sideZ = fx * s - fz * 0.3;
}
