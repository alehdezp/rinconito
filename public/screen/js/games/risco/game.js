// CABRA AL RISCO — carrera montaña arriba, de repisa en repisa.
//
// - Deslizar el dedo salta a la repisa que haya en esa dirección; un gesto largo
//   prefiere las lejanas. Si ahí no hay ninguna, la cabra se despeña.
// - Anchas: seguras, y ahí se vuelve tras caerse. Estrechas: atajan, pero piden
//   puntería y solo aguantan un rato. Agrietadas: se rompen al poco de pisarlas.
// - Caer en una pequeña donde ya hay otra cabra la tira: testarazo.
// - El hinojo da un súper brinco, que también salva en plena caída.
// - Mientras se sube, una piedra cada pocos segundos rompe una repisa del camino
//   de otra cabra. Nunca le da a ella ni la deja sin salida, y desde la cima no se tira.
// - Llegar no es ganar: hay que clavar la bandera, que no se ve hasta estar puesta.
import { TAU, clamp, rand, pick, drawPodium } from '../common.js';
import { H, MOUNTAINS, REACH, SAFE, buildLedges, gap, wallZ } from './mountains.js';
import { BREEDS, GEAR, GOATS, LISTS } from './looks.js';

const STEP = 1 / 120;
const PICK_T = 30;
export const PANORAMA = 3.4;
export const INTRO = [12.4, 6.6, 6.6]; // montaña entera, (instrucciones) y 3, 2, 1
export const SCORE_T = 7;
const LIMIT = 110;
const LAST_CALL = 25; // s que quedan cuando llega la primera
export const POINTS = [5, 3, 2, 1];
export const HOLD = 2.6; // s que se aguanta en una estrecha
const HOLD_BAD = 1.5; // si se cae en ella de refilón
const BREAK = 1.2;
const REGROW = 4;
const FALL_T = 1.1;
const SOUL_T = 1;
export const BLOWS = 3; // golpes para clavar la bandera
const STONE_CD = 6; // s entre piedras
const STONE_T = 1.1; // s que vuela
const PEACE = 7; // s sin que le rompan nada a la misma cabra
const TOL = { meseta: 0.32, cima: 0.36, ancha: 0.3, suelta: 0.23, estrecha: 0.17 }; // rad que se perdonan
const AY = ['¡BEEEEE…!', '¡AY, MI MADRE!', '¡QUE ME CAIGOOO!', '¡ÑOOOS!', '¡ADIÓS, MUNDO CRUEL!'];

const memory = new Map(); // lo que eligió cada uno, para la revancha

const wrap = (a) => a - Math.round(a / TAU) * TAU;
const num = (v, a, b) => clamp(Number(v) || 0, a, b);
/** Punto de la parábola, un poco separado de la pared. */
export const along = (j, u) => ({ x: j.x0 + (j.x1 - j.x0) * u, y: j.y0 + (j.y1 - j.y0) * u + 4 * j.h * u * (1 - u), z: j.z0 + (j.z1 - j.z0) * u + Math.sin(u * Math.PI) * 0.7 });
/** De la red llega cualquier cosa. a: 0 = arriba, + = derecha; l: largo del gesto, 0..1. */
const gesture = (d) => ({ a: num(d.a, -Math.PI, Math.PI), l: num(d.l, 0, 1) });

export default class Risco {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.map((p, i) => ({
      ...p,
      i,
      look: memory.get(p.id) || { breed: i % BREEDS.length, coat: (i * 3 + Math.floor(rand(0, 3))) % GOATS.length, gear: p.isBot ? 1 + Math.floor(rand(0, GEAR.length - 1)) : 0 },
      ready: false,
      total: 0,
      wins: 0,
      last: [0, ''],
      stats: { deaths: 0, knocks: 0, flags: 0 },
      keyboard: false,
    }));
    this.roundN = -1;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.particles = [];
    this.popups = [];
    this.stones = [];
    this.hudSent = new Map();
    this.hudT = 0;
    this.renderer = null;
    this.setMountain(0);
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
    const list = LISTS[k];
    if (!list || p.ready) return;
    p.look = { ...p.look, [k]: (p.look[k] + (d < 0 ? -1 : 1) + list.length) % list.length };
    p.lookAt = this.time;
    this.audio.move();
  }

  surprise(p) {
    if (p.ready) return;
    p.look = { breed: Math.floor(rand(0, BREEDS.length)), coat: Math.floor(rand(0, GOATS.length)), gear: 1 + Math.floor(rand(0, GEAR.length - 1)) };
    p.lookAt = this.time;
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
    this.nextRound();
  }

  // ------------------------------------------------------------------- flujo
  setMountain(n) {
    this.mountain = MOUNTAINS[n];
    this.ledges = buildLedges(this.mountain);
    this.summit = this.ledges.find((l) => l.kind === 'cima');
    const start = this.ledges[0];
    const m = this.players.length;
    for (const p of this.players) {
      p.x = (p.i - (m - 1) / 2) * 2;
      Object.assign(p, { y: 0, z: start.z, home: p.x, ledge: start, safe: start, state: 'pie', face: p.x > 0 ? -1 : 1, t: 0, hold: null, stunT: 0, jump: null, queued: null, draw: null, plan: null, fennel: false, blows: 0, blowAt: -9, place: 0, best: 0, stoneT: 3, peaceT: 5, round: 0, ai: { wait: rand(0.1, 0.6) } });
    }
  }

  nextRound() {
    this.roundN++;
    this.setMountain(this.roundN);
    this.audio.music(this.mountain.music);
    this.clock = 0;
    this.closing = null;
    this.endIn = null;
    this.arrived = 0;
    this.stones = [];
    this.popups = [];
    this.particles = [];
    this.phase = 'intro';
    this.phaseT = INTRO[this.roundN];
    this.lastTick = 4;
    this.syncUi();
  }

  endRound() {
    const mult = this.roundN === MOUNTAINS.length - 1 ? 2 : 1;
    for (const p of this.players) {
      p.round = p.place ? POINTS[p.place - 1] * mult : 0;
      p.total += p.round;
      if (p.place === 1) p.wins++;
    }
    this.phase = 'score';
    this.phaseT = SCORE_T;
    this.stones = [];
    this.audio.win();
    this.syncUi();
  }

  /** Orden en la montaña: las que han llegado y luego por altura. */
  order() {
    return [...this.players].sort((a, b) => (a.place || 9) - (b.place || 9) || b.y - a.y);
  }

  ranking() {
    return [...this.players].sort((a, b) => b.total - a.total || b.wins - a.wins || a.stats.deaths - b.stats.deaths);
  }

  syncUi() {
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'pick') {
        this.ctx.ui(p.id, { layout: 'custom', name: 'cabras', key: 'elegir-risco', title: 'Elige tu cabra', rows: [['breed', 'Raza'], ['coat', 'Color'], ['gear', 'Accesorio']], hint: '' });
      } else if (this.phase === 'results') {
        const place = this.ranking().indexOf(p) + 1;
        const title = ['¡La reina del risco! 🏆', '¡A un brinco de ganar!', 'Cabra de medio monte', 'Mejor te quedas en el corral'][place - 1];
        const { deaths, knocks, flags } = p.stats;
        this.ctx.ui(p.id, { layout: 'results', place, title, text: `${p.total} puntos · ${flags} ${flags === 1 ? 'bandera' : 'banderas'} · ${deaths} ${deaths === 1 ? 'caída' : 'caídas'} · ${knocks} testarazos` });
      } else this.ctx.ui(p.id, { layout: 'custom', name: 'risco', key: `m${this.roundN}`, mountain: this.mountain.name });
    }
    this.hudSent.clear();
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
        this.audio[p.ready ? 'bleat' : 'move']();
      }
      return;
    }
    if (this.phase !== 'play') return;
    if (d.b === 'dibuja') p.draw = gesture(d);
    else if (d.b === 'suelta') p.draw = null;
    else if (d.b === 'salta') {
      p.draw = null;
      this.swipe(p, gesture(d));
    } else if (d.b === 'accion') this.action(p);
    else if (d.b === 'piedra') this.throwStone(p);
  }

  /** El botón hace lo que toque: súper brinco o clavar la bandera. */
  action(p) {
    if (this.phase !== 'play') return;
    if (p.state === 'cima') this.hammer(p);
    else this.superJump(p);
  }

  // Teclado (jugador 1): flechas o WASD dan la dirección, espacio salta, E es el botón y Q tira piedra.
  key(e, down) {
    const k = { ArrowLeft: 'a', ArrowRight: 'd', ArrowUp: 'w', ArrowDown: 's' }[e.key] || e.key.toLowerCase();
    if (!'wasd eq'.includes(k)) return;
    e.preventDefault?.();
    const p = this.players[0];
    this.keys = this.keys || {};
    this.keys[k] = down;
    if (!down || e.repeat) return;
    p.keyboard = true;
    if (this.phase === 'pick') {
      const move = { a: ['coat', -1], d: ['coat', 1], w: ['breed', 1], s: ['breed', -1], e: ['gear', 1] }[k];
      if (move) this.choose(p, ...move);
      else p.ready = !p.ready;
    } else if (this.phase !== 'play') return;
    else if (k === 'e') this.action(p);
    else if (k === 'q') this.throwStone(p);
    else if (k === ' ') {
      const x = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      const y = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
      if (p.state === 'cima') this.hammer(p);
      else this.swipe(p, { a: x || y ? Math.atan2(x, y || 0.35) : 0, l: 0.6, slack: 0.28 });
    }
  }

  playersChanged() {}

  // ------------------------------------------------------------------ saltos
  /** Repisas a las que llega de un salto. */
  reachable(p) {
    return this.ledges.filter((l) => l !== p.ledge && !l.gone && l.y - p.y < 4.7 && l.y - p.y > -4.6 && gap(l, p.x, p.y) <= REACH);
  }

  /** Qué repisa elige un gesto; sin `to`, salta al vacío. */
  solve(p, { a, l, slack = 0 }) {
    const want = 1.6 + l * 3.4;
    let best = null;
    for (const q of this.reachable(p)) {
      // Se prueban varios puntos de la repisa, tal como se ven en la tele.
      const half = Math.max(0, q.w / 2 - 0.3);
      let err = Infinity;
      let x = q.x;
      for (let i = -3; i <= 3; i++) {
        const at = q.x + (i / 3) * half;
        const e = Math.abs(wrap(this.seen(p, at, q.y, q.z) - a));
        if (e < err) [err, x] = [e, at];
      }
      if (err > TOL[q.kind] + slack) continue;
      const cost = err * 1.7 + Math.abs(gap(q, p.x, p.y) - want) * 0.1;
      if (!best || cost < best.cost) best = { to: q, x, y: q.y, clean: err < 0.09, cost };
    }
    return best || { x: p.x + Math.sin(a) * 4, y: p.y + Math.cos(a) * 4 };
  }

  /** Ángulo (0 = arriba, + = derecha) con que el jugador ve un punto desde su cabra. */
  seen(p, x, y, z) {
    return this.renderer?.seen(p, x, y, z) ?? Math.atan2(x - p.x, y - p.y);
  }

  swipe(p, g) {
    if (p.state === 'cima') return this.hammer(p); // cualquier gesto vale de golpe
    // Un gesto hecho justo antes de aterrizar vale para el salto siguiente.
    if (p.state === 'salta') p.queued = { g, t: this.time };
    if (p.state !== 'pie' || p.stunT > 0) return;
    this.leap(p, this.solve(p, g));
  }

  /** La parábola de un salto; el render la usa para dibujar los puntitos. */
  arc(p, plan, big = false) {
    const z = plan.to ? plan.to.z : wallZ(this.mountain, plan.x, plan.y) + 1.6;
    const d = Math.hypot(plan.x - p.x, plan.y - p.y);
    return { x0: p.x, y0: p.y, z0: p.z, x1: plan.x, y1: plan.y, z1: z, t: 0, T: big ? 1.05 : 0.34 + 0.055 * d, h: big ? 2.4 : 0.55 + 0.11 * d, to: plan.to || null, clean: plan.clean !== false, big };
  }

  leap(p, plan, big = false) {
    p.jump = this.arc(p, plan, big);
    if (Math.abs(plan.x - p.x) > 0.15) p.face = Math.sign(plan.x - p.x);
    p.state = 'salta';
    p.t = 0;
    p.hold = null;
    p.plan = null;
    if (p.ledge) this.burst(p.x, p.y + 0.1, p.z, '#cbb89a', 5, 2);
    p.ledge = null;
    if (big) {
      this.audio.dash(1);
      this.audio.bleat();
      this.popup(p, '¡SÚPER BRINCO!', '#a6ff6b', 1.1);
    } else this.audio.boing();
    this.ctx.vibrate(p.id, big ? [30, 30, 80] : 15);
  }

  superJump(p) {
    if (!p.fennel || !['pie', 'cae'].includes(p.state)) return;
    const roof = p.state === 'cae' ? p.fellY + 4 : p.y + 9.5;
    const to = this.ledges.filter((l) => SAFE.has(l.kind) && l !== p.ledge && l.y <= Math.max(roof, p.y + 3) && l.y - p.y < 13 && Math.abs(l.x - p.x) < 8).sort((a, b) => b.y - a.y)[0];
    if (!to || (p.state === 'pie' && to.y <= p.y)) return;
    p.fennel = false;
    p.stunT = 0;
    if (p.state === 'cae') this.tell(p, '¡Salvada por el hinojo!');
    this.leap(p, { to, x: clamp(p.x, to.x - to.w / 2 + 0.5, to.x + to.w / 2 - 0.5), y: to.y, clean: true }, true);
  }

  land(p) {
    const { to, clean } = p.jump;
    if (!to || to.gone) return this.fall(p, to ? '¡SE HA ROTO!' : null);
    p.jump = null;
    p.x = clamp(p.x, to.x - to.w / 2, to.x + to.w / 2);
    p.y = to.y;
    p.z = to.z;
    p.ledge = to;
    p.state = 'pie';
    p.t = 0;
    p.best = Math.max(p.best, p.y);
    this.audio.clack(0.35);
    this.burst(p.x, p.y + 0.1, p.z + 0.2, '#e8dcc4', 5, 1.8);
    if (SAFE.has(to.kind)) p.safe = to;
    else {
      // En las pequeñas solo cabe una.
      const q = this.players.find((o) => o !== p && o.ledge === to && o.state === 'pie');
      if (q) {
        p.stats.knocks++;
        this.audio.bump(1);
        this.shake = 0.5;
        this.popup(p, '¡TESTARAZO!', p.color, 1.2);
        this.tell(p, `¡Has tirado a ${q.name}!`);
        q.face = Math.sign(q.x - p.x) || 1;
        this.fall(q, null, p);
      }
      if (to.kind === 'suelta') {
        to.brokeAt = to.brokeAt ?? this.time + BREAK;
        this.audio.crumble();
      } else {
        p.hold = clean ? HOLD : HOLD_BAD;
        p.holdMax = HOLD;
        if (!clean) this.popup(p, '¡UY, CASI!', '#ffe45c', 0.7);
      }
    }
    if (to.item) {
      to.item = false;
      if (!p.fennel) {
        p.fennel = true;
        this.audio.munch();
        this.popup(p, '¡HINOJO!', '#a6ff6b', 1);
        this.tell(p, '¡Tienes un súper brinco!');
      }
    }
    if (to.kind === 'cima') {
      // Cada una a su sitio, para que no se tapen las banderas.
      const n = this.players.length;
      p.goal = to.x + (p.i - (n - 1) / 2) * (n > 1 ? 1.45 : 0);
      p.state = 'cima';
      p.blows = 0;
      this.popup(p, '¡AÚN NO! ¡CLÁVALA!', '#ffe45c', 1.4);
      this.ctx.vibrate(p.id, [60, 40, 60]);
      return;
    }
    const q = p.queued;
    p.queued = null;
    if (q && this.time - q.t < 0.4) this.swipe(p, q.g);
  }

  fall(p, why, by = null) {
    if (!['pie', 'salta'].includes(p.state)) return;
    p.state = 'cae';
    p.t = 0;
    p.fellY = p.ledge?.y ?? p.jump?.y0 ?? p.y;
    p.vx = p.jump ? (p.jump.x1 - p.jump.x0) * 0.5 : p.face * (by ? 3.5 : 0.8);
    p.vy = by ? 3 : 1;
    p.jump = null;
    p.ledge = null;
    p.hold = null;
    p.queued = null;
    p.stunT = 0;
    p.stats.deaths++;
    this.audio.bleat();
    this.popup(p, why || pick(AY), by ? by.color : '#ffffff', 1.1);
    this.ctx.vibrate(p.id, [100, 50, 200]);
    this.sendHud(p);
  }

  hammer(p) {
    if (p.state !== 'cima' || this.time - p.blowAt < 0.12) return;
    p.blowAt = this.time;
    p.blows++;
    this.audio.clack(1);
    this.audio.bump(0.8);
    this.shake = Math.min(0.5, this.shake + 0.2);
    this.burst(p.x + 0.5, p.y + 0.1, p.z + 0.4, '#e8dcc4', 10, 3);
    this.ctx.vibrate(p.id, 40);
    if (p.blows < BLOWS) return;
    p.place = ++this.arrived;
    p.state = 'arriba';
    p.t = 0;
    p.stats.flags++;
    this.popup(p, p.place === 1 ? '¡BANDERA ARRIBA! 🏆' : `¡${p.place}ª EN LA CIMA!`, p.color, 2);
    this.ctx.vibrate(p.id, [60, 40, 60, 40, 200]);
    for (const c of ['#ffffff', '#1f7fd0', '#ffd400', p.color]) this.burst(p.x + 0.5, p.y + 2, p.z, c, 14, 6);
    if (p.place === 1) {
      this.closing = LAST_CALL;
      this.audio.fanfare();
    } else this.audio.win();
  }

  // ----------------------------------------------------------------- piedras
  /** Repisa que se le puede romper a una cabra sin cerrarle el paso, o undefined. */
  spoil(q) {
    const from = q.ledge || (q.state === 'salta' ? q.jump.to : q.safe);
    if (!from) return;
    const up = this.reachable({ ledge: from, x: q.state === 'salta' ? q.jump.x1 : from.x, y: from.y }).filter((l) => l.y > from.y + 0.5 && l.brokeAt == null);
    if (up.length < 2) return;
    const busy = (l) => ['meseta', 'cima'].includes(l.kind) || this.stones.some((s) => s.to === l) || this.players.some((o) => o.ledge === l || o.jump?.to === l || (['cae', 'alma'].includes(o.state) && o.safe === l));
    const free = up.filter((l) => !busy(l));
    return free.find((l) => from.next.includes(l)) || free[0];
  }

  throwStone(p) {
    if (this.phase !== 'play' || p.stoneT > 0 || !['pie', 'salta'].includes(p.state)) return;
    // Primero a la que va justo delante; si no hay, a la que venga más cerca detrás.
    const far = (q) => (q.y > p.y ? q.y - p.y : 1000 + p.y - q.y);
    const list = this.players.filter((q) => q !== p && !q.place && q.state !== 'cima' && q.peaceT <= 0).sort((a, b) => far(a) - far(b));
    for (const q of list) {
      const to = this.spoil(q);
      if (!to) continue;
      p.stoneT = STONE_CD;
      q.peaceT = PEACE;
      this.stones.push({ to, by: p, foe: q, t: 0, r: 0.42, spin: rand(0, TAU), x0: p.x, y0: p.y + 0.6, z0: p.z + 0.4, x: p.x, y: p.y, z: p.z });
      this.audio.whoosh();
      this.popup(p, `¡PIEDRA PA’ ${q.name.toUpperCase()}!`, p.color, 1);
      this.tell(p, `Le rompes el camino a ${q.name}`);
      this.tell(q, `¡${p.name} te rompe una repisa!`);
      return;
    }
    this.tell(p, 'Ahora no hay a quién tirarle');
  }

  tickStones(dt) {
    for (const s of this.stones) {
      s.t += dt / STONE_T;
      const u = Math.min(1, s.t);
      const { to } = s;
      s.x = s.x0 + (to.x - s.x0) * u;
      s.y = s.y0 + (to.y - s.y0) * u + 4 * 3 * u * (1 - u);
      s.z = s.z0 + (to.z + 0.2 - s.z0) * u + Math.sin(u * Math.PI) * 2;
      s.spin += dt * 9;
      if (u < 1) continue;
      this.audio.smash();
      this.burst(s.x, s.y, s.z, '#8a7a6a', 14, 4);
      if (to.brokeAt == null) to.brokeAt = this.time;
    }
    this.stones = this.stones.filter((s) => s.t < 1);
  }

  mend(l) {
    l.gone = false;
    l.brokeAt = null;
  }

  // -------------------------------------------------------------- simulación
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
      q.vy -= 12 * dt;
      q.y += q.vy * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const p of this.players) p.plan = p.draw && p.state === 'pie' && this.phase === 'play' ? this.solve(p, p.draw) : null;
    if ((this.hudT -= dt) <= 0) {
      this.hudT = 0.1;
      for (const p of this.players) this.sendHud(p);
    }
  }

  tick(dt) {
    if (this.phase === 'results') return;
    if (this.phase === 'pick') return this.tickPick(dt);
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
        this.banner = { text: '¡PA’RRIBA!', t: this.time, color: '#a6ff6b' };
        this.ctx.vibrate('all', 120);
      }
      return;
    }
    if (this.phase === 'score') {
      this.phaseT -= dt;
      if (this.phaseT > 0) return;
      if (this.roundN + 1 < MOUNTAINS.length) return this.nextRound();
      this.phase = 'results';
      this.finished = true;
      this.audio.fanfare();
      this.syncUi();
      return;
    }
    this.clock += dt;
    for (const l of this.ledges) {
      if (l.brokeAt == null) continue;
      if (!l.gone && this.time >= l.brokeAt) {
        l.gone = true;
        this.audio.crumble();
        this.burst(l.x, l.y, l.z, '#a8825c', 14, 3);
        for (const p of this.players) if (p.ledge === l) this.fall(p, '¡SE HA ROTO!');
      } else if (l.gone && this.time > l.brokeAt + REGROW) {
        this.mend(l);
      }
    }
    for (const p of this.players) {
      if (!p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      this.move(p, dt);
    }
    this.elbows(dt);
    this.tickStones(dt);
    if (this.closing != null) {
      const before = Math.ceil(this.closing);
      this.closing -= dt;
      if (this.closing < 5 && Math.ceil(this.closing) < before && this.closing > 0) this.audio.tick();
    }
    const all = this.players.every((p) => p.place);
    if (all && this.endIn == null) this.endIn = 1.8;
    if (this.endIn != null) {
      if ((this.endIn -= dt) <= 0) this.endRound();
    } else if (this.clock > LIMIT || (this.closing != null && this.closing <= 0)) this.endRound();
  }

  move(p, dt) {
    p.t += dt;
    p.stunT = Math.max(0, p.stunT - dt);
    p.stoneT = Math.max(0, p.stoneT - dt);
    p.peaceT = Math.max(0, p.peaceT - dt);
    if (p.state === 'pie') {
      if (p.hold == null) return;
      const before = p.hold;
      p.hold -= dt;
      if (before > 0.9 && p.hold <= 0.9) this.ctx.vibrate(p.id, [30, 30, 30, 30, 30, 30, 30]);
      if (p.hold <= 0) this.fall(p, '¡SIN FUERZAS!');
    } else if (p.state === 'salta') {
      const j = p.jump;
      j.t = Math.min(j.T, j.t + dt);
      const u = j.t / j.T;
      Object.assign(p, along(j, u));
      if (u >= 1) this.land(p);
    } else if (p.state === 'cae') {
      p.vy = Math.max(-15, p.vy - 22 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += 1.5 * dt;
      if (p.t < FALL_T && p.y > 0) return;
      p.state = 'alma';
      p.t = 0;
      p.soul = { x: p.x, y: p.y, z: p.z, to: clamp(p.x, p.safe.x - p.safe.w / 2 + 0.6, p.safe.x + p.safe.w / 2 - 0.6) };
    } else if (p.state === 'alma') {
      const u = Math.min(1, p.t / SOUL_T);
      const k = u * u * (3 - 2 * u);
      const s = p.soul;
      p.x = s.x + (s.to - s.x) * k;
      p.y = s.y + (p.safe.y - s.y) * k + Math.sin(u * Math.PI) * 1.6;
      p.z = s.z + (p.safe.z - s.z) * k;
      if (u < 1) return;
      this.mend(p.safe); // por si se la han roto mientras volvía
      Object.assign(p, { state: 'pie', t: 0, ledge: p.safe, x: s.to, y: p.safe.y, z: p.safe.z, hold: null });
      this.audio.pop();
      this.sendHud(p);
    } else if (p.state === 'cima' || p.state === 'arriba') {
      const d = p.goal - p.x;
      p.x += clamp(d, -5 * dt, 5 * dt);
      if (Math.abs(d) > 0.05) p.face = Math.sign(d);
    }
  }

  /** En las anchas caben todas, pero no una encima de otra. */
  elbows(dt) {
    for (const p of this.players) {
      for (const q of this.players) {
        if (p.i >= q.i || p.state !== 'pie' || q.state !== 'pie' || p.ledge !== q.ledge) continue;
        const d = q.x - p.x;
        if (Math.abs(d) > 0.85) continue;
        const k = (d >= 0 ? 1 : -1) * 1.8 * dt;
        const l = p.ledge;
        p.x = clamp(p.x - k, l.x - l.w / 2 + 0.3, l.x + l.w / 2 - 0.3);
        q.x = clamp(q.x + k, l.x - l.w / 2 + 0.3, l.x + l.w / 2 - 0.3);
      }
    }
  }

  // ---------------------------------------------------------------------- IA
  think(p, dt) {
    const ai = p.ai;
    if ((ai.wait -= dt) > 0) return;
    if (p.state === 'cima') {
      ai.wait = rand(0.3, 0.5);
      return this.hammer(p);
    }
    if (p.state === 'cae' && p.fennel && Math.random() < 0.5) return this.superJump(p);
    ai.wait = rand(0.3, 0.75);
    if (p.state !== 'pie' || p.stunT > 0) return;
    if (p.fennel && Math.random() < 0.2) return this.superJump(p);
    if (p.stoneT <= 0 && Math.random() < 0.12) return this.throwStone(p);
    const skill = { ancha: 0.03, meseta: 0.02, cima: 0.01, suelta: 0.07, estrecha: 0.11 };
    const up = p.ledge.next.filter((l) => !l.gone);
    // Se ha desviado o se ha roto el camino: cualquiera que quede más arriba.
    const list = up.length ? up : this.reachable(p).filter((l) => l.y > p.y + 0.5);
    const to = pick(list);
    if (!to) return;
    if (gap(to, p.x, p.y) > REACH) {
      p.x += clamp(to.x - p.x, -0.6, 0.6); // se arrima al borde
      return;
    }
    if (Math.random() < skill[to.kind]) return this.leap(p, { x: to.x + (Math.random() < 0.5 ? -1 : 1) * (to.w / 2 + 1), y: to.y - 0.3 });
    const pad = Math.min(to.w / 2, 0.42);
    this.leap(p, { to, x: clamp(p.x, to.x - to.w / 2 + pad, to.x + to.w / 2 - pad), y: to.y, clean: Math.random() < 0.7 });
  }

  // ----------------------------------------------------------------- efectos
  burst(x, y, z, color, n, v) {
    for (let i = 0; i < n && this.particles.length < 380; i++) {
      const a = rand(0, TAU);
      const s = rand(0.2, 1) * v;
      const life = rand(0.35, 0.9);
      this.particles.push({ x, y, z, vx: Math.cos(a) * s, vz: Math.abs(Math.sin(a) * s), vy: rand(0.6, 1.6) * Math.sqrt(v) * 1.2, life, max: life, color, size: rand(0.08, 0.2) });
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

  altitude(p) {
    const [a, b] = this.mountain.alt;
    return Math.round(a + (b - a) * clamp(p.y / H, 0, 1));
  }

  sendHud(p) {
    if (p.isBot) return;
    let data;
    if (this.phase === 'pick') {
      const [b, c, g] = [BREEDS[p.look.breed], GOATS[p.look.coat], GEAR[p.look.gear]];
      data = { breed: [b.icon, b.name], coat: [c.fur, c.name], gear: [g.icon, g.name], ready: p.ready, left: Math.max(0, Math.ceil(this.phaseT)) };
    } else {
      const st = this.phase !== 'play' ? 'espera' : { pie: 'juega', salta: 'juega', cae: 'cae', alma: 'cae', cima: 'cima', arriba: 'arriba' }[p.state];
      data = { st, hin: p.fennel ? 1 : 0, golpes: BLOWS - p.blows, cd: Math.ceil(p.stoneT), pos: this.order().indexOf(p) + 1, alt: this.altitude(p), lugar: p.place, tiembla: p.hold != null && p.hold < 1.1 ? 1 : 0, ev: p.last[0], msg: p.last[1], n: Math.floor(this.time) };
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
      g.fillStyle = '#2b4a6b';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Levantando montañas… ⛰️', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
    if (this.phase === 'results') drawPodium(g, w, h, '🐐 ¡LAS REINAS DEL RISCO! ⛰️', this.ranking(), (p) => `${p.total} puntos · ${p.stats.flags} 🚩 · ${p.stats.deaths} ${p.stats.deaths === 1 ? 'caída' : 'caídas'}`);
  }
}
