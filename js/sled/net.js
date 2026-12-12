// Sled Race online play (client side). Server: tools/sled_server.mjs runs on the home PC (task 'Sled Race Server', port 8787) behind Tailscale Funnel at wss://lukespc.tail361810.ts.net/sled; is the matching server
// (plain Node, no packages). Point the lobby's "Server" box at it, e.g. ws://192.168.1.20:8787 or wss://your-host.
//
// Messages (JSON):
//   client -> server  {t:'join', room, name, color}  {t:'track', track}  {t:'go'}  {t:'state', x, z, h, hd, st, sp}  {t:'finish', time}
//   server -> client  {t:'welcome', id, host, players:[{id,name,color}], track}  {t:'joined', id, name, color}  {t:'left', id}
//                     {t:'host', id}  {t:'track', track}  {t:'start', in}  {t:'state', id, ...}  {t:'finish', id, time}
//                     {t:'start', in, seed, opts, order}  {t:'relay', id, d}
// Everyone runs the same track (tracks are built from a seed), so only positions travel over the wire, 12 times a second.
// Computer sledders online: the host's Ready carries {bots, difficulty, botHost}; the host's browser runs them and sends
// all their positions in one relay message, d = {k:'bots', l:[[x, z, h, heading, state, speed, finish], ...]}.
export class SledNet {
  constructor() {
    this.ws = null; this.id = null; this.hostId = null; this.players = new Map(); this.status = 'offline';
    this.on = { change: () => {}, start: () => {}, state: () => {}, finish: () => {}, track: () => {}, error: () => {}, relay: () => {}, left: () => {} };
    this.lastBots = 0;
    this.lastSend = 0;
  }
  get isHost() { return this.id !== null && this.id === this.hostId; }
  connect(url, room, name, color) {
    this.close();
    this.status = 'connecting'; this.on.change();
    let ws;
    try { ws = this.ws = new WebSocket(url); } catch (e) { this.status = 'error'; this.on.error('That server address does not look right.'); this.on.change(); return; }
    const timer = setTimeout(() => { if (this.status === 'connecting') { this.status = 'error'; this.on.error('No answer from the server.'); try { ws.close(); } catch {} this.on.change(); } }, 6000);
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'join', room: room || 'lobby', name, color })); };
    ws.onerror = () => { clearTimeout(timer); if (this.status !== 'error') { this.status = 'error'; this.on.error('Could not reach the server (it may not be set up yet).'); this.on.change(); } };
    ws.onclose = () => { clearTimeout(timer); if (this.status === 'online') { this.status = 'offline'; this.on.error('Disconnected from the server.'); } this.on.change(); };
    ws.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'welcome') { clearTimeout(timer); this.status = 'online'; this.id = m.id; this.hostId = m.host; this.players.clear(); for (const p of m.players) this.players.set(p.id, p); if (m.track) this.on.track(m.track); this.on.change(); }
      else if (m.t === 'joined') { this.players.set(m.id, { id: m.id, name: m.name, color: m.color, ready: false }); this.on.change(); }
      else if (m.t === 'ready') { const p = this.players.get(m.id); if (p) p.ready = !!m.v; this.on.change(); }
      else if (m.t === 'left') { this.players.delete(m.id); this.on.left(m.id); this.on.change(); }
      else if (m.t === 'relay') { if (m.id !== this.id) this.on.relay(m.id, m.d || {}); }
      else if (m.t === 'host') { this.hostId = m.id; this.on.change(); }
      else if (m.t === 'track') this.on.track(m.track);
      else if (m.t === 'start') { for (const p of this.players.values()) p.ready = false; this.on.start(m); }
      else if (m.t === 'state') { if (m.id !== this.id) this.on.state(m); }
      else if (m.t === 'finish') this.on.finish(m.id, m.time);
    };
  }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  // Ready: the game starts when everyone in the room (2+) is ready. The host's opts (map, rules...) go with it.
  get meReady() { const p = this.players.get(this.id); return !!(p && p.ready); }
  get readyCount() { return [...this.players.values()].filter(p => p.ready).length; }
  ready(v, opts = null) { this.sentOpts = opts ? JSON.stringify(opts) : ''; this.send({ t: 'ready', v: !!v, opts }); }
  // host only: if the settings change while ready, send them again
  syncOpts(opts) { if (!this.isHost || !this.meReady) return; const s = JSON.stringify(opts); if (s !== this.sentOpts) this.ready(true, opts); }
  setTrack(track) { if (this.isHost) this.send({ t: 'track', track }); }
  go() { if (this.isHost) this.send({ t: 'go' }); }
  // called every frame; sends at most 12 times a second
  sendState(s, now) {
    if (now - this.lastSend < 83) return; this.lastSend = now;
    const r = v => Math.round(v * 100) / 100;
    this.send({ t: 'state', x: r(s.x), z: r(s.z), h: r(s.h), hd: r(s.heading), st: s.state, sp: r(s.speed) });
  }
  finish(time) { this.send({ t: 'finish', time }); }
  // host: the computer sledders' positions, at most 12 times a second
  sendBots(list, now) {
    if (now - this.lastBots < 83) return; this.lastBots = now;
    const r = v => Math.round(v * 100) / 100;
    this.send({ t: 'relay', d: { k: 'bots', l: list.map(b => [r(b.x), r(b.z), r(b.h), r(b.heading), b.state, r(b.speed), b.finish ?? null]) } });
  }
  close() { if (this.ws) { try { this.ws.close(); } catch {} } this.ws = null; this.status = 'offline'; this.id = null; this.players.clear(); }
}
