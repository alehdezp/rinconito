// LA PELLA MÁS GRANDE — carrera de romería empujando una bola de gofio.
//
// - Frotar el dedo hacia delante da velocidad; en diagonal (o inclinando el
//   móvil) se gira. Con más velocidad el gofio se pega mejor, pero cuesta más
//   girar y los golpes arrancan trozos mayores.
// - La pella crece con el gofio del suelo y con lo que se le pega. Según su
//   tamaño se traga cosas cada vez más grandes; las que no caben, estorban.
// - Lo pegado no se pierde nunca: los golpes, charcos y palomas solo quitan gofio.
// - La miel atrae comida; completar la receta de la abuela da kilos de regalo.
// - Gana la que más pese en la báscula de la plaza. Llegar antes solo ayuda un poco.
import { TAU, clamp, rand, shuffle, drawPodium } from '../common.js';
import { Course, L, steep } from './course.js';
import { GEAR, HAIRS, KINDS, LISTS, RECIPES, SEXES, TIERS } from './looks.js';

const STEP = 1 / 120;
const PICK_T = 25;
export const PANORAMA = 3.6;
export const INTRO = 11.5; // paisaje, instrucciones y 3, 2, 1
export const LIMIT = 95;
const LAST_CALL = 14; // s que quedan cuando llega la primera
export const TURN = 5; // s de báscula por pella
export const FINALE = 5;
export const KG0 = 5;
const VMAX = 14.5;
const DOT = 0.15; // kg de cada montoncito
export const HONEY_T = 7;
const RECIPE_KG = 7;
const ARRIVE = [5, 3, 2, 1];
const SLOW = 3; // por debajo, vienen las palomas
const ZERO = { gofio: 0, comida: 0, cosas: 0, recetas: 0, llegada: 0 };

const memory = new Map(); // lo que eligió cada una, para la revancha
export const radius = (kg) => 0.5 * (Math.max(1, kg) / KG0) ** 0.42;
export const fits = (p, kind) => p.kg >= KINDS[kind].need;
export const kilos = (v) => v.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const num = (v, a, b) => clamp(Number(v) || 0, a, b);
const YELL = { botella: '¡GLUGLÚ!', timple: '¡TLÍN, TLÁN!', barril: '¡BARRIL VA!', silla: '¡A SENTARSE!', cabra: '¡BEEEEE!', turista: '¡OH, MY GOFIO!', burro: '¡IIIAAA!', carreta: '¡LA CARRETA ENTERA!' };

export default class Pella {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.course = new Course();
    const n = ctx.participants.length;
    this.players = ctx.participants.map((p, i) => ({
      ...p,
      i,
      look: memory.get(p.id) || { sex: Math.floor(rand(0, 2)), hair: Math.floor(rand(0, 4)), gear: p.isBot ? 1 + Math.floor(rand(0, GEAR.length - 1)) : 0 },
      ready: false,
      keyboard: false,
      s: 0,
      x: (i - (n - 1) / 2) * 3.2,
      v: 0,
      vx: 0,
      hop: 0,
      vy: 0,
      aim: 0, // hacia dónde manda el dedo, -1..1
      lean: 0, // hacia dónde manda la inclinación, -1..1
      rubT: 9, // s desde el último frote
      budget: 1,
      kg: KG0,
      r: radius(KG0),
      parts: { ...ZERO, gofio: KG0 },
      stuck: [], // lo pegado, en orden
      count: {},
      recipe: i % RECIPES.length,
      got: [],
      recipes: 0,
      honey: 0,
      wet: 0,
      safeT: 0,
      slowT: 0,
      peck: false,
      hit: null,
      hitAt: -9,
      place: 0,
      state: 'corre',
      last: [0, ''],
      stats: { hits: 0, things: 0, food: 0 },
      ai: { t: 0, x: 0, beat: 0, zeal: rand(0.7, 0.95), sharp: rand(0.3, 0.75) },
    }));
    this.time = 0;
    this.acc = 0;
    this.clock = 0;
    this.crumbs = [];
    this.flies = []; // lo recién cogido, volando hacia su pella
    this.particles = [];
    this.popups = [];
    this.arrived = 0;
    this.closing = null;
    this.hudSent = new Map();
    this.hudT = 0;
    this.renderer = null;
  }

  start() {
    this.audio.music('menu');
    this.phase = 'pick';
    this.phaseT = PICK_T;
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

  // ------------------------------------------------------------------ elegir
  choose(p, k, d) {
    const list = Object.hasOwn(LISTS, k) && LISTS[k];
    if (!list || p.ready) return;
    p.look = { ...p.look, [k]: (p.look[k] + (d < 0 ? -1 : 1) + list.length) % list.length };
    this.audio.move();
  }

  surprise(p) {
    if (p.ready) return;
    p.look = { sex: Math.floor(rand(0, 2)), hair: Math.floor(rand(0, 4)), gear: 1 + Math.floor(rand(0, GEAR.length - 1)) };
    this.audio.item();
  }

  tickPick(dt) {
    this.phaseT -= dt;
    const people = this.humans().filter((p) => p.keyboard || this.ctx.isConnected(p.id));
    if (this.phaseT > 1.2 && people.length && people.every((p) => p.ready)) this.phaseT = 1.2;
    if (!people.length && this.phaseT > 5) this.phaseT = 5;
    if (this.phaseT > 0) return;
    for (const p of this.players) {
      if (!p.isBot) memory.set(p.id, p.look);
      if (!p.look.gear) p.look = { ...p.look, gear: 1 + Math.floor(rand(0, GEAR.length - 1)) };
    }
    this.phase = 'intro';
    this.phaseT = INTRO;
    this.lastTick = 4;
    this.audio.music('isa');
    this.syncUi();
  }

  // ------------------------------------------------------------------- flujo
  /** Primero la más pesada: es lo que de verdad cuenta. */
  ranking() {
    return [...this.players].sort((a, b) => b.kg - a.kg || a.i - b.i);
  }

  syncUi() {
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'pick') {
        this.ctx.ui(p.id, { layout: 'custom', name: 'cabras', key: 'elegir-pella', title: '¿Mago o maga?', rows: [['sex', 'Traje'], ['hair', 'Pelo'], ['gear', 'Detalle']], hint: '' });
      } else if (this.phase === 'results') {
        const place = this.ranking().indexOf(p) + 1;
        const title = ['¡La pella más grande! 🏆', '¡Casi, casi la más gorda!', 'Una pella apañada', 'Pella de desayuno'][place - 1];
        this.ctx.ui(p.id, { layout: 'results', place, title, text: `${kilos(p.kg)} kg · ${p.stats.food} ingredientes · ${p.stats.things} cosas tragadas · ${p.recipes} ${p.recipes === 1 ? 'receta' : 'recetas'}` });
      } else this.ctx.ui(p.id, { layout: 'custom', name: 'pella', key: 'a', calib: this.phase === 'play' ? 2 : 1 });
    }
    this.hudSent.clear();
  }

  startWeigh() {
    this.phase = 'weigh';
    this.crumbs = [];
    this.flies = [];
    this.popups = [];
    // De menos a más, pero sin saber cuál de las dos mejores va la última.
    const up = this.ranking().reverse();
    this.queue = [...up.slice(0, -2), ...shuffle(up.slice(-2))];
    this.turn = -1;
    this.best = null;
    for (const p of this.players) Object.assign(p, { v: 0, vx: 0, hop: 0, honey: 0, wet: 0, peck: false, state: 'plaza' });
    this.audio.music('menu');
    this.nextTurn();
    this.syncUi();
  }

  nextTurn() {
    this.turn++;
    this.phaseT = this.turn < this.queue.length ? TURN : FINALE;
    this.beat = 0;
    this.stamped = false;
    if (this.turn < this.queue.length) return this.audio.whoosh();
    this.audio.music('isa');
    this.audio.fanfare();
    const w = this.ranking()[0];
    this.ctx.vibrate(w.id, [80, 50, 80, 50, 300]);
  }

  /** Lo que marca la báscula ahora: va sumando gofio, ingredientes, cosas… */
  scale() {
    const p = this.queue?.[this.turn];
    if (!p) return null;
    const t = TURN - this.phaseT;
    const parts = Object.entries(p.parts).filter(([, v]) => v > 0.04);
    const each = 2.5 / parts.length;
    let kg = 0;
    const lines = [];
    parts.forEach(([k, v], i) => {
      const u = clamp((t - 0.8 - i * each) / (each * 0.8), 0, 1);
      if (u <= 0) return;
      kg += v * u * (2 - u);
      lines.push([k, v]);
    });
    return { p, t, kg: Math.min(kg, p.kg), lines, done: t > 3.5 };
  }

  tickWeigh(dt) {
    this.phaseT -= dt;
    const s = this.scale();
    if (s) {
      if (s.lines.length > this.beat) {
        this.beat = s.lines.length;
        this.audio.bump(0.5);
        this.audio.tone({ freq: 330 + this.beat * 90, dur: 0.2, type: 'triangle', vol: 0.25 });
      }
      if (s.done && !this.stamped) {
        this.stamped = true;
        const record = !this.best || s.p.kg > this.best.kg;
        if (record) this.best = s.p;
        this.record = record;
        this.audio[record ? 'win' : 'smash']();
        this.shake = 0.4;
        this.ctx.vibrate(s.p.id, record ? [60, 40, 120] : 60);
      }
    }
    if (this.phaseT > 0) return;
    if (this.turn < this.queue.length) return this.nextTurn();
    this.phase = 'results';
    this.finished = true;
    this.syncUi();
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
    if ('inc' in d) p.lean = num(d.inc, -1, 1);
    if (d.b === 'frota' && this.phase === 'play') this.rub(p, num(d.l, 0, 1), num(d.x, -1, 1));
  }

  /** Un trocito de pasada. l: cuánto avanza el dedo (1 = el alto del mando); x: cuánto se va a un lado. */
  rub(p, l, x) {
    if (p.state !== 'corre') return;
    const go = Math.min(l, p.budget); // nadie frota más de lo humano
    p.budget -= go;
    if (l > 0.004) p.rubT = 0;
    const k = 1 / (0.8 + p.r * 0.32); // una pella gorda cuesta más de arrancar
    p.v += go * 5.6 * k * clamp(1 - (p.v / VMAX) ** 2, 0, 1);
    const d = Math.hypot(l, x);
    if (d < 0.004) return;
    // El pulgar hace un arco: unos grados torcidos no cuentan.
    const a = Math.atan2(x, l);
    const want = Math.sign(a) * clamp((Math.abs(a) - 0.16) / 0.62, 0, 1);
    p.aim += (want - p.aim) * Math.min(1, d * 7);
  }

  // Teclado (jugadora 1): espacio o ↑ frota, ← → gira.
  key(e, down) {
    const k = { ArrowLeft: 'a', ArrowRight: 'd', ArrowUp: ' ', w: ' ' }[e.key] || e.key.toLowerCase();
    if (!['a', 'd', ' ', 'e'].includes(k)) return;
    e.preventDefault?.();
    const p = this.players[0];
    this.keys = this.keys || {};
    this.keys[k] = down;
    if (!down || e.repeat) return;
    p.keyboard = true;
    if (this.phase === 'pick') {
      if (k === ' ') p.ready = !p.ready;
      else if (k === 'e') this.choose(p, 'gear', 1);
      else this.choose(p, k === 'a' ? 'sex' : 'hair', 1);
    } else if (this.phase === 'play' && k === ' ') this.rub(p, 0.5, 0);
  }

  playersChanged() {}

  // -------------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    this.shake = Math.max(0, (this.shake || 0) - dt * 2);
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    for (const q of this.flies) q.t += dt / 0.28;
    this.flies = this.flies.filter((q) => q.t < 1);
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
    if (this.phase === 'weigh') return this.tickWeigh(dt);
    if (this.phase === 'intro') {
      this.phaseT -= dt;
      const n = Math.ceil(this.phaseT);
      if (n < this.lastTick && n >= 1 && n <= 3) {
        this.lastTick = n;
        this.audio.tick();
        this.banner = { text: String(n), t: this.time };
      }
      if (this.phaseT <= 0) {
        this.phase = 'play';
        this.syncUi(); // y de paso se centra la inclinación
        this.audio.go();
        this.banner = { text: '¡A FROTAR!', t: this.time, color: '#ffe45c' };
        this.ctx.vibrate('all', 120);
      }
      return;
    }
    this.clock += dt;
    for (const p of this.players) {
      if (p.state === 'corre' && !p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      if (p.keyboard && this.keys) p.lean = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      this.move(p, dt);
    }
    this.shove(dt);
    for (const c of this.crumbs) {
      c.t += dt;
      if (c.t < 0.5) {
        c.s += c.vs * dt;
        c.x += c.vx * dt;
      }
    }
    this.crumbs = this.crumbs.filter((c) => c.t < 16 && !c.gone);
    if (this.closing != null) {
      const before = Math.ceil(this.closing);
      this.closing -= dt;
      if (this.closing < 5 && Math.ceil(this.closing) < before && this.closing > 0) this.audio.tick();
    }
    const all = this.players.every((p) => p.place);
    if (all && this.endIn == null) this.endIn = 2.2;
    if (this.endIn != null) {
      if ((this.endIn -= dt) <= 0) this.startWeigh();
    } else if (this.clock > LIMIT || (this.closing != null && this.closing <= 0)) this.startWeigh();
  }

  /** Lo que cuesta girar: con velocidad y con volumen, más. */
  grip(p) {
    return 9.2 / (1 + (Math.max(0, p.v) / 13) ** 2 * 0.75 + p.r * 0.1);
  }

  move(p, dt) {
    p.rubT += dt;
    p.budget = Math.min(0.6, p.budget + 4.2 * dt);
    p.honey = Math.max(0, p.honey - dt);
    p.safeT = Math.max(0, p.safeT - dt);
    if (p.hop > 0 || p.vy > 0) {
      p.vy -= 22 * dt;
      p.hop = Math.max(0, p.hop + p.vy * dt);
      if (!p.hop) {
        p.vy = 0;
        this.audio.bump(Math.min(1, p.r * 0.35));
      }
    }
    const c = this.course;
    if (p.state === 'meta') {
      // Ya ha llegado: rueda sola hasta su sitio en la plaza.
      const n = this.players.length;
      const [gs, gx] = [L + 16, (p.i - (n - 1) / 2) * 6];
      p.v += (clamp((gs - p.s) * 1.2, 0, 11) - p.v) * Math.min(1, dt * 4);
      p.vx += (clamp((gx - p.x) * 1.5, -6, 6) - p.vx) * Math.min(1, dt * 5);
      p.s += p.v * dt;
      p.x += p.vx * dt;
      return;
    }
    // Rozamiento y cuesta abajo.
    const k = 1 / (0.8 + p.r * 0.32);
    const pull = steep(p.s) ? 3.4 : 0;
    p.v += (pull * (1 - Math.max(0, p.v) / 15) - p.v * 0.62 * (p.wet > 0 ? 1.9 : 1)) * k * dt;
    if (p.v < 0) p.v += -p.v * 5 * dt;
    // La mano se nota mientras se frota y un poco después.
    if (p.rubT > 0.3) p.aim *= Math.exp(-dt * 3.2);
    const steer = clamp(p.aim + p.lean, -1, 1);
    const roll = clamp((Math.max(0, p.v) + 1.2) / 5, 0, 1); // parada no gira
    p.vx += (steer * this.grip(p) * roll - p.vx) * Math.min(1, (dt * 8) / (0.75 + p.r * 0.35));
    p.s = Math.max(-6, p.s + p.v * dt);
    p.x += p.vx * dt;

    const [a, b] = c.lane(p.s, p.x);
    const pad = Math.min(p.r * 0.8, (b - a) / 2 - 0.05);
    if (p.x < a + pad || p.x > b - pad) {
      const to = clamp(p.x, a + pad, b - pad);
      p.x += clamp(to - p.x, -16 * dt, 16 * dt);
      p.vx *= 0.9;
      p.v -= p.v * 0.45 * dt;
      p.graze = this.time;
    }
    this.eat(p);
    this.bumps(p);
    this.soak(p, dt);
    this.pigeons(p, dt);
    if (p.s >= L) this.arrive(p);
  }

  arrive(p) {
    p.place = ++this.arrived;
    p.state = 'meta';
    p.peck = false;
    p.wet = 0;
    const kg = ARRIVE[p.place - 1];
    this.gain(p, kg, 'llegada');
    this.popup(p, `¡${p.place}ª EN LA PLAZA! +${kg} kg`, p.color, 2.2);
    this.tell(p, `¡${p.place}ª en llegar! +${kg} kg`);
    this.ctx.vibrate(p.id, [60, 40, 60, 40, 200]);
    const o = this.course.at(p.s, p.x, p.r * 2);
    for (const c of ['#ffffff', '#1f7fd0', '#ffd400', p.color]) this.burst(o.x, o.y, o.z, c, 12, 6);
    if (p.place === 1) {
      this.closing = LAST_CALL;
      this.audio.fanfare();
    } else this.audio.win();
  }

  // ------------------------------------------------------------------- peso
  gain(p, kg, part) {
    const before = p.kg;
    p.parts[part] += kg;
    p.kg += kg;
    p.r = radius(p.kg);
    for (const k of TIERS) {
      const { need, many } = KINDS[k];
      if (before >= need || p.kg < need || p.told === k) continue;
      p.told = k;
      this.popup(p, `¡YA TE CABEN ${many.toUpperCase()}!`, '#7dff9a', 1.7);
      this.tell(p, `¡Ya te tragas ${KINDS[k].icon} ${many}!`);
      this.audio.item();
      this.ctx.vibrate(p.id, [40, 30, 40]);
    }
  }

  /** Quita gofio; lo pegado no se toca. Devuelve lo que se ha perdido. */
  lose(p, kg) {
    const v = clamp(kg, 0, Math.max(0, p.parts.gofio - 3));
    p.parts.gofio -= v;
    p.kg -= v;
    p.r = radius(p.kg);
    return v;
  }

  eat(p) {
    const { gofio, items } = this.course;
    const now = this.time;
    const sticky = p.honey > 0;
    const me = 1 << p.i; // vuelve a salir enseguida para las de atrás, pero nadie repite
    const reach = p.r * 0.55 + 0.5 + (sticky ? 1.6 : 0);
    if (p.hop < 0.8) {
      for (let i = from(gofio, p.s - reach); i < gofio.length && gofio[i].s < p.s + reach; i++) {
        const d = gofio[i];
        if (d.back > now || d.by & me || Math.hypot(d.s - p.s, d.x - p.x) > reach) continue;
        d.back = now + 0.45;
        d.by |= me;
        // «Cuanto más rápido vayas, más rápido haces la pella.»
        this.gain(p, DOT * (0.6 + 0.055 * clamp(p.v, 0, 14)), 'gofio');
        p.ateAt = now;
        if (now - (p.dotAt || 0) > 0.09) {
          p.dotAt = now;
          this.audio.tone({ freq: 300 + p.r * 90 + Math.random() * 60, dur: 0.05, type: 'triangle', vol: 0.05 });
        }
      }
    }
    const far = p.r * 0.55 + 0.6 + (sticky ? 3.4 : 0);
    for (let i = from(items, p.s - far - 2); i < items.length && items[i].s < p.s + far + 2; i++) {
      const it = items[i];
      if (it.back > now || it.by & me) continue;
      const K = KINDS[it.kind];
      const d = Math.hypot(it.s - p.s, it.x - p.x);
      if (K.big ? !fits(p, it.kind) || d > p.r * 0.7 + K.hl * 0.8 + 0.2 : d > far) continue;
      it.back = now + (K.big ? 1.2 : 0.6);
      it.by |= me;
      this.take(p, it, K);
    }
    for (const c of this.crumbs) {
      if (c.t < 0.7 || c.gone || Math.hypot(c.s - p.s, c.x - p.x) > reach + 0.2) continue;
      c.gone = true;
      this.gain(p, c.kg, 'gofio');
      this.audio.pop();
    }
  }

  take(p, it, K) {
    this.gain(p, K.kg, K.big ? 'cosas' : 'comida');
    p.stuck.push({ kind: it.kind, dx: it.x - p.x, t: this.time });
    p.count[it.kind] = (p.count[it.kind] || 0) + 1;
    this.flies.push({ kind: it.kind, p, s: it.s, x: it.x, t: 0 });
    if (K.big) {
      p.stats.things++;
      this.popup(p, `${YELL[it.kind]} +${kilos(K.kg)} kg`, '#7dff9a', 1.3);
      this.tell(p, `${K.icon} ¡Pa’ dentro! +${kilos(K.kg)} kg`);
      if (it.kind === 'cabra') this.audio.bleat();
      else if (it.kind === 'burro') [0, 0.22, 0.44].forEach((d, i) => this.audio.tone({ freq: i % 2 ? 260 : 520, to: i % 2 ? 180 : 640, dur: 0.2, type: 'sawtooth', vol: 0.12, delay: d }));
      else if (it.kind === 'turista') this.audio.quack();
      else this.audio.munch();
      this.audio.bump(0.7);
      this.shake = Math.max(this.shake, 0.25);
      this.ctx.vibrate(p.id, [40, 30, 80]);
      return;
    }
    p.stats.food++;
    this.audio.pop();
    this.ctx.vibrate(p.id, 20);
    const honey = it.kind === 'miel';
    if (honey) {
      p.honey = HONEY_T;
      this.audio.boing();
    }
    this.popup(p, honey ? '🍯 ¡PEGAJOSA! TODO SE TE PEGA' : `${K.icon} +${kilos(K.kg)} kg`, honey ? '#ffc94a' : '#ffffff', honey ? 1.2 : 0.7);
    const { name, list } = RECIPES[p.recipe];
    if (!list.includes(it.kind) || p.got.includes(it.kind)) return;
    p.got.push(it.kind);
    if (p.got.length < list.length) return;
    p.got = [];
    p.recipes++;
    p.recipe = (p.recipe + 1) % RECIPES.length;
    p.recipeAt = this.time;
    this.gain(p, RECIPE_KG, 'recetas');
    this.popup(p, `👵 ¡RECETA! +${RECIPE_KG} kg`, '#ffe45c', 1.9);
    this.tell(p, `👵 ¡${name}! +${RECIPE_KG} kg`);
    this.audio.win();
    this.ctx.vibrate(p.id, [50, 30, 50, 30, 120]);
    const o = this.course.at(p.s, p.x, p.r * 2);
    this.burst(o.x, o.y, o.z, '#ffd23f', 18, 5);
  }

  // ---------------------------------------------------------------- estorbos
  bumps(p) {
    if (p.hop > 0.5) return;
    const R = p.r * 0.72;
    const test = (q, hw, hl) => {
      const nx = clamp(p.x, q.x - hw, q.x + hw);
      const ns = clamp(p.s, q.s - hl, q.s + hl);
      return Math.hypot(p.x - nx, p.s - ns) < R;
    };
    for (const w of this.course.walls) if (Math.abs(w.s - p.s) < 4 && test(w, w.hw, w.hl)) return this.crash(p, w, w.hw, null);
    const { items } = this.course;
    for (let i = from(items, p.s - 5); i < items.length && items[i].s < p.s + 5; i++) {
      const it = items[i];
      const K = KINDS[it.kind];
      if (K.big && it.back <= this.time && !(it.by & (1 << p.i)) && !fits(p, it.kind) && test(it, K.hw, K.hl)) return this.crash(p, it, K.hw, it.kind);
    }
  }

  crash(p, q, hw, kind) {
    // Segundo choque seguido con lo mismo: lo salta, y así nadie se atasca.
    if (p.hit === q && this.time - p.hitAt < 4) {
      if (p.safeT > 0) {
        // Todavía rebotando: solo se aparta.
        p.x += (p.x > q.x ? 1 : -1) * 2.5 * STEP;
        if (p.v > 0) p.v *= 0.96;
        return;
      }
      p.vy = 7.5 + p.r;
      p.hop = 0.01;
      p.v = Math.max(p.v, 5.5);
      p.hitAt = -9;
      p.safeT = 1.2;
      this.audio.boing();
      return;
    }
    const speed = Math.max(0, p.v);
    const front = p.s < q.s;
    p.hit = q;
    p.hitAt = this.time;
    p.v = front ? -speed * 0.32 - 1 : speed * 0.8;
    p.vx = (p.x > q.x ? 1 : -1) * (2 + speed * 0.25);
    if (p.safeT > 0) return;
    p.safeT = 1.1;
    p.slowT = -2.5; // tras un golpe, las palomas esperan
    const force = clamp(speed / 14, 0, 1);
    if (force < 0.12) return;
    p.stats.hits++;
    const lost = this.lose(p, p.kg * (0.01 + 0.17 * force * force) * (kind ? 0.7 : 1));
    this.spill(p, lost);
    this.shake = Math.max(this.shake, 0.3 + force * 0.4);
    this.audio.bump(force);
    this.audio.crumble();
    if (kind === 'cabra') this.audio.bleat();
    const kg = lost > 0.05 ? ` −${kilos(lost)} kg` : '';
    this.popup(p, kind ? `¡AÚN NO TE CABE!${kg}` : `¡CATAPLÁN!${kg}`, '#ff8a7a', 1.3);
    this.tell(p, kind ? `${KINDS[kind].icon} te cabe con ${KINDS[kind].need} kg` : 'Los trozos quedan en el suelo: ¡recógelos!');
    this.ctx.vibrate(p.id, [90, 40, 90]);
    const o = this.course.at(q.s, clamp(p.x, q.x - hw, q.x + hw), p.r * 0.6);
    this.burst(o.x, o.y, o.z, '#d9a45c', 14, 4);
  }

  /** Reparte los trozos por el suelo. */
  spill(p, kg) {
    const n = Math.min(7, Math.ceil(kg / 0.6));
    for (let i = 0; i < n; i++) this.crumbs.push({ s: p.s + 0.5, x: p.x, vs: rand(2, 13), vx: rand(-7, 7), kg: (kg / n) * 0.8, t: 0, ph: rand(0, TAU) });
  }

  soak(p, dt) {
    const q = p.hop > 0.3 ? null : this.course.pools.find((o) => Math.hypot(o.s - p.s, o.x - p.x) < o.r + p.r * 0.25);
    if (!q) return void (p.wet = Math.max(0, p.wet - dt));
    if (p.wet <= 0) {
      this.audio.splash();
      this.popup(p, '💧 ¡SE TE ABLANDA!', '#8fd8ff', 1.1);
      this.tell(p, '💧 ¡Sal del charco!');
      this.ctx.vibrate(p.id, 60);
    }
    p.wet = 0.8;
    this.lose(p, (0.8 + p.kg * 0.05) * dt);
  }

  pigeons(p, dt) {
    if (Math.abs(p.v) > SLOW || this.clock < 5) {
      p.slowT = Math.min(p.slowT, 0);
      p.slowT = Math.min(0, p.slowT + dt);
      p.peck = false;
      return;
    }
    const before = p.slowT;
    p.slowT += dt;
    if (before < 1 && p.slowT >= 1) {
      this.popup(p, '🕊️ ¡PALOMAS! ¡FROTA!', '#ffe45c', 1.4);
      this.tell(p, '🕊️ ¡Frota, que se la comen!');
      this.audio.whoosh();
    }
    p.peck = p.slowT > 2.2;
    if (p.peck) {
      this.lose(p, (0.4 + p.kg * 0.02) * dt);
      if (Math.floor(p.slowT * 3) !== Math.floor(before * 3)) this.audio.clack(0.2);
    }
  }

  /** Entre pellas: la grande aparta a la pequeña, sin quitarle nada. */
  shove() {
    const { players } = this;
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const [p, q] = [players[i], players[j]];
        if (p.state !== 'corre' || q.state !== 'corre' || Math.abs(p.hop - q.hop) > 1) continue;
        const [ds, dx] = [q.s - p.s, q.x - p.x || 0.01];
        const d = Math.hypot(ds, dx);
        const min = (p.r + q.r) * 0.92;
        if (d >= min || !d) continue;
        const [ns, nx] = [ds / d, dx / d];
        const share = q.r ** 3 / (p.r ** 3 + q.r ** 3); // lo que cede p
        const over = min - d;
        p.s -= ns * over * share;
        p.x -= nx * over * share;
        q.s += ns * over * (1 - share);
        q.x += nx * over * (1 - share);
        const rel = (p.v - q.v) * ns + (p.vx - q.vx) * nx;
        if (rel <= 0) continue;
        const e = 1.5 * rel;
        p.v -= e * share * ns;
        p.vx -= e * share * nx;
        q.v += e * (1 - share) * ns;
        q.vx += e * (1 - share) * nx;
        if (rel < 1.6 || this.time - (this.shoveAt || 0) < 0.4) continue;
        this.shoveAt = this.time;
        this.audio.bump(clamp(rel / 9, 0.2, 1));
        const big = p.r > q.r ? p : q;
        const small = big === p ? q : p;
        if (big.r > small.r * 1.15) this.popup(big, '¡APARTA!', big.color, 0.9);
        this.ctx.vibrate(small.id, 50);
      }
    }
  }

  // ---------------------------------------------------------------------- IA
  /** Lo que vale ir por `x` desde `s`: gofio e ingredientes menos estorbos. */
  worth(p, x, sharp = 1) {
    const c = this.course;
    const now = this.time;
    const w = p.r * 0.55 + 0.5;
    const end = p.s + 9 + Math.max(0, p.v) * 1.3;
    let v = -Math.abs(x - p.x) * 0.05;
    for (let i = from(c.gofio, p.s + 1); i < c.gofio.length && c.gofio[i].s < end; i++) {
      const d = c.gofio[i];
      if (d.back < now && !(d.by & (1 << p.i)) && Math.abs(d.x - x) < w) v += 0.14;
    }
    for (let i = from(c.items, p.s + 1); i < c.items.length && c.items[i].s < end; i++) {
      const it = c.items[i];
      const K = KINDS[it.kind];
      if (it.back > now || it.by & (1 << p.i) || Math.abs(it.x - x) > w + (K.big ? K.hw : 0)) continue;
      const rec = RECIPES[p.recipe].list.includes(it.kind) && !p.got.includes(it.kind);
      v += fits(p, it.kind) ? K.kg + (rec ? 2.2 : 0) : -5 * sharp;
    }
    for (const o of c.walls) if (o.s > p.s && o.s < end && Math.abs(o.x - x) < o.hw + p.r * 0.8) v -= 9 * sharp;
    for (const o of c.pools) if (o.s > p.s && o.s < end && Math.abs(o.x - x) < o.r + p.r * 0.3) v -= 4 * sharp;
    for (const d of [6, 12]) {
      const i = c.isle(p.s + d);
      if (i && x > i[0] - 0.5 && x < i[1] + 0.5) v -= 5;
    }
    return v;
  }

  think(p, dt) {
    const ai = p.ai;
    p.lean = 0; // si se le ha ido la Wi-Fi, que no siga girando sola
    if ((ai.t -= dt) <= 0) {
      ai.t = rand(0.3, 0.7) * (1.6 - ai.sharp);
      const [a, b] = this.course.lane(p.s + 2, p.x);
      let best = -1e9;
      for (let i = 0; i <= 10; i++) {
        const x = a + p.r * 0.7 + ((b - a - p.r * 1.4) * i) / 10;
        const v = this.worth(p, x, ai.sharp) + rand(-5, 5) * (1 - ai.sharp);
        if (v > best) [best, ai.x] = [v, x];
      }
    }
    // Pasadas de verdad: medio segundo frotando, un respiro de levantar el dedo.
    ai.beat = (ai.beat + dt * 3.1) % 1;
    if (ai.beat > 0.62) return;
    const turn = clamp((ai.x - p.x) * 0.5 - p.vx * 0.12, -1, 1);
    const l = 3.6 * ai.zeal * dt;
    this.rub(p, l, l * Math.tan(turn * 0.62 + Math.sign(turn) * (Math.abs(turn) > 0.05 ? 0.16 : 0)));
  }

  // ----------------------------------------------------------------- efectos
  burst(x, y, z, color, n, v) {
    for (let i = 0; i < n && this.particles.length < 380; i++) {
      const a = rand(0, TAU);
      const s = rand(0.2, 1) * v;
      const life = rand(0.35, 0.9);
      this.particles.push({ x, y, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rand(0.6, 1.6) * Math.sqrt(v) * 1.2, life, max: life, color, size: rand(0.08, 0.22) });
    }
  }

  popup(p, text, color, t = 1) {
    const now = this.popups.find((q) => q.p === p);
    // Una noticia gorda no la tapa un «+0,9 kg».
    if (now && now.t0 > 1 && t < 1 && now.t > 0.3) return;
    this.popups = this.popups.filter((q) => q !== now);
    this.popups.push({ p, text, color, t, t0: t });
  }

  tell(p, text) {
    p.last = [p.last[0] + 1, text];
    this.sendHud(p);
  }

  /** Lo próximo que podrá tragarse: [clase, kilos] o null si ya le cabe todo. */
  next(p) {
    const k = TIERS.find((q) => !fits(p, q));
    return k ? [k, KINDS[k].need] : null;
  }

  sendHud(p) {
    if (p.isBot) return;
    let data;
    if (this.phase === 'pick') {
      const [s, h, g] = [SEXES[p.look.sex], HAIRS[p.look.hair], GEAR[p.look.gear]];
      data = { sex: [s.icon, s.name], hair: [h.icon, h.name], gear: [g.icon, g.name], ready: p.ready, left: Math.max(0, Math.ceil(this.phaseT)) };
    } else {
      const st = this.phase === 'play' ? (p.state === 'corre' ? 'corre' : 'meta') : this.phase === 'weigh' ? 'pesa' : 'espera';
      const n = this.next(p);
      const now = this.phase === 'weigh' && this.scale();
      data = {
        st,
        kg: st === 'pesa' && !(now ? now.p === p && now.done : this.turn >= this.queue.length) ? '¿?' : kilos(p.kg),
        pos: this.ranking().indexOf(p) + 1,
        r: Math.round(p.r * 20) / 20,
        v: Math.round(clamp(p.v / 14, 0, 1) * 20) / 20,
        rec: RECIPES[p.recipe].list.map((k) => [KINDS[k].icon, p.got.includes(k) ? 1 : 0]),
        next: n ? [KINDS[n[0]].icon, n[1]] : 0,
        miel: Math.ceil(p.honey),
        alerta: p.wet > 0.3 ? 'charco' : p.slowT > 1 ? 'palomas' : '',
        toca: now && now.p === p ? 1 : 0,
        ev: p.last[0],
        msg: p.last[1],
        n: Math.floor(this.time),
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
      g.fillStyle = '#7a5a34';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Amasando el gofio… 🥣', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
    if (this.phase === 'results') drawPodium(g, w, h, '🟤 ¡LA PELLA MÁS GRANDE! 🟤', this.ranking(), (p) => `${kilos(p.kg)} kg · ${p.stats.food} ingredientes · ${p.stats.things} cosas`);
  }
}

/** Primer índice de una lista ordenada por `s` que llega a `s`. */
function from(list, s) {
  let [a, b] = [0, list.length];
  while (a < b) {
    const m = (a + b) >> 1;
    if (list[m].s < s) a = m + 1;
    else b = m;
  }
  return a;
}
