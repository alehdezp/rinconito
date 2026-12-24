// ¡TROMPAZO! — peonzas de combate con bestia dentro.
//
// - Lanzamiento: se tira de la cuerda justo en el «¡YA!». Cuanto más clavado, más giro.
// - El GIRO es la vida: baja solo y con cada golpe. Pierde quien se para o sale por un hueco.
// - Un botón: mantenerlo clava la peonza (aguanta más y carga) y soltarlo embiste.
//   Si se clava justo cuando llega el golpe, lo devuelve.
// - El PODER sube pegando, aguantando y corriendo por el raíl. Lleno, sale la bestia.
// - Si otra suelta la suya durante la presentación, hay duelo: gana quien más toca.
// - Quien queda fuera tira papas arrugadas desde la grada hasta que acaba el asalto.
import { TAU, clamp, rand, pick, drawPodium } from '../common.js';
import { BEASTS, LISTS, TIPS } from './looks.js';

const STEP = 1 / 120;
const PICK_T = 25;
export const INTRO = [8.5, 3.2];
export const LAUNCH = 3.6; // cuenta atrás del lanzamiento
const LATE = 0.9; // s después del «¡YA!» en los que aún se puede tirar
export const CINE = 1.5; // presentación de la bestia: también es el margen para retarla
export const DUEL = 3.2;
const END_T = 4.6;
export const ROUNDS = 3;

export const RIM = 9.6; // radio del muro
export const RAIL = 8.5;
export const R = 0.98; // radio de una peonza
export const SEGS = 40; // trozos del muro
const CRUMBLE = 26; // s hasta que el muro empieza a caerse
const PARRY = 0.24;
const HOLD_MAX = 1.5;
export const PAPA_T = 0.7;
export const PAPA_R = 1.7;

const num = (v) => clamp(Number(v) || 0, -1, 1);
const memory = new Map(); // lo que eligió cada quien, para la revancha
/** Altura del suelo del estadio: un cuenco. */
export const bowl = (r) => 0.024 * Math.min(r, 10) ** 2;

export default class Trompos {
  static BEASTS = BEASTS;
  static TIPS = TIPS;

  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.map((p, i) => ({
      ...p,
      i,
      skill: rand(0.35, 0.8), // solo para la IA
      look: memory.get(p.id) || { beast: (p.slot ?? i) % BEASTS.length, tip: i % TIPS.length },
      ready: false,
      stick: { x: 0, y: 0 },
      score: 0,
      stats: { kos: 0, beasts: 0, parries: 0, wins: 0 },
      last: [0, ''],
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      spin: 100,
      power: 0,
      out: false,
      angle: rand(0, TAU),
    }));
    this.time = 0;
    this.acc = 0;
    this.phase = 'pick';
    this.phaseT = PICK_T;
    this.roundN = -1;
    this.popups = [];
    this.fx = []; // sucesos que el dibujo convierte en chispas, ondas…
    this.beasts = [];
    this.papas = [];
    this.flames = [];
    this.shake = 0;
    this.keys = {};
    this.hudSent = new Map();
    this.hudT = 0;
    this.walls = Array(SEGS).fill(0);
    this.renderer = null;
  }

  // ------------------------------------------------------------------- flujo
  start() {
    this.audio.music('menu');
    this.syncUi();
  }

  destroy() {
    this.audio.stopMusic();
    this.destroyed = true;
    this.renderer?.dispose();
  }

  get alive() {
    return this.players.filter((p) => !p.out);
  }

  choose(p, k, d) {
    const list = Object.hasOwn(LISTS, k) && LISTS[k];
    if (!list || p.ready || this.phase !== 'pick') return;
    p.look = { ...p.look, [k]: (p.look[k] + (d < 0 ? -1 : 1) + list.length) % list.length };
    p.lookAt = this.time;
    this.audio.move();
  }

  tickPick(dt) {
    this.phaseT -= dt;
    const people = this.players.filter((p) => p.keyboard || (!p.isBot && this.ctx.isConnected(p.id)));
    if (this.phaseT > 1 && people.length && people.every((p) => p.ready)) this.phaseT = 1;
    if (!people.length && this.phaseT > 4) this.phaseT = 4;
    if (this.phaseT > 0) return;
    for (const p of this.players) if (!p.isBot) memory.set(p.id, p.look);
    this.audio.music('trompos');
    this.nextRound();
  }

  nextRound() {
    this.roundN++;
    this.phase = 'intro';
    this.phaseT = INTRO[Math.min(1, this.roundN)];
    this.clock = 0;
    this.beasts = [];
    this.papas = [];
    this.flames = [];
    this.cine = this.duel = null;
    this.gone = 0;
    // Tres huecos repartidos: por ahí es por donde se sale volando.
    const off = Math.floor(rand(0, SEGS));
    this.walls = Array.from({ length: SEGS }, (_, i) => {
      const k = (i + off) % SEGS;
      return k % 13 < 3 && k < 39 ? -1 : 0; // -1 hueco · 0 entero · >0 cayéndose (s)
    });
    const n = this.players.length;
    this.players.forEach((p, i) => {
      const a = (i / n) * TAU + Math.PI / 4;
      p.tip = TIPS[p.look.tip];
      p.beast = BEASTS[p.look.beast];
      Object.assign(p, { a0: a, x: Math.cos(a) * 6.2, z: Math.sin(a) * 6.2, vx: 0, vz: 0, spin: 100, power: 0, out: false, place: 0, pts: 0, holdT: -1, cool: 0, dashT: 0, dashK: 0, stun: 0, rail: 0, railT: 0, railCool: 0, bitten: null, hitBy: null, hitAt: -9, flash: 0, parryT: 0, pull: null, launched: false, fallT: 0, aim: { x: 0, z: 0 }, papaT: 0, duelN: 0, fullAt: 0, ai: { t: 0, x: 0, y: 0, want: rand(0.8, 3), hold: 0, pull: (1 - p.skill) * rand(-0.55, 0.6) } });
    });
    this.lastTick = 4;
    this.syncUi();
  }

  syncUi() {
    this.hudSent.clear();
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'results') {
        const place = this.ranking().indexOf(p) + 1;
        const { kos, beasts, parries } = p.stats;
        this.ctx.ui(p.id, { layout: 'results', place, title: place === 1 ? '¡Maestro del trompo! 🏆' : place === 2 ? '¡Por un pelo!' : 'A darle más cuerda…', text: `${p.score} puntos · ${kos} fuera · ${beasts} ${beasts === 1 ? 'bestia' : 'bestias'} · ${parries} devueltos` });
      } else if (this.phase === 'pick') {
        this.ctx.ui(p.id, { layout: 'custom', name: 'cabras', key: 'elegir-trompo', title: 'Monta tu trompo', rows: [['beast', 'Bestia'], ['tip', 'Punta']], hint: '' });
      } else this.ctx.ui(p.id, { layout: 'custom', name: 'trompos', key: `t${this.roundN}`, beast: p.beast.name, icon: p.beast.icon, glow: p.beast.glow });
    }
  }

  ranking() {
    return [...this.players].sort((a, b) => b.score - a.score || b.stats.wins - a.stats.wins || b.stats.kos - a.stats.kos);
  }

  playersChanged() {}

  // ---------------------------------------------------------------- entradas
  input(id, d) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !d) return;
    if ('x' in d) p.stick = { x: num(d.x), y: num(d.y) };
    if (d.b === 'pick') this.choose(p, String(d.k), Number(d.d) || 1);
    else if (this.phase === 'pick') {
      if (d.b === 'random' && !p.ready) {
        p.look = { beast: Math.floor(rand(0, BEASTS.length)), tip: Math.floor(rand(0, TIPS.length)) };
        this.audio.item();
      } else if (d.b === 'ready') {
        p.ready = !p.ready;
        this.audio[p.ready ? 'select' : 'move']();
      }
    } else if (d.b === 'tira') this.launch(p);
    else if (d.b === 'clava') p.out ? d.down && this.papa(p) : d.down ? this.plant(p) : this.release(p);
    else if (d.b === 'bestia') this.summon(p);
    else if (d.b === 'toca') this.mash(p);
  }

  // Teclado (jugador 1): flechas o WASD, espacio (cuerda, clavar, tocar) y E (bestia).
  key(e, down) {
    const k = { arrowleft: 'a', arrowright: 'd', arrowup: 'w', arrowdown: 's' }[e.key.toLowerCase()] || e.key.toLowerCase();
    if (!'wasde '.includes(k)) return;
    e.preventDefault?.();
    if (down && e.repeat) return;
    const p = this.players[0];
    if (down) p.keyboard = true;
    if (this.phase === 'pick') {
      if (!down) return;
      if (k === ' ') p.ready = !p.ready;
      else if (k !== 'e') this.choose(p, 'ad'.includes(k) ? 'beast' : 'tip', 'dw'.includes(k) ? 1 : -1);
      return;
    }
    this.keys[k] = down;
    const [x, y] = [(this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0), (this.keys.s ? 1 : 0) - (this.keys.w ? 1 : 0)];
    const m = Math.hypot(x, y) || 1;
    p.stick = { x: x / m, y: y / m };
    if (k === ' ') {
      if (down && this.phase === 'launch') this.launch(p);
      else if (down && this.duel) this.mash(p);
      else this.input(p.id, { b: 'clava', down });
    } else if (k === 'e' && down) this.summon(p);
  }

  tell(p, text) {
    p.last = [p.last[0] + 1, text];
  }

  popup(p, text, color = '#fff', size = 1) {
    this.popups.push({ text, color, size, x: p.x, y: bowl(Math.hypot(p.x, p.z)) + 2.2, z: p.z, t: 1.1, t0: 1.1 });
  }

  // ------------------------------------------------------------- lanzamiento
  /** Tirón de la cuerda: cuenta lo cerca que quede del «¡YA!». */
  launch(p) {
    if (this.phase !== 'launch' || p.pull != null || this.phaseT > 1.1) return;
    p.pull = -this.phaseT; // s antes (−) o después (+)
    const off = Math.abs(p.pull);
    const [spin, power, text, color] = off < 0.13 ? [100, 30, '¡PERFECTO!', '#ffe45c'] : off < 0.32 ? [95, 14, '¡BUENA!', '#7dff9a'] : [87, 0, p.pull < 0 ? 'Pronto…' : 'Tarde…', '#ffffff'];
    p.spin = spin;
    p.power = power;
    this.popup(p, text, color, 1.1);
    this.tell(p, text);
    if (off < 0.13) this.audio.item();
    this.audio.noise({ dur: 0.22, vol: 0.4, type: 'bandpass', freq: 700, to: 3200, q: 2 });
    this.ctx.vibrate(p.id, 60);
  }

  drop() {
    for (const p of this.players) {
      if (p.pull == null) Object.assign(p, { spin: 80, power: 0 });
      const s = p.pull != null && Math.abs(p.pull) < 0.32 ? 6 : 4;
      // Caen girando hacia un lado, no todas al centro.
      p.vx = -Math.sin(p.a0) * s - Math.cos(p.a0) * 1.5;
      p.vz = Math.cos(p.a0) * s - Math.sin(p.a0) * 1.5;
      this.fx.push({ k: 'golpe', x: p.x, z: p.z, s: 0.8, c: p.color });
    }
    this.phase = 'play';
    this.clock = 0;
    this.shake = 0.5;
    this.audio.crash();
  }

  // --------------------------------------------------------------- el botón
  plant(p) {
    if (this.phase !== 'play' || p.out || p.cool > 0 || p.holdT >= 0 || p.bitten || p.stun > 0) return;
    p.holdT = 0;
    p.rail = 0;
    this.audio.charge(0.3);
  }

  release(p) {
    if (p.holdT < 0) return;
    const k = clamp((p.holdT - 0.08) / 0.75, 0, 1);
    p.holdT = -1;
    p.cool = 0.45;
    if (this.phase !== 'play' || p.out || this.cine || this.duel) return;
    let { x, y } = p.stick;
    let m = Math.hypot(x, y);
    if (m < 0.25) {
      // Sin apuntar, hacia el rival más cercano.
      const q = this.nearest(p);
      if (q) [x, y] = [q.x - p.x, q.z - p.z];
      m = Math.hypot(x, y) || 1;
    }
    const s = (5 + 7.5 * k) * p.tip.acc;
    p.vx = p.vx * 0.35 + (x / m) * s;
    p.vz = p.vz * 0.35 + (y / m) * s;
    p.dashT = 0.5;
    p.dashK = k;
    p.railCool = Math.max(p.railCool, 0.5);
    this.audio.dash(0.4 + k * 0.6);
    this.fx.push({ k: 'embiste', x: p.x, z: p.z, c: p.color, s: k });
  }

  nearest(p, from = p) {
    let best = null;
    let d = 1e9;
    for (const q of this.players) {
      if (q === p || q.out) continue;
      const e = Math.hypot(q.x - from.x, q.z - from.z);
      if (e < d) [best, d] = [q, e];
    }
    return best;
  }

  charge(p, n) {
    const was = p.power;
    p.power = clamp(p.power + n, 0, 100);
    if (was < 100 && p.power >= 100) {
      p.fullAt = this.clock;
      this.popup(p, `${p.beast.icon} ¡BESTIA LISTA!`, p.beast.glow, 1.1);
      this.tell(p, '¡Suelta la bestia!');
      this.audio.item();
      this.ctx.vibrate(p.id, [60, 40, 120]);
    }
  }

  // ----------------------------------------------------------------- bestias
  summon(p) {
    if (this.phase !== 'play' || p.out || p.power < 100 || this.duel || p.bitten) return;
    if (this.cine) {
      if (this.cine.p === p || this.cine.t < 0.12) return;
      return this.startDuel(this.cine.p, p);
    }
    if (this.beasts.length) return;
    p.power = 0;
    p.stats.beasts++;
    p.holdT = -1;
    this.cine = { p, t: CINE };
    this.roar(p);
    // La IA con la bestia lista puede recoger el reto.
    for (const q of this.players) q.ai.dare = this.isAi(q) && q.power >= 100 && Math.random() < 0.45 ? rand(0.3, 0.9) : 0;
  }

  roar(p) {
    const f = { dragon: 90, morena: 130, guirre: 320, cabra: 180 }[p.beast.id];
    this.audio.tone({ freq: f, to: f * 2.6, dur: 0.55, type: 'sawtooth', vol: 0.4 });
    this.audio.tone({ freq: f * 1.5, to: f * 0.6, dur: 0.8, type: 'square', vol: 0.18, delay: 0.35 });
    this.audio.noise({ dur: 1, vol: 0.4, type: 'lowpass', freq: 300, to: 2400 });
    if (p.beast.id === 'cabra') this.audio.bleat();
    this.ctx.vibrate(p.id, [80, 40, 200]);
  }

  startDuel(a, b) {
    b.power = 0;
    b.stats.beasts++;
    this.cine = null;
    this.duel = { a, b, t: DUEL, k: 0 };
    a.duelN = b.duelN = 0;
    a.duelAt = b.duelAt = -9;
    this.roar(b);
    for (const p of [a, b]) {
      p.holdT = -1;
      this.tell(p, '¡DUELO! ¡Toca, toca, toca!');
      this.ctx.vibrate(p.id, [100, 50, 100]);
    }
  }

  mash(p) {
    const d = this.duel;
    if (!d || d.t > DUEL - 0.5 || (p !== d.a && p !== d.b) || this.time - p.duelAt < 0.05) return;
    p.duelAt = this.time;
    p.duelN++;
    this.audio.tone({ freq: 180 + p.duelN * 14, dur: 0.05, type: 'square', vol: 0.1 });
  }

  endDuel() {
    const { a, b } = this.duel;
    const w = a.duelN === b.duelN ? pick([a, b]) : a.duelN > b.duelN ? a : b;
    const l = w === a ? b : a;
    this.duel = null;
    l.spin -= 12;
    l.stun = 0.9;
    l.hitBy = w;
    l.hitAt = this.time;
    this.popup(l, '¡BESTIA VENCIDA!', '#ff8a94');
    this.tell(l, 'Te ganaron el duelo');
    this.tell(w, '¡Duelo ganado!');
    this.audio.explode();
    this.shake = 1;
    this.fx.push({ k: 'onda', x: 0, z: 0, s: 9, c: w.beast.glow });
    this.unleash(w, 1.25);
  }

  unleash(p, k = 1) {
    this.beasts.push({ p, id: p.beast.id, k, t: 0, n: 0, x: p.x, z: p.z, a: Math.atan2(p.vz, p.vx), hits: new Map() });
    this.popup(p, p.beast.move, p.beast.glow, 1.3);
  }

  /** Golpe de bestia. Clavarse lo reduce; clavarse a tiempo casi lo anula. */
  smite(b, q, dx, dz, push, dmg) {
    const m = Math.hypot(dx, dz) || 1;
    let k = b.k;
    if (this.parrying(q)) {
      k *= 0.15;
      q.stats.parries++;
      this.popup(q, '¡AGUANTÓ!', '#8fe9ff');
      this.charge(q, 25);
      this.audio.clack(1);
    } else if (q.holdT >= 0) k *= 0.45;
    q.vx += (dx / m) * push * k;
    q.vz += (dz / m) * push * k;
    q.spin -= (dmg * k) / q.tip.def;
    q.rail = 0;
    q.railCool = 0.8;
    q.flash = 0.35;
    q.hitBy = b.p;
    q.hitAt = this.time;
    this.shake = Math.max(this.shake, 0.6);
    this.ctx.vibrate(q.id, 120);
  }

  tickBeast(b, dt) {
    b.t += dt;
    const foes = this.players.filter((q) => q !== b.p && !q.out);
    if (b.id === 'dragon') {
      // Dos pasadas: marca la línea, la recorre volando y la deja ardiendo.
      const T = 1.55;
      const n = Math.floor(b.t / T);
      if (n >= 2) return false;
      const t = b.t - n * T;
      if (b.n === n) {
        b.n++;
        const from = n ? { x: b.x, z: b.z } : { x: b.p.x, z: b.p.z };
        const q = this.nearest(b.p, from);
        b.a = q ? Math.atan2(q.z + q.vz * 0.3 - from.z, q.x + q.vx * 0.3 - from.x) : b.a;
        b.line = { x: from.x - Math.cos(b.a) * 3, z: from.z - Math.sin(b.a) * 3, a: b.a };
        b.hits.clear();
        b.blown = false;
      }
      const go = clamp((t - 0.6) / 0.8, 0, 1); // 0,6 s de aviso
      b.len = go * 20;
      b.x = b.line.x + Math.cos(b.a) * b.len;
      b.z = b.line.z + Math.sin(b.a) * b.len;
      if (go > 0 && !b.blown) {
        b.blown = true;
        this.audio.noise({ dur: 0.9, vol: 0.6, type: 'lowpass', freq: 500, to: 3000 });
        this.audio.tone({ freq: 70, to: 200, dur: 0.6, type: 'sawtooth', vol: 0.35 });
      }
      if (go > 0 && go < 1 && Math.hypot(b.x, b.z) < RIM) {
        const f = this.flames.at(-1);
        if (!f || Math.hypot(f.x - b.x, f.z - b.z) > 0.9) this.flames.push({ x: b.x, z: b.z, t: 1.5, p: b.p });
      }
      for (const q of foes) {
        const u = (q.x - b.line.x) * Math.cos(b.a) + (q.z - b.line.z) * Math.sin(b.a);
        const side = -(q.x - b.line.x) * Math.sin(b.a) + (q.z - b.line.z) * Math.cos(b.a);
        if (b.hits.has(q) || go <= 0 || Math.abs(side) > 1.9 || u > b.len || u < b.len - 3) continue;
        b.hits.set(q, 1);
        this.smite(b, q, Math.cos(b.a) - Math.sin(b.a) * Math.sign(side) * 0.5, Math.sin(b.a) + Math.cos(b.a) * Math.sign(side) * 0.5, 11, 15);
        this.popup(q, '¡QUEMAO!', '#ff9a3f');
      }
      return true;
    }
    if (b.id === 'morena') {
      if (b.prey) {
        // La tiene en la boca: la zarandea y la escupe hacia fuera.
        const q = b.prey;
        b.biteT -= dt;
        q.x = b.x + Math.cos(b.a) * 0.9 + Math.sin(this.time * 45) * 0.25;
        q.z = b.z + Math.sin(b.a) * 0.9;
        q.vx = q.vz = 0;
        if (b.biteT <= 0) {
          q.bitten = b.prey = null;
          const r = Math.hypot(q.x, q.z) || 1;
          this.smite(b, q, q.x / r, q.z / r, 12, 13);
          this.audio.splat();
          b.n++;
        }
        return true;
      }
      if (b.t > 4.2 || b.n >= 2) return false;
      if (b.t < 0.5) return true;
      const q = foes.filter((o) => !b.hits.has(o)).sort((o, u) => Math.hypot(o.x - b.x, o.z - b.z) - Math.hypot(u.x - b.x, u.z - b.z))[0];
      if (!q) return false;
      const want = Math.atan2(q.z - b.z, q.x - b.x);
      const da = want - b.a;
      b.a += clamp(da - Math.round(da / TAU) * TAU, -4.2 * dt, 4.2 * dt);
      const s = 8.6;
      b.x += Math.cos(b.a) * s * dt;
      b.z += Math.sin(b.a) * s * dt;
      const r = Math.hypot(b.x, b.z);
      if (r > RIM - 0.6) (b.x *= (RIM - 0.6) / r), (b.z *= (RIM - 0.6) / r);
      if (Math.hypot(q.x - b.x, q.z - b.z) < 1.5) {
        b.hits.set(q, 1);
        this.audio.munch();
        if (this.parrying(q)) {
          this.smite(b, q, q.x - b.x, q.z - b.z, 6, 6);
          b.n++;
        } else {
          b.prey = q;
          b.biteT = 0.5;
          q.bitten = b;
          q.holdT = -1;
          q.rail = 0;
          this.popup(q, '¡ÑAM!', '#ffe45c', 1.3);
        }
      }
      return true;
    }
    if (b.id === 'guirre') {
      if (b.t > 3) return false;
      b.x = b.p.x;
      b.z = b.p.z;
      if (b.t < 0.4) return true;
      if (!b.blown) {
        b.blown = true;
        this.audio.noise({ dur: 2.6, vol: 0.55, type: 'bandpass', freq: 400, to: 1800, q: 0.8 });
      }
      for (const q of foes) {
        const r = Math.hypot(q.x, q.z) || 1;
        const k = b.k * (q.holdT >= 0 ? 0.3 : 1);
        q.rail = 0;
        q.railCool = 0.3;
        q.vx += ((q.x / r) * 9.5 - (q.z / r) * 12) * k * dt;
        q.vz += ((q.z / r) * 9.5 + (q.x / r) * 12) * k * dt;
        q.spin -= 4.2 * k * dt;
        q.hitBy = b.p;
        q.hitAt = this.time;
      }
      return true;
    }
    // Cabra: tres pisotones con la sombra marcada.
    const T = 0.95;
    const n = Math.floor(b.t / T);
    const t = b.t - n * T;
    if (n < 3 && b.n === n) {
      b.n++;
      const q = this.nearest(b.p, b);
      b.from = { x: b.x, z: b.z };
      b.to = q ? { x: clamp(q.x + q.vx * 0.35, -7.5, 7.5), z: clamp(q.z + q.vz * 0.35, -7.5, 7.5) } : { x: 0, z: 0 };
      b.stomped = false;
    }
    if (n >= 3) return b.t < 3 * T + 0.5;
    const k = clamp(t / 0.75, 0, 1);
    b.x = b.from.x + (b.to.x - b.from.x) * k;
    b.z = b.from.z + (b.to.z - b.from.z) * k;
    b.h = Math.sin(k * Math.PI) * 5;
    if (k >= 1 && !b.stomped) {
      b.stomped = true;
      this.audio.smash();
      this.shake = 1;
      this.fx.push({ k: 'onda', x: b.x, z: b.z, s: 4.6, c: b.p.beast.glow });
      for (const q of foes) {
        const d = Math.hypot(q.x - b.x, q.z - b.z);
        if (d > 4.4) continue;
        const f = 1 - d / 7;
        this.smite(b, q, q.x - b.x + 0.01, q.z - b.z, 12 * f, 13 * f);
      }
    }
    return true;
  }

  // ------------------------------------------------------------------- papas
  papa(p) {
    if (this.phase !== 'play' || p.papaT > 0 || this.cine || this.duel) return;
    p.papaT = 2.4;
    this.papas.push({ p, x: p.aim.x, z: p.aim.z, t: PAPA_T });
    this.audio.whoosh();
  }

  landPapa(o) {
    this.audio.splat();
    this.fx.push({ k: 'papa', x: o.x, z: o.z, c: '#d9a860' });
    for (const q of this.alive) {
      const [dx, dz] = [q.x - o.x, q.z - o.z];
      const d = Math.hypot(dx, dz) || 1;
      if (d > PAPA_R + R) continue;
      const k = q.holdT >= 0 ? 0.3 : 1;
      q.vx += (dx / d) * 5 * k;
      q.vz += (dz / d) * 5 * k;
      q.spin -= 2.5 * k;
      q.hitBy = o.p;
      q.hitAt = this.time;
      this.popup(q, '¡PAPAZO!', '#ffd08a', 0.8);
    }
  }

  // -------------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    this.shake = Math.max(0, this.shake - dt * 2.4);
    for (const q of this.popups) (q.t -= dt), (q.y += dt * 1.1);
    this.popups = this.popups.filter((q) => q.t > 0);
    if (this.fx.length > 80) this.fx.splice(0, this.fx.length - 80); // sin dibujo nadie los recoge
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.06;
      for (const p of this.players) this.sendHud(p);
    }
  }

  isAi(p) {
    return !p.keyboard && (p.isBot || !this.ctx.isConnected(p.id));
  }

  parrying(p) {
    return p.holdT >= 0 && p.holdT < PARRY;
  }

  tick(dt) {
    if (this.phase === 'results') return;
    if (this.phase === 'pick') return this.tickPick(dt);
    if (this.phase === 'intro') {
      this.phaseT -= dt;
      if (this.phaseT > 0) return;
      this.phase = 'launch';
      this.phaseT = LAUNCH;
      this.lastTick = 4;
      return;
    }
    if (this.phase === 'launch') {
      const was = this.phaseT;
      this.phaseT -= dt;
      const n = Math.ceil(this.phaseT);
      if (n < this.lastTick && n >= 1 && n <= 3) {
        this.lastTick = n;
        this.audio.tick();
      }
      if (was > 0 && this.phaseT <= 0) this.audio.go();
      for (const p of this.players) if (this.isAi(p) && p.pull == null && -this.phaseT >= p.ai.pull) this.launch(p);
      if (this.phaseT <= -LATE || (this.phaseT < -0.35 && this.players.every((p) => p.pull != null))) this.drop();
      return;
    }
    if (this.phase === 'end') {
      this.phaseT -= dt;
      for (const p of this.players) if (!p.out) this.move(p, dt);
      if (this.phaseT > 0) return;
      if (this.roundN + 1 < ROUNDS) return this.nextRound();
      this.phase = 'results';
      this.finished = true;
      this.audio.fanfare();
      this.syncUi();
      return;
    }
    // Con la bestia en escena el combate se para.
    if (this.cine) {
      this.cine.t -= dt;
      const q = this.players.find((o) => o.ai.dare && CINE - this.cine.t > o.ai.dare && !o.out && o !== this.cine.p);
      if (q) {
        q.ai.dare = 0;
        this.summon(q);
      } else if (this.cine.t <= 0) {
        const { p } = this.cine;
        this.cine = null;
        this.unleash(p);
      }
      return;
    }
    if (this.duel) {
      const d = this.duel;
      d.t -= dt;
      for (const p of [d.a, d.b]) if (this.isAi(p) && Math.random() < dt * (4.5 + p.skill * 4)) this.mash(p);
      d.k += (clamp((d.a.duelN - d.b.duelN) / 9, -1, 1) - d.k) * Math.min(1, dt * 8);
      if (d.t <= 0) this.endDuel();
      return;
    }

    this.clock += dt;
    this.tickWalls(dt);
    for (const p of this.players) {
      if (this.isAi(p)) this.think(p, dt);
      if (p.out) {
        p.fallT += dt;
        if (p.fallT < 1.2) (p.x += p.vx * dt), (p.z += p.vz * dt);
        p.papaT = Math.max(0, p.papaT - dt);
        p.aim.x = clamp(p.aim.x + p.stick.x * 11 * dt, -8.5, 8.5);
        p.aim.z = clamp(p.aim.z + p.stick.y * 11 * dt, -8.5, 8.5);
      } else this.move(p, dt);
    }
    this.collide();
    this.beasts = this.beasts.filter((b) => {
      const on = this.tickBeast(b, dt);
      if (!on && b.prey) b.prey.bitten = null;
      return on;
    });
    for (const f of this.flames) {
      f.t -= dt;
      for (const q of this.alive) if (q !== f.p && Math.hypot(q.x - f.x, q.z - f.z) < 1.1) q.spin -= 3 * dt;
    }
    this.flames = this.flames.filter((f) => f.t > 0);
    for (const o of this.papas) if ((o.t -= dt) <= 0) this.landPapa(o);
    this.papas = this.papas.filter((o) => o.t > 0);
    for (const p of this.alive) if (p.spin <= 0 && !p.bitten) this.knockOut(p, 'parada');
    if (this.alive.length <= 1) this.endRound();
  }

  /** Pasado un rato el muro se va cayendo y ya se sale por cualquier lado. */
  tickWalls(dt) {
    for (let i = 0; i < SEGS; i++) if (this.walls[i] > 0) this.walls[i] = Math.max(0.001, this.walls[i] + dt);
    const n = Math.floor((this.clock - CRUMBLE) / 0.7);
    if (n <= this.gone) return;
    if (!this.gone) {
      this.audio.crumble();
      this.alert = this.time;
    }
    this.gone = n;
    const left = this.walls.map((w, i) => (w === 0 ? i : -1)).filter((i) => i >= 0);
    if (!left.length) return;
    // Empieza por el borde de los huecos: se van abriendo.
    const edge = left.filter((i) => this.walls[(i + 1) % SEGS] || this.walls[(i + SEGS - 1) % SEGS]);
    this.walls[pick(edge.length ? edge : left)] = 0.001;
    this.audio.crumble();
  }

  open(x, z) {
    const i = Math.floor((((Math.atan2(z, x) / TAU) % 1) + 1) * SEGS) % SEGS;
    return this.walls[i] !== 0;
  }

  move(p, dt) {
    if (p.bitten) return;
    for (const k of ['cool', 'dashT', 'stun', 'railCool', 'flash', 'parryT']) p[k] = Math.max(0, p[k] - dt);
    const low = p.spin < 30;
    const late = this.clock > 38 ? 2.2 : 1; // al final todo el mundo se queda sin cuerda
    if (this.phase === 'play') {
      p.spin = Math.min(100, p.spin - 1.05 * p.tip.keep * late * dt);
      this.charge(p, 1.6 * dt);
    }
    p.angle += (8 + p.spin * 0.32) * dt;
    const r = Math.hypot(p.x, p.z) || 0.001;
    const [ux, uz] = [p.x / r, p.z / r];
    let drag = 1.15;
    if (p.holdT >= 0) {
      p.holdT += dt;
      drag = 5.5;
      p.spin -= 1.5 * dt;
      if (p.holdT > HOLD_MAX) this.release(p);
    } else if (p.stun <= 0) {
      const a = 17 * p.tip.acc * (low ? 0.72 : 1) * (p.dashT > 0 ? 0.35 : 1);
      p.vx += p.stick.x * a * dt;
      p.vz += p.stick.y * a * dt;
    }
    if (p.dashT > 0) drag = 0.35;
    // El cuenco tira hacia el centro y el giro las desvía un poco de lado.
    const pull = 0.62 * r;
    p.vx -= (ux * pull + p.vz * 0.35) * dt;
    p.vz -= (uz * pull - p.vx * 0.35) * dt;
    p.vx *= 1 - drag * dt;
    p.vz *= 1 - drag * dt;

    // Raíl: si se entra de lado engancha, acelera y carga poder.
    let vr = p.vx * ux + p.vz * uz;
    let vt = -p.vx * uz + p.vz * ux;
    const inward = p.stick.x * ux + p.stick.y * uz < -0.55;
    if (!p.rail && p.railCool <= 0 && p.holdT < 0 && !inward && Math.abs(r - RAIL) < 0.55 && Math.abs(vt) > 3.2 && Math.abs(vt) > Math.abs(vr) * 1.1) {
      p.rail = Math.sign(vt);
      p.railT = 0;
      this.audio.whoosh();
    }
    if (p.rail) {
      p.railT += dt;
      vt += clamp(p.rail * 13.5 - vt, -22 * dt, 22 * dt);
      vr = (RAIL - r) * 9;
      p.vx = ux * vr - uz * vt;
      p.vz = uz * vr + ux * vt;
      this.charge(p, 11 * dt);
      if (inward || p.railT > 2.8) {
        // Sale disparada hacia dentro con toda la carrerilla.
        p.rail = 0;
        p.railCool = 1.4;
        p.dashT = 0.4;
        p.dashK = 0.6;
        p.vx -= ux * 6;
        p.vz -= uz * 6;
      }
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;

    const r2 = Math.hypot(p.x, p.z);
    if (r2 > RIM - R * 0.5) {
      const out = (p.vx * p.x + p.vz * p.z) / r2;
      if (out <= 0) return;
      if (this.open(p.x, p.z)) {
        if (this.phase !== 'play' || out < 6) {
          // Llega sin fuerza: el borde la devuelve.
          p.vx -= (p.x / r2) * out * 1.4;
          p.vz -= (p.z / r2) * out * 1.4;
        } else if (r2 > RIM + 0.3) this.knockOut(p, 'fuera');
        return;
      }
      p.vx -= (p.x / r2) * out * 1.75;
      p.vz -= (p.z / r2) * out * 1.75;
      const k = (RIM - R * 0.5) / r2;
      p.x *= k;
      p.z *= k;
      if (out > 4 && this.phase === 'play') {
        p.spin -= out * 0.12;
        this.audio.clack(clamp(out / 14, 0.2, 1));
        this.fx.push({ k: 'golpe', x: p.x, z: p.z, s: clamp(out / 16, 0.2, 0.8), c: '#ffffff' });
      }
    }
  }

  collide() {
    const list = this.alive.filter((p) => !p.bitten);
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        let [nx, nz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(nx, nz) || 0.001;
        if (d > R * 2) continue;
        nx /= d;
        nz /= d;
        const push = (R * 2 - d) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const va = a.vx * nx + a.vz * nz; // lo que cada una va contra la otra
        const vb = -(b.vx * nx + b.vz * nz);
        if (va + vb <= 0.3) continue;
        this.clash(a, b, nx, nz, Math.max(0, va), Math.max(0, vb));
      }
  }

  /** Choque. Quien llega con más velocidad pega más y recibe menos. */
  clash(a, b, nx, nz, va, vb) {
    const force = (p, v) => (v + (p.dashT > 0 ? 3 + 4 * p.dashK : 0)) * p.tip.atk * (p.spin < 30 ? 0.8 : 1);
    const hit = clamp(va + vb, 0, 22);
    const [fa, fb] = [force(a, va), force(b, vb)];
    const one = (p, q, f, sx, sz) => {
      // q pega a p, y p sale hacia (sx, sz)
      const parry = this.parrying(p) && f > 3;
      const planted = p.holdT >= 0;
      const guard = parry ? 0.1 : planted ? 0.5 : 1;
      const v = p.vx * sx + p.vz * sz;
      const kick = ((2.6 + f * 0.54) * guard * (p.spin < 30 ? 1.25 : 1)) / p.tip.mass;
      p.vx += (kick - v) * sx;
      p.vz += (kick - v) * sz;
      const dmg = ((0.4 + f * 0.24) * guard) / p.tip.def;
      p.spin -= dmg;
      if (dmg > 1.5) p.flash = 0.25;
      p.rail = 0;
      p.railCool = Math.max(p.railCool, 0.6);
      p.hitBy = q;
      p.hitAt = this.time;
      this.charge(p, dmg * 0.8 * (planted ? 2 : 1));
      this.charge(q, dmg * 1.3);
      if (!parry) return;
      p.stats.parries++;
      p.cool = 0;
      this.charge(p, 16);
      this.popup(p, '¡DEVUELTO!', '#8fe9ff', 1.1);
      this.tell(p, '¡Golpe devuelto!');
      this.audio.boing();
      q.vx -= sx * (7 + f * 0.7);
      q.vz -= sz * (7 + f * 0.7);
      q.spin -= 3 + f * 0.2;
      q.dashT = 0;
      q.stun = 0.35;
      this.fx.push({ k: 'onda', x: p.x, z: p.z, s: 2.6, c: '#8fe9ff' });
    };
    one(b, a, fa, nx, nz);
    one(a, b, fb, -nx, -nz);
    const s = clamp((hit + (a.dashT > 0 || b.dashT > 0 ? 5 : 0)) / 20, 0.15, 1);
    this.fx.push({ k: 'golpe', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, s, c: '#ffe9a0' });
    this.audio.clack(s);
    if (s > 0.5) {
      this.audio.crash();
      this.shake = Math.max(this.shake, s * 0.7);
    }
    for (const p of [a, b]) this.ctx.vibrate(p.id, Math.round(20 + s * 60));
  }

  // ------------------------------------------------------ fuera y puntuación
  knockOut(p, how) {
    p.out = true;
    p.how = how;
    p.outAt = this.clock;
    p.fallT = 0;
    p.spin = Math.max(0, p.spin);
    p.holdT = -1;
    p.rail = 0;
    p.place = this.alive.length + 1;
    p.stick = { x: 0, y: 0 };
    p.aim = { x: 0, z: 0 };
    p.papaT = 1.5;
    const by = this.time - p.hitAt < 4 && p.hitBy && p.hitBy !== p ? p.hitBy : null;
    if (by) {
      by.stats.kos++;
      by.kos = (by.kos || 0) + 1;
      by.score++;
      by.pts++;
      this.popup(by, '¡FUERA! +1', by.color, 1.2);
    }
    this.news = { t: this.time, text: how === 'fuera' ? `¡${p.name} SALE VOLANDO!` : `¡${p.name} SE QUEDÓ SIN CUERDA!`, sub: by ? `Por culpa de ${by.name}` : '', color: p.color };
    this.tell(p, how === 'fuera' ? '¡Fuera del estadio!' : 'Te quedaste sin cuerda');
    this.fx.push({ k: how === 'fuera' ? 'fuera' : 'papa', x: p.x, z: p.z, c: p.color });
    how === 'fuera' ? this.audio.explode() : this.audio.crumble();
    this.shake = Math.max(this.shake, 0.9);
    this.ctx.vibrate(p.id, [200, 60, 200]);
  }

  endRound() {
    const last = this.roundN === ROUNDS - 1;
    const w = this.alive[0];
    if (w) {
      w.place = 1;
      w.stats.wins++;
    }
    for (const p of this.players) {
      const n = Math.max(0, 4 - p.place) * (last ? 2 : 1);
      p.pts += n;
      p.score += n;
      p.holdT = -1;
      p.stick = { x: 0, y: 0 };
      this.tell(p, p.place === 1 ? '¡Asalto ganado!' : `${p.place}º en este asalto`);
    }
    this.winner = w || this.players.find((p) => p.place === 1);
    this.phase = 'end';
    this.phaseT = END_T;
    this.beasts = [];
    this.papas = [];
    this.audio.win();
  }

  // ---------------------------------------------------------------------- IA
  think(p, dt) {
    const ai = p.ai;
    ai.t -= dt;
    if (p.out) {
      if (ai.t <= 0) {
        ai.t = rand(0.15, 0.4);
        const q = pick(this.alive);
        p.stick = q ? { x: clamp((q.x + q.vx * 0.5 - p.aim.x) * 0.5, -1, 1), y: clamp((q.z + q.vz * 0.5 - p.aim.z) * 0.5, -1, 1) } : { x: 0, y: 0 };
        if (q && Math.hypot(q.x - p.aim.x, q.z - p.aim.z) < 2.5 && Math.random() < 0.35) this.papa(p);
      }
      return;
    }
    const foe = this.nearest(p);
    if (!foe) return;
    const d = Math.hypot(foe.x - p.x, foe.z - p.z);
    if (p.holdT >= 0) {
      ai.hold -= dt;
      p.stick = { x: (foe.x + foe.vx * 0.15 - p.x) / d, y: (foe.z + foe.vz * 0.15 - p.z) / d };
      if (ai.hold <= 0) this.release(p);
      return;
    }
    if (p.power >= 100 && this.clock - p.fullAt > ai.want && !this.beasts.length) {
      ai.want = rand(0.5, 3.5);
      this.summon(p);
      return;
    }
    if (ai.t > 0) return;
    ai.t = rand(0.1, 0.26) * (1.5 - p.skill * 0.7);
    // ¿Me viene un golpe? Con maña, se clava justo a tiempo.
    const close = ((foe.vx - p.vx) * (p.x - foe.x) + (foe.vz - p.vz) * (p.z - foe.z)) / d;
    const stomp = this.beasts.some((b) => b.p !== p && (b.id === 'guirre' || (b.id === 'cabra' && b.to && Math.hypot(b.to.x - p.x, b.to.z - p.z) < 3.5)));
    if ((stomp && Math.random() < p.skill * 0.4) || (foe.dashT > 0 && close > 6 && d / close < 0.35 && Math.random() < p.skill * 0.55)) {
      this.plant(p);
      ai.hold = rand(0.25, 0.7);
      return;
    }
    const r = Math.hypot(p.x, p.z);
    if (r > 7.6 && !p.rail && this.open(p.x, p.z)) {
      p.stick = { x: -p.x / r, y: -p.z / r };
      return;
    }
    if (d < 5.5 && p.cool <= 0 && Math.random() < 0.12 + p.skill * 0.2) {
      this.plant(p);
      ai.hold = rand(0.2, 0.9);
      return;
    }
    if (p.rail) return;
    if (p.power < 80 && Math.random() < 0.3) ai.rail = this.clock + 1.3;
    if (ai.rail > this.clock) {
      // Rodea por fuera para coger el raíl.
      const s = Math.sign(-p.vx * p.z + p.vz * p.x) || 1;
      const o = clamp((RAIL - r) * 0.5, -0.6, 1);
      p.stick = { x: num((p.x / r) * o - (p.z / r) * s), y: num((p.z / r) * o + (p.x / r) * s) };
      return;
    }
    const e = (1 - p.skill) * 0.8;
    p.stick = { x: num((foe.x - p.x) / d + rand(-e, e)), y: num((foe.z - p.z) / d + rand(-e, e)) };
  }

  // -------------------------------------------------------------------- mando
  hint(p) {
    if (this.phase === 'launch') return p.pull == null ? 'lanza' : 'lanzada';
    if (this.phase !== 'play') return 'espera';
    if (p.out) return 'fuera';
    if (this.duel) return p === this.duel.a || p === this.duel.b ? 'duelo' : 'mira';
    if (this.cine) return this.cine.p === p ? 'mia' : p.power >= 100 ? 'reta' : 'mira';
    return 'corre';
  }

  sendHud(p) {
    if (p.isBot) return;
    let data;
    if (this.phase === 'pick') {
      const [b, t] = [BEASTS[p.look.beast], TIPS[p.look.tip]];
      data = { beast: [b.icon, b.name], tip: [t.icon, t.name], ready: p.ready, left: Math.max(0, Math.ceil(this.phaseT)) };
    } else if (this.phase === 'results') return;
    else {
      data = { st: this.hint(p), giro: Math.ceil(clamp(p.spin, 0, 100) / 2) * 2, pod: Math.floor(p.power / 2) * 2, pts: p.score, ev: p.last[0], msg: p.last[1] };
      if (this.phase === 'launch') data.go = Math.round(this.phaseT * 1000);
      if (p.out) data.papa = p.papaT <= 0;
      if (this.duel) data.duel = Math.round((p === this.duel.a ? this.duel.k : -this.duel.k) * 50 + 50);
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
      g.fillStyle = '#1a1030';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Dándole cuerda al trompo… 🌪️', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
    if (this.phase === 'results') drawPodium(g, w, h, '🌪️ ¡TROMPAZO! 🌪️', this.ranking(), (p) => `${p.score} puntos · ${p.stats.wins} ${p.stats.wins === 1 ? 'asalto' : 'asaltos'} · ${p.stats.kos} fuera`);
  }
}
