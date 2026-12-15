// Menu, lobby and game launching for the whole collection.
import { TRACKS as SONGS, MUSIC_CREDIT } from './shared/tracks.js';
import { Sfx, Music } from './shared/audio.js';
import { SnowballGame } from './snowball/game.js';
import { MAPS } from './snowball/maps.js';
import { MarketGame } from './market/game.js';
import { TreeGame } from './tree/game.js';
import { isTouch } from './shared/touch.js';
import { SledGame, bestTimes, fmtTime } from './sled/game.js';
import { TRACKS } from './sled/track.js';
import { SledNet } from './sled/net.js';
import { RoomNet, DEFAULT_SERVER } from './shared/net.js';

const $ = id => document.getElementById(id);
const DEFAULTS = { map: 'park', mode: 'ffa', allies: 3, enemies: 4, bots: 5, maxCold: 5, lives: 3, difficulty: 'normal', sensitivity: 1, pixelLines: 540 };
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('sb_settings') || '{}') };
const save = () => localStorage.setItem('sb_settings', JSON.stringify(settings));
let game = null;

// ---------- menu snow (2D canvas behind the menus) ----------
const snowCanvas = $('menu-snow'), sctx = snowCanvas.getContext('2d');
const flakes = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6, s: 0.02 + Math.random() * 0.05, p: Math.random() * 6 }));
let menuSnowOn = true, lastT = performance.now();
function drawSnow(t) {
  requestAnimationFrame(drawSnow);
  const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
  if (!menuSnowOn) return;
  const w = snowCanvas.width = innerWidth, h = snowCanvas.height = innerHeight;
  sctx.clearRect(0, 0, w, h);
  sctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const f of flakes) {
    f.y += f.s * dt * 3; f.x += Math.sin(t / 1600 + f.p) * 0.0004;
    if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
    sctx.beginPath(); sctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2); sctx.fill();
  }
}
requestAnimationFrame(drawSnow);

// ---------- screens ----------
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id);
  $('game-root').classList.toggle('hidden', id !== 'game');
  menuSnowOn = id !== 'game';
  if (id === 'game' && window.__jb) window.__jb.audio.pause();      // the sampler stops when a game starts
}

// Music needs a click before browsers allow sound.
const firstGesture = () => { Sfx.unlock(); if (!window.__jb || window.__jb.audio.paused) Music.start(); window.removeEventListener('pointerdown', firstGesture); };
window.addEventListener('pointerdown', firstGesture);
const musicLabel = () => $('music-btn').textContent = `♪ Music: ${Music.isOn() ? 'on' : 'off'}`;
$('music-btn').onclick = () => { Music.toggle(); musicLabel(); };

// ---------- soundtrack sampler (main menu): flick through the candidate tracks ----------
const jb = window.__jb = { audio: new Audio(), i: Math.max(0, Math.min(SONGS.length - 1, +(localStorage.getItem('jb_i') || 0))) };
jb.audio.preload = 'none';
$('jb-list').innerHTML = [...new Set(SONGS.map(t => t.group || 'Tracks'))].map(gr => `<optgroup label="${gr}">` + SONGS.map((t, i) => (t.group || 'Tracks') === gr ? `<option value="${i}">${i + 1}. ${t.title}` : '').join('') + '</optgroup>').join('');
$('jb-credit').textContent = MUSIC_CREDIT;
const jbShow = () => {
  const t = SONGS[jb.i];
  $('jb-title').textContent = t.title; $('jb-meta').textContent = `${t.group ? t.group + ' · ' : ''}${t.mood} · suggested for: ${t.for}`;
  $('jb-credit').textContent = t.credit || MUSIC_CREDIT;
  $('jb-count').textContent = `${jb.i + 1} / ${SONGS.length}`; $('jb-list').value = jb.i;
  $('jb-play').textContent = jb.audio.paused ? '▶' : '❚❚';
};
const jbLoad = (i, play) => {
  jb.i = (i + SONGS.length) % SONGS.length; localStorage.setItem('jb_i', jb.i);
  jb.audio.src = 'assets/music/' + SONGS[jb.i].file + '.mp3';
  if (play) jbPlay(); jbShow();
};
const jbPlay = () => { Sfx.unlock(); Music.stop(); jb.audio.play().catch(() => {}); };   // the menu's own tune stops while sampling
const jbPause = () => jb.audio.pause();
$('jb-play').onclick = () => { if (!jb.audio.src) jbLoad(jb.i, true); else if (jb.audio.paused) jbPlay(); else jbPause(); };
$('jb-prev').onclick = () => jbLoad(jb.audio.currentTime > 3 && !jb.audio.paused ? jb.i : jb.i - 1, !jb.audio.paused || !jb.audio.src || true);
$('jb-next').onclick = () => jbLoad(jb.i + 1, true);
$('jb-list').onchange = e => jbLoad(+e.target.value, true);
$('jb-bar').onclick = e => { if (jb.audio.duration) { const r = $('jb-bar').getBoundingClientRect(); jb.audio.currentTime = (e.clientX - r.left) / r.width * jb.audio.duration; } };
jb.audio.addEventListener('timeupdate', () => { $('jb-fill').style.width = (jb.audio.duration ? jb.audio.currentTime / jb.audio.duration * 100 : 0) + '%'; });
jb.audio.addEventListener('play', jbShow); jb.audio.addEventListener('pause', jbShow);
jb.audio.addEventListener('ended', () => jbLoad(jb.i + 1, true));
window.addEventListener('keydown', e => {
  if ($('hub').classList.contains('hidden') || e.target.tagName === 'SELECT') return;
  if (e.code === 'ArrowRight') $('jb-next').click(); else if (e.code === 'ArrowLeft') $('jb-prev').click();
  else if (e.code === 'Space') { e.preventDefault(); $('jb-play').click(); }
});
jbShow();
musicLabel();

document.querySelectorAll('.card.live').forEach(c => c.onclick = () => {
  Sfx.play('click');
  if (c.dataset.game === 'snowball') { renderLobby(); show('sb-lobby'); }
  if (c.dataset.game === 'market') openMarketLobby();
  if (c.dataset.game === 'tree') launchTree();
  if (c.dataset.game === 'sled') openSledLobby();
});

// ---------- Snowball Fight lobby ----------
function renderLobby() {
  const mp = $('map-pick'); mp.innerHTML = '';
  for (const [k, m] of Object.entries(MAPS)) {
    const b = document.createElement('button');
    b.className = 'map-opt' + (settings.map === k ? ' sel' : '');
    b.innerHTML = `<b>${m.name}</b><small>${m.blurb}</small>`;
    b.onclick = () => { settings.map = k; save(); Sfx.play('click'); renderLobby(); };
    mp.appendChild(b);
  }
  if (settings.myTeam !== 'B') settings.myTeam = 'A';
  segs('mode-pick', 'mode'); segs('diff-pick', 'difficulty'); segs('pix-pick', 'pixelLines', Number); segs('vs-pick', 'vs'); segs('myteam-pick', 'myTeam');
  const tn = { A: 'Red', B: 'Green' }, other = settings.myTeam === 'A' ? 'B' : 'A';
  $('myteam-opts').classList.toggle('hidden', settings.mode !== 'teams');
  $('allies-label').textContent = `(NPCs on your ${tn[settings.myTeam]} team)`; $('enemies-label').textContent = `(${tn[other]} team)`;
  const online = settings.vs === 'online';
  $('team-opts').classList.toggle('hidden', online || settings.mode !== 'teams');
  $('ffa-opts').classList.toggle('hidden', online || settings.mode === 'teams');
  $('sb-online-opts').classList.toggle('hidden', !online);
  renderSbOnline();
  document.querySelectorAll('#sb-lobby .stepper').forEach(st => {
    const k = st.dataset.k, min = +st.dataset.min, max = +st.dataset.max;
    st.innerHTML = `<button>−</button><span>${settings[k]}</span><button>+</button>`;
    const [minus, plus] = st.querySelectorAll('button');
    minus.onclick = () => { settings[k] = Math.max(min, settings[k] - 1); save(); Sfx.play('click'); renderLobby(); };
    plus.onclick = () => { settings[k] = Math.min(max, settings[k] + 1); save(); Sfx.play('click'); renderLobby(); };
  });
  $('sens').value = settings.sensitivity;
}
function segs(id, key, conv = String) {
  $(id).querySelectorAll('button').forEach(b => {
    b.classList.toggle('sel', conv(b.dataset.v) === settings[key]);
    b.onclick = () => { settings[key] = conv(b.dataset.v); save(); Sfx.play('click'); renderLobby(); };
  });
}
$('sens').oninput = e => { settings.sensitivity = +e.target.value; save(); };
$('lobby-back').onclick = () => { Sfx.play('click'); show('hub'); };
$('lobby-start').onclick = () => {
  Sfx.play('click');
  if (settings.vs === 'online') { if (sbNet.status === 'online') sbNet.ready(!sbNet.meReady, sbNet.isHost ? sbOpts() : null); }
  else launch();
};
// ---------- online lobbies: everyone presses Ready, the game starts when all (2+) are ready ----------
function readyLabel(net) {
  const n = net.players.size, r = net.readyCount;
  if (net.meReady) return n < 2 ? 'Ready ✓ · waiting for a friend to join (click to cancel)' : `Ready ✓ · waiting for ${n - r} more (click to cancel)`;
  return n < 2 ? 'Ready' : `Ready (${r}/${n} ready)`;
}
const playerList = net => `In the room (${net.players.size}): ` + [...net.players.values()].map(p => p.name + (p.ready ? ' ✓' : '') + (p.id === net.hostId ? ' (host)' : '')).join(', ');
// ---------- Snowball Fight online (friends, plus computer players run by the host's browser) ----------
if (!settings.vs) settings.vs = 'cpu';
if (settings.onlineBots == null) settings.onlineBots = 0;
if (!settings.server) settings.server = DEFAULT_SERVER;
if (!settings.room) settings.room = 'christmas';
const sbNet = new RoomNet('snowball');
// online team choice: everyone tells the room which team they picked; the host sorts out the teams when it starts
const sbPrefs = new Map(); let sbSent = '';
sbNet.on.relay = (id, d) => { if (d.k === 'team' && (d.t === 'A' || d.t === 'B')) { sbPrefs.set(id, d.t); if (!$('sb-lobby').classList.contains('hidden')) renderLobby(); } };
const sbOpts = () => ({ map: settings.map, mode: settings.mode, maxCold: settings.maxCold, lives: settings.lives, teams: pickTeams(), bots: settings.onlineBots, difficulty: settings.difficulty, botHost: sbNet.id });
function pickTeams() {
  const ids = [...sbNet.players.keys()].sort((a, b) => a - b), t = {};
  for (const id of ids) { const pref = id === sbNet.id ? settings.myTeam : sbPrefs.get(id); if (pref) t[id] = pref; }
  for (const id of ids) if (!t[id]) { const a = Object.values(t).filter(v => v === 'A').length, b = Object.values(t).filter(v => v === 'B').length; t[id] = a <= b ? 'A' : 'B'; }
  const vals = Object.values(t);
  if (ids.length > 1 && (vals.every(v => v === 'A') || vals.every(v => v === 'B'))) { const last = ids[ids.length - 1]; t[last] = t[last] === 'A' ? 'B' : 'A'; }   // never everyone on one side
  return t;
}
function renderSbOnline() {
  if (!settings.name) settings.name = (JSON.parse(localStorage.getItem('mk_settings') || '{}').name) || 'Player';
  const on = sbNet.status === 'online', n = sbNet.players.size, online = settings.vs === 'online';
  if (on) { const key = settings.myTeam + ':' + n; if (key !== sbSent) { sbSent = key; sbNet.relay({ k: 'team', t: settings.myTeam }); } } else sbSent = '';
  for (const [id, k] of [['sb-server', 'server'], ['sb-room', 'room'], ['sb-name', 'name']]) if (document.activeElement !== $(id)) $(id).value = settings[k];
  $('sb-net-status').textContent = { offline: 'Not connected', connecting: 'Connecting...', online: sbNet.isHost ? 'Connected: you are the host (your map and rules are used). Press Ready: it starts when everyone is ready.' : 'Connected: the host picks the map. Press Ready: it starts when everyone is ready.', error: 'Could not connect' }[sbNet.status];
  $('sb-connect').textContent = on ? 'Leave room' : 'Connect';
  $('sb-players').textContent = on ? playerList(sbNet) : '';
  if (on) sbNet.syncOpts(sbOpts());
  const st = $('lobby-start');
  if (!online) { st.disabled = false; st.textContent = 'Start snowball fight'; }
  else if (!on) { st.disabled = true; st.textContent = 'Connect first'; }
  else { st.disabled = false; st.textContent = readyLabel(sbNet); }
}
for (const [id, k] of [['sb-server', 'server'], ['sb-room', 'room'], ['sb-name', 'name']]) $(id).oninput = e => { settings[k] = e.target.value.trim(); save(); };
$('sb-connect').onclick = () => {
  Sfx.play('click');
  if (sbNet.status === 'online') { sbNet.close(); renderLobby(); return; }
  if (!settings.server) { $('sb-net-status').textContent = 'Type the server address first'; return; }
  sbNet.connect(settings.server, settings.room, settings.name || 'Player');
};
sbNet.on.change = () => { if (!$('sb-lobby').classList.contains('hidden')) renderLobby(); };
sbNet.on.error = msg => { $('sb-net-status').textContent = msg; };
sbNet.on.start = m => launchOnline(m);
function launchOnline(m) {
  const o = m.opts || {};
  startGame(() => new SnowballGame({ ...settings, map: MAPS[o.map] ? o.map : settings.map, mode: o.mode === 'teams' ? 'teams' : 'ffa', maxCold: +o.maxCold || settings.maxCold, lives: +o.lives || settings.lives,
    difficulty: ['easy', 'normal', 'hard'].includes(o.difficulty) ? o.difficulty : settings.difficulty,
    online: { net: sbNet, order: m.order || [], teams: o.teams || null, bots: +o.bots || 0, botHost: o.botHost ?? null, seed: m.seed } }, () => {}), 0.1);
}

// Start a game: on a phone / tablet there's no mouse lock, the touch controls take over (shared/touch.js).
function startGame(make, vol) {
  if (game) { game.dispose(); game = null; }
  show('game');
  Music.setVolume(vol);
  document.body.classList.toggle('touch-on', isTouch());
  game = make();
  window.__game = game;
  if (new URLSearchParams(location.search).has('nolock') || isTouch()) game.setPaused(false); // automated tests / touch
  else game.canvas.requestPointerLock();
}
const resume = () => { if (!game) return; if (isTouch()) game.setPaused(false); else game.canvas.requestPointerLock(); };
function launch() { startGame(() => new SnowballGame({ ...settings }, () => {}), 0.1); }
// Christmas Market: no lobby, straight in (uses the Snowball Fight pixel size + mouse speed settings).
function launchMarket() { startGame(() => new MarketGame({ pixelLines: settings.pixelLines, sensitivity: settings.sensitivity, onLink }), 0.16); }
// Christmas Tree: no lobby either; the tree is saved in this browser.
function launchTree() { startGame(() => new TreeGame({ pixelLines: settings.pixelLines, sensitivity: settings.sensitivity }), 0.16); }
// The market's Cozy Cottage door and Sled Hill sign open the other games.
function onLink(kind) {
  if (kind === 'tree') launchTree();
  if (kind === 'sled') { if (game) { game.dispose(); game = null; } Music.setVolume(0.32); openSledLobby(); }
}

// ---------- Sled Race lobby ----------
const sled = { track: 'bunny', mode: 'race', bots: 3, onlineBots: 0, difficulty: 'normal', server: '', room: 'christmas', name: 'Sledder', ...JSON.parse(localStorage.getItem('sled_settings') || '{}') };
if (!sled.server) sled.server = 'wss://lukespc.tail361810.ts.net/sled';   // home-PC relay via Tailscale Funnel (on while that PC is on)
const saveSled = () => localStorage.setItem('sled_settings', JSON.stringify(sled));
const net = new SledNet();
function sledCardBest() {
  const b = bestTimes(), n = Object.keys(b).length;
  $('sled-card-best').textContent = n ? `${n} best time${n > 1 ? 's' : ''}` : '';
}
function openSledLobby() { renderSledLobby(); show('sl-lobby'); }
function renderSledLobby() {
  const best = bestTimes();
  const tp = $('sl-track-pick'); tp.innerHTML = '';
  for (const T of TRACKS) {
    const b = document.createElement('button');
    b.className = 'map-opt' + (sled.track === T.id ? ' sel' : '');
    const ghost = localStorage.getItem('sled_ghost_' + T.id) ? ' · ghost saved' : '';
    b.innerHTML = `<b>${T.name}</b> <small>${T.blurb}<br>${best[T.id] ? `Best time: <b style="font-size:13px">${fmtTime(best[T.id])}</b>${ghost}` : 'No best time yet'}</small>`;
    b.onclick = () => { sled.track = T.id; saveSled(); Sfx.play('click'); net.setTrack(T.id); renderSledLobby(); };
    tp.appendChild(b);
  }
  const seg = (id, key) => $(id).querySelectorAll('button').forEach(b => {
    b.classList.toggle('sel', b.dataset.v === sled[key]);
    b.onclick = () => { sled[key] = b.dataset.v; saveSled(); Sfx.play('click'); renderSledLobby(); };
  });
  seg('sl-mode-pick', 'mode'); seg('sl-diff-pick', 'difficulty'); seg('sl-odiff-pick', 'difficulty');
  $('sl-race-opts').classList.toggle('hidden', sled.mode !== 'race');
  $('sl-online-opts').classList.toggle('hidden', sled.mode !== 'online');
  $('sl-mode-note').textContent = sled.mode === 'race' ? 'Race computer sledders down the hill.'
    : sled.mode === 'ghost' ? (localStorage.getItem('sled_ghost_' + sled.track) ? 'Race a see-through copy of your best run on this track.' : 'No ghost on this track yet: finish a run and your best one becomes the ghost.')
    : 'Race friends over the internet. Everyone types the same room name, then Connect. The server is filled in already (it runs on the home PC, so it only works while that PC is on).';
  document.querySelectorAll('#sl-lobby .stepper').forEach(st => {
    const k = st.dataset.k, min = +st.dataset.min, max = +st.dataset.max;
    st.innerHTML = `<button>−</button><span>${sled[k]}</span><button>+</button>`;
    const [minus, plus] = st.querySelectorAll('button');
    minus.onclick = () => { sled[k] = Math.max(min, sled[k] - 1); saveSled(); Sfx.play('click'); renderSledLobby(); };
    plus.onclick = () => { sled[k] = Math.min(max, sled[k] + 1); saveSled(); Sfx.play('click'); renderSledLobby(); };
  });
  $('sl-server').value = sled.server; $('sl-room').value = sled.room; $('sl-name').value = sled.name;
  $('sl-net-status').textContent = { offline: 'Not connected', connecting: 'Connecting...', online: net.isHost ? 'Connected (you are the host: you pick the track). Press Ready: the race starts when everyone is ready.' : 'Connected (the host picks the track). Press Ready: the race starts when everyone is ready.', error: 'Could not connect' }[net.status];
  $('sl-players').textContent = net.status === 'online' ? playerList(net) : '';
  if (net.status === 'online') net.syncOpts(sledOpts());
  $('sl-start').disabled = sled.mode === 'online' && net.status !== 'online';
  $('sl-start').textContent = sled.mode === 'online' ? (net.status === 'online' ? readyLabel(net) : 'Connect first') : 'Start race';
  sledCardBest();
}
for (const [id, k] of [['sl-server', 'server'], ['sl-room', 'room'], ['sl-name', 'name']]) $(id).oninput = e => { sled[k] = e.target.value.trim(); saveSled(); };
$('sl-connect').onclick = () => {
  if (!sled.server) { $('sl-net-status').textContent = 'Type the server address first (ws://... or wss://...)'; return; }
  net.connect(sled.server, sled.room, sled.name || 'Sledder', '#c0392b');
};
net.on.change = () => { if (!$('sl-lobby').classList.contains('hidden')) renderSledLobby(); };
net.on.error = msg => { $('sl-net-status').textContent = msg; };
net.on.track = id => { if (TRACKS.some(t => t.id === id)) { sled.track = id; if (!$('sl-lobby').classList.contains('hidden')) renderSledLobby(); } };
// the host's computer sledders + their skill ride along with its Ready (its browser runs them)
function sledOpts() { return { bots: sled.onlineBots, difficulty: sled.difficulty, botHost: net.id }; }
// startAt: everyone's GO is the same moment (the server's start message arrives at about the same time everywhere and
// says "in" seconds), not "3.2 s after this screen finished building the track" (slower machines started late)
net.on.start = m => { const startAt = performance.now() + ((m && +m.in) || 4) * 1000; launchSled('online', { ...((m && m.opts) || {}), order: (m && m.order) || [], startAt }); };
$('sl-back').onclick = () => { Sfx.play('click'); show('hub'); };
$('sl-start').onclick = () => { Sfx.play('click'); if (sled.mode === 'online') { if (net.status === 'online') net.ready(!net.meReady, net.isHost ? sledOpts() : null); } else launchSled(); };
// online: o = the host's options from the start message (none when you just go again on your own: no computer sledders then)
function launchSled(mode = sled.mode, o = {}) {
  if (game) { game.dispose(); game = null; }
  show('game');
  Music.setVolume(0.14);
  document.body.classList.toggle('touch-on', isTouch());
  const diff = mode === 'online' && ['easy', 'normal', 'hard'].includes(o.difficulty) ? o.difficulty : sled.difficulty;
  game = new SledGame({ track: sled.track, mode, startAt: mode === 'online' ? o.startAt : undefined, bots: sled.bots, onlineBots: +o.bots || 0, botHost: o.botHost ?? null, order: Array.isArray(o.order) ? o.order : [], difficulty: diff, pixelLines: settings.pixelLines, net: mode === 'online' ? net : null, onAgain: () => launchSled(mode) });
  window.__game = game;
  game.setPaused(false);
}
$('sl-resume').onclick = () => game && game.setPaused(false);
$('sl-restart').onclick = () => launchSled(game ? game.opts.mode : sled.mode);
$('sl-quit').onclick = () => leaveGame('sled');
$('sl-again').onclick = () => launchSled(game ? game.opts.mode : sled.mode);
$('sl-ghostbtn').onclick = () => { sled.mode = 'ghost'; saveSled(); launchSled('ghost'); };
$('sl-res-lobby').onclick = () => leaveGame('sled');
$('sl-res-menu').onclick = () => leaveGame('hub');
sledCardBest();
$('mk-resume').onclick = resume;
$('tr-resume').onclick = resume;
$('tr-quit').onclick = () => leaveGame('hub');
$('tr-clear').onclick = () => { if (game && game.clearTree && confirm('Take every decoration off the tree?')) game.clearTree(); };
$('mk-quit').onclick = () => leaveGame(game && game.hunt ? 'market' : 'hub');

function leaveGame(to) {
  if (game) { game.dispose(); game = null; }
  Music.setVolume(0.32);
  if (to === 'lobby') { renderLobby(); show('sb-lobby'); } else if (to === 'sled') openSledLobby(); else if (to === 'market') openMarketLobby(); else { sledCardBest(); show('hub'); }
}

// ---------- Christmas Market lobby: Wander (alone) or Scavenger Hunt (online, 2-8 players) ----------
const mk = { mode: 'wander', items: 6, room: 'christmas', name: '', server: '', ...JSON.parse(localStorage.getItem('mk_settings') || '{}') };
if (!mk.server) mk.server = DEFAULT_SERVER;
if (!mk.name) mk.name = sled.name && sled.name !== 'Sledder' ? sled.name : 'Player';
const saveMk = () => localStorage.setItem('mk_settings', JSON.stringify(mk));
const mkNet = new RoomNet('market');
function openMarketLobby() { renderMarketLobby(); show('mk-lobby'); }
function renderMarketLobby() {
  const hunt = mk.mode === 'hunt', on = mkNet.status === 'online', n = mkNet.players.size;
  $('mk-mode-pick').querySelectorAll('button').forEach(b => {
    b.classList.toggle('sel', b.dataset.v === mk.mode);
    b.onclick = () => { mk.mode = b.dataset.v; saveMk(); Sfx.play('click'); renderMarketLobby(); };
  });
  $('mk-hunt-opts').classList.toggle('hidden', !hunt);
  $('mk-mode-note').textContent = hunt
    ? 'Online only, 2 to 8 players. Everyone gets the same list of things to find round the market. Find them all, then get back to your own apartment first to win!'
    : 'Wander the market at your own pace: no goal, no score.';
  $('mk-howto').innerHTML = hunt
    ? '<li>Everyone in the same <b>room</b> presses <b>Connect</b>, then <b>Ready</b>. The host (first one in) picks how many things; the hunt starts as soon as everyone is ready.</li><li>Your list is in the top left. Little things are tucked beside stalls, benches, trees and lamp posts: they glow a little. <b>E</b> or <b>click</b> to pick one up.</li><li>Some things on the list you <b>buy</b> at a stall.</li><li>Got everything? Go <b>home</b>: your apartment door has a beam of light in your colour over it. First one through their own door wins.</li><li><b>WASD</b> walk · <b>Shift</b> hurry · <b>Tab</b> hide the list · <b>Esc</b> pause (the hunt keeps going!)</li>'
    : '<li><b>WASD</b> walk · <b>Shift</b> hurry · <b>E</b> buy / sit / ride · <b>Click</b> use what you hold · <b>Q</b> put it away</li><li>Hang an ornament on the big tree, ride the carousel, visit the church, skate on the rink.</li><li>The Cozy Cottage door opens the Christmas Tree game; the Sled Hill sign opens Sled Race.</li>';
  document.querySelectorAll('#mk-lobby .stepper').forEach(st => {
    const k = st.dataset.k, min = +st.dataset.min, max = +st.dataset.max;
    st.innerHTML = `<button>−</button><span>${mk[k]}</span><button>+</button>`;
    const [minus, plus] = st.querySelectorAll('button');
    minus.onclick = () => { mk[k] = Math.max(min, mk[k] - 1); saveMk(); Sfx.play('click'); renderMarketLobby(); };
    plus.onclick = () => { mk[k] = Math.min(max, mk[k] + 1); saveMk(); Sfx.play('click'); renderMarketLobby(); };
  });
  for (const [id, k] of [['mk-server', 'server'], ['mk-room', 'room'], ['mk-name', 'name']]) if (document.activeElement !== $(id)) $(id).value = mk[k];
  $('mk-net-status').textContent = { offline: 'Not connected', connecting: 'Connecting...', online: mkNet.isHost ? 'Connected: you are the host (you pick how many things). Press Ready: it starts when everyone is ready.' : 'Connected: the host picks how many things. Press Ready: it starts when everyone is ready.', error: 'Could not connect' }[mkNet.status];
  $('mk-connect').textContent = on ? 'Leave room' : 'Connect';
  $('mk-players').textContent = on ? playerList(mkNet) : '';
  if (on) mkNet.syncOpts({ items: mk.items });
  const st = $('mk-start');
  if (!hunt) { st.disabled = false; st.textContent = 'Walk in'; }
  else if (!on) { st.disabled = true; st.textContent = 'Connect first'; }
  else { st.disabled = false; st.textContent = readyLabel(mkNet); }
}
for (const [id, k] of [['mk-server', 'server'], ['mk-room', 'room'], ['mk-name', 'name']]) $(id).oninput = e => { mk[k] = e.target.value.trim(); saveMk(); };
$('mk-connect').onclick = () => {
  Sfx.play('click');
  if (mkNet.status === 'online') { mkNet.close(); renderMarketLobby(); return; }
  if (!mk.server) { $('mk-net-status').textContent = 'Type the server address first'; return; }
  mkNet.connect(mk.server, mk.room, mk.name || 'Player');
};
mkNet.on.change = () => { if (!$('mk-lobby').classList.contains('hidden')) renderMarketLobby(); };
mkNet.on.error = msg => { $('mk-net-status').textContent = msg; };
mkNet.on.start = m => launchHunt(m);
$('mk-back').onclick = () => { Sfx.play('click'); show('hub'); };
$('mk-start').onclick = () => { Sfx.play('click'); if (mk.mode === 'hunt') { if (mkNet.status === 'online') mkNet.ready(!mkNet.meReady, mkNet.isHost ? { items: mk.items } : null); } else launchMarket(); };
$('mk-res-lobby').onclick = () => leaveGame('market');
$('mk-res-menu').onclick = () => leaveGame('hub');
function launchHunt(m) {
  startGame(() => new MarketGame({ pixelLines: settings.pixelLines, sensitivity: settings.sensitivity, onLink, hunt: { net: mkNet, seed: m.seed, order: m.order || [], count: (m.opts && m.opts.items) || 6 } }), 0.16);
}

$('pause-resume').onclick = resume;
$('pause-restart').onclick = () => (game && game.online ? leaveGame('lobby') : launch());
$('pause-quit').onclick = () => leaveGame('lobby');
$('res-again').onclick = () => (game && game.online ? leaveGame('lobby') : launch());
$('res-lobby').onclick = () => leaveGame('lobby');
$('res-menu').onclick = () => leaveGame('hub');

// Quick start for testing: index.html?play=snowball&map=fort
const q = new URLSearchParams(location.search);
if (q.get('play') === 'snowball') {
  for (const k of ['map', 'mode', 'difficulty']) if (q.get(k)) settings[k] = q.get(k);
  for (const k of ['bots', 'allies', 'enemies', 'maxCold', 'lives']) if (q.get(k)) settings[k] = +q.get(k);
  launch();
} else if (q.get('play') === 'market') launchMarket();
else if (q.get('play') === 'tree') launchTree();
else if (q.get('play') === 'sled') { for (const k of ['track', 'mode', 'difficulty']) if (q.get(k)) sled[k] = q.get(k); if (q.get('bots')) sled.bots = +q.get('bots'); launchSled(); }
else show('hub');
