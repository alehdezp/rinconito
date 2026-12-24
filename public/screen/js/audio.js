// Sonido 100 % sintetizado con WebAudio: sin ficheros, sin licencias.
// Efectos (beeps, golpes, chapoteos…) y una musiquilla generada por pasos.
const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);

const SONGS = {
  // Cadencia andaluza (Lam–Sol–Fa–Mi) con palmas: muy de feria.
  race: { bpm: 158, chords: [[57, 'm'], [55, 'M'], [53, 'M'], [52, 'M']], kick: 4, clap: true, lead: 'square', vol: 0.9 },
  sumo: { bpm: 128, chords: [[48, 'M'], [55, 'M'], [57, 'm'], [53, 'M']], kick: 4, clap: false, lead: 'triangle', vol: 0.8 },
  // Ritmo dembow para los minijuegos canarios.
  bolas: { bpm: 98, chords: [[57, 'm'], [53, 'M'], [48, 'M'], [55, 'M']], kick: 4, dembow: true, lead: 'triangle', vol: 0.75 },
  lava: { bpm: 126, chords: [[52, 'm'], [48, 'M'], [50, 'M'], [47, 'M']], kick: 4, dembow: true, lead: 'square', vol: 0.85 },
  // Isa: compás de tres por cuatro con timple y castañuelas.
  isa: { bpm: 176, bar: 12, chords: [[60, 'M'], [55, 'M'], [55, 'M'], [60, 'M'], [60, 'M'], [53, 'M'], [55, 'M'], [60, 'M']], kick: 12, lead: 'triangle', vol: 0.85 },
  trompos: { bpm: 164, chords: [[52, 'm'], [52, 'm'], [48, 'M'], [50, 'M']], kick: 4, clap: true, lead: 'sawtooth', vol: 0.8 },
  menu: { bpm: 104, chords: [[57, 'm'], [53, 'M'], [48, 'M'], [55, 'M']], kick: 8, clap: false, lead: 'triangle', vol: 0.55 },
  // Vóley playa: sol, palmas a contratiempo y mucho ritmo.
  playa: { bpm: 118, chords: [[60, 'M'], [55, 'M'], [57, 'm'], [53, 'M']], kick: 4, clap: true, lead: 'triangle', vol: 0.8 },
};
const ARP = [0, 1, 2, 1, 3, 2, 1, 2, 0, 1, 2, 3, 4, 3, 2, 1];

export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('rinconito.muted') === '1';
    this.song = null;
    this.onstate = null;
    this._musicTimer = null;
  }

  get locked() {
    return !this.ctx || this.ctx.state !== 'running';
  }

  _ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(comp);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.22;
    this.musicBus.connect(this.master);
    // Un segundo de ruido blanco reutilizable.
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    ctx.onstatechange = () => this.onstate?.();
  }

  /** Llamar en un clic/tecla: los navegadores no dejan sonar sin interacción. */
  unlock() {
    this._ensure();
    if (this.ctx?.state === 'suspended') this.ctx.resume().then(() => this.onstate?.());
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('rinconito.muted', this.muted ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    this.onstate?.();
  }

  // ------------------------------------------------------------ primitivas
  tone({ freq = 440, to = null, dur = 0.15, type = 'square', vol = 0.3, attack = 0.005, delay = 0, bus = this.sfxBus }) {
    if (this.locked) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise({ dur = 0.2, vol = 0.3, type = 'lowpass', freq = 1200, to = null, q = 1, delay = 0, bus = this.sfxBus }) {
    if (this.locked) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // --------------------------------------------------------------- efectos
  move() {
    this.tone({ freq: 660, dur: 0.06, type: 'triangle', vol: 0.18 });
  }
  select() {
    this.tone({ freq: 523, dur: 0.08, type: 'square', vol: 0.15 });
    this.tone({ freq: 784, dur: 0.14, type: 'square', vol: 0.15, delay: 0.07 });
  }
  denied() {
    this.tone({ freq: 220, to: 160, dur: 0.18, type: 'sawtooth', vol: 0.15 });
  }
  join() {
    [523, 659, 784].forEach((f, i) => this.tone({ freq: f, dur: 0.1, type: 'triangle', vol: 0.2, delay: i * 0.06 }));
  }
  tick() {
    this.tone({ freq: 440, dur: 0.12, type: 'square', vol: 0.2 });
  }
  go() {
    this.tone({ freq: 880, dur: 0.35, type: 'square', vol: 0.22 });
    this.tone({ freq: 1320, dur: 0.35, type: 'triangle', vol: 0.12 });
  }
  bump(strength = 1) {
    const s = Math.min(1, strength);
    this.tone({ freq: 160, to: 55, dur: 0.16, type: 'sine', vol: 0.25 + 0.45 * s });
    this.noise({ dur: 0.06, vol: 0.1 + 0.2 * s, freq: 2200, type: 'bandpass', q: 0.8 });
  }
  charge(level) {
    this.tone({ freq: 200 + level * 500, dur: 0.05, type: 'sawtooth', vol: 0.06 });
  }
  dash(power = 1) {
    this.noise({ dur: 0.28, vol: 0.25 + 0.2 * power, type: 'bandpass', freq: 600, to: 3200, q: 1.2 });
  }
  splash() {
    this.noise({ dur: 0.6, vol: 0.5, type: 'lowpass', freq: 3000, to: 300 });
    this.tone({ freq: 500, to: 120, dur: 0.3, type: 'sine', vol: 0.25 });
  }
  quack() {
    this.tone({ freq: 520, to: 380, dur: 0.12, type: 'sawtooth', vol: 0.12 });
    this.tone({ freq: 480, to: 330, dur: 0.14, type: 'sawtooth', vol: 0.12, delay: 0.13 });
  }
  squirt() {
    this.noise({ dur: 0.35, vol: 0.3, type: 'highpass', freq: 1800, to: 900 });
  }
  munch() {
    [0, 0.09, 0.18].forEach((d) => this.noise({ dur: 0.07, vol: 0.3, type: 'bandpass', freq: 900, q: 2, delay: d }));
    this.tone({ freq: 300, to: 600, dur: 0.3, type: 'square', vol: 0.12, delay: 0.25 });
  }
  crumble() {
    this.noise({ dur: 0.5, vol: 0.25, type: 'lowpass', freq: 700, to: 120 });
  }
  win() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, dur: 0.2, type: 'square', vol: 0.18, delay: i * 0.1 }));
  }
  fanfare() {
    const seq = [523, 523, 523, 659, 784, 659, 784, 1046];
    seq.forEach((f, i) => this.tone({ freq: f, dur: i === seq.length - 1 ? 0.6 : 0.13, type: 'square', vol: 0.17, delay: i * 0.13 }));
  }
  crash() {
    this.noise({ dur: 0.45, vol: 0.55, type: 'lowpass', freq: 2500, to: 200 });
    this.tone({ freq: 120, to: 40, dur: 0.3, type: 'sine', vol: 0.6 });
    this.noise({ dur: 0.25, vol: 0.2, type: 'highpass', freq: 4000, delay: 0.05 });
  }
  smash() {
    this.noise({ dur: 0.25, vol: 0.4, type: 'bandpass', freq: 1400, q: 0.7 });
    this.tone({ freq: 300, to: 90, dur: 0.15, type: 'triangle', vol: 0.25 });
  }
  whoosh() {
    this.noise({ dur: 0.25, vol: 0.28, type: 'bandpass', freq: 3000, to: 900, q: 2 });
  }
  petardo() {
    for (let i = 0; i < 7; i++) this.noise({ dur: 0.05, vol: 0.35, type: 'highpass', freq: 1500 + Math.random() * 2000, delay: i * 0.045 + Math.random() * 0.02 });
    this.noise({ dur: 0.7, vol: 0.3, type: 'bandpass', freq: 500, to: 2500, q: 1, delay: 0.05 });
  }
  item() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone({ freq: f, dur: 0.07, type: 'square', vol: 0.12, delay: i * 0.05 }));
  }
  pop() {
    this.tone({ freq: 900, to: 300, dur: 0.12, type: 'sine', vol: 0.3 });
  }
  splat() {
    this.noise({ dur: 0.35, vol: 0.5, type: 'lowpass', freq: 1200, to: 150 });
    this.tone({ freq: 200, to: 70, dur: 0.2, type: 'sine', vol: 0.35 });
  }
  clack(s = 1) {
    this.tone({ freq: 1500, to: 900, dur: 0.05, type: 'triangle', vol: 0.15 + 0.35 * Math.min(1, s) });
    this.noise({ dur: 0.03, vol: 0.12 + 0.2 * Math.min(1, s), type: 'highpass', freq: 3000 });
  }
  explode() {
    this.noise({ dur: 0.9, vol: 0.8, type: 'lowpass', freq: 1800, to: 80 });
    this.tone({ freq: 110, to: 28, dur: 0.55, type: 'sine', vol: 0.8 });
  }
  bleat() {
    for (let k = 0; k < 5; k++) this.tone({ freq: k % 2 ? 420 : 500, dur: 0.07, type: 'sawtooth', vol: 0.1, delay: k * 0.06 });
  }
  boing() {
    this.tone({ freq: 180, to: 520, dur: 0.25, type: 'triangle', vol: 0.25 });
  }

  // ---------------------------------------------------------- viento/motor
  setWind(level) {
    if (this.locked) return;
    const ctx = this.ctx;
    if (!this.wind) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 0.6;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.sfxBus);
      src.start();
      this.wind = { src, f, g };
    }
    const l = Math.max(0, Math.min(1.4, level));
    this.wind.g.gain.setTargetAtTime(l * 0.09, ctx.currentTime, 0.1);
    this.wind.f.frequency.setTargetAtTime(300 + l * 1400, ctx.currentTime, 0.1);
  }
  stopWind() {
    if (!this.wind) return;
    this.wind.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    const w = this.wind;
    this.wind = null;
    setTimeout(() => w.src.stop(), 300);
  }

  // ---------------------------------------------------------------- música
  music(name) {
    if (this.song?.name === name) return;
    this.stopMusic();
    const song = SONGS[name];
    if (!song) return;
    this.song = { name, ...song, step: 0, next: 0 };
    this._musicTimer = setInterval(() => this._schedule(), 25);
  }
  stopMusic() {
    clearInterval(this._musicTimer);
    this._musicTimer = null;
    this.song = null;
  }
  _schedule() {
    if (this.locked || !this.song) return;
    const s = this.song;
    const now = this.ctx.currentTime;
    if (s.next < now) s.next = now + 0.05;
    const stepDur = 60 / s.bpm / 4;
    while (s.next < now + 0.12) {
      this._step(s, s.step, s.next - now, stepDur);
      s.next += stepDur;
      s.step++;
    }
  }
  _step(s, step, delay, stepDur) {
    const bar = s.bar || 16;
    const i = step % bar;
    const [root, q] = s.chords[Math.floor(step / bar) % s.chords.length];
    const third = q === 'm' ? 3 : 4;
    const tones = [0, third, 7, 12, 12 + third];
    const bus = this.musicBus;
    const v = s.vol;
    if (i % s.kick === 0) this.tone({ freq: 140, to: 45, dur: 0.18, type: 'sine', vol: 0.9 * v, delay, bus });
    if (i % 2 === 1) this.noise({ dur: 0.04, vol: 0.12 * v, type: 'highpass', freq: 7000, delay, bus });
    if (bar === 12) {
      // Rasgueo de timple en el segundo y tercer tiempo, y repique de castañuelas.
      if (i === 4 || i === 8) for (let k = 0; k < 4; k++) this.tone({ freq: midiHz(root + 12 + tones[k]), dur: 0.11, type: 'triangle', vol: 0.13 * v, delay: delay + k * 0.009, bus });
      if (i === 0 || i === 4 || i === 6 || i === 8) this.noise({ dur: 0.03, vol: 0.3 * v, type: 'bandpass', freq: 2600, q: 3, delay, bus });
    } else if (s.dembow ? i % 8 === 3 || i % 8 === 6 : i === 4 || i === 12) this.noise({ dur: 0.12, vol: 0.35 * v, type: 'bandpass', freq: 1800, q: 0.9, delay, bus });
    if (s.clap && (i === 2 || i === 7 || i === 10 || i === 15)) {
      this.noise({ dur: 0.05, vol: 0.28 * v, type: 'bandpass', freq: 1300, q: 1.5, delay, bus });
      this.noise({ dur: 0.05, vol: 0.2 * v, type: 'bandpass', freq: 1500, q: 1.5, delay: delay + 0.012, bus });
    }
    if (i % 2 === 0) {
      const oct = i % 4 === 2 ? 12 : 0;
      this.tone({ freq: midiHz(root - 24 + oct), dur: stepDur * 1.8, type: 'triangle', vol: 0.55 * v, delay, bus });
    }
    if (s.lead) {
      this.tone({ freq: midiHz(root + tones[ARP[i] % tones.length]), dur: stepDur * 0.9, type: s.lead, vol: 0.09 * v, delay, bus });
    }
  }
}
