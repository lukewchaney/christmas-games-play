// Sound for the whole collection: every effect is made with the Web Audio API (no sound files),
// plus a music-box "Jingle Bells" (public domain, 1857) that loops softly.

let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
let musicOn = localStorage.getItem('mb_music') !== 'off';

function ensure() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.0; musicBus.connect(master);
  // A short white-noise buffer reused by every crunchy sound.
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}

function noise(t, dur, { type = 'bandpass', f0 = 1200, f1 = null, q = 1, vol = 0.5, attack = 0.005 } = {}) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const filt = ctx.createBiquadFilter(); filt.type = type; filt.Q.value = q;
  filt.frequency.setValueAtTime(f0, t);
  if (f1) filt.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filt); filt.connect(g); g.connect(sfxBus);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}

function tone(t, freq, dur, { type = 'sine', vol = 0.3, attack = 0.004, bus = null, f1 = null } = {}) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus || sfxBus);
  o.start(t); o.stop(t + dur + 0.05);
}

// A soft bell: fundamental plus a quiet bright partial, long gentle decay.
function bell(t, freq, dur, vol, bus) {
  tone(t, freq, dur, { vol, attack: 0.006, bus });
  tone(t, freq * 2.01, dur * 0.45, { vol: vol * 0.25, attack: 0.004, bus });
  tone(t, freq * 3.0, dur * 0.2, { vol: vol * 0.08, attack: 0.003, bus });
}

export const Sfx = {
  unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
  play(name, vol = 1) {
    if (!ensure() || vol <= 0.01) return;
    const t = ctx.currentTime;
    switch (name) {
      case 'throw': noise(t, 0.22, { f0: 600, f1: 2400, q: 0.8, vol: 0.25 * vol, attack: 0.03 }); break;
      case 'gather':
        for (let i = 0; i < 3; i++) noise(t + i * 0.12, 0.1, { f0: 900 + i * 300, q: 1.2, vol: 0.3 * vol });
        break;
      case 'splat':
        noise(t, 0.18, { type: 'lowpass', f0: 1800, f1: 300, q: 0.7, vol: 0.45 * vol });
        tone(t, 140, 0.12, { vol: 0.2 * vol, f1: 70 });
        break;
      case 'hitme':
        noise(t, 0.3, { type: 'lowpass', f0: 2200, f1: 250, q: 0.7, vol: 0.6 * vol });
        tone(t, 110, 0.2, { vol: 0.35 * vol, f1: 55 });
        break;
      case 'hitmarker': tone(t, 880, 0.08, { vol: 0.12 * vol, type: 'triangle' }); tone(t + 0.05, 1320, 0.1, { vol: 0.1 * vol, type: 'triangle' }); break;
      case 'icicle':
        [2093, 2637, 3136].forEach((f, i) => tone(t + i * 0.05, f, 0.5, { vol: 0.07 * vol }));
        break;
      case 'shatter':
        noise(t, 0.35, { type: 'highpass', f0: 3000, q: 0.5, vol: 0.35 * vol });
        [2349, 2793, 3520, 4186].forEach((f, i) => tone(t + i * 0.03, f, 0.35, { vol: 0.06 * vol }));
        break;
      case 'swing': noise(t, 0.18, { f0: 400, f1: 1600, q: 1.5, vol: 0.2 * vol, attack: 0.04 }); break;
      case 'build':
        for (let i = 0; i < 4; i++) noise(t + i * 0.14, 0.12, { type: 'lowpass', f0: 1400, q: 0.9, vol: 0.35 * vol });
        break;
      case 'scoop': noise(t, 0.3, { type: 'lowpass', f0: 1600, f1: 400, q: 0.8, vol: 0.4 * vol }); break;
      case 'jump': noise(t, 0.08, { type: 'lowpass', f0: 900, q: 0.8, vol: 0.12 * vol }); break;
      case 'step': noise(t, 0.07, { type: 'lowpass', f0: 1100 + Math.random() * 400, q: 0.9, vol: 0.06 * vol }); break;
      case 'frozen':
        [1568, 1319, 1047, 784].forEach((f, i) => bell(t + i * 0.12, f, 0.6, 0.08 * vol, sfxBus));
        break;
      case 'ko':
        [784, 988, 1175, 1568].forEach((f, i) => bell(t + i * 0.08, f, 0.7, 0.07 * vol, sfxBus));
        break;
      case 'win':
        [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => bell(t + i * 0.13, f, 1.1, 0.09 * vol, sfxBus));
        break;
      case 'lose':
        [784, 659, 523, 392].forEach((f, i) => bell(t + i * 0.22, f, 1.0, 0.08 * vol, sfxBus));
        break;
      case 'click': tone(t, 1200, 0.06, { vol: 0.06 * vol, type: 'triangle' }); break;
      case 'count': bell(t, 1047, 0.5, 0.09 * vol, sfxBus); break;
      case 'go': bell(t, 1568, 0.9, 0.1 * vol, sfxBus); bell(t + 0.06, 2093, 0.9, 0.06 * vol, sfxBus); break;
      // Christmas Market
      case 'buy': [1319, 1568, 2093].forEach((f, i) => bell(t + i * 0.07, f, 0.7, 0.07 * vol, sfxBus)); break;   // shop door bell
      case 'sip': noise(t, 0.35, { type: 'lowpass', f0: 500, f1: 260, q: 4, vol: 0.18 * vol, attack: 0.08 }); break;
      case 'crunch': noise(t, 0.09, { f0: 2600, q: 0.7, vol: 0.22 * vol }); noise(t + 0.11, 0.08, { f0: 2200, q: 0.7, vol: 0.16 * vol }); break;
      case 'shake': for (let i = 0; i < 4; i++) noise(t + i * 0.09, 0.07, { type: 'highpass', f0: 3500, q: 0.6, vol: 0.12 * vol }); break;
      case 'tink': bell(t, 2637, 0.6, 0.08 * vol, sfxBus); bell(t + 0.05, 3520, 0.4, 0.04 * vol, sfxBus); break;
      case 'whoosh': noise(t, 0.5, { f0: 300, f1: 900, q: 0.6, vol: 0.1 * vol, attack: 0.15 }); break;
      case 'jingle': for (let i = 0; i < 7; i++) { const f = 2600 + Math.random() * 900; tone(t + i * 0.045 + Math.random() * 0.02, f, 0.25, { vol: 0.05 * vol, type: 'triangle' }); tone(t + i * 0.045, f * 1.48, 0.15, { vol: 0.02 * vol }); } noise(t, 0.3, { type: 'highpass', f0: 5000, q: 0.5, vol: 0.05 * vol }); break;
      case 'musicbox': [[72, 0], [76, 0.35], [79, 0.7], [84, 1.05], [79, 1.4], [76, 1.75], [77, 2.1], [74, 2.45], [72, 2.8]].forEach(([m, d]) => bell(t + d, 440 * Math.pow(2, (m + 12 - 69) / 12), 0.9, 0.05 * vol, sfxBus)); break;   // a little tinkling tune (one octave up)
      case 'fizz': noise(t, 0.5, { type: 'highpass', f0: 4200, q: 0.4, vol: 0.06 * vol, attack: 0.05 }); break;
      case 'hug': noise(t, 0.3, { type: 'lowpass', f0: 400, q: 0.5, vol: 0.12 * vol, attack: 0.08 }); tone(t + 0.05, 520, 0.25, { vol: 0.03 * vol, f1: 660 }); break;
      case 'squeak': tone(t, 1400, 0.12, { vol: 0.05 * vol, type: 'triangle', f1: 1900 }); break;
      case 'door': noise(t, 0.4, { type: 'lowpass', f0: 600, f1: 200, q: 2, vol: 0.2 * vol, attack: 0.05 }); tone(t + 0.3, 90, 0.25, { vol: 0.15 * vol, f1: 60 }); break;
      case 'chime': [523, 659, 784, 1047, 1319].forEach((f, i) => bell(t + i * 0.18, f, 1.6, 0.06 * vol, sfxBus)); break;
      // Sled Race / tree
      case 'thud': noise(t, 0.25, { type: 'lowpass', f0: 700, f1: 150, q: 0.8, vol: 0.4 * vol }); tone(t, 90, 0.2, { vol: 0.3 * vol, f1: 45 }); break;
      case 'land': noise(t, 0.18, { type: 'lowpass', f0: 1200, f1: 300, q: 0.8, vol: 0.3 * vol }); break;
      case 'place': tone(t, 1600 + Math.random() * 600, 0.15, { vol: 0.05 * vol, type: 'triangle' }); noise(t, 0.06, { f0: 2500, q: 1, vol: 0.06 * vol }); break;
      case 'pickup': tone(t, 700, 0.08, { vol: 0.06 * vol, type: 'triangle', f1: 1100 }); break;
      case 'camera': noise(t, 0.05, { type: 'highpass', f0: 3000, q: 0.7, vol: 0.2 * vol }); noise(t + 0.09, 0.08, { type: 'highpass', f0: 2000, q: 0.7, vol: 0.16 * vol }); break;
    }
  },
};

// ---- Music box: Jingle Bells chorus, C major. [midi note, beats]
const N = { C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71, C5: 72 };
const MELODY = [
  ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
  ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 2], ['G4', 2],
  ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
  ['G4', 1], ['G4', 1], ['F4', 1], ['D4', 1], ['C4', 4],
];
// One bass note per bar (16 bars).
const BASS = [48, 48, 48, 48, 53, 48, 50, 43, 48, 48, 48, 48, 53, 48, 43, 48];
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

let musicTimer = null, nextNoteTime = 0, noteIdx = 0, beatPos = 0, musicVol = 0.32;
const BEAT = 60 / 126;

function scheduleMusic() {
  while (nextNoteTime < ctx.currentTime + 0.25) {
    const [name, beats] = MELODY[noteIdx];
    bell(nextNoteTime, midiHz(N[name] + 12), Math.max(0.9, beats * BEAT * 1.6), 0.16, musicBus);
    // Bass + a soft chord tone at the start of each bar.
    if (Math.abs(beatPos % 4) < 1e-6) {
      const bar = Math.floor(beatPos / 4) % BASS.length;
      bell(nextNoteTime, midiHz(BASS[bar]), 1.8, 0.1, musicBus);
      bell(nextNoteTime + BEAT * 2, midiHz(BASS[bar] + 7), 1.2, 0.05, musicBus);
    }
    nextNoteTime += beats * BEAT;
    beatPos += beats;
    noteIdx++;
    if (noteIdx >= MELODY.length) { noteIdx = 0; beatPos = 0; nextNoteTime += BEAT * 4; } // a bar of rest
  }
}

export const Music = {
  isOn() { return musicOn; },
  setVolume(v) { musicVol = v; if (ctx && musicOn) musicBus.gain.setTargetAtTime(v, ctx.currentTime, 0.4); },
  start() {
    if (!ensure() || !musicOn) return;
    if (ctx.state === 'suspended') ctx.resume();
    musicBus.gain.setTargetAtTime(musicVol, ctx.currentTime, 0.4);
    if (musicTimer) return;
    nextNoteTime = ctx.currentTime + 0.1; noteIdx = 0; beatPos = 0;
    musicTimer = setInterval(scheduleMusic, 80);
  },
  stop() {
    if (!ctx) return;
    musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    clearInterval(musicTimer); musicTimer = null;
  },
  toggle() {
    musicOn = !musicOn;
    localStorage.setItem('mb_music', musicOn ? 'on' : 'off');
    if (musicOn) this.start(); else this.stop();
    return musicOn;
  },
};

// ---- Carol singers (Christmas Market): "Deck the Halls" (traditional, public domain) sung by three soft "ooh" voices.
// setLevel(0..1) = how close you are to the singers.
const DECK = [
  ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
  ['D4', 0.5], ['E4', 0.5], ['F4', 0.5], ['D4', 0.5], ['E4', 1.5], ['D4', 0.5], ['C4', 1], ['B3', 1], ['C4', 2], ['R', 2],
  ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
  ['D4', 0.5], ['E4', 0.5], ['F4', 0.5], ['D4', 0.5], ['E4', 1.5], ['D4', 0.5], ['C4', 1], ['B3', 1], ['C4', 2], ['R', 2],
  ['D4', 1.5], ['E4', 0.5], ['F4', 1], ['D4', 1], ['E4', 1.5], ['F4', 0.5], ['G4', 1], ['D4', 1],
  ['E4', 0.5], ['F#4', 0.5], ['G4', 1], ['A4', 0.5], ['B4', 0.5], ['C5', 1], ['B4', 1], ['A4', 1], ['G4', 2], ['R', 2],
  ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
  ['A4', 0.5], ['A4', 0.5], ['A4', 0.5], ['A4', 0.5], ['G4', 1.5], ['F4', 0.5], ['E4', 1], ['D4', 1], ['C4', 2], ['R', 6],
];
const NOTE = { B3: 59, C4: 60, D4: 62, E4: 64, F4: 65, 'F#4': 66, G4: 67, A4: 69, B4: 71, C5: 72 };
const SCALE = [0, 2, 4, 5, 7, 9, 11];
function thirdBelow(m) {                               // the diatonic third below in C major (alto line)
  const pc = ((m % 12) + 12) % 12, oct = Math.floor(m / 12);
  let i = SCALE.indexOf(pc); if (i < 0) return m - 3;
  i -= 2; let o = oct; if (i < 0) { i += 7; o--; }
  return o * 12 + SCALE[i];
}
function ooh(t, freq, dur, vol, bus) {                 // a soft sung vowel: two detuned saws, vibrato, warm filter
  const g = ctx.createGain(), f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 1.5;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.09);
  g.gain.setValueAtTime(vol, t + Math.max(0.1, dur - 0.08)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.2; lg.gain.value = freq * 0.006; lfo.connect(lg);
  for (const det of [-5, 5]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = det; lg.connect(o.frequency);
    o.connect(f); o.start(t); o.stop(t + dur + 0.2);
  }
  lfo.start(t); lfo.stop(t + dur + 0.2);
  f.connect(g); g.connect(bus);
}
let carolBus = null, carolTimer = null, carolNext = 0, carolIdx = 0;
const CBEAT = 60 / 100;
function scheduleCarol() {
  while (carolNext < ctx.currentTime + 0.3) {
    const [n, beats] = DECK[carolIdx], dur = beats * CBEAT;
    if (n !== 'R') {
      const m = NOTE[n];
      ooh(carolNext, midiHz(m), dur * 0.95, 0.07, carolBus);
      ooh(carolNext, midiHz(thirdBelow(m)), dur * 0.95, 0.045, carolBus);
      if (beats >= 1) ooh(carolNext, midiHz(m - 12), dur * 0.95, 0.03, carolBus);
    }
    carolNext += dur;
    carolIdx = (carolIdx + 1) % DECK.length;
  }
}
export const Carol = {
  start() {
    if (!ensure() || carolTimer) return;
    if (!carolBus) { carolBus = ctx.createGain(); carolBus.gain.value = 0; carolBus.connect(master); }
    carolNext = ctx.currentTime + 0.2; carolIdx = 0;
    carolTimer = setInterval(scheduleCarol, 100);
  },
  setLevel(v) { if (carolBus) carolBus.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), ctx.currentTime, 0.3); },
  stop() { if (carolTimer) { clearInterval(carolTimer); carolTimer = null; } if (carolBus) carolBus.gain.setTargetAtTime(0, ctx.currentTime, 0.2); },
};
