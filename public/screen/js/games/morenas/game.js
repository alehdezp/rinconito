// A POR MORENAS — palo, lazo y al charco.
//
// - Se corre con la palanca. Cuando una morena saca la CABEZA, el botón le mete
//   el lazo (el juego apunta solo: basta con estar cerca).
// - Enganchada, alterna descanso (¡TIRA!: deslizar hacia abajo) y forcejeo
//   (¡AGUANTA!: quieta). El primer tirón nada más ponerse en verde vale doble.
// - Dormirse en verde afloja el lazo y se escurre. Tirar en rojo la enfada y se
//   defiende: coletazo en la cara si está lejos, mordisco en la pierna si ya la
//   tenías al lado. La pequeña solo huye. Nunca es al azar: siempre se dice por qué.
// - La que se escapa queda suelta y a medio cansar: es de quien la pille.
// - La grande la pueden sacar entre dos: 3 puntos la primera y 2 la que ayuda.
import { TAU, clamp, rand, pick, drawPodium } from '../common.js';
import { PLACES, bucketAt, holesOf, keep, room, steer } from './charcos.js';

const STEP = 1 / 120;
export const ROUND = 42;
export const INTRO = [14, 6.5, 6.5]; // la primera: presentación, instrucciones y cuenta atrás
export const MEET = 4.6; // s de presentación
export const SCORE_T = 5.5;
const OVERTIME = 5; // s de regalo para la que esté tirando al acabar
const WARN = 1.6; // s de aviso antes de la ola
const WAVE_T = 1.9; // s que tarda en cruzar el charco
export const REACH = 3; // m a los que llega el palo
const SPEED = 5.8;
const THROW = 0.2; // s que tarda en caer el lazo
export const GOLD = 0.45; // s del verde en los que el tirón vale doble
const TUG_GAP = 0.26; // s mínimos entre tirones
const LATE = 0.2; // s de rojo que se perdonan (la Wi-Fi también tarda)
const EARLY = 0.1;

// need: tirones · grip: fallos que aguanta el lazo · rest: s en verde · fight: s en rojo
export const SIZES = [
  { pts: 1, name: 'pequeña', need: 2, grip: 2, rest: 1.35, fight: [0.7, 1], out: [2, 3], neck: 0.95, speed: 2.7 },
  { pts: 2, name: 'mediana', need: 4, grip: 2, rest: 1.15, fight: [0.8, 1.25], out: [1.7, 2.5], neck: 1.25, speed: 2.3 },
  { pts: 5, name: 'GRANDE', need: 8, grip: 3, rest: 1, fight: [0.75, 1.6], out: [2.4, 3.2], neck: 2, speed: 1.8 },
];
export const FISHERS = ['Cho Domingo', 'Seña Carmela', 'Yeray', 'Fefa'];
const SLAP = ['¡ZAS! ¡EN TODA LA CARA!', '¡TORTAZO DE MORENA!', '¡PLAF!'];
const BITE = ['¡MI PIERNAAA!', '¡SUÉLTAME, BICHA!', '¡ÑOOOS, QUÉ BOCADO!'];
const SLIP = ['¡Se escurrió!', '¡Qué resbalosa!', '¡Chacho, se fue!'];
const GOT = [['¡PAL BALDE!', '¡CHIQUITA PERO MATONA!'], ['¡BUENA PIEZA!', '¡PAL BALDE!'], ['¡MENUDO BICHO!']];

const wrap = (a) => a - Math.round(a / TAU) * TAU;
const turn = (a, b, max) => a + clamp(wrap(b - a), -max, max);
const num = (v) => clamp(Number(v) || 0, -1, 1);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export default class Morenas {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.map((p, i) => ({
      ...p,
      i,
      look: (p.slot ?? i) % 4,
      fisher: FISHERS[(p.slot ?? i) % 4],
      skill: rand(0.35, 0.75), // solo para la IA
      stick: { x: 0, y: 0 },
      score: 0,
      round: 0,
      catches: [],
      last: [0, ''],
      stats: { n: [0, 0, 0], lost: 0, stolen: 0, bites: 0, slaps: 0, gold: 0 },
      keyboard: false,
      ai: {},
    }));
    this.roundN = -1;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.nid = 0;
    this.eels = [];
    this.particles = [];
    this.popups = [];
    this.hudSent = new Map();
    this.hudT = 0;
    this.renderer = null;
    this.keys = {};
  }

  start() {
    this.nextRound();
  }

  destroy() {
    this.audio.stopMusic();
    this.destroyed = true;
    this.renderer?.dispose();
  }

  // ------------------------------------------------------------------- flujo
  nextRound() {
    this.roundN++;
    this.place = PLACES[this.roundN];
    this.holes = holesOf(this.place).map((h) => ({ ...h, busyT: 0 }));
    this.audio.music(this.place.music);
    this.clock = ROUND;
    this.over = 0;
    this.eels = [];
    this.popups = [];
    this.particles = [];
    this.wave = null;
    this.spawnT = 0;
    // Guion de la ronda: ola y grande (en la última, dos grandes).
    this.script = this.roundN === 2 ? [[34, 'grande'], [25, 'ola'], [16, 'grande']] : [[29, 'ola'], [19, 'grande']];
    const n = this.players.length;
    for (const p of this.players) {
      const x = (p.i - (n - 1) / 2) * 3.4;
      Object.assign(p, { x, z: 3.2, vx: 0, vz: 0, px: 0, pz: 0, face: Math.PI, state: 'corre', t: 0, run: 0, eel: null, target: null, round: 0, catches: [], bucket: bucketAt(this.place, p.i, n), splashT: 0, wetT: 0, tugAt: -9, stick: { x: 0, y: 0 }, ai: { wait: rand(0, 0.4) } });
      keep(this.place, p, 0.6);
    }
    this.phase = 'intro';
    this.phaseT = INTRO[this.roundN];
    this.lastTick = 4;
    this.syncUi();
  }

  endRound() {
    this.phase = 'score';
    this.phaseT = SCORE_T;
    this.eels = [];
    this.wave = null;
    for (const p of this.players) Object.assign(p, { state: 'corre', eel: null, target: null });
    this.audio.win();
    this.syncUi();
  }

  ranking() {
    return [...this.players].sort((a, b) => b.score - a.score || b.stats.n[2] - a.stats.n[2] || b.stats.n[1] - a.stats.n[1]);
  }

  syncUi() {
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'results') {
        const place = this.ranking().indexOf(p) + 1;
        const title = ['¡La reina del charco! 🏆', '¡Qué cerquita, mi niña!', 'Se te escurren un pizco', 'Mejor compra pescado'][place - 1];
        const { n, bites, slaps } = p.stats;
        const many = n[0] + n[1] + n[2];
        this.ctx.ui(p.id, { layout: 'results', place, title, text: `${p.score} ${p.score === 1 ? 'punto' : 'puntos'} · ${many} ${many === 1 ? 'morena' : 'morenas'} (${n[2]} de las grandes) · ${bites} mordiscos · ${slaps} coletazos` });
      } else this.ctx.ui(p.id, { layout: 'custom', name: 'morenas', key: `r${this.roundN}`, fisher: p.fisher, place: this.place.name });
    }
    this.hudSent.clear();
  }

  // ---------------------------------------------------------------- entradas
  input(id, d) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !d) return;
    if (d.b === 'lazo') this.lasso(p);
    else if (d.b === 'tira') this.tug(p);
    else if (d.b == null && (d.x != null || d.y != null)) {
      const [x, y] = [num(d.x), num(d.y)];
      const m = Math.max(1, Math.hypot(x, y));
      p.stick = { x: x / m, y: y / m };
    }
  }

  // Teclado (jugador 1): flechas o WASD para correr, espacio para el lazo y para tirar.
  key(e, down) {
    const k = { arrowleft: 'a', arrowright: 'd', arrowup: 'w', arrowdown: 's' }[e.key.toLowerCase()] || e.key.toLowerCase();
    if (!'wasd '.includes(k)) return;
    e.preventDefault?.();
    const p = this.players[0];
    this.keys[k] = down;
    if (down) p.keyboard = true;
    const [x, y] = [(this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0), (this.keys.s ? 1 : 0) - (this.keys.w ? 1 : 0)];
    const m = Math.hypot(x, y) || 1;
    p.stick = { x: x / m, y: y / m };
    if (k === ' ' && down && !e.repeat) p.state === 'lucha' ? this.tug(p) : this.lasso(p);
  }

  playersChanged() {}

  // ----------------------------------------------------------------- morenas
  spawn(k, { hole = null, swim = false } = {}) {
    const free = this.holes.filter((h) => h.busyT <= 0 && (k === 2) === h.big && !this.eels.some((m) => m.hole === h || m.to === h));
    const far = free.filter((h) => this.players.every((p) => gap(p, h) > 2.5));
    hole = hole || pick(far.length ? far : free);
    if (!hole) return null;
    const m = { id: ++this.nid, k, size: SIZES[k], hole, to: null, mode: 'burbujas', t: k === 2 ? 2 : 0.9, x: hole.x, z: hole.z, a: Math.atan2(hole.dx, hole.dz), ext: 0, up: false, upAt: -9, bobT: 0, loops: 0, max: swim ? 0 : Math.floor(rand(1, 3)), holders: [], fight: null, done: 0, born: this.time, sway: rand(0, 9) };
    if (k === 2) m.max = 2;
    this.eels.push(m);
    return m;
  }

  /** Mantiene el charco vivo: siempre hay alguna más que jugadoras. */
  director(dt) {
    for (const h of this.holes) h.busyT = Math.max(0, h.busyT - dt);
    while (this.script.length && this.clock < this.script[0][0]) {
      const [, what] = this.script.shift();
      if (what === 'ola') this.callWave();
      else {
        const m = this.spawn(2) || this.spawn(2, { hole: this.holes.find((h) => h.big) });
        this.banner = { text: '¡LA GRANDE!', sub: '5 puntos. Se puede sacar entre dos', t: this.time, color: '#ffd23f', long: 1 };
        this.audio.tone({ freq: 70, to: 45, dur: 1.1, type: 'sawtooth', vol: 0.4 });
        this.audio.fanfare();
        this.shake = 0.6;
        this.ctx.vibrate('all', [80, 50, 80, 50, 200]);
        this.burst(m.x, 0.8, m.z, '#dff8ff', 24, 6);
      }
    }
    if ((this.spawnT -= dt) > 0) return;
    const free = this.eels.filter((m) => m.k < 2 && !m.holders.length && !['vuela', 'cuelga'].includes(m.mode)).length;
    const want = Math.max(3, this.players.length + 1);
    this.spawnT = 0.25;
    if (free < want) this.spawn(Math.random() < 0.55 ? 0 : 1, { swim: Math.random() < 0.4 });
  }

  callWave() {
    this.wave = { t: -WARN, dir: this.place.wave, done: false };
    this.banner = { text: '¡VIENE LA OLA!', sub: 'Trae morenas', t: this.time, color: '#9ff0ff', long: 1 };
    this.audio.noise({ dur: 1.8, vol: 0.35, type: 'lowpass', freq: 200, to: 1600 });
    this.ctx.vibrate('all', [200, 80, 200]);
  }

  /** Por dónde va la cresta, medido en el sentido de la ola. */
  crest() {
    const w = this.wave;
    const half = (w.dir[0] ? this.place.rx : this.place.rz) + 2.5;
    return -half + (w.t / WAVE_T) * half * 2;
  }

  tickWave(dt) {
    const w = this.wave;
    if (!w) return;
    const was = w.t;
    w.t += dt;
    if (was < 0 && w.t >= 0) {
      this.audio.splash();
      this.audio.noise({ dur: 1.6, vol: 0.5, type: 'lowpass', freq: 2400, to: 250 });
      this.shake = Math.max(this.shake, 0.5);
    }
    if (w.t < 0) return;
    const at = this.crest();
    const [dx, dz] = w.dir;
    for (const p of this.players) {
      // Solo empuja a quien anda suelta: a la que está tirando no le toca.
      if (p.state !== 'corre' || Math.abs(p.x * dx + p.z * dz - at) > 1.1) continue;
      p.px = dx * 5.5;
      p.pz = dz * 5.5;
      p.wetT = 0.6;
    }
    if (!w.done && w.t > WAVE_T * 0.35) {
      w.done = true;
      const n = 2 + this.players.length;
      for (let i = 0; i < n; i++) {
        const side = ((i + 0.5) / n - 0.5) * 1.5;
        const m = { x: dx ? -dx * this.place.rx * 0.55 : side * this.place.rx, z: dz ? -dz * this.place.rz * 0.6 : side * this.place.rz };
        keep(this.place, m, 0.5);
        const q = this.spawn(Math.random() < 0.7 ? 0 : 1, { hole: this.holes[0] });
        Object.assign(q, { ...m, hole: null, a: Math.atan2(dx, dz), ext: 0 });
        this.swim(q);
      }
    }
    if (w.t > WAVE_T) this.wave = null;
  }

  /** A nadar hacia otro agujero. */
  swim(m) {
    const list = this.holes.filter((h) => h !== m.hole && !this.eels.some((q) => q !== m && (q.hole === h || q.to === h)));
    const far = list.filter((h) => gap(h, m) > 5);
    if (m.hole) m.hole.busyT = 1.5;
    m.to = pick(far.length ? far : list.length ? list : this.holes);
    m.hole = null;
    m.mode = 'nada';
    m.bobT = rand(0.2, 0.7);
    this.setUp(m, false);
  }

  setUp(m, up) {
    if (up && !m.up) {
      m.upAt = this.time;
      if (m.mode !== 'lucha') this.burst(m.x, 0.7, m.z, '#eafcff', m.k === 2 ? 10 : 4, 2.5);
    }
    if (!up && m.up) m.downAt = this.time;
    m.up = up;
  }

  moveEel(m, dt) {
    const S = m.size;
    m.t -= dt;
    if (m.mode === 'burbujas') {
      if (Math.random() < dt * (m.k === 2 ? 22 : 9)) this.drop(m.x + m.hole.dx * 0.5 + rand(-0.3, 0.3), 0.6, m.z + m.hole.dz * 0.5 + rand(-0.3, 0.3), '#ffffff', 0, rand(1.5, 3), 0);
      if (m.t > 0) return;
      if (!m.max) return this.swim(m);
      m.mode = 'fuera';
      m.t = rand(...S.out);
    }
    if (m.mode === 'fuera' || m.mode === 'dentro') {
      const out = m.mode === 'fuera';
      m.ext += ((out ? 1 : 0.12) - m.ext) * Math.min(1, (out ? 9 : 7) * dt);
      const h = m.hole;
      const s = Math.sin(this.time * 1.7 + m.sway) * 0.4 * m.ext;
      const e = Math.min(1, 10 * dt);
      m.x += (h.x + h.dx * S.neck * m.ext - h.dz * s - m.x) * e;
      m.z += (h.z + h.dz * S.neck * m.ext + h.dx * s - m.z) * e;
      m.a = turn(m.a, Math.atan2(h.dx - h.dz * s * 0.8, h.dz + h.dx * s * 0.8), 6 * dt);
      this.setUp(m, out ? m.ext > 0.55 : m.ext > 0.7);
      if (m.t > 0) return;
      if (out) {
        m.mode = 'dentro';
        m.t = rand(0.8, 1.2);
      } else if (++m.loops < m.max) {
        m.mode = 'fuera';
        m.t = rand(...S.out);
      } else if (m.k === 2 || Math.random() < 0.7) {
        m.loops = 0;
        this.swim(m);
      } else m.gone = true;
      return;
    }
    if (m.mode === 'nada' || m.mode === 'suelta') {
      const loose = m.mode === 'suelta';
      if (loose && m.t <= 0) {
        this.swim(m);
        return;
      }
      // Suelta: huye en zigzag, despacio y con la cabeza fuera.
      const goal = loose ? { x: m.x + Math.sin(m.flee) * 4, z: m.z + Math.cos(m.flee) * 4 } : { x: m.to.x + m.to.dx * S.neck, z: m.to.z + m.to.dz * S.neck };
      const to = loose ? goal : steer(this.place, m, goal, 0.55);
      const want = Math.atan2(to.x - m.x, to.z - m.z) + (loose ? Math.sin(this.time * 5 + m.sway) * 0.7 : 0);
      m.a = turn(m.a, want, 4.2 * dt);
      const v = S.speed * (loose ? 0.75 : m.up ? 0.85 : 1.25);
      m.x += Math.sin(m.a) * v * dt;
      m.z += Math.cos(m.a) * v * dt;
      const edge = room(this.place, m.x, m.z);
      keep(this.place, m, 0.35);
      if (loose) {
        if (edge < 0.45) m.flee = Math.atan2(-m.x, -m.z) + Math.sin(m.sway) * 0.6;
        return;
      }
      if ((m.bobT -= dt) <= 0) {
        this.setUp(m, !m.up);
        m.bobT = m.up ? rand(1.8, 2.6) : rand(0.5, 0.9);
      }
      if (gap(m, goal) < 0.7) {
        m.hole = m.to;
        m.to = null;
        m.loops = 0;
        m.max = m.k === 2 ? 2 : 1;
        m.mode = 'dentro';
        m.ext = 0.9;
        m.t = 0.9;
      }
      return;
    }
    if (m.mode === 'lucha') return this.fight(m, dt);
    if (m.mode === 'pega' || m.mode === 'muerde') {
      const v = m.victim;
      if (m.t > 0) return;
      this.setLoose(m, v);
      return;
    }
    if (m.mode === 'cuelga') {
      if (m.t > 0) return;
      m.mode = 'vuela';
      m.t = m.t0 = 0.75;
      m.from = { x: m.x, z: m.z };
      this.audio.whoosh();
      return;
    }
    if (m.mode === 'vuela' && m.t <= 0) {
      const b = m.owner.bucket;
      m.owner.catches.push(m.k);
      this.audio.splash();
      this.burst(b.x, 1.9, b.z, '#bdf3ff', 14, 4);
      m.gone = true;
    }
  }

  setLoose(m, v) {
    m.mode = 'suelta';
    m.t = 2.8;
    m.fight = null;
    m.flee = v ? Math.atan2(m.x - v.x, m.z - v.z) : m.a;
    if (room(this.place, m.x + Math.sin(m.flee) * 2, m.z + Math.cos(m.flee) * 2) < 0.4) m.flee += Math.PI * 0.6;
    m.hole = m.to = null;
    m.done = Math.floor(m.done / 2); // va cansada: a la siguiente le cuesta menos
    keep(this.place, m, 0.4);
    m.up = true;
    m.upAt = this.time;
  }

  // -------------------------------------------------------------------- lazo
  /** ¿Se le puede echar el lazo? (aunque ahora tenga la cabeza dentro) */
  open(m, p) {
    if (['vuela', 'cuelga', 'pega', 'muerde', 'burbujas'].includes(m.mode)) return m.mode === 'burbujas';
    return !m.holders.length || (m.k === 2 && m.holders.length < 2 && !m.holders.some((h) => h.p === p));
  }

  /** Morena a mano: antes una con la cabeza fuera que una más cerca. */
  best(p) {
    let q = null;
    for (const m of this.eels) {
      const d = gap(p, m) - (m.k === 2 ? 0.7 : 0);
      if (d > REACH || !this.open(m, p)) continue;
      const cost = d + (m.up ? 0 : 5) - m.k * 0.4;
      if (!q || cost < q.cost) q = { m, cost };
    }
    return q?.m || null;
  }

  /** Rival a la que salpicar: nunca a quien está tirando o recién fastidiada. */
  rival(p) {
    if (p.splashT > 0) return null;
    const list = this.players.filter((q) => q !== p && q.state === 'corre' && q.wetT <= 0 && gap(p, q) < 2.4);
    return list.sort((a, b) => gap(p, a) - gap(p, b))[0] || null;
  }

  lasso(p) {
    if (this.phase !== 'play' || p.state !== 'corre' || this.clock <= 0) return;
    const m = this.best(p);
    const q = !m && this.rival(p);
    if (q) return this.splash(p, q);
    p.state = 'lanza';
    p.t = THROW;
    p.target = m;
    if (m) p.face = Math.atan2(m.x - p.x, m.z - p.z);
    this.audio.whoosh();
  }

  splash(p, q) {
    const a = Math.atan2(q.x - p.x, q.z - p.z);
    p.face = a;
    p.splashT = 2;
    p.kickAt = this.time;
    q.px = Math.sin(a) * 9;
    q.pz = Math.cos(a) * 9;
    q.wetT = 2.5;
    this.audio.splash();
    for (let i = 0; i < 16; i++) this.drop(p.x + Math.sin(a) * 0.8, 0.8, p.z + Math.cos(a) * 0.8, '#d8f7ff', Math.sin(a) * rand(2, 7) + rand(-1.5, 1.5), rand(2, 5), Math.cos(a) * rand(2, 7) + rand(-1.5, 1.5));
    this.popup(q, '¡CHOF!', p.color, 0.9);
    this.tell(q, `¡${p.name} te ha salpicado!`);
    this.ctx.vibrate(q.id, 60);
  }

  /** Cae el lazo: ¿tenía la cabeza fuera? */
  noose(p) {
    const m = p.target;
    p.target = null;
    p.state = 'falla';
    p.t = 0.4;
    if (!m) {
      this.audio.move();
      return this.tell(p, 'Ahí no hay nada: acércate más');
    }
    if (m.gone || !this.open(m, p)) {
      this.popup(p, '¡Se me adelantó!', '#ffffff', 0.9);
      return this.tell(p, m.holders[0] ? `¡Esa ya la tiene ${m.holders[0].p.name}!` : '¡Esa ya no está!');
    }
    if (!m.up && this.time - (m.downAt ?? -9) > 0.15) {
      this.audio.denied();
      this.popup(p, '¡Espera a la cabeza!', '#ffffff', 1);
      return this.tell(p, 'Aún no tenía la cabeza fuera');
    }
    p.state = 'lucha';
    p.eel = m;
    p.target = null;
    m.holders.push({ p, grip: m.size.grip, tugged: true, tugs: 0 });
    this.audio.clack(1);
    this.audio.tone({ freq: 300, to: 900, dur: 0.18, type: 'triangle', vol: 0.3 });
    this.ctx.vibrate(p.id, [30, 30, 60]);
    this.burst(m.x, 0.9, m.z, '#eafcff', 14, 4);
    if (m.holders.length > 1) {
      this.popup(m, '¡ENTRE DOS!', '#ffd23f', 1.4);
      for (const h of m.holders) {
        h.grip++; // dos agarran mejor que una
        this.tell(h.p, h.p === p ? `¡Ayudas a ${m.holders[0].p.name}: 2 puntos!` : `¡${p.name} te ayuda! Agarras mejor`);
      }
      return;
    }
    if (m.lostBy && m.lostBy !== p && m.mode === 'suelta') {
      p.stats.stolen++;
      this.popup(m, `¡PA' MÍ! ERA DE ${m.lostBy.name.toUpperCase()}`, p.color, 1.3);
    }
    if (m.hole) m.hole.busyT = 1.5;
    m.mode = 'lucha';
    m.hole = m.to = null;
    m.up = true;
    m.fight = { go: false, t: 0.6, dur: 0.6, first: true };
    this.sendAll();
  }

  fight(m, dt) {
    const f = m.fight;
    const [a] = m.holders;
    // Cuanto más cansada, más cerca de quien tira.
    const near = 2.5 - 0.95 * (m.done / m.size.need) + (m.k === 2 ? 0.5 : 0);
    const ang = Math.atan2(m.x - a.p.x, m.z - a.p.z);
    const e = Math.min(1, 7 * dt);
    if (m.holders.length < 2) {
      m.x += (a.p.x + Math.sin(ang) * near - m.x) * e;
      m.z += (a.p.z + Math.cos(ang) * near - m.z) * e;
    }
    m.a = turn(m.a, ang + Math.PI, 8 * dt);
    if ((f.t -= dt) > 0) return;
    if (f.go) {
      // Verde sin un solo tirón: se afloja.
      for (const h of [...m.holders]) {
        if (h.tugged) continue;
        if (--h.grip <= 0) this.escape(m, h, 'dormida');
        else {
          this.popup(h.p, '¡Tira, que se afloja!', '#ffffff', 1);
          this.tell(h.p, 'En verde hay que TIRAR');
        }
      }
      if (m.mode !== 'lucha') return;
    }
    f.go = !f.go;
    f.first = false;
    // La grande descansa menos según se va viendo perdida.
    f.dur = f.t = f.go ? m.size.rest - (m.k === 2 ? 0.2 * (m.done / m.size.need) : 0) : rand(...m.size.fight);
    for (const h of m.holders) {
      h.tugged = false;
      this.ctx.vibrate(h.p.id, f.go ? 45 : [140, 40, 140]);
      this.sendHud(h.p);
    }
    if (f.go) this.audio.tone({ freq: 880, dur: 0.09, type: 'triangle', vol: 0.22 });
    else {
      this.audio.squirt();
      this.burst(m.x, 0.8, m.z, '#eafcff', 10, 4);
    }
  }

  tug(p) {
    if (this.phase !== 'play' || p.state !== 'lucha') return;
    const m = p.eel;
    const h = m.holders.find((q) => q.p === p);
    const f = m.fight;
    if (!h || this.time - p.tugAt < TUG_GAP) return;
    const age = f.dur - f.t;
    // Por un pelo, o con el dedo aún de correr al engancharla: ni premia ni castiga.
    if (!f.go && (f.first || age < LATE || f.t < EARLY)) return;
    p.tugAt = this.time;
    h.top = Math.max(h.top || 0, m.done); // lo cerca que llegó a tenerla
    if (!f.go) {
      p.badAt = this.time;
      m.done = Math.max(0, m.done - 1);
      this.audio.denied();
      this.ctx.vibrate(p.id, [60, 30, 60]);
      if (--h.grip <= 0) return this.escape(m, h, 'tiron');
      this.popup(p, '¡En rojo no se tira!', '#ff8a8a', 1);
      this.tell(p, 'En rojo NO: se afloja el lazo');
      return;
    }
    const gold = age < GOLD && !h.tugged;
    h.tugged = true;
    h.tugs++;
    m.done += gold ? 2 : 1;
    if (gold) p.stats.gold++;
    this.audio.boing();
    this.audio.tone({ freq: 330 + 60 * m.done, dur: 0.1, type: 'square', vol: 0.12 });
    this.burst(m.x, 0.8, m.z, '#eafcff', 8, 3.5);
    this.ctx.vibrate(p.id, 25);
    if (m.done >= m.size.need) return this.land(m);
    if (gold) this.popup(p, '¡CON MAÑA! ×2', '#ffe45c', 0.8);
    this.sendAll();
  }

  /** ¡Fuera del agua! Los puntos entran ya; lo de ir al balde es adorno. */
  land(m) {
    const [a, b] = m.holders;
    const share = b ? [3, 2] : [m.size.pts];
    m.holders.forEach((h, i) => {
      const { p } = h;
      p.score += share[i];
      p.round += share[i];
      p.state = 'bien';
      p.t = m.k === 2 ? 1.3 : 0.8;
      p.eel = null;
      p.gotAt = this.time;
      this.tell(p, `¡${m.size.name[0].toUpperCase() + m.size.name.slice(1)} al balde! +${share[i]}`);
      this.ctx.vibrate(p.id, [40, 30, 40, 30, 120]);
      this.popup({ x: p.x, z: p.z, y: 2.4 }, `${i ? '¡A MEDIAS!' : pick(GOT[m.k])} +${share[i]}`, p.color, 1.5);
      this.sendHud(p);
    });
    a.p.stats.n[m.k]++;
    m.owner = a.p;
    m.holders = [];
    m.fight = null;
    m.mode = 'cuelga';
    m.t = m.t0 = m.k === 2 ? 1.2 : 0.7;
    this.audio.splash();
    if (m.k === 2) {
      this.audio.fanfare();
      this.shake = 0.8;
    } else this.audio.item();
    this.burst(m.x, 0.8, m.z, '#eafcff', 20 + m.k * 10, 6);
  }

  escape(m, h, why) {
    const { p } = h;
    m.holders = m.holders.filter((q) => q !== h);
    p.eel = null;
    p.stats.lost++;
    m.lostBy = p;
    const alone = !m.holders.length;
    const text = why === 'tiron' ? 'Tiraste en rojo' : 'No tiraste en verde';
    this.shake = Math.max(this.shake, 0.3);
    if (m.k === 0 || why === 'dormida') {
      // Sin tirones se escurre y ya; la pequeña, además, no tiene ni media torta.
      p.state = 'falla';
      p.t = 0.5;
      this.popup(p, pick(SLIP), '#ffffff', 1);
      this.tell(p, `${text} y se escurrió`);
      this.audio.pop();
      if (alone) this.setLoose(m, p);
    } else if ((h.top || 0) < m.size.need * 0.7) {
      p.state = 'culo';
      p.t = p.t0 = 1.3;
      p.stats.slaps++;
      this.popup(p, pick(SLAP), '#ffe45c', 1.4);
      this.tell(p, `${text}: ¡coletazo!`);
      this.audio.smash();
      this.audio.splash();
      this.ctx.vibrate(p.id, [200, 60, 100]);
      if (alone) Object.assign(m, { mode: 'pega', t: 0.55, t0: 0.55, victim: p, fight: null });
    } else {
      p.state = 'pata';
      p.t = p.t0 = 1.45;
      p.stats.bites++;
      this.popup(p, pick(BITE), '#ffb0a0', 1.4);
      this.tell(p, `${text}: ¡mordisco!`);
      this.audio.munch();
      this.audio.tone({ freq: 700, to: 1100, dur: 0.35, type: 'sawtooth', vol: 0.14 });
      this.ctx.vibrate(p.id, [60, 40, 60, 40, 60, 40, 200]);
      if (alone) Object.assign(m, { mode: 'muerde', t: 1, t0: 1, victim: p, fight: null });
    }
    this.sendAll();
  }

  // ----------------------------------------------------------------- jugadoras
  movePlayer(p, dt) {
    p.t -= dt;
    p.splashT = Math.max(0, p.splashT - dt);
    p.wetT = Math.max(0, p.wetT - dt);
    const slow = { corre: 1, lanza: 0.35, falla: 0.45 }[p.state] || 0;
    if (p.t <= 0) {
      if (p.state === 'lanza') this.noose(p);
      else if (['falla', 'bien', 'culo', 'pata'].includes(p.state)) p.state = 'corre';
    }
    const m = Math.hypot(p.stick.x, p.stick.y);
    const k = m > 0.15 ? (Math.min(1, m * 1.15) / m) * SPEED * slow : 0;
    const e = Math.min(1, 10 * dt);
    p.vx += (p.stick.x * k - p.vx) * e;
    p.vz += (p.stick.y * k - p.vz) * e;
    p.x += (p.vx + p.px) * dt;
    p.z += (p.vz + p.pz) * dt;
    p.px -= p.px * Math.min(1, 5 * dt);
    p.pz -= p.pz * Math.min(1, 5 * dt);
    const v = Math.hypot(p.vx, p.vz);
    p.run += v * dt;
    if (p.state === 'lucha') p.face = turn(p.face, Math.atan2(p.eel.x - p.x, p.eel.z - p.z), 9 * dt);
    else if (p.state === 'lanza' && p.target) p.face = turn(p.face, Math.atan2(p.target.x - p.x, p.target.z - p.z), 14 * dt);
    else if (v > 0.7 && p.state !== 'falla') p.face = turn(p.face, Math.atan2(p.vx, p.vz), 11 * dt);
    // Chapoteo.
    if (v > 3 && Math.floor(p.run / 1.3) !== p.step) {
      p.step = Math.floor(p.run / 1.3);
      this.burst(p.x, 0.65, p.z, '#eafcff', 3, 2);
      this.audio.noise({ dur: 0.09, vol: 0.05, type: 'bandpass', freq: rand(700, 1200), q: 1 });
    }
    keep(this.place, p, 0.55);
  }

  bumps() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const [a, b] = [ps[i], ps[j]];
        const d = gap(a, b) || 0.01;
        if (d >= 1.15) continue;
        // Quien está tirando o quejándose no se mueve del sitio.
        const [fa, fb] = [a, b].map((q) => (['corre', 'lanza', 'falla'].includes(q.state) ? 1 : 0));
        if (!fa && !fb) continue;
        const k = (1.15 - d) / (fa + fb) / d;
        const [dx, dz] = [(a.x - b.x || 0.01) * k, (a.z - b.z) * k];
        a.x += dx * fa;
        a.z += dz * fa;
        b.x -= dx * fb;
        b.z -= dz * fb;
        for (const q of [a, b]) keep(this.place, q, 0.55);
      }
    }
  }

  // ------------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    this.shake = Math.max(0, this.shake - dt * 2);
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    for (const q of this.particles) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      q.vy -= 13 * dt;
      q.y = Math.max(0.55, q.y + q.vy * dt);
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    if ((this.hudT -= dt) <= 0) {
      this.hudT = 0.08;
      this.sendAll();
    }
  }

  tick(dt) {
    if (this.phase === 'results') return;
    if (this.phase === 'intro') {
      this.phaseT -= dt;
      const n = Math.ceil(this.phaseT);
      if (n < this.lastTick && n >= 1 && n <= 3) {
        this.lastTick = n;
        this.audio.tick();
        this.banner = { text: String(n), t: this.time };
      }
      if (this.phaseT > 0) return;
      this.phase = 'play';
      this.audio.go();
      this.banner = { text: '¡A POR ELLAS!', t: this.time, color: '#7ff0e0' };
      this.ctx.vibrate('all', 120);
      this.sendAll();
      return;
    }
    if (this.phase === 'score') {
      this.phaseT -= dt;
      if (this.phaseT > 0) return;
      if (this.roundN + 1 < PLACES.length) return this.nextRound();
      this.phase = 'results';
      this.finished = true;
      this.audio.fanfare();
      this.syncUi();
      return;
    }
    const before = Math.ceil(this.clock);
    this.clock = Math.max(0, this.clock - dt);
    if (this.clock < 5 && Math.ceil(this.clock) < before && this.clock > 0) this.audio.tick();
    if (this.clock > 0) this.director(dt);
    this.tickWave(dt);
    for (const p of this.players) {
      if (!p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      this.movePlayer(p, dt);
    }
    this.bumps();
    for (const m of this.eels) this.moveEel(m, dt);
    this.eels = this.eels.filter((m) => !m.gone);
    if (this.clock > 0) return;
    // La que esté tirando puede terminar.
    this.over += dt;
    const busy = this.eels.some((m) => m.holders.length || m.mode === 'cuelga' || m.mode === 'vuela') || this.players.some((p) => ['culo', 'pata'].includes(p.state));
    if (!busy || this.over > OVERTIME) this.endRound();
  }

  // ---------------------------------------------------------------------- IA
  think(p, dt) {
    const { ai, skill } = p;
    if (p.state === 'lucha') {
      const f = p.eel.fight;
      if (ai.f !== f || ai.go !== f.go || f.t > (ai.ft ?? 0)) {
        // Fase nueva: decide cuándo tirará y si se pasa de lista.
        const [slow, fast] = [0.75, 0.3];
        Object.assign(ai, { f, go: f.go, next: f.go ? slow + (fast - slow) * skill + rand(-0.12, 0.2) : Math.random() < 0.85 * (1 - skill) ** 1.2 ? rand(0.2, 0.6) : 9, stop: 0.1 + rand(-0.3, 0.12) * (1 - skill) });
      }
      ai.ft = f.t;
      if (f.dur - f.t > ai.next && (!f.go || f.t > ai.stop)) {
        this.tug(p);
        ai.next = f.go ? f.dur - f.t + 0.3 + rand(0, 0.35) * (1.2 - skill) : 9;
      }
      return;
    }
    if ((ai.wait -= dt) <= 0) {
      ai.wait = rand(0.25, 0.5);
      let top = 0;
      ai.eel = null;
      for (const m of this.eels) {
        if (!this.open(m, p)) continue;
        const d = gap(p, m);
        const rivals = this.players.filter((q) => q !== p && q.ai.eel === m && gap(q, m) < d).length;
        const v = ((m.size.pts + 1.5) / (d + 3)) * (rivals ? 0.45 : 1) * (m.mode === 'suelta' ? 1.3 : 1) * rand(0.8, 1.2);
        if (v > top) [top, ai.eel] = [v, m];
      }
      ai.roam = { x: rand(-0.6, 0.6) * this.place.rx, z: rand(-0.5, 0.5) * this.place.rz };
    }
    const m = ai.eel && !ai.eel.gone && this.open(ai.eel, p) ? ai.eel : null;
    const goal = m || ai.roam || p;
    const d = gap(p, goal);
    const stop = m ? 1.9 : 0.6;
    const to = steer(this.place, p, goal, 0.6);
    const l = gap(p, to) || 1;
    const k = d > stop ? 0.72 + 0.28 * skill : 0;
    p.stick = { x: ((to.x - p.x) / l) * k, y: ((to.z - p.z) / l) * k };
    if (!m || d > REACH - 0.3 || p.state !== 'corre') return void (ai.aim = null);
    if (!m.up) {
      ai.aim = null;
      if (Math.random() < dt * 0.9 * (1 - skill)) this.lasso(p); // se precipita
      return;
    }
    ai.aim ??= this.time + 0.18 + rand(0, 0.7) * (1.1 - skill);
    if (this.time >= ai.aim) {
      ai.aim = null;
      this.lasso(p);
    }
  }

  // ----------------------------------------------------------------- efectos
  drop(x, y, z, color, vx, vy, vz) {
    if (this.particles.length > 230) return;
    const life = rand(0.35, 0.8);
    this.particles.push({ x, y, z, vx, vy, vz, life, max: life, color, size: rand(0.07, 0.2) });
  }

  burst(x, y, z, color, n, v) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const s = rand(0.15, 0.7) * v;
      this.drop(x, y, z, color, Math.cos(a) * s, rand(0.8, 1.6) * Math.sqrt(v) * 1.6, Math.sin(a) * s);
    }
  }

  popup(at, text, color, t = 1.1) {
    this.popups = this.popups.filter((q) => q.at !== at);
    this.popups.push({ at, text, color, t, t0: t });
  }

  tell(p, text) {
    p.last = [p.last[0] + 1, text];
    this.sendHud(p);
  }

  sendAll() {
    for (const p of this.players) this.sendHud(p);
  }

  /** Qué toca hacer ahora mismo (lo enseñan igual la tele y el móvil). */
  hint(p) {
    if (this.phase !== 'play') return 'espera';
    if (p.state === 'lucha') return p.eel.fight.go ? 'tira' : 'aguanta';
    if (p.state === 'culo' || p.state === 'pata' || p.state === 'bien') return p.state;
    if (this.clock <= 0) return 'espera';
    const m = this.best(p);
    if (m) return m.up ? 'ya' : 'quieta';
    return this.rival(p) ? 'salpica' : 'corre';
  }

  sendHud(p) {
    if (p.isBot) return;
    const st = this.hint(p);
    const data = { st, pts: p.score, ev: p.last[0], msg: p.last[1] };
    if (p.state === 'lucha') {
      const { fight: f, size, done, holders } = p.eel;
      Object.assign(data, { val: size.pts, n: done, de: size.need, ag: holders.find((h) => h.p === p)?.grip ?? 0, dur: Math.round(f.dur * 1000) });
    }
    const json = JSON.stringify(data);
    if (this.hudSent.get(p.id) === json) return;
    this.hudSent.set(p.id, json);
    this.ctx.hud(p.id, data);
  }

  // ------------------------------------------------------------------ dibujo
  render(g, w, h) {
    if (!this.renderer && !this.loading) {
      this.loading = true; // el 3D va aparte: así la lógica se simula en Node
      import('./render.js')
        .then((m) => {
          if (!this.destroyed) this.renderer = new m.Renderer(this, this.ctx.canvas);
        })
        .catch((err) => {
          console.error(err);
          this.failed = true;
        });
    }
    if (!this.renderer) {
      g.fillStyle = '#0d3a4a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Esperando a que baje la marea… 🌊', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
    if (this.phase === 'results') drawPodium(g, w, h, '🪢 ¡BALDES LLENOS! 🪢', this.ranking(), (p) => `${p.score} puntos · ${p.stats.n[0]} pequeñas · ${p.stats.n[1]} medianas · ${p.stats.n[2]} grandes`);
  }
}
