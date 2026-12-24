// ¡QUE VIENE LA LAVA! — carrera de salto del pastor barranco abajo.
//
// - Inclinar anda y apunta; mantener el botón clava el garrote y carga;
//   soltar brinca. Un toque corto es un brinquito.
// - Cabras que embisten, riscos de picón que se desmoronan, géiseres de
//   Timanfaya y pellas de gofio que dan un súper brinco con terremoto.
// - Caer al barranco cuesta ~1,5 s. Solo elimina la lava; el eliminado vuelve
//   como guirre y tira cosas a los que quedan.
// - La ronda acaba cuando alguien se tira al mar o solo queda uno.
import { TAU, INK, clamp, rand, pick, shuffle, shade, roundRect, disc, label, drawBanner, drawScores, drawPodium } from './common.js';

// Unidades: metros y segundos. La Y crece hacia arriba y p.y son los pies.
const STEP = 1 / 120;
const G = 18;
const V0 = 4.6; // brinco de un toque
const V1 = 11.8; // brinco a tope
const CHARGE = 0.72; // segundos hasta cargar del todo
const WALK = 4.3;
const AIR = 4.2; // control en el aire (m/s²)
const HW = 0.32; // medio ancho del pastor
const TALL = 1.6;
const GRAB = 0.75; // si llega casi, se agarra al borde
const SUPER = 1.2; // lo que multiplica el gofio
const ROUNDS = 3;
const LEN = [118, 132, 146]; // largo del barranco por ronda
const DEFAULT_AIM = (52 * Math.PI) / 180;
const DEAD = 0.14; // inclinación que se ignora
const SEA_DROP = 5.5;
const VIEW_MIN = 23;
const VIEW_MAX = 40;
const MAX_LAG = 26.5; // la lava nunca se queda más atrás del primero
const POINTS = { 1: [3], 2: [3, 1], 3: [4, 2, 1], 4: [5, 3, 2, 1] };
const DROP_CD = 1.9;

const DROPS = {
  chola: { icon: '🩴', name: 'Chola', w: 3 },
  huevo: { icon: '🥚', name: 'Huevo resbaladizo', w: 3 },
  gofio: { icon: '🥣', name: 'Saco de gofio', w: 2 },
  cabra: { icon: '🐐', name: 'Cabra', w: 2 },
};
const TWISTS = {
  barranco: { name: 'BARRANCO ABAJO', sub: 'Corre, que la lava no espera' },
  cabras: { name: '¡CABRAS SUELTAS!', sub: 'Se ha abierto el corral y están de mal humor' },
  timanfaya: { name: '¡GÉISERES!', sub: 'Súbete al agujero que echa humo y verás' },
  erupcion: { name: '¡ERUPCIÓN!', sub: 'Llueven piedras del cielo · ¡PUNTOS DOBLES!' },
};
const PAL = {
  barranco: { sky: ['#2b7fd4', '#8fd3f4', '#ffe6b8'], sea: '#1b86b4', far: '#93a9c9', mid: '#7f7f9e', near: '#5b5878', plant: '#4a5a5c', rock: '#5a586c', top: '#d8bd72', mist: '205,220,235', glow: 0.25 },
  tarde: { sky: ['#3b2a78', '#e2607c', '#ffc06a'], sea: '#7a4f93', far: '#a0628f', mid: '#774a7d', near: '#50365f', plant: '#3a2c4c', rock: '#564860', top: '#e8b060', mist: '240,160,130', glow: 0.4 },
  noche: { sky: ['#12081f', '#5a1431', '#f0622c'], sea: '#4a1c3a', far: '#5b2340', mid: '#3d1a36', near: '#2a142b', plant: '#1c0e20', rock: '#4a3a4c', top: '#cf8f52', mist: '150,50,40', glow: 0.7 },
};
const OUCH = ['¡ÑOS!', '¡AGÜITA!', '¡CHACHO!', '¡FUERTE LEÑAZO!', '¡MUCHACHO!'];
const FALL = ['¡AYYYY!', '¡P’ABAJO!', '¡ÑOOOS!', '¡QUE ME CAIGO!'];

const lerp = (a, b, t) => a + (b - a) * t;
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

function halo(g, x, y, r, rgb, a) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, `rgba(${rgb},${a})`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  disc(g, x, y, r, grad);
}

/** Ángulo del brinco. Sin inclinar sale hacia delante; a la izquierda pasa por la vertical y acaba hacia atrás. */
function aimAngle(x, y) {
  const deg = x >= 0 ? lerp(52, 34, x) + Math.max(0, -y) * 24 : lerp(52, 138, Math.min(1, -x * 1.05));
  return (deg * Math.PI) / 180;
}

/** Velocidad para caer a `dx` metros y `dy` de altura saliendo con ese ángulo. */
function speedFor(dx, dy, ang) {
  const k = dx * Math.tan(ang) - dy;
  return k <= 0.02 ? Infinity : Math.sqrt((G * dx * dx) / (2 * Math.cos(ang) ** 2 * k));
}
const chargeFor = (dx, dy, ang) => (speedFor(dx, dy, ang) - V0) / (V1 - V0);

/** Barranco al azar. Garantiza que cada hueco se salva SIN apuntar, aunque falte un risco de picón. */
export function makeLevel(twist, len) {
  const L = [{ x0: -16, x1: 8.5, y: 0, kind: 'roca' }];
  let x = 8.5;
  let y = 0;
  while (x < len) {
    const d = clamp(x / len, 0, 1);
    const prev = L.at(-1);
    const before = L.at(-2);
    const loose = prev.kind === 'picon';
    const crumble = L.length > 2 && !loose && Math.random() < 0.2 + 0.12 * d;
    let gap;
    let dy;
    for (let n = 0; ; n++) {
      const tight = loose || crumble;
      gap = tight ? rand(1.3, 2) : rand(1.8, 3.5 + 2.1 * d);
      dy = Math.random() < 0.27 ? rand(0.2, 0.9) : rand(-2.9, -0.4);
      if (tight) dy = clamp(dy, -1.3, 0.35);
      const ok = chargeFor(gap + 0.2, dy, DEFAULT_AIM) < 0.88;
      const okBefore = !loose || chargeFor(x + gap - before.x1 + 0.2, y + dy - before.y, DEFAULT_AIM) < 0.95;
      if ((ok && okBefore) || n > 60) {
        if (n > 60) {
          gap = 1.3;
          dy = -1;
        }
        break;
      }
    }
    const w = crumble ? rand(1.7, 2.2) : rand(3.1, 6) - 1.1 * d;
    x += gap;
    y += dy;
    L.push({ x0: x, x1: x + w, y, kind: crumble ? 'picon' : 'roca' });
    x += w;
  }
  if (L.at(-1).kind === 'picon') L.pop(); // antes del risco final, suelo firme
  const last = L.at(-1);
  L.push({ x0: last.x1 + 2.2, x1: last.x1 + 9.5, y: last.y - 0.6, kind: 'roca', cliff: true });
  L.forEach((l, i) => Object.assign(l, { i, seed: i * 17 + Math.floor(rand(0, 999)), w: l.x1 - l.x0, gone: false, shakeT: 0, fallY: 0, fallV: 0, dents: 0 }));

  const goats = [];
  const geysers = [];
  const gofio = [];
  for (const l of L.slice(1, -1)) {
    if (l.kind === 'picon') continue;
    const target = [L[l.i + 2], L[l.i + 1], L[l.i + 3]].find((t) => t && t.kind === 'roca');
    if (target && l.i > 1 && l.w > 2.8 && Math.random() < (twist === 'timanfaya' ? 0.55 : 0.12)) {
      geysers.push({ l, x: lerp(l.x0, l.x1, 0.62), t: rand(0, 3), target });
    } else if (l.w > 3.3 && l.i > 1 && Math.random() < (twist === 'cabras' ? 0.9 : 0.36)) {
      goats.push(newGoat(l, lerp(l.x0, l.x1, rand(0.4, 0.8))));
      if (twist === 'cabras' && l.w > 4.6) goats.push(newGoat(l, l.x0 + 1));
    }
  }
  for (let i = 3; i < L.length - 2; i += Math.floor(rand(4, 7))) {
    const a = L[i];
    const b = L[i + 1];
    gofio.push({ x: (a.x1 + b.x0) / 2, y: Math.max(a.y, b.y) + 2, back: 0 });
  }
  const end = L.at(-1);
  return { L, goats, geysers, gofio, end, seaX: end.x1, seaY: end.y - SEA_DROP };
}

function newGoat(l, x) {
  return { l, x, y: l ? l.y : 0, vx: 0, vy: 0, dir: pick([-1, 1]), mode: 'walk', t: rand(0.3, 2), cd: 0, life: Infinity };
}

export default class Lava {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.map((p) => ({
      ...p,
      points: 0,
      wins: 0,
      stomps: 0,
      falls: 0,
      pranks: 0,
      leaps: 0,
      rides: 0,
      dist: 0,
      input: { x: 0, y: 0 },
      ai: {},
      state: 'run',
      x: 0,
      y: 0,
    }));
    this.rounds = ['barranco', pick(['cabras', 'timanfaya']), 'erupcion'];
    this.round = 0;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.aspect = 16 / 9;
    this.particles = [];
    this.popups = [];
    this.stars = Array.from({ length: 60 }, () => [Math.random(), Math.random() * 0.45, rand(0.6, 1.8)]);
  }

  // ------------------------------------------------------------------ flujo
  start() {
    this.audio.music('lava');
    this.newRound();
  }

  destroy() {
    this.audio.stopMusic();
  }

  newRound() {
    this.twist = this.rounds[this.round];
    this.round++;
    this.pal = PAL[['barranco', 'tarde', 'noche'][this.round - 1]];
    Object.assign(this, makeLevel(this.twist, LEN[this.round - 1]));
    this.lava = -14;
    this.lavaV = 0;
    this.runT = 0;
    this.slow = 1;
    this.rocks = [];
    this.rockIn = 3;
    this.drops = [];
    this.particles = [];
    this.popups = [];
    this.outOrder = [];
    this.order = null;
    this.diver = null;
    this.sayIn = 0;
    this.count = 4;
    const n = this.players.length;
    this.players.forEach((p, i) => {
      const place = (i + this.round) % n;
      Object.assign(p, {
        state: 'run',
        x: 1.2 + place * 1.7,
        y: 0,
        vx: 0,
        vy: 0,
        ground: this.L[0],
        lastL: this.L[0],
        input: { x: 0, y: 0 },
        hold: false,
        charging: false,
        charge: 0,
        aim: DEFAULT_AIM,
        face: 1,
        stun: 0,
        inv: 0,
        shove: 0,
        dusty: 0,
        squash: 0,
        landT: 9,
        wait: 0,
        superLeap: false,
        gapL: null,
        sameGap: 0,
        flying: false,
        walk: 0,
        roundPranks: 0,
        cd: 0,
        load: null,
        ai: { wait: rand(0.1, 0.6), skill: rand(0.75, 1.1), plan: null },
      });
    });
    this.lead = 5;
    this.cam = null;
    this.moveCam(1);
    this.setBanner(TWISTS[this.twist].name, `Ronda ${this.round} de ${ROUNDS} · ${TWISTS[this.twist].sub}`, 2.4);
    if (this.round > 1) this.audio.fanfare();
    this.phase = 'intro';
    this.phaseT = this.round === 1 ? 5.4 : 4.4;
    this.syncUi();
  }

  endRound(diver) {
    if (this.phase !== 'run') return;
    this.phase = 'end';
    this.phaseT = 5.2;
    this.slow = 0.35;
    this.diver = diver;
    const left = this.players.filter((p) => p.state !== 'guirre' && p !== diver).sort((a, b) => b.x - a.x);
    this.order = [diver, ...left, ...[...this.outOrder].reverse()].filter(Boolean);
    const mult = this.round === ROUNDS ? 2 : 1;
    this.gains = this.order.map((p, i) => {
      const pts = (POINTS[this.players.length][i] || 0) * mult;
      p.points += pts;
      return { p, pts, extra: Math.min(2, p.roundPranks) };
    });
    for (const p of this.players) p.dist += p.x;
    const win = this.order[0];
    win.wins++;
    this.setBanner(diver ? '¡CHAPUZÓN!' : '¡SE SALVÓ!', diver ? `${win.name} se tira al mar` : `${win.name} es quien queda en pie`, 1.9, win.color);
    this.audio.win();
    this.ctx.vibrate(win.id, [60, 40, 60, 40, 160]);
    this.syncUi();
  }

  showResults() {
    this.phase = 'results';
    this.finished = true;
    this.banner = null;
    this.audio.fanfare();
    this.syncUi();
  }

  ranking() {
    return [...this.players].sort((a, b) => b.points - a.points || b.wins - a.wins || b.dist - a.dist);
  }

  setBanner(text, sub, t, color) {
    this.banner = { text, sub, t, t0: t, color };
  }

  // -------------------------------------------------------------------- mandos
  syncUi() {
    for (const p of this.players) this.sendUi(p);
  }

  sendUi(p) {
    if (p.isBot) return;
    if (this.phase === 'results') {
      const place = this.ranking().indexOf(p) + 1;
      this.ctx.ui(p.id, {
        layout: 'results',
        place,
        title: place === 1 ? '¡El mejor pastor de la isla! 🏆' : place === 2 ? '¡Por un brinco!' : 'Chamuscado, pero con dignidad…',
        text: `${p.points} puntos · ${p.stomps} pisotones · ${p.falls} caídas · ${p.pranks} trastadas`,
      });
    } else if (this.phase === 'end') {
      const i = this.order.indexOf(p);
      this.ctx.ui(p.id, { layout: 'message', emoji: i === 0 ? '🌊' : p.state === 'guirre' ? '🦅' : '😮‍💨', title: `${i + 1}º en esta ronda`, text: `+${this.gains[i].pts} puntos${this.gains[i].extra ? ` y +${this.gains[i].extra} por trastadas` : ''}` });
    } else if (p.state === 'guirre') {
      this.ctx.ui(p.id, { layout: 'tilt', key: `g${this.round}`, mode: 'duck', button: '¡SOLTAR!', buttonHint: 'que les caiga encima', hint: '🦅 ¡Eres un guirre! Inclina (o arrastra) para volar' });
      this.sendLoad(p);
    } else {
      this.ctx.ui(p.id, { layout: 'tilt', key: `r${this.round}`, calib: this.round, button: '¡BRINCAR!', buttonHint: 'mantén para cargar · suelta para saltar', hint: 'Inclina (o arrastra) para andar y apuntar' });
      if (this.phase === 'intro') this.ctx.hud(p.id, { status: 'Coge postura: así será tu centro' });
    }
  }

  sendLoad(p) {
    if (!p.isBot) this.ctx.hud(p.id, { status: p.load ? `Llevas: ${DROPS[p.load].icon} ${DROPS[p.load].name}` : 'Buscando algo que tirar…' });
  }

  input(id, data) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !data) return;
    if ('x' in data) {
      p.input.x = clamp(Number(data.x) || 0, -1, 1);
      p.input.y = clamp(Number(data.y) || 0, -1, 1);
    }
    if (data.b === 'action') this.press(p, !!data.down);
  }

  // Teclado (jugador 1): AD o flechas andan y apuntan, espacio carga/brinca.
  key(e, down) {
    const p = this.players[0];
    const k = { ArrowLeft: 'a', ArrowRight: 'd', ArrowUp: 'w', ArrowDown: 's' }[e.key] || String(e.key).toLowerCase();
    this.keys = this.keys || {};
    if (k.length === 1 && 'wasd'.includes(k)) {
      this.keys[k] = down;
      p.input.x = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      p.input.y = (this.keys.s ? 1 : 0) - (this.keys.w ? 1 : 0);
      p.keyboard = true;
    } else if (k === ' ') {
      e.preventDefault?.();
      if (e.repeat) return;
      p.keyboard = true;
      this.press(p, down);
    }
  }

  playersChanged() {}

  press(p, down) {
    if (this.phase !== 'run') {
      p.hold = this.phase === 'intro' && down; // se puede salir ya cargando
      return;
    }
    if (p.state === 'guirre') {
      if (down) this.dropThing(p);
      return;
    }
    p.hold = down;
    if (!down && p.charging) this.leap(p);
  }

  // ------------------------------------------------------------------ acciones
  power(p) {
    return (V0 + (V1 - V0) * p.charge) * (p.superLeap ? SUPER : 1) * (p.dusty > 0 ? 0.88 : 1);
  }

  leap(p) {
    const v = this.power(p);
    p.vx = Math.cos(p.aim) * v;
    p.vy = Math.sin(p.aim) * v;
    if (Math.abs(p.vx) > 0.5) p.face = Math.sign(p.vx);
    p.ground = null;
    p.charging = false;
    p.flying = p.superLeap; // aterriza con terremoto
    p.superLeap = false;
    p.leaps++;
    this.audio.whoosh();
    if (p.flying) this.audio.boing();
    this.dust(p.x, p.y, 6 + p.charge * 6);
    p.charge = 0;
  }

  unplant(p) {
    p.charging = false;
    p.charge = 0;
  }

  hurt(p, t) {
    p.stun = Math.max(p.stun, t);
    this.unplant(p);
    p.ai.plan = null;
  }

  knock(p, vx, vy) {
    p.vx = vx;
    p.vy = vy;
    p.ground = null;
    p.shove = 0.45;
    this.unplant(p);
    p.ai.plan = null;
  }

  dropThing(p) {
    if (p.cd > 0 || !p.load) return;
    p.cd = DROP_CD;
    this.drops.push({ kind: p.load, x: p.x, y: p.y - 0.7, vx: p.vx * 0.35, vy: -1, owner: p, a: 0 });
    p.load = null;
    this.audio.pop();
    this.sendLoad(p);
  }

  randomLoad() {
    const bag = Object.entries(DROPS).flatMap(([k, d]) => Array(d.w).fill(k));
    return pick(bag);
  }

  prank(owner, victim, text) {
    this.popup(victim.x, victim.y + 2.2, text, owner?.color || '#fff');
    this.ctx.vibrate(victim.id, [90, 40, 90]);
    if (!owner) return;
    owner.pranks++;
    owner.roundPranks++;
    this.ctx.vibrate(owner.id, 40);
    if (owner.roundPranks <= 2) {
      owner.points++;
      this.popup(owner.x, owner.y + 1, '+1 ¡TRASTADA!', owner.color);
    }
  }

  burn(p) {
    p.state = 'guirre';
    p.y = Math.max(p.y, this.floor(p.x)) + 4;
    p.x = this.lava + 4;
    p.vx = 3;
    p.vy = 3;
    p.hold = false;
    p.stun = 0;
    this.unplant(p);
    p.cd = 1;
    p.load = null;
    p.ai = { err: rand(-1, 1), wait: 1 };
    this.outOrder.push(p);
    this.audio.explode();
    this.shake = 0.8;
    this.burst(this.lava + 0.5, p.y - 4, ['#ffe27a', '#ff8a1f', '#e8330f'], 34, 8);
    this.popup(this.lava + 4, p.y - 1.5, '¡CHAMUSCADO!', p.color, 1.8);
    this.ctx.vibrate(p.id, [250, 80, 250]);
    this.sendUi(p);
  }

  // ---------------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.slow = Math.min(1, this.slow + dt * 0.35);
    this.acc += dt * this.slow;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    this.moveCam(1 - Math.exp(-dt * 3.2));
    this.shake = Math.max(0, this.shake - dt * 2);
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
  }

  tick(dt) {
    for (const q of this.particles) {
      q.life -= dt;
      q.vy -= (q.g ?? 12) * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    if (this.phase === 'results') return;
    this.phaseT -= dt;

    if (this.phase === 'intro') {
      const c = Math.ceil(this.phaseT);
      if (c < this.count && c > 0) {
        this.count = c;
        this.audio.tick();
      }
      if (this.phaseT <= 0) {
        this.phase = 'run';
        this.audio.go();
        this.setBanner('¡ARREANDO!', '', 0.8);
        for (const p of this.players) this.ctx.vibrate(p.id, 80);
      }
    } else if (this.phase === 'end' && this.phaseT <= 0) {
      if (this.round >= ROUNDS) this.showResults();
      else this.newRound();
      return;
    }

    if (this.phase === 'run') {
      this.runT += dt;
      this.moveLava(dt);
      if (this.twist === 'erupcion') this.eruption(dt);
      this.tellPhones(dt);
    }
    const live = this.phase === 'run' || this.phase === 'end';
    for (const p of this.players) {
      if (live && !p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      if (p.state === 'guirre') this.fly(p, dt);
      else if (p.state === 'fallen') {
        p.wait -= dt;
        if (p.wait <= 0) this.respawn(p);
      } else if (p.state === 'run') this.movePlayer(p, dt);
    }
    this.collidePlayers();
    this.moveLedges(dt);
    for (const c of this.goats) this.moveGoat(c, dt);
    this.goats = this.goats.filter((c) => !c.gone);
    this.moveGeysers(dt);
    this.moveDrops(dt);
    this.moveRocks(dt);
    this.pickGofio(dt);
    if (this.phase === 'run') this.checkEnd();
  }

  moveLava(dt) {
    const alive = this.players.filter((p) => p.state !== 'guirre');
    this.lead = Math.max(...alive.map((p) => p.x), this.lava + 4);
    if (this.runT < 1) return;
    const lag = this.lead - this.lava;
    const want = lerp(20, 14.5, clamp(this.lead / this.seaX, 0, 1));
    const target = Math.min(9, Math.min(3.6, 1.5 + this.runT * 0.045 + this.round * 0.12) + Math.max(0, lag - want) * 0.3 * clamp(this.runT / 14, 0, 1));
    this.lavaV += (target - this.lavaV) * Math.min(1, dt * 2);
    this.lava = Math.max(this.lava + this.lavaV * dt, this.lead - MAX_LAG - clamp(11 - this.runT, 0, 7)); // al empezar, más margen
  }

  /** Dónde está el frente a cada altura: una lengua que por arriba va más retrasada. */
  front(y) {
    const t = this.time;
    return this.lava + Math.sin(y * 1.1 + t * 2.6) * 0.32 + Math.sin(y * 2.7 - t * 4.1) * 0.16 - Math.max(0, y - this.floor(this.lava) - 4.5) * 0.85;
  }

  checkEnd() {
    const alive = this.players.filter((p) => p.state !== 'guirre');
    alive.sort((a, b) => a.x - b.x);
    for (const p of alive) if (p.state === 'run' && p.x - 0.1 < this.front(p.y + 0.8)) this.burn(p);
    const left = this.players.filter((p) => p.state !== 'guirre').length;
    if (left === 0 || (left === 1 && this.players.length > 1)) this.endRound(null);
  }

  tellPhones(dt) {
    this.sayIn -= dt;
    if (this.sayIn > 0) return;
    this.sayIn = 0.4;
    const pos = this.positions();
    for (const p of this.players) {
      if (p.isBot || p.state === 'guirre') continue;
      const d = Math.max(0, Math.round(p.x - this.lava));
      const status = p.superLeap ? '🥣 ¡SÚPER BRINCO listo!' : d < 6 ? `🌋 ¡¡LAVA A ${d} m!!` : `Vas ${pos.indexOf(p) + 1}º · 🌋 a ${d} m`;
      if (status !== p.said) this.ctx.hud(p.id, { status });
      p.said = status;
      if (d < 5) this.ctx.vibrate(p.id, 35);
    }
  }

  positions() {
    return [...this.players].sort((a, b) => (a.state === 'guirre') - (b.state === 'guirre') || b.x - a.x);
  }

  movePlayer(p, dt) {
    const ix = Math.abs(p.input.x) < DEAD || this.phase === 'intro' ? 0 : p.input.x;
    // Al que va muy retrasado se le echa una mano sin que se note mucho.
    const back = clamp((this.lead - p.x - 6) / 12, 0, 1);
    p.stun = Math.max(0, p.stun - dt);
    p.inv = Math.max(0, p.inv - dt);
    p.shove = Math.max(0, p.shove - dt);
    p.dusty = Math.max(0, p.dusty - dt);
    p.squash = Math.max(0, p.squash - dt * 3);
    p.landT += dt;
    const l = p.ground;
    if (l) {
      if (l.gone) {
        p.ground = null;
        this.unplant(p);
        return;
      }
      p.y = l.y;
      const slick = this.drops.some((d) => d.slick && Math.abs(d.x - p.x) < 0.9 && Math.abs(d.y - p.y) < 0.4);
      if (slick && p.inv <= 0 && p.shove <= 0) {
        const d = this.drops.find((q) => q.slick && Math.abs(q.x - p.x) < 0.9 && Math.abs(q.y - p.y) < 0.4);
        d.life = 0;
        p.shove = 0.6;
        p.vx = (Math.abs(p.vx) > 0.5 ? Math.sign(p.vx) : p.face) * 6.5;
        this.hurt(p, 0.55);
        this.audio.boing();
        this.prank(d.owner, p, '¡RESBALÓN!');
      }
      if (p.hold && !p.charging && p.stun <= 0 && p.shove <= 0) {
        p.charging = true;
        p.charge = 0;
        p.chargeSnd = 0;
      }
      if (p.charging) {
        p.charge = Math.min(1, p.charge + (dt / CHARGE) * (1 + 0.35 * back));
        const a = aimAngle(ix, p.input.y);
        p.aim += (a - p.aim) * Math.min(1, dt * 14);
        p.face = Math.cos(p.aim) >= 0 ? 1 : -1;
        p.chargeSnd -= dt;
        if (p.chargeSnd <= 0 && p.charge < 1 && !p.isBot) {
          p.chargeSnd = 0.09;
          this.audio.charge(p.charge);
        }
      } else p.aim = aimAngle(ix, p.input.y);
      const want = p.charging || p.stun > 0 ? 0 : ix * WALK * (1 + 0.25 * back);
      p.vx += (want - p.vx) * Math.min(1, dt * (p.shove > 0 ? 1.2 : 13));
      if (want && Math.abs(want) > 0.4) p.face = Math.sign(want);
      const nx = p.x + p.vx * dt;
      // Andando no te caes: te quedas en el borde. Caerse es cosa de brincos y empujones.
      p.edge = 0;
      if (p.shove <= 0 && nx > l.x1 && p.x <= l.x1 && !l.cliff) p.edge = 1;
      if (p.shove <= 0 && nx < l.x0 && p.x >= l.x0) p.edge = -1;
      if (p.edge) p.vx = 0;
      else p.x = nx;
      p.walk += p.vx * dt;
      if (p.x > l.x1 + HW || p.x < l.x0 - HW) p.ground = null;
      return;
    }

    // En el aire.
    if (p.stun <= 0 && ix) p.vx = clamp(p.vx + ix * AIR * dt, -13, 13);
    p.vy -= G * dt;
    const y0 = p.y;
    const x0 = p.x;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    for (const s of this.L) {
      if (s.gone || p.x < s.x0 - HW || p.x > s.x1 + HW) continue;
      if (p.vy <= 0 && y0 >= s.y - 0.02 && p.y <= s.y) {
        this.land(p, s);
        return;
      }
      if (p.y < s.y && p.y + TALL * 0.8 > s.y - s.w * (s.kind === 'picon' ? 0.4 : 99)) {
        const left = x0 <= (s.x0 + s.x1) / 2;
        if (x0 >= s.x0 - HW && x0 <= s.x1 + HW) {
          // Acaba de salirse por el borde: que resbale hacia fuera, sin volver a agarrarse.
          p.x += (left ? -1 : 1) * 2 * dt;
          continue;
        }
        if (s.y - p.y < GRAB && p.vy < 4 && p.stun <= 0) {
          p.x = left ? s.x0 + 0.15 : s.x1 - 0.15;
          this.popup(p.x, s.y + 2.1, '¡Por los pelos!', '#fff', 0.8);
          this.land(p, s, true);
          return;
        }
        p.x = left ? s.x0 - HW : s.x1 + HW;
        if (Math.abs(p.vx) > 3) this.audio.bump(0.5);
        p.vx *= -0.15;
      }
    }
    if (p.x > this.seaX && p.y < this.seaY) {
      p.state = 'sea';
      p.y = this.seaY;
      p.stun = 0;
      p.superLeap = false;
      this.burst(p.x, this.seaY, ['#fff', '#bfeaff', '#5cc4ea'], 36, 8);
      this.audio.splash();
      this.endRound(p);
    } else if (p.x <= this.seaX && p.y < this.floor(p.x) - 5.5) {
      p.state = 'fallen';
      p.wait = 0.6;
      p.falls++;
      this.popup(p.x, p.y + 3.4, pick(FALL), p.color);
      this.audio.tone({ freq: 700, to: 140, dur: 0.5, type: 'triangle', vol: 0.2 });
      this.ctx.vibrate(p.id, 200);
    }
  }

  land(p, l, grab = false) {
    const hit = -p.vy;
    p.y = l.y;
    p.vy = 0;
    p.vx *= grab ? 0 : 0.35;
    p.ground = l;
    p.landT = 0;
    p.squash = Math.max(p.squash, clamp(hit / 26, 0, 0.45));
    p.x = clamp(p.x, l.x0, l.x1);
    if (l.kind === 'roca') p.lastL = l;
    if (hit > 3) {
      this.dust(p.x, p.y, 5);
      this.audio.bump(clamp(hit / 40, 0.05, 0.35));
    }
    if (l.kind === 'picon' && !l.shakeT) {
      l.shakeT = 0.001;
      this.audio.crumble();
    }
    p.ai.plan = null;
    p.ai.tx = null;
    p.ai.wait = rand(0.08, 0.48) / p.ai.skill;
    if (p.flying) {
      p.flying = false;
      this.quake(p);
    }
  }

  /** Aterrizaje con gofio: todo lo que haya cerca sale volando. */
  quake(p) {
    this.shake = 0.9;
    this.audio.explode();
    this.burst(p.x, p.y + 0.2, ['#e8cf9a', '#cfae6d', '#fff3d0'], 30, 7);
    this.popup(p.x, p.y + 2.4, '¡GOFIAZO!', p.color, 1.3);
    this.ctx.vibrate(p.id, 120);
    for (const q of this.players) {
      if (q === p || q.state !== 'run' || q.inv > 0 || Math.abs(q.x - p.x) > 3.6 || Math.abs(q.y - p.y) > 1.6) continue;
      this.knock(q, (Math.sign(q.x - p.x) || 1) * 5.5, 5.5);
      this.hurt(q, 0.5);
      this.ctx.vibrate(q.id, [80, 40, 80]);
    }
    for (const c of this.goats) if (Math.abs(c.x - p.x) < 4 && Math.abs(c.y - p.y) < 1.6) this.tossGoat(c, Math.sign(c.x - p.x) || 1);
  }

  respawn(p) {
    const ok = (l) => l && l.kind === 'roca' && !l.gone && l.x1 - 0.6 > this.lava + 6;
    let l = ok(p.lastL) ? p.lastL : this.L.find(ok) || this.end;
    // Dos caídas seguidas en el mismo hueco: a la tercera ya está al otro lado.
    p.sameGap = p.gapL === l ? p.sameGap + 1 : 1;
    p.gapL = l;
    if (p.sameGap >= 2) {
      l = this.L.slice(l.i + 1).find(ok) || l;
      p.sameGap = 0;
      this.popup(l.x0 + l.w * 0.7, l.y + 4.6, '¡Una ayudita!', '#fff', 1.2);
    }
    p.state = 'run';
    p.x = clamp(Math.max(lerp(l.x0, l.x1, 0.7), this.lava + 6.5), l.x0 + 0.4, l.x1 - 0.4);
    p.y = l.y + 1.6;
    p.vx = 0;
    p.vy = -1;
    p.ground = null;
    p.flying = false;
    p.stun = 0;
    p.shove = 0;
    p.inv = 1.7;
    this.unplant(p);
    p.ai.plan = null;
    p.ai.tx = null;
    this.audio.pop();
    this.burst(p.x, p.y + 0.8, ['#fff', p.color], 12, 3);
  }

  collidePlayers() {
    const ps = this.players.filter((p) => p.state === 'run' && p.inv <= 0);
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        let a = ps[i];
        let b = ps[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) > 0.72 || Math.abs(dy) > TALL + 0.1) continue;
        if (dy > 0) [a, b] = [b, a]; // a es el de arriba
        if (!a.ground && a.vy - b.vy < -1.5 && a.y - b.y > 0.75) {
          a.vy = 8.6;
          a.vx = a.vx * 0.7 + a.face * 1.2;
          a.y = b.y + TALL + 0.12;
          a.stomps++;
          a.ai.tx = null;
          if (!b.ground) b.vy = Math.min(b.vy, -5);
          b.squash = 0.8;
          this.hurt(b, 0.95);
          b.inv = 1.5;
          this.audio.boing();
          this.audio.smash();
          this.burst(b.x, b.y + TALL, ['#ffe45c', '#fff'], 14, 5);
          this.popup(b.x, b.y + 2.4, pick(['¡PISOTÓN!', ...OUCH]), a.color, 1.2);
          this.ctx.vibrate(b.id, [100, 50, 100]);
          this.ctx.vibrate(a.id, 50);
          continue;
        }
        if (Math.abs(dy) > 1.25) continue;
        const nx = Math.sign(b.x - a.x) || 1;
        const o = 0.72 - Math.abs(dx);
        const rel = (a.vx - b.vx) * nx;
        const ma = a.charging ? 3 : 1; // con el garrote clavado cuesta más moverte
        const mb = b.charging ? 3 : 1;
        a.x -= nx * o * (mb / (ma + mb)) * 0.5;
        b.x += nx * o * (ma / (ma + mb)) * 0.5;
        if (rel < 4.8) continue;
        const [fast, slow] = Math.abs(a.vx) > Math.abs(b.vx) ? [a, b] : [b, a];
        const dir = Math.sign(fast.vx);
        this.knock(slow, dir * Math.min(7, Math.abs(fast.vx) * 0.75), 3.6);
        fast.vx *= 0.35;
        this.audio.bump(0.9);
        this.popup(slow.x, slow.y + 2.2, '¡QUITA!', fast.color, 0.9);
        this.ctx.vibrate(slow.id, 80);
      }
    }
  }

  moveLedges(dt) {
    for (const l of this.L) {
      if (!l.shakeT) continue;
      l.shakeT += dt;
      if (!l.gone && Math.random() < dt * 14) this.particles.push({ x: rand(l.x0, l.x1), y: l.y - 0.7, vx: 0, vy: 0, life: 0.7, max: 0.7, color: '#c9764a', size: rand(0.06, 0.14) });
      if (!l.gone && l.shakeT > 0.95) {
        l.gone = true;
        this.audio.crumble();
        this.burst((l.x0 + l.x1) / 2, l.y - 0.3, ['#c9764a', '#8f4a30', '#e0a070'], 16, 3.5);
      }
      if (l.gone) {
        l.fallV += G * dt;
        l.fallY += l.fallV * dt;
      }
    }
  }

  tossGoat(c, dir) {
    if (c.mode === 'air') return;
    c.mode = 'air';
    c.vx = dir * 5;
    c.vy = 7;
    c.l = null;
    this.audio.bleat();
  }

  moveGoat(c, dt) {
    c.cd = Math.max(0, c.cd - dt);
    c.life -= dt;
    if (c.x < this.lava - 2 || c.y < this.floor(c.x) - 14 || (c.life <= 0 && c.mode === 'walk')) {
      c.gone = true;
      return;
    }
    if (c.l?.gone) this.tossGoat(c, 0);
    if (c.mode === 'air') {
      c.vy -= G * dt;
      const y0 = c.y;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      const l = c.vy < 0 && this.L.find((s) => !s.gone && c.x > s.x0 && c.x < s.x1 && y0 >= s.y && c.y <= s.y);
      if (l) Object.assign(c, { l, y: l.y, vy: 0, vx: 0, mode: 'walk', t: 1, cd: 0.4 });
      return;
    }
    const { l } = c;
    c.t -= dt;
    if (c.mode === 'walk') {
      if (c.t <= 0) {
        c.t = rand(0.8, 2.4);
        c.dir = pick([-1, 1, 0]);
      }
      c.vx = c.dir * 0.9;
      const prey = c.cd <= 0 && this.players.find((p) => p.state === 'run' && p.ground === l && p.inv <= 0 && Math.abs(p.x - c.x) < 4.6);
      if (prey) {
        c.mode = 'alert';
        c.t = 0.5;
        c.dir = Math.sign(prey.x - c.x) || 1;
        c.vx = 0;
      }
    } else if (c.mode === 'alert') {
      c.vx = 0;
      if (c.t <= 0) {
        c.mode = 'charge';
        c.t = 0.85;
        if (Math.random() < 0.5) this.audio.bleat();
      }
    } else {
      c.vx = c.dir * 7.2;
      if (c.t <= 0) Object.assign(c, { mode: 'walk', t: 0.8, cd: 1.3, dir: 0 });
    }
    c.x += c.vx * dt;
    if (c.x < l.x0 + 0.5 || c.x > l.x1 - 0.5) {
      c.x = clamp(c.x, l.x0 + 0.5, l.x1 - 0.5);
      if (c.mode === 'charge') Object.assign(c, { mode: 'walk', t: 0.8, cd: 1.3, dir: 0 });
      else if (c.mode === 'walk') c.dir *= -1;
    }
    for (const p of this.players) {
      if (p.state !== 'run' || p.inv > 0 || Math.abs(p.x - c.x) > 0.9 || p.y < c.y - 0.5 || p.y > c.y + 1.15) continue;
      if (!p.ground && p.vy < -1 && p.y > c.y + 0.5) {
        // Pisar una cabra es el mejor trampolín del barranco.
        p.vy = 10.4;
        const to = this.L.slice(c.l.i + 1).find((s) => !s.gone) || c.l;
        const tx = clamp(p.x + 6, to.x0 + 0.8, to.x1 - 0.6);
        p.vx = clamp((tx - p.x) / this.airTime(p, to.y), 3, 9);
        p.ai.tx = tx;
        Object.assign(c, { mode: 'walk', t: 1, cd: 1.5, dir: 0, squash: 1 });
        this.audio.boing();
        this.audio.bleat();
        this.popup(c.x, c.y + 2, '¡CABRAMPOLÍN!', p.color, 1);
      } else if (c.mode === 'charge' && p.ground) {
        this.knock(p, c.dir * 6.6, 4.6);
        this.hurt(p, 0.4);
        Object.assign(c, { mode: 'walk', t: 0.9, cd: 1.6, dir: 0 });
        this.audio.bump(1);
        this.audio.bleat();
        this.shake = Math.max(this.shake, 0.35);
        this.prank(c.owner, p, '¡CABRAZO!');
        c.owner = null;
      }
    }
  }

  moveGeysers(dt) {
    for (const v of this.geysers) {
      const t0 = v.t;
      v.t = (v.t + dt) % 3.4;
      if (Math.abs(v.x - this.lead) > 30) continue;
      if (v.t > 2.2 && Math.random() < dt * 26) this.particles.push({ x: v.x + rand(-0.3, 0.3), y: v.l.y, vx: rand(-0.4, 0.4), vy: rand(1, 2.6), g: -1, life: 0.6, max: 0.6, color: 'rgba(255,255,255,0.7)', size: rand(0.1, 0.26) });
      if (v.t < 2.85 || t0 > v.t) continue;
      if (t0 < 2.85) {
        this.audio.squirt();
        if (this.phase === 'run') this.shake = Math.max(this.shake, 0.2);
      }
      if (Math.random() < dt * 90) this.particles.push({ x: v.x + rand(-0.35, 0.35), y: v.l.y, vx: rand(-1.4, 1.4), vy: rand(9, 14), life: 0.8, max: 0.8, color: pick(['#fff', '#d8f3ff', '#a9e2ff']), size: rand(0.1, 0.24) });
      for (const p of this.players) {
        if (p.state !== 'run' || p.ground !== v.l || Math.abs(p.x - v.x) > 0.95) continue;
        const vy = 13;
        const to = v.target;
        const T = (vy + Math.sqrt(vy * vy - 2 * G * Math.min(3, to.y - p.y))) / G;
        const tx = lerp(to.x0, to.x1, 0.45);
        p.vx = (tx - p.x) / T;
        p.vy = vy;
        p.ground = null;
        p.face = 1;
        this.unplant(p);
        p.ai.plan = null;
        p.ai.tx = tx;
        p.rides++;
        this.popup(p.x, p.y + 2.4, '¡FUERTE CHORRO!', p.color, 1.2);
        this.audio.boing();
        this.ctx.vibrate(p.id, 150);
      }
      for (const c of this.goats) if (c.l === v.l && Math.abs(c.x - v.x) < 0.6) this.tossGoat(c, 1);
    }
  }

  moveDrops(dt) {
    for (const d of this.drops) {
      if (d.life != null) {
        d.life -= dt;
        continue;
      }
      d.vy -= 13 * dt;
      const y0 = d.y;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.a += dt * 9;
      const hit = this.players.find((p) => p.state === 'run' && p.inv <= 0 && Math.abs(p.x - d.x) < 0.72 && d.y > p.y - 0.1 && d.y < p.y + TALL + 0.25);
      if (hit) {
        d.life = 0;
        if (d.kind === 'chola') {
          this.hurt(hit, 0.85);
          hit.vx *= 0.3;
          this.audio.clack(1);
          this.prank(d.owner, hit, '¡CHOLAZO!');
        } else if (d.kind === 'huevo') {
          this.hurt(hit, 0.6);
          this.audio.splat();
          this.prank(d.owner, hit, '¡HUEVAZO!');
          this.burst(d.x, d.y, ['#fff', '#ffd23f'], 14, 4);
        } else if (d.kind === 'gofio') this.gofioCloud(d);
        else {
          this.knock(hit, (Math.sign(d.vx) || 1) * 5, 4);
          this.hurt(hit, 0.5);
          this.prank(d.owner, hit, '¡CABRA VA!');
          this.goats.push({ ...newGoat(null, d.x), y: d.y, mode: 'air', vy: 5, vx: 0, l: null, life: 7 });
          this.audio.bleat();
        }
        hit.inv = Math.max(hit.inv, 1.1);
        continue;
      }
      const l = d.vy < 0 && this.L.find((s) => !s.gone && d.x > s.x0 && d.x < s.x1 && y0 >= s.y && d.y <= s.y);
      if (l) {
        d.y = l.y;
        d.l = l;
        d.life = 0;
        if (d.kind === 'huevo') {
          d.slick = true;
          d.life = 7;
          this.audio.splat();
        } else if (d.kind === 'gofio') this.gofioCloud(d);
        else if (d.kind === 'cabra') {
          this.goats.push({ ...newGoat(l, clamp(d.x, l.x0 + 0.5, l.x1 - 0.5)), owner: d.owner, life: 7, t: 0.6 });
          this.audio.bleat();
        } else this.audio.clack(0.4);
      }
      if (d.y < this.floor(d.x) - 14) d.life = 0;
    }
    this.drops = this.drops.filter((d) => (d.life == null || d.life > 0) && !d.l?.gone);
  }

  /** Nube de gofio: a quien pilla le entra la tos y brinca menos. */
  gofioCloud(d) {
    d.life = 0;
    this.burst(d.x, d.y + 0.5, ['#e8cf9a', '#f5e6bf', '#cfae6d'], 34, 4, 2);
    this.audio.splat();
    for (const p of this.players) {
      if (p.state !== 'run' || p.inv > 0 || Math.hypot(p.x - d.x, p.y + 0.8 - d.y) > 2.3) continue;
      p.dusty = 3;
      this.hurt(p, 0.35);
      this.prank(d.owner, p, '¡ENGOFIADO!');
    }
  }

  eruption(dt) {
    this.rockIn -= dt;
    if (this.rockIn > 0) return;
    this.rockIn = rand(0.7, 1.5);
    const alive = this.players.filter((p) => p.state === 'run');
    if (!alive.length) return;
    const p = pick(alive);
    const l = this.L[Math.min(this.L.length - 1, (p.ground || p.lastL).i + pick([0, 1, 1, 2]))];
    if (l.gone || l.kind === 'picon' || l.x1 < this.lava + 5) return;
    this.rocks.push({ x: rand(l.x0 + 0.5, l.x1 - 0.5), l, t: 1.25 });
    this.audio.tone({ freq: 1200, to: 260, dur: 1.1, type: 'sine', vol: 0.07 });
  }

  moveRocks(dt) {
    for (const r of this.rocks) {
      r.t -= dt;
      if (r.t > 0) continue;
      const { y } = r.l;
      this.audio.explode();
      this.shake = Math.max(this.shake, 0.6);
      this.burst(r.x, y + 0.2, ['#ffe27a', '#ff7a1a', '#e63916', '#3b3038'], 26, 7);
      r.l.dents++;
      for (const p of this.players) {
        if (p.state !== 'run' || p.inv > 0 || Math.abs(p.x - r.x) > 1.7 || Math.abs(p.y - y) > 1.8) continue;
        this.knock(p, (Math.sign(p.x - r.x) || 1) * 5, 5.5);
        this.hurt(p, 0.45);
        p.inv = 0.8;
        this.popup(p.x, p.y + 2.2, pick(OUCH), '#ff9a3d');
        this.ctx.vibrate(p.id, [120, 40, 60]);
      }
      for (const c of this.goats) if (Math.abs(c.x - r.x) < 1.6 && Math.abs(c.y - y) < 1) this.tossGoat(c, Math.sign(c.x - r.x) || 1);
    }
    this.rocks = this.rocks.filter((r) => r.t > 0);
  }

  pickGofio(dt) {
    for (const o of this.gofio) {
      o.back = Math.max(0, o.back - dt);
      if (o.back > 0) continue;
      const p = this.players.find((q) => q.state === 'run' && !q.superLeap && Math.abs(q.x - o.x) < 0.95 && Math.abs(q.y + 0.8 - o.y) < 1.3);
      if (!p) continue;
      o.back = 4;
      p.superLeap = true;
      this.audio.item();
      this.burst(o.x, o.y, ['#e8cf9a', '#fff3d0'], 12, 3);
      this.popup(o.x, o.y + 0.9, '¡SÚPER BRINCO!', p.color, 1.2);
      this.ctx.vibrate(p.id, [30, 30, 30]);
    }
  }

  fly(p, dt) {
    if (!p.load && p.cd < DROP_CD - 0.5) {
      p.load = this.randomLoad();
      this.sendLoad(p);
    }
    p.cd = Math.max(0, p.cd - dt);
    const v = this.view();
    const k = Math.min(1, dt * 4.5);
    p.vx += (p.input.x * 12 + this.camV * 0.8 - p.vx) * k;
    p.vy += (-p.input.y * 9 - p.vy) * k;
    p.x = clamp(p.x + p.vx * dt, v.x + 1.4, v.x + v.w - 1.4);
    p.y = clamp(p.y + p.vy * dt, v.y - v.h * 0.72, v.y - v.h * 0.25);
    if (Math.abs(p.vx) > 1) p.face = Math.sign(p.vx);
  }

  /** Altura del camino en x (para cámara, frente de lava y caídas). */
  floor(x) {
    const { L } = this;
    let a = L[0];
    for (const l of L) {
      if (l.x0 > x) {
        const from = Math.min(a.x1, x);
        return x <= a.x1 ? a.y : lerp(a.y, l.y, (x - from) / Math.max(0.01, l.x0 - from) >= 1 ? 1 : (x - a.x1) / (l.x0 - a.x1));
      }
      a = l;
    }
    return x > this.seaX ? a.y - Math.min(3, (x - this.seaX) * 0.5) : a.y;
  }

  // ------------------------------------------------------------------------ IA
  think(p, dt) {
    const { ai } = p;
    if (p.state === 'guirre') return this.thinkGuirre(p, dt);
    if (p.state !== 'run') return;
    if (p.stun > 0) {
      ai.plan = null;
      p.hold = false;
      return;
    }
    const l = p.ground;
    if (!l) {
      p.hold = false;
      p.input.y = 0;
      p.input.x = 0;
      if (ai.tx == null) {
        // Me han echado al aire: busco el risco que me pille más a mano.
        let best = 99;
        for (const s of this.L) {
          if (s.gone || s.x1 < this.lava + 3 || Math.abs(s.x0 - p.x) > 16) continue;
          const x = p.x + p.vx * this.airTime(p, s.y);
          const to = clamp(x, s.x0 + 0.4, s.x1 - 0.4);
          if (Math.abs(to - x) < best) {
            best = Math.abs(to - x);
            ai.tx = to;
          }
        }
      }
      if (ai.tx != null) {
        const s = this.L.find((q) => ai.tx >= q.x0 && ai.tx <= q.x1);
        const T = this.airTime(p, s ? s.y : p.y - 1);
        p.input.x = clamp((ai.tx - p.x - p.vx * T) * 1.3 * ai.skill, -1, 1);
      }
      return;
    }
    ai.wait -= this.lava > p.x - 6 ? dt * 3 : dt;
    if (ai.plan) {
      p.input.x = ai.plan.ax;
      p.input.y = 0;
      if (!p.hold) this.press(p, true);
      if (p.charging && p.charge >= Math.min(0.995, ai.plan.c)) {
        ai.tx = ai.plan.tx;
        ai.plan = null;
        this.press(p, false);
      }
      return;
    }
    p.hold = false;
    if (l.cliff) {
      p.input.x = 1;
      return;
    }
    // Un géiser a punto de reventar es un ascensor gratis.
    const geyser = this.geysers.find((v) => v.l === l);
    if (geyser && geyser.target.x0 > this.lava + 8 && p.x < geyser.x + 1.2) {
      if (ai.likes !== geyser) {
        ai.likes = geyser;
        ai.ride = Math.random() < 0.6;
      }
      if (ai.ride && geyser.t > 1.2 && geyser.t < 3.2 && this.lava < p.x - 5) {
        p.input.x = clamp((geyser.x - p.x) * 2, -1, 1);
        return;
      }
    }
    const firm = this.L.slice(l.i + 1).filter((s) => !s.gone && s.shakeT < 0.4);
    let n = firm[0];
    if (!n) return;
    if (ai.from !== l) {
      ai.from = l;
      ai.bold = Math.random() < 0.4; // a veces se salta un risco
    }
    if (ai.bold && firm[1] && chargeFor(firm[1].x0 + 0.8 - l.x1, firm[1].y - l.y, DEFAULT_AIM) < 0.9) n = firm[1];
    if (ai.to !== n) {
      ai.to = n;
      ai.f = rand(0.3, 0.65);
      ai.lim = rand(0.72, 0.92);
      const prey = this.players.find((q) => q !== p && q.state === 'run' && q.ground === n && q.inv <= 0);
      ai.prey = prey && Math.random() < 0.45 ? prey : null;
    }
    const tx = ai.prey?.ground === n ? ai.prey.x : clamp(lerp(n.x0, n.x1, ai.f), n.x0 + 0.5, n.x1 - 0.5);
    const mul = (p.superLeap ? SUPER : 1) * (p.dusty > 0 ? 0.88 : 1);
    const need = (ax) => (speedFor(tx - p.x, n.y - l.y, aimAngle(ax, 0)) / mul - V0) / (V1 - V0);
    let ax = 0;
    let c = need(0);
    const edge = p.x > l.x1 - 0.25;
    if (c > ai.lim && !edge) {
      p.input.x = 1;
      return;
    }
    if (c > 1) {
      ax = 0.5;
      c = need(ax);
    }
    p.input.x = 0;
    if (ai.wait > 0) return;
    const slip = Math.random() < 0.07 ? rand(0.55, 0.8) : 1;
    ai.plan = { c: clamp((c + rand(-0.09, 0.09) / ai.skill) * slip, 0.02, 1), ax, tx };
  }

  /** Lo que tarda `p` en bajar a la altura `y` con la velocidad que lleva. */
  airTime(p, y) {
    const D = p.vy * p.vy + 2 * G * (p.y - y);
    return D > 0 ? Math.max(0.05, (p.vy + Math.sqrt(D)) / G) : 0.1;
  }

  thinkGuirre(p, dt) {
    const { ai } = p;
    ai.wait -= dt;
    const prey = this.players.filter((q) => q.state === 'run' && q.inv <= 0).sort((a, b) => b.x - a.x);
    if (!ai.prey || ai.prey.state !== 'run' || ai.wait < -4) {
      ai.prey = pick(prey) || null;
      ai.err = rand(-1.7, 1.7);
      ai.wait = rand(0.2, 1);
    }
    const q = ai.prey;
    if (!q) return;
    const tall = Math.max(0.5, p.y - q.y - 1);
    const T = (-1 + Math.sqrt(1 + 26 * tall)) / 13;
    const tx = q.x + q.vx * T * 0.8 - p.vx * 0.35 * T + ai.err;
    p.input.x = clamp((tx - p.x) * 0.5, -1, 1);
    p.input.y = clamp((p.y - q.y - 6) * 0.3 + Math.sin(this.time * 2 + p.slot) * 0.3, -1, 1);
    if (p.load && p.cd <= 0 && ai.wait <= 0 && Math.abs(tx - p.x) < 0.6) {
      this.dropThing(p);
      ai.wait = rand(0.3, 1.5);
      ai.err = rand(-1.7, 1.7);
      ai.prey = null;
    }
  }

  // ----------------------------------------------------------------- efectos
  burst(x, y, colors, n, v, g = 12) {
    for (let i = 0; i < n && this.particles.length < 420; i++) {
      const a = rand(0, TAU);
      const s = rand(0.25, 1) * v;
      const life = rand(0.35, 0.9);
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + v * 0.35, g, life, max: life, color: colors[i % colors.length], size: rand(0.07, 0.2) });
    }
  }

  dust(x, y, n) {
    this.burst(x, y + 0.1, ['rgba(230,215,180,0.8)', 'rgba(200,180,150,0.7)'], Math.round(n), 1.8, 2);
  }

  popup(x, y, text, color, t = 1.1) {
    this.popups.push({ x, y, text, color, t, t0: t });
    if (this.popups.length > 7) this.popups.shift();
  }

  // ------------------------------------------------------------------- cámara
  view() {
    const { x, y, w } = this.cam;
    return { x, y, w, h: w / this.aspect };
  }

  moveCam(k) {
    const alive = this.players.filter((p) => p.state === 'run' || p.state === 'fallen' || p.state === 'sea');
    const lead = alive.length ? Math.max(...alive.map((p) => p.x)) : this.lead;
    const back = alive.length ? Math.min(...alive.map((p) => p.x)) : this.lead;
    const right = lead + 9.5;
    const left = Math.min(this.lava - 2.2, back - 3);
    const w = clamp(right - left, VIEW_MIN, VIEW_MAX);
    const h = w / this.aspect;
    const x = right - w;
    const y = (this.floor(x + w * 0.35) + this.floor(x + w * 0.75)) / 2 + h * 0.6; // borde de arriba
    if (!this.cam) this.cam = { x, y, w };
    const x0 = this.cam.x;
    const c = this.cam;
    c.x += (x - c.x) * k;
    c.y += (y - c.y) * k;
    c.w += (w - c.w) * k;
    this.camV = lerp(this.camV || 0, clamp((c.x - x0) * 60, -8, 8), 0.1);
  }

  X(x) {
    return (x - this.cam.x) * this.s;
  }

  Y(y) {
    return (this.cam.y - y) * this.s;
  }

  // ------------------------------------------------------------------- dibujo
  render(g, w, h) {
    this.aspect = w / h;
    this.s = w / this.cam.w;
    const t = this.time;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    this.drawBack(g, w, h, t);
    if (this.shake > 0) g.translate(rand(-1, 1) * this.shake * 9, rand(-1, 1) * this.shake * 9);
    this.drawSea(g, w, h, t);
    for (const l of this.L) if (l.x1 > this.cam.x - 1 && l.x0 < this.cam.x + this.cam.w + 1) this.drawLedge(g, l, h, t);
    const mist = g.createLinearGradient(0, h * 0.74, 0, h);
    mist.addColorStop(0, `rgba(${this.pal.mist},0)`);
    mist.addColorStop(1, `rgba(${this.pal.mist},0.6)`);
    g.fillStyle = mist;
    g.fillRect(-20, h * 0.7, w + 40, h * 0.3 + 20);
    for (const v of this.geysers) this.drawGeyser(g, v, t);
    for (const r of this.rocks) this.drawRock(g, r);
    for (const o of this.gofio) this.drawGofio(g, o, t);
    for (const d of this.drops) this.drawDrop(g, d);
    for (const c of this.goats) this.drawGoat(g, c, t);
    for (const p of this.players) if (p.charging) this.drawPreview(g, p);
    for (const p of this.positions().reverse()) if (p.state === 'run' || p.state === 'sea') this.drawShepherd(g, p, t, h);
    this.drawLava(g, w, h, t);
    for (const p of this.players) if (p.state === 'guirre') this.drawGuirre(g, p, t, h);
    for (const q of this.particles) {
      g.globalAlpha = clamp((q.life / q.max) * 1.5, 0, 1);
      disc(g, this.X(q.x), this.Y(q.y), Math.max(1.5, q.size * this.s), q.color);
    }
    g.globalAlpha = 1;
    for (const q of this.popups) {
      const f = q.t / q.t0;
      g.globalAlpha = Math.min(1, f * 3);
      g.font = `900 ${Math.round(h * 0.034)}px system-ui`;
      const half = g.measureText(q.text).width / 2 + 12;
      label(g, q.text, clamp(this.X(q.x), half, w - half), Math.max(h * 0.15, this.Y(q.y + 0.9) - (1 - f) * h * 0.05), h * 0.034, q.color);
      g.globalAlpha = 1;
    }
    g.restore();
    this.drawHud(g, w, h, t);
  }

  drawBack(g, w, h, t) {
    const { pal } = this;
    const far = clamp(this.cam.x / this.seaX, 0, 1); // el mar se acerca según bajas
    const hz = h * (0.6 - 0.08 * far);
    const sky = g.createLinearGradient(0, 0, 0, hz);
    pal.sky.forEach((c, i) => sky.addColorStop(i / 2, c));
    g.fillStyle = sky;
    g.fillRect(0, 0, w, hz + 2);
    const night = this.round === 3;
    if (night) for (const [x, y, r] of this.stars) disc(g, x * w, y * h, r, `rgba(255,240,220,${0.35 + 0.35 * Math.sin(t * 2 + x * 90)})`);
    else {
      const sx = w * (0.86 - 0.12 * far);
      const sy = h * (this.round === 1 ? 0.24 : 0.44);
      halo(g, sx, sy, h * 0.2, '255,240,190', 0.7);
      disc(g, sx, sy, h * 0.06, this.round === 1 ? '#fff6cf' : '#ffe08a');
      for (let i = 0; i < 5; i++) {
        const x = ((((i * 0.27 * w - this.cam.x * 5 + t * 6) % (w * 1.3)) + w * 1.3) % (w * 1.3)) - w * 0.15;
        const y = h * (0.17 + hash(i) * 0.16);
        const c = this.round === 1 ? 'rgba(255,255,255,0.75)' : 'rgba(255,205,190,0.4)';
        disc(g, x, y, h * 0.09, c, h * 0.018);
        disc(g, x + h * 0.03, y - h * 0.015, h * 0.05, c, h * 0.022);
      }
    }
    // Otra isla en el horizonte y el mar.
    g.fillStyle = pal.far;
    g.globalAlpha = 0.55;
    g.beginPath();
    const ix = w * (0.72 - 0.1 * far);
    g.moveTo(ix - w * 0.17, hz);
    g.quadraticCurveTo(ix - w * 0.03, hz - h * 0.02, ix, hz - h * 0.085);
    g.quadraticCurveTo(ix + w * 0.05, hz - h * 0.02, ix + w * 0.2, hz);
    g.fill();
    g.globalAlpha = 1;
    const sea = g.createLinearGradient(0, hz, 0, h);
    sea.addColorStop(0, shade(pal.sea, 0.25));
    sea.addColorStop(1, pal.sea);
    g.fillStyle = sea;
    g.fillRect(0, hz, w, h - hz);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const x = ((((i * 173 + t * 12 - this.cam.x * 6) % (w + 120)) + w + 120) % (w + 120)) - 60;
      const y = hz + 8 + hash(i + 5) * h * 0.16;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 20 + hash(i) * 26, y);
      g.stroke();
    }
    this.drawVolcano(g, w, h, hz, t);
    this.ridge(g, w, h, 7, h * 0.7, h * 0.09, 2.3, pal.mid, 0);
    this.ridge(g, w, h, 15, h * 0.81, h * 0.11, 7.9, pal.near, 1);
  }

  drawVolcano(g, w, h, hz, t) {
    const { pal } = this;
    const cx = w * 0.25 - this.cam.x * 1.7;
    const top = h * 0.24;
    const R = w * 0.29;
    const mouth = w * 0.032;
    // Penacho de humo.
    for (let i = 0; i < 26; i++) {
      const u = (t * 0.05 + i / 26) % 1;
      disc(g, cx + u * w * 0.16 + Math.sin(i * 5 + t * 0.6) * 9, top - u * h * 0.26, h * (0.018 + u * 0.075), this.round === 3 ? `rgba(70,25,35,${0.42 * (1 - u)})` : `rgba(90,80,100,${0.22 * (1 - u)})`);
    }
    halo(g, cx, top, h * (0.2 + 0.015 * Math.sin(t * 3)), '255,140,40', pal.glow);
    g.fillStyle = shade(pal.far, -0.3);
    g.beginPath();
    g.moveTo(cx - R * 1.3, h * 0.88);
    g.quadraticCurveTo(cx - R * 0.32, h * 0.5, cx - mouth, top);
    g.quadraticCurveTo(cx, top + h * 0.022, cx + mouth, top - h * 0.006);
    g.quadraticCurveTo(cx + R * 0.36, h * 0.5, cx + R * 1.3, h * 0.88);
    g.fill();
    g.fillStyle = 'rgba(0,0,0,0.16)'; // ladera en sombra
    g.beginPath();
    g.moveTo(cx + mouth, top - h * 0.006);
    g.quadraticCurveTo(cx + R * 0.36, h * 0.5, cx + R * 1.3, h * 0.88);
    g.lineTo(cx + R * 0.1, h * 0.88);
    g.quadraticCurveTo(cx + R * 0.15, h * 0.42, cx + mouth * 0.3, top + h * 0.02);
    g.fill();
    // Coladas.
    for (const [c, lw] of [['rgba(255,90,20,0.45)', 13], ['#ff7a22', 6], ['#ffe07a', 2]]) {
      g.strokeStyle = c;
      g.lineWidth = lw * (h / 900) * (1 + 0.12 * Math.sin(t * 4));
      g.beginPath();
      g.moveTo(cx, top + h * 0.012);
      g.bezierCurveTo(cx - w * 0.01, h * 0.34, cx + w * 0.03, h * 0.38, cx + w * 0.018, h * 0.47);
      g.quadraticCurveTo(cx + w * 0.012, h * 0.55, cx + w * 0.05, h * 0.64);
      g.moveTo(cx - w * 0.012, top + h * 0.014);
      g.bezierCurveTo(cx - w * 0.03, h * 0.36, cx - w * 0.035, h * 0.4, cx - w * 0.075, h * 0.5);
      g.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const u = (t * 0.55 + i * 0.173) % 1;
      const a = hash(i) * 1.6 - 0.8;
      disc(g, cx + a * u * w * 0.1, top - Math.sin(u * Math.PI) * h * 0.12 * (0.5 + hash(i + 9)), 4.5 * (1 - u) + 1, i % 2 ? '#ffde59' : '#ff6a1f');
    }
  }

  /** Loma con parallax; `plants` le pone dragos, cardones y palmeras. */
  ridge(g, w, h, px, base, amp, seed, color, plants) {
    const off = this.cam.x * px;
    const coast = this.X(this.seaX) - w * 0.12;
    const at = (x) => {
      const u = (x + off) / 190 + seed;
      const shore = Math.max(0, x - coast) * 0.75; // la loma se mete en el mar
      return base + shore - amp * (0.55 * Math.sin(u) + 0.3 * Math.sin(u * 2.3 + 1) + 0.22 * Math.abs(Math.sin(u * 4.7)));
    };
    const col = shade(color, 0);
    if (plants) {
      const gap = 235;
      for (let k = Math.floor((off - 80) / gap); k * gap - off < w + 80; k++) {
        const x = k * gap - off + hash(k) * 120;
        if (x > coast) break;
        this.plant(g, x, at(x) + 4, h * (0.075 + 0.04 * hash(k + 3)), ['drago', 'cardon', 'palma', 'drago'][Math.floor(hash(k + 7) * 4)], this.pal.plant, k);
      }
    }
    const grad = g.createLinearGradient(0, base - amp, 0, h);
    grad.addColorStop(0, col);
    grad.addColorStop(1, shade(color, -0.4));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-20, h + 20);
    for (let x = -20; x <= w + 24; x += 16) g.lineTo(x, at(x));
    g.lineTo(w + 24, h + 20);
    g.fill();
  }

  /** Vegetación canaria de altura `u` píxeles. */
  plant(g, x, y, u, kind, c, seed) {
    g.strokeStyle = c;
    g.fillStyle = c;
    if (kind === 'drago') {
      // Tronco gordo, ramas en candelabro y copa de paraguas.
      g.lineWidth = u * 0.15;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y - u * 0.5);
      g.stroke();
      g.lineWidth = u * 0.075;
      g.beginPath();
      for (const a of [-0.42, -0.2, 0.02, 0.22, 0.43]) {
        g.moveTo(x, y - u * 0.45);
        g.quadraticCurveTo(x + a * u * 0.8, y - u * 0.6, x + a * u, y - u * 0.84);
      }
      g.stroke();
      g.lineWidth = u * 0.045;
      g.beginPath();
      for (let i = 0; i < 5; i++) {
        const bx = x + (i - 2) * u * 0.215;
        const by = y - u * (0.84 + 0.06 * Math.sin((i / 4) * Math.PI));
        for (let j = 0; j < 8; j++) {
          const a = Math.PI + (j / 7) * Math.PI;
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(a) * u * 0.18, by + Math.sin(a) * u * 0.17);
        }
      }
      g.stroke();
    } else if (kind === 'cardon') {
      g.lineWidth = u * 0.085;
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = (i - 3) / 3;
        const top = u * (0.8 - 0.3 * Math.abs(a) + 0.12 * hash(seed + i));
        g.moveTo(x + a * u * 0.14, y);
        g.quadraticCurveTo(x + a * u * 0.46, y - u * 0.08, x + a * u * 0.44, y - top);
      }
      g.stroke();
    } else if (kind === 'palma') {
      g.lineWidth = u * 0.07;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + u * 0.06, y - u * 0.5, x, y - u * 0.9);
      g.stroke();
      g.lineWidth = u * 0.045;
      g.beginPath();
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * Math.PI;
        g.moveTo(x, y - u * 0.9);
        g.quadraticCurveTo(x + Math.cos(a) * u * 0.3, y - u * (0.95 + 0.25 * Math.sin(a)), x + Math.cos(a) * u * 0.46, y - u * (0.62 + 0.42 * Math.sin(a)));
      }
      g.stroke();
    } else {
      // Tabaiba: una bola de ramitas.
      g.lineWidth = u * 0.06;
      g.beginPath();
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + ((i + 0.5) / 9) * Math.PI;
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * u * 0.55, y + Math.sin(a) * u * 0.5);
      }
      g.stroke();
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + ((i + 0.5) / 9) * Math.PI;
        disc(g, x + Math.cos(a) * u * 0.55, y + Math.sin(a) * u * 0.5, u * 0.11, shade('#7fae4a', this.round === 3 ? -0.5 : 0));
      }
    }
  }

  drawSea(g, w, h, t) {
    const x0 = this.X(this.seaX) - 10;
    if (x0 > w) return;
    const y = this.Y(this.seaY);
    const { pal } = this;
    const grad = g.createLinearGradient(0, y, 0, Math.max(y + 10, h));
    grad.addColorStop(0, shade(pal.sea, 0.2));
    grad.addColorStop(1, shade(pal.sea, -0.45));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x0, h + 20);
    for (let x = x0; x <= w + 30; x += 14) g.lineTo(x, y + Math.sin(x * 0.03 + t * 2.4) * this.s * 0.14);
    g.lineTo(w + 30, h + 20);
    g.fill();
    for (let x = x0; x <= w + 30; x += 30) disc(g, x, y + Math.sin(x * 0.03 + t * 2.4) * this.s * 0.14, 17, 'rgba(255,255,255,0.75)', 4);
  }

  drawLedge(g, l, h, t) {
    const { s, pal } = this;
    const sx = l.shakeT && !l.gone ? Math.sin(t * 70) * 0.06 * s : 0;
    const x0 = this.X(l.x0) + sx;
    const x1 = this.X(l.x1) + sx;
    const y = this.Y(l.y - l.fallY);
    if (y > h + 60) return;
    if (l.kind === 'picon') {
      // Losa de picón rojizo, agrietada y sin nada debajo: se ve que no es de fiar.
      const cr = clamp(l.shakeT / 0.95, 0, 1);
      g.save();
      g.translate((x0 + x1) / 2, y);
      if (l.gone) g.rotate(l.fallY * 0.03 * (l.seed % 2 ? 1 : -1));
      const W = x1 - x0;
      g.fillStyle = '#a4502f';
      g.beginPath();
      g.moveTo(-W / 2, 0);
      g.lineTo(W / 2, 0);
      g.lineTo(W * 0.36, s * 0.55);
      g.lineTo(W * 0.1, s * 0.8);
      g.lineTo(-W * 0.2, s * 0.62);
      g.lineTo(-W * 0.4, s * 0.42);
      g.closePath();
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 2.5;
      g.stroke();
      g.fillStyle = '#ff9d5c';
      roundRect(g, -W / 2 - 2, -s * 0.05, W + 4, s * 0.19, s * 0.08);
      g.fill();
      g.strokeStyle = `rgba(40,12,10,${0.55 + 0.45 * cr})`;
      g.lineWidth = 2 + 3 * cr;
      g.beginPath();
      for (const k of [-0.28, 0.02, 0.27]) {
        g.moveTo(k * W, 0);
        g.lineTo((k + 0.05) * W, s * 0.22);
        g.lineTo((k - 0.03) * W, s * 0.45);
      }
      g.stroke();
      g.restore();
      return;
    }
    // Columnas de basalto.
    const n = Math.max(3, Math.round(l.w / 0.75));
    const cw = (x1 - x0) / n;
    const bottom = h + 20;
    for (let i = 0; i < n; i++) {
      const r = hash(l.seed + i * 3.1);
      const x = x0 + i * cw;
      // La primera y la última quedan más cortas y dejan ver el fondo del barranco.
      const foot = i === 0 || i === n - 1 ? Math.min(bottom, y + s * (2.6 + r * 3)) : bottom;
      g.fillStyle = shade(pal.rock, -0.12 + r * 0.2 - (i > n * 0.66 ? 0.14 : 0));
      g.fillRect(x, y, cw + 1, foot - y);
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.fillRect(x + cw * 0.12, y, cw * 0.24, foot - y);
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.fillRect(x + cw * 0.9, y, cw * 0.1, foot - y);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      for (let k = 0; k < 3; k++) {
        const jy = y + s * (0.8 + k * 2 + hash(l.seed + i + k * 7) * 1.5);
        if (jy < foot) g.fillRect(x, jy, cw, Math.max(1, s * 0.04));
      }
    }
    const dark = g.createLinearGradient(0, y + s, 0, y + s * 9);
    dark.addColorStop(0, 'rgba(18,15,38,0)');
    dark.addColorStop(1, 'rgba(18,15,38,0.55)');
    g.fillStyle = dark;
    g.fillRect(x0 + cw, y + s, x1 - x0 - cw * 2, bottom - y);
    // Matas detrás del borde y un canto claro que dice «aquí se pisa».
    if (l.i > 0 && !l.cliff) {
      const k = hash(l.seed + 40);
      if (k < 0.72) this.plant(g, lerp(x0, x1, 0.14 + 0.2 * hash(l.seed)), y + 2, s * (k < 0.4 ? 1.15 : 1.9), k < 0.4 ? 'tabaiba' : k < 0.58 ? 'cardon' : 'drago', shade('#3f7a4c', this.round === 3 ? -0.5 : this.round === 2 ? -0.25 : 0), l.seed);
    }
    g.fillStyle = INK;
    roundRect(g, x0 - s * 0.09, y - s * 0.07, x1 - x0 + s * 0.18, s * 0.33, s * 0.09);
    g.fill();
    g.fillStyle = pal.top;
    roundRect(g, x0 - s * 0.05, y - s * 0.03, x1 - x0 + s * 0.1, s * 0.22, s * 0.07);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.fillRect(x0, y - s * 0.01, x1 - x0, s * 0.05);
    for (let k = 0; k < Math.min(3, l.dents); k++) disc(g, lerp(x0, x1, 0.25 + 0.25 * k), y + s * 0.06, s * 0.35, 'rgba(40,10,10,0.6)', s * 0.08);
    if (l.cliff) this.drawSign(g, lerp(x0, x1, 0.6), y, s, t);
  }

  drawSign(g, x, y, s, t) {
    g.strokeStyle = '#7a5230';
    g.lineWidth = s * 0.13;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - s * 2);
    g.stroke();
    const k = 1 + 0.04 * Math.sin(t * 6);
    g.save();
    g.translate(x, y - s * 2.3);
    g.scale(k, k);
    g.fillStyle = '#e6c58a';
    g.strokeStyle = INK;
    g.lineWidth = s * 0.08;
    g.beginPath();
    g.moveTo(-s * 1.7, -s * 0.45);
    g.lineTo(s * 1.4, -s * 0.45);
    g.lineTo(s * 2, 0);
    g.lineTo(s * 1.4, s * 0.45);
    g.lineTo(-s * 1.7, s * 0.45);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.font = `900 ${Math.round(s * 0.52)}px system-ui`;
    g.textAlign = 'center';
    g.fillText('¡AL AGUA!', 0, s * 0.19);
    g.restore();
  }

  drawGeyser(g, v, t) {
    const { s } = this;
    const x = this.X(v.x);
    const y = this.Y(v.l.y);
    if (x < -90 || x > this.cam.w * s + 90) return;
    const warn = v.t > 2.2;
    disc(g, x, y, s * 0.95, '#8d5a44', s * 0.2);
    disc(g, x, y, s * 0.6, warn ? '#ffb46a' : '#2a1b22', s * 0.12);
    if (warn && v.t < 2.85) {
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(x, y, s * (0.95 + 0.15 * Math.sin(t * 30)), s * 0.24, 0, 0, TAU);
      g.stroke();
      label(g, '⬆', x, y - s * (0.6 + 0.2 * Math.sin(t * 16)), s * 0.75, '#fff');
    }
    if (v.t >= 2.85) {
      const u = Math.sin(((v.t - 2.85) / 0.55) * Math.PI);
      const H = s * 6 * u;
      const jet = g.createLinearGradient(0, y, 0, y - H);
      jet.addColorStop(0, 'rgba(255,255,255,0.95)');
      jet.addColorStop(1, 'rgba(170,225,255,0.1)');
      g.fillStyle = jet;
      g.beginPath();
      g.moveTo(x - s * 0.4, y);
      g.quadraticCurveTo(x - s * 0.25, y - H * 0.6, x - s * 0.8, y - H);
      g.lineTo(x + s * 0.8, y - H);
      g.quadraticCurveTo(x + s * 0.25, y - H * 0.6, x + s * 0.4, y);
      g.fill();
    }
  }

  drawRock(g, r) {
    const { s } = this;
    const u = 1 - r.t / 1.25;
    const x = this.X(r.x);
    const y = this.Y(r.l.y);
    g.strokeStyle = '#ff3b1f';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(x, y, s * 1.7, s * 0.3, 0, 0, TAU);
    g.stroke();
    disc(g, x, y, s * 1.7 * u, 'rgba(255,60,20,0.5)', s * 0.3 * u);
    const ry = y - (1 - u) * s * 15;
    const rx = x - (1 - u) * s * 5;
    for (let i = 1; i < 7; i++) disc(g, rx - i * s * 0.17, ry - i * s * 0.5, s * 0.5 * (1 - i / 8), `rgba(255,${190 - i * 22},50,${0.75 - i * 0.1})`);
    disc(g, rx, ry, s * 0.52, '#ff8a2a');
    disc(g, rx, ry, s * 0.4, '#3a1c1c');
    disc(g, rx - s * 0.1, ry - s * 0.08, s * 0.13, '#ff6a1f');
  }

  drawGofio(g, o, t) {
    if (o.back > 0) return;
    const { s } = this;
    const x = this.X(o.x);
    const y = this.Y(o.y + Math.sin(t * 3 + o.x) * 0.15);
    disc(g, x, y, s * (0.8 + 0.08 * Math.sin(t * 5)), 'rgba(255,235,150,0.35)');
    g.strokeStyle = 'rgba(255,240,180,0.8)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(x, y, s * 0.68, t * 2, t * 2 + 4.4);
    g.stroke();
    g.font = `${Math.round(s * 0.95)}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText('🥣', x, y + s * 0.34);
  }

  drawDrop(g, d) {
    const { s } = this;
    const x = this.X(d.x);
    const y = this.Y(d.y);
    if (d.slick) {
      g.globalAlpha = clamp(d.life, 0, 1);
      disc(g, x, y, s * 0.95, '#fff', s * 0.15);
      disc(g, x, y - s * 0.05, s * 0.34, '#ffcf33', s * 0.17);
      g.globalAlpha = 1;
      return;
    }
    g.save();
    g.translate(x, y);
    if (d.kind === 'cabra') {
      label(g, '☂️', 0, -s * 0.8, s, '#fff');
    } else g.rotate(d.a);
    g.font = `${Math.round(s * (d.kind === 'cabra' ? 1.35 : 0.95))}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText(DROPS[d.kind].icon, 0, s * 0.34);
    g.restore();
  }

  drawGoat(g, c, t) {
    const { s } = this;
    const x = this.X(c.x);
    const y = this.Y(c.y);
    c.squash = Math.max(0, (c.squash || 0) - 0.05);
    const hop = c.mode === 'charge' ? Math.abs(Math.sin(t * 22)) * 0.18 : Math.abs(Math.sin(t * 7)) * 0.05 * Math.abs(c.dir);
    g.save();
    g.translate(x + (c.mode === 'alert' ? Math.sin(t * 60) * 2 : 0), y - hop * s);
    if (c.mode === 'air') g.rotate(t * 7);
    if ((c.look = c.dir || c.look || -1) > 0) g.scale(-1, 1); // el emoji mira a la izquierda
    g.scale(1 + c.squash * 0.4, 1 - c.squash * 0.5);
    g.font = `${Math.round(1.55 * s)}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText('🐐', 0, -0.1 * s);
    g.restore();
    if (c.mode === 'alert') label(g, '!', x, y - s * 1.6, s * 0.95, '#ff4757');
  }

  drawPreview(g, p) {
    const v = this.power(p);
    const vx = Math.cos(p.aim) * v;
    const vy = Math.sin(p.aim) * v;
    for (let i = 1; i <= 10; i++) {
      const u = i * 0.062;
      const r = this.s * (0.15 - i * 0.008);
      const x = this.X(p.x + vx * u);
      const y = this.Y(p.y + 0.8 + vy * u - (G * u * u) / 2);
      g.globalAlpha = (p.isBot ? 0.45 : 1) * (1 - i * 0.06);
      disc(g, x, y, r + 2.5, INK);
      disc(g, x, y, r, i % 2 ? '#fff' : p.color);
    }
    g.globalAlpha = 1;
  }

  /** Pastor en metros: el origen son los pies y mira hacia +x. */
  drawShepherd(g, p, t, h) {
    const { s } = this;
    const X = this.X(p.x);
    const sea = p.state === 'sea';
    const Y = this.Y(p.y - (sea ? 0.75 + 0.08 * Math.sin(t * 3 + p.slot) : 0));
    if (p.inv > 0.9 && p.stun <= 0 && Math.sin(t * 30) > 0.35) g.globalAlpha = 0.45;
    const air = !p.ground && !sea;
    const run = p.ground && Math.abs(p.vx) > 0.6 && !p.charging;
    const step = Math.sin(p.walk * 4.2);
    const shiver = p.charging && p.charge >= 1 ? Math.sin(t * 70) * 0.025 : 0;
    const crouch = p.charging ? 0.12 + 0.2 * p.charge : 0;
    const sy = 1 - p.squash * 0.55 - crouch * 0.5;
    const cloth = p.dusty > 0 ? '#dcc592' : p.color;
    const dark = shade(p.dusty > 0 ? '#dcc592' : p.color, -0.32);

    if (p.ground) disc(g, X, Y + s * 0.02, s * 0.5, 'rgba(0,0,0,0.3)', s * 0.09);
    g.save();
    if (sea) {
      // Flotando: del agua para arriba.
      g.beginPath();
      g.rect(X - s * 3, Y - s * 4, s * 6, this.Y(this.seaY) - Y + s * 4);
      g.clip();
    }
    g.translate(X, Y);
    g.scale(s * p.face, s);
    if (air && !sea) g.rotate(clamp(p.vy * -0.022, -0.3, 0.35) + (p.stun > 0 ? t * 9 : 0));
    if (p.superLeap) {
      disc(g, 0, -0.85, 1.15 + 0.08 * Math.sin(t * 12), 'rgba(255,225,130,0.35)');
    }

    // Garrote: clavado al cargar, tendido en el aire, al hombro andando.
    const pole = (x0, y0, x1, y1, bend = 0) => {
      const mx = (x0 + x1) / 2 + bend * (y1 - y0) * 0.35;
      const my = (y0 + y1) / 2 - bend * (x1 - x0) * 0.35;
      for (const [c, lw] of [[INK, 0.17], ['#d9a860', 0.095]]) {
        g.strokeStyle = c;
        g.lineWidth = lw;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(mx, my, x1, y1);
        g.stroke();
      }
      disc(g, x0, y0, 0.085, '#cfd6e0'); // regatón
    };
    const lean = p.charging ? -0.16 - 0.2 * p.charge : run ? 0.12 : 0;
    let hand = [0.42, -0.85];
    if (!sea) {
      if (p.charging) {
        hand = [0.3 + shiver, -0.95];
        pole(0.62, 0, -0.12 - p.charge * 0.3 + shiver, -2.35 + p.charge * 0.25, -0.35 * p.charge);
      } else if (air) {
        hand = [0.35, -0.75];
        pole(p.vy > 0 ? -0.75 : 1.05, p.vy > 0 ? 0.35 : 0.35, p.vy > 0 ? 1.05 : -0.35, p.vy > 0 ? -1.7 : -1.95);
      } else if (p.landT < 0.16) {
        hand = [0.4, -0.95];
        pole(0.7, 0, 0.05, -2.4, 0.2);
      } else pole(0.48 + (run ? step * 0.12 : 0), 0, 0.4 + (run ? step * 0.05 : 0), -2.35);
    }

    g.scale(1, sy);
    // Piernas.
    g.strokeStyle = '#2b2436';
    g.lineWidth = 0.2;
    g.beginPath();
    if (air) {
      g.moveTo(-0.1, -0.6);
      g.lineTo(-0.38, -0.25);
      g.moveTo(0.1, -0.6);
      g.lineTo(0.3, -0.28);
    } else {
      const k = run ? step * 0.32 : p.charging ? 0.22 : 0.1;
      g.moveTo(-0.08, -0.6);
      g.lineTo(-k, -0.08);
      g.moveTo(0.08, -0.6);
      g.lineTo(k, -0.08);
    }
    g.stroke();

    // Manta esperancera con sus listas.
    g.translate(lean * 0.6, 0);
    g.rotate(lean * 0.5);
    g.fillStyle = cloth;
    g.strokeStyle = INK;
    g.lineWidth = 0.06;
    g.beginPath();
    const flap = air ? 0.24 + 0.05 * Math.sin(t * 25) : run ? 0.1 + 0.05 * step : 0;
    g.moveTo(-0.2, -1.2);
    g.quadraticCurveTo(-0.48 - flap * 0.5, -0.85, -0.46 - flap, -0.42 - flap * 0.4);
    g.quadraticCurveTo(0, -0.28, 0.4, -0.45);
    g.quadraticCurveTo(0.42, -0.9, 0.2, -1.2);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 0.055;
    g.beginPath();
    g.moveTo(-0.44 - flap * 0.8, -0.56 - flap * 0.3);
    g.quadraticCurveTo(0, -0.43, 0.37, -0.58);
    g.stroke();
    // Brazo y mano.
    g.strokeStyle = dark;
    g.lineWidth = 0.17;
    g.beginPath();
    g.moveTo(0.06, -1.02);
    g.lineTo(hand[0], hand[1]);
    g.stroke();
    disc(g, hand[0], hand[1], 0.1, '#e8b98a');

    // Cabeza, bigote y cachorro.
    disc(g, 0.04, -1.38, 0.29, INK);
    disc(g, 0.04, -1.38, 0.25, p.dusty > 0 ? '#e9dcb6' : '#edbd8f');
    if (p.stun > 0) {
      g.strokeStyle = INK;
      g.lineWidth = 0.05;
      g.beginPath();
      for (const ex of [0, 0.19]) {
        g.moveTo(ex - 0.05, -1.45);
        g.lineTo(ex + 0.05, -1.35);
        g.moveTo(ex + 0.05, -1.45);
        g.lineTo(ex - 0.05, -1.35);
      }
      g.stroke();
    } else {
      const scared = air && p.vy < -7;
      for (const ex of [0.02, 0.19]) {
        disc(g, ex, -1.41, scared ? 0.085 : 0.065, '#fff');
        disc(g, ex + 0.02, -1.4, 0.035, INK);
      }
      if (scared) disc(g, 0.13, -1.22, 0.06, '#7a2430');
    }
    g.strokeStyle = '#4a3326';
    g.lineWidth = 0.07;
    g.beginPath();
    g.moveTo(0, -1.27);
    g.quadraticCurveTo(0.12, -1.33, 0.25, -1.26);
    g.stroke();
    g.fillStyle = '#241f2e';
    roundRect(g, -0.21, -1.88, 0.48, 0.36, 0.13);
    g.fill();
    disc(g, 0.05, -1.56, 0.45, '#241f2e', 0.085);
    g.fillStyle = p.color;
    g.fillRect(-0.21, -1.67, 0.48, 0.09);
    g.restore();
    g.globalAlpha = 1;

    if (p.stun > 0) {
      for (let i = 0; i < 3; i++) {
        const a = t * 6 + (i / 3) * TAU;
        label(g, '★', X + Math.cos(a) * s * 0.55, Y - s * 2.05 + Math.sin(a) * s * 0.14, s * 0.36, '#ffe45c');
      }
    }
    if (sea) disc(g, X, this.Y(this.seaY), s * 0.75, 'rgba(255,255,255,0.8)', s * 0.11);
    const ny = Y - s * 2.62;
    if (p.edge && !p.charging) label(g, '💦', X - p.face * s * 0.55, Y - s * 1.7, s * 0.4);
    if (p.charging) {
      const bw = s * 1.5;
      g.fillStyle = INK;
      roundRect(g, X - bw / 2 - 3, ny + 3, bw + 6, h * 0.017, 6);
      g.fill();
      g.fillStyle = p.charge >= 1 ? '#ff4757' : p.color;
      roundRect(g, X - bw / 2, ny + 6, bw * p.charge, h * 0.017 - 6, 4);
      g.fill();
    }
    label(g, p.name, X, ny - 4, h * 0.021, p.color, 'center', 900);
  }

  drawGuirre(g, p, t, h) {
    const { s } = this;
    const X = this.X(p.x);
    const Y = this.Y(p.y);
    const flap = Math.sin(t * 9 + p.slot * 2);
    if (p.load && p.cd <= 0) {
      g.font = `${Math.round(s * 0.85)}px system-ui`;
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.fillText(DROPS[p.load].icon, X, Y + s * 1.15);
      // Guía de caída, para apuntar desde el sofá.
      g.strokeStyle = p.color;
      g.globalAlpha = 0.45;
      g.lineWidth = 3;
      g.setLineDash([4, 12]);
      g.beginPath();
      g.moveTo(X, Y + s * 1.4);
      g.lineTo(X, Math.min(h, this.Y(this.floor(p.x))));
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
    g.save();
    g.translate(X, Y);
    g.scale(s * p.face, s);
    g.rotate(clamp(-p.vy * 0.03, -0.3, 0.3));
    const wing = (k, c1) => {
      g.fillStyle = c1;
      g.strokeStyle = INK;
      g.lineWidth = 0.06;
      g.beginPath();
      g.moveTo(0.28, -0.1);
      g.quadraticCurveTo(0.1 + k, -0.35 - flap * 0.75, -0.35 + k, -0.5 - flap * 1.15);
      g.lineTo(-0.75 + k, -0.35 - flap * 1.05);
      g.lineTo(-0.6 + k * 0.6, -0.15 - flap * 0.6);
      g.lineTo(-0.85 + k * 0.6, -0.02 - flap * 0.5);
      g.quadraticCurveTo(-0.5, 0.12, -0.3, 0.05);
      g.closePath();
      g.fill();
      g.stroke();
    };
    wing(0.35, '#3a3440');
    g.fillStyle = '#f3ecdc';
    g.strokeStyle = INK;
    g.lineWidth = 0.06;
    g.beginPath();
    g.moveTo(-1.05, -0.12); // cola en cuña
    g.lineTo(-0.5, -0.2);
    g.quadraticCurveTo(0, -0.42, 0.5, -0.16);
    g.quadraticCurveTo(0.55, 0.2, 0, 0.25);
    g.quadraticCurveTo(-0.4, 0.2, -1.05, 0.12);
    g.closePath();
    g.fill();
    g.stroke();
    wing(0, '#f8f3e6');
    g.strokeStyle = '#2b2436';
    g.lineWidth = 0.13;
    g.beginPath(); // puntas negras
    g.moveTo(-0.35, -0.5 - flap * 1.15);
    g.lineTo(-0.75, -0.35 - flap * 1.05);
    g.stroke();
    disc(g, 0.62, -0.28, 0.23, INK);
    disc(g, 0.62, -0.28, 0.19, '#ffc93c');
    disc(g, 0.67, -0.32, 0.055, '#fff');
    disc(g, 0.685, -0.32, 0.03, INK);
    g.fillStyle = '#6b5a4a';
    g.beginPath();
    g.moveTo(0.77, -0.36);
    g.quadraticCurveTo(1.05, -0.33, 1, -0.12);
    g.quadraticCurveTo(0.9, -0.22, 0.77, -0.2);
    g.fill();
    g.fillStyle = '#241f2e';
    roundRect(g, 0.45, -0.72, 0.34, 0.26, 0.08);
    g.fill();
    disc(g, 0.62, -0.48, 0.32, '#241f2e', 0.06);
    g.fillStyle = p.color;
    g.fillRect(0.45, -0.57, 0.34, 0.07);
    g.restore();
    label(g, p.name, X, Y - s * 1.35, h * 0.019, p.color, 'center', 900);
  }

  drawLava(g, w, h, t) {
    const { s } = this;
    const xs = [];
    for (let y = -30; y <= h + 30; y += 12) xs.push([this.X(this.front(this.cam.y - y / s)), y]);
    const mid = this.X(this.lava);
    if (mid < -s * 4) return;
    const path = (dx) => {
      g.beginPath();
      g.moveTo(-40, -30);
      for (const [x, y] of xs) g.lineTo(x + dx, y);
      g.lineTo(-40, h + 30);
      g.closePath();
    };
    // Resplandor por delante del frente.
    const glow = g.createLinearGradient(mid - s, 0, mid + s * 6, 0);
    glow.addColorStop(0, 'rgba(255,110,20,0.6)');
    glow.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = glow;
    g.fillRect(-30, -30, mid + s * 6 + 30, h + 60);
    path(0);
    const body = g.createLinearGradient(mid, 0, mid - s * 7, 0);
    body.addColorStop(0, '#ffd44d');
    body.addColorStop(0.1, '#ff9420');
    body.addColorStop(0.32, '#ee4a12');
    body.addColorStop(1, '#8d160c');
    g.fillStyle = body;
    g.fill();
    g.save();
    g.clip();
    // Costra que baja y rueda hacia el frente.
    for (let i = 0; i < 46; i++) {
      const deep = 0.9 + hash(i) * 8;
      const cy = ((hash(i + 60) + t * (0.05 + 0.05 * hash(i + 9))) % 1.15) * (h + 60) - 50;
      const wy = this.cam.y - cy / s;
      const cx = this.X(this.front(wy) - deep + Math.sin(t * 1.3 + i) * 0.15);
      const r = s * (0.25 + hash(i + 30) * 0.55);
      disc(g, cx, cy, r * 1.15, 'rgba(255,190,60,0.35)', r * 0.75);
      disc(g, cx, cy, r, `rgba(70,14,14,${0.45 + deep * 0.05})`, r * 0.6);
    }
    for (let i = 0; i < 9; i++) {
      const u = (t * 0.6 + hash(i)) % 1;
      const cy = hash(i + 80 + Math.floor(t * 0.6 + hash(i)) * 13) * h;
      const cx = this.X(this.front(this.cam.y - cy / s) - 0.9 - hash(i + 3) * 2);
      g.globalAlpha = 1 - u;
      disc(g, cx, cy, s * (0.12 + u * 0.4), '#ffe58a');
      disc(g, cx, cy, s * (0.06 + u * 0.3), '#ff9a2a');
      g.globalAlpha = 1;
    }
    g.restore();
    for (const [c, lw] of [['rgba(255,150,40,0.6)', 0.42], ['#fff2ad', 0.16]]) {
      g.strokeStyle = c;
      g.lineWidth = s * lw;
      g.beginPath();
      for (const [x, y] of xs) g.lineTo(x, y);
      g.stroke();
    }
    for (let i = 0; i < 20; i++) {
      const u = (t * (0.35 + hash(i) * 0.4) + hash(i + 20)) % 1;
      const y = h * (0.25 + hash(i + 40) * 0.8) - u * h * 0.3;
      disc(g, mid + s * (0.2 + u * 3.4 * hash(i + 11)) + Math.sin(t * 4 + i) * 5, y, 1.5 + 3.2 * (1 - u), i % 2 ? '#ffe27a' : '#ff7a22');
    }
  }

  // ---------------------------------------------------------------- marcador
  drawHud(g, w, h, t) {
    if (this.phase === 'results') {
      drawPodium(g, w, h, '🌋 ¡SE ENFRIÓ LA LAVA! 🌋', this.ranking(), (p) => `${p.points} pts · ${p.stomps} ${p.stomps === 1 ? 'pisotón' : 'pisotones'}`);
      return;
    }
    const pos = this.positions();
    drawScores(g, w, this.players, (p) => ({ value: p.points, icon: p.state === 'guirre' ? '🦅' : p.isBot ? '🤖' : '', active: this.phase !== 'intro' && pos[0] === p, dim: p.state === 'guirre' }));
    this.drawTrack(g, w, t);
    label(g, `Ronda ${this.round}/${ROUNDS}${this.round === ROUNDS ? ' · PUNTOS x2' : ''}`, 24, 96, 20, '#ffc312', 'left', 800);
    const danger = this.phase === 'run' && this.players.some((p) => p.state === 'run' && p.x - this.lava < 5);
    if (danger) label(g, '¡QUE VIENE!', Math.max(24, this.X(this.lava) + this.s * 0.8), h * 0.95 + Math.sin(t * 20) * 4, h * 0.05, '#ffe27a', 'left');
    if (this.phase === 'intro') {
      if (!this.banner && this.phaseT > 0 && this.phaseT <= 3) {
        const c = Math.ceil(this.phaseT);
        label(g, String(c), w / 2, h * 0.46, h * (0.16 + 0.07 * (this.phaseT - c + 1)), '#fff');
      }
      if (this.round === 1) this.drawHelp(g, w, h);
    }
    if (this.phase === 'end' && !this.banner) this.drawRoundTable(g, w, h);
    g.save();
    g.translate(0, -h * 0.13); // por encima de los pastores
    drawBanner(g, w, h, this.banner);
    g.restore();
  }

  drawTrack(g, w, t) {
    const x0 = w * 0.3;
    const x1 = w * 0.7;
    const y = 88;
    const at = (x) => lerp(x0, x1, clamp((x + 4) / (this.seaX + 4), 0, 1));
    g.fillStyle = 'rgba(18,15,38,0.8)';
    roundRect(g, x0 - 10, y - 9, x1 - x0 + 20, 18, 9);
    g.fill();
    g.fillStyle = '#ff6a1f';
    roundRect(g, x0 - 7, y - 6, at(this.lava) - x0 + 7, 12, 6);
    g.fill();
    g.font = '24px system-ui';
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText('🌋', x0 - 26, y + 8);
    g.fillText('🌊', x1 + 26, y + 8);
    for (const p of this.positions().reverse()) {
      if (p.state === 'guirre') continue;
      disc(g, at(p.x), y, 10, INK);
      disc(g, at(p.x), y, 7.5, p.color);
    }
  }

  drawHelp(g, w, h) {
    const rows = [['📱', 'Inclina', 'andar y apuntar'], ['✊', 'Mantén', 'clavar y cargar'], ['🦘', 'Suelta', '¡brincar!'], ['👟', 'Pisa cabezas', 'atonta y rebotas']];
    const cw = Math.min(290, w * 0.21);
    const y = h * 0.78;
    rows.forEach(([icon, a, b], i) => {
      const x = w / 2 + (i - 2) * (cw + 14) + 7;
      g.fillStyle = 'rgba(18,15,38,0.88)';
      roundRect(g, x, y, cw, h * 0.12, 16);
      g.fill();
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = `${Math.round(h * 0.048)}px system-ui`;
      g.fillText(icon, x + cw * 0.06, y + h * 0.077);
      g.fillStyle = '#ffc312';
      g.font = `900 ${Math.round(h * 0.029)}px system-ui`;
      g.fillText(a, x + cw * 0.31, y + h * 0.054, cw * 0.65);
      g.fillStyle = '#fff';
      g.font = `700 ${Math.round(h * 0.021)}px system-ui`;
      g.fillText(b, x + cw * 0.31, y + h * 0.088, cw * 0.65);
    });
  }

  drawRoundTable(g, w, h) {
    const rh = h * 0.075;
    const W = Math.min(640, w * 0.5);
    const H = rh * this.gains.length + h * 0.1;
    const x = w / 2 - W / 2;
    const y = h * 0.47 - H / 2;
    g.fillStyle = 'rgba(18,15,38,0.92)';
    roundRect(g, x, y, W, H, 22);
    g.fill();
    g.strokeStyle = '#ffc312';
    g.lineWidth = 4;
    g.stroke();
    label(g, this.round === ROUNDS ? 'ÚLTIMA RONDA · x2' : `RONDA ${this.round}`, w / 2, y + h * 0.056, h * 0.036, '#ffc312');
    this.gains.forEach(({ p, pts, extra }, i) => {
      const cy = y + h * 0.1 + rh * (i + 0.42);
      disc(g, x + 44, cy - h * 0.011, h * 0.024, p.color);
      g.textAlign = 'center';
      g.fillStyle = INK;
      g.font = `900 ${Math.round(h * 0.026)}px system-ui`;
      g.fillText(String(i + 1), x + 44, cy - h * 0.002);
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = `800 ${Math.round(h * 0.034)}px system-ui`;
      g.fillText(p.name, x + 84, cy, W * 0.33);
      g.font = `700 ${Math.round(h * 0.02)}px system-ui`;
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillText(p === this.diver ? '🌊 ¡al agua!' : p.state === 'guirre' ? `🦅 ${p.roundPranks} trastadas` : '🏃 se salvó', x + W * 0.5, cy - 2, W * 0.27);
      g.textAlign = 'right';
      g.fillStyle = '#ffc312';
      g.font = `900 ${Math.round(h * 0.036)}px system-ui`;
      g.fillText(`+${pts + extra}`, x + W - 28, cy);
    });
  }
}
