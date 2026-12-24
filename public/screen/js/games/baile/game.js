// ¡AL BAILE DE MAGOS! — carrera a la romería vistiéndose por el camino.
//
// - Deslizar: a los lados cambia de carril, arriba salta y abajo se agacha.
// - En los tendederos hay una prenda por carril y solo una vale para el baile.
//   Lo último que se coge es lo que se lleva: se puede estropear y arreglar.
// - El tanganazo (ron) da un acelerón, pero sube la tajada: con dos se va de
//   lado y con tres seguidos se cae redonda.
// - La parranda corta la calle: cuatro pasos de baile y a seguir.
// - En la puerta, el segurita mira prenda por prenda. Gana la primera que ENTRA.
import { TAU, clamp, pick, rand, drawPodium } from '../common.js';
import { GOOD, SEXES, SLOTS, face, fault, icon } from './ropa.js';
import { END, HAZE, KINDS, LANE, axis, buildRoute, inLane, makeRack, neediest, rise } from './route.js';

const STEP = 1 / 120;
const PICK_T = 25;
export const INTRO = 11.6; // la puerta, instrucciones y 3, 2, 1
export const DOOR_SHOT = 3.6; // de eso, lo que se ve la puerta con el segurita
export const SPEED = 11.6; // m/s
const JUMP_T = 0.66;
const DUCK_T = 0.62;
const GRACE = 0.11; // s que se perdonan tras tocar un estorbo, por la red
const RUM = { boost: 2.3, fast: 1.5, fade: 0.115, max: 3 };
export const TIPSY = 1.15; // desde aquí se va de lado
const KO = 2.3; // y aquí se cae redonda
export const STEP_T = 1.5; // s para cada paso de baile
const LAST_CALL = 30; // s que aguanta la puerta abierta desde que alguien entra
const LIMIT = 150;
export const LOOK_T = 0.5; // se planta delante del segurita
export const EACH_T = 0.85; // lo que tarda con cada prenda
export const STAMP = 0.55; // cuándo da el veredicto de cada una
const NO_T = 2.6;
const YES_T = 1.5;
export const WALK_T = 1.1;
export const PARTY_T = 11;
const GESTURES = 'idab';
const HIC = ['¡HIP!', '¡OTRO PA’ LA SED!', '¡ARRIBA, ABAJO, AL CENTRO…!', '¡QUÉ RICO, MI NIÑA!', '¡FUEGOOO!'];
const OLE = ['¡OLÉ!', '¡ESO ES!', '¡AY, QUÉ ARTE!', '¡DALE!'];

const memory = new Map(); // lo que eligió cada una, para la revancha
const LISTS = { sex: 2, look: 4 };

export default class Baile {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.map((p, i) => ({
      ...p,
      i,
      look: memory.get(p.id) || { sex: i % 2, look: (i * 2 + Math.floor(rand(0, 4))) % 4 },
      chosen: memory.has(p.id),
      ready: false,
      keyboard: false,
      last: [0, ''],
    }));
    this.time = 0;
    this.acc = 0;
    this.particles = [];
    this.popups = [];
    this.hudSent = new Map();
    this.hudT = 0;
    this.renderer = null;
    this.phase = 'pick';
    this.phaseT = PICK_T;
    this.newRace();
  }

  start() {
    this.audio.music('menu');
    this.syncUi();
  }

  destroy() {
    this.audio.stopMusic();
    this.destroyed = true;
    this.renderer?.dispose();
  }

  humans() {
    return this.players.filter((p) => !p.isBot || p.keyboard);
  }

  sex(p) {
    return SEXES[p.look.sex].id;
  }

  // ------------------------------------------------------------------ elegir
  choose(p, k, d) {
    if (!Object.hasOwn(LISTS, k) || p.ready) return;
    const n = LISTS[k];
    p.look = { ...p.look, [k]: (p.look[k] + (d < 0 ? -1 : 1) + n) % n };
    p.chosen = true;
    this.audio.move();
  }

  surprise(p) {
    if (p.ready) return;
    p.look = { sex: Math.floor(rand(0, 2)), look: Math.floor(rand(0, 4)) };
    p.chosen = true;
    this.audio.item();
  }

  tickPick(dt) {
    this.phaseT -= dt;
    const people = this.humans().filter((p) => p.keyboard || this.ctx.isConnected(p.id));
    if (this.phaseT > 1.2 && people.length && people.every((p) => p.ready)) this.phaseT = 1.2;
    if (!people.length && this.phaseT > 5) this.phaseT = 5;
    if (this.phaseT > 0) return;
    for (const p of this.players) {
      if (!p.chosen) this.surprise(Object.assign(p, { ready: false }));
      if (!p.isBot) memory.set(p.id, p.look);
    }
    this.startRace();
  }

  // ------------------------------------------------------------------- flujo
  newRace() {
    this.route = buildRoute();
    this.clock = 0;
    this.closing = null;
    this.endIn = null;
    this.entered = 0;
    this.particles = [];
    this.popups = [];
    const n = this.players.length;
    for (const p of this.players) {
      const lane = n === 1 ? 0 : clamp(p.i - 1, -1, 1);
      Object.assign(p, {
        state: 'corre', // corre · baile · puerta · camina · llora · dentro · tarde
        s: p.i === 3 ? -1.7 : 0,
        v: 0,
        lane,
        x: lane, // en carriles
        sway: 0,
        jumpT: 0,
        duckT: 0,
        stun: 0,
        safe: 0,
        flat: 0, // espachurrada por la guagua
        floor: 0, // redonda en el suelo
        boost: 0,
        fast: 1,
        drinkT: 0,
        taj: 0,
        rum: 1,
        wear: { head: null, top: null, legs: null, feet: null },
        tried: {},
        racks: new Map(),
        next: 0,
        due: null, // golpe pendiente: aún se puede esquivar
        dance: null,
        t: 0,
        place: 0,
        time: 0,
        verdict: null,
        check: -1,
        blink: {},
        stats: { rum: 0, hits: 0, steps: 0, clean: 0 },
        ai: { wait: 0, plan: new Map(), skill: rand(0.72, 0.95), greed: rand(0.2, 0.7) },
      });
    }
  }

  startRace() {
    this.newRace();
    this.phase = 'intro';
    this.phaseT = INTRO;
    this.lastTick = 4;
    this.audio.music('race');
    this.syncUi();
  }

  /** Las que han entrado, por tiempo; luego por ropa buena; luego por lo lejos que llegaron. */
  ranking() {
    const top = (p) => (p.place ? 2 : p.verdict ? 1 : 0);
    return [...this.players].sort((a, b) => top(b) - top(a) || (a.place && a.place - b.place) || (top(a) ? this.good(b) - this.good(a) || a.time - b.time : b.s - a.s));
  }

  /** Quién va delante ahora mismo en la calle. */
  order() {
    const out = (p) => (p.verdict === 'no' ? 1 : 0);
    return [...this.players].sort((a, b) => out(a) - out(b) || (a.place || 9) - (b.place || 9) || b.s - a.s || (a.time || 999) - (b.time || 999));
  }

  good(p) {
    return SLOTS.filter((k) => p.wear[k] === GOOD).length;
  }

  finish() {
    this.phase = 'fiesta';
    this.phaseT = PARTY_T;
    for (const p of this.players) if (!['dentro', 'llora'].includes(p.state)) Object.assign(p, { state: p.verdict === 'si' ? 'dentro' : 'llora', t: 0 });
    this.audio.music('isa');
    this.audio.fanfare();
    this.syncUi();
  }

  syncUi() {
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'pick') this.ctx.ui(p.id, { layout: 'custom', name: 'cabras', key: 'elegir-baile', title: '¿Quién va al baile?', rows: [['sex', 'Vas de'], ['look', 'Cara']], hint: '' });
      else if (this.phase === 'results') {
        const place = this.ranking().indexOf(p) + 1;
        const title = p.place ? ['¡La reina del baile! 👑', '¡Dentro y bailando! 💃', '¡Entraste por los pelos!', '¡La última, pero dentro!'][p.place - 1] : place === 1 ? 'La menos desastrosa 🏆' : p.verdict ? 'Llorando en la esquina 😭' : 'Se cerró la puerta 🚪';
        this.ctx.ui(p.id, { layout: 'results', place, title, text: this.summary(p) });
      } else this.ctx.ui(p.id, { layout: 'custom', name: 'baile', key: 'carrera', sex: this.sex(p) });
    }
    this.hudSent.clear();
  }

  summary(p) {
    const how = p.place ? `Entró en ${p.time.toFixed(1).replace('.', ',')} s` : p.verdict ? `Ropa buena: ${this.good(p)} de 4` : `Se quedó a ${Math.max(1, Math.round(END - p.s))} m`;
    return `${how} · ${p.stats.rum} ${p.stats.rum === 1 ? 'tanganazo' : 'tanganazos'} · ${p.stats.hits} ${p.stats.hits === 1 ? 'tropezón' : 'tropezones'}`;
  }

  // ---------------------------------------------------------------- entradas
  input(id, d) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !d) return;
    if (this.phase === 'pick') {
      if (d.b === 'pick') this.choose(p, String(d.k), Number(d.d) || 1);
      else if (d.b === 'random') this.surprise(p);
      else if (d.b === 'ready') {
        p.ready = !p.ready;
        this.audio[p.ready ? 'select' : 'move']();
      }
      return;
    }
    if (d.b === 'gesto' && typeof d.d === 'string' && d.d.length === 1 && GESTURES.includes(d.d)) this.gesture(p, d.d);
    else if (d.b === 'ron') this.drink(p);
  }

  // Teclado (jugadora 1): flechas o WASD, y espacio para el tanganazo.
  key(e, down) {
    const k = { ArrowLeft: 'a', ArrowRight: 'd', ArrowUp: 'w', ArrowDown: 's' }[e.key] || e.key.toLowerCase();
    if (!['a', 'd', 'w', 's', ' '].includes(k)) return;
    e.preventDefault?.();
    if (!down || e.repeat) return;
    const p = this.players[0];
    p.keyboard = true;
    if (this.phase === 'pick') {
      const move = { a: ['sex', -1], d: ['sex', 1], w: ['look', 1], s: ['look', -1] }[k];
      if (move) this.choose(p, ...move);
      else p.ready = !p.ready;
    } else if (k === ' ') this.drink(p);
    else this.gesture(p, { a: 'i', d: 'd', w: 'a', s: 'b' }[k]);
  }

  playersChanged() {}

  gesture(p, d) {
    if (this.phase !== 'play') return;
    if (p.state === 'baile') return this.danceStep(p, d);
    // Tras tropezar o caerse se puede ir cambiando de carril: nunca se queda clavada.
    if (p.state !== 'corre' || p.floor > 0) return;
    if (d === 'i' || d === 'd') {
      const to = clamp(p.lane + (d === 'i' ? -1 : 1), -1, 1);
      if (to === p.lane) return;
      p.lane = to;
      this.audio.move();
    } else if (d === 'a') {
      if (p.jumpT > 0.12) return;
      p.jumpT = JUMP_T;
      p.duckT = 0;
      this.audio.boing();
    } else {
      p.jumpT = Math.min(p.jumpT, 0.08); // en el aire, baja de golpe
      p.duckT = DUCK_T;
      this.audio.whoosh();
    }
    // Llegó un pelín tarde, pero vale.
    if (p.due && this.dodges(p, p.due.t)) p.due = null;
  }

  // -------------------------------------------------------------- tanganazos
  drink(p) {
    if (this.phase !== 'play' || p.state !== 'corre' || p.floor > 0 || p.drinkT > 0.35) return;
    if (!p.rum) {
      this.tell(p, 'No te queda ron: coge chupitos 🥃');
      return;
    }
    p.rum--;
    p.stats.rum++;
    p.taj += 1;
    p.drinkT = 0.75;
    this.audio.noise?.({ dur: 0.16, vol: 0.2, type: 'bandpass', freq: 500, to: 1500, q: 4 });
    this.ctx.vibrate(p.id, [20, 30, 60]);
    if (p.taj >= KO) {
      p.floor = 2;
      p.boost = 0;
      p.v = 3;
      p.stats.hits++;
      p.jumpT = p.duckT = 0;
      p.taj = 1.7;
      this.audio.crash();
      this.popup(p, '¡REDONDA!', '#ff7ac0', 1.9);
      this.tell(p, '¡Tres seguidos no, mi niña!');
      this.burst(p, '#ffd9a0', 16, 4);
      return;
    }
    p.boost = RUM.boost;
    p.fast = RUM.fast;
    p.stun = 0;
    this.audio.dash(1);
    this.popup(p, p.taj >= TIPSY ? '¡UY, QUE ME VOY PA’L LAO!' : pick(HIC), '#ffc312', 1.1);
    if (p.taj >= TIPSY) this.tell(p, 'Vas de lado: espera antes del siguiente');
  }

  // ------------------------------------------------------------------- baile
  danceStep(p, d) {
    const q = p.dance;
    if (!q || q.lock > 0 || q.i >= q.steps.length) {
      if (q && q.lock > 0) q.queued = d;
      return;
    }
    const ok = q.steps[q.i] === d;
    // Si no se mueve en dos pasos seguidos, la parranda la deja pasar.
    q.idle = d ? 0 : (q.idle || 0) + 1;
    q.marks[q.i] = ok;
    q.pose = d;
    q.poseT = 0;
    q.i = q.idle > 1 ? q.steps.length : q.i + 1;
    q.t = STEP_T;
    q.lock = ok ? 0.26 : d ? 0.6 : 0.3;
    p.stats.steps += ok ? 1 : 0;
    if (ok) {
      const n = 60 + [0, 4, 7, 12][q.i - 1];
      for (const [k, dt] of [[0, 0], [4, 0.02], [7, 0.04]]) this.audio.tone?.({ freq: 440 * 2 ** ((n + k - 69) / 12), dur: 0.2, type: 'triangle', vol: 0.2, delay: dt });
      this.popup(p, pick(OLE), '#7dff9a', 0.6);
      this.burst(p, p.color, 6, 3);
      this.ctx.vibrate(p.id, 25);
    } else {
      this.audio.denied();
      this.popup(p, '¡PISOTÓN!', '#ff7a8a', 0.8);
      this.ctx.vibrate(p.id, [60, 40, 60]);
    }
    this.sendHud(p);
  }

  tickDance(p, dt) {
    const q = p.dance;
    q.poseT += dt;
    q.lock = Math.max(0, q.lock - dt);
    if (q.i >= q.steps.length) {
      if (q.lock > 0) return;
      const n = q.marks.filter(Boolean).length;
      p.state = 'corre';
      p.dance = null;
      p.safe = 0.8;
      p.v = SPEED * (n === 4 ? 1.2 : 0.5);
      if (n === 4) {
        p.boost = 2.2;
        p.fast = 1.45;
        p.stats.clean++;
        this.audio.item();
        this.popup(p, '¡BORDADO! ¡A VOLAR!', '#ffe45c', 1.3);
      } else {
        this.audio.pop();
        this.popup(p, n > 1 ? '¡PASA, PASA!' : '¡ANDA, TIRA!', '#ffffff', 1);
      }
      return;
    }
    if (q.lock <= 0 && q.queued) {
      const d = q.queued;
      q.queued = null;
      return this.danceStep(p, d);
    }
    if (q.lock <= 0 && (q.t -= dt) <= 0) this.danceStep(p, '');
  }

  // ----------------------------------------------------------------- estorbos
  rackOf(p, e) {
    if (e.rack) return e.rack;
    if (!p.racks.has(e.i)) {
      if (e.s - p.s > 90) return null;
      p.racks.set(e.i, makeRack(neediest(p.wear, p.tried), e));
    }
    return p.racks.get(e.i);
  }

  /** ¿Pasa sin darse? */
  dodges(p, t) {
    const k = KINDS[t.kind];
    if (p.lane !== t.lane) return true; // en cuanto se aparta, se perdona
    if (k.jump && p.jumpT > 0.07) return true;
    return !!k.duck && p.duckT > 0.03;
  }

  /** De lado por la tajada, puede rozar el carril de al lado. */
  touches(p, t) {
    return Math.abs(p.x + p.sway - t.lane) < 0.5 || p.lane === t.lane;
  }

  cross(p, e) {
    if (e.type === 'baile') {
      p.state = 'baile';
      p.s = e.s;
      p.v = 0;
      p.boost = 0;
      p.jumpT = p.duckT = 0;
      p.dance = { steps: e.steps, i: 0, t: STEP_T + 0.5, lock: 0.35, marks: [], pose: '', poseT: 9, queued: null };
      this.audio.select();
      this.tell(p, '¡A bailar! Sigue las flechas');
      this.ctx.vibrate(p.id, [40, 40, 40]);
    } else if (e.type === 'ron') {
      if (p.lane !== e.lane) return;
      p.rum = Math.min(RUM.max, p.rum + 1);
      p.blink.rum = this.time;
      this.audio.item();
      this.popup(p, '¡UN CHUPITO!', '#ffc312', 0.9);
    } else if (e.type === 'ropa') {
      const rack = this.rackOf(p, e);
      const id = inLane(rack, p.lane);
      if (id) this.dress(p, rack.slot, id);
    } else {
      const t = e.list.find((q) => this.touches(p, q));
      if (!t || p.safe > 0 || p.floor > 0) return;
      const k = KINDS[t.kind];
      if (k.gift) {
        if (p.lane !== t.lane) return; // solo si va por su carril
        this.popup(p, k.say, '#ff9ad5', 1.6);
        this.dress(p, ...k.gift, true);
        // El siguiente tendedero trae justo lo que le acaban de estropear.
        for (const i of [...p.racks.keys()]) if (this.route[i].s - p.s > 14) p.racks.delete(i);
      } else if (p.lane !== t.lane) {
        // Iba de lado: solo un roce.
        this.hit(p, t, 0.4);
      } else if (!this.dodges(p, t)) p.due = { t, left: GRACE };
    }
  }

  dress(p, slot, id, forced) {
    const same = p.wear[slot] === id;
    p.wear[slot] = id;
    p.tried[slot] = (p.tried[slot] || 0) + 1;
    p.blink[slot] = this.time;
    const ok = id === GOOD;
    this.burst(p, ok ? '#7dff9a' : '#ff5a6e', 12, 4);
    this.audio[ok ? 'win' : 'denied']();
    this.ctx.vibrate(p.id, ok ? 30 : [70, 40, 70]);
    if (!forced) this.popup(p, ok ? (this.good(p) === 4 ? '¡VAS PERFECTA!' : same ? '¡BIEN PUESTA!' : '¡ESA SÍ!') : '¡ESA NO!', ok ? '#7dff9a' : '#ff7a8a', 1);
    this.tell(p, ok ? (this.good(p) === 4 ? '¡Lista para el baile! No cojas nada malo' : '¡Esa sí es de baile!') : `Con ${fault(slot, id, this.sex(p))} no entras: ¡cámbiatela!`);
  }

  hit(p, t, k = 1) {
    p.due = null;
    p.stun = 0.85 * k;
    p.safe = 1.3;
    p.boost = 0;
    p.v = k < 1 ? SPEED * 0.6 : 1.5;
    p.jumpT = p.duckT = 0;
    p.stats.hits++;
    if (t.kind === 'guagua' && k === 1) p.flat = 1.25;
    this.audio[t.kind === 'guagua' || t.kind === 'carro' ? 'crash' : t.kind === 'cabra' ? 'bleat' : 'smash']();
    this.audio.bump(k);
    this.popup(p, k < 1 ? '¡UY, DE REFILÓN!' : KINDS[t.kind].say, '#ffffff', 1.3);
    this.burst(p, { papas: '#c99a5b', caja: '#d9a55a', barril: '#a8683a' }[t.kind] || '#e8dcc4', 14, 5);
    this.ctx.vibrate(p.id, [100, 40, 100]);
  }

  // -------------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    for (const q of this.particles) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      q.vy -= 12 * dt;
      q.y += q.vy * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    if ((this.hudT -= dt) <= 0) {
      this.hudT = 0.1;
      for (const p of this.players) this.sendHud(p);
    }
  }

  tick(dt) {
    if (this.phase === 'results') return;
    if (this.phase === 'pick') return this.tickPick(dt);
    this.phaseT -= dt;
    if (this.phase === 'intro') {
      const n = Math.ceil(this.phaseT);
      if (n < this.lastTick && n >= 1 && n <= 3) {
        this.lastTick = n;
        this.audio.tick();
        this.banner = { text: String(n), t: this.time };
      }
      if (this.phaseT > 0) return;
      this.phase = 'play';
      this.audio.go();
      this.banner = { text: '¡AL BAILE!', t: this.time, color: '#ffe45c' };
      this.ctx.vibrate('all', 120);
      return;
    }
    for (const p of this.players) p.t += dt;
    if (this.phase === 'fiesta') {
      if (this.phaseT > 0) return;
      this.phase = 'results';
      this.finished = true;
      this.audio.fanfare();
      this.syncUi();
      return;
    }
    this.clock += dt;
    const lead = Math.max(...this.players.map((p) => p.s));
    for (const p of this.players) {
      if (!p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      if (p.state === 'corre') this.run(p, dt, lead);
      else if (p.state === 'baile') this.tickDance(p, dt);
      else if (p.state === 'puerta') this.tickDoor(p);
      else if (p.state === 'camina' && p.t > WALK_T) {
        p.state = p.verdict === 'si' ? 'dentro' : 'llora';
        p.t = 0;
      }
    }
    if (this.closing != null) {
      const before = Math.ceil(this.closing);
      this.closing -= dt;
      if (this.closing < 6 && this.closing > 0 && Math.ceil(this.closing) < before) this.audio.tick();
    }
    // Se cierra la puerta: quien ya está con el segurita termina su revisión.
    if ((this.closing != null && this.closing <= 0) || this.clock > LIMIT) {
      for (const p of this.players) {
        if (p.state !== 'corre' && p.state !== 'baile') continue;
        Object.assign(p, { state: 'tarde', t: 0, dance: null });
        this.popup(p, '¡CERRARON LA PUERTA!', '#ff7a8a', 2);
        this.audio.denied();
      }
    }
    if (this.endIn == null && this.players.every((p) => ['llora', 'dentro', 'tarde'].includes(p.state))) this.endIn = 3.2;
    if (this.endIn != null && (this.endIn -= dt) <= 0) this.finish();
  }

  run(p, dt, lead) {
    for (const k of ['jumpT', 'duckT', 'stun', 'safe', 'flat', 'boost', 'drinkT', 'floor']) p[k] = Math.max(0, p[k] - dt);
    p.taj = Math.max(0, p.taj - RUM.fade * dt);
    // Nada de quedarse descolgada: a quien va muy atrás le sopla el alisio.
    const wind = 1 + clamp((lead - p.s - 15) / 500, 0, 0.07);
    const want = p.floor > 0 || p.flat > 0.3 ? 0 : p.stun > 0 ? 3 : SPEED * wind * (p.boost > 0 ? p.fast : 1);
    p.v += (want - p.v) * Math.min(1, dt * (want > p.v ? 4.5 : 6));
    // Con dos tanganazos la calle se mueve sola.
    const drunk = clamp((p.taj - TIPSY) / 0.8, 0, 1);
    p.sway = Math.sin(this.time * 2.7 + p.i * 2) * 0.62 * drunk;
    const dx = p.lane - p.x;
    p.x += Math.sign(dx) * Math.min(Math.abs(dx), dt * (7 + 3 * Math.abs(dx)));
    p.s += p.v * dt;
    if (p.due && (p.due.left -= dt) <= 0) this.hit(p, p.due.t);
    while (p.next < this.route.length && this.route[p.next].s <= p.s && p.state === 'corre') this.cross(p, this.route[p.next++]);
    if (p.s < END) return;
    Object.assign(p, { state: 'puerta', s: END, v: 0, t: 0, check: -1, time: this.clock, jumpT: 0, duckT: 0, boost: 0, due: null, sway: 0 });
    this.audio.bump(0.6);
    this.tell(p, '¡Quieta! Revisión de ropa');
  }

  /** El segurita: prenda por prenda y, a la primera mala, a la calle. */
  tickDoor(p) {
    const k = p.t - LOOK_T;
    const i = Math.floor((k - STAMP) / EACH_T);
    if (!p.verdict) {
      if (k < STAMP || i <= p.check || i > 3) return;
      p.check = i;
      const slot = SLOTS[i];
      if (p.wear[slot] !== GOOD) {
        p.verdict = 'no';
        p.t = 0;
        this.audio.crash();
        this.audio.denied();
        this.ctx.vibrate(p.id, [200, 80, 300]);
        this.tell(p, `Tienes ${fault(slot, p.wear[slot], this.sex(p))}. ¡NO ENTRAS!`);
      } else {
        this.audio.clack(1);
        this.audio.select();
        this.ctx.vibrate(p.id, 30);
        if (i === 3) {
          p.verdict = 'si';
          p.t = 0;
          p.place = ++this.entered;
          p.time = this.clock;
          this.tell(p, '¡Pa’ dentro, guapa!');
          this.audio.fanfare();
          for (const c of ['#ffffff', '#1f7fd0', '#ffd400', p.color]) this.burst(p, c, 14, 6);
          if (p.place === 1) {
            this.closing = LAST_CALL;
            this.audio.music('isa');
          }
        }
      }
      return;
    }
    if (p.t < (p.verdict === 'si' ? YES_T : NO_T)) return;
    p.state = 'camina';
    p.t = 0;
  }

  // ---------------------------------------------------------------------- IA
  think(p, dt) {
    const ai = p.ai;
    if (p.state === 'baile') {
      const q = p.dance;
      if (q.i < q.steps.length && q.lock <= 0 && (ai.wait -= dt) <= 0) {
        ai.wait = rand(0.25, 0.6);
        this.danceStep(p, Math.random() < ai.skill ? q.steps[q.i] : pick([...GESTURES]));
      }
      return;
    }
    if (p.state !== 'corre' || p.floor > 0) return;
    ai.step = Math.max(0, (ai.step || 0) - dt);
    for (let n = p.next; n < Math.min(p.next + 2, this.route.length); n++) {
      const e = this.route[n];
      const d = e.s - p.s;
      if (d > 20 || e.type === 'baile') break;
      if (!ai.plan.has(e.i)) ai.plan.set(e.i, this.plan(p, e));
      const go = ai.plan.get(e.i);
      if (go.lane != null && go.lane !== p.lane && ai.step <= 0) {
        this.gesture(p, go.lane < p.lane ? 'i' : 'd');
        ai.step = 0.22;
      }
      if (go.act && d < p.v * 0.3) {
        this.gesture(p, go.act);
        go.act = null;
      }
      break;
    }
    if (p.rum && p.boost <= 0 && p.taj < 0.25 + ai.greed * 0.4 && p.s > 60 && Math.random() < dt * 0.5) this.drink(p);
  }

  plan(p, e) {
    const sure = Math.random() < p.ai.skill;
    if (e.type === 'ron') return { lane: Math.random() < 0.7 ? e.lane : null };
    if (e.type === 'ropa') {
      const rack = this.rackOf(p, e);
      const want = sure ? [-1, 0, 1].find((l) => inLane(rack, l) === GOOD) : pick([-1, 0, 1]);
      return { lane: want };
    }
    if (!sure) return {};
    const bad = e.list.map((t) => t.lane);
    if (!bad.includes(p.lane)) return {};
    const free = [-1, 0, 1].filter((l) => !bad.includes(l)).sort((a, b) => Math.abs(a - p.lane) - Math.abs(b - p.lane));
    if (free.length) return { lane: free[0] };
    return { act: KINDS[e.list[0].kind].duck ? 'b' : 'a' };
  }

  // ----------------------------------------------------------------- efectos
  burst(p, color, n, v) {
    const [x, y, z] = [axis(p.s) + (p.x + p.sway) * LANE, rise(p.s) + 1, -p.s];
    for (let i = 0; i < n && this.particles.length < 380; i++) {
      const a = rand(0, TAU);
      const s = rand(0.2, 1) * v;
      const life = rand(0.35, 0.9);
      this.particles.push({ x, y: y + rand(-0.5, 0.5), z, vx: Math.cos(a) * s, vz: Math.sin(a) * s - p.v * 0.7, vy: rand(0.6, 1.6) * Math.sqrt(v) * 1.2, life, max: life, color, size: rand(0.08, 0.19) });
    }
  }

  popup(p, text, color, t = 1) {
    this.popups = this.popups.filter((q) => q.p !== p);
    this.popups.push({ p, text, color, t, t0: t });
  }

  tell(p, text) {
    p.last = [p.last[0] + 1, text];
    this.sendHud(p);
  }

  haze(p) {
    return clamp(Math.min(p.s - HAZE[0], HAZE[1] - p.s) / 18, 0, 1);
  }

  sendHud(p) {
    if (p.isBot) return;
    let data;
    if (this.phase === 'pick') {
      const s = SEXES[p.look.sex];
      data = { sex: [s.icon, s.name], look: face(p.look.look, s.id), ready: p.ready, left: Math.max(0, Math.ceil(this.phaseT)) };
    } else {
      const sex = this.sex(p);
      const st = this.phase === 'intro' ? 'espera' : p.state === 'camina' ? (p.verdict === 'si' ? 'dentro' : 'llora') : p.state;
      const q = p.dance;
      data = {
        st,
        pos: this.order().indexOf(p) + 1,
        ropa: SLOTS.map((k) => [icon(k, p.wear[k], sex), p.wear[k] ? (p.wear[k] === GOOD ? 1 : -1) : 0]),
        ron: p.rum,
        taj: Math.round(clamp(p.taj / KO, 0, 1) * 20) / 20,
        paso: q ? q.steps[q.i] || '' : '',
        hecho: q ? q.marks.map((m) => (m ? 1 : 0)) : [],
        rev: p.check + 1,
        no: p.verdict === 'no' ? 1 : 0,
        lugar: p.place,
        suelo: p.floor > 0 ? 1 : 0,
        ev: p.last[0],
        msg: p.last[1],
        n: Math.floor(this.time), // por si un aviso se pierde
      };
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
      g.fillStyle = '#7a2f4a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Planchando la ropa… 👗', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
    if (this.phase === 'results') drawPodium(g, w, h, this.entered ? '💃 ¡LAS REINAS DEL BAILE! 🎩' : '😭 HOY NO ENTRÓ NADIE', this.ranking(), (p) => (p.place ? `Dentro en ${p.time.toFixed(1).replace('.', ',')} s` : p.verdict ? `En la calle · ropa ${this.good(p)}/4` : `No llegó · ropa ${this.good(p)}/4`));
  }
}
