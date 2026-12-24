// CABRAS A TOPE — carrera de cabras con vaqueros sobre el mar de nubes.
//
// - Antes de correr cada uno elige jinete, cabra y sombrero en su móvil.
// - Volante: girar el móvil. La cabra galopa sola y con turbo va a dos patas.
// - SALTAR: recto = backflip; girando a la izquierda = kickflip (la cabra rota
//   debajo del jinete); a la derecha = 360 con las patas abiertas y el jinete en
//   el aire. Otra pulsación en el aire encadena un 360 mientras se mantenga: si
//   aterrizas así, te la pegas. Los trucos llenan ESTILO y, al llenarse, turbo.
// - LAZO: vuela recto por tu carril, así que hay que ponerse justo detrás. Si
//   atrapa, lo echa para atrás y te lanza; quien lo esquiva se lleva el turbo.
//   Sin nadie delante, el lazo gira y protege de los lazos ajenos.
import { clamp, rand, pick, drawPodium } from '../common.js';
import { HALF, buildTrack } from './track.js';
import { GOATS, HATS, LISTS, RIDERS } from './looks.js';

const STEP = 1 / 60;
export const MAX_V = 37;
const GRAV = 23;
const JUMP_V = 10.4;
const LAT = 15;
const LASSO_RANGE = 48;
const LASSO_V = 58; // m/s más rápido que quien lo tira
const LASSO_W = 1.15; // medio ancho que atrapa
const PICK_T = 30; // segundos para elegir
const FALL_T = 1.1; // caer cuesta ×1,5 y chocar ×1,2 respecto a la primera versión
const CRASH_T = 1.12;
const LASSO_CD = 3.2;
export const FLIP_T = 0.62;
const CRASH = ['¡ÑOS!', '¡QUÉ JARTADA!', '¡AGÜITA!', '¡BEEEEE!', '¡FUERTE JINCÁ!'];

// Lo último que eligió cada uno, para no repetirlo en la revancha.
const memory = new Map();

export default class Cabras {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.track = buildTrack((Math.random() * 1e9) | 0);
    const n = ctx.participants.length;
    this.racers = ctx.participants.map((p, i) => ({
      ...p,
      s: 12,
      x: n === 1 ? 0 : -5.4 + (10.8 * i) / (n - 1),
      y: 0,
      v: 0,
      vx: 0,
      vy: 0,
      air: false,
      steer: 0,
      jumpHeld: false,
      trick: null, // { kind: 'backflip' | 'kickflip' | 'patas', t, dir }
      airTricks: [],
      style: 0,
      boostT: 0,
      stunT: 0,
      invulnT: 0,
      fallT: 0,
      shieldT: 0,
      lasso: null, // { target, t, dur, pull }
      lassoCd: 1.5,
      dragged: 0,
      gallop: rand(0, 6),
      shake: 0,
      finished: false,
      finishTime: 0,
      place: 0,
      popups: [],
      stats: { tricks: 0, lassos: 0, dodges: 0, crashes: 0 },
      skill: p.isBot ? rand(0.95, 0.985) : 1,
      ai: { t: 0, x: 0, jumpAt: 0 },
      keyboard: false,
      ready: p.isBot,
      look: memory.get(p.id) || { rider: (i + (p.isBot ? 1 : 0)) % RIDERS.length, goat: (i * 3 + Math.floor(rand(0, 3))) % GOATS.length, hat: 0 },
      hatId: null, // se decide al empezar si es «al azar»
    }));
    this.particles = [];
    this.feed = [];
    this.time = 0;
    this.raceT = 0;
    this.acc = 0;
    this.phase = 'pick';
    this.phaseT = this.humans().length ? PICK_T : 10;
    this.lastTick = 4;
    this.places = 0;
    this.firstT = null;
    this.endT = null;
    this.hudT = 0;
    this.hudSent = new Map();
    this.bumpT = {};
    this.renderer = null;
  }

  start() {
    this.audio.music('menu');
    this.syncUi();
  }

  destroy() {
    this.audio.stopMusic();
    this.audio.stopWind();
    this.destroyed = true;
    this.renderer?.dispose();
  }

  // -------------------------------------------------------- elegir personaje
  pick(r, k, d) {
    const list = LISTS[k];
    if (!list || r.ready) return;
    r.look = { ...r.look, [k]: (r.look[k] + (d < 0 ? -1 : 1) + list.length) % list.length };
    this.audio.move();
  }

  pickRandom(r) {
    if (r.ready) return;
    r.look = { rider: Math.floor(rand(0, RIDERS.length)), goat: Math.floor(rand(0, GOATS.length)), hat: 1 + Math.floor(rand(0, HATS.length - 1)) };
    this.audio.select();
  }

  setReady(r, on) {
    if (r.ready === on) return;
    r.ready = on;
    if (on) {
      this.audio.bleat();
      this.ctx.vibrate(r.id, 40);
    }
  }

  tickPick(dt) {
    this.phaseT -= dt;
    // Los desconectados no hacen esperar a nadie.
    const choosing = this.racers.filter((r) => (r.keyboard || (!r.isBot && this.ctx.isConnected(r.id))) && !r.ready);
    const someone = this.racers.some((r) => r.keyboard || !r.isBot);
    if (someone && !choosing.length) this.phaseT = Math.min(this.phaseT, 0.9);
    if (this.phaseT > 0) return;
    for (const r of this.racers) {
      r.ready = true;
      if (!r.isBot) memory.set(r.id, r.look);
      r.hatId = r.look.hat ? HATS[r.look.hat].id : pick(HATS.slice(1)).id;
    }
    this.phase = 'countdown';
    this.phaseT = 4.6;
    this.audio.music('race');
    this.syncUi();
  }

  humans() {
    return this.racers.filter((r) => !r.isBot);
  }

  ranking() {
    return [...this.racers].sort((a, b) => (a.finished && b.finished ? a.place - b.place : b.finished - a.finished || b.s - a.s));
  }

  syncUi() {
    for (const r of this.humans()) {
      if (this.phase === 'results') {
        const title = ['¡La cabra más loca de la isla! 🏆', '¡A un cuerno de ganar!', 'Podio con olor a cabra', 'La cabra tira al monte…'][r.place - 1];
        this.ctx.ui(r.id, { layout: 'results', place: r.place, title, text: `${r.stats.tricks} trucos · ${r.stats.lassos} lazos · ${r.stats.crashes} jartadas` });
      } else if (this.phase === 'pick') this.ctx.ui(r.id, { layout: 'custom', name: 'cabras', key: 'elegir' });
      // Se recentra otra vez al dar la salida: al elegir, el móvil está en vertical.
      else this.ctx.ui(r.id, { layout: 'wheel', key: 'cabras', mode: 'cabras', calib: this.phase === 'race' ? 'ya' : 'listos' });
    }
  }

  // ----------------------------------------------------------------- entradas
  input(id, d) {
    const r = this.racers.find((q) => q.id === id);
    if (!r || !d) return;
    if (this.phase === 'pick') {
      if (d.b === 'pick') this.pick(r, String(d.k), Number(d.d) || 1);
      else if (d.b === 'random') this.pickRandom(r);
      else if (d.b === 'ready') this.setReady(r, !r.ready);
      return;
    }
    if ('s' in d) r.steer = clamp(Number(d.s) || 0, -1, 1);
    if (d.b === 'jump') this.setJump(r, d.down !== false);
    else if (d.b === 'lasso' && d.down !== false) this.throwLasso(r);
  }

  // Teclado (jugador 1): ← → gira, espacio salta, E lazo.
  key(e, down) {
    const r = this.racers[0];
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    this.keys = this.keys || {};
    if (this.phase === 'pick') {
      if (!down || e.repeat) return;
      const move = { ArrowLeft: ['goat', -1], ArrowRight: ['goat', 1], a: ['goat', -1], d: ['goat', 1], ArrowUp: ['rider', -1], ArrowDown: ['rider', 1], w: ['rider', -1], s: ['rider', 1], e: ['hat', 1] }[k];
      if (!move && k !== ' ' && k !== 'Enter') return;
      e.preventDefault?.();
      if (!r.keyboard && r.isBot) r.ready = false;
      r.keyboard = true;
      if (move) this.pick(r, ...move);
      else this.setReady(r, true);
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(k)) {
      this.keys[k] = down;
      r.steer = (this.keys.ArrowRight || this.keys.d ? 1 : 0) - (this.keys.ArrowLeft || this.keys.a ? 1 : 0);
    } else if (k === ' ') {
      e.preventDefault?.();
      if (!e.repeat) this.setJump(r, down);
    } else if (k === 'e' && down && !e.repeat) this.throwLasso(r);
    else return;
    r.keyboard = true;
  }

  playersChanged() {}

  setJump(r, down) {
    if (r.jumpHeld === down) return;
    r.jumpHeld = down;
    if (!down || this.phase !== 'race' || r.stunT > 0 || r.fallT > 0 || r.dragged > 0) return;
    if (!r.air) {
      this.launch(r, JUMP_V);
      this.startFlip(r);
      this.audio.boing();
    } else if (!r.trick) {
      if (!r.airTricks.length) this.startFlip(r);
      else {
        r.trick = { kind: 'patas', t: 0, dir: 1, hold: true };
        this.audio.bleat();
      }
    }
  }

  launch(r, v) {
    r.air = true;
    r.vy = v;
    r.y = Math.max(r.y, 0.02);
    r.airTricks = [];
    r.trick = null;
  }

  startFlip(r) {
    const kind = r.steer < -0.35 ? 'kickflip' : r.steer > 0.35 ? 'patas' : 'backflip';
    r.trick = { kind, t: 0, dir: kind === 'patas' ? -1 : 1 };
    this.audio.whoosh();
    if (kind === 'patas') this.audio.bleat();
  }

  trickDone(r) {
    const k = r.trick.kind;
    r.airTricks.push(k);
    r.trick = null;
    this.popup(r, k === 'backflip' ? '¡BACKFLIP!' : k === 'kickflip' ? '¡KICKFLIP!' : '¡360 DESPATARRADA!', k === 'backflip' ? '#ffc312' : k === 'kickflip' ? '#5ff5ff' : '#ff6bd6');
    this.ctx.vibrate(r.id, 25);
  }

  land(r) {
    r.air = false;
    r.y = 0;
    r.vy = 0;
    if (r.trick) {
      const early = r.trick.hold || r.trick.t < FLIP_T * 0.8;
      if (early) {
        r.trick = null;
        r.airTricks = [];
        return this.crash(r, r.steer ? pick(CRASH) : '¡DE MORROS!');
      }
      this.trickDone(r);
    }
    const n = r.airTricks.length;
    if (n) {
      r.stats.tricks += n;
      r.style += 0.22 * n * (n > 1 ? 1.35 : 1);
      this.boost(r, 0.35 + n * 0.15);
      if (n > 1) this.popup(r, `¡COMBO ×${n}!`, '#ffffff');
      this.audio.item();
    }
    r.airTricks = [];
    if (r.style >= 1) {
      r.style = 0;
      this.boost(r, 2.4);
      this.popup(r, '🔥 ¡¡A TOPE!! 🔥', '#ff4757', 1.6);
      this.audio.petardo();
      this.ctx.vibrate(r.id, [40, 30, 40, 30, 120]);
    }
    for (let i = 0; i < 10; i++) this.spawn(r.s, r.x + rand(-1, 1), 0.1, rand(-6, 2) + r.v * 0.5, rand(-3, 3), rand(1, 4), '#ffe3b8', 0.5, 0.4);
  }

  boost(r, t) {
    r.boostT = Math.max(r.boostT, t);
  }

  throwLasso(r) {
    if (this.phase !== 'race' || r.finished || r.lassoCd > 0 || r.lasso || r.stunT > 0 || r.fallT > 0 || r.dragged > 0) return;
    r.lassoCd = LASSO_CD;
    this.audio.whoosh();
    const ahead = this.racers.filter((q) => q !== r && !q.finished && q.s - r.s > 1.5 && q.s - r.s < LASSO_RANGE);
    if (!ahead.length) {
      r.shieldT = 1.2;
      this.popup(r, 'LAZO DEFENSIVO', '#ffe08a', 0.8);
      return;
    }
    // Vuela recto por el carril: solo amenaza a quien tenga justo delante.
    const threat = new Set(ahead.filter((q) => Math.abs(q.x - r.x) < LASSO_W + 0.35 && q.fallT <= 0));
    r.lasso = { s: r.s + 1.5, x: r.x, v: Math.max(r.v, 20) + LASSO_V, threat, seen: new Set(), pull: 0, target: null };
    for (const q of threat) {
      this.popup(q, '⚠️ ¡LAZO! ¡SALTA!', '#ff4757', 0.6);
      this.ctx.vibrate(q.id, [40, 30, 40]);
    }
  }

  /** A quién le daría el lazo si se tirase ya: el más cercano del mismo carril. */
  lassoTarget(r) {
    let best = null;
    for (const q of this.racers) {
      const d = q.s - r.s;
      if (q === r || q.finished || q.fallT > 0 || d < 1.5 || d > LASSO_RANGE || Math.abs(q.x - r.x) > LASSO_W) continue;
      if (!best || d < best.s - r.s) best = q;
    }
    return best;
  }

  /** Segundos hasta que me alcance un lazo, o Infinity. */
  lassoComing(r) {
    let t = Infinity;
    for (const q of this.racers) {
      const l = q.lasso;
      if (l && !l.pull && l.threat.has(r) && !l.seen.has(r)) t = Math.min(t, (r.s - l.s) / Math.max(1, l.v - r.v));
    }
    return t;
  }

  updateLasso(r, dt) {
    const l = r.lasso;
    if (!l) return;
    if (l.pull) {
      l.pull -= dt;
      if (l.pull <= 0) r.lasso = null;
      return;
    }
    l.s += l.v * dt;
    for (const q of this.racers) {
      if (q === r || l.seen.has(q) || q.s > l.s || q.s < r.s) continue;
      l.seen.add(q);
      if (q.finished || q.fallT > 0 || q.dragged > 0) continue;
      const inLane = Math.abs(q.x - l.x) < LASSO_W;
      if (inLane && q.y <= 0.9 && q.invulnT <= 0 && q.shieldT <= 0) return this.caught(r, q);
      // Esquivar saltando, apartándose o con otro lazo da turbo. Que el otro
      // apuntase mal no cuenta como esquivar.
      if (!(inLane || l.threat.has(q)) || q.invulnT > 0) continue;
      l.dodged = true;
      this.boost(q, 1.4);
      q.style += 0.15;
      q.stats.dodges++;
      this.audio.dash(1);
      this.ctx.vibrate(q.id, [30, 20, 60]);
      this.popup(q, q.shieldT > 0 ? '¡LAZO CONTRA LAZO! +TURBO' : '¡ESQUIVADO! +TURBO', '#2ed573', 1.2);
    }
    if (l.s - r.s < LASSO_RANGE) return;
    this.popup(r, l.dodged ? '¡SE TE ESCAPÓ!' : 'PONTE JUSTO DETRÁS', '#c9c4e8', 0.9);
    r.lasso = null;
  }

  /** ¡Atrapado! Él para atrás y yo para delante. */
  caught(r, q) {
    const l = r.lasso;
    l.target = q;
    l.pull = 0.75;
    q.dragged = 0.75;
    q.trick = null;
    q.air = false;
    q.y = 0;
    this.boost(r, 1.3);
    r.stats.lassos++;
    this.audio.boing();
    this.audio.bleat();
    this.ctx.vibrate(q.id, [150, 50, 150]);
    this.ctx.vibrate(r.id, 60);
    this.popup(q, `¡TE ENLAZÓ ${r.name.toUpperCase()}!`, r.color, 1.4);
    this.popup(r, `¡PA’TRÁS, ${q.name.toUpperCase()}!`, '#2ed573', 1.4);
    this.say(`🪢 ${r.name} enlaza a ${q.name} y lo echa pa’trás`);
  }

  // --------------------------------------------------------------- simulación
  update(dt) {
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    for (const r of this.racers) {
      for (const p of r.popups) p.t -= dt;
      r.popups = r.popups.filter((p) => p.t > 0);
      r.shake = Math.max(0, r.shake - dt * 2.5);
    }
    for (const f of this.feed) f.t -= dt;
    this.feed = this.feed.filter((f) => f.t > 0);
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
    if (this.phase === 'race') this.audio.setWind(Math.max(...(this.humans().length ? this.humans() : this.racers).map((r) => r.v)) / MAX_V);
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.sendHud();
    }
  }

  tick(dt) {
    this.time += dt;
    for (const q of this.particles) {
      q.s += q.vs * dt;
      q.x += q.vx * dt;
      q.vy -= 14 * dt;
      q.y = Math.max(0, q.y + q.vy * dt);
      q.life -= dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    if (this.phase === 'pick') return this.tickPick(dt);
    if (this.phase === 'countdown') {
      this.phaseT -= dt;
      const n = Math.ceil(this.phaseT);
      if (n < this.lastTick && n >= 1) {
        this.lastTick = n;
        this.audio.tick();
        this.banner = { text: String(n), t: 0.9 };
      }
      if (this.phaseT <= 0) {
        this.phase = 'race';
        this.audio.go();
        this.audio.bleat();
        this.banner = { text: '¡ARRE!', t: 1, color: '#2ed573' };
        for (const r of this.racers) r.jumpHeld = false;
        this.syncUi();
      }
      return;
    }
    if (this.phase === 'results') return;
    this.raceT += dt;
    this.lead = Math.max(0, ...this.racers.filter((r) => !r.finished).map((r) => r.s));
    for (const r of this.racers) {
      if (!r.keyboard && (r.isBot || r.finished || !this.ctx.isConnected(r.id))) this.think(r, dt);
      this.physics(r, dt);
      this.updateLasso(r, dt);
    }
    this.collisions();
    for (const o of this.track.obstacles) if (!o.alive && (o.back -= dt) <= 0) o.alive = true;
    this.checkEnd(dt);
  }

  physics(r, dt) {
    for (const k of ['stunT', 'invulnT', 'shieldT', 'boostT', 'lassoCd']) r[k] = Math.max(0, r[k] - dt);
    if (r.fallT > 0) {
      r.fallT -= dt;
      r.y -= 26 * dt;
      if (r.fallT <= 0) {
        // Reaparece en el borde del hueco, ya saltándolo: ni regala metros ni
        // obliga a repetir carrera.
        r.s = r.gap.from - 4;
        r.x *= 0.6;
        r.vx = 0;
        r.v = 32;
        r.y = 0;
        this.launch(r, JUMP_V);
        r.invulnT = 1.6;
        this.audio.boing();
      }
      return;
    }
    const f = this.track.frame(r.s);
    if (r.dragged > 0) {
      r.dragged -= dt;
      r.v = -17;
      r.s = Math.max(5, r.s + r.v * dt);
      if (this.track.gapAt(r.s)) r.s = this.track.gapAt(r.s).from - 1; // no lo soltamos en el vacío
      if (Math.random() < 0.6) this.spawn(r.s + 1, r.x + rand(-1, 1), 0.1, 8, rand(-2, 2), rand(1, 4), '#ffd9a0', 0.5, 0.5);
      if (r.dragged <= 0) {
        r.v = 13;
        r.invulnT = 1.8;
      }
      return;
    }
    let target = MAX_V * r.skill * (1 - f.steep * 0.12);
    if (!r.finished) target *= 1 + clamp((this.lead - r.s) / 900, 0, 0.12); // ayuda al rezagado
    if (r.boostT > 0) target *= 1.42;
    if (r.stunT > 0) target *= 0.35;
    if (r.finished) target *= 0.6;
    r.v += r.v < target ? Math.min(target - r.v, (9 + (target - r.v) * 0.7) * dt) : Math.max(target - r.v, -14 * dt);

    const vf = clamp(r.v / MAX_V, 0, 1.5);
    const lat = r.stunT > 0 ? 0 : r.steer * LAT * (0.35 + 0.65 * Math.min(1, vf));
    r.vx += (lat - r.vx) * Math.min(1, (r.air ? 3 : 10) * dt);
    r.x += (r.vx - f.curve * r.v * r.v * 0.16) * dt;
    const s0 = r.s;
    r.s += r.v * dt;
    r.gallop += r.v * dt * 0.42;

    // Barandas: rebotan y frenan un poco.
    const lim = HALF - 0.8;
    if (Math.abs(r.x) > lim) {
      r.x = Math.sign(r.x) * lim;
      if (Math.abs(r.vx) > 5) this.audio.bump(0.4);
      r.vx = -Math.sign(r.x) * 4;
      r.v *= 1 - 0.9 * dt;
      this.spawn(r.s, r.x, 0.8, r.v * 0.8, -Math.sign(r.x) * rand(2, 5), rand(1, 4), '#fff2a8', 0.25, 0.3);
    }
    if (r.trick) {
      r.trick.t += dt;
      if (r.trick.hold) {
        r.style += dt * 0.55;
        if (!r.jumpHeld && r.trick.t > 0.18) this.trickDone(r);
      } else if (r.trick.t >= FLIP_T) this.trickDone(r);
    }
    if (r.air) {
      r.vy -= GRAV * dt;
      r.y += r.vy * dt;
      if (r.y <= 0 && !this.track.gapAt(r.s)) this.land(r);
    }
    const gap = this.track.gapAt(r.s);
    if (gap && r.y <= 0) {
      r.gap = gap;
      r.fallT = FALL_T;
      r.air = true;
      r.trick = null;
      r.lasso = null;
      r.stats.crashes++;
      this.audio.bleat();
      this.audio.whoosh();
      this.ctx.vibrate(r.id, [200, 60, 200]);
      this.popup(r, '¡AL MAR DE NUBES!', '#9be3ff', 1.3);
      return;
    }
    // Polvo del galope.
    if (!r.air && Math.random() < vf * 0.35) this.spawn(r.s - 1, r.x + rand(-0.5, 0.5), 0.1, r.v * 0.4, rand(-1, 1), rand(1, 2.5), '#ffcf9a', 0.45, 0.4);
    if (r.boostT > 0) this.spawn(r.s - 1.2, r.x + rand(-0.7, 0.7), rand(0.4, 1.6) + r.y, r.v * 0.55, rand(-1, 1), rand(0, 2), pick(['#ff4757', '#ffc312', '#ff6bd6', '#5ff5ff', '#2ed573']), 0.5, 0.26);
    this.obstacles(r, s0);
    if (!r.finished && r.s >= this.track.finish) this.finish(r);
  }

  obX(o, t = this.raceT) {
    return o.amp ? o.amp * Math.sin(o.phase + o.freq * t) : o.x;
  }

  obstacles(r, s0) {
    for (const o of this.track.obstacles) {
      if (o.s < s0 - 6) continue;
      if (o.s > r.s + 6) break;
      if (!o.alive) continue;
      if (o.s + o.hd < s0 - 0.9 || o.s - o.hd > r.s + 0.9 || Math.abs(this.obX(o) - r.x) > o.hw + 0.65) continue;
      if (o.kind === 'hat') {
        if (Math.abs(r.y + 1 - (o.y ?? 1.2)) > 2) continue;
        o.alive = false;
        o.back = 4;
        r.style += 0.09;
        this.audio.tone({ freq: 700 + r.style * 700, dur: 0.09, type: 'triangle', vol: 0.18 });
        for (let i = 0; i < 6; i++) this.spawn(o.s, o.x, (o.y ?? 1.2), r.v * 0.8, rand(-4, 4), rand(1, 5), '#ffe45c', 0.4, 0.3);
      } else if (o.kind === 'boost') {
        if (r.air) continue;
        if (r.boostT < 0.5) this.audio.dash(1);
        this.boost(r, 1.1);
      } else if (o.kind === 'ramp') {
        if (r.air || r.stunT > 0) continue;
        this.launch(r, 15.5);
        this.audio.boing();
        this.popup(r, '¡VUELA! Pulsa SALTAR', '#ffc312', 0.9);
        if (r.jumpHeld) this.startFlip(r);
      } else if (r.y < o.h * 0.8 && r.invulnT <= 0 && !r.finished) {
        this.crash(r, pick(CRASH));
        o.alive = false;
        o.back = 3;
        const c = { fence: '#ffb35c', cactus: '#3ddc84', rock: '#8a7fa8', bush: '#d9a441' }[o.kind];
        for (let i = 0; i < 20; i++) this.spawn(o.s, r.x + rand(-1, 1), rand(0.3, 1.6), rand(6, 26), rand(-8, 8), rand(2, 9), c, 0.9, 0.5);
      }
    }
  }

  crash(r, word) {
    r.v = Math.max(4, r.v * 0.3);
    r.stunT = CRASH_T;
    r.invulnT = 1.9;
    r.shake = 1;
    r.trick = null;
    r.stats.crashes++;
    this.audio.crash();
    this.audio.bleat();
    this.ctx.vibrate(r.id, [140, 60, 180]);
    this.popup(r, word, '#ff4757', 1.2);
  }

  collisions() {
    const rs = this.racers;
    for (let i = 0; i < rs.length; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i];
        const b = rs[j];
        const dx = b.x - a.x;
        if (Math.abs(b.s - a.s) > 2.4 || Math.abs(dx) > 1.6 || Math.abs(a.y - b.y) > 1.2 || a.fallT > 0 || b.fallT > 0 || a.dragged > 0 || b.dragged > 0) continue;
        const sg = Math.sign(dx) || (i % 2 ? 1 : -1);
        const o = (1.6 - Math.abs(dx)) / 2;
        a.x -= sg * o;
        b.x += sg * o;
        a.vx -= sg * 7;
        b.vx += sg * 7;
        const key = `${i}${j}`;
        if ((this.bumpT[key] || 0) > this.time) continue;
        this.bumpT[key] = this.time + 0.4;
        this.audio.bump(0.8);
        this.ctx.vibrate(a.id, 30);
        this.ctx.vibrate(b.id, 30);
      }
    }
  }

  finish(r) {
    r.finished = true;
    r.finishTime = this.raceT;
    r.place = ++this.places;
    this.popup(r, r.place === 1 ? '¡GANADOR! 🏆' : `¡META! ${r.place}º`, '#ffc312', 3);
    this.say(`🏁 ${r.name} llega ${r.place}º`);
    this.ctx.vibrate(r.id, [80, 60, 80, 60, 250]);
    if (r.place === 1) {
      this.firstT = this.raceT;
      this.audio.fanfare();
    } else this.audio.win();
    for (let i = 0; i < 60; i++) this.spawn(r.s + rand(0, 14), rand(-HALF, HALF), rand(3, 9), rand(5, 25), rand(-4, 4), rand(0, 6), pick(['#ff4757', '#ffc312', '#2ed573', '#3e8bff', '#ff6bd6']), 1.8, 0.5);
  }

  checkEnd(dt) {
    if (this.endT != null) {
      this.endT -= dt;
      if (this.endT > 0) return;
      this.phase = 'results';
      this.finished = true;
      this.ranking().forEach((r, i) => (r.place = i + 1));
      this.audio.stopWind();
      this.audio.fanfare();
      this.syncUi();
      return;
    }
    const hs = this.humans();
    if (this.racers.every((r) => r.finished) || (hs.length && hs.every((r) => r.finished))) this.endT = 3;
    else if (this.firstT != null && this.raceT - this.firstT > 22) this.endT = 0.1;
  }

  // ------------------------------------------------------------------------ IA
  think(r, dt) {
    const ai = r.ai;
    ai.t -= dt;
    ai.release = (ai.release ?? 0) - dt;
    if (r.jumpHeld && ai.release <= 0) this.setJump(r, false);
    const jump = (hold) => {
      this.setJump(r, true);
      ai.release = hold;
    };
    const near = [];
    for (const o of this.track.obstacles) {
      const d = o.s - r.s;
      if (d < 0.5) continue;
      if (d > 58) break;
      if (o.alive) near.push({ o, d });
    }
    if (ai.t <= 0) {
      ai.t = rand(0.12, 0.24);
      let best = r.x;
      let bestC = Infinity;
      for (let cx = -6.5; cx <= 6.6; cx += 1) {
        let c = Math.abs(cx - r.x) * 0.15;
        for (const { o, d } of near) {
          const ox = this.obX(o, this.raceT + d / Math.max(10, r.v));
          if (Math.abs(cx - ox) > o.hw + 1.2) continue;
          const w = 1 - d / 58;
          if (o.kind === 'hat') c -= 1.2 * w;
          else if (o.kind === 'boost' || o.kind === 'ramp') c -= 2.4 * w;
          else c += (o.kind === 'fence' ? 7 : 18) * w + 2;
        }
        if (c < bestC) {
          bestC = c;
          best = cx;
        }
      }
      ai.x = best + rand(-0.4, 0.4);
      ai.late = rand(-1.5, 3); // a veces salta tarde
      if (!r.finished && r.lassoCd <= 0 && this.phase === 'race') {
        if (this.lassoTarget(r) && Math.random() < 0.13) this.throwLasso(r);
      }
    }
    r.steer = clamp((ai.x - r.x) * 0.5 - r.vx * 0.04, -1, 1);
    if (r.air) {
      // Encadenar solo si da tiempo.
      const left = (r.vy + Math.sqrt(Math.max(0, r.vy * r.vy + 2 * GRAV * r.y))) / GRAV;
      if (!r.trick && !r.jumpHeld && left > (r.airTricks.length ? 0.45 : FLIP_T + 0.05) && Math.random() < 0.12) jump(Math.min(0.5, left - 0.2));
      return;
    }
    const gap = this.track.gaps.find((g) => g.from > r.s && g.from - r.s < 7 + ai.late);
    const wall = near.find(({ o, d }) => d < r.v * 0.2 + 1 + ai.late * 0.6 && ['fence', 'rock', 'bush'].includes(o.kind) && Math.abs(this.obX(o) - r.x) < o.hw + 0.7);
    const incoming = this.lassoComing(r) < 0.25;
    if (gap || wall || (incoming && Math.random() < 0.05) || (!near.some(({ d }) => d < 45) && Math.random() < 0.006)) jump(0.1);
  }

  // ---------------------------------------------------------------- efectos
  spawn(s, x, y, vs, vx, vy, color, life, size) {
    if (this.particles.length < 700) this.particles.push({ s, x, y, vs, vx, vy, color, life, max: life, size });
  }

  popup(r, text, color, t = 1) {
    r.popups.push({ text, color, t, t0: t });
    if (r.popups.length > 3) r.popups.shift();
  }

  say(text) {
    this.feed.push({ text, t: 3.5 });
    if (this.feed.length > 3) this.feed.shift();
  }

  sendHud() {
    const rank = this.ranking();
    for (const r of this.humans()) {
      if (this.phase === 'pick') {
        const [ri, go, ha] = [RIDERS[r.look.rider], GOATS[r.look.goat], HATS[r.look.hat]];
        // «left» cambia cada segundo: así también llega a quien recargue la página.
        this.ctx.hud(r.id, { rider: [ri.icon, ri.name], goat: [go.fur, go.name], hat: [ha.icon, ha.name, ha.color || ''], ready: r.ready, left: Math.max(0, Math.ceil(this.phaseT)) });
        continue;
      }
      const caught = this.lassoComing(r) < Infinity;
      const status = this.phase === 'countdown' ? '¡Coge el móvil como un volante!' : r.finished ? `¡META! ${r.place}º` : caught ? '⚠️ ¡TE LANZAN UN LAZO! ¡SALTA!' : r.dragged > 0 ? '🪢 ¡Te arrastran!' : this.phase === 'race' && r.lassoCd <= 0 && this.lassoTarget(r) ? '🎯 ¡A TIRO! ¡LAZO!' : r.boostT > 0 ? '🔥 ¡A TOPE!' : r.stunT > 0 ? '💥 ¡Beeee!' : '';
      const data = { pos: rank.indexOf(r) + 1, of: rank.length, status, lasso: r.lassoCd <= 0, style: Math.round(Math.min(1, r.style) * 20) / 20 };
      const json = JSON.stringify(data);
      if (this.hudSent.get(r.id) === json) continue;
      this.hudSent.set(r.id, json);
      this.ctx.hud(r.id, data);
    }
  }

  // ------------------------------------------------------------------ dibujo
  render(g, w, h) {
    if (!this.renderer && !this.loading) {
      // El 3D se carga aparte: así la lógica se puede simular en Node.
      this.loading = true;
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
      g.fillStyle = '#2b1055';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Ensillando las cabras… 🐐', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
    if (this.phase === 'results') drawPodium(g, w, h, '🐐 ¡CABRAS A TOPE! 🤠', this.ranking(), (r) => `${r.finished ? fmt(r.finishTime) : 'sin llegar'} · ${r.stats.tricks} trucos · ${r.stats.lassos} 🪢`);
  }
}

function fmt(t) {
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
}
