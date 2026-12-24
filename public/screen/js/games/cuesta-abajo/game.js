// CUESTA ABAJO — carrera de carritos del súper calle abajo.
//
// Mecánicas:
// - El carrito acelera solo (es cuesta abajo). Chocar te deja casi parado.
// - Volante: girar el móvil. Bordillo/acera = frenas. Fachada = rozas y frenas.
// - DERRAPE (mantener): giras mucho más cerrado; si lo sueltas tras derrapar un
//   rato sales con un CHISPAZO (acelerón).
// - PETARDO: turbo. Se cargan pasando ROZANDO obstáculos sin tocarlos
//   (3 roces = 1 petardo, máximo 3). Arriesgar compensa.
// - OBJETO: las bolsas sorpresa dan sandía (se lanza y persigue al de delante),
//   aceite (se deja detrás), petardo (turbo gratis) o paraguas (te salva de un golpe).
//   El que va último recibe mejores objetos.
// - Rampas: saltas por encima de lo que venga detrás.
// - Las cajas se rompen al chocar: el que va primero abre camino a los demás.
import { SEG, ROAD_HALF, WALL, TRACK_LEN, buildTrack } from './track.js';
import { Renderer } from './render.js';

const STEP = 1 / 60;
export const MAX_V = 40;
const LAT_MAX = 14;
export const CART_HW = 0.7;
const CART_HD = 1.0;
const GRAV = 25;
const ITEM_NAMES = { sandia: 'Sandía', aceite: 'Aceite', petardo: 'Petardo', paraguas: 'Paraguas' };
const CRASH_WORDS = ['¡CATAPUM!', '¡PATAPLAF!', '¡AY MI MADRE!', '¡CRASH!', '¡ZASCA!'];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

export default class CuestaAbajo {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.track = buildTrack((Math.random() * 1e9) | 0);
    this.obstacles = this.track.obstacles;
    const n = ctx.participants.length;
    const grid = n === 1 ? [0] : n === 2 ? [-2.5, 2.5] : n === 3 ? [-4, 0, 4] : [-5.25, -1.75, 1.75, 5.25];
    this.racers = ctx.participants.map((p, i) => ({
      ...p,
      x: grid[i],
      z: 0,
      zPrev: 0,
      v: 0,
      vx: 0,
      y: 0,
      vy: 0,
      steer: 0,
      driftHeld: false,
      driftCharge: 0,
      turbo: 1,
      boostT: 0,
      boostMul: 1,
      stunT: 0,
      invulnT: 0,
      shieldT: 0,
      item: null,
      rollT: 0,
      finished: false,
      finishTime: 0,
      place: 0,
      spin: 0,
      shake: 0,
      popups: [],
      stats: { near: 0, crashes: 0, hits: 0, jumps: 0 },
      ai: { t: 0, targetX: grid[i] },
      skill: p.isBot ? rand(0.935, 0.97) : 1,
      keyboard: false,
      wasOffroad: false,
      scrapeT: 0,
      camX: grid[i],
    }));
    this.melons = [];
    this.oils = [];
    this.particles = [];
    this.feed = [];
    this.t = 0;
    this.raceT = 0;
    this.acc = 0;
    this.calib = 1;
    this.phase = 'countdown';
    this.phaseT = 3.6;
    this.lastTick = 4;
    this.finishOrder = [];
    this.firstFinishT = null;
    this.endT = null;
    this.banner = null;
    this.hudSent = new Map();
    this.hudTimer = 0;
    this.renderer = new Renderer(this);
  }

  // ------------------------------------------------------------------ flujo
  start() {
    this.audio.music('race');
    this.syncUi();
  }

  destroy() {
    this.audio.stopMusic();
    this.audio.stopWind();
  }

  humans() {
    return this.racers.filter((r) => !r.isBot);
  }

  syncUi() {
    for (const r of this.humans()) this.sendUi(r);
  }

  sendUi(r) {
    if (this.phase === 'results') {
      const t = r.finished ? fmtTime(r.finishTime) : 'sin llegar';
      this.ctx.ui(r.id, {
        layout: 'results',
        place: r.place,
        title: r.place === 1 ? '¡Rey de la cuesta! 🏆' : r.place === 2 ? '¡Por los pelos!' : r.place === 3 ? 'Podio, que no es poco' : 'Al menos llegaste…',
        text: `${t} · ${r.stats.near} roces · ${r.stats.crashes} choques · ${r.stats.hits} sandiazos`,
      });
    } else {
      this.ctx.ui(r.id, { layout: 'wheel', key: 'race', calib: this.calib });
    }
  }

  ranking() {
    return [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.z - a.z;
    });
  }

  // --------------------------------------------------------------- entradas
  input(id, data) {
    const r = this.racers.find((q) => q.id === id);
    if (!r) return;
    if ('s' in data) r.steer = clamp(Number(data.s) || 0, -1, 1);
    if (data.b === 'drift') this.setDrift(r, !!data.down);
    else if (data.b === 'turbo' && data.down !== false) this.useTurbo(r);
    else if (data.b === 'item' && data.down !== false) this.useItem(r);
  }

  // Teclado para probar sin móvil: ← → (o A D) volante, Shift derrape,
  // espacio petardo, E objeto. Controla al jugador 1.
  key(e, down) {
    const r = this.racers[0];
    if (!r) return;
    this.keys = this.keys || {};
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(k)) {
      this.keys[k] = down;
      r.steer = (this.keys.ArrowRight || this.keys.d ? 1 : 0) - (this.keys.ArrowLeft || this.keys.a ? 1 : 0);
      r.keyboard = true;
    } else if (k === 'Shift') {
      this.setDrift(r, down);
      r.keyboard = true;
    } else if (k === ' ' && down && !e.repeat) {
      this.useTurbo(r);
      r.keyboard = true;
    } else if (k === 'e' && down && !e.repeat) {
      this.useItem(r);
      r.keyboard = true;
    }
  }

  playersChanged() {}

  setDrift(r, down) {
    if (r.driftHeld === down) return;
    r.driftHeld = down;
    if (down) {
      r.driftCharge = 0;
      return;
    }
    const level = r.driftCharge > 1.7 ? 2 : r.driftCharge > 0.8 ? 1 : 0;
    r.driftCharge = 0;
    if (level && this.phase === 'race' && r.stunT <= 0) {
      this.boost(r, level === 2 ? 1.0 : 0.55, level === 2 ? 1.32 : 1.2, false);
      this.popup(r, level === 2 ? '¡SUPERCHISPAZO!' : '¡CHISPAZO!', level === 2 ? '#ff5fa2' : '#ffc312');
      this.audio.whoosh();
    }
  }

  useTurbo(r) {
    if (this.phase !== 'race' || r.finished || r.stunT > 0 || r.turbo < 1) return;
    r.turbo -= 1;
    this.boost(r, 1.8, 1.45, true);
    this.popup(r, '¡PETARDO!', '#ff4757');
  }

  boost(r, time, mul, loud) {
    r.boostT = Math.max(r.boostT, time);
    r.boostMul = Math.max(mul, r.boostT > time ? r.boostMul : 1);
    if (loud) {
      this.audio.petardo();
      this.ctx.vibrate(r.id, 80);
      for (let i = 0; i < 18; i++) this.spawn({ x: r.x + rand(-0.3, 0.3), y: 0.4, z: r.z - 1.2, vx: rand(-2, 2), vy: rand(1, 4), vz: r.v * 0.5, life: 0.5, color: i % 2 ? '#ffc312' : '#ff7a45', size: 0.18 });
    }
  }

  useItem(r) {
    if (this.phase !== 'race' || r.finished || !r.item || r.stunT > 0) return;
    const it = r.item;
    r.item = null;
    switch (it) {
      case 'sandia':
        this.melons.push({ x: r.x, z: r.z + 2.2, v: r.v + 24, owner: r, life: 4.5, rot: 0, target: this.racerAhead(r) });
        this.audio.pop();
        this.popup(r, '¡SANDÍA VA!', '#2ed573');
        break;
      case 'aceite':
        this.oils.push({ x: r.x, z: r.z - 4, r: 1.9, life: 22, owner: r, grace: 1.5 });
        this.audio.splat();
        this.popup(r, '¡ACEITE DETRÁS!', '#c9a227');
        break;
      case 'petardo':
        this.boost(r, 2.2, 1.5, true);
        this.popup(r, '¡PETARDAZO!', '#ff4757');
        break;
      case 'paraguas':
        r.shieldT = 10;
        this.audio.boing();
        this.popup(r, '☂️ ¡PARAGUAS!', '#7fd8ff');
        break;
    }
  }

  racerAhead(r) {
    let best = null;
    for (const q of this.racers) {
      if (q === r || q.finished) continue;
      const d = q.z - r.z;
      if (d > 0 && (!best || d < best.z - r.z)) best = q;
    }
    return best;
  }

  rollItem(r) {
    const rank = this.ranking().indexOf(r);
    const n = this.racers.length;
    const pos = n > 1 ? rank / (n - 1) : 0.5; // 0 = primero, 1 = último
    const weights = {
      sandia: 0.2 + 0.25 * pos,
      aceite: 0.45 - 0.35 * pos,
      petardo: 0.05 + 0.45 * pos,
      paraguas: 0.3 - 0.1 * pos,
    };
    let roll = Math.random() * Object.values(weights).reduce((a, b) => a + b, 0);
    for (const [k, w] of Object.entries(weights)) {
      roll -= w;
      if (roll <= 0) return k;
    }
    return 'sandia';
  }

  // ------------------------------------------------------------- simulación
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
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }
    // Viento según la velocidad del humano más rápido.
    const hs = this.humans();
    const top = (hs.length ? hs : this.racers).reduce((m, r) => Math.max(m, r.v), 0);
    if (this.phase !== 'results') this.audio.setWind(top / MAX_V);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.sendHud();
    }
  }

  tick(dt) {
    this.t += dt;
    this.updateParticles(dt);
    if (this.phase === 'countdown') {
      this.phaseT -= dt;
      const n = Math.ceil(this.phaseT);
      if (n < this.lastTick && n >= 1 && n <= 3) {
        this.lastTick = n;
        this.audio.tick();
        this.banner = { text: String(n), t: 0.9, big: true };
      }
      if (this.phaseT <= 0) {
        this.phase = 'race';
        this.audio.go();
        this.banner = { text: '¡YA!', t: 0.9, big: true, color: '#2ed573' };
        for (const r of this.humans()) this.ctx.vibrate(r.id, 120);
      }
      return;
    }
    if (this.phase === 'results') return;

    this.raceT += dt;
    this.leaderZ = Math.max(...this.racers.filter((r) => !r.finished).map((r) => r.z), 0);
    for (const r of this.racers) {
      const auto = !r.keyboard && (r.isBot || r.finished || !this.ctx.isConnected(r.id));
      if (auto) this.think(r, dt);
      this.physics(r, dt);
    }
    this.racerCollisions();
    this.updateMelons(dt);
    this.updateOils(dt);
    for (const o of this.obstacles) {
      if (o.pickup && !o.alive) {
        o.respawnT -= dt;
        if (o.respawnT <= 0) o.alive = true;
      }
    }
    this.checkEnd(dt);
  }

  obsZ(o, t = this.raceT) {
    return o.speed ? o.z + o.speed * t : o.z;
  }

  obsX(o, t = this.raceT) {
    return o.amp ? o.x + o.amp * Math.sin(o.phase + o.freq * t) : o.x;
  }

  segAt(z) {
    const s = this.track.segs;
    return s[clamp(Math.floor(z / SEG), 0, s.length - 1)];
  }

  physics(r, dt) {
    r.zPrev = r.z;
    r.stunT = Math.max(0, r.stunT - dt);
    r.invulnT = Math.max(0, r.invulnT - dt);
    r.shieldT = Math.max(0, r.shieldT - dt);
    r.boostT = Math.max(0, r.boostT - dt);
    r.scrapeT = Math.max(0, r.scrapeT - dt);
    if (r.rollT > 0) {
      r.rollT -= dt;
      if (r.rollT <= 0) {
        r.item = this.rollItem(r);
        if (!r.isBot) this.audio.item();
        this.popup(r, `¡${ITEM_NAMES[r.item].toUpperCase()}!`, '#c0b6ff');
      }
    }

    const seg = this.segAt(r.z);
    let target = MAX_V * r.skill;
    if (!r.finished) target *= 1 + clamp((this.leaderZ - r.z) / 1100, 0, 0.1); // ayuda al que va detrás
    const offroad = Math.abs(r.x) > ROAD_HALF - 0.15;
    if (offroad) target *= 0.6;
    if (r.driftHeld && r.stunT <= 0) target *= 0.94;
    if (r.boostT > 0) target *= r.boostMul;
    if (r.stunT > 0) target *= 0.4;
    if (r.finished) target *= 0.6;
    if (r.v < target) r.v = Math.min(target, r.v + (7 + (target - r.v) * 0.55) * dt);
    else r.v = Math.max(target, r.v - (offroad ? 22 : 12) * dt);

    const steer = r.stunT > 0 ? 0 : r.steer;
    const vFrac = clamp(r.v / MAX_V, 0, 1.6);
    const drifting = r.driftHeld && r.stunT <= 0;
    const lat = steer * LAT_MAX * (drifting ? 1.6 : 1) * (0.35 + 0.65 * Math.min(1, vFrac));
    const resp = r.y > 0.05 ? 2.5 : drifting ? 6 : 10;
    r.vx += (lat - r.vx) * Math.min(1, resp * dt);
    r.x += r.vx * dt - seg.curve * vFrac * vFrac * 3.2 * dt; // la curva te empuja hacia fuera
    r.z += r.v * dt;

    if (drifting && Math.abs(r.steer) > 0.25 && r.y <= 0.05 && r.v > 15) {
      const before = r.driftCharge;
      r.driftCharge += dt * (0.5 + Math.abs(r.steer));
      if ((before < 0.8 && r.driftCharge >= 0.8) || (before < 1.7 && r.driftCharge >= 1.7)) this.ctx.vibrate(r.id, 20);
      if (Math.random() < 0.7) {
        const lvl = r.driftCharge > 1.7 ? '#ff5fa2' : r.driftCharge > 0.8 ? '#ffc312' : '#ffffff';
        for (const side of [-0.6, 0.6]) this.spawn({ x: r.x + side, y: 0.1, z: r.z - 0.9, vx: rand(-2, 2) - r.steer * 2, vy: rand(1, 3), vz: r.v * 0.85, life: 0.25, color: lvl, size: 0.09 });
      }
    }

    // Salto.
    if (r.y > 0 || r.vy > 0) {
      r.vy -= GRAV * dt;
      r.y += r.vy * dt;
      if (r.y <= 0) {
        r.y = 0;
        if (r.vy < -5) {
          this.ctx.vibrate(r.id, 40);
          for (let i = 0; i < 8; i++) this.spawn({ x: r.x + rand(-0.8, 0.8), y: 0.1, z: r.z, vx: rand(-2, 2), vy: rand(0.5, 2), vz: r.v * 0.6, life: 0.4, color: '#d8cfc0', size: 0.25 });
        }
        r.vy = 0;
      }
    }

    // Fachadas.
    const lim = WALL - 0.9;
    if (Math.abs(r.x) > lim) {
      r.x = Math.sign(r.x) * lim;
      r.vx = -Math.sign(r.x) * 3;
      r.v = Math.max(0, r.v - 30 * dt);
      if (r.scrapeT <= 0) {
        r.scrapeT = 0.25;
        this.ctx.vibrate(r.id, 30);
        this.audio.noise({ dur: 0.15, vol: 0.15, type: 'highpass', freq: 3000 });
      }
      for (let i = 0; i < 2; i++) this.spawn({ x: r.x + Math.sign(r.x) * 0.7, y: rand(0.2, 0.8), z: r.z, vx: -Math.sign(r.x) * rand(1, 3), vy: rand(1, 3), vz: r.v * 0.8, life: 0.3, color: '#ffe08a', size: 0.08 });
    }
    if (offroad && !r.wasOffroad && r.v > 10) this.ctx.vibrate(r.id, 35);
    r.wasOffroad = offroad;

    this.checkObstacles(r);
    if (!r.finished && r.z >= TRACK_LEN) this.finishRacer(r);
    r.spin = r.stunT > 0 ? r.spin + dt * 13 : 0;
  }

  checkObstacles(r) {
    const z0 = r.zPrev - CART_HD;
    const z1 = r.z + CART_HD;
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      const oz = this.obsZ(o);
      if (oz + o.hd < z0 - 4 || oz - o.hd > z1 + 4) continue;
      const ox = this.obsX(o);
      const dx = Math.abs(r.x - ox);
      const zHit = oz + o.hd >= z0 && oz - o.hd <= z1;
      const xHit = dx < o.hw + CART_HW;
      if (o.pickup) {
        if (zHit && xHit) this.pickup(r, o);
        continue;
      }
      if (o.ramp) {
        if (zHit && xHit && r.y <= 0.05 && r.stunT <= 0) {
          r.vy = 7.2 + r.v * 0.04;
          r.y = 0.02;
          r.stats.jumps++;
          this.audio.boing();
          this.popup(r, '¡HOP!', '#ffc312');
        }
        continue;
      }
      if (zHit && xHit) {
        if (r.y > o.h * 0.85 || r.invulnT > 0) continue;
        this.hit(r, o);
        continue;
      }
      // Rozando: ha pasado el obstáculo en este paso sin tocarlo.
      if (r.zPrev < oz && r.z >= oz && r.stunT <= 0 && r.y < o.h && !r.finished) {
        const gap = dx - (o.hw + CART_HW);
        if (gap >= 0 && gap < 0.95) this.nearMiss(r);
      }
    }
  }

  pickup(r, o) {
    o.alive = false;
    o.respawnT = 2.5;
    for (let i = 0; i < 12; i++) this.spawn({ x: o.x, y: 1, z: o.z, vx: rand(-3, 3), vy: rand(1, 4), vz: rand(-2, 2), life: 0.5, color: ['#ff4757', '#ffc312', '#2ed573', '#3e8bff'][i % 4], size: 0.15 });
    if (r.item || r.rollT > 0) return;
    r.rollT = 1.1;
    this.audio.pop();
    this.ctx.vibrate(r.id, 15);
  }

  hit(r, o) {
    if (r.shieldT > 0) {
      r.shieldT = 0;
      r.invulnT = 0.8;
      if (o.breakable) this.smash(o);
      this.audio.boing();
      this.popup(r, '¡SALVADO POR EL PARAGUAS!', '#7fd8ff');
      return;
    }
    if (o.soft) {
      r.v *= 0.72;
      r.invulnT = 0.3;
      this.smash(o);
      this.ctx.vibrate(r.id, 40);
      this.popup(r, '¡CONO!', '#ff7a45');
      return;
    }
    this.crash(r, CRASH_WORDS[Math.floor(Math.random() * CRASH_WORDS.length)]);
    if (o.breakable) this.smash(o);
  }

  crash(r, word, speedKeep = 0.28) {
    r.v *= speedKeep;
    r.stunT = 0.85;
    r.invulnT = 1.8;
    r.driftHeld = false;
    r.stats.crashes++;
    r.shake = 1;
    this.audio.crash();
    this.ctx.vibrate(r.id, [140, 60, 180]);
    this.popup(r, word, '#ff4757', 1.3);
    for (let i = 0; i < 14; i++) this.spawn({ x: r.x + rand(-0.6, 0.6), y: rand(0.3, 1.2), z: r.z + 0.8, vx: rand(-4, 4), vy: rand(2, 6), vz: r.v * 0.5 + rand(-2, 2), life: 0.7, color: i % 3 ? '#cfd8e3' : r.color, size: 0.14 });
  }

  smash(o) {
    o.alive = false;
    this.audio.smash();
    const z = this.obsZ(o);
    const x = this.obsX(o);
    const colors = o.kind === 'crate' ? ['#c8873a', '#a86a26', '#ff9f1a', '#ffb347'] : o.kind === 'cone' ? ['#ff7a1a', '#ffffff'] : ['#cfd8e3', '#8a96a3'];
    for (let i = 0; i < 18; i++) this.spawn({ x: x + rand(-0.6, 0.6), y: rand(0.2, 1), z, vx: rand(-5, 5), vy: rand(2, 7), vz: rand(8, 20), life: 0.9, color: colors[i % colors.length], size: o.kind === 'crate' && i % 2 ? 0.2 : 0.14 });
  }

  nearMiss(r) {
    const before = Math.floor(r.turbo);
    r.turbo = Math.min(3, r.turbo + 0.34);
    r.stats.near++;
    this.audio.whoosh();
    this.ctx.vibrate(r.id, 25);
    if (Math.floor(r.turbo) > before) this.popup(r, '¡PETARDO LISTO! 🧨', '#ff4757');
    else this.popup(r, '¡ROZANDO!', '#7fd8ff', 0.7);
  }

  racerCollisions() {
    const rs = this.racers;
    for (let i = 0; i < rs.length; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i];
        const b = rs[j];
        if (a.invulnT > 0 || b.invulnT > 0 || Math.abs(a.y - b.y) > 0.8) continue;
        const dz = b.z - a.z;
        const dx = b.x - a.x;
        if (Math.abs(dz) > 2.0 || Math.abs(dx) > 1.4) continue;
        const s = Math.sign(dx) || 1;
        const overlap = 1.4 - Math.abs(dx);
        a.x -= (s * overlap) / 2;
        b.x += (s * overlap) / 2;
        a.vx -= s * 6;
        b.vx += s * 6;
        if (Math.abs(dz) > 1.1) (dz > 0 ? a : b).v *= 0.94;
        const key = `${a.id}|${b.id}`;
        this.bumpT = this.bumpT || {};
        if ((this.bumpT[key] || 0) < this.t) {
          this.bumpT[key] = this.t + 0.35;
          this.audio.bump(0.6);
          this.ctx.vibrate(a.id, 30);
          this.ctx.vibrate(b.id, 30);
          for (let k = 0; k < 6; k++) this.spawn({ x: (a.x + b.x) / 2, y: 0.7, z: (a.z + b.z) / 2, vx: rand(-3, 3), vy: rand(1, 4), vz: a.v * 0.8, life: 0.3, color: '#ffe08a', size: 0.08 });
        }
      }
    }
  }

  updateMelons(dt) {
    for (const m of this.melons) {
      m.life -= dt;
      m.z += m.v * dt;
      m.rot += dt * 14;
      const t = m.target;
      if (t && !t.finished) {
        const d = t.z - m.z;
        if (d > 0 && d < 140) m.x += clamp(t.x - m.x, -1, 1) * 9 * dt;
      }
      for (const r of this.racers) {
        if (r === m.owner || m.life <= 0 || r.y > 1.2) continue;
        if (Math.abs(r.z - m.z) < 1.6 && Math.abs(r.x - m.x) < 1.3) {
          m.life = 0;
          this.splatAt(m.x, m.z);
          if (r.invulnT > 0) continue;
          if (r.shieldT > 0) {
            r.shieldT = 0;
            r.invulnT = 0.8;
            this.popup(r, '¡EL PARAGUAS PARA LA SANDÍA!', '#7fd8ff');
            continue;
          }
          m.owner.stats.hits++;
          this.crash(r, '¡SANDIAZO!', 0.35);
          this.popup(m.owner, `¡LE DISTE A ${r.name.toUpperCase()}!`, '#2ed573');
          this.say(`🍉 ${m.owner.name} le estampa una sandía a ${r.name}`);
        }
      }
      if (m.life > 0) {
        for (const o of this.obstacles) {
          if (!o.alive || o.pickup || o.ramp) continue;
          const oz = this.obsZ(o);
          if (Math.abs(oz - m.z) > o.hd + 0.6) continue;
          if (Math.abs(this.obsX(o) - m.x) < o.hw + 0.45) {
            m.life = 0;
            this.splatAt(m.x, m.z);
            if (o.breakable) this.smash(o);
            break;
          }
        }
      }
      if (Math.abs(m.x) > WALL) m.life = 0;
    }
    this.melons = this.melons.filter((m) => m.life > 0);
  }

  splatAt(x, z) {
    this.audio.splat();
    for (let i = 0; i < 20; i++) this.spawn({ x: x + rand(-0.4, 0.4), y: 0.5, z, vx: rand(-4, 4), vy: rand(1, 5), vz: rand(-3, 6), life: 0.8, color: i % 4 === 0 ? '#2e7d32' : i % 4 === 1 ? '#111' : '#ff3b5c', size: 0.12 });
  }

  updateOils(dt) {
    for (const oil of this.oils) {
      oil.life -= dt;
      oil.grace -= dt;
      for (const r of this.racers) {
        if ((r === oil.owner && oil.grace > 0) || r.y > 0.2 || r.invulnT > 0 || r.stunT > 0) continue;
        if (Math.abs(r.z - oil.z) < 1.3 && Math.abs(r.x - oil.x) < oil.r) {
          if (r.shieldT > 0) {
            r.shieldT = 0;
            r.invulnT = 0.8;
            this.popup(r, '¡PARAGUAS ANTIDESLIZANTE!', '#7fd8ff');
            continue;
          }
          r.v *= 0.55;
          r.stunT = 0.7;
          r.invulnT = 1.0;
          r.stats.crashes++;
          this.audio.splat();
          this.ctx.vibrate(r.id, [60, 40, 60, 40, 60]);
          this.popup(r, '¡RESBALÓN!', '#c9a227');
          if (oil.owner !== r) this.say(`🛢️ ${r.name} pisa el aceite de ${oil.owner.name}`);
        }
      }
    }
    this.oils = this.oils.filter((o) => o.life > 0);
  }

  finishRacer(r) {
    r.finished = true;
    r.finishTime = this.raceT;
    r.place = this.finishOrder.length + 1;
    r.driftHeld = false;
    this.finishOrder.push(r);
    this.ctx.vibrate(r.id, [80, 60, 80, 60, 250]);
    this.popup(r, r.place === 1 ? '¡GANADOR! 🏆' : `¡META! ${r.place}º`, '#ffc312', 3);
    this.say(`🏁 ${r.name} llega ${r.place}º (${fmtTime(r.finishTime)})`);
    if (r.place === 1) {
      this.firstFinishT = this.raceT;
      this.audio.fanfare();
    } else this.audio.win();
  }

  checkEnd(dt) {
    if (this.endT != null) {
      this.endT -= dt;
      if (this.endT <= 0) this.endRace();
      return;
    }
    const humans = this.humans();
    const allDone = this.racers.every((r) => r.finished);
    const humansDone = humans.length > 0 && humans.every((r) => r.finished);
    const timeout = this.firstFinishT != null && this.raceT - this.firstFinishT > 25;
    if (allDone || humansDone) this.endT = 3;
    else if (timeout) this.endT = 0.1;
  }

  endRace() {
    this.phase = 'results';
    this.finished = true;
    const rank = this.ranking();
    rank.forEach((r, i) => (r.place = i + 1));
    this.audio.stopWind();
    this.audio.fanfare();
    this.syncUi();
  }

  // ---------------------------------------------------------------------- IA
  think(r, dt) {
    const ai = r.ai;
    ai.t -= dt;
    if (ai.t <= 0) {
      ai.t = r.isBot ? rand(0.1, 0.22) : 0.08;
      const look = 22 + r.v * 0.9;
      const near = [];
      for (const o of this.obstacles) {
        if (!o.alive) continue;
        const d = this.obsZ(o) - r.z;
        if (d > 0.5 && d < look) near.push({ o, d });
      }
      let best = r.x;
      let bestCost = Infinity;
      for (let cx = -6; cx <= 6.01; cx += 1) {
        let cost = Math.abs(cx - r.x) * 0.12 + (Math.abs(cx) > 5.9 ? 0.6 : 0);
        for (const { o, d } of near) {
          const tReach = d / Math.max(8, r.v - (o.speed || 0));
          const ox = o.amp ? this.obsX(o, this.raceT + tReach) : o.x;
          if (Math.abs(cx - ox) > o.hw + CART_HW + 0.55) continue;
          const w = 1 - d / look;
          if (o.pickup) cost -= r.item || r.rollT > 0 ? 0 : 2.5 * w;
          else if (o.ramp) cost -= 1.2 * w;
          else cost += (o.soft ? 6 : 20) * w + 4;
        }
        for (const oil of this.oils) {
          const d = oil.z - r.z;
          if (d > 0 && d < look && Math.abs(cx - oil.x) < oil.r + 0.8) cost += 12 * (1 - d / look) + 3;
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = cx;
        }
      }
      ai.targetX = best + (r.isBot ? rand(-0.35, 0.35) : 0);
      // Decisiones.
      if (!r.finished && this.phase === 'race') {
        if (r.turbo >= 1 && bestCost < 1 && Math.random() < 0.3) this.useTurbo(r);
        if (r.item) {
          const ahead = this.racerAhead(r);
          const behind = this.racers.some((q) => q !== r && r.z - q.z > 0 && r.z - q.z < 25);
          const use =
            (r.item === 'sandia' && ahead && ahead.z - r.z < 70) ||
            (r.item === 'aceite' && (behind || Math.random() < 0.05)) ||
            (r.item === 'petardo' && bestCost < 1) ||
            r.item === 'paraguas';
          if (use && Math.random() < 0.5) this.useItem(r);
        }
      }
    }
    r.steer = clamp((ai.targetX - r.x) * 0.5 - r.vx * 0.04, -1, 1);
    if (r.driftHeld) this.setDrift(r, false);
  }

  // ------------------------------------------------------------ partículas
  spawn(q) {
    if (this.particles.length > 700) return;
    q.max = q.life;
    this.particles.push(q);
  }

  updateParticles(dt) {
    for (const q of this.particles) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      q.vy -= 14 * dt;
      if (q.y < 0) {
        q.y = 0;
        q.vy *= -0.35;
        q.vx *= 0.7;
      }
      q.life -= dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
  }

  popup(r, text, color, t = 1.1) {
    r.popups.push({ text, color, t, t0: t });
    if (r.popups.length > 3) r.popups.shift();
  }

  say(text) {
    this.feed.push({ text, t: 4 });
    if (this.feed.length > 4) this.feed.shift();
  }

  sendHud() {
    const rank = this.ranking();
    for (const r of this.humans()) {
      const status = r.finished
        ? `¡META! ${r.place}º`
        : this.phase === 'countdown'
          ? '¡Coge el móvil como un volante!'
          : r.stunT > 0
            ? '💥 ¡CHOQUE!'
            : r.boostT > 0
              ? '🔥 ¡TURBO!'
              : r.shieldT > 0
                ? '☂️ Protegido'
                : r.driftHeld
                  ? r.driftCharge > 1.7
                    ? '✨✨ ¡Suelta!'
                    : r.driftCharge > 0.8
                      ? '✨ Derrapando…'
                      : 'Derrapando…'
                  : '';
      const data = { pos: rank.indexOf(r) + 1, of: this.racers.length, item: r.item, rolling: r.rollT > 0, turbo: Math.round(r.turbo * 100) / 100, status };
      const json = JSON.stringify(data);
      if (this.hudSent.get(r.id) === json) continue;
      this.hudSent.set(r.id, json);
      this.ctx.hud(r.id, data);
    }
  }

  render(g, w, h) {
    this.renderer.render(g, w, h);
  }
}

export function fmtTime(s) {
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, '0')}`;
}
