// Snowball Fight online (2-8 players, plus computer players if the host adds them). Same server as the other games (js/shared/net.js).
// Each player's own browser is in charge of that player: where they are, how cold they are, when they freeze.
// Computer players (bots, net ids 'b0', 'b1'...) are run by the host's browser, which is in charge of them the same way:
// their messages come from the host with d.b = the bot's id, and all their positions travel together in one 'bs' message. So:
//   - a throw is sent to everyone and flies on every screen; only the person it hits counts the hit, and tells the rest
//   - an icicle bonk is worked out by the one swinging, who tells the one bonked
//   - snow forts dug, forts knocked down and icicles taken are sent to everyone so the world stays the same
// Relay messages (d.k): s = state (12 a second), bs = the host's bots' states, throw, hit, out, bonk, dig, unwall, icicle.
import * as THREE from 'three';
import { nameTag } from '../shared/net.js';

const r2 = v => Math.round(v * 100) / 100;

export class SnowOnline {
  constructor(game, net) {
    this.g = game; this.net = net;
    this.byId = new Map();          // net id -> fighter
    this.botOwner = null;           // net id of the player whose browser runs the bots (the host)
    this.bots = [];                 // the bots this browser runs (host only)
    this.owners = new Map();        // bot id -> net id of whoever took it over (out players can take over a bot)
    this.lastSend = 0;
    this.saved = { relay: net.on.relay, left: net.on.left };
    net.on.relay = (id, d) => this.onRelay(id, d);
    net.on.left = id => this.onLeft(id);
  }
  netId(f) { for (const [id, x] of this.byId) if (x === f) return id; return -1; }
  // a message about a bot says which bot (bots have string ids: 'b0'...), also when a player has taken it over
  who(f) { const id = f ? this.netId(f) : -1; return typeof id === 'string' ? { b: id } : {}; }
  ownerOf(b) { return this.owners.get(b) ?? this.botOwner; }    // whose browser is in charge of bot b
  add(id, f) {
    this.byId.set(id, f);
    if (f.remote) { f.net = { to: f.pos.clone(), yaw: f.yaw, pitch: 0, seen: false }; this.retag(f); }
  }
  retag(f) {
    if (f.tag) f.model.root.remove(f.tag);
    f.tag = nameTag(THREE, f.name, f.color, { colorText: true, depthTest: true }); f.tag.position.y = 2.25; f.model.root.add(f.tag);
  }

  // every frame: tell the others where you are (and where your bots are), at most 12 times a second
  tick(now) {
    if (now - this.lastSend < 83) return; this.lastSend = now;
    this.net.relay({ ...this.stateOf(this.g.player), ...this.who(this.g.player) });
    if (this.bots.length) this.net.relay({ k: 'bs', l: this.bots.map(f => ({ ...this.stateOf(f), b: this.netId(f) })) });
  }
  stateOf(p) {
    return { k: 's', x: r2(p.pos.x), y: r2(p.pos.y), z: r2(p.pos.z), yaw: r2(p.yaw), pitch: r2(p.pitch),
      cr: p.crouch ? 1 : 0, sl: p.slot, sn: p.snow, ic: p.icicle, a: p.action === 'gather' || p.action === 'chip' ? 1 : 0, out: p.out ? 1 : 0, cold: p.cold };
  }
  // a remote fighter's state: a player's own 's' message, or one bot's entry in the host's 'bs'
  applyState(f, d) {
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
    const g = this.g;
    if (d.b != null && id !== this.ownerOf(d.b)) return;     // only whoever is in charge of a bot speaks for it
    if (d.k === 'bs') { if (id === this.botOwner && Array.isArray(d.l)) for (const e of d.l) { const f = this.byId.get(e.b); if (f && f.remote && this.ownerOf(e.b) === id) this.applyState(f, e); } return; }
    if (d.k === 'take') { if (this.net.id === this.botOwner) this.grant(id, d.bot); return; }       // (host) someone out asks for a bot
    if (d.k === 'took') { if (id === this.botOwner) this.applyTook(d.bot, d.to); return; }          // the host said yes
    const f = this.byId.get(d.b != null ? d.b : id);                        // who did it: the sender, or one of the host's bots
    if (!f || !f.remote) return;
    switch (d.k) {
      case 's': this.applyState(f, d); break;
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
        const t = this.byId.get(d.t);
        if (!t) break;
        if (!t.remote && t.out) break;                   // already frozen here
        g.particles.burst(new THREE.Vector3(t.pos.x, t.pos.y + 1.2, t.pos.z), 26, 4, 3);
        g.sound('shatter', t);
        if (!t.remote) g.applyCold(t, d.cold, f, 'icicle');   // you, or one of your bots: this screen counts it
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

  // ---------- taking over a computer player (when you're out of lives) ----------
  canTakeOver(f) {
    const b = this.netId(f), me = this.byId.get(this.net.id), g = this.g;
    return typeof b === 'string' && !this.owners.has(b) && !f.out && !f.eliminated && g.state === 'play'
      && this.g.player.eliminated && (g.opts.mode !== 'teams' || (me && f.team === me.team));
  }
  askTakeOver(f) {
    const b = this.netId(f);
    if (this.net.id === this.botOwner) this.grant(this.net.id, b); else this.net.relay({ k: 'take', bot: b });
  }
  // host: the first one to ask gets it; out players only, and in Teams only a bot on their own team
  grant(who, b) {
    const f = this.byId.get(b), asker = this.byId.get(who), g = this.g;
    if (!f || typeof b !== 'string' || this.owners.has(b) || f.out || f.eliminated || g.state !== 'play') return;
    if (!asker || !asker.eliminated || (g.opts.mode === 'teams' && asker.team !== f.team)) return;
    this.net.relay({ k: 'took', bot: b, to: who });
    this.applyTook(b, who);
  }
  applyTook(b, to) {
    const f = this.byId.get(b), g = this.g;
    if (!f || this.owners.has(b)) return;
    this.owners.set(b, to);
    const i = this.bots.indexOf(f); if (i >= 0) this.bots.splice(i, 1);     // (host) stop running it
    f.ai = null;
    const base = f.baseName || f.name;
    if (to === this.net.id) { f.name = `You (as ${base})`; if (f.tag) { f.model.root.remove(f.tag); f.tag = null; } g.becomeFighter(f); return; }
    if (!f.remote) { f.remote = true; f.action = null; f.net = { to: f.pos.clone(), yaw: f.yaw, pitch: f.pitch, seen: true }; }
    f.name = `${this.net.name(to)} (as ${base})`; this.retag(f);
    g.toast(`${this.net.name(to)} took over ${base}`, '', 1.6);
  }

  onLeft(id) {
    const g = this.g, gone = [this.byId.get(id)];
    // computer players that player was in charge of leave too (the host's untaken bots, or a bot they took over)
    for (const [bid, f] of this.byId) if (typeof bid === 'string' && f.remote && this.ownerOf(bid) === id) gone.push(f);
    let any = false;
    for (const f of gone) {
      if (!f || f.eliminated) continue;
      f.out = true; f.eliminated = true; f.lives = 0; f.place = g.fighters.filter(x => !x.eliminated).length + 1;
      if (f.model) f.model.root.visible = false;
      any = true;
    }
    if (!any) return;
    const f = gone[0];
    g.toast(f ? `${f.name} left the game` : 'The host left the game', gone.length > 1 ? 'The computer players went with them' : '', 1.6);
    g.checkEnd();
  }

  // ---------- things the local player (or, on the host, a bot) does: f = who did it ----------
  sendThrow(pr, f) { this.net.relay({ k: 'throw', p: [r2(pr.pos.x), r2(pr.pos.y), r2(pr.pos.z)], v: [r2(pr.vel.x), r2(pr.vel.y), r2(pr.vel.z)], ...this.who(f) }); }
  sendHit(by, kind, head, t) { this.net.relay({ k: 'hit', by: this.netId(by), kind, head: head ? 1 : 0, cold: t.cold, ...this.who(t) }); }
  sendOut(by, kind, t) { this.net.relay({ k: 'out', by: this.netId(by), kind, lives: t.lives, ...this.who(t) }); }
  sendBonk(t, cold, f) { this.net.relay({ k: 'bonk', t: this.netId(t), cold, ...this.who(f) }); }
  sendSwing(f) { this.net.relay({ k: 'swing', ...this.who(f) }); }
  sendDig(plan, dur, f) { this.net.relay({ k: 'dig', x: plan.x, z: plan.z, dir: plan.dir, dur, ...this.who(f) }); }
  sendUnwall(w, f) { this.net.relay({ k: 'unwall', x: w.mesh.position.x, z: w.mesh.position.z, ...this.who(f) }); }
  sendIcicle(c, f) { this.net.relay({ k: 'icicle', i: this.g.world.icicles.indexOf(c), ...this.who(f) }); }

  dispose() { Object.assign(this.net.on, this.saved); }
}
