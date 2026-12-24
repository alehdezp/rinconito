// CHOLAZO LIMPIO — cada abuela persigue a sus nietos a cholazos.
//
// - Deslizar el dedo lanza la chola hacia donde va el dedo, vista la tele. Si el
//   gesto se curva al final, la chola gira hacia ese lado y vale un punto más.
// - Vuela baja: le da al primer nieto que pille y choca con los muebles.
// - super: se carga tirando y suelta una ráfaga que hace botar a un nieto;
//   deslizar durante la ráfaga la manda a otro.
// Encadenar aciertos multiplica (racha) y fallar la rompe; al que se para a
// burlarse, dos puntos más.
// Al nieto de otra abuela también vale darle: medio punto.
import { TAU, clamp, rand, pick, drawPodium } from '../common.js';
import { GZ, PLACES, X, Z0, Z1, blocked, route, solidAt } from './places.js';

const STEP = 1 / 120;
export const ROUND = 40;
export const INTRO = [13, 5, 5]; // la primera: presentación, instrucciones y cuenta atrás
export const SCORE_T = 5.5;
const BOSS_AT = 22; // s que quedan cuando sale el nieto mayor
export const BOSS_HP = 16;
const RELOAD = 0.5; // s entre cholas
export const SUPER_AT = 14; // cholas para cargar el súper
const SUPER_N = 20;
const SUPER_GAP = 0.11; // fum, fum, fum…
const FAST = 17; // m/s
const RANGE = 18; // m que vuela si no choca
const BEND = [3, 11]; // tramo del vuelo (m) en el que gira
const HELP = 0.17; // rad que la puntería perdona a cada lado
const FLY_Y = 0.9;
const HIT_R = 0.9;

const MOCK = 2; // puntos extra por darle en plena burla
export const mocking = (k) => k.state === 'para' && k.kind !== 'movil' && k.kind !== 'mayor';
/** ×1, ×2 con 5 aciertos seguidos, ×3 con 10. */
export const mult = (p) => (p.streak >= 10 ? 3 : p.streak >= 5 ? 2 : 1);

/** 2.5 → «2½» */
export const txt = (n) => `${Math.floor(n) || n % 1 === 0 ? Math.floor(n) : ''}${n % 1 ? '½' : ''}`;

export const VALUE = { corre: 1, movil: 1, escondido: 2, super: 2, patinete: 3, mayor: 1 };
const SPEED = { corre: 1.8, movil: 0.9, escondido: 2.4, super: 2, patinete: 3.2, mayor: 1 };
const DODGE = { corre: 0.15, movil: 0, escondido: 0.1, super: 0.4, patinete: 0, mayor: 0 };
const NAMES = ['Yeray', 'Nayra', 'Airam', 'Idaira', 'Jonay', 'Yaiza', 'Ayoze', 'Dácil', 'Aday', 'Guaci', 'Echedey', 'Ruymán'];
const GRANNIES = ['Carmensa', 'Mari Pino', 'Fefa', 'Candelaria'];
const AY = ['¡AY, ABUELA!', '¡YO NO FUI!', '¡ABUELAAA!', '¡NO ME DOLIÓ!', '¡SE LO DIGO A MAMÁ!', '¡FUE MI PRIMO!'];
const TAUNT = ['¡No me pillas!', '¡Ñeñeñe!', '¡Fallona!'];
const OOPS = { sabana: '¡MIS SÁBANAS!', mesa: '¡EL MANTEL!', pila: '¡CLONC!', maceta: '¡MIS GERANIOS!', fuente: '¡CHOF!', banco: '¡CLONC!', palmera: '¡TOC!', helados: '¡EL HELADO!', sofa: '¡PLOF!', cena: '¡LA CENA NO!', arbol: '¡EL ÁRBOL!', sillon: '¡PLOF!', regalos: '¡LOS REGALOS!' };

export default class Cholas {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    const n = ctx.participants.length;
    this.players = ctx.participants.map((p, i) => ({
      ...p,
      look: (p.slot ?? i) % 4,
      granny: GRANNIES[(p.slot ?? i) % 4],
      gx: (i - (n - 1) / 2) * (n > 2 ? 5.4 : 6.5),
      score: 0,
      round: 0,
      aim: { x: 0, z: -1.5 },
      draw: null, // gesto a medias: { a, c }
      line: null, // por dónde iría la chola si soltara ahora
      target: null, // a quién le caería el súper
      charge: 0, // cholas tiradas hacia el súper
      burst: null, // ráfaga en marcha: { n, t }
      streak: 0, // aciertos seguidos
      queued: null, // gesto hecho mientras cogía otra chola
      side: 1,
      hand: true,
      reloadT: 0,
      threwAt: -9,
      mood: 0, // >0 contenta, <0 enfadada
      last: [0, ''],
      stats: { throws: 0, hits: 0, wrong: 0 },
      keyboard: false,
      ai: { wait: 1 },
    }));
    this.roundN = -1;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.kids = [];
    this.cholas = [];
    this.particles = [];
    this.popups = [];
    this.hudSent = new Map();
    this.hudT = 0;
    this.nid = 0;
    this.renderer = null;
  }

  start() {
    this.nextRound();
  }

  destroy() {
    this.audio.stopMusic();
    this.destroyed = true;
    this.renderer?.dispose();
  }

  // ------------------------------------------------------------------ flujo
  nextRound() {
    this.roundN++;
    this.place = PLACES[this.roundN];
    this.solids = this.place.solids;
    this.audio.music(this.place.music);
    this.clock = ROUND;
    this.kids = [];
    this.cholas = [];
    this.popups = [];
    this.particles = [];
    this.boss = null;
    this.due = []; // nietos que están al llegar
    this.bag = this.players.map((_, i) => i);
    const each = this.players.length === 1 ? 5 : this.players.length === 2 ? 4 : 3;
    for (const p of this.players) {
      Object.assign(p, { round: 0, hand: true, reloadT: 0, burst: null, queued: null, draw: null, line: null, target: null, mood: 0, aim: { x: 0, z: -1.5 } });
      p.ai = { wait: rand(0.3, 1) };
      for (let i = 0; i < each; i++) this.spawn(p, true);
    }
    this.phase = 'intro';
    this.phaseT = INTRO[this.roundN];
    this.lastTick = 4;
    this.syncUi();
  }

  endRound() {
    this.phase = 'score';
    this.phaseT = SCORE_T;
    this.cholas = [];
    const best = Math.max(...this.players.map((p) => p.round));
    for (const p of this.players) p.mood = p.round === best && best > 0 ? 9 : p.round <= 0 ? -9 : 0;
    this.audio.win();
    this.syncUi();
  }

  ranking() {
    return [...this.players].sort((a, b) => b.score - a.score || b.stats.hits - a.stats.hits);
  }

  syncUi() {
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'results') {
        const place = this.ranking().indexOf(p) + 1;
        const title = ['¡La chola más rápida de Canarias! 🏆', '¡Casi casi, mi niña!', 'Te bailan las cholas', 'Tus nietos cenan postre'][place - 1];
        const { throws, hits, wrong } = p.stats;
        this.ctx.ui(p.id, { layout: 'results', place, title, text: `${txt(p.score)} puntos · ${hits} de ${throws} cholazos${wrong ? ` · ${wrong} a nietos del vecino` : ''}` });
      } else this.ctx.ui(p.id, { layout: 'custom', name: 'cholas', key: `r${this.roundN}`, granny: p.granny });
    }
    this.hudSent.clear();
  }

  // ----------------------------------------------------------------- nietos
  spawn(p, inside = false) {
    const i = this.players.indexOf(p);
    const kinds = this.place.kinds;
    const kind = kinds[this.bag[i]++ % kinds.length];
    const side = Math.random() < 0.5 ? -1 : 1;
    const k = {
      id: ++this.nid,
      owner: p,
      kind,
      variant: Math.floor(rand(0, 4)),
      name: pick(NAMES),
      x: side * (X + 2.5),
      z: rand(Z0 + 1, Z1 - 1.5),
      y: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      face: 0,
      state: 'corre',
      t: 0,
      path: null,
      seen: new Set(),
      tauntT: rand(2, 9),
      run: 0,
      hp: 1,
    };
    if (inside) {
      const q = this.free();
      k.x = q.x;
      k.z = q.z;
    }
    this.newGoal(k);
    this.kids.push(k);
    return k;
  }

  spawnBoss() {
    const k = this.spawn(this.players[0]);
    Object.assign(k, { owner: null, kind: 'mayor', name: 'Airam', hp: BOSS_HP, x: X + 2.5, z: -1.2, state: 'corre', path: null });
    this.newGoal(k);
    this.boss = k;
    this.banner = { text: '¡EL NIETO MAYOR!', sub: '34 años y sigue en casa. ¡TODAS A POR ÉL!', t: this.time, color: '#ffe45c', long: 1 };
    this.audio.fanfare();
    this.ctx.vibrate('all', [80, 50, 80, 50, 200]);
  }

  free() {
    for (let i = 0; i < 40; i++) {
      const q = { x: rand(-X + 1, X - 1), z: rand(Z0 + 0.8, Z1 - 0.8) };
      if (!solidAt(this.place, q.x, q.z, 0.8)) return q;
    }
    return { x: 0, z: Z1 - 0.6 };
  }

  newGoal(k) {
    k.path = null;
    if (k.kind === 'escondido') {
      const s = pick(this.solids.filter((q) => q !== k.spot && q.w > 1));
      k.spot = s;
      k.goal = { x: s.x + rand(-0.3, 0.3) * (s.w - 1), z: s.z - s.d / 2 - 0.65 };
    } else if (k.kind === 'patinete') {
      const side = k.x > 0 ? -1 : 1;
      k.goal = { x: side * (X - 1), z: this.free().z };
    } else k.goal = k.kind === 'mayor' ? { x: rand(-6, 6), z: rand(-1.5, 3) } : this.free();
    if (solidAt(this.place, k.goal.x, k.goal.z, 0.5)) k.goal = this.free();
  }

  /** Corre hacia su sitio por el camino más corto; true al llegar. */
  walk(k, speed, dt) {
    const r = k.kind === 'mayor' ? 0.6 : 0.42;
    k.path = k.path || route(this.place, k, k.goal, r);
    const to = k.path[0];
    const dx = to.x - k.x;
    const dz = to.z - k.z;
    const d = Math.hypot(dx, dz);
    if (k.path.length > 1) {
      // Dobla la esquina en cuanto ve libre el siguiente tramo.
      if (d < 0.12 || (d < 0.6 && !blocked(this.place, k, k.path[1], r - 0.04))) return void k.path.shift();
    } else if (d < 0.3) {
      k.path = null;
      return true;
    }
    const e = Math.min(1, 9 * dt);
    k.vx += ((dx / d) * speed - k.vx) * e;
    k.vz += ((dz / d) * speed - k.vz) * e;
    k.x += k.vx * dt;
    k.z += k.vz * dt;
    const s = solidAt(this.place, k.x, k.z, r - 0.06);
    if (s) {
      // Se ha desviado (un cholazo, un salto): fuera del mueble y a pensar otra ruta.
      const px = s.w / 2 + r - Math.abs(k.x - s.x);
      const pz = s.d / 2 + r - Math.abs(k.z - s.z);
      if (px < pz) k.x += (px + 0.01) * (Math.sign(k.x - s.x) || 1);
      else k.z += (pz + 0.01) * (Math.sign(k.z - s.z) || 1);
      k.path = null;
    }
    return false;
  }

  moveKid(k, dt) {
    k.t -= dt;
    if (k.y > 0 || k.vy > 0) {
      k.vy -= 17 * dt;
      k.y = Math.max(0, k.y + k.vy * dt);
      if (k.y === 0) k.vy = 0;
    }
    const v = Math.hypot(k.vx, k.vz);
    if (v > 0.4 && k.state !== 'ay') k.face = turn(k.face, Math.atan2(k.vx, k.vz), 10 * dt);
    k.run += v * dt;
    if (k.state === 'ay') {
      k.vx *= 1 - 3 * dt;
      k.vz *= 1 - 3 * dt;
      k.x += k.vx * dt;
      k.z += k.vz * dt;
      if (k.t > 0) return;
      k.state = 'huye';
      k.goal = { x: (k.x > 0 ? 1 : -1) * (X + 3), z: clamp(k.z, Z0 + 1, Z1 - 1) };
      k.path = null;
      return;
    }
    if (k.state === 'huye') {
      this.walk(k, 4.5, dt);
      if (Math.abs(k.x) > X + 2) k.gone = true;
      return;
    }
    if (k.state === 'para' || k.state === 'agacha') {
      k.vx *= 1 - Math.min(1, 9 * dt);
      k.vz *= 1 - Math.min(1, 9 * dt);
      if (k.state === 'para') k.face = turn(k.face, 0, 6 * dt); // se gira a hacer burla
      if (k.t <= 0) {
        k.state = 'corre';
        this.newGoal(k);
      }
    } else if (this.walk(k, Math.abs(k.x) > X - 1 ? 3.4 : SPEED[k.kind] * (k.scared > 0 ? 1.3 : 1), dt)) {
      if (k.kind === 'escondido') {
        k.state = 'agacha';
        k.t = rand(2, 3.6);
      } else if (k.kind !== 'patinete' && Math.random() < (k.kind === 'movil' ? 0.9 : k.kind === 'mayor' ? 1 : 0.45)) {
        k.state = 'para';
        k.t = k.kind === 'movil' ? rand(1.5, 3) : rand(1.6, 2.6);
      } else this.newGoal(k);
    }
    k.scared = Math.max(0, (k.scared || 0) - dt);
    if (k.kind === 'super' && k.y === 0 && k.state === 'corre' && Math.random() < dt * 0.7) k.vy = 6;
    if ((k.tauntT -= dt) < 0) {
      k.tauntT = rand(6, 14);
      if (this.phase === 'play' && k.kind !== 'movil') this.popup(k, k.kind === 'mayor' ? pick(['¡Una partida más!', '¿Qué hay de cenar?', '¡Que ya voy!']) : pick(TAUNT), '#ffffff', 1.1, true);
    }
    // Las ve venir: a veces salta. De la ráfaga no se libra nadie.
    for (const c of this.cholas) {
      if (c.down || c.kind === 'super' || k.seen.has(c.id) || Math.hypot(c.x - k.x, c.z - k.z) > 2.7) continue;
      k.seen.add(c.id);
      if (!mocking(k) && Math.random() < DODGE[k.kind]) k.vy = 7;
    }
  }

  // --------------------------------------------------------------- entradas
  input(id, d) {
    const p = this.players.find((q) => q.id === id);
    if (p && d) this.press(p, d.b, d);
  }

  press(p, b, d = {}) {
    if (this.phase !== 'play') return;
    if (b === 'super') this.unleash(p);
    else if (b === 'dibuja') p.draw = gesture(d);
    else if (b === 'suelta') p.draw = null;
    else if (b === 'tira') {
      p.draw = null;
      this.swipe(p, gesture(d));
    }
  }

  // Teclado (jugador 1): A/D giran, espacio tira, Q/E tiran con efecto, W súper.
  key(e, down) {
    const k = { arrowleft: 'a', arrowright: 'd', arrowup: 'w' }[e.key.toLowerCase()] || e.key.toLowerCase();
    if (!'ad qew'.includes(k)) return;
    e.preventDefault?.();
    const p = this.players[0];
    this.keys = this.keys || {};
    this.keys[k] = down;
    if (!down || e.repeat) return;
    p.keyboard = true;
    p.turn = p.turn || 0;
    if (k === 'w') this.press(p, 'super');
    else if (k !== 'a' && k !== 'd') this.swipe(p, { a: p.turn, c: { q: -1.2, e: 1.2 }[k] || 0 });
  }

  playersChanged() {}

  // --------------------------------------------------------------- puntería
  /** Sus nietos y el mayor, si están en pie y a la vista. */
  targets(p) {
    return this.kids.filter((k) => (k.owner === p || !k.owner) && k.state !== 'ay' && k.state !== 'huye' && Math.abs(k.x) < X);
  }

  /** Gesto en la pantalla (0 = hacia arriba, + = derecha) → rumbo en el suelo. */
  heading(p, a) {
    const q = hand(p);
    return this.renderer ? this.renderer.heading(q.x, FLY_Y, q.z, a) : Math.atan2(-Math.cos(a) / 0.6, Math.sin(a));
  }

  /** Rumbo y giro de la chola para un gesto, con su poquito de ayuda. */
  solve(p, { a, c }) {
    const a0 = this.heading(p, a);
    const turn0 = c ? wrap(this.heading(p, a + c) - a0) : 0;
    let best = { a: a0, c: turn0, cost: Infinity };
    for (const f of turn0 ? [1, 0.8, 1.2, 0.6, 1.4] : [1]) {
      for (let i = -6; i <= 6; i++) {
        const cost = Math.abs(i) / 6 + Math.abs(f - 1) * 1.5;
        if (cost >= best.cost) continue;
        const t = { a: a0 + (i / 6) * HELP, c: turn0 * f, cost };
        const { kid } = this.trace(p, t);
        if (kid && (!kid.owner || kid.owner === p)) best = { ...t, kid };
      }
    }
    return best;
  }

  /** Vuelo imaginario: a quién le daría y, si `pts`, por dónde pasa. */
  trace(p, t, pts) {
    const q = hand(p);
    const step = 0.3;
    const v = speed(t.c);
    for (let s = 0; s < RANGE; s += step) {
      const a = bearing(t, s);
      q.x += Math.cos(a) * step;
      q.z += Math.sin(a) * step;
      pts?.push({ x: q.x, z: q.z });
      if (outside(q) || solidAt(this.place, q.x, q.z, 0.05, flyY(s))) break;
      for (const k of this.kids) {
        if (k.state === 'ay' || k.state === 'huye') continue;
        const w = k.state === 'corre' ? s / v : 0;
        const r = HIT_R + (k.kind === 'mayor' ? 0.35 : 0) - 0.15;
        if (Math.abs(k.x + k.vx * w - q.x) < r && Math.hypot(k.x + k.vx * w - q.x, k.z + k.vz * w - q.z) < r) return { kid: k };
      }
    }
    return {};
  }

  /** El súper va a por el nieto que esté más cerca de donde se tiró por última vez. */
  follow(p, dt) {
    const k = p.target;
    const ok = k && !k.gone && (p.burst || (k.state !== 'ay' && k.state !== 'huye' && Math.abs(k.x) < X + 1));
    if (!ok) {
      const d = (q) => Math.hypot(q.x - p.aim.x, q.z - p.aim.z);
      p.target = this.targets(p).sort((a, b) => d(a) - d(b))[0] || null;
    }
    if (!p.target || !p.burst) return;
    const e = Math.min(1, 16 * dt);
    p.aim.x += (p.target.x - p.aim.x) * e;
    p.aim.z += (p.target.z - p.aim.z) * e;
  }

  // --------------------------------------------------------------- cholazos
  swipe(p, g) {
    if (this.phase !== 'play') return;
    if (p.burst) {
      // En plena ráfaga, el dedo solo cambia de víctima.
      const q = hand(p);
      const a = this.heading(p, g.a);
      const off = (k) => Math.abs(wrap(Math.atan2(k.z - q.z, k.x - q.x) - a));
      p.target = this.targets(p).sort((k, l) => off(k) - off(l))[0] || p.target;
    } else if (p.hand) this.throwChola(p, this.solve(p, g));
    else p.queued = g; // sale en cuanto tenga otra en la mano
  }

  throwChola(p, t) {
    p.hand = false;
    p.queued = null;
    p.reloadT = RELOAD;
    if (p.charge < SUPER_AT && ++p.charge === SUPER_AT) {
      this.audio.item();
      this.ctx.vibrate(p.id, [40, 40, 120]);
      this.tell(p, '¡SÚPER CHOLAZO LISTO!');
    }
    const q = hand(p);
    p.aim = { x: q.x + Math.cos(t.a) * 9, z: q.z + Math.sin(t.a) * 9 };
    p.target = t.kid || null;
    this.launch({ p, kind: 'tira', a: t.a, path: t, curve: Math.abs(t.c) > 0.4, v: speed(t.c) });
    this.ctx.vibrate(p.id, 25);
    this.sendHud(p);
  }

  launch(c) {
    const q = hand(c.p);
    this.cholas.push({ id: ++this.nid, x: q.x, z: q.z, y: 2, t: 0, gone: 0, spin: 0, down: false, ...c });
    c.p.threwAt = this.time;
    c.p.stats.throws++;
    this.audio.whoosh();
  }

  unleash(p) {
    if (p.charge < SUPER_AT || p.burst) return;
    p.charge = 0;
    p.queued = null;
    p.burst = { n: SUPER_N, t: 0 };
    p.mood = 1.5;
    this.popup({ x: p.gx, z: GZ, y: 1.6 }, '¡SÚPER CHOLAZO!', p.color, 1.4);
    this.audio.dash(1);
    this.ctx.vibrate(p.id, [60, 40, 60, 40, 60, 40, 60, 40, 60, 40, 60, 40, 60, 40, 300]);
    this.sendHud(p);
  }

  /** Una chola de la ráfaga: rodea lo que haga falta y sigue a su nieto. */
  volley(p) {
    const off = { x: rand(-0.35, 0.35), z: rand(-0.3, 0.3) };
    const k = p.target;
    const to = { x: (k || p.aim).x + off.x, z: (k || p.aim).z + off.z };
    p.side *= -1;
    const path = bend(this.place, hand(p), to, p.side * rand(0.1, 0.42));
    this.launch({ p, kind: 'super', kid: k, off, to, path, dist: path.at(-1).s, shift: { x: 0, z: 0 }, lob: rand(0.3, 1.6), v: 19, a: Math.atan2(path[1].z - path[0].z, path[1].x - path[0].x) });
  }

  // ------------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    for (const q of this.particles) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      q.vy -= 14 * dt;
      q.y = Math.max(0.05, q.y + q.vy * dt);
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const p of this.players) {
      if (p.keyboard) p.draw = { a: p.turn, c: 0 };
      if (!p.draw || p.burst || this.phase !== 'play') p.line = null;
      else if (!p.line || this.time - p.line.t > 0.05) {
        const t = this.solve(p, p.draw);
        const pts = [];
        this.trace(p, t, pts);
        p.line = { t: this.time, pts, kid: t.kid };
        p.aim = { x: pts.at(-1).x, z: pts.at(-1).z };
      }
    }
    if ((this.hudT -= dt) <= 0) {
      this.hudT = 0.1;
      for (const p of this.players) this.sendHud(p);
    }
  }

  tick(dt) {
    if (this.phase === 'results') return;
    for (const k of this.kids) this.moveKid(k, dt);
    this.kids = this.kids.filter((k) => !k.gone);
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
        this.audio.go();
        this.banner = { text: '¡A CHOLAZOS!', t: this.time, color: '#ff7ac0' };
        this.ctx.vibrate('all', 120);
      }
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
    this.clock -= dt;
    if (this.clock < 5 && Math.ceil(this.clock) < before && this.clock > 0) this.audio.tick();
    if (this.roundN === PLACES.length - 1 && !this.boss && this.clock < BOSS_AT) this.spawnBoss();
    for (const p of this.players) {
      this.follow(p, dt);
      if (p.keyboard) p.turn = clamp(p.turn + ((this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0)) * 1.6 * dt, -1.45, 1.45);
      if (!p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      p.mood -= Math.sign(p.mood) * Math.min(Math.abs(p.mood), dt);
      if (p.burst) {
        if ((p.burst.t -= dt) <= 0) {
          p.burst.t += SUPER_GAP;
          this.volley(p);
          this.shake = Math.min(0.5, this.shake + 0.06);
          if (--p.burst.n <= 0) {
            p.burst = null;
            p.hand = false;
            p.reloadT = RELOAD;
            this.sendHud(p);
          }
        }
        continue;
      }
      if (p.hand || (p.reloadT -= dt) > 0) continue;
      p.hand = true;
      if (p.queued) this.swipe(p, p.queued);
    }
    for (const q of this.due) if ((q.t -= dt) <= 0) this.spawn(q.p);
    this.due = this.due.filter((q) => q.t > 0);
    for (const c of this.cholas) this.moveChola(c, dt);
    this.crossCholas();
    this.cholas = this.cholas.filter((c) => !c.dead);
    if (this.clock <= 0) this.endRound();
  }

  moveChola(c, dt) {
    c.t += dt;
    c.spin += dt * (c.curve ? 30 : 20);
    if (c.down) {
      c.vy -= 20 * dt;
      c.y = Math.max(0.08, c.y + c.vy * dt);
      if (c.y > 0.08) {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
      }
      if (c.t > (c.kind === 'super' ? 0.7 : 1.1)) c.dead = true;
      return;
    }
    c.gone += c.v * dt;
    if (c.kind === 'tira') {
      c.a = bearing(c.path, c.gone);
      c.x += Math.cos(c.a) * c.v * dt;
      c.z += Math.sin(c.a) * c.v * dt;
      c.y = flyY(c.gone);
    } else {
      c.u = Math.min(1, c.gone / c.dist);
      const { x, z } = c;
      const k = c.kid;
      if (k && !k.gone) c.shift = { x: k.x + c.off.x - c.to.x, z: k.z + c.off.z - c.to.z };
      const q = along(c.path, c.gone);
      const w = c.u * c.u;
      c.x = q.x + c.shift.x * w;
      c.z = q.z + c.shift.z * w;
      c.y = height(c.u, c.lob) + (k ? k.y * w : 0);
      c.a = Math.atan2(c.z - z, c.x - x);
    }
    for (const k of this.kids) {
      // La ráfaga sigue haciendo botar al suyo aunque ya haya caído.
      if (k.state === 'huye' || (k.state === 'ay' && !(c.kind === 'super' && k === c.kid))) continue;
      const big = k.kind === 'mayor';
      const top = k.y + (big ? 2.4 : k.state === 'agacha' ? 1.1 : 1.6);
      if (Math.hypot(k.x - c.x, k.z - c.z) < HIT_R + (big ? 0.35 : k === c.path.kid ? 0.3 : 0) && c.y < top && c.y > k.y - 0.35) return this.hitKid(c, k);
    }
    const s = c.kind === 'tira' && solidAt(this.place, c.x, c.z, 0.05, c.y);
    if (s) {
      s.hitAt = this.time;
      this.drop(c);
      this.miss(c);
      this.audio.clack(0.7);
      if (this.time > (s.oopsT || 0)) {
        s.oopsT = this.time + 2.5;
        this.popup({ x: s.x, z: s.z, y: s.h }, OOPS[s.kind], '#ffffff', 0.9, true);
      }
      this.burst(c.x, c.y, c.z, { maceta: '#ff4d6d', fuente: '#9fe4ff', helados: '#ffb0d8', arbol: '#ffe45c', cena: '#ffb347' }[s.kind] || '#ffffff', 12, 4);
      return;
    }
    if (c.kind === 'tira' ? c.gone > RANGE || outside(c) : c.gone > c.dist) {
      this.drop(c, 0.35);
      this.miss(c);
      this.audio.clack(0.4);
      this.burst(c.x, 0.1, c.z, '#fff3d0', 6, 2);
    }
  }

  drop(c, keep = -0.25) {
    Object.assign(c, { down: true, t: 0, vy: 3, vx: Math.cos(c.a) * c.v * keep, vz: Math.sin(c.a) * c.v * keep });
  }

  /** Chola que no le da a nadie: rompe la racha. */
  miss(c) {
    const { p } = c;
    // Si el suyo ya había caído cuando llegó, no es culpa suya.
    if (c.kind === 'super' || ['ay', 'huye'].includes(c.path.kid?.state)) return;
    if (mult(p) > 1) {
      this.audio.denied();
      this.popup({ x: p.gx, z: GZ, y: 1.6 }, 'Adiós racha…', '#d8d4ee', 1);
      this.tell(p, 'Has fallado: adiós racha');
    }
    p.streak = 0;
  }

  hitKid(c, k) {
    const p = c.p;
    const dx = Math.cos(c.a);
    const dz = Math.sin(c.a);
    const superb = c.kind === 'super';
    this.drop(c);
    this.audio.smash();
    this.audio.bump(superb ? 0.6 : 0.9);
    this.shake = Math.min(0.7, this.shake + (superb ? 0.1 : 0.22));
    this.burst(k.x, k.y + 1, k.z, p.color, superb ? 6 : 12, 5);
    p.stats.hits++;
    if (k.owner && k.owner !== p) {
      // El del vecino: medio punto, y su abuela se pica.
      this.score(p, 0.5);
      p.stats.wrong++;
      k.owner.mood = -1.2;
      k.scared = 1.5;
      if (k.y === 0) k.vy = 5;
      this.popup(k, '¡TÚ NO ERES MI ABUELA! +½', p.color, 1.2);
      this.tell(p, `¡Al nieto de ${k.owner.name}! +½`);
      return;
    }
    if (k.state === 'ay') {
      // Rebote de la ráfaga.
      this.score(p, 0.5);
      k.combo = (k.combo || 1) + 1;
      k.t = 1.1;
      k.vy = 4.2;
      k.vx = dx * 1.2;
      k.vz = dz * 1.2;
      this.popup(k, `¡FUM! ×${k.combo}`, p.color, 0.9);
      return;
    }
    const mock = mocking(k);
    if (!superb && (++p.streak === 5 || p.streak === 10)) {
      this.audio.item();
      this.popup({ x: p.gx, z: GZ, y: 1.6 }, `¡RACHA ×${mult(p)}!`, '#ffb02e', 1.3);
    }
    const pts = (VALUE[k.kind] + (c.curve ? 1 : 0) + (mock ? MOCK : 0)) * (superb ? 1 : mult(p));
    const down = --k.hp <= 0;
    const bonus = down && k.kind === 'mayor' ? 5 : 0;
    this.score(p, pts + bonus);
    p.mood = Math.max(p.mood, 1);
    if (down) {
      Object.assign(k, { state: 'ay', t: 1.1, combo: 1, vx: dx * (superb ? 1.5 : 5), vz: dz * (superb ? 1.5 : 5), vy: 5.5 });
      if (k.owner) this.due.push({ p: k.owner, t: 0.8 });
    } else Object.assign(k, { vx: 0, vz: 0, vy: k.y > 0 ? k.vy : 2.4 });
    if (bonus) {
      this.audio.fanfare();
      this.shake = 1;
    }
    this.popup(k, `${bonus ? '¡A BUSCAR PISO!' : mock ? '¡POR LISTO!' : c.curve ? '¡CON EFECTO!' : pick(AY)} +${pts + bonus}`, p.color, 1.2);
    this.tell(p, `¡A ${k.name.toUpperCase()}! +${pts + bonus}`);
    this.ctx.vibrate(p.id, [40, 30, 90]);
  }

  score(p, n) {
    p.score += n;
    p.round += n;
  }

  tell(p, text) {
    p.last = [p.last[0] + 1, text];
    this.sendHud(p);
  }

  crossCholas() {
    const cs = this.cholas.filter((c) => !c.down);
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) {
        const [a, b] = [cs[i], cs[j]];
        if (a.p === b.p || a.kind === 'super' || b.kind === 'super' || Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) > 0.6 || a.t < 0.25 || b.t < 0.25) continue;
        this.drop(a);
        this.drop(b);
        this.audio.clack(1);
        this.popup({ x: a.x, z: a.z, y: a.y }, '¡CHOLA CONTRA CHOLA!', '#ffffff', 1);
        this.burst(a.x, a.y, a.z, '#ffffff', 16, 6);
      }
    }
  }

  // --------------------------------------------------------------------- IA
  think(p, dt) {
    const ai = p.ai;
    if (p.burst || !p.hand || (ai.wait -= dt) > 0) return;
    ai.wait = rand(0.25, 0.9);
    if (p.charge >= SUPER_AT && Math.random() < 0.5) return this.unleash(p);
    const list = this.targets(p);
    const k = list.find((q) => mocking(q) && Math.random() < 0.6) || pick(list);
    if (!k) return;
    const t = this.reach(p, k);
    // Pulso de bot: unas veces le tiembla más que otras.
    if (t) this.throwChola(p, { a: t.a + (rand(-1, 1) + rand(-1, 1)) * 0.11, c: t.c * rand(0.85, 1.15) });
  }

  /** Busca un tiro que llegue a `k`: recto si se puede y, si no, con efecto. */
  reach(p, k) {
    const q = hand(p);
    const a0 = Math.atan2(k.z - q.z, k.x - q.x);
    for (const c of [0, 0.7, -0.7, 1.2, -1.2, 1.7, -1.7]) {
      for (let i = 0; i < 16; i++) {
        const t = { a: a0 - c * 0.45 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.07, c };
        if (this.trace(p, t).kid === k) return t;
      }
    }
    return null;
  }

  // --------------------------------------------------------------- efectos
  burst(x, y, z, color, n, v) {
    for (let i = 0; i < n && this.particles.length < 300; i++) {
      const a = rand(0, TAU);
      const s = rand(0.2, 1) * v;
      const life = rand(0.3, 0.8);
      this.particles.push({ x, y, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rand(1, 2) * Math.sqrt(v) * 1.3, life, max: life, color, size: rand(0.1, 0.24) });
    }
  }

  popup(at, text, color, t = 1.1, small = false) {
    if (small && this.popups.filter((q) => q.small).length > 2) return;
    this.popups = this.popups.filter((q) => q.at !== at);
    this.popups.push({ at, x: at.x, z: at.z, y: at.y || 0, text, color, t, t0: t, small });
  }

  sendHud(p) {
    if (p.isBot) return;
    const data = {
      st: this.phase === 'play' ? 'juega' : 'espera',
      pts: txt(p.score),
      x: mult(p),
      sup: p.burst ? -1 : p.charge / SUPER_AT,
      ev: p.last[0],
      msg: p.last[1],
      n: Math.floor(this.time),
    };
    const json = JSON.stringify(data);
    if (this.hudSent.get(p.id) === json) return;
    this.hudSent.set(p.id, json);
    this.ctx.hud(p.id, data);
  }

  // ---------------------------------------------------------------- dibujo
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
      g.fillStyle = '#4a1f3a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Las abuelas se están peinando… 💇‍♀️', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
    if (this.phase === 'results') drawPodium(g, w, h, '🩴 ¡TODOS CASTIGADOS! 🩴', this.ranking(), (p) => `${txt(p.score)} puntos · ${p.stats.hits} de ${p.stats.throws} cholazos`);
  }
}

const wrap = (a) => a - Math.round(a / TAU) * TAU;
/** Gira `a` hacia `b`; `fixed` = paso máximo en rad, si no, fracción. */
function turn(a, b, k, fixed) {
  const d = wrap(b - a);
  return a + (fixed ? clamp(d, -k, k) : d * Math.min(1, k));
}

/** De la red llega cualquier cosa: ángulo hacia arriba y giro, acotados. */
const gesture = (d) => ({ a: clamp(Number(d.a) || 0, -1.5, 1.5), c: clamp(Number(d.c) || 0, -2, 2) });
const hand = (p) => ({ x: p.gx + 0.45, z: GZ - 0.6 });
const outside = (q) => Math.abs(q.x) > X + 2 || q.z < Z0 - 1.8 || q.z > GZ + 1;
const speed = (c) => FAST - Math.min(3, Math.abs(c) * 2);
/** Rumbo tras `s` metros: sale recta y luego gira. */
const bearing = (t, s) => t.a + t.c * clamp((s - BEND[0]) / (BEND[1] - BEND[0]), 0, 1);
/** Baja de la mano al pecho del nieto y sigue rasante. */
const flyY = (s) => 2 - (2 - FLY_Y) * Math.min(1, s / 3.5);

/** Altura en la ráfaga según lo recorrido (u de 0 a 1). */
const height = (u, lob) => 2 - 1.4 * u + 4 * lob * u * (1 - u);

/** Curva de `a` a `b` que rodea los muebles; `k` = cuánto se abre si no hay
 *  ninguno. Devuelve puntos { x, z, s } con s = metros recorridos. */
function bend(place, a, b, k) {
  const pts = [a, ...route(place, a, b, 0.38)];
  if (pts.length === 2) pts.splice(1, 0, { x: (a.x + b.x) / 2 - (b.z - a.z) * k, z: (a.z + b.z) / 2 + (b.x - a.x) * k });
  const out = [{ x: a.x, z: a.z, s: 0 }];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1] || pts[i], pts[i], pts[i + 1], pts[i + 2] || pts[i + 1]];
    for (let j = 1; j <= 12; j++) {
      const t = j / 12;
      const f = (n) => 0.5 * (2 * p1[n] + (p2[n] - p0[n]) * t + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * t * t + (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * t ** 3);
      const q = { x: f('x'), z: f('z') };
      const o = out.at(-1);
      q.s = o.s + Math.hypot(q.x - o.x, q.z - o.z);
      out.push(q);
    }
  }
  return out;
}

function along(path, s) {
  let i = 1;
  while (i < path.length - 1 && path[i].s < s) i++;
  const [a, b] = [path[i - 1], path[i]];
  const t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}
