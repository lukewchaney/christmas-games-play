// Online play for the Christmas Market Scavenger Hunt and Snowball Fight (client side). Same server as Sled Race
// (tools/sled_server.mjs on the home PC, wss://lukespc.tail361810.ts.net/sled). Rooms get the game's name in front
// ("market:christmas"), so a sled room and a hunt room with the same name don't mix.
//
// Messages (JSON):
//   client -> server  {t:'join', room, name, color}  {t:'go', opts}  {t:'relay', d, self?}  {t:'finish', time}
//   server -> client  {t:'welcome', id, host, players}  {t:'joined', id, name, color}  {t:'left', id}  {t:'host', id}
//                     {t:'start', in, seed, opts, order:[ids]}  {t:'relay', id, d}  {t:'finish', id, time, place}
// The game itself only uses relay messages: d = {k: kind, ...}.
export const DEFAULT_SERVER = 'wss://lukespc.tail361810.ts.net/sled';
export const PLAYER_COLORS = ['#c0392b', '#2f6fd0', '#23804c', '#8e44ad', '#e67e22', '#16a085', '#d4ac0d', '#c2185b'];

export class RoomNet {
  constructor(game) {
    this.game = game;
    this.ws = null; this.id = null; this.hostId = null; this.players = new Map(); this.status = 'offline';
    this.on = { change: () => {}, start: () => {}, relay: () => {}, finish: () => {}, left: () => {}, error: () => {} };
    this.lastSend = 0;
  }
  get isHost() { return this.id !== null && this.id === this.hostId; }
  connect(url, room, name) {
    this.close();
    this.status = 'connecting'; this.on.change();
    let ws;
    try { ws = this.ws = new WebSocket(url); } catch { this.status = 'error'; this.on.error('That server address does not look right.'); this.on.change(); return; }
    const timer = setTimeout(() => { if (this.status === 'connecting') { this.status = 'error'; this.on.error('No answer from the server.'); try { ws.close(); } catch {} this.on.change(); } }, 6000);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', room: `${this.game}:${room || 'christmas'}`, name, color: '#c0392b' }));
    ws.onerror = () => { clearTimeout(timer); if (this.status !== 'error') { this.status = 'error'; this.on.error('Could not reach the server (the home PC may be off).'); this.on.change(); } };
    ws.onclose = () => { clearTimeout(timer); if (this.ws !== ws) return; if (this.status === 'online') { this.status = 'offline'; this.on.error('Disconnected from the server.'); } this.on.change(); };
    ws.onmessage = ev => {
      if (this.ws !== ws) return;
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'welcome') { clearTimeout(timer); this.status = 'online'; this.id = m.id; this.hostId = m.host; this.players.clear(); for (const p of m.players) this.players.set(p.id, p); this.on.change(); }
      else if (m.t === 'full') { this.status = 'error'; this.on.error('That room is full (8 players).'); this.on.change(); }
      else if (m.t === 'joined') { this.players.set(m.id, { id: m.id, name: m.name, color: m.color, ready: false }); this.on.change(); }
      else if (m.t === 'ready') { const p = this.players.get(m.id); if (p) p.ready = !!m.v; this.on.change(); }
      else if (m.t === 'left') { this.players.delete(m.id); this.on.left(m.id); this.on.change(); }
      else if (m.t === 'host') { this.hostId = m.id; this.on.change(); }
      else if (m.t === 'start') { for (const p of this.players.values()) p.ready = false; this.on.start(m); }
      else if (m.t === 'relay') this.on.relay(m.id, m.d || {});
      else if (m.t === 'finish') this.on.finish(m.id, m.time, m.place);
    };
  }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  // Ready: the game starts when everyone in the room (2+) is ready. The host's opts (map, rules...) go with it.
  get meReady() { const p = this.players.get(this.id); return !!(p && p.ready); }
  get readyCount() { return [...this.players.values()].filter(p => p.ready).length; }
  ready(v, opts = null) { this.sentOpts = opts ? JSON.stringify(opts) : ''; this.send({ t: 'ready', v: !!v, opts }); }
  // host only: if the settings change while ready, send them again
  syncOpts(opts) { if (!this.isHost || !this.meReady) return; const s = JSON.stringify(opts); if (s !== this.sentOpts) this.ready(true, opts); }
  go(opts = {}) { if (this.isHost) this.send({ t: 'go', opts }); }
  relay(d, self = false) { this.send({ t: 'relay', d, self }); }
  // position updates: at most 12 a second
  relayThrottled(d, now, ms = 83) { if (now - this.lastSend < ms) return; this.lastSend = now; this.relay(d); }
  finish(time) { this.send({ t: 'finish', time }); }
  name(id) { const p = this.players.get(id); return p ? p.name : 'Someone'; }
  close() { const ws = this.ws; this.ws = null; if (ws) { try { ws.close(); } catch {} } this.status = 'offline'; this.id = null; this.players.clear(); }
}

// Seeded random numbers (the same hunt / layout on every player's screen).
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// A name tag floating over a remote player's head.
// colorText: the name itself in the colour (no colour square). depthTest: hidden behind walls (default: seen through them).
export function nameTag(THREE, text, color, { colorText = false, depthTest = false } = {}) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 30px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(248, g.measureText(text).width + 28);
  g.fillStyle = 'rgba(20,24,40,0.7)'; g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 48, 14); g.fill();
  if (colorText) { g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(text, 128, 33); g.fillStyle = color; g.fillText(text, 128, 33); }
  else { g.fillStyle = color; g.fillRect((256 - w) / 2 + 10, 28, 8, 8); g.fillStyle = '#fff'; g.fillText(text, 128 + 6, 33); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest, depthWrite: false, transparent: true }));
  s.scale.set(1.6, 0.4, 1); s.renderOrder = 10;
  return s;
}
