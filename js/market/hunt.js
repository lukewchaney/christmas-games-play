// Christmas Market Scavenger Hunt (online only, 2-8 players). Everyone gets the same list: little things hidden round
// the market (tucked beside stalls, benches, trees...) plus a thing or two to buy from a stall. Find them all, then
// go home: your apartment door has a beam of light in your colour over it. First one through their own door wins.
// The hunt is built from the seed the server hands out, so every player sees the same hiding places and homes.
import * as THREE from 'three';
import { makePerson, SKIN_TONES } from '../shared/winter.js';
import { Sfx } from '../shared/audio.js';
import { rng, nameTag, PLAYER_COLORS } from '../shared/net.js';
import { ITEMS } from './held.js';
import { HALF } from './build.js';
const START_Z = 9;            // the start line: just south of the big tree, in the middle of the square

// Things to find (hidden). name: in the list; place: how the "you found it" line reads.
export const HUNT_THINGS = {
  mitten: { name: 'Lost red mitten' }, bell: { name: 'Golden bell' }, soldier: { name: 'Toy soldier' },
  star: { name: 'Silver star' }, present: { name: 'Little present' }, stocking: { name: 'Christmas stocking' },
  pinecone: { name: 'Pine cone' }, candle: { name: 'Candle' }, robin: { name: 'Toy robin' }, cookie: { name: 'Star cookie' },
};
// Things to buy at a stall (must be stall items in build.js STALLS).
// pictures for the bag sidebar
const ICONS = { mitten: '🧤', bell: '🔔', soldier: '💂', star: '⭐', present: '🎁', stocking: '🧦', pinecone: '🌰', candle: '🕯️', robin: '🐦', cookie: '🍪',
  cocoa: '☕', gingerbread: '❤️', snowglobe: '🔮', candycane: '🍬', toffeeapple: '🍎', lantern: '🏮', waffle: '🧇', teddy: '🧸', musicbox: '🎶', chestnuts: '🌰' };
const BUYS = ['cocoa', 'gingerbread', 'snowglobe', 'candycane', 'toffeeapple', 'lantern', 'waffle', 'teddy', 'musicbox', 'chestnuts'];
const fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const hex = c => parseInt(c.slice(1), 16);

function thingMesh(kind) {
  const g = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  switch (kind) {
    case 'mitten': { const m = M(0xc0392b); add(new THREE.BoxGeometry(0.16, 0.22, 0.07), m, 0, 0.11); add(new THREE.BoxGeometry(0.06, 0.1, 0.06), m, 0.1, 0.1).rotation.z = -0.5; add(new THREE.BoxGeometry(0.18, 0.06, 0.08), M(0xffffff), 0, 0.01); break; }
    case 'bell': { const m = M(0xe9b53a, { metalness: 0.8, roughness: 0.25 }); add(new THREE.CylinderGeometry(0.04, 0.13, 0.2, 12), m, 0, 0.1); add(new THREE.SphereGeometry(0.04, 8, 6), m, 0, 0.02); add(new THREE.TorusGeometry(0.03, 0.01, 6, 10), m, 0, 0.22); break; }
    case 'soldier': { add(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 10), M(0xc0392b), 0, 0.2); add(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 10), M(0x1d2a5a), 0, 0.065); add(new THREE.SphereGeometry(0.05, 10, 8), M(0xf1c7a5), 0, 0.31); add(new THREE.CylinderGeometry(0.05, 0.05, 0.11, 10), M(0x111111), 0, 0.39); break; }
    case 'star': { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.07 : 0.17; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } const geo = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }); geo.translate(0, 0.18, -0.02); add(geo, M(0xdfe6ee, { metalness: 0.9, roughness: 0.2, emissive: 0x404858 })); break; }
    case 'present': { add(new THREE.BoxGeometry(0.24, 0.2, 0.24), M(0x23804c), 0, 0.1); add(new THREE.BoxGeometry(0.25, 0.21, 0.05), M(0xc0392b), 0, 0.1); add(new THREE.BoxGeometry(0.05, 0.21, 0.25), M(0xc0392b), 0, 0.1); add(new THREE.TorusGeometry(0.05, 0.015, 6, 10), M(0xc0392b), 0, 0.23); break; }
    case 'stocking': { const m = M(0xc0392b); add(new THREE.BoxGeometry(0.11, 0.26, 0.07), m, 0, 0.17); add(new THREE.BoxGeometry(0.19, 0.08, 0.07), m, 0.04, 0.04); add(new THREE.BoxGeometry(0.13, 0.06, 0.08), M(0xffffff), 0, 0.3); break; }
    case 'pinecone': { const m = M(0x6b4423); for (let i = 0; i < 5; i++) add(new THREE.ConeGeometry(0.09 - i * 0.015, 0.08, 8), m, 0, 0.05 + i * 0.05).rotation.x = Math.PI; break; }
    case 'candle': { add(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10), M(0xf5eedc), 0, 0.11); add(new THREE.SphereGeometry(0.025, 8, 6), M(0xffc860, { emissive: 0xffa030, emissiveIntensity: 3 }), 0, 0.25).scale.y = 1.8; break; }
    case 'robin': { add(new THREE.SphereGeometry(0.09, 10, 8), M(0x6b4a2a), 0, 0.1).scale.set(1, 0.9, 1.3); add(new THREE.SphereGeometry(0.06, 10, 8), M(0xd8502a), 0, 0.09, -0.06); add(new THREE.SphereGeometry(0.055, 10, 8), M(0x6b4a2a), 0, 0.19, -0.06); add(new THREE.ConeGeometry(0.015, 0.04, 6), M(0xe0a030), 0, 0.19, -0.12).rotation.x = -Math.PI / 2; break; }
    case 'cookie': { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = i % 2 ? 0.08 : 0.15; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } const geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); geo.translate(0, 0.02, 0); add(geo, M(0xc98a4a)); add(new THREE.SphereGeometry(0.03, 8, 6), M(0xffffff), 0, 0.06); break; }
  }
  return g;
}

export class Hunt {
  // game: the MarketGame. o: { net, seed, order:[player ids], count }
  constructor(game, o) {
    this.g = game; this.net = o.net; this.order = o.order.filter(id => id === o.net.id || o.net.players.has(id));
    if (!this.order.includes(o.net.id)) this.order.push(o.net.id);
    this.me = this.order.indexOf(o.net.id);
    this.colorOf = id => PLAYER_COLORS[Math.max(0, this.order.indexOf(id)) % PLAYER_COLORS.length];
    const R = this.R = rng(o.seed);
    const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const count = Math.max(3, Math.min(8, o.count || 6)), nBuy = count >= 5 ? 2 : 1;
    this.list = [
      ...shuffle(Object.keys(HUNT_THINGS)).slice(0, count - nBuy).map(k => ({ type: 'find', kind: k, name: HUNT_THINGS[k].name, got: false })),
      ...shuffle(BUYS).slice(0, nBuy).map(k => ({ type: 'buy', kind: k, name: `Buy ${ITEMS[k] ? 'a ' + ITEMS[k].name.toLowerCase() : k}`, got: false })),
    ];
    this.t0 = performance.now(); this.time = -4; this.state = 'count';   // wall clock: the hunt runs on even while you're paused   // count -> hunt -> home (you're in) ; others carry on
    this.done = new Map();                    // player id -> {time, place}
    this.progress = new Map();                // player id -> items found
    this.remotes = new Map();
    this.placeHomes();
    this.placeThings();
    // start line: side by side south of the big tree, facing it
    const p = game.player, n = this.order.length;
    p.pos.set((this.me - (n - 1) / 2) * 1.4, 0, START_Z); p.yaw = Math.PI;   // facing south, away from the tree p.pitch = -0.05; p.vel.set(0, 0, 0);
    this.lastBeat = 0;
    this.bindNet();
    this.$ = game.$;
    this.$('mk-hunt').classList.remove('hidden'); this.$('mk-bag').classList.remove('hidden');
    this.$('mk-help').innerHTML = '<b>WASD</b> walk · <b>Shift</b> hurry · <b>E</b> pick up / buy · <b>Tab</b> hide list · <b>Esc</b> pause';
  }

  get frozen() { return this.state === 'count' || this.state === 'home'; }

  // ---------- homes: one apartment door each, spread round the square ----------
  placeHomes() {
    const w = this.g.world, nav = this.g.nav, H = HALF - 0.7;
    const cands = [];
    for (const d of w.doors) {
      const f = d.side === 'n' ? { x: d.x, z: -H } : d.side === 's' ? { x: d.x, z: H } : d.side === 'w' ? { x: -H, z: d.z } : { x: H, z: d.z };
      if (Math.abs(f.x) > H || Math.abs(f.z) > H) continue;
      const r = Math.hypot(f.x, f.z); if (r > 56) continue;
      if (!nav.free(f.x, f.z) || !nav.path(0, START_Z, f.x, f.z)) continue;
      cands.push({ ...d, fx: f.x, fz: f.z, r: Math.hypot(f.x, f.z - START_Z) });
    }
    cands.sort((a, b) => a.r - b.r);
    const homes = [];
    // fair homes: only doors about the same distance from the start line (the narrowest band that has 8 of them),
    // then spread round the square: each next one as far from the others as it can be
    let pool = cands;
    for (let band = 4; band < 40; band += 2) {
      let best = null;
      for (const c of cands) { const inBand = cands.filter(q => q.r >= c.r && q.r < c.r + band); if (inBand.length >= 8 && (!best || inBand.length > best.length)) best = inBand; }
      if (best) { pool = best; break; }
    }
    homes.push(pool[0]);
    while (homes.length < this.order.length && homes.length < pool.length) {
      let best = null, bd = -1;
      for (const c of pool) { if (homes.includes(c)) continue; const d = Math.min(...homes.map(h => Math.hypot(h.fx - c.fx, h.fz - c.fz))); if (d > bd) { bd = d; best = c; } }
      homes.push(best);
    }
    this.homes = homes;
    this.home = homes[this.me];
    // your beam of light, and name signs over everyone's doors
    const scene = this.g.scene;
    this.marks = new THREE.Group(); scene.add(this.marks);
    homes.forEach((h, i) => {
      const id = this.order[i], col = this.colorOf(id), mine = i === this.me;
      const name = mine ? 'Your home' : `${this.net.name(id)}'s home`;
      const tag = nameTag(THREE, name, col); tag.position.set(h.x + (h.fx - h.x) * 0.15, 3.4, h.z + (h.fz - h.z) * 0.15); tag.scale.set(2.4, 0.6, 1); this.marks.add(tag);
      if (mine) {
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 60, 12, 1, true), new THREE.MeshBasicMaterial({ color: hex(col), transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.set(h.fx, 30, h.fz); this.marks.add(beam); this.beam = beam;
        const lamp = new THREE.PointLight(hex(col), 10, 7, 1.6); lamp.position.set(h.fx, 2.5, h.fz); this.marks.add(lamp);
      }
    });
  }

  // ---------- hiding places: free spots tucked beside something, spread out, reachable from the start ----------
  placeThings() {
    const g = this.g, w = g.world, nav = g.nav, R = this.R;
    const spots = [];
    const tucked = (x, z) => { for (let a = 0; a < 8; a++) { const t = a / 8 * Math.PI * 2; if (!nav.free(x + Math.cos(t) * 0.9, z + Math.sin(t) * 0.9)) return true; } return false; };
    const ok = (x, z) => nav.free(x, z) && !w.onIce(x, z) && Math.hypot(x, z) > 8 && Math.hypot(x, z - START_Z) > 9 && tucked(x, z)
      && spots.every(s => Math.hypot(s.x - x, s.z - z) > 11) && this.homes.every(h => Math.hypot(h.fx - x, h.fz - z) > 5);
    const finds = this.list.filter(t => t.type === 'find');
    for (const t of finds) {
      let s = null;
      for (let tries = 0; tries < 600 && !s; tries++) {
        const x = (R() - 0.5) * (HALF * 2 - 4), z = (R() - 0.5) * (HALF * 2 - 4);
        if (ok(x, z) && (tries > 300 || nav.path(0, START_Z, x, z))) s = { x, z };
      }
      if (!s) for (let tries = 0; tries < 400 && !s; tries++) { const x = (R() - 0.5) * 60, z = (R() - 0.5) * 60; if (nav.free(x, z) && !w.onIce(x, z)) s = { x, z }; }
      spots.push(s);
      const m = thingMesh(t.kind); m.position.set(s.x, 0.02, s.z); m.rotation.y = R() * 6; m.scale.setScalar(1.25);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: g.mats.dot, color: 0xffe9a0, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.setScalar(0.9); glow.position.y = 0.2; m.add(glow);
      g.scene.add(m);
      t.mesh = m; t.glow = glow; t.pos = new THREE.Vector3(s.x, 0.2, s.z); t.spin = R() * 6;
    }
  }

  bindNet() {
    const net = this.net;
    this.saved = { relay: net.on.relay, finish: net.on.finish, left: net.on.left };
    net.on.relay = (id, d) => {
      if (d.k === 'p') this.remote(id, d);
      else if (d.k === 'got') { this.progress.set(id, d.n); if (d.n === this.list.length) this.g.toast(`${net.name(id)} has everything!`, 'They are on the way home...', 2.4); }
    };
    net.on.finish = (id, time, place) => {
      this.done.set(id, { time, place });
      if (id !== net.id && place === 1) { this.g.toast(`${net.name(id)} got home first and wins!`, this.state === 'home' ? '' : 'You can still finish for second place', 4); Sfx.play('chime'); }
      this.showResults();
    };
    net.on.left = id => { const r = this.remotes.get(id); if (r) { this.g.scene.remove(r.P.root); this.remotes.delete(id); } };
  }

  remote(id, d) {
    let r = this.remotes.get(id);
    if (!r) {
      const col = this.colorOf(id);
      const P = makePerson({ coat: hex(col), hat: 0xffffff, scarf: 0xf2c14e, skin: SKIN_TONES[id % SKIN_TONES.length] });
      P.root.rotation.order = 'YXZ'; P.root.scale.setScalar(0.95);
      const tag = nameTag(THREE, this.net.name(id), col); tag.position.y = 2.15; P.root.add(tag);
      this.g.scene.add(P.root);
      r = { P, pos: new THREE.Vector3(d.x, d.y || 0, d.z), to: new THREE.Vector3(), yaw: d.yaw, toYaw: d.yaw, animT: 0, sp: 0 };
      this.remotes.set(id, r);
    }
    r.to.set(d.x, d.y || 0, d.z); r.toYaw = d.yaw; r.hidden = !!d.in;
  }

  // ---------- each frame ----------
  update(dt) {
    const g = this.g, p = g.player;
    this.time = (performance.now() - this.t0) / 1000 - 4;
    if (this.state === 'count') {
      const n = Math.ceil(-this.time);
      if (n !== this.lastCount) { this.lastCount = n; if (n > 0) { g.toast(String(n), n === 3 ? 'Find everything on your list, then go home!' : '', 1); Sfx.play('click'); } }
      if (this.time >= 0) { this.state = 'hunt'; g.toast('Go!', 'Your home has a beam of light over it', 1.6); Sfx.play('chime'); }
    }
    // tell the others where you are
    this.net.relayThrottled({ k: 'p', x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2), yaw: +p.yaw.toFixed(2), in: this.state === 'home' ? 1 : 0 }, performance.now());
    // remote players: glide toward the last position heard
    for (const r of this.remotes.values()) {
      const k = Math.min(1, dt * 10), ox = r.pos.x, oz = r.pos.z;
      r.pos.lerp(r.to, k);
      let dy = ((r.toYaw - r.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; r.yaw += dy * k;
      r.sp = r.sp * 0.8 + (Math.hypot(r.pos.x - ox, r.pos.z - oz) / Math.max(dt, 1e-3)) * 0.2;
      const P = r.P; P.root.visible = !r.hidden;
      P.root.position.copy(r.pos); P.root.rotation.y = r.yaw;
      r.animT += dt * r.sp * 3.2;
      const sw = Math.sin(r.animT) * Math.min(1, r.sp / 1.2) * 0.55;
      P.legL.rotation.x = sw; P.legR.rotation.x = -sw; P.armL.rotation.x = -sw * 0.7; P.armR.rotation.x = sw * 0.7;
      g.pushApart(p.pos, r.pos, 0.6, 1);
    }
    for (const t of this.list) if (t.mesh && !t.got) { t.spin += dt; t.mesh.position.y = 0.02 + Math.abs(Math.sin(t.spin * 2)) * 0.06; t.mesh.rotation.y += dt * 0.6; t.glow.material.opacity = 0.4 + Math.sin(t.spin * 3) * 0.15; }
    if (this.beam) this.beam.material.opacity = (this.allGot ? 0.42 : 0.22) + Math.sin(this.time * 2) * 0.06;
  }

  get allGot() { return this.list.every(t => t.got); }

  // What you're looking at (checked before the stalls and so on). o = eye, d = look direction.
  target(o, d) {
    if (this.state !== 'hunt') return null;
    for (const t of this.list) {
      if (t.got || !t.pos) continue;
      const vx = t.pos.x - o.x, vy = t.pos.y - o.y, vz = t.pos.z - o.z, dist = Math.hypot(vx, vy, vz);
      if (dist < 2.8 && (vx * d.x + vy * d.y + vz * d.z) / dist > 0.8) return { kind: 'hunt', thing: t, text: `Pick up the ${t.name.toLowerCase()}` };
    }
    const h = this.home, vx = h.x - o.x, vz = h.z - o.z, dd = Math.hypot(vx, vz);
    if (dd < 3.4 && (vx * d.x + vz * d.z) / (dd * (Math.hypot(d.x, d.z) || 1)) > 0.5) {
      if (this.allGot) return { kind: 'home', text: 'Go inside: you are home!' };
      return { kind: 'home-no', text: `Your home (${this.list.filter(t => !t.got).length} more to find first)` };
    }
    for (const [i, hm] of this.homes.entries()) {
      if (i === this.me) continue;
      if (Math.hypot(hm.x - o.x, hm.z - o.z) < 2.8) return { kind: 'home-no', text: `${this.net.name(this.order[i])}'s home, not yours` };
    }
    return null;
  }

  interact(t) {
    if (t.kind === 'hunt') { this.collect(t.thing); return true; }
    if (t.kind === 'home') { this.finish(); return true; }
    if (t.kind === 'home-no') { Sfx.play('click'); return true; }
    return false;
  }

  collect(t) {
    t.got = true;
    if (t.mesh) { this.g.scene.remove(t.mesh); t.mesh = null; }
    Sfx.play('tink');
    const n = this.list.filter(x => x.got).length;
    this.g.toast(`Found: ${t.name}!`, n === this.list.length ? 'That is everything. Now hurry home!' : `${n} of ${this.list.length}`, 2.2);
    this.net.relay({ k: 'got', n });
  }
  // the market calls this when you buy something at a stall
  bought(kind) { const t = this.list.find(x => x.type === 'buy' && x.kind === kind && !x.got); if (t && this.state === 'hunt') this.collect(t); }

  finish() {
    if (this.state !== 'hunt') return;
    this.state = 'home'; this.myTime = this.time;
    this.net.finish(+this.time.toFixed(2));
    Sfx.play('door');
    this.g.$('mk-fade').style.opacity = 0.85;
    this.showResults();
  }

  showResults() {
    if (this.state !== 'home') return;
    const net = this.net, rows = [...this.done.entries()].sort((a, b) => a[1].place - b[1].place);
    const mine = this.done.get(net.id);
    const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
    this.$('mk-res-title').textContent = mine ? (mine.place === 1 ? 'You win!' : `Home ${ord(mine.place)}`) : 'Home!';
    this.$('mk-res-sub').textContent = mine ? `You found everything and got home in ${fmt(mine.time)}.` : '';
    const still = this.order.filter(id => !this.done.has(id) && (id === net.id || net.players.has(id)));
    this.$('mk-res-table').innerHTML = '<table>' + rows.map(([id, r]) => `<tr class="${id === net.id ? 'me' : ''}"><td>${ord(r.place)}</td><td><span class="dot" style="background:${this.colorOf(id)}"></span>${id === net.id ? 'You' : esc(net.name(id))}</td><td>${fmt(r.time)}</td></tr>`).join('')
      + still.map(id => `<tr><td>-</td><td><span class="dot" style="background:${this.colorOf(id)}"></span>${esc(net.name(id))}</td><td>still hunting (${this.progress.get(id) || 0}/${this.list.length})</td></tr>`).join('') + '</table>';
    this.$('mk-results').classList.remove('hidden');
  }

  hud() {
    const net = this.net;
    const left = this.state === 'count' ? '' : fmt(Math.max(0, this.state === 'home' ? this.myTime : this.time));
    const items = this.list.map(t => `<li class="${t.got ? 'got' : ''}">${t.got ? '✔' : '☐'} ${t.name}</li>`).join('');
    const others = this.order.filter(id => id !== net.id && net.players.has(id)).map(id => {
      const d = this.done.get(id);
      return `<div class="who"><span class="dot" style="background:${this.colorOf(id)}"></span>${esc(net.name(id))}: ${d ? `home ${d.place === 1 ? '(winner)' : ''}` : `${this.progress.get(id) || 0}/${this.list.length}`}</div>`;
    }).join('');
    const goHome = this.allGot && this.state === 'hunt' ? '<div class="go-home">All found! Go home (the beam of light)</div>' : '';
    return `<div class="hd">Scavenger Hunt <span>${left}</span></div><ul>${items}</ul>${goHome}${others}`;
  }

  // the sidebar: your bag, one slot per thing on the list, lit up when it's yours
  bag() {
    const n = this.list.filter(t => t.got).length;
    return `<div class="bag-hd">Your bag<br><b>${n}/${this.list.length}</b></div>` + this.list.map(t => `<div class="slot ${t.got ? 'got' : ''}" title="${t.name}"><span>${ICONS[t.kind] || '❔'}</span><small>${t.got ? t.name.replace(/^Buy an? /, '') : '?'}</small></div>`).join('');
  }

  dispose() {
    const net = this.net;
    Object.assign(net.on, this.saved);
    this.$('mk-hunt').classList.add('hidden'); this.$('mk-bag').classList.add('hidden');
    this.$('mk-results').classList.add('hidden');
    this.$('mk-help').innerHTML = '<b>WASD</b> walk · <b>Shift</b> hurry · <b>E</b> buy / sit / ride · <b>Click</b> use what you hold · <b>Q</b> put it away · <b>M</b> music · <b>Esc</b> pause';
  }
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
