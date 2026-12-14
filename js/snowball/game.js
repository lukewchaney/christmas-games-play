// Snowball Fight: first-person snowball battle against NPCs (free-for-all or teams).
import * as THREE from 'three';
import { makeMaterials, setupSky, Snowfall, makePerson, SKIN_TONES, twinkleLights } from '../shared/winter.js';
import { Sfx, Music } from '../shared/audio.js';
import { World, MAPS, DUG_H } from './maps.js';
import { makeShovel } from '../shared/shovel.js';
import { makeGloveArm } from '../shared/glove.js';
import { PixelPass } from '../shared/pixel.js';
import { skate } from '../shared/ice.js';
import { TouchControls, isTouch } from '../shared/touch.js';
import { initNpc, updateNpc, npcOnHit } from './npc.js';
import { LayerNav } from '../shared/nav/grid.js';
import { RecastNav } from '../shared/nav/recast.js';
import { separate } from '../shared/nav/agent.js';

export const CFG = {
  walk: 5.2, sprint: 8.0, crouchWalk: 2.4, accel: 38, airAccel: 9, jumpV: 5.4, gravity: 14,
  standH: 1.8, crouchH: 1.35, eyeStand: 1.62, eyeCrouch: 1.12, radius: 0.36, hitR: 0.4,
  throwSpeed: 21, ballR: 0.11, ballGravity: 9.8,
  reach: 3.6, buildReach: 5, maxSnow: 3,
  gatherTime: 0.55, chipTime: 0.8, icicleTime: 0.35, buildTime: 2.0, throwCd: 0.45, swingTime: 0.4, icicleRange: 2.4,
  respawnTime: 4, icicleRespawn: 25, icicleCold: 4, snowballCold: 1,
};

export const TEAMS = {
  A: { name: 'Red Team', coat: 0xc0392b, scarf: 0xf3f3f3, css: '#ff6b6b' },
  B: { name: 'Green Team', coat: 0x23804c, scarf: 0xf3f3f3, css: '#5fd38d' },
};
const FFA_COATS = [0xc0392b, 0x23804c, 0x2f6fd0, 0x8e44ad, 0xe67e22, 0x16a085, 0xd4ac0d, 0x6d7b8d, 0xc2185b, 0x795548, 0x1abc9c, 0x34495e];
const HATS = [0xffffff, 0xc0392b, 0x2e8b57, 0xf2c14e, 0x2f6fd0, 0xe8e8e8];
const SCARVES = [0xc0392b, 0x2e8b57, 0xf2c14e, 0x2f6fd0, 0xffffff, 0x8e44ad];
const NAMES = ['Holly', 'Jasper', 'Noel', 'Ivy', 'Clara', 'Fred', 'Tinsel Tim', 'Nutmeg', 'Pip', 'Juniper', 'Gus', 'Belle',
  'Robin', 'Hazel', 'Otto', 'Mitzi', 'Rudy', 'Poppy', 'Bram', 'Elsie', 'Comet', 'Frosty Fran', 'Sprout', 'Cocoa'];

const V = () => new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const css = hex => '#' + hex.toString(16).padStart(6, '0');
import { SnowOnline } from './online.js';
import { PLAYER_COLORS, rng, nameTag } from '../shared/net.js';

class Fighter {
  constructor(game, o) {
    this.game = game;
    this.id = o.id; this.name = o.name; this.team = o.team; this.isPlayer = !!o.isPlayer; this.remote = !!o.remote;
    this.coat = o.coat; this.color = o.color;
    this.pos = V(); this.vel = V(); this.wish = V();
    this.yaw = 0; this.pitch = 0; this.crouch = false; this.crouchT = 0; this.onGround = true; this.wantJump = false;
    this.cold = 0; this.lives = game.opts.lives; this.out = false; this.eliminated = false; this.respawnT = 0;
    this.snow = 0; this.icicle = 0; this.slot = 0;
    this.action = null; this.actionT = 0; this.actionDur = 0; this.actionData = null;
    this.throwCd = 0; this.swingT = 0; this.swingHit = -1; this.throwAnim = 0; this.hitFlash = 0; this.fallT = 0; this.animT = 0;
    this.stats = { hits: 0, outs: 0, frozen: 0 }; this.place = 0; this.lastHitBy = null;
    if (!this.isPlayer) {
      this.model = makePerson({ coat: o.coat, hat: o.hat, scarf: o.scarf, skin: o.skin });
      this.model.root.scale.setScalar(0.92);
      this.model.root.rotation.order = 'YXZ';
      game.scene.add(this.model.root);
      this.items = makeHeldItems(game.mats);
      this.model.hand.add(this.items.group);
      // nametag over the head, the name in the team colour (a cold, frosted coat no longer hides which side they're on);
      // walls and forts hide it, so it doesn't give away someone hiding
      this.tag = nameTag(THREE, this.name, o.color, { colorText: true, depthTest: true }); this.tag.position.y = 2.25; this.model.root.add(this.tag);
    }
  }
  get height() { return lerp(CFG.standH, CFG.crouchH, this.crouchT); }
  get eye() { return this.pos.y + lerp(CFG.eyeStand, CFG.eyeCrouch, this.crouchT); }
  get busy() { return this.action !== null; }
  aimDir(out) { const cp = Math.cos(this.pitch); return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); }
  forward(out) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
}

// Small snowball / icicle / shovel that NPCs hold in their right mitten.
function makeHeldItems(m) {
  const group = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), m.snow); ball.position.y = -0.05; group.add(ball);
  const ice = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.6, 6), m.icicle); ice.position.set(0, -0.3, 0); ice.rotation.x = Math.PI; group.add(ice);   // held like a club, along the arm
  const shovel = makeShovel(); shovel.rotation.x = Math.PI; shovel.scale.setScalar(0.9);   // the approved 3D shovel, blade down along the arm
  group.add(shovel);
  return { group, ball, ice, shovel };
}

class Particles {
  constructor(scene, tex, n = 700) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3).fill(-999); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.14, map: tex, transparent: true, depthWrite: false, color: 0xf4f9ff }));
    this.points.frustumCulled = false; scene.add(this.points);
  }
  burst(p, count = 14, speed = 3, up = 2.5) {
    for (let k = 0; k < count; k++) {
      const i = this.i = (this.i + 1) % this.n, j = i * 3;
      this.pos[j] = p.x; this.pos[j + 1] = p.y; this.pos[j + 2] = p.z;
      this.vel[j] = (Math.random() - 0.5) * speed; this.vel[j + 1] = Math.random() * up; this.vel[j + 2] = (Math.random() - 0.5) * speed;
      this.life[i] = 0.5 + Math.random() * 0.5;
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      const j = i * 3;
      this.life[i] -= dt;
      this.vel[j + 1] -= 9 * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const fl = this.floor ? this.floor(this.pos[j], this.pos[j + 2]) + 0.02 : 0.02;
      if (this.pos[j + 1] < fl) { this.pos[j + 1] = fl; this.vel[j] *= 0.5; this.vel[j + 2] *= 0.5; this.vel[j + 1] = 0; }
      if (this.life[i] <= 0) this.pos[j + 1] = -999;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : Infinity;
}

export class SnowballGame {
  constructor(opts, onExit) {
    this.opts = opts; this.onExit = onExit;
    this.root = document.getElementById('game-root');
    this.$ = id => document.getElementById(id);
    this.keys = new Set();
    this.state = 'countdown'; this.stateT = 3.6; this.lastCount = 4;
    this.meleeOnly = opts.map === 'rink';       // the Ice Rink: icicles only (chipped from the ice), no snowballs
    this.paused = true; this.time = 0;
    this.projectiles = []; this.feedItems = [];
    this.tmpO = V(); this.tmpD = V(); this.tmpV = V();
    this.hintText = ''; this.hintT = 0;
    this.spectate = 0; this.showScores = false;
    this._hudCache = {};
    this.stepT = 0;

    this.setupRenderer();
    this.setupWorld();
    this.setupViewModel();
    this.setupFighters();
    this.bindInput();
    this.setupHud();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------- setup ----------
  setupRenderer() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    r.setSize(window.innerWidth, window.innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.autoClear = false;
    this.pixel = new PixelPass(r, { lines: this.opts.pixelLines || 540 });
    this.canvas = r.domElement; this.canvas.id = 'game-canvas';
    this.root.prepend(this.canvas);
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 500);
    this.camera.rotation.order = 'YXZ';
    this.onResize = () => {
      r.setSize(window.innerWidth, window.innerHeight); this.pixel.resize();
      this.camera.aspect = this.vcam.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix(); this.vcam.updateProjectionMatrix();
    };
    window.addEventListener('resize', this.onResize);
  }

  setupWorld() {
    const scene = this.scene = new THREE.Scene();
    this.mats = makeMaterials();
    const map = MAPS[this.opts.map];
    setupSky(scene, map.sky);
    this.world = new World(scene, this.mats);
    map.build(this.world);
    this.snowfall = new Snowfall(scene, this.mats);
    this.particles = new Particles(scene, this.mats.dot);
    this.particles.floor = (x, z) => this.world.groundY(x, z);
    // Snow fort outline (shovel): three see-through boxes with edges, green = can dig here, red = can't.
    this.dugRot = 0;
    this.ghost = new THREE.Group(); this.ghost.visible = false; scene.add(this.ghost);
    this.ghostFill = new THREE.MeshBasicMaterial({ color: 0x44ff66, transparent: true, opacity: 0.22, depthWrite: false, fog: false });
    this.ghostLine = new THREE.LineBasicMaterial({ color: 0x44ff66, fog: false });
    const unit = new THREE.BoxGeometry(1, 1, 1), edges = new THREE.EdgesGeometry(unit);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(unit, this.ghostFill), new THREE.LineSegments(edges, this.ghostLine));
      this.ghost.add(g);
    }
    this.ballGeo = new THREE.SphereGeometry(CFG.ballR, 10, 8);
    this.setupNav();
  }

  // NPC walk map (shared/nav): a Recast navmesh (tested best here: tools/nav_compare.mjs, 2026-12-14), built when the
  // game starts; if Recast can't load, the walk grid (grid.js) instead. ?nav=grid forces the grid (for comparing).
  setupNav() {
    const w = this.world, mode = this.navMode = new URLSearchParams(location.search).get('nav') === 'grid' ? 'grid' : 'recast';
    this.nav = null; this.navReady = false;
    // ice: slow and slippery, so walk round it when there's a way (the Ice Rink is all about the ice: no extra cost there)
    const cost = (x, y, z) => w.onIce(x, z) && y < w.groundY(x, z) + 0.2 ? (this.meleeOnly ? 1 : 4) : 1;
    const o = { half: w.half, radius: CFG.radius + 0.04, height: 1.75, climb: 0.42, cost };
    const box = gr => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const b of gr) { x0 = Math.min(x0, b.min.x); z0 = Math.min(z0, b.min.z); x1 = Math.max(x1, b.max.x); z1 = Math.max(z1, b.max.z); } return [x0, z0, x1, z1]; };
    w.onWalls = (kind, group) => {
      const n = this.nav; if (!n) return;
      if (n.rebuild) n.rebuild(...box(group));
      else for (const b of group) kind === 'add' ? n.addBox(b, b) : n.removeBox(b);
    };
    const grid = () => { this.navMode = 'grid'; this.nav = new LayerNav(w, o); this.navReady = true; };
    if (mode === 'recast') {
      RecastNav.create(w, o).then(n => { if (this.world !== w) return; this.nav = n; for (const b of w.walls) n.addBox(b, b); this.navReady = true; })
        .catch(e => { console.warn('Recast navmesh failed, using the walk grid', e); if (this.world === w) grid(); });
    } else grid();
  }

  setupViewModel() {
    const vs = this.vscene = new THREE.Scene();
    vs.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.7));
    const dl = new THREE.DirectionalLight(0xfff0dd, 1.5); dl.position.set(1, 2, 1); vs.add(dl);
    this.vcam = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 10);
    const m = this.mats;
    const coatHex = 0x4e5f45;
    const rig = this.vrig = new THREE.Group(); vs.add(rig);
    const coat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.85 });
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.55), coat); sleeve.position.set(0.05, -0.06, 0.27); rig.add(sleeve);
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.06), m.white); cuff.position.set(0.04, -0.04, 0.02); rig.add(cuff);
    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc62a2a, roughness: 0.9 }));
    mitten.scale.set(1, 0.9, 1.2); mitten.position.set(0.02, 0, -0.04);
    sleeve.visible = cuff.visible = false;   // the approved 3D glove arm (below) replaces the old box sleeve, cuff and ball mitten
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), m.snow); ball.position.set(0.0, 0.07, -0.09); rig.add(ball);
    const ice = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.45, 8), m.icicle); ice.geometry.translate(0, 0.2, 0); ice.position.set(0.01, 0.02, -0.06); ice.rotation.x = -0.45;   // upright, like a club rig.add(ice);
    // The approved 3D shovel (only shown while digging): gripped in the mitten, shaft running forward, down and a little
    // left so the blade sits in the lower middle of the view, scoop face turned up toward you.
    // Drawn at 0.6 scale (like held items in shooters) so it fits the view: grip at G, blade centre aimed at B (lower
    // middle of the screen), scoop face turned toward the camera (and a bit up) so you see into it.
    const shovel = makeShovel(); shovel.scale.setScalar(0.6); shovel.position.set(0.02, 0, -0.04); rig.add(shovel);
    const G = new THREE.Vector3(0.29, -0.27, -0.56), B = new THREE.Vector3(-0.06, -0.38, -0.98);
    const dir = B.clone().sub(G).normalize();
    const face = B.clone().negate().normalize().addScaledVector(new THREE.Vector3(0, 1, 0), 0.6);
    face.addScaledVector(dir, -face.dot(dir)).normalize();
    shovel.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(dir, face), dir, face));
    // The approved 3D knitted glove + sleeve, gripping the handle at the shovel's origin; turned about the handle so the
    // arm runs back toward the lower right of the screen.
    const AS = 1.4;                                       // bigger hand in view; pole radius scaled so the fist still closes on the handle
    const arm = makeGloveArm({ sleeveLen: 1.5, pole: 0.019 / AS }); arm.scale.setScalar(AS); shovel.add(arm);   // long sleeve: its end never shows, even when the dig lifts the arm
    const want = new THREE.Vector3(1, -0.6, 0).applyQuaternion(shovel.quaternion.clone().invert());
    arm.rotation.y = Math.atan2(-want.z, want.x);
    // Left hand: the same glove mirrored (Z flipped makes it a left hand), gripping further down the handle toward the blade (the front hand),
    // its sleeve running off the lower left of the screen.
    const armL = makeGloveArm({ sleeveLen: 1.5, pole: 0.019 / AS }); armL.scale.set(AS, AS, -AS); armL.position.y = 0.3; shovel.add(armL);
    const wantL = new THREE.Vector3(-1, -0.7, 0.4).applyQuaternion(shovel.quaternion.clone().invert());
    armL.rotation.order = 'YXZ';                        // roll about the forearm first, then turn about the handle
    armL.rotation.x = Math.PI;                            // underhand grip: fingers under the handle (user 2026-12-10)
    armL.rotation.y = Math.atan2(-wantL.z, wantL.x);
    const load = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), m.snow);     // a scoop of snow on the blade
    load.scale.set(0.085, 0.11, 0.045); load.position.set(0, 0.9, 0.045); load.visible = false; shovel.add(load);
    this.vm = { ball, ice, shovel, load, shovelDir: dir, base: new THREE.Vector3(0.27, -0.27, -0.52), bob: 0, switchT: 0 };
    rig.position.copy(this.vm.base);

    // Pixel-art hand sprites (960x540 layers made like Dragon King's hands). Each is a screen-space plane inside a group
    // whose origin is the fist, so swings turn around the hand; anchored bottom-right, moved in whole sprite pixels.
    this.sscene = new THREE.Scene();
    this.scam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    const W = 2 * 16 / 9;
    const mk = (file, fx, fy) => {                       // fx, fy = fist centre in the 960x540 layer
      const tex = new THREE.TextureLoader().load('assets/hand/' + file + '.png');
      tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
      const grp = new THREE.Group(), px = (fx / 960 - 0.5) * W, py = (0.5 - fy / 540) * 2;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, toneMapped: false }));
      mesh.position.set(-px, -py, 0); grp.add(mesh); grp.userData.pivot = [px, py]; grp.visible = false;
      this.sscene.add(grp); return grp;
    };
    this.hands = { snowball: mk('snowball', 779, 384), icicle: mk('icicle', 762, 356), shovel: mk('shovel', 751, 388) };
  }

  setupFighters() {
    if (this.opts.online) return this.setupOnlineFighters();
    const o = this.opts, fighters = this.fighters = [];
    let id = 0, names = [...NAMES].sort(() => Math.random() - 0.5);
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const mine = o.myTeam === 'B' ? 'B' : 'A', other = mine === 'A' ? 'B' : 'A';
    const player = this.player = new Fighter(this, { id: id++, name: 'You', team: o.mode === 'teams' ? mine : 'P0', isPlayer: true, color: o.mode === 'teams' ? TEAMS[mine].css : '#ffe27a' });
    fighters.push(player);
    const addNpc = (team, coat, color) => {
      const f = new Fighter(this, { id: id, name: names[id % names.length], team, coat, color, hat: pick(HATS), scarf: o.mode === 'teams' ? TEAMS[team].scarf : pick(SCARVES), skin: pick(SKIN_TONES) });
      id++;
      initNpc(f, o.difficulty);
      fighters.push(f);
    };
    if (o.mode === 'teams') {
      for (let i = 0; i < o.allies; i++) addNpc(mine, TEAMS[mine].coat, TEAMS[mine].css);
      for (let i = 0; i < o.enemies; i++) addNpc(other, TEAMS[other].coat, TEAMS[other].css);
    } else {
      for (let i = 0; i < o.bots; i++) { const c = FFA_COATS[(i + 1) % FFA_COATS.length]; addNpc('P' + (i + 1), c, css(c)); }
    }
    // starting positions
    const used = { A: 0, B: 0, all: 0 };
    const all = [...this.world.spawns.all].sort(() => Math.random() - 0.5);
    for (const f of fighters) {
      let s;
      if (o.mode === 'teams') { const list = this.world.spawns[f.team]; s = list[used[f.team]++ % list.length]; }
      else s = all[used.all++ % all.length];
      this.placeAt(f, s);
    }
  }

  // Online: one fighter per player in the room, plus the computer players the host asked for. Teams: each player picks; bots fill the smaller team.
  setupOnlineFighters() {
    const o = this.opts, net = o.online.net, fighters = this.fighters = [];
    const order = o.online.order.filter(id => id === net.id || net.players.has(id));
    if (!order.includes(net.id)) order.push(net.id);
    this.online = new SnowOnline(this, net);
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    order.forEach((nid, i) => {
      const me = nid === net.id, team = o.mode === 'teams' ? ((o.online.teams && o.online.teams[nid]) || (i % 2 ? 'B' : 'A')) : 'P' + i;
      const coat = o.mode === 'teams' ? TEAMS[team].coat : parseInt(PLAYER_COLORS[i % PLAYER_COLORS.length].slice(1), 16);
      const color = o.mode === 'teams' ? TEAMS[team].css : PLAYER_COLORS[i % PLAYER_COLORS.length];
      const f = new Fighter(this, { id: i, name: me ? 'You' : net.name(nid), team, coat, color, isPlayer: me, remote: !me, hat: pick(HATS), scarf: o.mode === 'teams' ? TEAMS[team].scarf : pick(SCARVES), skin: SKIN_TONES[nid % SKIN_TONES.length] });
      fighters.push(f); this.online.add(nid, f);
      if (me) this.player = f;
    });
    // computer players: the host's browser runs them (ids 'b0', 'b1'...); on everyone else's screen they're remote,
    // like the other players. Names and teams come from the start seed, so they match on every screen.
    const nb = Math.max(0, Math.min(o.online.bots | 0, 12 - order.length));
    const runHere = o.online.botHost === net.id;
    this.online.botOwner = o.online.botHost ?? null;
    const rnd = rng(o.online.seed || 1), names = [...NAMES];
    for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
    for (let i = 0; i < nb; i++) {
      const n = order.length + i;
      let team = 'P' + n;
      if (o.mode === 'teams') { const a = fighters.filter(f => f.team === 'A').length, b = fighters.filter(f => f.team === 'B').length; team = a <= b ? 'A' : 'B'; }   // fill the smaller team
      const coat = o.mode === 'teams' ? TEAMS[team].coat : FFA_COATS[n % FFA_COATS.length];
      const f = new Fighter(this, { id: n, name: names[i % names.length], team, coat, color: o.mode === 'teams' ? TEAMS[team].css : css(coat), remote: !runHere, hat: pick(HATS), scarf: o.mode === 'teams' ? TEAMS[team].scarf : pick(SCARVES), skin: SKIN_TONES[(i * 3 + 1) % SKIN_TONES.length] });
      f.baseName = f.name;
      if (runHere) { initNpc(f, o.difficulty); this.online.bots.push(f); }
      fighters.push(f); this.online.add('b' + i, f);
    }
    // the same spawn spots on every screen, spread out
    fighters.forEach((f, i) => {
      const list = o.mode === 'teams' ? this.world.spawns[f.team] : this.world.spawns.all;
      const k = o.mode === 'teams' ? fighters.slice(0, i).filter(q => q.team === f.team).length : Math.floor(i * list.length / fighters.length);
      const s = list[k % list.length];
      f.pos.set(s.x, 0, s.z); f.pos.y = this.world.floorAt(s.x, s.z, CFG.radius, this.world.groundY(s.x, s.z) + 0.38); f.yaw = s.yaw;
      if (f.net) f.net.to.copy(f.pos);
    });
  }

  placeAt(f, s) {
    f.pos.set(s.x + (Math.random() - 0.5) * 0.4, 0, s.z + (Math.random() - 0.5) * 0.4);
    f.pos.y = this.world.floorAt(f.pos.x, f.pos.z, CFG.radius, this.world.groundY(f.pos.x, f.pos.z) + 0.38);
    f.vel.set(0, 0, 0); f.yaw = s.yaw; f.pitch = 0;
    f.cold = 0; f.out = false; f.fallT = 0; f.snow = 0; f.icicle = 0; f.slot = 0; f.action = null; f.crouch = false; f.crouchT = 0;
    if (f.model) { f.model.root.visible = true; f.model.root.rotation.x = 0; }
    if (f.ai) f.ai.reset = true;
  }

  // Respawn at the spot that is farthest from enemies.
  respawn(f) {
    const list = this.opts.mode === 'teams' ? this.world.spawns[f.team] : this.world.spawns.all;
    let best = list[0], bestD = -1;
    for (const s of list) {
      let d = Infinity;
      for (const e of this.fighters) if (!e.out && this.isEnemy(f, e)) d = Math.min(d, (e.pos.x - s.x) ** 2 + (e.pos.z - s.z) ** 2);
      if (d > bestD) { bestD = d; best = s; }
    }
    this.placeAt(f, best);
  }

  // Out of lives: take over the computer player you're watching (your own team in Teams). Online the host's browser
  // says yes or no; offline it just happens.
  canTakeOver(f) {
    if (!f) return false;
    if (this.online) return this.online.canTakeOver(f);
    const p = this.player;
    return f !== p && !f.isPlayer && !f.out && !f.eliminated && this.state === 'play' && p.eliminated && (this.opts.mode !== 'teams' || f.team === p.team);
  }
  tryTakeOver() {
    if (!this.player.eliminated || this.state !== 'play') return;
    const f = this.spectating;
    if (!this.canTakeOver(f)) { this.hint(this.opts.mode === 'teams' ? 'Watch a computer player on your team, then press E to take over' : 'Watch a computer player, then press E to take over'); return; }
    if (!this.online) { f.baseName = f.baseName || f.name; f.name = `You (as ${f.baseName})`; if (f.tag) { f.model.root.remove(f.tag); f.tag = null; } this.becomeFighter(f); return; }
    this.online.askTakeOver(f);
    this.hint(`Taking over ${f.name}...`);
  }
  // you are now fighter f (a computer player you took over): input, camera and HUD follow this.player
  becomeFighter(f) {
    const old = this.player;
    old.isPlayer = false;
    f.isPlayer = true; f.remote = false; f.ai = null; f.wish.set(0, 0, 0);
    if (f.model) f.model.root.visible = false;
    if (this.spectating === f) this.spectating = null;
    this.player = f;
    this.selectSlot(f, f.slot);
    this.hintT = 0;
    this.toast(`You took over ${f.baseName}!`, 'Back in the fight', 2.2);
  }

  // ---------- input ----------
  bindInput() {
    const c = this.canvas;
    this.onKeyDown = e => {
      if (e.code === 'Tab') { e.preventDefault(); this.showScores = true; }
      if (e.repeat) return;
      this.keys.add(e.code);
      const p = this.player;
      if (e.code === 'KeyC') { p.crouch = !p.crouch; }
      if (e.code === 'Space') { if (p.crouch) p.crouch = false; else p.wantJump = true; }
      if (e.code.startsWith('Digit')) { const n = +e.code.slice(5) - 1; if (n >= 0 && n < 3) this.selectSlot(p, n); }
      if (e.code === 'KeyM') Music.toggle();
      if (e.code === 'Enter' && this.player.eliminated && this.state === 'play') this.endMatch(true);
      if (e.code === 'KeyE') this.tryTakeOver();
    };
    this.onKeyUp = e => { this.keys.delete(e.code); if (e.code === 'Tab') this.showScores = false; };
    this.onMouseMove = e => {
      if (document.pointerLockElement !== c) return;
      const s = 0.0022 * this.opts.sensitivity;
      const p = this.player;
      p.yaw -= e.movementX * s;
      p.pitch = clamp(p.pitch - e.movementY * s, -1.45, 1.45);
    };
    this.onMouseDown = e => {
      if (document.pointerLockElement !== c) { if (this.state !== 'over') c.requestPointerLock(); return; }
      Sfx.unlock();
      if (this.player.eliminated) { this.spectate++; return; }
      if (e.button === 0) this.primary(this.player);
      if (e.button === 2) this.secondary(this.player);
    };
    this.onWheel = e => {
      if (document.pointerLockElement !== c) return;
      const p = this.player;
      if (p.slot === 2 && !p.busy) { this.dugRot = (this.dugRot + (e.deltaY > 0 ? 1 : 3)) % 4; Sfx.play('click', 0.4); return; }   // shovel: scroll turns the fort
      this.selectSlot(p, (p.slot + (e.deltaY > 0 ? 1 : 2)) % 3);
    };
    this.onLockChange = () => {
      if (this.touch) return;
      const locked = document.pointerLockElement === c;
      if (!locked && this.state !== 'over') this.setPaused(true);
      if (locked) this.setPaused(false);
    };
    this.onContext = e => e.preventDefault();
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('mousemove', this.onMouseMove);
    c.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('wheel', this.onWheel, { passive: true });
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('contextmenu', this.onContext);
    if (isTouch()) {          // phone / tablet: arrow pad, jump/crouch button, Throw + Make buttons (shared/touch.js)
      const P = () => this.player;          // (this.player can change: taking over a computer player online)
      this.touch = new TouchControls({
        onLook: (dx, dy) => { const p = P(), s = 0.0022 * this.opts.sensitivity; p.yaw -= dx * s; p.pitch = clamp(p.pitch - dy * s, -1.45, 1.45); },
        onJump: () => { const p = P(); if (p.crouch) p.crouch = false; else p.wantJump = true; }, onCrouch: () => { const p = P(); p.crouch = !p.crouch; },
        onPrimary: d => { if (!d) return; Sfx.unlock(); const p = P(); if (p.eliminated) this.spectate++; else this.primary(p); },
        onSecondary: d => { const p = P(); if (d && !p.eliminated) this.secondary(p); else if (d) this.tryTakeOver(); },
        onPause: () => this.setPaused(true),
        labels: { primary: 'Throw', secondary: 'Make' },
        extra: [{ label: 'Switch', on: () => { const p = P(); this.selectSlot(p, (p.slot + 1) % 3); } }, { label: 'Turn fort', on: () => { this.dugRot = (this.dugRot + 1) % 4; } }, { label: 'Scores', on: () => { this.showScores = !this.showScores; } }],
      });
    }
  }

  setPaused(p) {
    this.paused = p;
    this.$('sb-pause').classList.toggle('hidden', !p);
    this.keys.clear();
    if (this.touch) this.touch.show(!p);
  }

  selectSlot(f, n) {
    if (f.slot === n || f.busy) return;
    f.slot = n;
    if (f.isPlayer) this.vm.switchT = 1;
  }

  // ---------- actions (shared by player and NPCs) ----------
  aimTarget(f) {
    const o = this.tmpO.set(f.pos.x, f.eye, f.pos.z), d = f.aimDir(this.tmpD);
    const r = { icicle: null, wall: null, snow: null, build: null, ice: false };
    let icT = CFG.reach, ic = null;
    for (const c of this.world.icicles) {
      if (!c.available) continue;
      const t = raySphere(o, d, c.pos, 0.38);
      if (t < icT) { icT = t; ic = c; }
    }
    const hit = this.world.raycast(o, d, CFG.buildReach);
    if (ic && (!hit || hit.t > icT)) { r.icicle = ic; return r; }
    if (!hit) return r;
    if (hit.box && hit.box.wall && hit.t <= CFG.reach) r.wall = hit.box;
    const ice = hit.ground && this.world.onIce(hit.point.x, hit.point.z);
    r.ice = ice && hit.t <= CFG.reach;
    if (((hit.ground && !ice) || (hit.box && hit.box.snow)) && hit.t <= CFG.reach) r.snow = hit.point;
    if (hit.ground && !ice) r.build = hit.point;
    return r;
  }

  startAction(f, name, dur, data = null) {
    f.action = name; f.actionT = 0; f.actionDur = dur; f.actionData = data;
    if (name === 'gather') this.sound('gather', f);
    if (name === 'chip') this.sound('scoop', f);
    if (name === 'build') this.sound('build', f);
  }

  primary(f) {
    if (f.out || f.busy || this.state !== 'play') return false;
    if (f.slot === 0) {
      if (f.snow > 0 && f.throwCd <= 0) { this.throwSnowball(f); return true; }
      if (f.snow === 0 && f.isPlayer) this.hint('No snowballs! Right-click the snow to make one.');
    } else if (f.slot === 1) {
      if (f.icicle > 0 && f.swingT <= 0) { this.swingIcicle(f); return true; }
      if (f.icicle === 0 && f.isPlayer) this.hint('No icicle. Right-click one hanging from a roof or tree, then bonk someone with it.');
    } else {
      const plan = this.dugoutPlan(f);
      if (plan && plan.wall) { if (f.isPlayer) this.hint('Right-click to knock this snow fort down.'); return false; }
      if (!plan) { if (f.isPlayer) this.hint('Look at flat, snowy ground nearby to dig a snow fort.'); return false; }
      if (!plan.ok) { if (f.isPlayer) this.hint('No room for a snow fort there.'); return false; }
      this.startAction(f, 'build', CFG.buildTime, { group: this.world.addDugout(plan.segs, f) });
      if (this.online && !f.remote) this.online.sendDig(plan, CFG.buildTime, f);
      return true;
    }
    return false;
  }

  secondary(f) {
    if (f.out || f.busy || this.state !== 'play') return false;
    const a = this.aimTarget(f);
    if (f.slot === 2) {                   // shovel: knock down a snow fort that someone dug (the map's own walls stay)
      if (a.wall) {
        const wl = a.wall;
        if (this.online && !f.remote) this.online.sendUnwall(wl, f);
        this.world.removeWall(wl); this.particles.burst(this.tmpO.copy(wl.mesh.position), 30, 4, 3); this.sound('scoop', f);
        return true;
      }
      if (f.isPlayer) this.hint('Right-click a snow fort that was dug with a shovel to knock it down.');
      return false;
    }
    if (a.icicle) {
      if (f.icicle > 0) { if (f.isPlayer) this.hint('You can only carry one icicle.'); return false; }
      this.startAction(f, 'icicle', CFG.icicleTime, a.icicle); return true;
    }
    if (a.ice) {                          // chip an icicle out of the ice
      if (f.icicle > 0) { if (f.isPlayer) this.hint('You can only carry one icicle.'); return false; }
      this.startAction(f, 'chip', CFG.chipTime); return true;
    }
    if (a.snow && this.meleeOnly) { if (f.isPlayer) this.hint('Ice Rink: icicles only! Right-click the ice to chip one.'); return false; }
    if (a.snow) {
      if (f.snow >= CFG.maxSnow) { if (f.isPlayer) this.hint('Your hands are full: 3 snowballs.'); return false; }
      this.startAction(f, 'gather', CFG.gatherTime); return true;
    }
    if (f.isPlayer) this.hint(this.meleeOnly ? 'Look down at the ice to chip an icicle.' : 'Look down at the snow to make a snowball.');
    return false;
  }

  // Where a snow fort would go: centred on the ground you look at (at least 2 m away), turned to face the way you look
  // (closed side away from you) plus your scroll-wheel turns. null = not looking at ground; {wall} = looking at a fort.
  dugoutPlan(f) {
    const a = this.aimTarget(f);
    if (a.wall) return { wall: a.wall };
    if (!a.build && !a.ice) return null;
    const fwd = f.forward(this.tmpV), pt = a.build || this.world.raycast(this.tmpO.set(f.pos.x, f.eye, f.pos.z), f.aimDir(V()), CFG.buildReach).point;
    let x = pt.x, z = pt.z;
    const dist = Math.hypot(x - f.pos.x, z - f.pos.z);
    if (dist < 2) { x = f.pos.x + fwd.x * 2; z = f.pos.z + fwd.z * 2; }
    let dir = Math.abs(fwd.x) > Math.abs(fwd.z) ? (fwd.x > 0 ? 0 : 2) : (fwd.z > 0 ? 1 : 3);
    if (f.isPlayer) dir = (dir + this.dugRot) % 4;
    const segs = this.world.dugoutSegs(x, z, dir);
    const R = CFG.radius;
    const ok = !a.ice && segs.every(s => this.world.segFits(s) &&
      !this.fighters.some(g => !g.out && g.pos.x + R > s.x0 && g.pos.x - R < s.x1 && g.pos.z + R > s.z0 && g.pos.z - R < s.z1));
    return { x, z, dir, segs, ok };
  }

  updateGhost() {
    const p = this.player;
    const show = p.slot === 2 && !p.out && !p.busy && this.state === 'play' && !this.spectating;
    const plan = show ? this.dugoutPlan(p) : null;
    this.ghost.visible = !!(plan && plan.segs);
    this.ghostOk = this.ghost.visible && plan.ok;
    if (!this.ghost.visible) return;
    const col = plan.ok ? 0x44ff66 : 0xff4444;
    this.ghostFill.color.setHex(col); this.ghostLine.color.setHex(col);
    plan.segs.forEach((s, i) => {
      const g = this.ghost.children[i];
      const { lo, hi } = this.world.baseUnder(s.x0, s.x1, s.z0, s.z1), h = DUG_H + hi - lo;
      g.position.set((s.x0 + s.x1) / 2, lo + h / 2 + 0.01, (s.z0 + s.z1) / 2);
      g.scale.set(s.x1 - s.x0, h, s.z1 - s.z0);
    });
  }

  wallSpotFree(x, z, alongX) {
    if (!this.world.wallFits(x, z, alongX)) return false;
    const hx = (alongX ? 2.2 : 0.6) / 2 + CFG.radius, hz = (alongX ? 0.6 : 2.2) / 2 + CFG.radius;
    return !this.fighters.some(g => !g.out && Math.abs(g.pos.x - x) < hx && Math.abs(g.pos.z - z) < hz);
  }

  finishAction(f) {
    const a = f.action, data = f.actionData;
    f.action = null;
    if (a === 'gather') { f.snow = Math.min(CFG.maxSnow, f.snow + 1); this.selectSlot(f, 0); }
    else if (a === 'chip') {
      f.icicle = 1; this.selectSlot(f, 1); this.sound('icicle', f);
      this.particles.burst(this.tmpO.set(f.pos.x - Math.sin(f.yaw) * 0.8, f.pos.y + 0.1, f.pos.z - Math.cos(f.yaw) * 0.8), 14, 2, 2);
    }
    else if (a === 'icicle') {
      if (data.available) {
        data.available = false; data.mesh.visible = false; data.respawn = CFG.icicleRespawn;
        f.icicle = 1; this.selectSlot(f, 1); this.sound('icicle', f);
        if (this.online && !f.remote) this.online.sendIcicle(data, f);
      }
    } else if (a === 'build') {
      this.world.setDugout(data.group, 1);
      for (const b of data.group) b.building = false;
      const m = data.group[0].mesh.position;
      this.particles.burst(this.tmpO.set(m.x, data.group[0].base + 1.2, m.z), 24, 3, 2);
    }
  }

  throwSnowball(f) {
    f.snow--; f.throwCd = CFG.throwCd; f.throwAnim = 1;
    const d = f.aimDir(V());
    const right = V().set(Math.cos(f.yaw), 0, -Math.sin(f.yaw));
    const p = V().set(f.pos.x, f.eye - 0.1, f.pos.z).addScaledVector(d, 0.45).addScaledVector(right, 0.15);
    if (this.world.solidAt(p)) p.set(f.pos.x, f.eye - 0.1, f.pos.z);
    const v = d.multiplyScalar(CFG.throwSpeed);
    v.x += f.vel.x * 0.3; v.z += f.vel.z * 0.3;
    const mesh = new THREE.Mesh(this.ballGeo, this.mats.snow); mesh.castShadow = true;
    mesh.position.copy(p); this.scene.add(mesh);
    this.projectiles.push({ pos: p, vel: v, owner: f, mesh, life: 5 });
    if (this.online && !f.remote) this.online.sendThrow({ pos: p, vel: v }, f);
    this.sound('throw', f);
    if (f.snow === 0 && !f.isPlayer && f.icicle) this.selectSlot(f, 1);
  }

  swingIcicle(f) { f.swingT = CFG.swingTime; f.swingHit = 0.12; this.sound('swing', f); }   // (online: the bonk or a miss is sent from resolveSwing)

  resolveSwing(f) {
    if (f.remote) return;                // their own screen works it out
    const fwd = f.forward(V());
    let best = null, bestD = CFG.icicleRange;
    for (const e of this.fighters) {
      if (e === f || e.out || !this.isEnemy(f, e)) continue;
      const dx = e.pos.x - f.pos.x, dz = e.pos.z - f.pos.z, d = Math.hypot(dx, dz);
      if (d > bestD || Math.abs(e.pos.y - f.pos.y) > 1.2) continue;
      if ((dx * fwd.x + dz * fwd.z) / (d || 1) < 0.5) continue;
      best = e; bestD = d;
    }
    if (!best) { if (this.online) this.online.sendSwing(f); return; }
    f.icicle = 0;
    if (this.online) this.online.sendBonk(best, CFG.icicleCold, f);   // everyone sees it; only the target's own screen adds the cold
    if (this.online && best.remote) {
      this.particles.burst(V().set(best.pos.x, best.pos.y + 1.2, best.pos.z), 26, 4, 3); this.sound('shatter', best);
      if (f.snow > 0) this.selectSlot(f, 0);
      return;
    }
    this.particles.burst(V().set(best.pos.x, best.pos.y + 1.2, best.pos.z), 26, 4, 3);
    this.sound('shatter', best);
    this.applyCold(best, CFG.icicleCold, f, 'icicle');
    if (f.snow > 0) this.selectSlot(f, 0);
  }

  isEnemy(a, b) { return a !== b && a.team !== b.team; }

  applyCold(t, amount, by, kind, head = false) {
    if (t.out || this.state !== 'play') return;
    t.cold = Math.min(this.opts.maxCold, t.cold + amount);
    t.hitFlash = 1; t.lastHitBy = by;
    by.stats.hits++;
    if (by.isPlayer) { this.$('sb-hitmarker').classList.remove('show'); void this.$('sb-hitmarker').offsetWidth; this.$('sb-hitmarker').classList.add('show'); Sfx.play('hitmarker'); }
    if (t.isPlayer) { Sfx.play('hitme'); this.screenSplat(kind); if (head) this.hint('Hit in the head! +2 cold'); }
    if (this.online && !t.remote) this.online.sendHit(by, kind, head, t);   // you or (on the host) a bot: tell the others
    if (head && by.isPlayer) this.hint('Headshot! +2 cold');
    if (t.ai) npcOnHit(this, t, by);
    if (t.cold >= this.opts.maxCold) this.knockOut(t, by, kind);
  }

  knockOut(t, by, kind = 'snowball') {
    t.out = true; t.lives--; t.stats.frozen++; by.stats.outs++;
    t.action = null; t.snow = 0; t.icicle = 0; t.fallT = 0; t.crouch = false;
    this.feed(by, t, kind);
    if (this.online && !t.remote) this.online.sendOut(by, kind, t);
    if (t.isPlayer) Sfx.play('frozen'); else if (by.isPlayer) Sfx.play('ko');
    if (t.lives > 0) t.respawnT = CFG.respawnTime;
    else { t.eliminated = true; t.place = this.fighters.filter(f => !f.eliminated).length + 1; }
    if (t.isPlayer) this.toast(t.lives > 0 ? 'Brrr! You froze!' : "You're out!", t.lives > 0 ? `Back in the fight in ${CFG.respawnTime} seconds` : 'Click to watch others · Enter for results', 2.5);
    this.checkEnd();
  }

  checkEnd() {
    if (this.state !== 'play') return;
    const left = this.fighters.filter(f => !f.eliminated);
    if (this.opts.mode === 'teams') {
      const a = left.filter(f => f.team === 'A').length, b = left.filter(f => f.team === 'B').length;
      if (a === 0 || b === 0) { this.winner = a > 0 ? 'A' : 'B'; this.endMatch(); }
    } else if (left.length <= 1) {
      if (left[0]) left[0].place = 1;
      this.winner = left[0] || null; this.endMatch();
    }
  }

  endMatch(early = false) {
    this.state = 'over'; this.stateT = early ? 0.1 : 2.2;
    if (early && this.opts.mode === 'teams') {
      const n = t => this.fighters.filter(f => f.team === t && !f.eliminated).length;
      this.winner = n('A') >= n('B') ? 'A' : 'B';
    } else if (early) {
      // rank the rest by lives then cold
      const left = this.fighters.filter(f => !f.eliminated).sort((a, b) => b.lives - a.lives || a.cold - b.cold);
      left.forEach((f, i) => f.place = i + 1);
      this.winner = left[0] || null;
    }
  }

  // ---------- simulation ----------
  frame = (now) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (!this.paused || this.online) this.update(dt);     // online: the fight goes on while you're paused
    this.render(dt);
  };

  update(dt) {
    this.time += dt;
    const p = this.player;
    if (this.state === 'countdown') {
      this.stateT -= dt;
      const n = Math.ceil(this.stateT - 0.6);
      if (n !== this.lastCount && n >= 1 && n <= 3) { this.lastCount = n; this.toast(String(n), '', 0.8); Sfx.play('count'); }
      if (this.stateT <= 0.6 && this.lastCount !== 0) { this.lastCount = 0; this.toast('Snowball fight!', '', 1.2); Sfx.play('go'); }
      if (this.stateT <= 0) this.state = 'play';
    } else if (this.state === 'over') {
      this.stateT -= dt;
      if (this.stateT <= 0 && !this.resultsShown) this.showResults();
    }
    const live = this.state !== 'countdown';

    // player intent
    if (!p.out && live && !this.paused) {
      const tm = this.touch ? this.touch.move : { f: 0, s: 0 };
      const f = clamp((this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0) + tm.f, -1, 1);
      const s = clamp((this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0) + tm.s, -1, 1);
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      p.wish.set(fx * f + rx * s, 0, fz * f + rz * s);
      if (p.wish.lengthSq() > 1) p.wish.normalize();
      p.sprint = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || !!(this.touch && this.touch.sprint)) && f > 0 && !p.crouch;
    } else p.wish.set(0, 0, 0);

    for (const f of this.fighters) {
      if (f.remote) { this.online.step(f, dt); continue; }
      if (!f.isPlayer && live && this.state === 'play' && !f.out) updateNpc(this, f, dt);
      this.updateFighter(f, dt, live);
    }
    // bodies never overlap: NPCs are pushed apart (the player and online players are only pushed against, never moved)
    separate(this.fighters.filter(f => !f.out), CFG.radius, f => !f.isPlayer && !f.remote,
      f => { for (let k = 0; k < 2; k++) this.world.collideCircle(f.pos, CFG.radius, f.pos.y + 0.38, f.pos.y + f.height); },   // (twice: wall corners)
      f => f.ai && (f.ai.mode === 'goto' || f.ai.mode === 'hunt' || f.ai.mode === 'perch' || f.ai.mode === 'icicle') ? f.wish : null, dt,
      (a, b) => !(a.ai && a.ai.target === b) && !(b.ai && b.ai.target === a));   // (squeeze only when travelling, never in a scuffle)
    if (this.online) this.online.tick(performance.now());
    this.updateProjectiles(dt);
    this.world.update(dt, this.time);
    this.updateGhost();
    this.particles.update(dt);
    this.snowfall.update(dt, this.camera.position);
    if (Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4)) for (const l of this.world.lights) twinkleLights(l, this.time);
  }

  updateFighter(f, dt, live) {
    f.throwCd -= dt; f.hitFlash = Math.max(0, f.hitFlash - dt * 3); f.throwAnim = Math.max(0, f.throwAnim - dt * 3.5);
    if (f.swingT > 0) f.swingT -= dt;
    if (f.swingHit > 0 && (f.swingHit -= dt) <= 0) { f.swingHit = -1; if (!f.out) this.resolveSwing(f); }
    if (f.action) {
      f.actionT += dt;
      if (f.action === 'build') {
        const k = Math.min(1, f.actionT / f.actionDur);
        this.world.setDugout(f.actionData.group, k);
        if (Math.floor(k * 6) !== Math.floor((f.actionT - dt) / f.actionDur * 6)) {   // a shovelful of snow lands
          this.sound('scoop', f);
          const m = f.actionData.group[Math.floor(Math.random() * 3)].mesh.position;
          this.particles.burst(this.tmpO.set(m.x, f.actionData.group[0].base + DUG_H * k, m.z), 8, 2, 1.5);
        }
      }
      if (f.actionT >= f.actionDur) this.finishAction(f);
    }

    if (f.out) {
      f.fallT += dt;
      f.wish.set(0, 0, 0);
      if (!f.eliminated && this.state === 'play') { f.respawnT -= dt; if (f.respawnT <= 0) this.respawn(f); }
    }
    // crouch blend (being out = lying down, handled by the model)
    f.crouchT = clamp(f.crouchT + (f.crouch || f.action === 'gather' || f.action === 'chip' ? 1 : -1) * dt * 7, 0, 1);

    // horizontal movement
    let speed = f.crouch ? CFG.crouchWalk : f.sprint ? CFG.sprint : CFG.walk;
    if (f.action === 'gather' || f.action === 'chip' || f.action === 'build') speed *= 0.25;
    if (!live) speed = 0;
    const tx = f.wish.x * speed, tz = f.wish.z * speed;
    f.skating = f.onGround && this.world.onIce(f.pos.x, f.pos.z);
    if (f.skating) skate(f.vel, live ? f.wish.x : 0, live ? f.wish.z : 0, dt, f.crouch ? 0.5 : speed / CFG.walk);   // glide on the ice
    else {
      const acc = (f.onGround ? CFG.accel : CFG.airAccel) * dt;
      const dvx = tx - f.vel.x, dvz = tz - f.vel.z, dl = Math.hypot(dvx, dvz);
      if (dl > 0) { const k = Math.min(1, acc / dl); f.vel.x += dvx * k; f.vel.z += dvz * k; }
    }
    if (f.wantJump) { if (f.onGround && !f.out && live) { f.vel.y = CFG.jumpV; f.onGround = false; if (f.isPlayer) Sfx.play('jump'); } f.wantJump = false; }
    f.vel.y -= CFG.gravity * dt;
    const prevY = f.pos.y;
    f.pos.x += f.vel.x * dt; f.pos.z += f.vel.z * dt;
    this.world.collideCircle(f.pos, CFG.radius, f.pos.y + 0.38, f.pos.y + f.height);
    f.pos.y += f.vel.y * dt;
    const floor = this.world.floorAt(f.pos.x, f.pos.z, CFG.radius, Math.max(prevY, f.pos.y) + 0.38);
    if (f.pos.y <= floor) { f.pos.y = floor; if (f.vel.y < 0) f.vel.y = 0; f.onGround = true; }
    else f.onGround = f.pos.y - floor < 0.03;

    if (f.isPlayer && f.onGround && !f.out && Math.hypot(f.vel.x, f.vel.z) > 1) {
      this.stepT -= dt * Math.hypot(f.vel.x, f.vel.z) / 2.2;
      if (this.stepT <= 0) { this.stepT = 1; Sfx.play('step'); }
    }
    if (f.model) this.updateModel(f, dt);
  }

  updateModel(f, dt) {
    const P = f.model, c = f.crouchT;
    P.root.position.copy(f.pos);
    P.root.rotation.y = f.yaw;
    P.hips.position.y = 0.8 - 0.45 * c;
    P.legL.scale.y = P.legR.scale.y = 1 - 0.56 * c;
    P.upper.rotation.x = -0.35 * c;
    const sp = Math.hypot(f.vel.x, f.vel.z);
    f.animT += dt * sp * 2.4;
    const sw = Math.sin(f.animT) * Math.min(1, sp / 4) * 0.7;
    P.legL.rotation.x = sw; P.legR.rotation.x = -sw;
    P.armL.rotation.x = -sw * 0.8; P.armR.rotation.x = sw * 0.8;
    P.armR.rotation.z = 0; P.armL.rotation.z = 0;
    if (f.throwAnim > 0) P.armR.rotation.x = 2.7 * Math.sin(f.throwAnim * Math.PI);
    if (f.swingT > 0) {
      const s = 1 - f.swingT / CFG.swingTime;
      P.armR.rotation.x = s < 0.3 ? lerp(0.6, 2.9, s / 0.3) : lerp(2.9, 0.5, (s - 0.3) / 0.7);
    }
    if (f.action === 'gather' || f.action === 'chip') { P.armL.rotation.x = P.armR.rotation.x = 0.9 + Math.sin(f.actionT * 18) * 0.15; }
    if (f.action === 'build') { P.armL.rotation.x = P.armR.rotation.x = 0.7 + Math.sin(f.actionT * 14) * 0.4; }
    if (f.action === 'icicle') { P.armR.rotation.x = 2.8; }
    // held item
    const it = f.items;
    it.ball.visible = f.slot === 0 && f.snow > 0;
    it.ice.visible = f.slot === 1 && f.icicle > 0;
    it.shovel.visible = f.slot === 2;
    // cold tint + hit flash
    const k = f.cold / this.opts.maxCold;
    // (the coat, P.mats[0], only flashes: frosting it too made the team colour hard to see)
    P.mats.forEach((m, i) => { const c = i ? k : 0; m.emissive.setRGB(0.12 * c + f.hitFlash * 0.5, 0.25 * c + f.hitFlash * 0.5, 0.45 * c + f.hitFlash * 0.5); });
    if (f.tag) f.tag.visible = !f.out;
    // out: tip over, then (if eliminated) sink into the snow
    if (f.out) {
      P.root.rotation.x = Math.min(1, f.fallT * 2.5) * Math.PI / 2 * 0.95;
      if (f.eliminated && f.fallT > 5) { P.root.position.y = f.pos.y - (f.fallT - 5) * 0.4; if (f.fallT > 7) P.root.visible = false; }
    } else P.root.rotation.x = 0;
  }

  updateProjectiles(dt) {
    const steps = 3, h = dt / steps, w = this.world, R = CFG.hitR + CFG.ballR;
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      pr.life -= dt;
      for (let s = 0; s < steps && !pr.dead; s++) {
        pr.vel.y -= CFG.ballGravity * h;
        pr.pos.addScaledVector(pr.vel, h);
        for (const f of this.fighters) {
          if (f === pr.owner || f.out) continue;
          const dx = f.pos.x - pr.pos.x, dz = f.pos.z - pr.pos.z;
          if (dx * dx + dz * dz > R * R || pr.pos.y < f.pos.y || pr.pos.y > f.pos.y + f.height + 0.05) continue;
          this.splat(pr);
          const head = pr.pos.y > f.pos.y + f.height - 0.42;          // a snowball to the head: double the cold
          if (this.isEnemy(pr.owner, f) && !f.remote) this.applyCold(f, CFG.snowballCold * (head ? 2 : 1), pr.owner, 'snowball', head);
          break;
        }
        if (!pr.dead && (w.solidAt(pr.pos, 0.04) || pr.life <= 0)) this.splat(pr);
      }
      pr.mesh.position.copy(pr.pos);
    }
    if (this.projectiles.some(p => p.dead)) this.projectiles = this.projectiles.filter(p => !p.dead);
  }

  splat(pr) {
    pr.dead = true; this.scene.remove(pr.mesh);
    this.particles.burst(pr.pos, 16, 3.2, 2.5);
    this.sound('splat', pr);
  }

  sound(name, at) {
    const pos = at.pos;
    const d = Math.hypot(pos.x - this.camera.position.x, pos.z - this.camera.position.z);
    Sfx.play(name, at === this.player ? 1 : clamp(1.1 - d / 35, 0, 1));
  }

  // ---------- rendering + HUD ----------
  render(dt) {
    const p = this.player, cam = this.camera;
    let viewer = p;
    if (p.eliminated && p.fallT > 2) {
      const alive = this.fighters.filter(f => !f.out);
      if (alive.length) viewer = alive[this.spectate % alive.length];
    }
    if (viewer === p) {
      if (p.out) {
        const k = Math.min(1, p.fallT * 2);
        cam.position.set(p.pos.x, lerp(p.eye, p.pos.y + 0.3, k), p.pos.z);
        cam.rotation.set(lerp(p.pitch, 1.0, k), p.yaw, lerp(0, 0.5, k));
      } else {
        cam.position.set(p.pos.x, p.eye, p.pos.z);
        cam.rotation.set(p.pitch, p.yaw, 0);
      }
    } else {
      cam.position.set(viewer.pos.x, viewer.eye, viewer.pos.z);   // see through their eyes
      cam.rotation.set(viewer.pitch * 0.5, viewer.yaw, 0);
    }
    if (this.spectating && this.spectating !== viewer && this.spectating.model && !this.spectating.eliminated) this.spectating.model.root.visible = true;
    this.spectating = viewer !== p ? viewer : null;
    if (this.spectating) this.spectating.model.root.visible = false;
    if (p.model) p.model.root.visible = false;          // a computer player you took over: you're behind its eyes now

    this.updateViewModel(dt);
    const r = this.renderer;
    this.pixel.begin(cam);
    r.render(this.scene, cam);
    if (!p.out && this.state !== 'over' && !this.spectating) { this.pixel.overlay(); if (this.vrig.visible) r.render(this.vscene, this.vcam); r.render(this.sscene, this.scam); }
    this.pixel.end();
    this.updateHud(dt);
  }

  updateViewModel(dt) {
    const p = this.player, vm = this.vm, rig = this.vrig;
    const sp = Math.hypot(p.vel.x, p.vel.z);
    if (p.onGround) vm.bob += dt * sp * 1.9;
    vm.switchT = Math.max(0, vm.switchT - dt * 4);
    rig.position.copy(vm.base);
    rig.rotation.set(0, 0, 0);
    const bobK = Math.min(1, sp / 5);
    rig.position.x += Math.cos(vm.bob) * 0.012 * bobK;
    rig.position.y += Math.abs(Math.sin(vm.bob)) * 0.018 * bobK - vm.switchT * 0.25 - p.crouchT * 0.02;
    if (p.throwAnim > 0) { const s = Math.sin(p.throwAnim * Math.PI); rig.position.z -= s * 0.25; rig.position.y += s * 0.12; rig.rotation.x = s * 0.6; }
    if (p.swingT > 0) {
      const s = 1 - p.swingT / CFG.swingTime;
      const a = s < 0.3 ? s / 0.3 : 1 - (s - 0.3) / 0.7;
      if (s < 0.3) { const k = s / 0.3; rig.position.y += k * 0.16; rig.position.x -= k * 0.08; rig.rotation.x = k * 0.7; }   // wind up overhead
      else { const k = Math.min(1, (s - 0.3) / 0.25), back = Math.max(0, (s - 0.55) / 0.45);
        rig.position.y += 0.16 - k * 0.3 + back * 0.14; rig.position.x -= 0.08 + k * 0.1 - back * 0.18; rig.rotation.x = 0.7 - k * 2.0 + back * 1.3; }   // bonk down
    }
    if (p.action) {
      const s = Math.sin(p.actionT / p.actionDur * Math.PI);
      if (p.action === 'gather') { rig.position.y -= s * 0.3; rig.rotation.x = -s * 0.7; }
      if (p.action === 'chip') { rig.position.y -= s * 0.3 + Math.abs(Math.sin(p.actionT * 22)) * 0.05; rig.rotation.x = -s * 0.7; }
      if (p.action === 'icicle') { rig.position.y += s * 0.2; rig.rotation.x = s * 0.8; }
      if (p.action === 'build') {             // three shovelfuls: jab the blade into the snow, lift the scoop, toss it onto the fort
        const c = (p.actionT / p.actionDur * 3) % 1, ease = t => t * t * (3 - 2 * t);
        let jab = 0, lift = 0, toss = 0;
        if (c < 0.28) jab = ease(c / 0.28);                                   // drive forward + down
        else if (c < 0.4) jab = 1;                                            // in the snow
        else if (c < 0.72) { jab = 1 - ease((c - 0.4) / 0.32); lift = ease((c - 0.4) / 0.32); }   // pull out, raise the load
        else { lift = 1 - ease((c - 0.72) / 0.28); toss = Math.sin((c - 0.72) / 0.28 * Math.PI); }   // flick forward
        rig.position.addScaledVector(vm.shovelDir, jab * 0.13 + toss * 0.04);   // jab = push along the shaft
        rig.position.y += lift * 0.05 + toss * 0.04;
        rig.rotation.x = -jab * 0.1 + lift * 0.22 + toss * 0.3;                // + = blade end comes up
        vm.load.visible = c > 0.36 && c < 0.8;
      }
    }
    // sprite hands (snowball, icicle)
    const H = this.hands, A = window.innerWidth / window.innerHeight, PX = 2 / 540, W = 2 * 16 / 9;
    const showBall = p.slot === 0 && (p.snow > 0 || p.throwAnim > 0 || p.action === 'gather');
    const showIce = p.slot === 1 && (p.icicle > 0 || p.swingT > 0 || p.action === 'icicle');
    const digging = p.slot === 2 && p.action === 'build';
    H.snowball.visible = showBall; H.icicle.visible = showIce; H.shovel.visible = p.slot === 2 && !digging;
    rig.visible = digging;                                       // the 3D shovel only plays the dig; holding it shows the sprite
    this.scam.left = -A; this.scam.right = A; this.scam.updateProjectionMatrix();
    let x = Math.cos(vm.bob) * 0.012 * bobK, y = -Math.abs(Math.sin(vm.bob)) * 0.02 * bobK - vm.switchT * 0.9, s = 1, rot = 0;
    if (showBall) {
      if (p.throwAnim > 0) {
        const t = 1 - p.throwAnim;                                // 0 -> 1
        if (t < 0.35) { const k = Math.sin(t / 0.35 * Math.PI / 2); x -= k * 0.55; y += k * 0.25; s = 1 - k * 0.25; }
        else { const k = (t - 0.35) / 0.65; y -= (1 - k) * 1.0; }   // a fresh snowball comes back up
        if (p.snow === 0 && t >= 0.35) H.snowball.visible = false;
      }
      if (p.action === 'gather') { const k = Math.sin(p.actionT / p.actionDur * Math.PI); y -= k * 1.0; }
    }
    if (showIce) {
      if (p.swingT > 0) {                                         // club: wind up back, then bonk down toward the crosshair
        const t = 1 - p.swingT / CFG.swingTime;
        if (t < 0.3) { const k = t / 0.3; rot = -0.35 * k; y += 0.12 * k; x += 0.05 * k; }
        else {
          const k = Math.min(1, (t - 0.3) / 0.25), back = Math.max(0, (t - 0.55) / 0.45);
          rot = -0.35 + k * 1.15 - back * 0.8; y += 0.12 - k * 0.62 + back * 0.5; x += 0.05 - k * 0.38 + back * 0.33;   // smaller tilt + lower, so the sleeve end stays off screen
          if (p.icicle === 0 && t > 0.5) H.icicle.visible = false;  // it shattered on the bonk
        }
      }
      if (p.action === 'icicle') y -= (1 - p.actionT / p.actionDur) * 0.8;   // comes up into view as you grab it
    }
    for (const hnd of [H.snowball, H.icicle, H.shovel]) {
      if (!hnd.visible) continue;
      const [px, py] = hnd.userData.pivot;
      hnd.scale.setScalar(s); hnd.rotation.z = rot;
      hnd.position.set(Math.round((A - W / 2 + px + x) / PX) * PX, Math.round((py + y - (1 - s)) / PX) * PX, 0);
    }
    vm.ball.visible = p.slot === 0 && p.snow > 0;
    vm.ice.visible = p.slot === 1 && p.icicle > 0;
    vm.shovel.visible = p.slot === 2;
    if (p.action !== 'build') vm.load.visible = false;
  }

  setupHud() {
    this.$('sb-hud').classList.remove('hidden');
    this.$('sb-results').classList.add('hidden');
    this.$('sb-pause').classList.toggle('hidden', !this.paused);
    this.$('sb-feed').innerHTML = '';
    const bar = this.$('sb-coldbar'); bar.innerHTML = '';
    const n = this.opts.maxCold;
    for (let i = 0; i < n; i++) { const s = document.createElement('div'); s.className = 'seg'; bar.appendChild(s); }
    bar.style.setProperty('--segs', n);
    this.$('sb-scores').classList.add('hidden');
    this.toast('Get ready!', `${MAPS[this.opts.map].name} · ${this.opts.mode === 'teams' ? 'Teams' : 'Free-for-all'} · click to aim with the mouse`, 2.6);
  }

  setText(id, text) { if (this._hudCache[id] !== text) { this._hudCache[id] = text; this.$(id).innerHTML = text; } }

  updateHud(dt) {
    const p = this.player, mc = this.opts.maxCold;
    // cold bar, lives and items: yours, or (out and watching someone) theirs
    const w = this.spectating || p;
    const segs = this.$('sb-coldbar').children;
    const key = w.cold + '/' + mc + (w === p ? '' : w.name);
    if (this._hudCache.cold !== key) {
      this._hudCache.cold = key;
      for (let i = 0; i < segs.length; i++) segs[i].classList.toggle('on', i < w.cold);
      this.$('sb-coldlabel').textContent = w === p ? `Cold ${w.cold}/${mc}` : `${w.name}: cold ${w.cold}/${mc}`;
    }
    this.$('sb-frost').style.opacity = w.out ? 0.95 : (w.cold / mc) * 0.8;
    this.setText('sb-lives', w.eliminated ? 'Out' : `Lives ${'❄'.repeat(Math.min(w.lives, 9))}`);
    // inventory
    const slots = this.$('sb-inv').children;
    const inv = [`${w.snow}/3`, w.icicle ? '1/1' : '0/1', ''];
    for (let i = 0; i < 3; i++) {
      slots[i].classList.toggle('sel', w.slot === i);
      const c = slots[i].querySelector('.count'); if (c.textContent !== inv[i]) c.textContent = inv[i];
      slots[i].classList.toggle('empty', (i === 0 && w.snow === 0) || (i === 1 && !w.icicle));
    }
    // prompt
    let prompt = '';
    this.hintT -= dt;
    if (this.hintT > 0) prompt = this.hintText;
    else if (!p.out && this.state === 'play') {
      if (p.action === 'gather') prompt = 'Packing a snowball...';
      else if (p.action === 'chip') prompt = 'Chipping an icicle out of the ice...';
      else if (p.action === 'build') prompt = 'Digging a snow fort...';
      else {
        const a = this.aimTarget(p);
        if (a.icicle) prompt = p.icicle ? 'You already have an icicle' : '<b>Right-click</b> grab icicle';
        else if (p.slot === 2) prompt = a.wall ? '<b>Right-click</b> knock down this snow fort' : this.ghost.visible ? (this.ghostOk ? '<b>Left-click</b> dig a snow fort · <b>Scroll</b> turn it' : "Can't dig here: find flat, open snow") : 'Look at the snowy ground to dig a snow fort';
        else if (a.ice && !p.icicle) prompt = '<b>Right-click</b> chip an icicle from the ice';
        else if (a.snow && p.snow < 3 && !this.meleeOnly) prompt = '<b>Right-click</b> make a snowball';
      }
    }
    this.setText('sb-prompt', prompt);
    // counts at the top
    let top;
    if (this.opts.mode === 'teams') {
      const a = this.fighters.filter(f => f.team === 'A' && !f.eliminated).length, b = this.fighters.filter(f => f.team === 'B' && !f.eliminated).length;
      top = `<span style="color:${TEAMS.A.css}">Red ${a}</span> &nbsp;vs&nbsp; <span style="color:${TEAMS.B.css}">Green ${b}</span>`;
    } else top = `${this.fighters.filter(f => !f.eliminated).length} still in the fight`;
    this.setText('sb-top', top);
    // respawn / spectate text
    let sub = '';
    if (p.out && !p.eliminated && this.state === 'play') sub = `Thawing out... ${Math.max(0, Math.ceil(p.respawnT))}`;
    if (this.spectating) sub = `Watching <b style="color:${this.spectating.color}">${this.spectating.name}</b> · click: next` + (this.canTakeOver(this.spectating) ? ` · <b>${this.touch ? "Make" : "E"}</b>: take over` : '') + ' · Enter: results';
    this.setText('sb-sub', sub);
    // toast + feed timers
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.$('sb-toast').classList.remove('show');
    for (const it of this.feedItems) if ((it.t -= dt) <= 0 && !it.gone) { it.gone = true; it.el.classList.add('fade'); setTimeout(() => it.el.remove(), 600); }
    this.feedItems = this.feedItems.filter(i => !i.gone);
    // scoreboard
    this.$('sb-scores').classList.toggle('hidden', !this.showScores);
    if (this.showScores) this.$('sb-scores').innerHTML = this.scoreTable();
    this.$('sb-crosshair').style.display = p.out ? 'none' : '';
  }

  scoreTable() {
    const rows = [...this.fighters].sort((a, b) => (a.team > b.team ? 1 : a.team < b.team ? -1 : 0) || b.stats.outs - a.stats.outs || b.stats.hits - a.stats.hits);
    return `<table><tr><th>Name</th><th>Cold</th><th>Lives</th><th>Hits</th><th>Freezes</th></tr>${rows.map(f =>
      `<tr class="${f.isPlayer ? 'me' : ''} ${f.eliminated ? 'gone' : ''}"><td style="color:${f.color}">${f.name}</td><td>${f.cold}/${this.opts.maxCold}</td><td>${f.eliminated ? 'out' : f.lives}</td><td>${f.stats.hits}</td><td>${f.stats.outs}</td></tr>`).join('')}</table>`;
  }

  hint(t) { this.hintText = t; this.hintT = 1.8; }
  toast(big, small = '', t = 1.5) {
    const el = this.$('sb-toast');
    el.innerHTML = `<div class="big">${big}</div>${small ? `<div class="small">${small}</div>` : ''}`;
    el.classList.add('show'); this.toastT = t;
  }
  // Kill feed like CS: attacker [weapon icon] target
  feed(by, t, kind) {
    const el = document.createElement('div'); el.className = 'item';
    const icon = kind === 'icicle' ? '<img class="ice" src="assets/icons/icicle.png" alt="icicle">' : '<img src="assets/icons/snowball.png" alt="snowball">';
    el.innerHTML = `<b style="color:${by.color}">${by.name}</b>${icon}<b style="color:${t.color}">${t.name}</b>`;
    this.$('sb-feed').prepend(el);
    this.feedItems.push({ el, t: 5 });
  }
  screenSplat(kind) {
    const el = document.createElement('div');
    el.className = 'splat' + (kind === 'icicle' ? ' ice' : '');
    el.style.left = (15 + Math.random() * 60) + '%'; el.style.top = (15 + Math.random() * 55) + '%';
    el.style.transform = `rotate(${Math.random() * 360}deg) scale(${0.8 + Math.random() * 0.6})`;
    this.$('sb-splats').appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }

  showResults() {
    this.resultsShown = true;
    if (document.pointerLockElement) document.exitPointerLock();
    const p = this.player, el = this.$('sb-results');
    let title, won;
    if (this.opts.mode === 'teams') { won = this.winner === p.team; title = `${TEAMS[this.winner].name} wins${won ? '! 🎄' : ''}`; }
    else { won = this.winner === p; title = won ? 'You win! 🎄' : `You placed ${ordinal(p.place || 2)}`; }
    Sfx.play(won ? 'win' : 'lose');
    const sub = won ? 'Warmest snowball thrower in town. Time for hot cocoa!' : 'Shake off the snow and try again.';
    el.querySelector('.title').textContent = title;
    el.querySelector('.subtitle').textContent = sub;
    el.querySelector('.table').innerHTML = this.scoreTable();
    el.classList.remove('hidden');
  }

  dispose() {
    if (this.online) this.online.dispose();
    cancelAnimationFrame(this.raf);
    if (this.touch) this.touch.dispose();
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    document.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('resize', this.onResize);
    if (document.pointerLockElement) document.exitPointerLock();
    this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.renderer.dispose();
    this.canvas.remove();
    this.$('sb-hud').classList.add('hidden');
    this.$('sb-results').classList.add('hidden');
    this.$('sb-pause').classList.add('hidden');
  }
}

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
