// Snowball Fight online (2-8 players, no computer players). Same server as the other games (js/shared/net.js).
// Each player's own browser is in charge of that player: where they are, how cold they are, when they freeze. So:
//   - a throw is sent to everyone and flies on every screen; only the person it hits counts the hit, and tells the rest
//   - an icicle bonk is worked out by the one swinging, who tells the one bonked
//   - snow forts dug, forts knocked down and icicles taken are sent to everyone so the world stays the same
// Relay messages (d.k): s = state (12 a second), throw, hit, out, bonk, dig, unwall, icicle.
import * as THREE from 'three';
import { nameTag } from '../shared/net.js';

const r2 = v => Math.round(v * 100) / 100;

export class SnowOnline {
  constructor(game, net) {
    this.g = game; this.net = net;
    this.byId = new Map();          // net id -> fighter
    this.saved = { relay: net.on.relay, left: net.on.left };
    net.on.relay = (id, d) => this.onRelay(id, d);
    net.on.left = id => this.onLeft(id);
  }
  netId(f) { for (const [id, x] of this.byId) if (x === f) return id; return -1; }
  add(id, f) {
    this.byId.set(id, f);
    if (f.remote) {
      f.net = { to: f.pos.clone(), yaw: f.yaw, pitch: 0, seen: false };
      const tag = nameTag(THREE, f.name, f.color); tag.position.y = 2.25; f.model.root.add(tag);
    }
  }

  // every frame: tell the others where you are
  tick(now) {
    const p = this.g.player;
    this.net.relayThrottled({ k: 's', x: r2(p.pos.x), y: r2(p.pos.y), z: r2(p.pos.z), yaw: r2(p.yaw), pitch: r2(p.pitch),
      cr: p.crouch ? 1 : 0, sl: p.slot, sn: p.snow, ic: p.icicle, a: p.action === 'gather' || p.action === 'chip' ? 1 : 0, out: p.out ? 1 : 0, cold: p.cold }, now);
  }

  // a remote player each frame: glide toward the last place heard, play the animations
  step(f, dt) {
    const g = this.g, n = f.net;
    f.throwCd -= dt; f.hitFlash = Math.max(0, f.hitFlash - dt * 3); f.throwAnim = Math.max(0, f.throwAnim - dt * 3.5);
    if (f.swingT > 0) f.swingT -= dt;
    if (f.action) {
      f.actionT += dt;
      if (f.action === 'build') g.world.setDugout(f.actionData.group, Math.min(1, f.actionT / f.actionDur));
      if (f.actionT >= f.actionDur) { if (f.action === 'build') g.finishAction(f); else f.action = null; }
    }
    if (f.out) f.fallT += dt;
    const ox = f.pos.x, oz = f.pos.z, k = Math.min(1, dt * 12);
    if (!f.out) f.pos.lerp(n.to, k);
    f.vel.set((f.pos.x - ox) / Math.max(dt, 1e-3), 0, (f.pos.z - oz) / Math.max(dt, 1e-3));
    f.yaw += ((((n.yaw - f.yaw) + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
    f.pitch = n.pitch;
    f.crouchT = Math.max(0, Math.min(1, f.crouchT + (f.crouch || f.action === 'gather' ? 1 : -1) * dt * 7));
    if (f.model) g.updateModel(f, dt);
  }

  onRelay(id, d) {
    const g = this.g, f = this.byId.get(id);
    if (!f) return;
    switch (d.k) {
      case 's': {
        const n = f.net;
        n.to.set(d.x, d.y, d.z); n.yaw = d.yaw; n.pitch = d.pitch;
        if (!n.seen) { n.seen = true; f.pos.copy(n.to); f.yaw = d.yaw; }
        f.crouch = !!d.cr; f.snow = d.sn; f.icicle = d.ic; if (f.slot !== d.sl) f.slot = d.sl;
        if (d.a && !f.action) { f.action = 'gather'; f.actionT = 0; f.actionDur = 0.55; }
        if (!f.out) f.cold = d.cold;
        if (f.out && !d.out && !f.eliminated) {           // they've come back in
          f.out = false; f.cold = 0; f.fallT = 0; f.pos.copy(n.to);
          if (f.model) { f.model.root.visible = true; f.model.root.rotation.x = 0; }
        }
        break;
      }
      case 'throw': {
        f.snow = Math.max(0, f.snow - 1); f.throwAnim = 1;
        const mesh = new THREE.Mesh(g.ballGeo, g.mats.snow); mesh.castShadow = true;
        const p = new THREE.Vector3(...d.p); mesh.position.copy(p); g.scene.add(mesh);
        g.projectiles.push({ pos: p, vel: new THREE.Vector3(...d.v), owner: f, mesh, life: 5 });
        g.sound('throw', f);
        break;
      }
      case 'hit': {                                       // f got hit by d.by (it was their screen that saw it)
        const by = this.byId.get(d.by); if (!by) break;
        f.cold = d.cold; f.hitFlash = 1; f.lastHitBy = by; by.stats.hits++;
        if (by === g.player && d.head) g.hint('Headshot! +2 cold');
        if (by === g.player) { const hm = g.$('sb-hitmarker'); hm.classList.remove('show'); void hm.offsetWidth; hm.classList.add('show'); g.sound('hitmarker', g.player); }
        break;
      }
      case 'out': {
        const by = this.byId.get(d.by) || f;
        if (f.out) break;
        f.lives = d.lives + 1;                            // knockOut takes one off: ends up the same as on their screen
        g.knockOut(f, by, d.kind || 'snowball');
        f.cold = g.opts.maxCold;
        break;
      }
      case 'bonk': {                                      // f swung an icicle at d.t
        f.swingT = 0.4; f.icicle = 0; g.sound('swing', f);
        if (d.t === this.net.id && !g.player.out) {
          const p = g.player;
          g.particles.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1.2, p.pos.z), 26, 4, 3);
          g.sound('shatter', p);
          g.applyCold(p, d.cold, f, 'icicle');
        } else { const t = this.byId.get(d.t); if (t) { g.particles.burst(new THREE.Vector3(t.pos.x, t.pos.y + 1.2, t.pos.z), 26, 4, 3); g.sound('shatter', t); } }
        break;
      }
      case 'swing': f.swingT = 0.4; g.sound('swing', f); break;
      case 'dig': {
        const segs = g.world.dugoutSegs(d.x, d.z, d.dir);
        g.startAction(f, 'build', d.dur, { group: g.world.addDugout(segs, f) });
        break;
      }
      case 'unwall': {
        const w = g.world.walls.find(w => Math.hypot(w.mesh.position.x - d.x, w.mesh.position.z - d.z) < 0.15);
        if (w) { g.world.removeWall(w); g.particles.burst(new THREE.Vector3(d.x, 1, d.z), 30, 4, 3); g.sound('scoop', f); }
        break;
      }
      case 'icicle': {
        const c = g.world.icicles[d.i];
        if (c && c.available) { c.available = false; c.mesh.visible = false; c.respawn = 25; }
        break;
      }
    }
  }

  onLeft(id) {
    const f = this.byId.get(id), g = this.g;
    if (!f || f.eliminated) return;
    f.out = true; f.eliminated = true; f.lives = 0; f.place = g.fighters.filter(x => !x.eliminated).length + 1;
    if (f.model) f.model.root.visible = false;
    g.toast(`${f.name} left the game`, '', 1.6);
    g.checkEnd();
  }

  // ---------- things the local player does ----------
  sendThrow(pr) { this.net.relay({ k: 'throw', p: [r2(pr.pos.x), r2(pr.pos.y), r2(pr.pos.z)], v: [r2(pr.vel.x), r2(pr.vel.y), r2(pr.vel.z)] }); }
  sendHit(by, kind, head) { this.net.relay({ k: 'hit', by: this.netId(by), kind, head: head ? 1 : 0, cold: this.g.player.cold }); }
  sendOut(by, kind) { this.net.relay({ k: 'out', by: this.netId(by), kind, lives: this.g.player.lives }); }
  sendBonk(t, cold) { this.net.relay({ k: 'bonk', t: this.netId(t), cold }); }
  sendSwing() { this.net.relay({ k: 'swing' }); }
  sendDig(plan, dur) { this.net.relay({ k: 'dig', x: plan.x, z: plan.z, dir: plan.dir, dur }); }
  sendUnwall(w) { this.net.relay({ k: 'unwall', x: w.mesh.position.x, z: w.mesh.position.z }); }
  sendIcicle(c) { this.net.relay({ k: 'icicle', i: this.g.world.icicles.indexOf(c) }); }

  dispose() { Object.assign(this.net.on, this.saved); }
}
