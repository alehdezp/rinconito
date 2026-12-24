// CAMARERO LOCO — cañas, bandeja y un guachinche a reventar.
//
// - El móvil es la bandeja: la misma inclinación que te mueve hace resbalar las
//   cañas. A poca inclinación los vasos agarran; pasado grip(), resbalan; casi
//   plana (CALM), el camarero los recoloca. De ahí el ritmo: correr y nivelar.
// - Cuanto más tiempo te quedas en la barra, más cañas te cargan.
// - Pagan más las cañas llenas, los viajes con muchas y los pedidos rápidos.
// - El botón grita "¡CUIDADO QUE VOY!": aparta clientes, espanta a la cabra y
//   da un susto a los rivales que estén cerca.
import { TAU, INK, clamp, rand, pick, shade, roundRect, disc, label, drawBanner, drawScores, drawPodium } from './common.js';

const STEP = 1 / 120;
const W = 20; // sala (m)
const D = 11.2;
const BAR = 1.4; // fondo de la barra
const PR = 0.42; // radio del camarero
const VMAX = 5.6;
const MATCH = 150;
const RUSH = 30; // hora punta: últimos segundos, todo vale doble
const INTRO = 6.5;
const MAX_LOAD = 6;
const SHOUT_CD = 5;

// Inclinación a partir de la que resbalan: cuantos más vasos, antes.
const grip = (n) => 0.68 - 0.04 * n;
const CALM = 0.36; // por debajo, vuelven a su sitio
const SLIDE = 1.5;
const RECENTER = 0.85;

const TABLE_R = 0.74;
const SEAT_R = 0.28;
const SEAT_D = 1.06;
const SERVE = 2;
const TABLES = [
  { x: 2, y: 4.4 }, { x: 6.4, y: 5.9 }, { x: 13.6, y: 5.9 }, { x: 18, y: 4.4 },
  { x: 2, y: 8.5, far: true }, { x: 6.9, y: 9.5, far: true }, { x: 13.1, y: 9.5, far: true }, { x: 18, y: 8.5, far: true },
];
const BARRA_X = [4.6, 15.4]; // donde sale el barraquito
const LANES = [2.95, 7.7]; // por donde cruza la cabra
const STARS = [700, 1200, 1800]; // metas de la partida en solitario

// Sitio de cada vaso en la bandeja según cuántos haya (radio de bandeja = 1).
const HOMES = Array.from({ length: MAX_LOAD + 1 }, (_, n) => {
  if (n < 2) return [{ u: 0, v: 0 }];
  const ring = n === 6 ? 5 : n;
  const r = [0, 0, 0.3, 0.36, 0.45, 0.55, 0.64][n];
  const pts = Array.from({ length: ring }, (_, i) => ({ u: Math.sin((i / ring) * TAU) * r, v: -Math.cos((i / ring) * TAU) * r }));
  return n === 6 ? [...pts, { u: 0, v: 0 }] : pts;
});

const SKIN = ['#f1c9a0', '#e0ac7c', '#c98d5e', '#8d5a3b'];
const HAIR = ['#2a2025', '#5b3a24', '#8a8590', '#c9a04f', '#7a2e2a'];
const SHIRT = ['#e9e2cf', '#c9a6d6', '#8fb8b0', '#d9a07a', '#a7adc4', '#b8b27c'];
const OLE = ['¡OLEEE!', '¡ÑOS!', '¡AGÜITA!', '¡CHACHO!', '¡FUERTE DESASTRE!'];
const HIT = ['¡PERDONA!', '¡AY, MI NIÑO!', '¡CHACHO!', '¡MIRA PA’LANTE!'];

const SOLO_END = ['Hoy friegas tú los vasos…', '¡Contrato de prueba!', '¡Camarero de primera!', '¡La leyenda del guachinche!'];

const newLook = () => ({ skin: pick(SKIN), hair: pick(HAIR), shirt: pick(SHIRT), hat: Math.random() < 0.28, bun: Math.random() < 0.3, p: rand(0, 6) });
const len = Math.hypot;

// ------------------------------------------------- muebles y rutas de la IA
const SEATS = [Math.PI, 0, -Math.PI / 2]; // izquierda, derecha y detrás: el frente queda libre
const STATICS = TABLES.flatMap((t) => [
  { x: t.x, y: t.y, r: TABLE_R },
  ...SEATS.map((a) => ({ x: t.x + Math.cos(a) * SEAT_D, y: t.y + Math.sin(a) * SEAT_D, r: SEAT_R })),
]);
const CELL = 0.4;
const NX = Math.ceil(W / CELL);
const NY = Math.ceil(D / CELL);
const cellX = (i) => ((i % NX) + 0.5) * CELL;
const cellY = (i) => (Math.floor(i / NX) + 0.5) * CELL;
const GRID = Array.from({ length: NX * NY }, (_, i) => {
  const x = cellX(i);
  const y = cellY(i);
  if (y < BAR + PR || y > D - 0.4 || x < 0.45 || x > W - 0.45) return 0;
  const gap = Math.min(...STATICS.map((s) => len(s.x - x, s.y - y) - s.r - PR));
  return gap < 0.03 ? 0 : gap < 0.3 ? 1.7 : 1; // coste de pisar la celda
});

/** Distancia andando desde cada celda hasta las que cumplen `goal`. */
function flow(goal) {
  const dist = new Float64Array(NX * NY).fill(Infinity);
  const queue = [];
  GRID.forEach((c, i) => {
    if (c && goal(cellX(i), cellY(i))) {
      dist[i] = 0;
      queue.push(i);
    }
  });
  while (queue.length) {
    const i = queue.shift();
    for (const [j, d] of around(i)) {
      const nd = dist[i] + d * CELL * GRID[j];
      if (nd < dist[j] - 1e-9) {
        dist[j] = nd;
        queue.push(j);
      }
    }
  }
  return dist;
}

function around(i) {
  const x = i % NX;
  const y = Math.floor(i / NX);
  const out = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= NX || ny >= NY) continue;
      const j = ny * NX + nx;
      if (!GRID[j]) continue;
      if (dx && dy && (!GRID[y * NX + nx] || !GRID[ny * NX + x])) continue; // sin cortar esquinas
      out.push([j, dx && dy ? 1.414 : 1]);
    }
  }
  return out;
}
const FLOWS = {
  bar: flow((x, y) => y < 2.35),
  barra: BARRA_X.map((bx) => flow((x, y) => y < 2.35 && Math.abs(x - bx) < 0.7)),
  tables: TABLES.map((t) => flow((x, y) => len(x - t.x, y - t.y) < SERVE - 0.2)),
};

function clearPath(x0, y0, x1, y1) {
  const l = len(x1 - x0, y1 - y0) || 1;
  return STATICS.every((s) => {
    const f = clamp(((s.x - x0) * (x1 - x0) + (s.y - y0) * (y1 - y0)) / l / l, 0, 1);
    return len(x0 + (x1 - x0) * f - s.x, y0 + (y1 - y0) * f - s.y) > s.r + 0.32;
  });
}

// Recorrido de la conga: un lazo alrededor de las mesas del centro.
const CONGA = (() => {
  let pts = [[10, 3.15], [15.8, 3.15], [15.8, 7.75], [10, 7.75], [4.2, 7.75], [4.2, 3.15]];
  for (let k = 0; k < 3; k++) {
    pts = pts.flatMap((a, i) => {
      const b = pts[(i + 1) % pts.length];
      return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]];
    });
  }
  const segs = pts.map((a, i) => ({ a, b: pts[(i + 1) % pts.length] }));
  let total = 0;
  for (const s of segs) {
    s.at = total;
    total += s.l = len(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  }
  return { total, segs };
})();
function congaAt(s) {
  s = ((s % CONGA.total) + CONGA.total) % CONGA.total;
  const q = CONGA.segs.find((e) => s < e.at + e.l) || CONGA.segs[0];
  const f = (s - q.at) / q.l;
  return { x: q.a[0] + (q.b[0] - q.a[0]) * f, y: q.a[1] + (q.b[1] - q.a[1]) * f };
}

export default class Camarero {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    const n = ctx.participants.length;
    this.solo = n === 1;
    this.players = ctx.participants.map((p, i) => ({
      ...p,
      x: W / 2 + (i - (n - 1) / 2) * 2.4,
      y: 3,
      vx: 0,
      vy: 0,
      input: { x: 0, y: 0 },
      tilt: { x: 0, y: 0 }, // la bandeja sigue al móvil con un pelín de retraso
      glasses: [],
      points: 0,
      served: 0,
      broken: 0,
      spilled: 0,
      bestTrip: 0,
      trip: { n: 0, sum: 0, clean: true },
      loadT: 0.25,
      giveT: 0,
      shoutCd: 0,
      shoutT: 0,
      hitCd: 0,
      slip: 0,
      slipCd: 0,
      stun: 0,
      drip: 0,
      walk: 0,
      face: 1,
      hair: pick(HAIR),
      skin: pick(SKIN),
      hudIn: 0,
      hudLast: '',
      ai: { lean: rand(0.8, 1.08), load: pick([3, 3, 4, 4, 5]), care: rand(0.6, 0.74), react: rand(0.4, 0.8), noise: rand(0, 6), wild: 0, wildIn: rand(4, 12), think: rand(0, 0.4), stuck: 0, nudge: -9, ax: 0, ay: 0 },
    }));
    this.tables = TABLES.map((t, i) => ({
      ...t,
      i,
      order: null,
      rest: rand(0, 1.5),
      happy: 0,
      angry: 0,
      say: null,
      seats: SEATS.map((a) => ({ a, x: t.x + Math.cos(a) * SEAT_D, y: t.y + Math.sin(a) * SEAT_D, out: 0, vel: 0, warn: 0, hold: 0, look: newLook() })),
    }));
    this.npcs = [];
    for (let i = 0; i < 3; i++) this.addDancer(true);
    this.barmen = [{ x: 7, look: newLook() }, { x: 13, look: newLook() }];
    this.puddles = [];
    this.balls = [];
    this.goats = [];
    this.dog = null;
    this.special = null; // barraquito esperando en la barra
    this.flights = [];
    this.particles = [];
    this.popups = [];
    this.time = 0;
    this.clock = MATCH;
    this.acc = 0;
    this.shake = 0;
    this.phase = 'intro';
    this.phaseT = INTRO;
    this.calib = 1;
    this.orderIn = 0;
    this.chairIn = 9;
    this.ballIn = 26;
    this.goatIn = 42;
    this.dogIn = 14;
    this.specialIn = 18;
    this.crowdAt = [22, 45, 68, 92];
    this.congaS = 0;
    this.rush = false;
  }

  // ------------------------------------------------------------------ flujo
  start() {
    this.audio.music('bolas');
    this.syncUi();
  }

  destroy() {
    this.audio.stopMusic();
  }

  ranking() {
    return [...this.players].sort((a, b) => b.points - a.points || b.served - a.served || a.broken - b.broken);
  }

  stars(p) {
    return STARS.filter((s) => p.points >= s).length;
  }

  setBanner(text, sub, t, color) {
    this.banner = { text, sub, t, t0: t, color };
  }

  tell(text, color = '#fff', t = 3) {
    this.note = { text, color, t };
  }

  // ------------------------------------------------------------------ mandos
  syncUi() {
    for (const p of this.players) this.sendUi(p);
  }

  sendUi(p) {
    if (p.isBot) return;
    if (this.phase === 'results') {
      const place = this.ranking().indexOf(p) + 1;
      const st = this.stars(p);
      const title = this.solo
        ? SOLO_END[st]
        : ['¡Te llevas el bote! 🍻', '¡Por una caña!', 'Buena mano, malos pies', 'La fregona es toda tuya'][place - 1];
      this.ctx.ui(p.id, {
        layout: 'results',
        ...(this.solo ? {} : { place }),
        title: this.solo ? `${'⭐'.repeat(st) || '🧽'} ${title}` : title,
        text: `${p.points} € · ${p.served} servidas · ${p.broken} rotas`,
      });
      return;
    }
    this.ctx.ui(p.id, { layout: 'custom', name: 'camarero', key: 'bandeja', calib: this.calib });
    p.hudLast = '';
  }

  sendHud(p, dt) {
    if (p.isBot || (p.hudIn -= dt) > 0) return;
    p.hudIn = 0.1;
    const q = (v) => Math.round(v * 50) / 50;
    const data = {
      tray: p.glasses.map((c) => [c.id, q(c.u), q(c.v), q(c.fill), c.kind === 'barra' ? 1 : 0]),
      cd: Math.round((p.shoutCd / SHOUT_CD) * 20) / 20,
      grip: q(grip(p.glasses.length)),
      status: this.statusOf(p),
    };
    const key = JSON.stringify(data);
    if (key === p.hudLast) return;
    p.hudLast = key;
    this.ctx.hud(p.id, data);
  }

  statusOf(p) {
    if (this.phase === 'intro') return 'Sujeta el móvil plano, como una bandeja';
    if (this.phase === 'closing') return '¡Cerrado!';
    if (p.stun > 0) return '¡Culazo!';
    if (p.y < 2.5) return p.glasses.length >= MAX_LOAD ? '¡Llena! ¡Tira pa’lante!' : 'Te están cargando… ¡vete cuando quieras!';
    return p.glasses.length ? '¡A una mesa que pida!' : 'Bandeja vacía: ¡a la barra!';
  }

  input(id, data) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !data) return;
    if ('x' in data) {
      const x = clamp(Number(data.x) || 0, -1, 1);
      const y = clamp(Number(data.y) || 0, -1, 1);
      const m = Math.max(1, len(x, y));
      p.input = { x: x / m, y: y / m };
    }
    if (data.b === 'action' && data.down) this.shout(p);
  }

  // Teclado (jugador 1): WASD anda con cuidado, con Mayúsculas a tope, espacio grita.
  key(e, down) {
    const p = this.players[0];
    const k = e.key.toLowerCase();
    this.keys = this.keys || {};
    if (k === ' ') {
      e.preventDefault();
      p.keyboard = true;
      if (down && !e.repeat) this.shout(p);
      return;
    }
    if (!'wasd'.includes(k) && k !== 'shift') return;
    this.keys[k] = down;
    p.keyboard = true;
    const x = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
    const y = (this.keys.s ? 1 : 0) - (this.keys.w ? 1 : 0);
    const m = (this.keys.shift ? 1 : 0.6) / (len(x, y) || 1);
    p.input = { x: x * m, y: y * m };
  }

  playersChanged() {}

  // ---------------------------------------------------------------- acciones
  shout(p) {
    if (this.phase !== 'play' || p.shoutCd > 0 || p.stun > 0) return;
    p.shoutCd = SHOUT_CD;
    p.shoutT = 0.9;
    const base = 260 + p.slot * 45;
    [0, 0.13, 0.26].forEach((d, i) => this.audio.tone({ freq: base * [1, 1.25, 1.5][i], to: base * [1.1, 1.3, 1.1][i], dur: i === 2 ? 0.3 : 0.11, type: 'sawtooth', vol: 0.2, delay: d }));
    const v = len(p.vx, p.vy);
    for (const n of this.npcs) {
      const dx = n.x - p.x;
      const dy = n.y - p.y;
      const d = len(dx, dy) || 0.01;
      if (d > 3.4) continue;
      const k = 7 * (1 - d / 5);
      if (v > 0.8 && dx * p.vx + dy * p.vy > 0) {
        // A los de delante los aparta hacia el lado, no los lleva por delante.
        const side = Math.sign(p.vx * dy - p.vy * dx) || 1;
        n.ix += ((-p.vy / v) * side + (dx / d) * 0.2) * k;
        n.iy += ((p.vx / v) * side + (dy / d) * 0.2) * k;
      } else {
        n.ix += (dx / d) * k * 0.7;
        n.iy += (dy / d) * k * 0.7;
      }
      n.scared = 1;
    }
    for (const c of this.goats) {
      if (len(c.x - p.x, c.y - p.y) < 3.6 && Math.sign(p.x - c.x) === Math.sign(c.vx)) {
        c.vx *= -1;
        this.audio.bleat();
        this.popup(c.x, c.y, '¡BEEE!', '#fff');
      }
    }
    for (const t of this.tables) for (const s of t.seats) if (s.hold > 0 && len(t.x - p.x, t.y - p.y) < 3) s.hold = 0;
    for (const q of this.players) {
      const d = len(q.x - p.x, q.y - p.y);
      if (q === p || d > 2.5) continue;
      this.jolt(q, (q.x - p.x) / (d || 1), (q.y - p.y) / (d || 1), 0.2);
      this.popup(q.x, q.y, '¡QUÉ SUSTO!', q.color, 1, q.id);
      this.ctx.vibrate(q.id, [50, 30, 50]);
    }
  }

  /** Sacudida: `s` ≈ lo que se desplazan los vasos, en radios de bandeja. */
  jolt(p, dx, dy, s) {
    for (const c of p.glasses) {
      const k = s * rand(0.8, 1.2);
      c.ju += dx * k * 6;
      c.jv += dy * k * 6;
      c.su += dx * k * 16;
      c.sv += dy * k * 16;
    }
  }

  addGlass(p, kind = 'cana') {
    const at = HOMES[p.glasses.length + 1][p.glasses.length];
    this.glassId = (this.glassId || 0) + 1;
    p.glasses.push({ id: this.glassId, kind, u: at.u, v: at.v, ju: 0, jv: 0, sx: 0, sy: 0, su: 0, sv: 0, fill: 1, pop: 0.25 });
    if (p.trip.n) p.trip = { n: 0, sum: 0, clean: true };
    this.audio.noise({ dur: 0.16, vol: 0.12, type: 'bandpass', freq: 1300, to: 2600, q: 2 });
    this.audio.tone({ freq: 420 + p.glasses.length * 70, to: 560 + p.glasses.length * 80, dur: 0.12, type: 'sine', vol: 0.16 });
    this.ctx.vibrate(p.id, 20);
  }

  loadAtBar(p, dt) {
    const near = p.y < 2.5 && p.y > 0 && len(p.vx, p.vy) < 2.8 && p.stun <= 0;
    if (!near) {
      p.loadT = 0.25;
      return;
    }
    const sp = this.special;
    if (sp && p.glasses.length < MAX_LOAD && Math.abs(p.x - sp.x) < 0.95) {
      this.special = null;
      this.addGlass(p, 'barra');
      this.audio.item();
      this.popup(p.x, p.y, '¡EL BARRAQUITO!', '#ffd86b', 1.4);
      this.tell(`☕ ${p.name} lleva el barraquito: ¡a la mesa dorada!`, p.color);
    }
    if (p.glasses.length >= MAX_LOAD) return;
    p.loadT -= dt;
    if (p.loadT > 0) return;
    p.loadT = 0.34;
    this.addGlass(p);
    const b = this.barmen.reduce((a, c) => (Math.abs(c.x - p.x) < Math.abs(a.x - p.x) ? c : a));
    b.to = p.x;
    b.busy = 0.5;
  }

  serve(p, dt) {
    p.giveT -= dt;
    if (p.giveT > 0 || !p.glasses.length || p.stun > 0) return;
    for (const t of this.tables) {
      const o = t.order;
      if (!o || len(t.x - p.x, t.y - p.y) > SERVE) continue;
      const mine = p.glasses.filter((c) => c.kind === o.kind).sort((a, b) => b.fill - a.fill)[0];
      if (!mine) continue;
      p.giveT = 0.15;
      p.glasses.splice(p.glasses.indexOf(mine), 1);
      this.flights.push({ x0: p.x, y0: p.y, x1: t.x + rand(-0.3, 0.3), y1: t.y + rand(-0.2, 0.2), t: 0.3, kind: mine.kind, fill: mine.fill });
      const mult = this.rush ? 2 : 1;
      const pay = mine.fill > 0.9 ? 1 : Math.max(0.1, mine.fill);
      const base = mine.kind === 'barra' ? 40 : 10 + 2 * Math.min(6, p.trip.n);
      this.pay(p, Math.max(1, Math.round(base * pay)) * mult, t);
      if (mine.fill < 0.9) p.trip.clean = false;
      if (mine.fill < 0.35) t.say = { text: '¿Y LA CERVEZA?', t: 1.4 };
      p.trip.n++;
      p.served++;
      this.audio.tone({ freq: 900 * 1.122 ** Math.min(8, p.trip.n), dur: 0.12, type: 'triangle', vol: 0.3 });
      this.audio.clack(0.4);
      this.ctx.vibrate(p.id, 25);
      if (--o.n <= 0) {
        const tip = Math.round(2 + 20 * (o.t / o.t0)) * mult;
        this.pay(p, tip, t, '¡PROPINA!');
        t.order = null;
        t.rest = this.rush ? rand(0.6, 1.5) : rand(2.5, 5);
        t.happy = 2.2;
        this.audio.item();
      }
      if (!p.glasses.length && p.trip.n >= 3 && p.trip.clean) {
        this.pay(p, 10 * mult, p, '¡NI UNA GOTA!');
        this.audio.win();
        this.burst(p.x, p.y, 1.4, ['#ffd86b', '#fff', p.color], 18, 4);
      }
      return;
    }
  }

  pay(p, n, at, why) {
    p.points += n;
    p.trip.sum += n;
    p.bestTrip = Math.max(p.bestTrip, p.trip.sum);
    // Los cobros seguidos en el mismo sitio se suman en un solo rótulo.
    const key = `${p.id}@${at.i ?? 'yo'}`;
    const old = this.popups.find((q) => q.key === key);
    const sum = n + (old?.sum || 0);
    const text = `${why ? `${why} ` : ''}+${sum}`;
    if (old) Object.assign(old, { sum, text, t: why ? 1.5 : 1.1, t0: why ? 1.5 : 1.1 });
    else Object.assign(this.popup(at.x, at.y - 0.3, text, p.color, why ? 1.5 : 1.1, key), { sum });
  }

  smash(p, c, vx, vy) {
    p.broken++;
    p.trip.clean = false;
    const x = clamp(p.x + c.u * 0.8 + vx * 0.08, 0.3, W - 0.3);
    const y = clamp(p.y + c.v * 0.8 + vy * 0.08, BAR + 0.3, D - 0.3);
    this.wet(x, y, 0.35 + c.fill * 0.6);
    this.burst(x, y, 0.3, ['#ffffff', '#cfe9ff', c.kind === 'barra' ? '#a86a3c' : '#ffb52e'], 16, 4);
    this.audio.noise({ dur: 0.22, vol: 0.4, type: 'highpass', freq: 3500 });
    [2600, 3400, 2100].forEach((f, i) => this.audio.tone({ freq: f * rand(0.9, 1.1), dur: 0.12, type: 'triangle', vol: 0.16, delay: i * 0.035 }));
    if (this.time - (this.lastOle ?? -9) > 0.8) {
      // En cualquier bar decente, romper un vaso se celebra.
      this.lastOle = this.time;
      this.popup(x, y, pick(OLE), '#fff', 1.3);
      this.audio.noise({ dur: 0.7, vol: 0.18, type: 'bandpass', freq: 700, to: 1100, q: 0.8, delay: 0.1 });
      for (const n of this.npcs) if (len(n.x - x, n.y - y) < 5) n.cheer = 0.9;
    }
    this.shake = Math.min(0.6, this.shake + 0.22);
    this.ctx.vibrate(p.id, [90, 40, 90]);
  }

  wet(x, y, vol) {
    const near = this.puddles.find((q) => len(q.x - x, q.y - y) < 0.65);
    if (near) {
      near.r = Math.min(0.75, Math.sqrt(near.r ** 2 + vol * 0.22));
      near.t = 17;
      return;
    }
    this.puddles.push({ x, y, r: Math.min(0.65, 0.18 + Math.sqrt(vol * 0.17)), t: 17, seed: rand(0, 6) });
    if (this.puddles.length > 11) this.puddles.shift();
  }

  tumble(p) {
    p.stun = 0.95;
    p.slip = 0.5;
    this.popup(p.x, p.y, '¡CULAZO!', p.color, 1.4, p.id);
    this.audio.boing();
    this.audio.bump(1);
    for (const c of p.glasses.splice(0)) this.smash(p, { ...c, u: rand(-1.4, 1.4), v: rand(-1.4, 1.4) }, p.vx * 3, p.vy * 3);
  }

  // --------------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
    if (this.note && (this.note.t -= dt) <= 0) this.note = null;
    if (this.phase !== 'results') for (const p of this.players) this.sendHud(p, dt);
  }

  tick(dt) {
    for (const q of this.particles) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vz -= 11 * dt;
      q.z = Math.max(0, q.z + q.vz * dt);
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const f of this.flights) f.t -= dt;
    this.flights = this.flights.filter((f) => f.t > 0);
    if (this.phase === 'results') return;

    const before = Math.ceil(this.phaseT);
    this.phaseT -= dt;
    this.moveCrowd(dt);
    if (this.phase === 'intro') {
      if (this.phaseT <= 2 && this.calib === 1) {
        this.calib = 2; // última puesta a cero antes de empezar
        this.syncUi();
      }
      if (Math.ceil(this.phaseT) !== before && this.phaseT > 0 && this.phaseT < 3) this.audio.tick();
      if (this.phaseT <= 0) {
        this.phase = 'play';
        this.audio.go();
        this.setBanner('¡A SERVIR!', '', 1.2);
      }
      return;
    }
    if (this.phase === 'closing') {
      for (const p of this.players) {
        p.input = { x: 0, y: 0 };
        this.movePlayer(p, dt);
      }
      if (this.phaseT <= 0) {
        this.phase = 'results';
        this.finished = true;
        this.banner = null;
        this.audio.fanfare();
        this.syncUi();
      }
      return;
    }

    const c0 = Math.ceil(this.clock);
    this.clock -= dt;
    if (Math.ceil(this.clock) !== c0 && this.clock < 10 && this.clock > 0) this.audio.tick();
    if (!this.rush && this.clock <= RUSH) this.startRush();
    if (this.clock <= 0) {
      this.phase = 'closing';
      this.phaseT = 2.4;
      this.setBanner('¡CERRADO!', '¡Que aquí también dormimos!', 2.4, '#ff4757');
      this.audio.win();
      return;
    }
    this.direct(dt);
    for (const p of this.players) {
      if (!p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      this.movePlayer(p, dt);
      this.tickTray(p, dt);
      this.loadAtBar(p, dt);
      this.serve(p, dt);
    }
    this.collisions(dt);
  }

  startRush() {
    this.rush = true;
    this.setBanner('¡HORA PUNTA!', '¡Todo vale EL DOBLE y viene la CONGA!', 2.6, '#ff7a45');
    this.audio.fanfare();
    this.audio.music('race');
    for (let i = 0; i < 6; i++) {
      const at = congaAt(CONGA.total * 0.5 - i * 0.74);
      this.npcs.push({ kind: 'conga', i, ...at, vx: 0, vy: 0, ix: 0, iy: 0, ox: 0, oy: 0, r: 0.3, scared: 0, cheer: 0, look: { ...newLook(), party: true }, grow: 0 });
    }
    this.congaS = CONGA.total * 0.5;
    for (const t of this.tables) t.rest = Math.min(t.rest, rand(0.2, 2));
  }

  /** Pedidos, sillas, cabra, balón…: cada vez más seguido. */
  direct(dt) {
    const el = MATCH - this.clock;
    const heat = clamp(el / (MATCH - RUSH), 0, 1);

    this.orderIn -= dt;
    const open = this.tables.filter((t) => t.order);
    const want = this.rush ? 7 : Math.round(2 + this.players.length * 0.5 + heat * 1.4);
    if (this.orderIn <= 0 && open.length < want) {
      this.orderIn = open.length < 2 ? 0.25 : 0.7;
      const free = this.tables.filter((t) => !t.order && t.rest <= 0);
      if (free.length) {
        const t = pick(free);
        const time = rand(21, 27) - heat * 5;
        t.order = { kind: 'cana', n: t.far ? pick([2, 3, 4, 5]) : pick([1, 2, 2, 3]), t: time, t0: time };
        this.audio.tone({ freq: 700, dur: 0.08, type: 'triangle', vol: 0.12 });
      }
    }
    for (const t of this.tables) {
      t.rest -= dt;
      t.happy = Math.max(0, t.happy - dt);
      t.angry = Math.max(0, t.angry - dt);
      if (t.say && (t.say.t -= dt) <= 0) t.say = null;
      if (t.order && (t.order.t -= dt) <= 0) {
        if (t.order.kind === 'barra') this.special = null;
        t.order = null;
        t.rest = rand(3, 6);
        t.angry = 2;
        t.say = { text: '¡NOS VAMOS!', t: 1.8 };
        this.audio.denied();
      }
      for (const s of t.seats) this.moveChair(t, s, dt);
    }

    this.specialIn -= dt;
    if (this.specialIn <= 0) {
      this.specialIn = 27;
      const free = this.tables.filter((t) => !t.order && t.far);
      if (free.length && !this.tables.some((t) => t.order?.kind === 'barra')) {
        pick(free).order = { kind: 'barra', n: 1, t: 25, t0: 25 };
        this.special = { x: pick(BARRA_X) };
        this.tell('☕ ¡Barraquito especial en la barra! La mesa dorada paga 40 €', '#ffd86b', 4);
        this.audio.item();
      }
    }
    // Si se rompió, sacan otro mientras la mesa siga esperando.
    if (!this.special && this.tables.some((t) => t.order?.kind === 'barra') && !this.players.some((p) => p.glasses.some((c) => c.kind === 'barra'))) this.special = { x: pick(BARRA_X) };

    if (this.crowdAt.length && el > this.crowdAt[0]) {
      this.crowdAt.shift();
      this.addDancer();
      if (this.crowdAt.length % 2) this.addDancer();
    }

    this.chairIn -= dt;
    if (this.chairIn <= 0) {
      this.chairIn = rand(3.5, 5) - heat * 2;
      const s = pick(pick(this.tables).seats.slice(0, 2)); // solo las de los lados
      if (!s.warn && !s.hold && s.out === 0) s.warn = 0.75;
    }

    this.ballIn -= dt;
    if (this.ballIn <= 0) {
      this.ballIn = rand(13, 17) - heat * 6;
      const dir = pick([-1, 1]);
      this.balls.push({ x: dir > 0 ? -0.8 : W + 0.8, y: rand(3, 10), z: 1.6, vx: dir * rand(5, 7), vy: rand(-2, 2), vz: 2.5, t: 6.5, spin: 0 });
      this.tell('⚽ ¡El balón de los chiquillos!');
      this.audio.boing();
    }

    this.goatIn -= dt;
    if (this.goatIn <= 0) {
      this.goatIn = rand(20, 24) - heat * 10;
      const dir = pick([-1, 1]);
      this.goats.push({ x: dir > 0 ? -1.4 : W + 1.4, y: pick(LANES), vx: dir * 6.4, warn: 1.5, p: rand(0, 6), t: 12 });
      this.tell('🐐 ¡CUIDADO, LA CABRA!', '#ffd86b', 2.4);
      this.audio.bleat();
    }

    this.dogIn -= dt;
    if (!this.dog && this.dogIn <= 0 && this.puddles.length > 1) {
      this.dog = { x: Math.random() < 0.5 ? -0.8 : W + 0.8, y: rand(5, 9), vx: 0, vy: 0, lick: 0 };
      this.dogIn = 20;
    }
  }

  moveChair(t, s, dt) {
    const max = 0.72;
    if (s.warn > 0 && (s.warn -= dt) <= 0) {
      s.warn = 0;
      s.hold = 1.5;
      this.audio.noise({ dur: 0.2, vol: 0.2, type: 'bandpass', freq: 500, to: 900, q: 6 });
    }
    s.hold = Math.max(0, s.hold - dt);
    const goal = s.hold > 0 ? max : 0;
    const was = s.out;
    s.out += clamp(goal - s.out, -1.6 * dt, 4.5 * dt);
    s.vel = (s.out - was) / dt;
    const r = SEAT_D + s.out;
    s.x = t.x + Math.cos(s.a) * r;
    s.y = t.y + Math.sin(s.a) * r;
  }

  addDancer(inside = false) {
    const side = pick([-1, 1]);
    this.npcs.push({ kind: 'dancer', x: inside ? rand(8.6, 11.4) : side < 0 ? -0.5 : W + 0.5, y: inside ? rand(5, 8) : 7.6, vx: 0, vy: 0, ix: 0, iy: 0, r: 0.3, tx: 10, ty: 6.5, wait: 0, stuck: 0, scared: 0, cheer: 0, look: newLook() });
  }

  moveCrowd(dt) {
    this.congaS += dt * 1.75;
    for (const n of this.npcs) {
      n.scared = Math.max(0, n.scared - dt);
      n.cheer = Math.max(0, n.cheer - dt);
      const f = Math.exp(-4 * dt);
      n.ix *= f;
      n.iy *= f;
      if (n.kind === 'conga') {
        const at = congaAt(this.congaS - n.i * 0.74);
        n.ox = (n.ox + n.ix * dt) * Math.exp(-0.9 * dt);
        n.oy = (n.oy + n.iy * dt) * Math.exp(-0.9 * dt);
        const x = at.x + n.ox;
        const y = at.y + n.oy;
        n.vx = (x - n.x) / dt;
        n.vy = (y - n.y) / dt;
        n.x = x;
        n.y = Math.max(BAR + 0.9, y);
        n.grow = Math.min(1, n.grow + dt * 1.5);
        continue;
      }
      n.wait -= dt;
      const dx = n.tx - n.x;
      const dy = n.ty - n.y;
      const d = len(dx, dy);
      if (d < 0.3 || n.wait < -9 || n.stuck > 0.5) {
        if (n.stuck > 0.5) n.wait = 0.05;
        else if (n.wait < -0.5) n.wait = rand(0.6, 2.6);
        n.stuck = 0; // un bailecito y a otro sitio
        if (n.wait > 0 && n.wait < 0.1) {
          const floor = Math.random() < 0.6;
          // Solo sitios a los que se llega en línea recta sin tropezar con una mesa.
          for (let k = 0; k < 9; k++) {
            n.tx = floor ? rand(8.4, 11.6) : pick([4.2, 10, 15.8, 4.2, 15.8]) + rand(-0.4, 0.4);
            n.ty = floor ? rand(3.6, 9.6) : rand(3.4, 9.8);
            if (clearPath(n.x, n.y, n.tx, n.ty)) break;
          }
          n.wait = 0;
        }
      }
      n.stuck = Math.max(0, n.stuck - dt * 0.5);
      const go = d >= 0.3 && n.wait <= 0 ? 1.15 : 0;
      n.vx = (go * dx) / (d || 1) + n.ix;
      n.vy = (go * dy) / (d || 1) + n.iy;
      n.x += n.vx * dt;
      n.y = clamp(n.y + n.vy * dt, BAR + 0.95, D - 0.35);
      for (const s of STATICS) {
        const sx = n.x - s.x;
        const sy = n.y - s.y;
        const sd = len(sx, sy);
        if (sd < s.r + n.r && sd > 0) {
          n.stuck += dt;
          n.x = s.x + (sx / sd) * (s.r + n.r);
          n.y = s.y + (sy / sd) * (s.r + n.r);
        }
      }
    }
    for (const b of this.barmen) {
      b.busy = Math.max(0, (b.busy || 0) - dt);
      if (b.to != null) b.x += clamp(b.to - b.x, -7 * dt, 7 * dt);
    }
  }

  movePlayer(p, dt) {
    p.hitCd -= dt;
    p.slipCd -= dt;
    p.shoutCd = Math.max(0, p.shoutCd - dt);
    p.shoutT = Math.max(0, p.shoutT - dt);
    p.slip = Math.max(0, p.slip - dt);
    p.stun = Math.max(0, p.stun - dt);
    const k = Math.min(1, dt * 14);
    p.tilt.x += (p.input.x - p.tilt.x) * k;
    p.tilt.y += (p.input.y - p.tilt.y) * k;
    const free = p.stun <= 0;
    const grip = Math.min(1, dt * (p.slip > 0 ? 0.7 : free ? 5 : 3));
    p.vx += ((free ? p.tilt.x * VMAX : 0) - p.vx) * grip;
    p.vy += ((free ? p.tilt.y * VMAX : 0) - p.vy) * grip;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const v = len(p.vx, p.vy);
    p.walk += v * dt * 5;
    if (Math.abs(p.vx) > 0.4) p.face = Math.sign(p.vx);
    // Paredes y barra.
    const x = clamp(p.x, PR, W - PR);
    const y = clamp(p.y, BAR + PR, D - 0.3);
    if (x !== p.x) this.wall(p, Math.sign(p.x - x), 0, Math.abs(p.vx));
    if (y !== p.y) this.wall(p, 0, Math.sign(p.y - y), Math.abs(p.vy));
    p.x = x;
    p.y = y;
    // Suelo mojado.
    if (p.slipCd > 0 || p.stun > 0 || v < 2.5) return;
    for (const q of this.puddles) {
      if (len(q.x - p.x, q.y - p.y) > q.r) continue;
      p.slipCd = 1.3;
      if (v > 4.3) return this.tumble(p);
      p.slip = 0.5;
      const side = pick([-1, 1]);
      p.vx += (-p.vy / v) * side * 1.2;
      p.vy += (p.vx / v) * side * 1.2;
      this.jolt(p, (-p.vy / v) * side, (p.vx / v) * side, 0.16);
      this.popup(p.x, p.y, '¡RESBALÓN!', p.color, 0.9, p.id);
      this.audio.boing();
      this.ctx.vibrate(p.id, [30, 30, 60]);
      return;
    }
  }

  wall(p, nx, ny, v) {
    if (nx) p.vx = 0;
    else p.vy = 0;
    if (v > 1.6 && p.hitCd <= 0) this.knock(p, nx, ny, v, null);
  }

  /** Golpe a velocidad `v` contra algo que está hacia (nx, ny). */
  knock(p, nx, ny, v, text) {
    p.hitCd = 0.35;
    if (p.glasses.length) this.jolt(p, nx, ny, v * 0.15);
    this.audio.bump(v / 6);
    this.ctx.vibrate(p.id, Math.round(25 + v * 12));
    if (v > 3) {
      this.shake = Math.min(0.5, this.shake + v * 0.025);
      this.burst(p.x + nx * 0.4, p.y + ny * 0.4, 0.8, ['#fff', '#ffd86b'], 6, 2.5);
      if (text) this.popup(p.x, p.y, text, '#fff', 0.9, p.id);
    }
  }

  tickTray(p, dt) {
    const { x: tx, y: ty } = p.tilt;
    const m = len(tx, ty);
    const homes = HOMES[p.glasses.length];
    const calm = Math.exp(-6 * dt);
    const hold = grip(p.glasses.length);
    p.risk = 0;
    for (let i = p.glasses.length - 1; i >= 0; i--) {
      const c = p.glasses[i];
      c.pop = Math.max(0, c.pop - dt);
      let du = c.ju;
      let dv = c.jv;
      if (m > hold) {
        const k = ((m - hold) * SLIDE) / m;
        du += tx * k;
        dv += ty * k;
      } else if (m < CALM) {
        const hu = homes[i].u - c.u;
        const hv = homes[i].v - c.v;
        const d = len(hu, hv);
        if (d > 0.01) {
          const k = Math.min(d * 5, RECENTER) / d;
          du += hu * k;
          dv += hv * k;
        }
      }
      c.u += du * dt;
      c.v += dv * dt;
      c.ju *= calm;
      c.jv *= calm;
      // La cerveza es un muelle que persigue la inclinación y se pasa de largo.
      c.su += (121 * (tx * 0.72 - c.sx) - 5 * c.su) * dt;
      c.sv += (121 * (ty * 0.72 - c.sy) - 5 * c.sv) * dt;
      c.sx += c.su * dt;
      c.sy += c.sv * dt;
      const over = len(c.sx, c.sy) - (0.52 + (1 - c.fill) * 0.95);
      if (over > 0 && c.fill > 0) {
        const lost = Math.min(c.fill, over * 2.2 * dt);
        c.fill -= lost;
        p.spilled += lost;
        p.drip += lost;
        if (Math.random() < 0.35) {
          const a = Math.atan2(c.sy, c.sx) + rand(-0.4, 0.4);
          this.particles.push({ x: p.x + c.u * 0.7, y: p.y + 0.05, z: 1.95, vx: p.vx * 0.7 + Math.cos(a) * 1.6, vy: p.vy * 0.7 + Math.sin(a) * 1.6, vz: rand(0.5, 2), life: 0.6, max: 0.6, color: c.kind === 'barra' ? '#a86a3c' : '#ffc84a', size: rand(0.04, 0.08) });
        }
        if (p.drip > 0.4) {
          this.wet(p.x + rand(-0.2, 0.2), p.y + rand(-0.1, 0.2), p.drip * 0.7);
          p.drip = 0;
        }
      }
      const r = len(c.u, c.v);
      p.risk = Math.max(p.risk, r);
      if (r > 1) {
        p.glasses.splice(i, 1);
        this.smash(p, c, p.vx, p.vy);
        if (!p.glasses.length) p.risk = 0;
        return; // al cambiar el número cambian los sitios: seguimos en el próximo paso
      }
    }
    for (let i = 0; i < p.glasses.length; i++) {
      for (let j = i + 1; j < p.glasses.length; j++) {
        const a = p.glasses[i];
        const b = p.glasses[j];
        const dx = b.u - a.u;
        const dy = b.v - a.v;
        const d = len(dx, dy) || 0.01;
        if (d >= 0.36) continue;
        const o = (0.36 - d) / 2 / d;
        a.u -= dx * o;
        a.v -= dy * o;
        b.u += dx * o;
        b.v += dy * o;
      }
    }
  }

  /** Saca a `p` de un círculo y devuelve la velocidad de choque (0 si no se tocan). */
  contact(p, x, y, r, vx = 0, vy = 0) {
    const dx = x - p.x;
    const dy = y - p.y;
    const d = len(dx, dy);
    if (d >= r + PR || d === 0) return null;
    const nx = dx / d;
    const ny = dy / d;
    p.x = x - nx * (r + PR);
    p.y = clamp(y - ny * (r + PR), BAR + PR, D - 0.3);
    const v = (p.vx - vx) * nx + (p.vy - vy) * ny;
    if (v > 0) {
      p.vx -= nx * v;
      p.vy -= ny * v;
    }
    return { nx, ny, v };
  }

  collisions(dt) {
    for (const p of this.players) {
      for (const t of this.tables) {
        if (Math.abs(t.x - p.x) > 3 || Math.abs(t.y - p.y) > 3) continue;
        const h = this.contact(p, t.x, t.y, TABLE_R);
        if (h && h.v > 1.8 && p.hitCd <= 0) this.knock(p, h.nx, h.ny, h.v, null);
        for (const s of t.seats) {
          const q = this.contact(p, s.x, s.y, SEAT_R, Math.cos(s.a) * s.vel, Math.sin(s.a) * s.vel);
          if (q && q.v > 1.8 && p.hitCd <= 0) this.knock(p, q.nx, q.ny, q.v, s.hold > 0 ? '¡LA SILLA!' : null);
        }
      }
      for (const n of this.npcs) {
        const h = this.contact(p, n.x, n.y, n.r, n.vx, n.vy);
        if (!h) continue;
        n.ix += h.nx * Math.max(0.6, h.v) * 0.7;
        n.iy += h.ny * Math.max(0.6, h.v) * 0.7;
        if (h.v > 1.3 && p.hitCd <= 0) this.knock(p, h.nx, h.ny, h.v, pick(HIT));
      }
      if (this.dog) {
        const h = this.contact(p, this.dog.x, this.dog.y, 0.24, this.dog.vx, this.dog.vy);
        if (h && h.v > 2 && p.hitCd <= 0) this.knock(p, h.nx, h.ny, h.v, '¡GUAU!');
      }
      for (const c of this.goats) {
        if (c.warn > 0 || p.stun > 0 || len(c.x - p.x, c.y - p.y) > 0.5 + PR) continue;
        const dir = Math.sign(c.vx);
        if (p.hitCd <= 0) {
          this.knock(p, -dir, 0, 4.6, '¡CABRAZO!');
          p.hitCd = 0.9;
          p.vx = dir * 5;
          p.vy += (p.y >= c.y ? 1 : -1) * 2.5;
          p.slip = 0.3;
        }
      }
      for (const b of this.balls) {
        if (b.z > 1.3) continue;
        const h = this.contact(p, b.x, b.y, 0.2, b.vx, b.vy);
        if (!h) continue;
        if (p.hitCd <= 0 && h.v > 1.5) this.knock(p, h.nx, h.ny, Math.min(3.2, h.v * 0.5), '¡BALONAZO!');
        b.vx = h.nx * 5 + p.vx * 0.4;
        b.vy = h.ny * 5 + p.vy * 0.4;
        b.vz = 3;
      }
    }
    for (let i = 0; i < this.players.length; i++) for (let j = i + 1; j < this.players.length; j++) this.crash(this.players[i], this.players[j]);

    for (const c of this.goats) {
      c.t -= dt;
      if (c.warn > 0) c.warn -= dt;
      else {
        c.x += c.vx * dt;
        for (const n of this.npcs) {
          if (len(n.x - c.x, n.y - c.y) < 0.9) {
            n.iy += (n.y >= c.y ? 1 : -1) * 30 * dt;
            n.scared = 0.6;
          }
        }
      }
    }
    this.goats = this.goats.filter((c) => c.t > 0 && c.x > -2 && c.x < W + 2);

    for (const b of this.balls) {
      b.t -= dt;
      b.vz -= 9.8 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.spin += b.vx * dt * 3;
      if (b.z < 0.2) {
        b.z = 0.2;
        b.vz = Math.abs(b.vz) * 0.72;
        b.vx *= 0.94;
        b.vy *= 0.94;
        if (b.vz > 1.2) this.audio.bump(0.15);
      }
      if ((b.y < BAR + 0.2 && b.vy < 0) || (b.y > D - 0.2 && b.vy > 0)) b.vy *= -0.8;
      if (b.t > 1.5 && ((b.x < 0.2 && b.vx < 0) || (b.x > W - 0.2 && b.vx > 0))) b.vx *= -0.8;
      if (b.z > 1) continue;
      for (const s of STATICS) {
        const dx = b.x - s.x;
        const dy = b.y - s.y;
        const d = len(dx, dy);
        const v = (b.vx * dx + b.vy * dy) / (d || 1);
        if (d > s.r + 0.2 || v > 0 || !d) continue;
        b.vx -= (1.8 * v * dx) / d;
        b.vy -= (1.8 * v * dy) / d;
      }
    }
    this.balls = this.balls.filter((b) => b.t > 0);

    for (const q of this.puddles) q.t -= dt;
    this.moveDog(dt);
    this.puddles = this.puddles.filter((q) => q.t > 0 && q.r > 0.15);
  }

  crash(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = len(dx, dy);
    if (d >= PR * 2 || d === 0) return;
    const nx = dx / d;
    const ny = dy / d;
    const o = (PR * 2 - d) / 2;
    a.x -= nx * o;
    a.y = Math.max(BAR + PR, a.y - ny * o);
    b.x += nx * o;
    b.y = Math.max(BAR + PR, b.y + ny * o);
    const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (v <= 0) return;
    a.vx -= nx * v * 0.8;
    a.vy -= ny * v * 0.8;
    b.vx += nx * v * 0.8;
    b.vy += ny * v * 0.8;
    if (v < 1.2 || (a.hitCd > 0 && b.hitCd > 0)) return;
    this.knock(a, nx, ny, v * 0.8, null);
    this.knock(b, -nx, -ny, v * 0.8, null);
    if (v > 2.6) this.popup((a.x + b.x) / 2, (a.y + b.y) / 2, '¡CHOQUE!', '#fff', 0.9, a.id);
  }

  moveDog(dt) {
    const g = this.dog;
    if (!g) return;
    const q = g.home ? null : this.puddles.reduce((a, c) => (!a || c.r > a.r ? c : a), null);
    if (!q) g.home = true;
    const tx = q ? q.x : g.x < W / 2 ? -1 : W + 1;
    const ty = q ? q.y : 7.6;
    const d = len(tx - g.x, ty - g.y);
    g.lick = 0;
    if (q && d < 0.4) {
      g.vx = g.vy = 0;
      g.lick = 1;
      q.r -= 0.3 * dt; // friega gratis
      return;
    }
    g.vx = ((tx - g.x) / d) * 2.4;
    g.vy = ((ty - g.y) / d) * 2.4;
    g.x += g.vx * dt;
    g.y += g.vy * dt;
    for (const s of STATICS) {
      const sd = len(g.x - s.x, g.y - s.y);
      if (sd < s.r + 0.2 && sd > 0) {
        g.x = s.x + ((g.x - s.x) / sd) * (s.r + 0.2) + ((g.y - s.y) / sd) * 0.02;
        g.y = s.y + ((g.y - s.y) / sd) * (s.r + 0.2) - ((g.x - s.x) / sd) * 0.02;
      }
    }
    if (g.home && (g.x < -0.7 || g.x > W + 0.7)) this.dog = null;
  }

  // ----------------------------------------------------------------------- IA
  think(p, dt) {
    const ai = p.ai;
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = ai.react * rand(0.7, 1.3);
      this.decide(p);
    }
    const loaded = p.glasses.length > 0;
    if (!ai.flow) {
      p.input = { x: 0, y: 0 };
      return;
    }
    const here = this.cellOf(p);
    if (ai.flow[here] < 0.05) {
      p.input = { x: 0, y: 0 };
      ai.stuck = 0;
      return;
    }
    // Baja por el mapa de distancias dos celdas y apunta ahí.
    let i = here;
    for (let k = 0; k < 2; k++) {
      let best = i;
      for (const [j] of around(i)) if (ai.flow[j] < ai.flow[best]) best = j;
      i = best;
    }
    let dx = cellX(i) - p.x;
    let dy = cellY(i) - p.y;
    let d = len(dx, dy) || 1;
    dx /= d;
    dy /= d;
    const plain = [dx, dy];
    let slow = 1;
    const dodge = (x, y, r) => {
      const ox = x - p.x;
      const oy = y - p.y;
      const od = len(ox, oy);
      const ahead = ox * dx + oy * dy;
      if (ai.nudge > -1.5 || ahead < 0 || od > r + 1.7) return;
      const side = ox * -dy + oy * dx;
      if (Math.abs(side) > r + PR + 0.2) return;
      const k = 1.1 * (1 - od / (r + 1.7)) * (side > 0 ? -1 : 1);
      [dx, dy] = [dx - dy * k, dy + dx * k];
      if (loaded && od < r + 1) slow = 0.7;
      return od;
    };
    for (const n of this.npcs) {
      const od = dodge(n.x, n.y, n.r);
      if (od && od < 1.5 && p.shoutCd <= 0 && Math.random() < dt * 0.9) this.shout(p);
    }
    for (const q of this.players) if (q !== p) dodge(q.x, q.y, PR);
    if (loaded) for (const q of this.puddles) dodge(q.x, q.y, q.r * 0.6);
    // Esquivar no puede acabar empujando contra un mueble.
    d = len(dx, dy) || 1;
    const ex = p.x + (dx / d) * 0.35;
    const ey = p.y + (dy / d) * 0.35;
    if (STATICS.some((q) => len(q.x - ex, q.y - ey) < q.r + PR - 0.04)) [dx, dy] = plain;
    // Al acercarse algo rápido por los lados, frena y espera.
    for (const c of this.goats) {
      const gap = (p.x - c.x) * Math.sign(c.vx);
      if (gap > 0 && gap < 5 && Math.abs(c.y - p.y) < 1.7 && Math.abs(c.y - p.y) > 0.8 && Math.sign(dy) === Math.sign(c.y - p.y)) slow = 0;
      if (gap > 0 && gap < 3 && p.shoutCd <= 0 && Math.abs(c.y - p.y) < 1 && Math.random() < dt * 3) this.shout(p);
    }
    let m = loaded ? Math.min(1, ai.lean * grip(p.glasses.length)) : 0.95;
    if (ai.care) {
      // Nivelar cuando un vaso se va al borde, y seguir cuando ha vuelto.
      const care = Math.max(ai.care, len(HOMES[p.glasses.length][0].u, HOMES[p.glasses.length][0].v) + 0.06);
      if (p.risk > care + 0.1) ai.level = true;
      else if (p.risk < care) ai.level = false;
      if (loaded && ai.level) m = 0.3;
      m *= slow;
      // De vez en cuando se vienen arriba, como cualquiera.
      ai.wildIn -= dt;
      if (ai.wildIn <= 0) {
        ai.wildIn = rand(5, 13);
        ai.wild = rand(0.4, 0.95);
      }
      if ((ai.wild -= dt) > 0) m = 1;
    }
    const wob = Math.sin(this.time * 1.7 + ai.noise) * 0.16;
    ai.nudge -= dt;
    // Atascado: un paso al lado y a seguir recto un momento, sin esquivar.
    if (len(p.x - ai.ax, p.y - ai.ay) > 0.5 || m < 0.2) {
      ai.stuck = 0;
      ai.ax = p.x;
      ai.ay = p.y;
    } else ai.stuck += dt;
    if (ai.stuck > 1.1) {
      ai.stuck = 0;
      ai.nudge = 0.45;
      ai.turn = pick([-1, 1]) * rand(1, 2.2);
      this.shout(p);
    }
    const a = Math.atan2(dy, dx) + wob + (ai.nudge > 0 ? ai.turn : 0);
    const want = { x: Math.cos(a) * m, y: Math.sin(a) * m };
    const k = Math.min(1, dt * 9);
    p.input = { x: p.input.x + (want.x - p.input.x) * k, y: p.input.y + (want.y - p.input.y) * k };
  }

  cellOf(p) {
    const cx = clamp(Math.floor(p.x / CELL), 0, NX - 1);
    const cy = clamp(Math.floor(p.y / CELL), 0, NY - 1);
    if (GRID[cy * NX + cx]) return cy * NX + cx;
    let best = -1;
    let bd = Infinity;
    for (let y = Math.max(0, cy - 2); y <= Math.min(NY - 1, cy + 2); y++) {
      for (let x = Math.max(0, cx - 2); x <= Math.min(NX - 1, cx + 2); x++) {
        const i = y * NX + x;
        const d = len(cellX(i) - p.x, cellY(i) - p.y);
        if (GRID[i] && d < bd) {
          bd = d;
          best = i;
        }
      }
    }
    return best < 0 ? cy * NX + cx : best;
  }

  decide(p) {
    const ai = p.ai;
    const here = this.cellOf(p);
    const canas = p.glasses.filter((c) => c.kind === 'cana').length;
    const special = p.glasses.length > canas;
    ai.want ??= clamp(ai.load + pick([-1, 0, 0, 1]), 1, MAX_LOAD);
    if (p.y < 2.5 && p.glasses.length && p.glasses.length < ai.want) return; // sigue cargando
    let best = null;
    let top = 0;
    for (const t of this.tables) {
      if (!t.order) continue;
      const vip = t.order.kind === 'barra';
      if (vip ? !special : !canas) continue;
      const far = FLOWS.tables[t.i][here];
      const n = Math.min(canas, t.order.n);
      let s = (vip ? 40 : n * 11 + (n === t.order.n ? 10 : 0)) / (far + 2.5);
      if (t.order.t < far / 3) s *= 0.2;
      if (this.players.some((q) => q !== p && q.ai.goal === t.i && q.glasses.length)) s *= 0.6;
      if (ai.goal === t.i) s *= 1.35;
      if (s > top) {
        top = s;
        best = t;
      }
    }
    ai.goal = best ? best.i : null;
    if (best) ai.flow = FLOWS.tables[best.i];
    else if (p.glasses.length) ai.flow = null; // nadie pide: espera quieto
    else {
      ai.want = clamp(ai.load + pick([-1, 0, 0, 1]), 1, MAX_LOAD);
      ai.flow = FLOWS.bar;
      if (this.special) {
        const f = FLOWS.barra[BARRA_X.indexOf(this.special.x)];
        if (f[here] < 7) ai.flow = f;
      }
    }
  }

  // ----------------------------------------------------------------- efectos
  burst(x, y, z, colors, n, v) {
    for (let i = 0; i < n && this.particles.length < 400; i++) {
      const a = rand(0, TAU);
      const s = rand(0.3, 1) * v;
      const life = rand(0.35, 0.8);
      this.particles.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(1, 4), life, max: life, color: colors[i % colors.length], size: rand(0.04, 0.09) });
    }
  }

  popup(x, y, text, color, t = 1.1, key = null) {
    if (key) this.popups = this.popups.filter((q) => q.key !== key); // uno por asunto
    // Que no se pisen: si ya hay uno ahí, este sale más arriba.
    for (let k = 0; k < 4 && this.popups.some((q) => Math.abs(q.x - x) < 2.4 && Math.abs(q.y - y) < 0.55 && q.t > 0.15); k++) y -= 0.6;
    const q = { x, y, text, color, t, t0: t, key };
    this.popups.push(q);
    if (this.popups.length > 8) this.popups.shift();
    return q;
  }

  // ------------------------------------------------------------------ dibujo
  proj(x, y, z = 0) {
    return { x: this.ox + x * this.S, y: this.oy + y * this.S * 0.74 - z * this.S * 0.82 };
  }

  render(g, w, h) {
    this.S = Math.min(w / 20.5, (h - 116) / (D * 0.74 + 1.6));
    this.ox = (w - W * this.S) / 2;
    this.oy = h - 44 - D * this.S * 0.74;
    const S = this.S;
    const t = this.time;
    g.save();
    if (this.shake > 0) g.translate(rand(-1, 1) * this.shake * 10, rand(-1, 1) * this.shake * 10);
    g.drawImage(this.backdrop(g, w, h), 0, 0, w, h);
    this.drawLights(g, t);
    for (const q of this.puddles) this.drawPuddle(g, q);
    this.drawBarZone(g, t);
    for (const c of this.goats) if (c.warn > 0) this.drawGoatWarning(g, w, c, t);
    for (const p of this.players) {
      const q = this.proj(p.x, p.y);
      disc(g, q.x, q.y, 0.52 * S, 'rgba(0,0,0,0.3)', 0.34 * S);
      g.strokeStyle = p.color;
      g.lineWidth = 0.07 * S;
      g.stroke();
    }

    const list = [
      ...this.tables.flatMap((q) => [
        { y: q.y, f: () => this.drawTable(g, q, t) },
        ...q.seats.map((s) => ({ y: s.y, f: () => this.drawSeat(g, q, s, t) })),
      ]),
      ...this.npcs.map((n) => ({ y: n.y, f: () => this.drawNpc(g, n, t) })),
      ...this.players.map((p) => ({ y: p.y, f: () => this.drawWaiter(g, p, t) })),
      ...this.goats.filter((c) => c.warn <= 0).map((c) => ({ y: c.y, f: () => this.drawAnimal(g, '🐐', c.x, c.y, 1.25, c.vx, Math.abs(Math.sin(t * 15)) * 0.22) })),
      ...this.balls.map((b) => ({ y: b.y, f: () => this.drawBall(g, b) })),
    ];
    if (this.dog) list.push({ y: this.dog.y, f: () => this.drawAnimal(g, '🐕', this.dog.x, this.dog.y, 0.85, this.dog.vx || -1, this.dog.lick ? Math.sin(t * 22) * 0.03 : Math.abs(Math.sin(t * 14)) * 0.12) });
    list.sort((a, b) => a.y - b.y);
    for (const e of list) e.f();

    // Las bandejas van por encima de todo: es lo que hay que mirar.
    for (const p of [...this.players].sort((a, b) => a.y - b.y)) this.drawPlayerTray(g, p, t);
    for (const f of this.flights) {
      const u = 1 - f.t / 0.3;
      const q = this.proj(f.x0 + (f.x1 - f.x0) * u, f.y0 + (f.y1 - f.y0) * u, 1.6 * (1 - u) + 0.7 * u + Math.sin(u * Math.PI) * 0.7);
      glass(g, q.x, q.y, S * 0.4, f.kind, f.fill, 0, 0);
    }
    for (const q of this.particles) {
      const s = this.proj(q.x, q.y, q.z);
      g.globalAlpha = clamp(q.life / q.max, 0, 1);
      disc(g, s.x, s.y, Math.max(1.5, q.size * S), q.color);
    }
    g.globalAlpha = 1;
    for (const q of this.tables) this.drawSay(g, q);
    for (const p of this.players) {
      if (p.shoutT <= 0) continue;
      const q = this.proj(p.x, p.y);
      const k = 1 - p.shoutT / 0.9;
      g.globalAlpha = 1 - k;
      g.strokeStyle = p.color;
      g.lineWidth = 6;
      for (const o of [0, 0.35]) {
        const r = Math.max(0, k * 1.5 - o) * 3 * S;
        g.beginPath();
        g.ellipse(q.x, q.y, r, r * 0.74, 0, 0, TAU);
        g.stroke();
      }
      g.globalAlpha = 1;
      label(g, '¡CUIDADO QUE VOY!', clamp(q.x, 150, w - 150), Math.max(96, q.y - 2.95 * S), S * 0.34, shade(p.color, 0.55));
    }
    for (const q of this.popups) {
      const f = q.t / q.t0;
      const s = this.proj(q.x, q.y, 1.5);
      g.globalAlpha = Math.min(1, f * 3);
      label(g, q.text, clamp(s.x, 120, w - 120), Math.max(100, s.y - (1 - f) * S * 0.5), S * 0.4, q.color);
      g.globalAlpha = 1;
    }
    this.drawVignette(g, w, h, t);
    g.restore();
    this.drawHud(g, w, h, t);
  }

  /** Decorado fijo, pintado una sola vez por tamaño de ventana. */
  backdrop(g, w, h) {
    const k = g.getTransform().a || 1;
    const id = `${w}x${h}@${k}`;
    if (this.bgId === id) return this.bg;
    this.bgId = id;
    const cv = document.createElement('canvas');
    cv.width = Math.round(w * k);
    cv.height = Math.round(h * k);
    this.bg = cv;
    const c = cv.getContext('2d');
    c.scale(k, k);
    const S = this.S;
    // Baldosa hidráulica.
    c.fillStyle = '#4a4269';
    c.fillRect(0, 0, w, h);
    for (let i = -2; i < W + 2; i++) {
      for (let j = 0; j < D + 2; j++) {
        const a = this.proj(i, j);
        const odd = (i + j) & 1;
        c.fillStyle = odd ? '#544b76' : '#4b4369';
        c.fillRect(a.x, a.y, S + 1, S * 0.74 + 1);
        c.fillStyle = odd ? 'rgba(160,140,210,0.16)' : 'rgba(110,200,190,0.12)';
        c.beginPath();
        c.moveTo(a.x + S / 2, a.y + S * 0.12);
        c.lineTo(a.x + S * 0.84, a.y + S * 0.37);
        c.lineTo(a.x + S / 2, a.y + S * 0.62);
        c.lineTo(a.x + S * 0.16, a.y + S * 0.37);
        c.fill();
      }
    }
    // Pista de baile.
    const f = this.proj(10, 6.6);
    disc(c, f.x, f.y, 2.25 * S, 'rgba(255,120,90,0.16)', 2.25 * S);
    c.strokeStyle = 'rgba(255,195,18,0.35)';
    c.lineWidth = 4;
    c.setLineDash([14, 12]);
    c.stroke();
    c.setLineDash([]);

    // Pared encalada, zócalo y balcón verde.
    const top = this.proj(0, 0, 1.75).y;
    const base = this.proj(0, 0).y;
    const sky = c.createLinearGradient(0, 0, 0, top);
    sky.addColorStop(0, '#1b1440');
    sky.addColorStop(1, '#7a2f6b');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, top + 2);
    c.fillStyle = '#e9dcc3';
    c.fillRect(0, top, w, base - top + S * 0.8);
    c.fillStyle = '#2f7a55';
    c.fillRect(0, top - 5, w, 10);
    // Estanterías con botellas.
    const cols = ['#2f7a55', '#8a3b2a', '#c98a1c', '#d8e2dc', '#54306b'];
    for (const [x0, x1] of [[1, 6.4], [13.6, 19]]) {
      const a = this.proj(x0, 0);
      const b = this.proj(x1, 0);
      for (const z of [0.86, 1.32]) {
        const y = this.proj(0, 0, z).y;
        c.fillStyle = '#7a4f2a';
        c.fillRect(a.x, y, b.x - a.x, 5);
        for (let x = a.x + 8, i = 0; x < b.x - 10; x += S * 0.2, i++) {
          const bh = S * (0.2 + ((i * 7) % 5) * 0.02);
          c.fillStyle = cols[(i * 3 + Math.round(z * 10)) % cols.length];
          roundRect(c, x, y - bh, S * 0.12, bh, 3);
          c.fill();
          c.fillRect(x + S * 0.04, y - bh - S * 0.06, S * 0.04, S * 0.08);
        }
      }
    }
    // Rótulo.
    const m = this.proj(10, 0, 1.62);
    c.fillStyle = '#5b3418';
    roundRect(c, m.x - 3 * S, m.y, 6 * S, 0.62 * S, 10);
    c.fill();
    c.strokeStyle = '#ffc312';
    c.lineWidth = 3;
    c.stroke();
    label(c, 'GUACHINCHE EL DERRAME', m.x, m.y + 0.44 * S, S * 0.36, '#ffe08a');
    // Banderines.
    for (let x = 0, i = 0; x < w; x += 26, i++) {
      const y = top - 10 + Math.sin(x * 0.012) * 6;
      c.fillStyle = ['#ffffff', '#3e8bff', '#ffc312', '#ff7a45', '#2ed573'][i % 5];
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 20, y);
      c.lineTo(x + 10, y + 17);
      c.fill();
    }
    return cv;
  }

  drawLights(g, t) {
    // Focos de verbena sobre la pista.
    const sp = this.rush ? 2.6 : 0.9;
    g.globalCompositeOperation = 'lighter';
    ['#ff4757', '#3e8bff', '#ffc312', '#c056ff'].forEach((col, i) => {
      const a = t * sp + i * 1.57;
      const q = this.proj(10 + Math.cos(a) * (this.rush ? 6 : 2), 6.6 + Math.sin(a * 1.3) * 2.2);
      const r = 1.7 * this.S;
      const l = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      l.addColorStop(0, `${col}55`);
      l.addColorStop(1, `${col}00`);
      g.fillStyle = l;
      g.fillRect(q.x - r, q.y - r, r * 2, r * 2);
    });
    g.globalCompositeOperation = 'source-over';
  }

  drawBarZone(g, t) {
    const S = this.S;
    // Franja donde te cargan la bandeja.
    const a = this.proj(0.2, BAR + 0.1);
    const need = this.phase === 'play' && this.players.some((p) => !p.isBot && !p.glasses.length);
    g.fillStyle = `rgba(255,195,18,${0.13 + (need ? 0.07 * (1 + Math.sin(t * 5)) : 0)})`;
    roundRect(g, a.x, a.y, (W - 0.4) * S, 1.05 * S * 0.74, 12);
    g.fill();
    // Camareros de barra, detrás del mostrador.
    for (const b of this.barmen) this.person(g, b.x, 0.62, 0.1, { ...b.look, shirt: '#f4f1ff', vest: true, arms: b.busy > 0 ? 'up' : 'down', phase: t * 3 + b.x });
    // Mostrador.
    const y0 = this.proj(0, BAR - 0.45, 0.85).y;
    const y1 = this.proj(0, BAR, 0.85).y;
    const y2 = this.proj(0, BAR).y;
    const x0 = this.proj(0, 0).x - 40;
    const wd = W * S + 80;
    g.fillStyle = '#6d3f1f';
    g.fillRect(x0, y1, wd, y2 - y1);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = x0; x < x0 + wd; x += S * 0.8) g.fillRect(x, y1, 3, y2 - y1);
    g.fillStyle = '#c98a4b';
    g.fillRect(x0, y0, wd, y1 - y0);
    g.fillStyle = '#e3aa68';
    g.fillRect(x0, y0, wd, 4);
    // Grifos y cañas listas.
    for (const x of [3, 7.5, 12.5, 17]) {
      const q = this.proj(x, BAR - 0.35, 0.85);
      g.fillStyle = '#d9dde6';
      roundRect(g, q.x - 0.06 * S, q.y - 0.55 * S, 0.12 * S, 0.55 * S, 4);
      g.fill();
      roundRect(g, q.x - 0.2 * S, q.y - 0.55 * S, 0.4 * S, 0.12 * S, 5);
      g.fill();
      disc(g, q.x, q.y - 0.62 * S, 0.08 * S, '#ff4757');
      for (let i = 1; i < 4; i++) glass(g, q.x + i * 0.28 * S, q.y + 0.14 * S, S * 0.42, 'cana', 1, 0, 0);
    }
    if (this.special) {
      const q = this.proj(this.special.x, BAR - 0.1, 0.9);
      const r = S * (0.75 + 0.1 * Math.sin(t * 6));
      const l = g.createRadialGradient(q.x, q.y - 0.2 * S, 0, q.x, q.y - 0.2 * S, r);
      l.addColorStop(0, 'rgba(255,240,170,0.95)');
      l.addColorStop(1, 'rgba(255,216,107,0)');
      g.fillStyle = l;
      g.fillRect(q.x - r, q.y - r - 0.2 * S, r * 2, r * 2);
      glass(g, q.x, q.y, S * 0.75, 'barra', 1, 0, 0);
      label(g, '40 €', q.x, q.y + 0.42 * S, S * 0.28, '#ffd86b');
    }
  }

  drawPuddle(g, q) {
    const s = this.proj(q.x, q.y);
    const S = this.S;
    g.globalAlpha = Math.min(0.85, q.t / 4);
    for (const [k, col] of [[1, 'rgba(255,250,225,0.75)'], [0.86, '#f2b53a']]) {
      g.fillStyle = col;
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * TAU;
        const r = q.r * k * (1 + 0.13 * Math.sin(a * 3 + q.seed) + 0.07 * Math.sin(a * 5 - q.seed)) * S;
        g.lineTo(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r * 0.74);
      }
      g.fill();
    }
    disc(g, s.x - q.r * 0.3 * S, s.y - q.r * 0.25 * S, q.r * 0.22 * S, 'rgba(255,255,255,0.6)', q.r * 0.09 * S);
    g.globalAlpha = 1;
  }

  drawGoatWarning(g, w, c, t) {
    const S = this.S;
    const a = this.proj(0, c.y - 0.55);
    const on = Math.sin(t * 16) > 0;
    g.fillStyle = `rgba(255,71,87,${on ? 0.32 : 0.14})`;
    g.fillRect(0, a.y, w, 1.1 * S * 0.74);
    const left = c.vx > 0;
    const y = a.y + 0.6 * S;
    g.save();
    g.translate(left ? 48 : w - 48, y);
    if (left) g.scale(-1, 1);
    g.font = `${Math.round(S * (on ? 1 : 0.85))}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = '#fff'; // los emojis heredan la transparencia del relleno
    g.fillText('🐐', 0, 0);
    g.restore();
  }

  /** Muñeco común: clientes, baile, conga y barra. (x, y) son los pies. */
  person(g, x, y, z, o) {
    const S = this.S * (o.scale ?? 1);
    const q = this.proj(x, y, z);
    const bob = o.bob ?? 0;
    const lean = o.lean ?? 0;
    g.save();
    g.translate(q.x, q.y);
    g.rotate(lean);
    g.lineCap = 'round';
    if (!o.sit) {
      g.strokeStyle = o.pants || '#2b2740';
      g.lineWidth = 0.15 * S;
      const st = Math.sin(o.phase || 0) * 0.1 * S;
      g.beginPath();
      g.moveTo(-0.11 * S, -0.32 * S);
      g.lineTo(-0.12 * S, -0.04 * S - Math.max(0, st));
      g.moveTo(0.11 * S, -0.32 * S);
      g.lineTo(0.12 * S, -0.04 * S - Math.max(0, -st));
      g.stroke();
    }
    g.translate(0, -bob * S);
    const by = o.sit ? -0.78 * S : -0.86 * S;
    // Brazos.
    g.strokeStyle = o.skin;
    g.lineWidth = 0.11 * S;
    const sw = Math.sin((o.phase || 0) * 1.3) * 0.08 * S;
    g.beginPath();
    if (o.arms === 'up') {
      g.moveTo(-0.22 * S, by + 0.14 * S);
      g.lineTo(-0.4 * S, by - 0.3 * S + sw);
      g.moveTo(0.22 * S, by + 0.14 * S);
      g.lineTo(0.4 * S, by - 0.3 * S - sw);
    } else {
      g.moveTo(-0.23 * S, by + 0.14 * S);
      g.lineTo(-0.33 * S, by + 0.42 * S);
      if (o.arms !== 'one') {
        g.moveTo(0.23 * S, by + 0.14 * S);
        g.lineTo(0.33 * S, by + 0.42 * S);
      }
    }
    g.stroke();
    g.fillStyle = o.shirt;
    roundRect(g, -0.26 * S, by, 0.52 * S, 0.6 * S, 0.17 * S);
    g.fill();
    if (o.vest) {
      g.fillStyle = '#2b2740';
      roundRect(g, -0.26 * S, by + 0.05 * S, 0.17 * S, 0.5 * S, 0.06 * S);
      g.fill();
      roundRect(g, 0.09 * S, by + 0.05 * S, 0.17 * S, 0.5 * S, 0.06 * S);
      g.fill();
    }
    if (o.apron) {
      g.fillStyle = '#fff';
      roundRect(g, -0.18 * S, by + 0.26 * S, 0.36 * S, 0.36 * S, 0.06 * S);
      g.fill();
      g.fillStyle = INK; // pajarita
      g.beginPath();
      g.moveTo(-0.12 * S, by + 0.02 * S);
      g.lineTo(0.12 * S, by + 0.13 * S);
      g.lineTo(0.12 * S, by + 0.02 * S);
      g.lineTo(-0.12 * S, by + 0.13 * S);
      g.fill();
    }
    // Cabeza.
    const hy = by - 0.17 * S;
    if (o.bun) disc(g, 0, hy - 0.24 * S, 0.1 * S, o.hair);
    disc(g, 0, hy - 0.04 * S, 0.245 * S, o.hair);
    disc(g, (o.face || 0) * 0.03 * S, hy + 0.03 * S, 0.215 * S, o.skin);
    const ex = (o.face || 0) * 0.06 * S;
    disc(g, ex - 0.08 * S, hy + 0.01 * S, 0.03 * S, INK, 0.04 * S);
    disc(g, ex + 0.08 * S, hy + 0.01 * S, 0.03 * S, INK, 0.04 * S);
    if (o.mouth) disc(g, ex, hy + 0.13 * S, 0.07 * S, '#7a1f2b', o.mouth * 0.08 * S);
    else {
      g.strokeStyle = INK;
      g.lineWidth = Math.max(1.5, 0.025 * S);
      g.beginPath();
      if (o.sad) g.arc(ex, hy + 0.18 * S, 0.07 * S, Math.PI * 1.15, Math.PI * 1.85);
      else g.arc(ex, hy + 0.08 * S, 0.07 * S, 0.25, Math.PI - 0.25);
      g.stroke();
    }
    if (o.party) {
      g.fillStyle = ['#ff7a45', '#c056ff', '#00d2d3'][Math.floor(o.p) % 3];
      g.beginPath();
      g.moveTo(-0.15 * S, hy - 0.2 * S);
      g.lineTo(0, hy - 0.58 * S);
      g.lineTo(0.15 * S, hy - 0.2 * S);
      g.fill();
      disc(g, 0, hy - 0.58 * S, 0.05 * S, '#fff');
    } else if (o.hat) {
      disc(g, 0, hy - 0.17 * S, 0.36 * S, '#2a2530', 0.09 * S); // cachorro canario
      g.fillStyle = '#2a2530';
      roundRect(g, -0.19 * S, hy - 0.42 * S, 0.38 * S, 0.26 * S, 0.08 * S);
      g.fill();
    }
    g.restore();
  }

  drawNpc(g, n, t) {
    const q = this.proj(n.x, n.y);
    disc(g, q.x, q.y, 0.32 * this.S, 'rgba(0,0,0,0.28)', 0.2 * this.S);
    const beat = t * (this.rush ? 9 : 6) + n.look.p;
    const conga = n.kind === 'conga';
    this.person(g, n.x, n.y, 0, {
      ...n.look,
      phase: beat,
      bob: Math.abs(Math.sin(beat)) * (conga ? 0.14 : 0.09),
      lean: n.scared > 0 ? Math.sin(t * 40) * 0.07 : Math.sin(beat) * 0.13,
      arms: n.scared > 0 || n.cheer > 0 || Math.sin(beat * 0.25 + n.look.p) > 0.2 || (conga && n.i === 0) ? 'up' : 'down',
      face: Math.sign(n.vx),
      mouth: n.scared > 0 || n.cheer > 0 ? 1 : 0,
      scale: conga ? 0.4 + 0.6 * n.grow : 1,
    });
  }

  drawSeat(g, t, s, time) {
    const S = this.S;
    const { x, y } = s;
    const shake = s.warn > 0 ? Math.sin(time * 50) * 0.04 : 0;
    const q = this.proj(x + shake, y);
    disc(g, q.x, q.y, 0.34 * S, 'rgba(0,0,0,0.25)', 0.22 * S);
    // Silla de madera y enea.
    g.fillStyle = '#8a5a2e';
    roundRect(g, q.x - 0.27 * S, q.y - 0.36 * S, 0.54 * S, 0.36 * S, 5);
    g.fill();
    g.fillStyle = '#d9b36a';
    roundRect(g, q.x - 0.27 * S, q.y - 0.42 * S, 0.54 * S, 0.16 * S, 5);
    g.fill();
    const beat = time * 4 + s.look.p;
    const up = t.happy > 0;
    this.person(g, x + shake, y, s.out > 0.1 ? 0.12 : 0, {
      ...s.look,
      sit: s.out < 0.1,
      phase: beat,
      bob: up ? Math.abs(Math.sin(beat * 2.4)) * 0.14 : 0,
      lean: Math.sin(beat * 0.4) * 0.04,
      arms: up || (t.order && t.order.t < 7 && Math.sin(beat) > 0) ? 'up' : 'down',
      face: -Math.round(Math.cos(s.a)),
      sad: t.angry > 0 || (t.order && t.order.t < 7),
      mouth: up ? 1 : 0,
    });
    if (s.warn > 0) label(g, '¡!', q.x, q.y - 1.65 * S, S * 0.45, '#ff4757');
  }

  drawTable(g, t, time) {
    const S = this.S;
    const f = this.proj(t.x, t.y);
    const q = this.proj(t.x, t.y, 0.55);
    const R = 0.86 * S;
    const ry = R * 0.68;
    disc(g, f.x, f.y + 0.1 * S, R * 0.95, 'rgba(0,0,0,0.3)', ry * 0.9);
    // Barril de vino haciendo de mesa.
    g.fillStyle = '#6b4020';
    roundRect(g, q.x - 0.55 * S, q.y, 1.1 * S, f.y - q.y + 0.38 * S, 0.2 * S);
    g.fill();
    g.fillStyle = '#3a3442';
    g.fillRect(q.x - 0.57 * S, q.y + ry * 0.95, 1.14 * S, 0.07 * S);
    const o = t.order;
    const vip = o?.kind === 'barra';
    disc(g, q.x, q.y + 0.09 * S, R, '#7a4b26', ry);
    disc(g, q.x, q.y, R, o ? (vip ? '#ffe7a0' : '#fff6e2') : '#b98350', ry);
    if (!o) {
      g.font = `${Math.round(0.42 * S)}px system-ui`;
      g.textAlign = 'center';
      if (t.happy > 0) for (const dx of [-0.36, 0.02, 0.4]) glass(g, q.x + dx * S, q.y + 0.12 * S, S * 0.42, 'cana', 0.6, 0, 0);
      else g.fillText(['🥔', '🧀', '🐟', '🫒'][t.i % 4], q.x, q.y + 0.15 * S);
      return;
    }
    // La paciencia es el borde de la mesa.
    const frac = clamp(o.t / o.t0, 0, 1);
    const hurry = o.t < 7;
    const col = vip ? '#ff9f1a' : frac > 0.55 ? '#1fae5b' : frac > 0.28 ? '#f39c12' : '#ff4757';
    g.lineCap = 'butt';
    g.strokeStyle = 'rgba(18,15,38,0.35)';
    g.lineWidth = 0.13 * S;
    g.beginPath();
    g.ellipse(q.x, q.y, R * 0.92, ry * 0.9, 0, 0, TAU);
    g.stroke();
    g.strokeStyle = col;
    g.beginPath();
    g.ellipse(q.x, q.y, R * 0.92, ry * 0.9, 0, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
    g.stroke();
    const pop = hurry ? 1 + 0.09 * Math.sin(time * 14) : 1;
    const u = S * pop;
    if (vip) glass(g, q.x, q.y + 0.34 * u, 0.95 * u, 'barra', 1, 0, 0);
    else {
      glass(g, q.x + 0.27 * u, q.y + 0.3 * u, 0.8 * u, 'cana', 1, 0, 0);
      g.font = `900 ${Math.round(0.74 * u)}px system-ui`;
      g.textAlign = 'center';
      g.fillStyle = hurry ? '#d11f38' : INK;
      g.fillText(String(o.n), q.x - 0.22 * u, q.y + 0.26 * u);
    }
  }

  drawSay(g, t) {
    if (!t.say) return;
    const q = this.proj(t.x, t.y, 2.05);
    label(g, t.say.text, q.x, q.y, this.S * 0.3, t.angry > 0 ? '#ff8a94' : '#d8ffe6', 'center', 800);
  }

  drawWaiter(g, p, t) {
    const S = this.S;
    const v = len(p.vx, p.vy);
    const down = p.stun > 0;
    this.person(g, p.x, p.y, 0, {
      skin: p.skin,
      hair: p.hair,
      shirt: p.color,
      pants: '#1d1930',
      apron: true,
      sit: down,
      phase: v > 0.3 ? p.walk : 0,
      bob: down ? -0.32 : v > 0.3 ? Math.abs(Math.sin(p.walk)) * 0.05 : 0,
      lean: down ? Math.sin(t * 20) * 0.12 : clamp(p.vx * 0.03, -0.2, 0.2),
      arms: down ? 'up' : 'one',
      face: p.face,
      mouth: p.shoutT > 0 || down ? 1.3 : p.risk > 0.8 ? 0.8 : 0,
    });
    if (down) return;
    // Brazo que sostiene la bandeja.
    const q = this.proj(p.x, p.y);
    const c = this.trayAt(p);
    g.strokeStyle = p.skin;
    g.lineWidth = 0.12 * S;
    g.beginPath();
    g.moveTo(q.x + 0.24 * S, q.y - 0.72 * S);
    g.quadraticCurveTo(q.x + 0.52 * S, q.y - 1.2 * S, c.x + 0.1 * S, c.y + 0.05 * S);
    g.stroke();
  }

  trayAt(p) {
    const c = this.proj(p.x, p.y, 1.95);
    return { x: c.x + p.tilt.x * 0.1 * this.S, y: c.y };
  }

  drawPlayerTray(g, p, t) {
    const S = this.S;
    if (p.stun <= 0) {
      const c = this.trayAt(p);
      const R = 0.74 * S;
      const { x: tx, y: ty } = p.tilt;
      const loaded = p.glasses.length > 0;
      const risky = loaded && p.risk > 0.72;
      // Plano inclinado: mismo truco para el plato y para la base de los vasos.
      const at = (u, v) => ({ x: c.x + u * R, y: c.y + v * R * 0.52 + (u * tx + v * ty) * R * 0.4 });
      const plate = (r, dy, col) => {
        g.save();
        g.transform(R * r, R * 0.4 * tx * r, 0, (R * 0.52 + R * 0.4 * ty) * r, c.x, c.y + dy);
        g.beginPath();
        g.arc(0, 0, 1, 0, TAU);
        g.restore();
        g.fillStyle = col;
        g.fill();
      };
      plate(1.16, 0.07 * S, shade(p.color, -0.45));
      plate(1.16, 0, risky && Math.sin(t * 22) > 0 ? '#ff4757' : p.color);
      plate(1.02, 0, '#d5dae6');
      plate(0.94, 0, '#eef1f8');
      for (const q of [...p.glasses].sort((a, b) => a.v - b.v)) {
        const s = at(q.u, q.v);
        const r = len(q.u, q.v);
        glass(g, s.x, s.y + 0.03 * S, S * 0.58 * (1 + q.pop * 1.2), q.kind, q.fill, q.sx, q.u * 0.14 + (r > 0.72 ? Math.sin(t * 40) * 0.1 : 0), r > 0.72);
      }
    }
    const f = this.proj(p.x, p.y);
    label(g, p.name, f.x, f.y + 0.4 * S, S * 0.24, p.color, 'center', 800);
  }

  drawAnimal(g, icon, x, y, size, vx, hop) {
    const S = this.S;
    const q = this.proj(x, y);
    disc(g, q.x, q.y, 0.42 * size * S, 'rgba(0,0,0,0.3)', 0.2 * size * S);
    g.save();
    g.translate(q.x, q.y - hop * S);
    if (vx > 0) g.scale(-1, 1); // los emojis de animales miran a la izquierda
    g.font = `${Math.round(size * S)}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText(icon, 0, 0.1 * S);
    g.restore();
  }

  drawBall(g, b) {
    const S = this.S;
    const s = this.proj(b.x, b.y);
    const q = this.proj(b.x, b.y, b.z);
    disc(g, s.x, s.y, 0.22 * S, 'rgba(0,0,0,0.35)', 0.13 * S);
    g.save();
    g.globalAlpha = Math.min(1, b.t * 2);
    g.translate(q.x, q.y);
    g.rotate(b.spin);
    g.font = `${Math.round(0.55 * S)}px system-ui`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText('⚽', 0, 0);
    g.restore();
  }

  drawVignette(g, w, h, t) {
    if (!this.rush) return;
    // Hora punta: los bordes laten en rojo.
    const v = g.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, h * 1.02);
    v.addColorStop(0, 'rgba(255,80,40,0)');
    v.addColorStop(1, `rgba(255,80,40,${0.2 + 0.12 * Math.sin(t * 8)})`);
    g.fillStyle = v;
    g.fillRect(-20, -20, w + 40, h + 40);
  }

  drawHud(g, w, h, t) {
    if (this.phase === 'results') {
      if (this.solo) this.drawSoloEnd(g, w, h, t);
      else drawPodium(g, w, h, '🍻 ¡LA CUENTA, POR FAVOR! 🍻', this.ranking(), (q) => `${q.points} € · ${q.served} 🍺 · ${q.broken} rotas`);
      return;
    }
    drawScores(g, w, this.players, (p) => ({ value: `${p.points} €`, icon: p.isBot ? '🤖' : '', active: p.points > 0 && p === this.ranking()[0] }));
    const left = Math.max(0, Math.ceil(this.clock));
    const small = this.clock < RUSH;
    label(g, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, w - 74, 56, 42 * (small ? 1 + 0.06 * Math.sin(t * 8) : 1), small ? '#ff4757' : '#ffc312');
    if (this.rush) label(g, '×2', 62, 58, 46 + 4 * Math.sin(t * 8), '#ff7a45');
    if (this.solo) this.drawGoal(g, w);
    if (this.phase === 'play' && this.clock < 10 && !this.banner) label(g, String(left), w / 2, h * 0.5, h * 0.16, 'rgba(255,255,255,0.75)');
    if (this.note && this.phase === 'play') {
      g.font = '800 24px system-ui';
      const tw = g.measureText(this.note.text).width + 44;
      g.fillStyle = 'rgba(18,15,38,0.88)';
      roundRect(g, w / 2 - tw / 2, h - 46, tw, 40, 20);
      g.fill();
      g.fillStyle = this.note.color;
      g.textAlign = 'center';
      g.fillText(this.note.text, w / 2, h - 18);
    }
    if (this.phase === 'intro') this.drawRules(g, w, h);
    drawBanner(g, w, h, this.banner);
  }

  drawGoal(g, w) {
    const p = this.players[0];
    const st = this.stars(p);
    const goal = STARS[Math.min(2, st)];
    label(g, st > 2 ? '⭐⭐⭐ ¡A por más!' : `${'⭐'.repeat(st + 1)} a los ${goal} €`, w / 2 + 145, 48, 24, '#ffc312', 'left', 800);
  }

  drawSoloEnd(g, w, h, t) {
    const p = this.players[0];
    const st = this.stars(p);
    g.fillStyle = 'rgba(10,8,22,0.88)';
    g.fillRect(0, 0, w, h);
    label(g, SOLO_END[st], w / 2, h * 0.17, h * 0.07, '#ffc312');
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    for (let i = 0; i < 3; i++) {
      const won = i < st;
      g.globalAlpha = won ? 1 : 0.18;
      g.font = `${Math.round(h * (i === 1 ? 0.19 : 0.15) * (won ? 1 + 0.03 * Math.sin(t * 4 + i) : 1))}px system-ui`;
      g.fillText('⭐', w / 2 + (i - 1) * h * 0.22, h * (i === 1 ? 0.4 : 0.42));
    }
    g.globalAlpha = 1;
    label(g, `${p.points} €`, w / 2, h * 0.6, h * 0.13, p.color);
    label(g, `${p.served} servidas  ·  ${p.broken} rotas  ·  mejor viaje ${p.bestTrip} €`, w / 2, h * 0.69, h * 0.034, '#fff', 'center', 700);
    label(g, st < 3 ? `Siguiente estrella: ${STARS[st]} €` : '¡No te queda ni una estrella por ganar!', w / 2, h * 0.76, h * 0.03, '#ffe08a', 'center', 700);
    g.font = `700 ${Math.round(h * 0.024)}px system-ui`;
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillText('El anfitrión elige en su móvil: 🔁 Revancha o 🏠 Menú   ·   (teclado: Enter / Esc)', w / 2, h * 0.92);
  }

  drawRules(g, w, h) {
    const k = Math.min(1, w / 1300, h / 760);
    const cw = 980 * k;
    const ch = 440 * k;
    const x = (w - cw) / 2;
    const y = h - ch - 56 * k;
    g.fillStyle = 'rgba(18,15,38,0.93)';
    roundRect(g, x, y, cw, ch, 28 * k);
    g.fill();
    g.strokeStyle = '#ffc312';
    g.lineWidth = 4;
    g.stroke();
    label(g, 'EL MÓVIL ES LA BANDEJA', w / 2, y + 66 * k, 46 * k, '#ffc312');
    const rows = [
      ['🍺', 'Párate en la BARRA y te cargan cañas. Tú decides cuántas.'],
      ['🍽️', 'Llévalas a una mesa con número: cuanto más llenas, más pagan.'],
      ['💨', 'Inclina POCO y agarran. Inclina MUCHO y corres… ¡y resbalan!'],
      ['📢', 'El botón grita y aparta a la gente (y asusta a los rivales).'],
    ];
    rows.forEach(([icon, text], i) => {
      const ry = y + (140 + i * 62) * k;
      g.font = `${Math.round(38 * k)}px system-ui`;
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.fillText(icon, x + 62 * k, ry);
      g.textAlign = 'left';
      g.font = `700 ${Math.round(27 * k)}px system-ui`;
      g.fillText(text, x + 108 * k, ry - 3 * k);
    });
    const n = Math.ceil(this.phaseT);
    label(g, n <= 3 ? String(Math.max(1, n)) : 'Móvil plano…', w / 2, y + ch - 24 * k, (n <= 3 ? 58 : 32) * k, '#2ed573');
  }
}

/** Vaso visto de lado. (x, y) es la base; `k`, la escala en píxeles. */
function glass(g, x, y, k, kind, fill, slosh, lean, danger) {
  const w = k * 0.17;
  const h = k * (kind === 'barra' ? 0.62 : 0.72);
  g.save();
  g.translate(x, y);
  if (lean) g.rotate(lean);
  const at = (f) => w * (0.78 + 0.32 * f); // más ancho por arriba
  g.fillStyle = danger ? 'rgba(255,120,130,0.75)' : 'rgba(225,240,255,0.5)';
  g.beginPath();
  g.moveTo(-at(0), 0);
  g.lineTo(-at(1), -h);
  g.lineTo(at(1), -h);
  g.lineTo(at(0), 0);
  g.fill();
  const lv = 0.08 + fill * 0.74;
  const d = clamp(slosh, -1, 1) * 0.3;
  const layer = (a, b, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(-at(a), -h * a);
    g.lineTo(-at(b), -h * clamp(b - d * b, 0.03, 1));
    g.lineTo(at(b), -h * clamp(b + d * b, 0.03, 1));
    g.lineTo(at(a), -h * a);
    g.fill();
  };
  if (kind === 'barra') {
    // Barraquito: leche condensada, licor, café y espuma, por capas.
    layer(0.02, lv, '#f3e6c8');
    if (fill > 0.3) {
      layer(0.02, lv * 0.85, '#6b3a1e');
      layer(0.02, lv * 0.45, '#d98a2b');
    }
    layer(0.02, lv * 0.28, '#fff3d6');
  } else {
    layer(0.02, Math.min(1, lv + 0.16), '#fffdf3');
    layer(0.02, lv, '#ffae1f');
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.fillRect(-w * 0.55, -h * lv * 0.8, w * 0.25, h * lv * 0.6);
  }
  g.strokeStyle = danger ? '#ff2d43' : 'rgba(18,15,38,0.75)';
  g.lineWidth = Math.max(1.2, k * 0.035);
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-at(1), -h);
  g.lineTo(-at(0), 0);
  g.lineTo(at(0), 0);
  g.lineTo(at(1), -h);
  g.stroke();
  g.restore();
}
