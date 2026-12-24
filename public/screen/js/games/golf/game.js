// MINIGOLF A TODA LECHE — cuatro bolas a la vez; cuentan los segundos.
//
// - Inclinar apunta en cualquier dirección. Mantener el botón y dar un golpe de
//   muñeca pega; un toque corto es un golpecito.
// - Se puede pegar en marcha, pero el palo tarda en recuperar la fuerza.
// - En la arena hay que sacudir el móvil. En el agua se pierde tiempo.
// - Quien acaba se convierte en gaviota y picotea las bolas de los demás.
import { TAU, clamp, rand, pick, drawPodium } from '../common.js';
import { D, HOLES, R, W, buildCourse, fieldAt, stepBall } from './holes.js';

const STEP = 1 / 180;
const RELOAD = 1.1; // s hasta que el palo vuelve a tener toda la fuerza
const LIMIT = 55; // s máximos por hoyo
const LAST_CALL = 20; // s que quedan cuando entra el primero
const LATE = 5; // castigo por no acabar
const SINK_T = 1.1;
const TAP = 0.1;
const SHOUTS = ['¡TOMA!', '¡QUITA!', '¡ECHA PA’LLÁ!', '¡ÑOS!', '¡FUERTE LEÑAZO!'];

export const fmt = (s) => s.toFixed(1).replace('.', ',');

export default class Golf {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.map((p) => ({
      ...p,
      total: 0,
      times: [],
      aim: 0, // ángulo: 0 = derecha, positivo = hacia abajo
      pull: null,
      tilt: { x: 0, y: 0 },
      stats: { hits: 0, water: 0, pecks: 0, bumps: 0 },
      keyboard: false,
      ai: {},
    }));
    this.hole = -1;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.particles = [];
    this.popups = [];
    this.hudSent = new Map();
    this.hudT = 0;
    this.renderer = null;
  }

  start() {
    this.audio.music('lava');
    this.nextHole();
  }

  destroy() {
    this.audio.stopMusic();
    this.destroyed = true;
    this.renderer?.dispose();
  }

  // ------------------------------------------------------------------ flujo
  nextHole() {
    this.hole++;
    this.course = buildCourse(HOLES[this.hole]);
    this.clock = 0;
    this.worldT = 0;
    this.closing = null;
    this.endIn = null;
    this.placed = 0;
    this.particles = [];
    this.popups = [];
    const n = this.players.length;
    this.players.forEach((p, i) => {
      const s = this.course.start;
      Object.assign(p, {
        x: s.x + (i % 2) * 1.1 - 0.5,
        z: s.z + (n > 2 ? (Math.floor(i / 2) - 0.5) * 1.3 : 0),
        y: 0,
        vx: 0,
        vz: 0,
        vy: 0,
        aim: 0,
        pull: null,
        charge: null,
        state: 'ball',
        inSand: false,
        buried: false,
        dug: false,
        dig: 0,
        hitAt: -9,
        stateT: 0,
        spin: 0,
        bird: null,
        pushedBy: null,
        pushedAt: -9,
        done: false,
        ai: { wait: rand(0.15, 0.6) },
      });
      p.safe = { x: p.x, z: p.z };
    });
    this.phase = 'intro';
    this.phaseT = this.hole === 0 ? 9 : 4.5;
    this.lastTick = 4;
    this.syncUi();
  }

  endHole() {
    const mult = this.hole === HOLES.length - 1 ? 2 : 1;
    for (const p of this.players) {
      if (!p.done) p.times[this.hole] = this.clock + LATE;
      p.times[this.hole] *= mult;
      p.total += p.times[this.hole];
    }
    this.phase = 'score';
    this.phaseT = 5.5;
    this.audio.win();
    this.syncUi();
  }

  ranking() {
    return [...this.players].sort((a, b) => a.total - b.total);
  }

  syncUi() {
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'results') {
        const place = this.ranking().indexOf(p) + 1;
        const title = ['¡El rayo del green! 🏆', '¡Por décimas!', 'Ni fu ni fa', 'Has disfrutado del paisaje'][place - 1];
        this.ctx.ui(p.id, { layout: 'results', place, title, text: `${fmt(p.total)} s · ${p.stats.hits} golpes · ${p.stats.water} chapuzones · ${p.stats.pecks} picotazos` });
      } else this.ctx.ui(p.id, { layout: 'custom', name: 'golf', key: `hoyo${this.hole}`, calib: `hoyo${this.hole}` });
    }
    this.hudSent.clear();
  }

  // --------------------------------------------------------------- entradas
  input(id, d) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !d) return;
    if ('x' in d) {
      p.tilt.x = clamp(Number(d.x) || 0, -1, 1);
      p.tilt.y = clamp(Number(d.y) || 0, -1, 1);
      p.pull = Number.isFinite(d.p) ? clamp(d.p, 0, 1) : null;
      // La flecha apunta siempre hacia donde se inclina, también en marcha.
      if (Math.hypot(p.tilt.x, p.tilt.y) > 0.15) p.aim = Math.atan2(p.tilt.y, p.tilt.x);
    }
    if (d.b === 'hit') {
      if (Number.isFinite(d.a)) p.aim = d.a;
      this.act(p, clamp(Number(d.p) || 0, 0, 1));
    } else if (d.b === 'shake') this.digOut(p, 0.15);
  }

  /** El botón hace lo que toque según el momento. */
  act(p, power) {
    if (this.phase !== 'play') return;
    if (p.state === 'bird') this.peck(p);
    else if (p.buried) this.digOut(p, 0.17);
    else if (p.state === 'ball') this.hit(p, power);
  }

  // Teclado (jugador 1): A/D giran la flecha, espacio carga y pega.
  key(e, down) {
    const p = this.players[0];
    const k = { ArrowLeft: 'a', ArrowRight: 'd', ArrowUp: 'w', ArrowDown: 's' }[e.key] || e.key.toLowerCase();
    this.keys = this.keys || {};
    if ('wasd'.includes(k)) this.keys[k] = down;
    else if (k === ' ') {
      e.preventDefault?.();
      if (e.repeat) return;
      if (p.state === 'ball' && !p.buried) {
        if (down) p.charge = 0;
        else if (p.charge != null) {
          this.act(p, p.charge);
          p.charge = null;
        }
      } else if (down) this.act(p, 0);
    } else return;
    p.keyboard = true;
  }

  playersChanged() {}

  hit(p, power) {
    if (p.y > 0.4 || this.clock - p.hitAt < 0.22) return;
    const v = this.speed(p, power);
    if (!C_HAZ(this.course, p)) p.safe = { x: p.x, z: p.z };
    p.vx = p.vx * 0.12 + Math.cos(p.aim) * v;
    p.vz = p.vz * 0.12 + Math.sin(p.aim) * v;
    p.hitAt = this.clock;
    p.stats.hits++;
    this.audio.clack(0.3 + power);
    if (power > 0.6) this.audio.dash(power);
    this.ctx.vibrate(p.id, 15 + Math.round(power * 40));
    this.burst(p.x, 0.2, p.z, p.inSand ? '#f0cf8a' : '#d8ffb0', 6 + power * 12, 2 + power * 3);
    if (power > 0.9) this.popup(p, '¡LEÑAZO!', p.color, 0.7);
  }

  /** Velocidad de salida: golpear seguido sale flojo. */
  speed(p, power) {
    const ready = 0.3 + 0.7 * clamp((this.clock - p.hitAt) / RELOAD, 0, 1);
    return (4.2 + 20 * power) * ready;
  }

  digOut(p, k) {
    if (this.phase !== 'play' || !p.buried) return;
    p.dig += k;
    this.burst(p.x, 0.2, p.z, '#f0cf8a', 5, 3);
    this.audio.noise({ dur: 0.08, vol: 0.18, type: 'bandpass', freq: 1600 });
    if (p.dig < 1) return;
    p.buried = false;
    p.dug = true;
    p.vy = 4;
    p.y = 0.02;
    p.hitAt = -9;
    this.audio.pop();
    this.ctx.vibrate(p.id, 60);
    this.popup(p, '¡FUERA!', '#ffe45c', 0.8);
  }

  peck(p) {
    const b = p.bird;
    if (!b || b.cd > 0) return;
    b.cd = 1.1;
    b.dive = 0.35;
    this.audio.quack();
    let best = null;
    for (const q of this.players) {
      if (q.state !== 'ball' || q.y > 1) continue;
      const d = Math.hypot(q.x - b.x, q.z - b.z);
      if (d < 1.9 && (!best || d < best.d)) best = { q, d };
    }
    if (!best) return;
    b.cd = 3;
    const { q } = best;
    const sp = Math.hypot(b.vx, b.vz);
    const a = sp > 1 ? Math.atan2(b.vz, b.vx) : rand(0, TAU);
    q.vx = Math.cos(a) * 10;
    q.vz = Math.sin(a) * 10;
    q.vy = 3.5;
    q.y = 0.05;
    q.buried = false;
    q.pushedBy = p;
    q.pushedAt = this.clock;
    p.stats.pecks++;
    this.audio.bump(1);
    this.ctx.vibrate(q.id, [60, 30, 60]);
    this.popup(q, `¡PICOTAZO DE ${p.name.toUpperCase()}!`, p.color);
    this.burst(q.x, 0.6, q.z, '#ffffff', 14, 4);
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
      q.y = Math.max(0, q.y + q.vy * dt);
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.sendHud();
    }
  }

  tick(dt) {
    if (this.phase === 'results') return;
    this.worldT += dt; // los obstáculos se mueven siempre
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
        this.banner = { text: '¡YA!', t: this.time, color: '#2ed573' };
        this.ctx.vibrate('all', 120);
      }
      return;
    }
    if (this.phase === 'score') {
      this.phaseT -= dt;
      if (this.phaseT > 0) return;
      if (this.hole + 1 < HOLES.length) return this.nextHole();
      this.phase = 'results';
      this.finished = true;
      this.audio.fanfare();
      this.syncUi();
      return;
    }
    this.clock += dt;
    for (const p of this.players) {
      if (!p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      else if (p.keyboard) this.keyboardTick(p, dt);
      if (p.state === 'ball') this.moveBall(p, dt);
      else {
        p.stateT -= dt;
        if (p.state === 'bird') this.moveBird(p, dt);
        else if (p.stateT <= 0) {
          if (p.state === 'sink') this.respawn(p);
          else this.becomeBird(p);
        }
      }
    }
    this.ballsCollide();
    // En cuanto entra el primero, cuenta atrás para los demás.
    if (this.closing != null) {
      const before = Math.ceil(this.closing);
      this.closing -= dt;
      if (this.closing < 5 && Math.ceil(this.closing) < before) this.audio.tick();
    }
    const all = this.players.every((p) => p.done);
    if (all && this.endIn == null) this.endIn = 1.4;
    if (this.endIn != null && (this.endIn -= dt) <= 0) {
      this.endIn = null;
      this.endHole();
    } else if (!all && (this.clock > LIMIT || (this.closing != null && this.closing <= 0))) this.endHole();
  }

  keyboardTick(p, dt) {
    const k = this.keys || {};
    const x = (k.d ? 1 : 0) - (k.a ? 1 : 0);
    const y = (k.s ? 1 : 0) - (k.w ? 1 : 0);
    p.tilt = { x, y };
    if (p.state === 'ball') p.aim += x * 2.8 * dt;
    if (p.charge != null) p.charge = Math.min(1, p.charge + dt * 1.3);
  }

  moveBall(p, dt) {
    if (p.buried) return;
    const v = Math.hypot(p.vx, p.vz);
    // Efecto: inclinar mientras rueda la curva un poco.
    if (!p.isBot && p.pull == null && v > 5 && p.y <= 0 && this.clock - p.hitAt > 0.4) {
      const side = (p.tilt.y * p.vx - p.tilt.x * p.vz) / v;
      p.vx += (-p.vz / v) * side * 6.5 * dt;
      p.vz += (p.vx / v) * side * 6.5 * dt;
    }
    p.spin += v * dt;
    const r = stepBall(p, this.course, this.worldT, dt, (kind, f) => this.fx(p, kind, f));
    if (r === 'agua') return this.sink(p);
    if (r === 'hoyo') return this.holed(p);
    if (p.inSand && !p.dug && Math.hypot(p.vx, p.vz) < 0.9 && p.y <= 0) {
      p.buried = true;
      p.dig = 0;
      p.vx = p.vz = 0;
      this.ctx.vibrate(p.id, [40, 40, 40]);
      this.popup(p, '¡ENTERRADA! ¡SACUDE!', '#ffe45c');
    }
  }

  fx(p, kind, f) {
    const x = p.x;
    const z = p.z;
    if (kind === 'muro' || kind === 'bote') {
      if (f > 2) this.audio.clack(f / 26);
      if (f > 12) this.burst(x, 0.3, z, '#ffffff', 6, 3);
    } else if (kind === 'aspa') {
      this.audio.bump(f / 12);
      this.shake = Math.min(0.6, this.shake + f * 0.02);
      if (f > 5) this.popup(p, '¡ASPAZO!', '#fff', 0.7);
    } else if (kind === 'piña') {
      this.audio.boing();
      this.burst(x, 0.5, z, '#ffc312', 10, 4);
    } else if (kind === 'rampa') {
      this.audio.boing();
      this.popup(p, '¡VUELA!', '#5ff5ff', 0.7);
    } else if (kind === 'geiser') {
      this.audio.explode();
      this.shake = 0.7;
      this.popup(p, '¡GÉISER!', '#ff7a1a', 0.8);
    } else if (kind === 'cinta') {
      if (this.time > (p.beltT || 0)) {
        p.beltT = this.time + 0.5;
        this.audio.whoosh();
      }
    } else if (f > 1) {
      this.audio.bump(0.6);
      if (this.time > (p.mobT || 0)) {
        p.mobT = this.time + 1;
        this.popup(p, kind === 'camello' ? '¡EL CAMELLO!' : '¡CANGREJAZO!', '#fff', 0.8);
      }
    }
    if (f > 9) this.ctx.vibrate(p.id, 20);
  }

  sink(p) {
    const hot = this.course.def.theme === 'volcan';
    p.state = 'sink';
    p.stateT = SINK_T;
    p.stats.water++;
    p.charge = null;
    this.audio.splash();
    this.burst(p.x, 0, p.z, hot ? '#ff7a1a' : '#c9f1ff', 26, 5);
    this.ctx.vibrate(p.id, [120, 60, 160]);
    const by = p.pushedBy && this.clock - p.pushedAt < 2 ? p.pushedBy : null;
    this.popup(p, by ? `¡${by.name.toUpperCase()} TE HA TIRADO!` : hot ? '¡BOLA FRITA!' : '¡AL AGUA!', by ? by.color : hot ? '#ff7a1a' : '#7fd8ff', 1.3);
  }

  respawn(p) {
    Object.assign(p, { state: 'ball', x: p.safe.x, z: p.safe.z, y: 1.6, vx: 0, vz: 0, vy: 0, buried: false, dug: true, hitAt: -9, pushedBy: null });
    this.audio.pop();
  }

  holed(p) {
    p.done = true;
    p.times[this.hole] = this.clock;
    p.state = 'in';
    p.stateT = 1.1;
    p.charge = null;
    const h = this.course.hole(this.worldT);
    p.x = h.x;
    p.z = h.z;
    this.placed++;
    this.popup(p, this.placed === 1 ? `¡DENTRO! ${fmt(this.clock)} s ⚡` : `¡DENTRO! ${fmt(this.clock)} s`, p.color, 1.8);
    this.ctx.vibrate(p.id, [60, 40, 60, 40, 200]);
    if (this.placed === 1) {
      this.audio.fanfare();
      this.closing = LAST_CALL;
    } else this.audio.win();
    for (const c of ['#ff4757', '#ffc312', '#2ed573', '#3e8bff', p.color]) this.burst(h.x, 0.2, h.z, c, 9, 6);
  }

  becomeBird(p) {
    if (this.players.every((q) => q.done)) return;
    p.state = 'bird';
    p.bird = { x: p.x, z: p.z, vx: 0, vz: 0, cd: 0.8, dive: 0, face: 1 };
    this.audio.quack();
  }

  moveBird(p, dt) {
    const b = p.bird;
    b.cd = Math.max(0, b.cd - dt);
    b.dive = Math.max(0, b.dive - dt);
    b.vx += (p.tilt.x * 12 - b.vx) * Math.min(1, 5 * dt);
    b.vz += (p.tilt.y * 12 - b.vz) * Math.min(1, 5 * dt);
    b.x = clamp(b.x + b.vx * dt, -W / 2, W / 2);
    b.z = clamp(b.z + b.vz * dt, -D / 2, D / 2);
    if (Math.abs(b.vx) > 1) b.face = Math.sign(b.vx);
  }

  ballsCollide() {
    const bs = this.players;
    for (let i = 0; i < bs.length; i++) {
      for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i];
        const b = bs[j];
        if (a.state !== 'ball' || b.state !== 'ball' || Math.abs(a.y - b.y) > R * 1.6) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= R * 2 || d === 0) continue;
        const nx = dx / d;
        const nz = dz / d;
        const o = (R * 2 - d) / 2;
        a.x -= nx * o;
        a.z -= nz * o;
        b.x += nx * o;
        b.z += nz * o;
        const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (rel >= 0) continue;
        const k = -rel * 0.97;
        const hitter = Math.hypot(a.vx, a.vz) > Math.hypot(b.vx, b.vz) ? a : b;
        a.vx -= k * nx;
        a.vz -= k * nz;
        b.vx += k * nx;
        b.vz += k * nz;
        a.buried = b.buried = false;
        this.audio.clack(k / 14);
        if (k < 4) continue;
        const victim = hitter === a ? b : a;
        victim.pushedBy = hitter;
        victim.pushedAt = this.clock;
        hitter.stats.bumps++;
        this.popup(victim, pick(SHOUTS), hitter.color, 0.8);
        this.ctx.vibrate(victim.id, 45);
        this.burst((a.x + b.x) / 2, 0.4, (a.z + b.z) / 2, '#fff3b0', 10, 4);
      }
    }
  }

  // --------------------------------------------------------------------- IA
  think(p, dt) {
    const ai = p.ai;
    if (p.state === 'bird') {
      const prey = this.players.filter((q) => q.state === 'ball').sort((a, b) => Math.hypot(a.x - p.bird.x, a.z - p.bird.z) - Math.hypot(b.x - p.bird.x, b.z - p.bird.z))[0];
      if (!prey) return void (p.tilt = { x: 0, y: 0 });
      const dx = prey.x - p.bird.x;
      const dz = prey.z - p.bird.z;
      const d = Math.hypot(dx, dz) || 1;
      p.tilt = { x: (dx / d) * 0.62, y: (dz / d) * 0.62 };
      if (d < 1.4 && p.bird.cd <= 0 && Math.random() < dt * 0.9) this.peck(p);
      return;
    }
    if (p.state !== 'ball') return;
    p.tilt = { x: 0, y: 0 };
    if (p.buried) {
      if ((ai.dig = (ai.dig ?? rand(0.3, 0.7)) - dt) <= 0) {
        ai.dig = 0.15;
        this.digOut(p, 0.15);
      }
      return;
    }
    if (Math.hypot(p.vx, p.vz) > 1.6 || p.y > 0) {
      ai.plan = null;
      return;
    }
    if ((ai.wait -= dt) > 0) return;
    // Imagina unos cuantos tiros por paso, para no dar tirones.
    ai.plan = ai.plan || { i: 0, off: rand(0, 1), best: null, cost: Infinity };
    const pl = ai.plan;
    for (let k = 0; k < 2 && pl.i < 96; k++, pl.i++) {
      const a = ((Math.floor(pl.i / 4) + pl.off) / 24) * TAU;
      const pw = [0.18, 0.42, 0.7, 1][pl.i % 4];
      const c = this.imagine(p, a, pw);
      if (c < pl.cost) {
        pl.cost = c;
        pl.best = [a, pw];
      }
    }
    // Afinar alrededor del mejor.
    if (pl.i >= 96 && pl.i < 130 && pl.best) {
      const a = pl.best[0] + rand(-0.13, 0.13);
      const pw = clamp(pl.best[1] + rand(-0.13, 0.13), TAP, 1);
      const c = this.imagine(p, a, pw);
      if (c < pl.cost) {
        pl.cost = c;
        pl.best = [a, pw];
      }
      pl.i++;
    }
    if (pl.i < 130 || !pl.best) return;
    p.aim = pl.best[0] + (rand(-1, 1) + rand(-1, 1)) * 0.055;
    this.hit(p, clamp(pl.best[1] + rand(-0.06, 0.06), 0.05, 1));
    ai.plan = null;
    ai.wait = rand(0.35, 1);
  }

  /** Coste de un tiro: segundos aproximados hasta acabar. */
  imagine(p, a, power) {
    const v = this.speed(p, power);
    const b = { x: p.x, z: p.z, y: p.y, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 0, dug: p.dug };
    let t = 0;
    for (; t < 3.2; t += 1 / 75) {
      const r = stepBall(b, this.course, this.worldT + t, 1 / 75);
      if (r === 'hoyo') return t - 5;
      if (r === 'agua') return 60;
      if (b.y <= 0 && Math.hypot(b.vx, b.vz) < 1.5) break;
    }
    const h = this.course.hole(this.worldT + t);
    const left = this.course.field ? fieldAt(this.course, b.x, b.z) : Math.hypot(b.x - h.x, b.z - h.z);
    return t + left * 0.35 + (b.inSand && !b.dug ? 2.5 : 0);
  }

  // --------------------------------------------------------------- efectos
  burst(x, y, z, color, n, v) {
    for (let i = 0; i < n && this.particles.length < 400; i++) {
      const a = rand(0, TAU);
      const s = rand(0.2, 1) * v;
      const life = rand(0.3, 0.8);
      this.particles.push({ x, y: y + 0.1, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rand(1, 2) * Math.sqrt(v) * 1.3, life, max: life, color, size: rand(0.1, 0.24) });
    }
  }

  popup(p, text, color, t = 1.1) {
    this.popups = this.popups.filter((q) => q.p !== p);
    this.popups.push({ p, x: p.x, z: p.z, text, color, t, t0: t });
  }

  sendHud() {
    for (const p of this.players) {
      if (p.isBot) continue;
      let st = 'espera';
      if (this.phase === 'play') st = p.state === 'ball' ? (p.buried ? 'arena' : 'juega') : p.state === 'bird' ? 'gaviota' : p.state === 'sink' ? 'agua' : 'dentro';
      const data = {
        st,
        dig: Math.round(p.dig * 20) / 20,
        cd: p.state === 'bird' && p.bird.cd > 0 ? 1 : 0,
        hoyo: this.hole + 1,
        time: p.done ? fmt(p.times[this.hole]) : '',
        // Un latido por segundo, para quien recargue la página.
        n: Math.floor(this.time),
      };
      const json = JSON.stringify(data);
      if (this.hudSent.get(p.id) === json) continue;
      this.hudSent.set(p.id, json);
      this.ctx.hud(p.id, data);
    }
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
      g.fillStyle = '#123a2a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Cortando el césped… ⛳', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
    if (this.phase === 'results') drawPodium(g, w, h, '⛳ ¡SE ACABÓ EL GREEN! ⛳', this.ranking(), (p) => `${fmt(p.total)} s · ${p.stats.hits} golpes · ${p.stats.water} 💦`);
  }
}

const C_HAZ = (C, p) => C.hazard(C.at(p.x, p.z));
