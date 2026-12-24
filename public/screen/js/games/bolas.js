// BOLAS LOCAS — bola canaria por turnos, con sabotaje.
//
// - El que lanza apunta inclinando, balancea el brazo y suelta. Mientras la
//   bola rueda puede inclinar para darle efecto.
// - Los demás mueven una mirilla y le tiran cosas a la bola EN MARCHA:
//   plátanos, sacos de papas, gofio, cabras y (siempre una por turno) bombas.
// - Al acabar la ronda puntúan las 3 bolas más cercanas al mingue: 3, 2 y 1.
// - La segunda bola de cada uno es una "bola loca". Cada ronda trae un lío.
import { TAU, INK, clamp, rand, pick, shuffle, shade, roundRect, disc, label, drawBanner, drawScores, drawPodium } from './common.js';

const STEP = 1 / 120;
const HALF_W = 4.5; // medio ancho de la cancha (m)
const LEN = 23; // largo (m)
const G = 9.8;
const ROLL = 1.9; // frenada rodando (m/s²)
const ROUNDS = 3;
const BALLS = 2;
const AIM_MAX = 0.27; // rad
const AIM_LIMIT = 30; // segundos para lanzar
const FLIGHT = 0.42; // lo que tarda en caer lo que tiran los saboteadores

const ITEMS = {
  platano: { icon: '🍌', w: 4 },
  papas: { icon: '🥔', w: 3 },
  gofio: { icon: '🥣', w: 3 },
  cabra: { icon: '🐐', w: 2 },
  bomba: { icon: '💣', w: 0 },
};
const LOCAS = {
  gofio: { name: 'PELLA DE GOFIO', icon: '🥣', desc: 'se pega donde cae' },
  mojo: { name: 'BOLA DE MOJO PICÓN', icon: '🌶️', desc: 'explota al pararse' },
  lava: { name: 'PIEDRA DE LAVA', icon: '🌋', desc: 'pesa y lo arrasa todo' },
};
const TWISTS = {
  normal: { name: 'PLAYA DE CALLAOS', sub: 'La bola más cerca del mingue gana' },
  cangrejo: { name: '¡EL CANGREJO!', sub: 'Se está llevando el mingue de paseo' },
  calima: { name: '¡CALIMA!', sub: 'Viento de lado y no se ve un carajo' },
  lagarto: { name: '¡LAGARTO GIGANTE!', sub: 'Ha venido de El Hierro y empuja las bolas' },
  marea: { name: '¡SUBE LA MAREA!', sub: 'Las olas arrastran las bolas' },
  volcan: { name: '¡EL VOLCÁN!', sub: 'Caen piedras del cielo · ¡PUNTOS DOBLES!' },
};
const OUCH = ['¡ÑOS!', '¡AGÜITA!', '¡CHACHO!', '¡FUERTE GOLPE!', '¡ECHA PA’LLÁ!', '¡MUCHACHO!'];

/** Un paso de física de una bola sola (también lo usa la IA para calcular). */
function stepBall(b, dt, drag = 1) {
  if (b.air) {
    b.vy -= G * dt;
    b.y += b.vy * dt;
    if (b.y <= 0) {
      b.y = 0;
      const first = !b.landed;
      b.landed = true;
      const keep = b.kind === 'gofio' ? 0.4 : first ? 0.7 : 0.95;
      b.vx *= keep;
      b.vz *= keep;
      if (b.vy < -2.5 && b.kind !== 'gofio') b.vy *= -0.28;
      else {
        b.vy = 0;
        b.air = false;
      }
    }
  } else {
    const v = Math.hypot(b.vx, b.vz);
    const nv = Math.max(0, v - ROLL * drag * (b.kind === 'gofio' ? 1.6 : 1) * dt);
    const k = v > 0 ? nv / v : 0;
    b.vx *= k;
    b.vz *= k;
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;
}

function launch(power, aim, kind) {
  const v = 4.5 + 8 * power;
  return { x: 0, z: 0.6, y: 0.9, vx: Math.sin(aim) * v, vz: Math.cos(aim) * v, vy: 3.2 + 1.4 * power, air: true, landed: false, kind };
}

/** Fuerza necesaria para que una bola se quede a `dist` metros. */
function powerFor(dist, kind) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const b = launch(mid, 0, kind);
    for (let t = 0; t < 12 && (b.air || b.vz > 0.01); t += 1 / 60) stepBall(b, 1 / 60);
    if (b.z < dist) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export default class Bolas {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.map((p) => ({
      ...p,
      points: 0,
      sabotages: 0,
      best: Infinity,
      input: { x: 0, y: 0 },
      cross: { x: 0, z: 13 },
      ammo: [],
      cd: 0,
      held: false,
      ai: {},
    }));
    this.rounds = ['normal', pick(['cangrejo', 'calima', 'lagarto', 'marea']), 'volcan'];
    this.round = 0;
    this.turnId = 0;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.particles = [];
    this.popups = [];
    this.palms = Array.from({ length: 9 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * rand(6.4, 10), z: 2 + i * 2.6, s: rand(0.8, 1.25), p: rand(0, 6) }));
    this.pebbles = Array.from({ length: 90 }, () => ({ x: rand(-HALF_W, HALF_W), z: rand(0, LEN), r: rand(0.02, 0.06), d: Math.random() < 0.5 }));
  }

  // ------------------------------------------------------------------ flujo
  start() {
    this.audio.music('bolas');
    this.newRound();
  }

  destroy() {
    this.audio.stopMusic();
  }

  newRound() {
    this.twist = this.rounds[this.round];
    this.round++;
    this.mingue = { mingue: true, x: rand(-2, 2), z: rand(12.5, 16.5), y: 0, vx: 0, vz: 0, vy: 0, r: 0.2, mass: 0.35, air: false };
    this.bodies = [this.mingue];
    this.items = [];
    this.drops = [];
    this.pushers = [];
    this.active = null;
    this.thrower = null;
    this.crabDir = pick([-1, 1]);
    this.wave = null;
    this.waveIn = 1;
    this.rockIn = 1.2;
    this.wind = 0;
    // Orden de tiro: rota cada ronda.
    const n = this.players.length;
    this.queue = [];
    for (let b = 0; b < BALLS; b++) for (let i = 0; i < n; i++) this.queue.push({ p: this.players[(i + this.round - 1) % n], b });
    this.reveal = null;
    this.setBanner(TWISTS[this.twist].name, `Ronda ${this.round} de ${ROUNDS} · ${TWISTS[this.twist].sub}`, this.round === 1 ? 8 : 2.8);
    if (this.round > 1) this.audio.fanfare();
    this.phase = 'intro';
    this.phaseT = this.round === 1 ? 8 : 2.8; // en la primera se explica cómo se juega
    this.syncUi();
  }

  nextTurn() {
    const turn = this.queue.shift();
    this.items = [];
    this.drops = [];
    this.pushers = [];
    this.active = null;
    if (!turn) return this.startMeasure();
    this.turnId++;
    this.thrower = turn.p;
    this.loca = turn.b === BALLS - 1 ? pick(Object.keys(LOCAS)) : null;
    this.aim = 0;
    this.aiming = false;
    this.phase = 'aim';
    this.phaseT = AIM_LIMIT;
    this.wind = this.twist === 'calima' ? pick([-1, 1]) * rand(0.5, 1.1) : 0;
    for (const p of this.players) {
      p.input = { x: 0, y: 0 };
      p.held = false;
      p.pull = 0;
      p.cd = 0;
      p.cross = { x: rand(-2, 2), z: rand(9, 15) };
      // Con 3 saboteadores van 2 cosas cada uno (una siempre es bomba); con menos, 3.
      const extra = this.players.length > 3 ? 1 : 2;
      p.ammo = p === this.thrower ? [] : shuffle(['bomba', ...Array.from({ length: extra }, () => this.randomItem())]);
      p.ai = { wait: rand(0.9, 2), next: rand(0.4, 2.4), err: rand(-2.4, 2.4), aimErr: rand(-1, 1) };
    }
    this.setBanner(`Tira ${this.thrower.name}`, this.loca ? `Bola loca: ${LOCAS[this.loca].icon} ${LOCAS[this.loca].name} · ${LOCAS[this.loca].desc}` : 'Los demás, ¡preparad los plátanos!', 1.7, this.thrower.color);
    this.ctx.vibrate(this.thrower.id, [60, 40, 60]);
    this.syncUi();
  }

  randomItem() {
    let r = Math.random() * 12;
    for (const [k, it] of Object.entries(ITEMS)) {
      r -= it.w;
      if (r < 0) return k;
    }
    return 'platano';
  }

  startMeasure() {
    const balls = this.bodies.filter((b) => !b.mingue).map((b) => ({ b, d: this.dist(b) }));
    balls.sort((a, b) => a.d - b.d);
    const mult = this.round === ROUNDS ? 2 : 1;
    this.reveal = balls.slice(0, 3).map((e, i) => ({ ...e, pts: (3 - i) * mult, shown: false }));
    this.phase = 'measure';
    this.phaseT = 0.9 * this.reveal.length + 3;
    this.revealIn = 0.8;
    this.thrower = null;
    this.setBanner('¡A MEDIR!', '', 0.9);
    this.syncUi();
  }

  dist(b) {
    return Math.max(0, Math.hypot(b.x - this.mingue.x, b.z - this.mingue.z) - b.r - this.mingue.r);
  }

  showResults() {
    this.phase = 'results';
    this.finished = true;
    this.banner = null;
    this.audio.fanfare();
    this.syncUi();
  }

  ranking() {
    return [...this.players].sort((a, b) => b.points - a.points || a.best - b.best || b.sabotages - a.sabotages);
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
        title: place === 1 ? '¡El puntal de las bolas! 🏆' : place === 2 ? '¡Por un pelo!' : 'Más papas y más brazo…',
        text: `${p.points} puntos · ${p.sabotages} sabotajes · mejor bola a ${fmtDist(p.best)}`,
      });
    } else if (this.phase === 'intro' || this.phase === 'measure' || !this.thrower) {
      this.ctx.ui(p.id, { layout: 'message', emoji: this.phase === 'measure' ? '📏' : '🌴', title: this.phase === 'measure' ? '¡A medir!' : TWISTS[this.twist].name, text: this.phase === 'measure' ? 'A ver quién quedó más cerca del mingue…' : TWISTS[this.twist].sub });
    } else if (p === this.thrower) {
      this.ctx.ui(p.id, { layout: 'throw', key: `t${this.turnId}`, calib: this.turnId });
      this.ctx.hud(p.id, { status: this.loca ? `${LOCAS[this.loca].icon} ${LOCAS[this.loca].name}` : 'Tu turno: arrímala al mingue' });
    } else {
      this.ctx.ui(p.id, { layout: 'tilt', key: `s${this.turnId}`, calib: this.turnId, itemButton: true, button: '…', buttonHint: '¡tírasela a la bola!', hint: `Tira ${this.thrower.name} · mueve tu mirilla inclinando` });
      this.sendAmmo(p, this.phase === 'roll' ? '¡AHORA!' : 'Espera a que lance…');
    }
  }

  sendAmmo(p, status) {
    if (p.isBot) return;
    const data = { item: p.ammo[0] || null, ammo: p.ammo.length };
    if (status != null) data.status = status;
    this.ctx.hud(p.id, data);
  }

  input(id, data) {
    const p = this.players.find((q) => q.id === id);
    if (!p) return;
    if ('x' in data) {
      p.input.x = clamp(Number(data.x) || 0, -1, 1);
      p.input.y = clamp(Number(data.y) || 0, -1, 1);
      p.touch = !!data.t;
      p.pull = clamp(Number(data.pull) || 0, 0, 1);
    }
    if (p === this.thrower && this.phase === 'aim') {
      if (data.b === 'aim') this.aiming = !!data.down; // la puntería se queda fija al apretar
      else if (data.b === 'throw') {
        if ('a' in data) this.aim = clamp(Number(data.a) || 0, -1, 1) * AIM_MAX;
        this.throwBall(clamp(Number(data.p) || 0, 0, 1));
      }
    } else if (data.b === 'action' && data.down) this.sabotage(p);
  }

  // Teclado (jugador 1): AD apunta, mantener espacio carga y soltar lanza.
  // De saboteador: WASD mueve la mirilla y espacio tira.
  key(e, down) {
    const p = this.players[0];
    const k = e.key.toLowerCase();
    this.keys = this.keys || {};
    if ('wasd'.includes(k)) {
      this.keys[k] = down;
      p.input.x = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      p.input.y = (this.keys.s ? 1 : 0) - (this.keys.w ? 1 : 0);
      p.keyboard = true;
    } else if (k === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      p.keyboard = true;
      if (p === this.thrower && this.phase === 'aim') {
        if (down) this.kbCharge = 0;
        else if (this.kbCharge != null) {
          this.throwBall(this.kbCharge);
          this.kbCharge = null;
        }
      } else if (down) this.sabotage(p);
    }
  }

  playersChanged() {}

  // ------------------------------------------------------------------ acciones
  throwBall(power) {
    if (this.phase !== 'aim') return;
    const p = this.thrower;
    const b = Object.assign(launch(power, this.aim, this.loca), { owner: p, color: p.color, r: this.loca === 'lava' ? 0.44 : 0.36, mass: this.loca === 'lava' ? 4 : 1, spin: 0 });
    this.bodies.push(b);
    this.active = b;
    this.phase = 'roll';
    this.phaseT = 14;
    this.stillT = 0;
    this.rollTime = 0;
    this.lizard = false;
    this.kbCharge = null;
    this.audio.whoosh();
    this.popup(0, 1.5, `FUERZA ${Math.round(power * 100)}%`, p.color);
    if (!p.isBot) this.ctx.hud(p.id, { status: '¡Inclina para darle efecto!' });
    for (const q of this.players) if (q !== p) this.sendAmmo(q, '¡AHORA! ¡Tírale!');
    for (const q of this.players) if (q !== p) this.ctx.vibrate(q.id, 40);
  }

  sabotage(p) {
    if (this.phase !== 'roll' || p === this.thrower || p.cd > 0 || !p.ammo.length) return;
    const kind = p.ammo.shift();
    p.cd = 0.45;
    this.drops.push({ kind, x: p.cross.x, z: p.cross.z, t: FLIGHT, owner: p, from: { x: Math.sign(p.cross.x || 1) * 8, z: p.cross.z - 3 } });
    this.audio.pop();
    this.sendAmmo(p, p.ammo.length ? '' : 'Ya no te queda nada');
  }

  land(d) {
    const { kind, x, z, owner } = d;
    if (kind === 'bomba') this.items.push({ kind, x, z, r: 0.3, owner, fuse: 0.35 });
    else if (kind === 'cabra') {
      const dir = x > 0 ? -1 : 1;
      this.pushers.push({ kind, x: -dir * (HALF_W + 1), z, vx: dir * 8, vz: 0, r: 0.62, owner, life: 1.4 });
      this.audio.bleat();
    } else {
      this.items.push({ kind, x, z, r: kind === 'papas' ? 0.6 : kind === 'gofio' ? 1.15 : 0.42, owner, a: rand(0, TAU) });
      this.audio.splat();
    }
    this.burst(x, z, kind === 'gofio' ? ['#e8cf9a', '#cfae6d'] : ['#d9c7a0', '#8d8577'], 8, 1.5);
  }

  /** El que tiró `owner` ha tocado la bola en juego. */
  credit(owner, text) {
    if (!owner || !this.active || owner === this.active.owner) return;
    owner.sabotages++;
    this.popup(this.active.x, this.active.z, text, owner.color);
    this.ctx.vibrate(owner.id, 40);
    this.ctx.vibrate(this.active.owner.id, [80, 40, 80]);
  }

  explode(x, z, R, power, owner) {
    this.audio.explode();
    this.shake = Math.min(1.2, this.shake + power * 0.12);
    let hit = false;
    for (const b of this.bodies) {
      const dx = b.x - x;
      const dz = b.z - z;
      const d = Math.hypot(dx, dz);
      if (d > R + b.r || b.y > 1.6) continue;
      const k = (1 - d / (R + b.r)) * power / Math.sqrt(b.mass);
      const a = d > 0.02 ? Math.atan2(dx, dz) : rand(0, TAU);
      b.vx += Math.sin(a) * k;
      b.vz += Math.cos(a) * k;
      b.vy = k * 0.35;
      b.air = true;
      b.landed = true;
      if (b === this.active) hit = true;
    }
    if (hit) this.credit(owner, '¡BOMBAZO!');
    this.items = this.items.filter((it) => it.kind === 'bomba' || Math.hypot(it.x - x, it.z - z) > R * 0.8);
    this.burst(x, z, ['#ffde59', '#ff7a1a', '#e63946', '#3b3b45'], 34, 6);
    this.particles.push({ ring: true, x, z, y: 0, life: 0.35, max: 0.35, R });
  }

  // ---------------------------------------------------------------- simulación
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
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
  }

  tick(dt) {
    for (const q of this.particles) {
      q.life -= dt;
      if (q.ring) continue;
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      q.vy -= 12 * dt;
      q.y = Math.max(0, q.y + q.vy * dt);
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    if (this.phase === 'results') return;

    this.phaseT -= dt;
    for (const p of this.players) {
      if (!p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
    }
    switch (this.phase) {
      case 'intro':
        if (this.phaseT <= 0) this.nextTurn();
        break;
      case 'aim':
        if (!this.aiming && this.kbCharge == null) this.aim += (this.thrower.input.x * AIM_MAX - this.aim) * Math.min(1, dt * 9);
        if (this.kbCharge != null) this.kbCharge = (this.kbCharge + dt * 0.55) % 1;
        this.moveCrosses(dt);
        this.moveCrab(dt);
        if (this.phaseT <= 0) this.throwBall(rand(0.25, 0.6)); // se durmió: tira solo
        break;
      case 'roll':
        this.moveCrosses(dt);
        this.moveCrab(dt);
        this.hazards(dt);
        this.physics(dt);
        this.checkStill(dt);
        break;
      case 'settle':
        this.physics(dt);
        if (this.phaseT <= 0) this.nextTurn();
        break;
      case 'measure':
        this.revealIn -= dt;
        if (this.revealIn <= 0) {
          const next = [...this.reveal].reverse().find((r) => !r.shown); // de 3.º a 1.º
          if (next) {
            next.shown = true;
            this.revealIn = 0.9;
            const o = next.b.owner;
            o.points += next.pts;
            o.best = Math.min(o.best, next.d);
            this.popup(next.b.x, next.b.z, `+${next.pts}`, o.color, 2);
            this.ctx.vibrate(o.id, 60);
            if (next === this.reveal[0]) {
              this.audio.win();
              this.setBanner(`¡Mejor arrime: ${o.name}!`, `a ${fmtDist(next.d)} del mingue`, 2.6, o.color);
            } else this.audio.select();
          }
        }
        if (this.phaseT <= 0) {
          if (this.round >= ROUNDS) this.showResults();
          else this.newRound();
        }
        break;
    }
  }

  moveCrosses(dt) {
    for (const p of this.players) {
      p.cd = Math.max(0, p.cd - dt);
      if (p === this.thrower) continue;
      p.cross.x = clamp(p.cross.x + p.input.x * 8.5 * dt, -HALF_W, HALF_W);
      p.cross.z = clamp(p.cross.z - p.input.y * 14 * dt, 3, LEN - 0.5);
    }
  }

  moveCrab(dt) {
    if (this.twist !== 'cangrejo' || this.mingue.air) return;
    this.mingue.x += this.crabDir * 0.75 * dt;
    if (Math.abs(this.mingue.x) > 3.4) this.crabDir = -Math.sign(this.mingue.x);
  }

  hazards(dt) {
    this.rollTime += dt;
    if (this.rollTime > 5 && !this.wave) return; // que la bola pueda pararse de una vez
    if (this.twist === 'lagarto' && !this.lizard && Math.random() < dt * 0.6) {
      this.lizard = true; // uno por tiro
      const dir = pick([-1, 1]);
      this.pushers.push({ kind: 'lagarto', x: -dir * (HALF_W + 1.6), z: rand(8, 18), vx: dir * 3.4, vz: rand(-0.6, 0.6), r: 0.95, life: 3.6 });
    }
    if (this.twist === 'marea') {
      this.waveIn -= dt;
      if (this.waveIn <= 0 && !this.wave) {
        this.wave = { t: 0 };
        this.waveIn = 3.5;
        this.audio.splash();
      }
      if (this.wave && (this.wave.t += dt / 2.6) >= 1) this.wave = null;
    }
    if (this.twist === 'volcan') {
      this.rockIn -= dt;
      if (this.rockIn <= 0) {
        this.rockIn = rand(0.8, 1.6);
        this.items.push({ kind: 'roca', x: rand(-3.8, 3.8), z: rand(7, 20), r: 0, fuse: 1.1 });
      }
    }
  }

  /** Hasta dónde llega el agua ahora mismo (z; más allá está mojado). */
  waveZ() {
    return this.wave ? LEN - Math.sin(this.wave.t * Math.PI) * 13 : LEN;
  }

  physics(dt) {
    for (const d of this.drops) {
      d.t -= dt;
      if (d.t <= 0) this.land(d);
    }
    this.drops = this.drops.filter((d) => d.t > 0);

    for (const it of [...this.items]) {
      if (it.fuse == null) continue;
      it.fuse -= dt;
      if (it.fuse > 0) continue;
      this.items.splice(this.items.indexOf(it), 1);
      if (it.kind === 'bomba') this.explode(it.x, it.z, 2.4, 5, it.owner);
      else this.explode(it.x, it.z, 1.5, 3, null);
    }

    const wz = this.waveZ();
    for (const b of this.bodies) {
      let drag = 1;
      const moving = b.air || Math.hypot(b.vx, b.vz) > 0.02;
      if (!b.air) {
        for (const it of this.items) {
          if (it.kind !== 'gofio' || Math.hypot(it.x - b.x, it.z - b.z) > it.r) continue;
          drag = 3.6;
          if (b === this.active && !it.used && moving) {
            it.used = true;
            this.credit(it.owner, '¡ENGOFIADA!');
          }
        }
        if (b.z > wz && this.wave) b.vz -= (b.mingue ? 2 : 2.8) * dt * (this.wave.t < 0.5 ? 1 : -0.4);
      }
      if (b === this.active && moving) {
        const v = Math.hypot(b.vx, b.vz);
        b.vx += (b.owner.input.x * 2.3 + this.wind) * Math.min(1, v / 4) * dt;
      }
      stepBall(b, dt, drag);
      // Tablones.
      if (Math.abs(b.x) > HALF_W - b.r) {
        b.x = Math.sign(b.x) * (HALF_W - b.r);
        if (Math.abs(b.vx) > 0.6) this.audio.clack(Math.abs(b.vx) / 6);
        b.vx *= -0.55;
      }
      if (b.z > LEN - b.r) {
        b.z = LEN - b.r;
        if (b.vz > 0.6) this.audio.clack(b.vz / 6);
        b.vz *= -0.4;
      } else if (b.z < 1.6 && b !== this.active) {
        b.z = 1.6;
        b.vz = Math.abs(b.vz) * 0.4;
      }
      if (b.y < 0.5) this.touchItems(b);
    }

    for (const p of this.pushers) {
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.life -= dt;
      for (const b of this.bodies) {
        const dx = b.x - p.x;
        const dz = b.z - p.z;
        const d = Math.hypot(dx, dz);
        const min = p.r + b.r;
        if (d >= min || b.y > 0.9) continue;
        const nx = d > 0.01 ? dx / d : Math.sign(p.vx);
        const nz = d > 0.01 ? dz / d : 0;
        b.x = p.x + nx * min;
        b.z = p.z + nz * min;
        const kick = Math.abs(p.vx) * 0.6 / Math.sqrt(b.mass);
        b.vx = Math.sign(p.vx) * kick * 0.8 + nx * kick * 0.3;
        b.vz = b.vz * 0.4 + nz * kick * 0.6;
        if (b === this.active && !p.used) {
          p.used = true;
          this.audio.bump(1);
          if (p.kind === 'cabra') this.credit(p.owner, '¡CABRAZO!');
          else this.popup(b.x, b.z, '¡EL LAGARTO!', '#9be15d');
        }
      }
    }
    this.pushers = this.pushers.filter((p) => p.life > 0);

    const bs = this.bodies;
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) this.collide(bs[i], bs[j]);
  }

  touchItems(b) {
    for (const it of this.items) {
      const dx = b.x - it.x;
      const dz = b.z - it.z;
      const d = Math.hypot(dx, dz);
      const v = Math.hypot(b.vx, b.vz);
      if (it.kind === 'platano' && d < it.r + b.r && v > 0.5) {
        const turn = pick([-1, 1]) * rand(0.45, 0.95);
        const a = Math.atan2(b.vx, b.vz) + turn;
        b.vx = Math.sin(a) * v * 0.95;
        b.vz = Math.cos(a) * v * 0.95;
        it.gone = true;
        this.audio.boing();
        if (b === this.active) this.credit(it.owner, '¡RESBALÓN!');
      } else if (it.kind === 'papas' && d < it.r + b.r) {
        const nx = d > 0.01 ? dx / d : 0;
        const nz = d > 0.01 ? dz / d : -1;
        b.x = it.x + nx * (it.r + b.r);
        b.z = it.z + nz * (it.r + b.r);
        const rel = b.vx * nx + b.vz * nz;
        if (rel >= 0) continue;
        if (b.kind === 'lava') {
          it.gone = true; // la piedra de lava revienta el saco
          b.vx *= 0.75;
          b.vz *= 0.75;
        } else {
          b.vx -= 1.45 * rel * nx;
          b.vz -= 1.45 * rel * nz;
        }
        this.burst(it.x, it.z, ['#c99a5b', '#a8763a'], 8, 2.5);
        this.audio.bump(Math.abs(rel) / 5);
        if (b === this.active && Math.abs(rel) > 0.5 && !it.used) {
          it.used = true;
          this.credit(it.owner, '¡BLOQUEADA!');
        }
      }
    }
    this.items = this.items.filter((it) => !it.gone);
  }

  collide(a, b) {
    if (Math.abs(a.y - b.y) > 0.5) return;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const min = a.r + b.r;
    if (d >= min || d === 0) return;
    const nx = dx / d;
    const nz = dz / d;
    const tm = a.mass + b.mass;
    const o = min - d;
    a.x -= nx * o * (b.mass / tm);
    a.z -= nz * o * (b.mass / tm);
    b.x += nx * o * (a.mass / tm);
    b.z += nz * o * (a.mass / tm);
    const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
    if (rel >= 0) return;
    const j = (-1.82 * rel) / (1 / a.mass + 1 / b.mass);
    a.vx -= (j / a.mass) * nx;
    a.vz -= (j / a.mass) * nz;
    b.vx += (j / b.mass) * nx;
    b.vz += (j / b.mass) * nz;
    this.audio.clack(Math.abs(rel) / 5);
    if (Math.abs(rel) > 2.2) {
      this.shake = Math.min(1, this.shake + 0.25);
      this.popup((a.x + b.x) / 2, (a.z + b.z) / 2, a.mingue || b.mingue ? '¡AL MINGUE!' : pick(OUCH), '#fff');
      if (this.active) this.ctx.vibrate(this.active.owner.id, 50);
    }
  }

  checkStill(dt) {
    const moving = this.bodies.some((b) => b.air || Math.hypot(b.vx, b.vz) > 0.06);
    const pending = this.drops.length || this.pushers.length || this.items.some((it) => it.fuse != null) || this.wave;
    this.stillT = moving || pending ? 0 : this.stillT + dt;
    if (this.stillT < 0.25 && this.phaseT > 0) return;
    const b = this.active;
    if (b.kind === 'mojo' && !b.spent) {
      // La de mojo revienta al pararse: aparta a las demás, ella se queda.
      b.spent = true;
      this.popup(b.x, b.z, '¡MOJO PICÓN!', '#e63946');
      const { mass } = b;
      b.mass = 1e6;
      this.explode(b.x, b.z, 2.2, 4, null);
      b.mass = mass;
      b.vx = b.vz = b.vy = 0;
      b.air = false;
      b.y = 0;
      this.stillT = 0;
      this.phaseT = Math.max(this.phaseT, 4);
      return;
    }
    for (const q of this.bodies) {
      q.vx = q.vz = q.vy = q.y = 0;
      q.air = false;
    }
    const d = this.dist(b);
    this.popup(b.x, b.z, `a ${fmtDist(d)}`, b.color, 1.4);
    if (d < 0.5) {
      this.setBanner('¡BUEN ARRIME!', '', 1.2, b.color);
      this.audio.win();
    }
    this.phase = 'settle';
    this.phaseT = 1.5;
  }

  // ------------------------------------------------------------------------ IA
  think(p, dt) {
    const ai = p.ai;
    if (this.phase === 'aim' && p === this.thrower) {
      const m = this.mingue;
      const want = Math.atan2(m.x - this.wind * 1.6, m.z);
      p.input.x = clamp(want / AIM_MAX + ai.aimErr * 0.1, -1, 1);
      ai.wait -= dt;
      if (ai.wait <= 0) this.throwBall(clamp(powerFor(Math.hypot(m.x, m.z), this.loca) + rand(-0.045, 0.045), 0, 1));
      return;
    }
    if (p === this.thrower) {
      p.input.x = 0;
      return;
    }
    const b = this.active;
    let tx = this.mingue.x;
    let tz = this.mingue.z - 3;
    if (this.phase === 'roll' && b) {
      // Apuntar a donde va a estar la bola cuando caiga lo que tiro.
      const lead = FLIGHT + (p.ammo[0] === 'bomba' ? 0.35 : 0.1);
      tx = b.x + b.vx * lead + ai.err * 0.8;
      tz = b.z + b.vz * lead * 0.92 + ai.err;
    }
    p.input.x = clamp((tx - p.cross.x) * 1.4, -1, 1);
    p.input.y = clamp(-(tz - p.cross.z) * 0.7, -1, 1);
    if (this.phase !== 'roll' || !b || b.y > 1) return;
    ai.next -= dt;
    const close = Math.hypot(tx - p.cross.x, tz - p.cross.z) < 0.9;
    if (ai.next <= 0 && close && Math.hypot(b.vx, b.vz) > 0.8) {
      this.sabotage(p);
      ai.next = rand(0.8, 2);
      ai.err = rand(-2.4, 2.4);
    }
  }

  // ----------------------------------------------------------------- efectos
  burst(x, z, colors, n, v) {
    for (let i = 0; i < n && this.particles.length < 500; i++) {
      const a = rand(0, TAU);
      const s = rand(0.3, 1) * v;
      const life = rand(0.35, 0.8);
      this.particles.push({ x, z, y: 0.2, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rand(1, 2.2) * Math.sqrt(v), life, max: life, color: colors[i % colors.length], size: rand(0.06, 0.16) });
    }
  }

  popup(x, z, text, color, t = 1.1) {
    this.popups.push({ x, z, text, color, t, t0: t });
    if (this.popups.length > 6) this.popups.shift();
  }

  // ------------------------------------------------------------------ dibujo
  // Cámara detrás de la línea de tiro, en alto y mirando un poco hacia abajo.
  proj(x, y, z) {
    const dy = y - 8;
    const dz = z + 7;
    const d = dz * 0.899 - dy * 0.438;
    const v = dz * 0.438 + dy * 0.899;
    const s = this.f / d;
    return { x: this.cx + x * s, y: this.cy - v * s, s };
  }

  poly(g, pts, color) {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, z], i) => {
      const q = this.proj(x, 0, z);
      if (i) g.lineTo(q.x, q.y);
      else g.moveTo(q.x, q.y);
    });
    g.closePath();
    g.fill();
  }

  render(g, w, h) {
    this.f = h * 1.02;
    this.cx = w / 2;
    this.cy = h * 0.53;
    const t = this.time;
    g.save();
    if (this.shake > 0) g.translate(rand(-1, 1) * this.shake * 9, rand(-1, 1) * this.shake * 9);
    this.drawScene(g, w, h, t);

    // Lo que está pegado al suelo.
    for (const it of this.items) if (it.kind === 'gofio' || it.kind === 'roca') this.drawItem(g, it, t);
    if (this.wave) this.drawWave(g, t);
    if (this.phase === 'aim') this.drawAim(g);
    for (const p of this.players) if (p !== this.thrower && (this.phase === 'aim' || this.phase === 'roll')) this.drawCross(g, p);

    // Lo que tiene volumen, de lejos a cerca.
    const list = [
      ...this.bodies.map((b) => ({ z: b.z, f: () => this.drawBall(g, b, t) })),
      ...this.items.filter((it) => it.kind !== 'gofio' && it.kind !== 'roca').map((it) => ({ z: it.z, f: () => this.drawItem(g, it, t) })),
      ...this.pushers.map((p) => ({ z: p.z, f: () => this.drawAnimal(g, p, t) })),
      ...this.drops.map((d) => ({ z: d.z, f: () => this.drawDrop(g, d) })),
    ].sort((a, b) => b.z - a.z);
    for (const e of list) e.f();
    if (this.thrower && this.phase === 'aim') this.drawThrower(g, t);

    for (const q of this.particles) {
      const s = this.proj(q.x, q.y, q.z);
      const a = clamp(q.life / q.max, 0, 1);
      g.globalAlpha = a;
      if (q.ring) {
        g.strokeStyle = '#fff3b0';
        g.lineWidth = 6 * a;
        g.beginPath();
        g.ellipse(s.x, s.y, q.R * (1.2 - a) * s.s, q.R * (1.2 - a) * s.s * 0.5, 0, 0, TAU);
        g.stroke();
      } else disc(g, s.x, s.y, Math.max(1.5, q.size * s.s), q.color);
    }
    g.globalAlpha = 1;

    if (this.twist === 'calima') {
      const fog = g.createLinearGradient(0, 0, 0, h);
      fog.addColorStop(0, 'rgba(222,150,70,0.95)');
      fog.addColorStop(0.5, 'rgba(226,160,86,0.72)');
      fog.addColorStop(1, 'rgba(226,160,86,0.12)');
      g.fillStyle = fog;
      g.fillRect(-20, -20, w + 40, h + 40);
    }
    if (this.reveal) this.drawReveal(g);
    for (const q of this.popups) {
      const f = q.t / q.t0;
      const s = this.proj(q.x, 0.8, q.z);
      g.globalAlpha = Math.min(1, f * 3);
      label(g, q.text, s.x, s.y - (1 - f) * h * 0.07 - h * 0.02, h * 0.042, q.color);
      g.globalAlpha = 1;
    }
    g.restore();
    if (this.phase !== 'results') this.drawZoom(g, w, h, t);
    this.drawHud(g, w, h);
  }

  drawScene(g, w, h, t) {
    const horizon = h * 0.2;
    const last = this.twist === 'volcan';
    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, last ? '#3b0d1f' : '#2f8fd8');
    sky.addColorStop(1, last ? '#ff7a3d' : '#bfe8ff');
    g.fillStyle = sky;
    g.fillRect(-20, -20, w + 40, horizon + 40);
    // El Teide al fondo (o el volcán, con ganas de fiesta).
    g.fillStyle = last ? '#3a1a24' : '#7d86a8';
    g.beginPath();
    g.moveTo(w * 0.1, horizon);
    g.quadraticCurveTo(w * 0.38, horizon * 0.8, w * 0.47, horizon * 0.22);
    g.lineTo(w * 0.53, horizon * 0.22);
    g.quadraticCurveTo(w * 0.62, horizon * 0.8, w * 0.9, horizon);
    g.fill();
    if (last) {
      for (let i = 0; i < 26; i++) {
        const u = (t * 0.7 + i * 0.137) % 1;
        const a = (i * 2.4) % 1.6 - 0.8;
        disc(g, w / 2 + a * u * w * 0.16, horizon * 0.22 - Math.sin(u * Math.PI) * horizon * 0.5, 4 * (1 - u) + 1.5, i % 2 ? '#ffde59' : '#ff5a1f');
      }
      g.strokeStyle = '#ff5a1f';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(w * 0.5, horizon * 0.22);
      g.quadraticCurveTo(w * 0.49, horizon * 0.6, w * 0.53, horizon * 0.95);
      g.stroke();
    } else {
      g.fillStyle = '#eef4ff';
      g.beginPath();
      g.moveTo(w * 0.455, horizon * 0.36);
      g.lineTo(w * 0.47, horizon * 0.22);
      g.lineTo(w * 0.53, horizon * 0.22);
      g.lineTo(w * 0.543, horizon * 0.36);
      g.lineTo(w * 0.515, horizon * 0.31);
      g.lineTo(w * 0.495, horizon * 0.42);
      g.fill();
    }
    // Mar y playa de arena negra.
    g.fillStyle = last ? '#7a2f3d' : '#1f8fb8';
    g.fillRect(-20, horizon, w + 40, h * 0.14);
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const x = ((i * 157 + t * 14) % (w + 120)) - 60;
      const y = horizon + 6 + ((i * 37) % (h * 0.09));
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 34, y);
      g.stroke();
    }
    const top = this.proj(0, 0, LEN + 1.6).y;
    g.fillStyle = '#4a4550';
    g.fillRect(-20, top, w + 40, h - top + 20);
    g.fillStyle = 'rgba(255,255,255,0.6)';
    for (let x = -20; x < w + 20; x += 26) disc(g, x, top + Math.sin(x * 0.05 + t * 1.5) * 3, 15, 'rgba(255,255,255,0.65)', 4);
    // Cancha de jable con tablones.
    const W = HALF_W;
    this.poly(g, [[-W - 0.35, 0.3], [W + 0.35, 0.3], [W + 0.35, LEN + 0.35], [-W - 0.35, LEN + 0.35]], '#7a4f2a');
    this.poly(g, [[-W, 0.6], [W, 0.6], [W, LEN], [-W, LEN]], '#e6cf9c');
    for (let z = 2; z < LEN; z += 4) this.poly(g, [[-W, z], [W, z], [W, Math.min(LEN, z + 2)], [-W, Math.min(LEN, z + 2)]], '#dfc68f');
    for (const p of this.pebbles) {
      const q = this.proj(p.x, 0, p.z);
      disc(g, q.x, q.y, p.r * q.s, p.d ? 'rgba(70,60,70,0.5)' : 'rgba(255,255,255,0.5)', p.r * q.s * 0.6);
    }
    this.poly(g, [[-W, 1.55], [W, 1.55], [W, 1.65], [-W, 1.65]], '#fff');
    for (const p of [...this.palms].sort((a, b) => b.z - a.z)) this.drawPalm(g, p, t);
  }

  drawPalm(g, p, t) {
    const a = this.proj(p.x, 0, p.z);
    const u = a.s * p.s;
    const sway = Math.sin(t * 1.2 + p.p) * 0.12;
    const hx = a.x + sway * u;
    const hy = a.y - 3.3 * u;
    disc(g, a.x, a.y, 0.6 * u, 'rgba(0,0,0,0.25)', 0.2 * u);
    g.strokeStyle = '#8a6238';
    g.lineWidth = 0.32 * u;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.quadraticCurveTo(a.x + 0.1 * u, a.y - 1.8 * u, hx, hy);
    g.stroke();
    g.lineWidth = 0.17 * u;
    for (let i = 0; i < 9; i++) {
      const an = (i / 9) * TAU + sway;
      g.strokeStyle = i % 2 ? '#2e8b45' : '#3fa855';
      g.beginPath();
      g.moveTo(hx, hy);
      g.quadraticCurveTo(hx + Math.cos(an) * 1.1 * u, hy + Math.sin(an) * 0.6 * u - 0.7 * u, hx + Math.cos(an) * 1.8 * u, hy + Math.sin(an) * 0.7 * u + 0.35 * u);
      g.stroke();
    }
    disc(g, hx, hy + 0.15 * u, 0.24 * u, '#e08a2a');
  }

  drawWave(g, t) {
    const z = this.waveZ();
    const pts = [];
    for (let x = -HALF_W; x <= HALF_W + 0.01; x += 0.75) pts.push([x, z + Math.sin(x * 2 + t * 3) * 0.3]);
    this.poly(g, [...pts, [HALF_W, LEN], [-HALF_W, LEN]], 'rgba(50,160,200,0.55)');
    for (const [x, zz] of pts) {
      const q = this.proj(x, 0, zz);
      disc(g, q.x, q.y, 0.42 * q.s, 'rgba(255,255,255,0.85)', 0.14 * q.s);
    }
  }

  drawAim(g) {
    const sin = Math.sin(this.aim);
    const cos = Math.cos(this.aim);
    const at = (d, side = 0) => this.proj(sin * d + cos * side, 0, 0.6 + cos * d - sin * side);
    for (let d = 1.4; d < 20; d += 0.9) {
      const q = at(d);
      const pulse = 0.12 + 0.07 * Math.max(0, Math.sin(this.time * 7 - d * 0.7));
      disc(g, q.x, q.y, pulse * q.s + 2, INK, (pulse * q.s + 2) * 0.6);
      disc(g, q.x, q.y, pulse * q.s, this.thrower.color, pulse * q.s * 0.6);
    }
    // Punta de flecha grande para que se vea hacia dónde va.
    g.beginPath();
    [at(21.2), at(19.6, -0.8), at(19.6, 0.8)].forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
    g.closePath();
    g.fillStyle = this.thrower.color;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    // El objetivo, bien señalado.
    const m = this.proj(this.mingue.x, 0.9, this.mingue.z);
    label(g, 'MINGUE ▼', m.x, m.y - 6 + Math.sin(this.time * 5) * 5, 20, '#ffe45c');
  }

  /** Pasos para lanzar, con el que toca ahora resaltado. */
  drawSteps(g, w, h) {
    const p = this.thrower;
    const kb = p.keyboard;
    const steps = p.isBot
      ? null
      : p.touch && !kb
        ? ['👆 ARRASTRA la bola hacia abajo', '↔️ Muévela a los lados para apuntar', '🎳 SUELTA para tirar']
        : kb
          ? ['A / D para apuntar', 'MANTÉN espacio: carga fuerza', 'SUELTA para tirar']
          : ['📱 INCLINA el móvil para apuntar', '👇 MANTÉN pulsado el botón', '💪 BALANCEA el brazo y SUELTA el botón'];
    if (!steps) return;
    const pull = kb ? this.kbCharge : p.touch ? p.pull : null;
    const now = kb || !p.touch ? (this.aiming || pull != null ? 2 : 0) : pull > 0.05 ? 2 : 0;
    const bw = Math.min(430, w * 0.29);
    const y = h - 74;
    steps.forEach((t, i) => {
      const x = w / 2 + (i - 1) * (bw + 12) - bw / 2;
      const on = i === now || (now === 0 && i === 1);
      g.fillStyle = on ? p.color : 'rgba(18,15,38,0.85)';
      roundRect(g, x, y, bw, 54, 16);
      g.fill();
      disc(g, x + 27, y + 27, 16, on ? INK : p.color);
      g.textAlign = 'center';
      g.font = '900 18px system-ui';
      g.fillStyle = on ? '#fff' : INK;
      g.fillText(String(i + 1), x + 27, y + 33);
      g.textAlign = 'left';
      g.font = '800 17px system-ui';
      g.fillStyle = on ? INK : '#fff';
      g.fillText(t, x + 52, y + 33, bw - 62);
    });
    if (pull != null) {
      g.fillStyle = INK;
      roundRect(g, w / 2 - 204, y - 42, 408, 30, 12);
      g.fill();
      g.fillStyle = p.color;
      roundRect(g, w / 2 - 200, y - 38, Math.max(4, 400 * pull), 22, 9);
      g.fill();
      label(g, `FUERZA ${Math.round(pull * 100)}%`, w / 2, y - 20, 18);
    }
  }

  drawHowTo(g, w, h) {
    const pw = Math.min(1180, w * 0.86);
    const x = w / 2 - pw / 2;
    const y = h * 0.52;
    const ph = h * 0.4;
    g.fillStyle = 'rgba(18,15,38,0.93)';
    roundRect(g, x, y, pw, ph, 24);
    g.fill();
    const cols = [
      ['🎯 SI TE TOCA TIRAR', ['1. Inclina el móvil para apuntar', '2. Mantén pulsado el botón', '3. Balancea el brazo y suelta el BOTÓN', '¿No te sale? Pulsa «Tirar con el dedo»'], '#ffc312'],
      ['💣 SI TIRA OTRO', ['Mueve tu mirilla inclinando', 'Cuando la bola ruede, pulsa el botón', 'Plátano desvía · papas bloquean', 'Gofio frena · la BOMBA lo revienta todo'], '#ff6b81'],
    ];
    cols.forEach(([title, lines, color], i) => {
      const cx = x + pw * (0.25 + i * 0.5);
      label(g, title, cx, y + ph * 0.2, h * 0.034, color);
      lines.forEach((t, k) => label(g, t, cx, y + ph * (0.38 + k * 0.145), h * 0.024, '#fff', 'center', 700));
    });
  }

  drawThrower(g, t) {
    const p = this.thrower;
    const q = this.proj(-0.75, 0, 0.7);
    const u = q.s;
    const swing = this.aiming || this.kbCharge != null ? Math.sin(t * 9) * 0.5 : 0;
    disc(g, q.x, q.y, 0.55 * u, 'rgba(0,0,0,0.3)', 0.2 * u);
    g.fillStyle = shade(p.color, -0.1);
    roundRect(g, q.x - 0.36 * u, q.y - 1.25 * u, 0.72 * u, 1.25 * u, 0.3 * u);
    g.fill();
    g.fillStyle = INK;
    g.fillRect(q.x - 0.36 * u, q.y - 0.55 * u, 0.72 * u, 0.13 * u); // fajín
    disc(g, q.x, q.y - 1.5 * u, 0.33 * u, '#e8b98a');
    disc(g, q.x, q.y - 1.62 * u, 0.56 * u, '#2a2530', 0.14 * u); // cachorro (sombrero)
    g.fillStyle = '#2a2530';
    roundRect(g, q.x - 0.32 * u, q.y - 2.02 * u, 0.64 * u, 0.42 * u, 0.12 * u);
    g.fill();
    g.strokeStyle = shade(p.color, -0.1);
    g.lineWidth = 0.2 * u;
    g.lineCap = 'round';
    const bx = q.x + (0.75 + swing * 0.3) * u;
    const by = q.y - (0.75 + swing * 0.5) * u;
    g.beginPath();
    g.moveTo(q.x + 0.3 * u, q.y - 1.05 * u);
    g.lineTo(bx, by);
    g.stroke();
    this.ballAt(g, bx, by, 0.3 * u, p.color, this.loca, 0);
  }

  drawCross(g, p) {
    const q = this.proj(p.cross.x, 0, p.cross.z);
    const r = 0.75 * q.s;
    const ready = this.phase === 'roll' && p.ammo.length && p.cd <= 0;
    g.globalAlpha = p.ammo.length ? (ready ? 1 : 0.6) : 0.2;
    g.strokeStyle = p.color;
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(q.x, q.y, r, r * 0.55, 0, 0, TAU);
    g.moveTo(q.x - r * 1.3, q.y);
    g.lineTo(q.x - r * 0.5, q.y);
    g.moveTo(q.x + r * 0.5, q.y);
    g.lineTo(q.x + r * 1.3, q.y);
    g.stroke();
    label(g, p.name, q.x, q.y + r * 0.55 + 16, 13, p.color, 'center', 800);
    g.globalAlpha = 1;
  }

  ballAt(g, x, y, R, color, kind, spin) {
    const grad = g.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.3, color);
    grad.addColorStop(1, shade(color, -0.45));
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, R, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(18,15,38,0.6)';
    g.lineWidth = Math.max(1, R * 0.12);
    g.beginPath();
    g.ellipse(x, y, R * Math.abs(Math.cos(spin)), R, 0.5, 0, TAU);
    g.stroke();
    if (kind) {
      g.font = `${Math.round(R * 1.15)}px system-ui`;
      g.textAlign = 'center';
      g.fillText(LOCAS[kind].icon, x, y + R * 0.4);
    }
  }

  drawBall(g, b, t) {
    const s = this.proj(b.x, 0, b.z);
    const q = this.proj(b.x, b.y + b.r, b.z);
    const R = b.r * q.s;
    disc(g, s.x, s.y, R * 1.05, 'rgba(0,0,0,0.3)', R * 0.45);
    if (b.mingue) {
      if (this.twist === 'cangrejo') {
        g.font = `${Math.round(0.85 * q.s)}px system-ui`;
        g.textAlign = 'center';
        g.fillText('🦀', q.x, s.y + 0.18 * q.s + Math.sin(t * 16) * 2);
      }
      const y = q.y - (this.twist === 'cangrejo' ? 0.35 * q.s : 0);
      disc(g, q.x, y, R * 1.15, '#ffe45c');
      disc(g, q.x - R * 0.3, y - R * 0.35, R * 0.35, '#fffbe0');
      return;
    }
    b.spin += Math.hypot(b.vx, b.vz) * 0.03;
    this.ballAt(g, q.x, q.y, R, b.color, b.kind, b.spin);
    if (b === this.active) {
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(q.x, q.y, R + 4 + Math.sin(t * 10) * 2, 0, TAU);
      g.stroke();
    }
  }

  drawItem(g, it, t) {
    const q = this.proj(it.x, 0, it.z);
    if (it.kind === 'gofio') {
      disc(g, q.x, q.y, it.r * q.s, '#c9a15a', it.r * q.s * 0.5);
      disc(g, q.x, q.y - 2, it.r * q.s * 0.8, '#e2c283', it.r * q.s * 0.38);
      return;
    }
    if (it.kind === 'roca') {
      const u = 1 - it.fuse / 1.1;
      disc(g, q.x, q.y, 1.4 * u * q.s, 'rgba(120,10,10,0.45)', 0.7 * u * q.s);
      const r = this.proj(it.x, (1 - u) * 16, it.z);
      disc(g, r.x, r.y, 0.45 * r.s, '#ff7a1a');
      disc(g, r.x, r.y, 0.32 * r.s, '#4a2020');
      return;
    }
    disc(g, q.x, q.y, 0.5 * q.s, 'rgba(0,0,0,0.25)', 0.2 * q.s);
    const size = it.kind === 'papas' ? 1.35 : 0.95;
    const blink = it.kind === 'bomba' ? 1 + 0.25 * Math.sin(t * 40) : 1;
    g.font = `${Math.round(size * blink * q.s)}px system-ui`;
    g.textAlign = 'center';
    g.fillText(ITEMS[it.kind].icon, q.x, q.y + 0.12 * q.s);
  }

  drawDrop(g, d) {
    const u = 1 - d.t / FLIGHT;
    const s = this.proj(d.x, 0, d.z);
    disc(g, s.x, s.y, 0.5 * u * s.s, 'rgba(0,0,0,0.35)', 0.25 * u * s.s);
    const q = this.proj(d.from.x + (d.x - d.from.x) * u, 0.3 + Math.sin(u * Math.PI) * 3, d.from.z + (d.z - d.from.z) * u);
    g.save();
    g.translate(q.x, q.y);
    g.rotate(u * 7);
    g.font = `${Math.round(q.s)}px system-ui`;
    g.textAlign = 'center';
    g.fillText(ITEMS[d.kind].icon, 0, q.s * 0.35);
    g.restore();
  }

  drawAnimal(g, p, t) {
    const q = this.proj(p.x, 0, p.z);
    const size = p.kind === 'cabra' ? 1.7 : 2.6;
    disc(g, q.x, q.y, p.r * q.s, 'rgba(0,0,0,0.3)', p.r * q.s * 0.35);
    g.save();
    g.translate(q.x, q.y - Math.abs(Math.sin(t * 14)) * 0.2 * q.s);
    if (p.vx > 0) g.scale(-1, 1); // los emojis de animales miran a la izquierda
    g.font = `${Math.round(size * q.s)}px system-ui`;
    g.textAlign = 'center';
    g.fillText(p.kind === 'cabra' ? '🐐' : '🦎', 0, 0.2 * q.s);
    g.restore();
  }

  drawReveal(g) {
    const m = this.proj(this.mingue.x, 0.1, this.mingue.z);
    this.reveal.forEach((r, i) => {
      if (!r.shown) return;
      const q = this.proj(r.b.x, 0.1, r.b.z);
      g.strokeStyle = r.b.color;
      g.lineWidth = 4;
      g.setLineDash([10, 6]);
      g.beginPath();
      g.moveTo(m.x, m.y);
      g.lineTo(q.x, q.y);
      g.stroke();
      g.setLineDash([]);
      label(g, `${i + 1}ª`, q.x, q.y - 0.8 * q.s, 24, r.b.color);
    });
  }

  // Lupa cenital alrededor del mingue, para ver quién está más cerca.
  drawZoom(g, w, h, t) {
    const R = h * 0.17;
    const cx = w - R - 22;
    const cy = h * 0.32;
    const k = R / 3; // 3 m de radio
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, TAU);
    g.fillStyle = '#e6cf9c';
    g.fill();
    g.clip();
    const at = (o) => [cx + (o.x - this.mingue.x) * k, cy - (o.z - this.mingue.z) * k];
    g.strokeStyle = 'rgba(18,15,38,0.18)';
    g.lineWidth = 2;
    for (const r of [1, 2]) {
      g.beginPath();
      g.arc(cx, cy, r * k, 0, TAU);
      g.stroke();
    }
    for (const it of this.items) {
      const [x, y] = at(it);
      if (it.kind === 'gofio') disc(g, x, y, it.r * k, '#c9a15a');
      else if (it.kind !== 'roca') {
        g.font = `${Math.round(0.9 * k)}px system-ui`;
        g.textAlign = 'center';
        g.fillText(ITEMS[it.kind].icon, x, y + 0.3 * k);
      }
    }
    for (const b of this.bodies) {
      if (b.mingue) continue;
      const [x, y] = at(b);
      this.ballAt(g, x, y, b.r * k, b.color, b.kind, 0);
    }
    disc(g, cx, cy, 0.2 * k * (1.1 + 0.1 * Math.sin(t * 5)), '#ffe45c');
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 8;
    g.beginPath();
    g.arc(cx, cy, R, 0, TAU);
    g.stroke();
    g.strokeStyle = '#ffc312';
    g.lineWidth = 3;
    g.stroke();
    label(g, 'MINGUE', cx, cy + R + 24, 17, '#ffc312');
  }

  drawHud(g, w, h) {
    const left = (p) => this.queue.filter((q) => q.p === p).length + (this.thrower === p && this.phase === 'aim' ? 1 : 0);
    drawScores(g, w, this.players, (p) => ({ value: p.points, icon: p === this.thrower ? '🎯' : p.isBot ? '🤖' : '', active: p === this.thrower }));
    label(g, `Ronda ${this.round}/${ROUNDS} · ${TWISTS[this.twist].name}`, 24, 100, 20, '#ffc312', 'left', 800);
    if (this.thrower) {
      // Munición de cada saboteador y bolas que quedan.
      this.players.forEach((p, i) => {
        const y = h * 0.2 + i * 46;
        disc(g, 40, y - 8, 11, p.color);
        g.font = '26px system-ui';
        g.textAlign = 'left';
        g.fillStyle = '#fff';
        g.fillText(p === this.thrower ? '🎯' : p.ammo.map((a) => ITEMS[a].icon).join('') || '—', 62, y);
        g.font = '700 13px system-ui';
        g.fillText(`${left(p)} por tirar`, 170, y - 2);
      });
    }
    if (this.wind) label(g, `VIENTO ${this.wind > 0 ? '➡' : '⬅'}`, w / 2, 96, 26, '#fff');
    if (this.phase === 'aim' && !this.banner) {
      if (this.phaseT < 8) label(g, String(Math.ceil(this.phaseT)), w / 2, h * 0.3, 60, '#ff4757');
    } else if (this.phase === 'roll') label(g, '¡LOS DEMÁS: TIRADLE DE TODO!', w / 2, h - 26, 24, '#fff');
    if (this.phase === 'aim') this.drawSteps(g, w, h);
    if (this.phase === 'intro' && this.round === 1) this.drawHowTo(g, w, h);
    drawBanner(g, w, h, this.banner);
    if (this.phase === 'results') drawPodium(g, w, h, '🏆 ¡SE ACABARON LAS BOLAS! 🏆', this.ranking(), (p) => `${p.points} pts · ${p.sabotages} sabotajes · ${fmtDist(p.best)}`);
  }
}

function fmtDist(d) {
  if (!Number.isFinite(d)) return '—';
  return d < 1 ? `${Math.round(d * 100)} cm` : `${d.toFixed(1).replace('.', ',')} m`;
}
