// Menu, lobby and game launching for the whole collection.
import { Sfx, Music } from './shared/audio.js';
import { SnowballGame } from './snowball/game.js';
import { MAPS } from './snowball/maps.js';
import { MarketGame } from './market/game.js';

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
}

// Music needs a click before browsers allow sound.
const firstGesture = () => { Sfx.unlock(); Music.start(); window.removeEventListener('pointerdown', firstGesture); };
window.addEventListener('pointerdown', firstGesture);
const musicLabel = () => $('music-btn').textContent = `♪ Music: ${Music.isOn() ? 'on' : 'off'}`;
$('music-btn').onclick = () => { Music.toggle(); musicLabel(); };
musicLabel();

document.querySelectorAll('.card.live').forEach(c => c.onclick = () => {
  Sfx.play('click');
  if (c.dataset.game === 'snowball') { renderLobby(); show('sb-lobby'); }
  if (c.dataset.game === 'market') launchMarket();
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
  segs('mode-pick', 'mode'); segs('diff-pick', 'difficulty'); segs('pix-pick', 'pixelLines', Number);
  $('team-opts').classList.toggle('hidden', settings.mode !== 'teams');
  $('ffa-opts').classList.toggle('hidden', settings.mode === 'teams');
  document.querySelectorAll('.stepper').forEach(st => {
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
$('lobby-start').onclick = () => { Sfx.play('click'); launch(); };

function launch() {
  if (game) { game.dispose(); game = null; }
  show('game');
  Music.setVolume(0.1);
  game = new SnowballGame({ ...settings }, () => {});
  window.__game = game;
  if (new URLSearchParams(location.search).has('nolock')) game.setPaused(false); // automated tests
  else game.canvas.requestPointerLock();
}
// Christmas Market: no lobby, straight in (uses the Snowball Fight pixel size + mouse speed settings).
function launchMarket() {
  if (game) { game.dispose(); game = null; }
  show('game');
  Music.setVolume(0.16);
  game = new MarketGame({ pixelLines: settings.pixelLines, sensitivity: settings.sensitivity });
  window.__game = game;
  if (new URLSearchParams(location.search).has('nolock')) game.setPaused(false);
  else game.canvas.requestPointerLock();
}
$('mk-resume').onclick = () => game && game.canvas.requestPointerLock();
$('mk-quit').onclick = () => leaveGame('hub');

function leaveGame(to) {
  if (game) { game.dispose(); game = null; }
  Music.setVolume(0.32);
  if (to === 'lobby') { renderLobby(); show('sb-lobby'); } else show('hub');
}

$('pause-resume').onclick = () => game && game.canvas.requestPointerLock();
$('pause-restart').onclick = () => launch();
$('pause-quit').onclick = () => leaveGame('lobby');
$('res-again').onclick = () => launch();
$('res-lobby').onclick = () => leaveGame('lobby');
$('res-menu').onclick = () => leaveGame('hub');

// Quick start for testing: index.html?play=snowball&map=fort
const q = new URLSearchParams(location.search);
if (q.get('play') === 'snowball') {
  for (const k of ['map', 'mode', 'difficulty']) if (q.get(k)) settings[k] = q.get(k);
  for (const k of ['bots', 'allies', 'enemies', 'maxCold', 'lives']) if (q.get(k)) settings[k] = +q.get(k);
  launch();
} else if (q.get('play') === 'market') launchMarket();
else show('hub');
