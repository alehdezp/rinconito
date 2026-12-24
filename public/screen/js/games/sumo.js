// SUMO RODANTE
// Cada jugador es una bola sobre una plataforma de baldosas en mitad del agua.
// - Inclina el móvil para rodar.
// - Mantén EMBESTIR para cargar (vas más lento) y suelta para salir disparado.
// - La plataforma se desmorona baldosa a baldosa: avisan temblando.
// - Bocata: te pone gordo y pesado unos segundos.
// - Si te caes no te aburres: vuelves como pato y disparas chorros de agua
//   para tirar a los que quedan. Gana la ronda el último en pie; a 3 puntos.
const TAU = Math.PI * 2;
const STEP = 1 / 120;
const RINGS = [
  { r0: 0, r1: 0.3, n: 1 },
  { r0: 0.3, r1: 0.54, n: 9 },
  { r0: 0.54, r1: 0.78, n: 13 },
  { r0: 0.78, r1: 1.0, n: 17 },
];
const BALL_R = 0.085;
const ACCEL = 2.9;
const DRAG = 1.55;
const WIN_POINTS = 3;
const DUCK_R = 1.14;
const SQUASH = 0.8; // perspectiva: el círculo se ve un poco aplastado
const CRACK_TIME = 1.4;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export default class Sumo {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.map((p) => ({
      ...p,
      points: 0,
      input: { x: 0, y: 0 },
      held: false,
      knocks: 0,
      splashes: 0,
    }));
    this.round = 0;
    this.time = 0;
    this.acc = 0;
    this.calib = 0;
    this.particles = [];
    this.popups = [];
    this.jets = [];
    this.shake = 0;
  }

  // ---------------------------------------------------------------- flujo
  start() {
    this.audio.music('sumo');
    this.newRound();
  }

  destroy() {
    this.audio.stopMusic();
  }

  newRound() {
    this.round++;
    this.roundTime = 0;
    this.suddenDeath = false;
    this.crumbleIn = 10;
    this.bocata = null;
    this.bocataIn = rand(6, 9);
    this.jets = [];
    this.tiles = [];
    RINGS.forEach((ring, ri) => {
      const off = ri * 0.37;
      for (let i = 0; i < ring.n; i++) {
        this.tiles.push({ ri, i, a0: off + (i / ring.n) * TAU, a1: off + ((i + 1) / ring.n) * TAU, r0: ring.r0, r1: ring.r1, state: 'ok', t: 0, shade: Math.random() });
      }
    });
    const n = this.players.length;
    this.players.forEach((p, i) => {
      const a = -Math.PI / 2 + (i / n) * TAU + (n === 2 ? Math.PI / 2 : 0);
      Object.assign(p, {
        x: Math.cos(a) * 0.62,
        y: Math.sin(a) * 0.62,
        vx: 0,
        vy: 0,
        look: { x: -Math.cos(a), y: -Math.sin(a) },
        state: 'ball',
        fallT: 0,
        charge: 0,
        charging: false,
        dashT: 0,
        cooldown: 0,
        gordoT: 0,
        lastHitBy: null,
        lastHitAt: -9,
        hitFlash: 0,
        theta: 0,
        duckCd: 0,
        bob: Math.random() * TAU,
        ai: { next: 0, target: null, wantCharge: 0 },
      });
    });
    this.calib++;
    this.phase = 'countdown';
    this.phaseT = 3.3;
    this.lastTick = 4;
    this.banner = { text: `RONDA ${this.round}`, sub: `A ${WIN_POINTS} puntos`, t: 1.4 };
    this.syncUi();
    this.hudAll({ status: `Ronda ${this.round} · ¡prepárate!` });
  }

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
        title: place === 1 ? '¡Campeón del sumo! 🏆' : place === 2 ? '¡Casi!' : 'A la próxima…',
        text: `${p.points} punto${p.points === 1 ? '' : 's'} · ${p.knocks} tirados · ${p.splashes} chorros acertados`,
      });
    } else if (p.state === 'duck') {
      this.ctx.ui(p.id, { layout: 'tilt', key: 'duck', mode: 'duck', button: '¡CHORRO!', buttonHint: 'dispara agua', hint: '🦆 ¡Eres un pato! Inclina para nadar y dispara a los que quedan', calib: this.calib });
    } else {
      this.ctx.ui(p.id, { layout: 'tilt', key: 'ball', mode: 'ball', button: 'EMBESTIR', buttonHint: 'mantén para cargar · suelta', hint: 'Inclina el móvil para rodar', calib: this.calib });
    }
  }

  hudAll(data) {
    for (const p of this.players) if (!p.isBot) this.ctx.hud(p.id, data);
  }

  ranking() {
    return [...this.players].sort((a, b) => b.points - a.points || b.knocks - a.knocks || b.splashes - a.splashes);
  }

  // ------------------------------------------------------------- entradas
  input(id, data) {
    const p = this.players.find((q) => q.id === id);
    if (!p) return;
    if ('x' in data) {
      p.input.x = clamp(Number(data.x) || 0, -1, 1);
      p.input.y = clamp(Number(data.y) || 0, -1, 1);
    }
    if (data.b === 'action') this.setHeld(p, !!data.down);
  }

  setHeld(p, down) {
    if (p.held === down) return;
    p.held = down;
    if (this.phase !== 'play') return;
    if (p.state === 'ball') {
      if (down && p.cooldown <= 0) {
        p.charging = true;
        p.charge = 0;
      } else if (!down && p.charging) this.release(p);
    } else if (p.state === 'duck' && down) this.squirt(p);
  }

  // Teclado del ordenador para probar sin móvil: WASD + espacio controla al jugador 1.
  key(e, down) {
    const p = this.players[0];
    if (!p) return;
    const k = e.key.toLowerCase();
    this.keys = this.keys || {};
    if (['w', 'a', 's', 'd'].includes(k)) {
      this.keys[k] = down;
      p.input.x = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      p.input.y = (this.keys.s ? 1 : 0) - (this.keys.w ? 1 : 0);
      p.keyboard = true;
    }
    if (k === ' ') this.setHeld(p, down);
  }

  playersChanged() {}

  release(p) {
    p.charging = false;
    const power = 0.35 + 0.65 * p.charge;
    let dx = p.input.x;
    let dy = p.input.y;
    let m = Math.hypot(dx, dy);
    if (m < 0.2) {
      dx = p.look.x;
      dy = p.look.y;
      m = Math.hypot(dx, dy) || 1;
    }
    const boost = (1.1 + 2.1 * power) * (this.suddenDeath ? 1.25 : 1);
    p.vx += (dx / m) * boost;
    p.vy += (dy / m) * boost;
    p.dashT = 0.32;
    p.dashPower = power;
    p.cooldown = 0.55;
    p.charge = 0;
    this.audio.dash(power);
    for (let i = 0; i < 10; i++) this.spawn({ x: p.x, y: p.y, vx: -dx / m * rand(0.3, 1) + rand(-0.3, 0.3), vy: -dy / m * rand(0.3, 1) + rand(-0.3, 0.3), life: 0.4, size: 0.02, color: '#ffffffaa' });
  }

  squirt(p) {
    if (p.duckCd > 0) return;
    p.duckCd = 2.0;
    const dx = -Math.cos(p.theta);
    const dy = -Math.sin(p.theta);
    this.jets.push({ x: Math.cos(p.theta) * 1.05, y: Math.sin(p.theta) * 1.05, vx: dx * 2.3, vy: dy * 2.3, owner: p, life: 1.5 });
    this.audio.squirt();
    if (Math.random() < 0.5) this.audio.quack();
  }

  // ---------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    this.shake = Math.max(0, this.shake - dt * 3);
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0 && !this.banner.sticky) this.banner = null;
    }
  }

  tick(dt) {
    // Partículas siempre, para que los menús de ronda sigan vivos.
    for (const q of this.particles) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vz = (q.vz ?? 0) - (q.g ?? 0) * dt;
      q.z = (q.z ?? 0) + q.vz * dt;
      q.vx *= 1 - 2 * dt;
      q.vy *= 1 - 2 * dt;
      q.life -= dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const t of this.tiles) if (t.state === 'gone') t.t += dt;

    if (this.phase === 'countdown') {
      this.phaseT -= dt;
      const n = Math.ceil(this.phaseT);
      if (n < this.lastTick && n >= 1 && n <= 3) {
        this.lastTick = n;
        this.audio.tick();
        this.banner = { text: String(n), t: 0.9, big: true };
      }
      if (this.phaseT <= 0) {
        this.phase = 'play';
        this.audio.go();
        this.banner = { text: '¡YA!', t: 0.8, big: true };
        this.hudAll({ status: '' });
        for (const p of this.players) if (p.held) setTimeout(() => this.setHeld(p, true), 0);
      }
      return;
    }
    if (this.phase === 'roundEnd') {
      this.phaseT -= dt;
      this.simulate(dt);
      if (this.phaseT <= 0) {
        if (this.players.some((p) => p.points >= WIN_POINTS)) this.showResults();
        else this.newRound();
      }
      return;
    }
    if (this.phase === 'results') {
      return;
    }
    this.roundTime += dt;
    this.simulate(dt);
    this.crumble(dt);
    this.checkRoundEnd(dt);
  }

  simulate(dt) {
    const balls = this.players.filter((p) => p.state === 'ball');
    for (const p of this.players) {
      if (!p.keyboard && (p.isBot || !this.ctx.isConnected(p.id))) this.think(p, dt);
      if (p.state === 'ball') this.moveBall(p, dt);
      else if (p.state === 'falling') {
        p.fallT += dt;
        p.x += p.vx * dt * 0.5;
        p.y += p.vy * dt * 0.5;
        if (p.fallT > 0.9) this.becomeDuck(p);
      } else if (p.state === 'duck') this.moveDuck(p, dt);
    }
    // Choques entre bolas.
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) this.collide(balls[i], balls[j]);
    }
    // Chorros de los patos.
    for (const j of this.jets) {
      j.x += j.vx * dt;
      j.y += j.vy * dt;
      j.life -= dt;
      if (Math.random() < 0.6) this.spawn({ x: j.x, y: j.y, vx: rand(-0.2, 0.2), vy: rand(-0.2, 0.2), life: 0.35, size: 0.018, color: '#bfefffcc' });
      for (const b of balls) {
        if (b === j.owner || j.life <= 0) continue;
        if (Math.hypot(b.x - j.x, b.y - j.y) < b.r + 0.05) {
          const m = Math.hypot(j.vx, j.vy);
          b.vx += (j.vx / m) * 1.5 / b.mass;
          b.vy += (j.vy / m) * 1.5 / b.mass;
          b.lastHitBy = j.owner;
          b.lastHitAt = this.roundTime;
          b.wetBy = j.owner;
          b.hitFlash = 0.25;
          j.life = 0;
          this.audio.splash();
          this.ctx.vibrate(b.id, 60);
          for (let k = 0; k < 14; k++) this.spawn({ x: b.x, y: b.y, vx: rand(-1, 1), vy: rand(-1, 1), life: 0.5, size: 0.022, color: '#9be3ff' });
        }
      }
    }
    this.jets = this.jets.filter((j) => j.life > 0 && Math.hypot(j.x, j.y) < 1.4);
    // Bocata.
    if (this.phase === 'play') {
      if (this.bocata) {
        this.bocata.t -= dt;
        const tile = this.tileAt(this.bocata.x, this.bocata.y);
        if (this.bocata.t <= 0 || !tile || tile.state === 'gone') this.bocata = null;
        else {
          for (const b of balls) {
            if (Math.hypot(b.x - this.bocata.x, b.y - this.bocata.y) < b.r + 0.06) {
              b.gordoT = 7;
              this.audio.munch();
              this.popup(b.x, b.y, '¡GORDO!', '#ffc312');
              this.ctx.vibrate(b.id, [30, 40, 30]);
              for (let k = 0; k < 16; k++) this.spawn({ x: b.x, y: b.y, vx: rand(-0.8, 0.8), vy: rand(-0.8, 0.8), life: 0.6, size: 0.016, color: k % 2 ? '#f3c27a' : '#e8a04a' });
              this.bocata = null;
              break;
            }
          }
        }
      } else {
        this.bocataIn -= dt;
        if (this.bocataIn <= 0) this.spawnBocata();
      }
    }
  }

  moveBall(p, dt) {
    p.gordoT = Math.max(0, p.gordoT - dt);
    const gordo = p.gordoT > 0;
    const targetR = BALL_R * (gordo ? 1.6 : 1);
    p.r = p.r ? p.r + (targetR - p.r) * Math.min(1, dt * 8) : targetR;
    p.mass = (gordo ? 3 : 1) * (p.dashT > 0 ? 3 : 1);
    p.dashT = Math.max(0, p.dashT - dt);
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.charging) {
      const before = p.charge;
      p.charge = Math.min(1, p.charge + dt / 0.9);
      if (Math.floor(before * 6) !== Math.floor(p.charge * 6)) this.audio.charge(p.charge);
    }
    const sd = this.suddenDeath ? 1.3 : 1;
    const accel = ACCEL * sd * (p.charging ? 0.3 : 1) * (gordo ? 0.85 : 1);
    if (this.phase === 'play') {
      p.vx += p.input.x * accel * dt;
      p.vy += p.input.y * accel * dt;
    }
    const drag = Math.exp(-DRAG * dt);
    p.vx *= drag;
    p.vy *= drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const sp = Math.hypot(p.vx, p.vy);
    const ix = Math.hypot(p.input.x, p.input.y);
    if (ix > 0.25) p.look = { x: p.input.x / ix, y: p.input.y / ix };
    else if (sp > 0.2) p.look = { x: p.vx / sp, y: p.vy / sp };
    // ¿Sigue habiendo suelo debajo?
    const tile = this.tileAt(p.x, p.y);
    if (!tile || tile.state === 'gone') this.fall(p);
  }

  collide(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = a.r + b.r;
    if (d >= min || d === 0) return;
    const nx = dx / d;
    const ny = dy / d;
    // Separar.
    const overlap = min - d;
    const tm = a.mass + b.mass;
    a.x -= nx * overlap * (b.mass / tm);
    a.y -= ny * overlap * (b.mass / tm);
    b.x += nx * overlap * (a.mass / tm);
    b.y += ny * overlap * (a.mass / tm);
    // Rebote elástico con un pelín de "muelle" extra para que sea divertido.
    const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rel >= 0) return;
    const e = 1.0;
    const j = (-(1 + e) * rel) / (1 / a.mass + 1 / b.mass);
    a.vx -= (j / a.mass) * nx;
    a.vy -= (j / a.mass) * ny;
    b.vx += (j / b.mass) * nx;
    b.vy += (j / b.mass) * ny;
    // Embestida: empujón extra al que recibe.
    const extra = 0.75;
    if (a.dashT > 0) {
      b.vx += nx * extra * a.dashPower;
      b.vy += ny * extra * a.dashPower;
    }
    if (b.dashT > 0) {
      a.vx -= nx * extra * b.dashPower;
      a.vy -= ny * extra * b.dashPower;
    }
    a.lastHitBy = b;
    b.lastHitBy = a;
    a.lastHitAt = b.lastHitAt = this.roundTime;
    a.wetBy = b.wetBy = null;
    const strength = Math.abs(rel);
    if (strength > 0.35) {
      this.audio.bump(strength / 2.5);
      a.hitFlash = b.hitFlash = 0.15;
      const ms = Math.round(20 + strength * 25);
      this.ctx.vibrate(a.id, ms);
      this.ctx.vibrate(b.id, ms);
      const cx = a.x + nx * a.r;
      const cy = a.y + ny * a.r;
      const n = Math.min(24, Math.round(strength * 8));
      for (let k = 0; k < n; k++) this.spawn({ x: cx, y: cy, vx: rand(-1.2, 1.2) * strength * 0.5 - ny * rand(-1, 1), vy: rand(-1.2, 1.2) * strength * 0.5 + nx * rand(-1, 1), life: 0.35, size: 0.014, color: k % 3 ? '#fff6' : '#ffe08a' });
      if (strength > 1.8) {
        this.shake = Math.min(1, this.shake + strength * 0.15);
        this.popup(cx, cy, ['¡PUM!', '¡ZAS!', '¡TOMA!', '¡CATAPLÁN!'][Math.floor(Math.random() * 4)], '#fff');
      }
    }
  }

  fall(p) {
    if (p.state !== 'ball') return;
    p.state = 'falling';
    p.fallT = 0;
    p.charging = false;
    this.audio.splash();
    this.ctx.vibrate(p.id, [150, 60, 150]);
    const culprit = p.lastHitBy && this.roundTime - p.lastHitAt < 2.5 ? p.lastHitBy : null;
    if (culprit && culprit !== p) {
      if (p.wetBy === culprit) culprit.splashes++;
      else culprit.knocks++;
    }
    this.popup(p.x, p.y, culprit && culprit !== p ? `¡${culprit.name} tira a ${p.name}!` : `¡${p.name} al agua!`, p.color, 1.6);
    for (let k = 0; k < 26; k++) {
      const a = rand(0, TAU);
      this.spawn({ x: p.x, y: p.y, vx: Math.cos(a) * rand(0.2, 0.9), vy: Math.sin(a) * rand(0.2, 0.9), vz: rand(0.6, 1.4), g: 4, life: 0.8, size: 0.02, color: '#c9f1ff' });
    }
    this.spawn({ x: p.x, y: p.y, vx: 0, vy: 0, life: 0.9, ring: true, size: 0.05, color: '#ffffff' });
  }

  becomeDuck(p) {
    p.state = 'duck';
    p.theta = Math.atan2(p.y, p.x);
    p.duckCd = 1.2;
    this.audio.quack();
    this.sendUi(p);
  }

  moveDuck(p, dt) {
    p.duckCd = Math.max(0, p.duckCd - dt);
    // La dirección del móvil empuja al pato por la circunferencia.
    const tx = -Math.sin(p.theta);
    const ty = Math.cos(p.theta);
    const along = p.input.x * tx + p.input.y * ty;
    p.theta += along * 1.9 * dt;
    p.bob += dt * 3;
  }

  crumble(dt) {
    if (this.roundTime > 55 && !this.suddenDeath) {
      this.suddenDeath = true;
      this.banner = { text: '¡MUERTE SÚBITA!', sub: 'Todo empuja más fuerte', t: 2 };
      this.audio.fanfare();
    }
    for (const t of this.tiles) {
      if (t.state !== 'crack') continue;
      t.t += dt;
      if (t.t >= CRACK_TIME) {
        t.state = 'gone';
        t.t = 0;
        this.audio.crumble();
      }
    }
    this.crumbleIn -= dt;
    if (this.crumbleIn > 0) return;
    const interval = this.suddenDeath ? 0.45 : Math.max(0.6, 1.7 - this.roundTime * 0.025);
    this.crumbleIn = interval;
    // Se desmorona desde fuera hacia dentro; el centro aguanta siempre.
    for (let ri = RINGS.length - 1; ri >= 1; ri--) {
      const ok = this.tiles.filter((t) => t.ri === ri && t.state === 'ok');
      if (!ok.length) continue;
      const t = ok[Math.floor(Math.random() * ok.length)];
      t.state = 'crack';
      t.t = 0;
      return;
    }
  }

  checkRoundEnd() {
    const standing = this.players.filter((p) => p.state === 'ball');
    const falling = this.players.some((p) => p.state === 'falling');
    if (standing.length > 1 || falling) return;
    const winner = standing[0] || null;
    this.phase = 'roundEnd';
    this.phaseT = 3;
    if (winner) {
      winner.points++;
      this.audio.win();
      this.banner = { text: `¡${winner.name} gana la ronda!`, sub: this.players.map((p) => `${p.name} ${p.points}`).join(' · '), t: 3, color: winner.color };
      this.ctx.vibrate(winner.id, [50, 50, 50, 50, 200]);
      this.hudAll({ status: `Ronda para ${winner.name}` });
    } else {
      this.banner = { text: '¡Empate! Todos al agua', t: 3 };
      this.hudAll({ status: 'Empate' });
    }
  }

  showResults() {
    this.phase = 'results';
    this.finished = true;
    this.audio.fanfare();
    this.banner = null;
    this.syncUi();
  }

  spawnBocata() {
    const ok = this.tiles.filter((t) => t.state === 'ok' && t.ri <= 2);
    if (!ok.length) return;
    const t = ok[Math.floor(Math.random() * ok.length)];
    const a = (t.a0 + t.a1) / 2;
    const r = t.ri === 0 ? rand(0, 0.15) : (t.r0 + t.r1) / 2;
    this.bocata = { x: Math.cos(a) * r, y: Math.sin(a) * r, t: 8 };
    this.bocataIn = rand(9, 14);
    this.audio.boing();
  }

  tileAt(x, y) {
    const r = Math.hypot(x, y);
    if (r > 1) return null;
    const ri = RINGS.findIndex((ring) => r < ring.r1);
    if (ri < 0) return null;
    const ring = RINGS[ri];
    if (ring.n === 1) return this.tiles.find((t) => t.ri === 0);
    const off = ri * 0.37;
    const a = (((Math.atan2(y, x) - off) % TAU) + TAU) % TAU;
    const i = Math.floor((a / TAU) * ring.n) % ring.n;
    return this.tiles.find((t) => t.ri === ri && t.i === i);
  }

  // -------------------------------------------------------------------- IA
  think(p, dt) {
    const ai = p.ai;
    ai.next -= dt;
    if (p.state === 'duck') {
      const victims = this.players.filter((q) => q.state === 'ball');
      if (!victims.length) return;
      if (!ai.target || ai.target.state !== 'ball' || ai.next <= 0) {
        ai.target = victims[Math.floor(Math.random() * victims.length)];
        ai.next = rand(1.5, 3);
      }
      // Ponerse justo enfrente: el chorro atraviesa el centro y lo empuja hacia fuera.
      const want = Math.atan2(ai.target.y, ai.target.x) + Math.PI;
      let diff = ((want - p.theta + Math.PI) % TAU + TAU) % TAU - Math.PI;
      const tx = -Math.sin(p.theta);
      const ty = Math.cos(p.theta);
      const s = clamp(diff * 2, -1, 1);
      p.input.x = tx * s;
      p.input.y = ty * s;
      if (Math.abs(diff) < 0.3 && p.duckCd <= 0 && Math.random() < dt * 2) this.squirt(p);
      return;
    }
    if (p.state !== 'ball' || this.phase !== 'play') return;
    const r = Math.hypot(p.x, p.y);
    // Mirar un poco adelante: si ahí no hay suelo, volver al centro.
    const safe = (x, y) => {
      const t = this.tileAt(x, y);
      return t && t.state === 'ok';
    };
    const danger = !safe(p.x + p.vx * 0.4, p.y + p.vy * 0.4) || !safe(p.x + p.input.x * 0.18, p.y + p.input.y * 0.18) || r > 0.88;
    if (ai.next <= 0) {
      const others = this.players.filter((q) => q !== p && q.state === 'ball');
      ai.target = others.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0] || null;
      if (this.bocata && Math.hypot(this.bocata.x - p.x, this.bocata.y - p.y) < 0.5) ai.target = { x: this.bocata.x, y: this.bocata.y, food: true };
      ai.next = rand(0.18, 0.4);
      ai.err = { x: rand(-0.2, 0.2), y: rand(-0.2, 0.2) };
    }
    let dx = -p.x;
    let dy = -p.y;
    if (!danger && ai.target) {
      const t = ai.target;
      const tr = Math.hypot(t.x, t.y) || 1;
      if (t.food || r < tr - 0.05) {
        // Desde dentro: apuntar "por fuera" del rival para echarlo hacia el borde.
        const push = t.food ? 0 : 0.12;
        dx = t.x + (t.x / tr) * push - p.x + ai.err.x;
        dy = t.y + (t.y / tr) * push - p.y + ai.err.y;
      } else {
        // Estoy más fuera que él: rodearlo por dentro antes de atacar.
        dx = t.x * 0.55 - p.x + ai.err.x;
        dy = t.y * 0.55 - p.y + ai.err.y;
      }
    }
    const m = Math.hypot(dx, dy) || 1;
    p.input.x = dx / m;
    p.input.y = dy / m;
    if (!danger && ai.target && !ai.target.food) {
      const dist = Math.hypot(ai.target.x - p.x, ai.target.y - p.y);
      const inside = r < Math.hypot(ai.target.x, ai.target.y);
      if (!p.charging && p.cooldown <= 0 && inside && dist < 0.55 && dist > 0.2 && Math.random() < dt * 1.2) {
        p.charging = true;
        p.charge = 0;
        ai.wantCharge = rand(0.3, 0.9);
      }
    }
    if (p.charging && (p.charge >= ai.wantCharge || danger)) {
      // No embestir hacia el vacío.
      if (danger || !safe(p.x + p.input.x * 0.45, p.y + p.input.y * 0.45)) {
        p.charging = false;
        p.charge = 0;
      } else this.release(p);
    }
  }

  // ------------------------------------------------------------ efectos
  spawn(q) {
    if (this.particles.length > 500) return;
    this.particles.push(q);
  }

  popup(x, y, text, color, t = 1.1) {
    this.popups.push({ x, y, text, color, t, t0: t });
  }

  // ----------------------------------------------------------------- dibujo
  render(g, w, h) {
    const S = Math.min(w * 0.36, h * 0.42);
    const cx = w / 2;
    const cy = h * 0.55;
    const k = SQUASH;
    const sx = (x) => cx + x * S;
    const sy = (y) => cy + y * S * k;
    const t = this.time;

    g.save();
    if (this.shake > 0) g.translate(rand(-1, 1) * this.shake * 10, rand(-1, 1) * this.shake * 10);

    // Agua.
    const water = g.createLinearGradient(0, 0, 0, h);
    water.addColorStop(0, '#0b4f6c');
    water.addColorStop(1, '#063247');
    g.fillStyle = water;
    g.fillRect(-20, -20, w + 40, h + 40);
    g.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const rr = 1.08 + ((i * 0.16 + t * 0.06) % 1.44);
      g.strokeStyle = `rgba(160, 225, 255, ${0.16 * (1 - (rr - 1.08) / 1.44)})`;
      g.beginPath();
      g.ellipse(cx, cy + 10, rr * S, rr * S * k, 0, 0, TAU);
      g.stroke();
    }
    for (let i = 0; i < 40; i++) {
      const a = (i * 2.39996) % TAU;
      const rr = 1.15 + ((i * 0.37) % 1.2);
      const tw = Math.sin(t * 2 + i) * 0.5 + 0.5;
      g.fillStyle = `rgba(255,255,255,${0.12 * tw})`;
      g.fillRect(sx(Math.cos(a) * rr), sy(Math.sin(a) * rr), 8, 2);
    }

    // Patos de detrás (mitad superior) antes que la plataforma.
    for (const p of this.players) if (p.state === 'duck' && Math.sin(p.theta) < 0) this.drawDuck(g, p, sx, sy, S);

    // Plataforma: primero los laterales (grosor), luego las caras.
    const thick = S * 0.07;
    g.save();
    g.translate(cx, cy);
    g.scale(S, S * k);
    for (const tile of this.tiles) {
      if (tile.state === 'gone' && tile.t > 1) continue;
      const drop = tile.state === 'gone' ? tile.t * tile.t * 1.6 : 0;
      g.globalAlpha = tile.state === 'gone' ? Math.max(0, 1 - tile.t) : 1;
      this.tilePath(g, tile, 0, thick / (S * k) + drop);
      g.fillStyle = '#5a3a22';
      g.fill();
    }
    for (const tile of this.tiles) {
      if (tile.state === 'gone' && tile.t > 1) continue;
      const crack = tile.state === 'crack';
      const drop = tile.state === 'gone' ? tile.t * tile.t * 1.6 : 0;
      const jx = crack ? Math.sin(t * 60 + tile.i) * 0.006 * (tile.t / CRACK_TIME + 0.3) : 0;
      g.globalAlpha = tile.state === 'gone' ? Math.max(0, 1 - tile.t) : 1;
      this.tilePath(g, tile, jx, drop);
      const base = tile.ri % 2 ? [232, 196, 140] : [222, 182, 124];
      const sh = (tile.shade - 0.5) * 16;
      let [r, gg, b] = base.map((c) => c + sh);
      if (crack) {
        const f = 0.4 + 0.4 * Math.sin(t * 18);
        r = r + (255 - r) * f * 0.5;
        gg *= 1 - f * 0.35;
        b *= 1 - f * 0.45;
      }
      g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`;
      g.fill();
      g.lineWidth = 0.008;
      g.strokeStyle = 'rgba(90,58,34,0.55)';
      g.stroke();
      if (crack && tile.t > 0.3) {
        g.strokeStyle = 'rgba(60,30,10,0.8)';
        g.lineWidth = 0.007;
        const a = (tile.a0 + tile.a1) / 2;
        const rr = (tile.r0 + tile.r1) / 2;
        g.beginPath();
        g.moveTo(Math.cos(a - 0.08) * tile.r0 + jx, Math.sin(a - 0.08) * tile.r0);
        g.lineTo(Math.cos(a + 0.05) * rr + jx, Math.sin(a + 0.05) * rr);
        g.lineTo(Math.cos(a - 0.04) * tile.r1 + jx, Math.sin(a - 0.04) * tile.r1);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    // Círculo del dohyō en el centro.
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 0.012;
    g.beginPath();
    g.arc(0, 0, 0.2, 0, TAU);
    g.stroke();
    g.restore();

    // Bocata.
    if (this.bocata) {
      const b = this.bocata;
      const bx = sx(b.x);
      const by = sy(b.y) - 10 - Math.sin(t * 4) * 5;
      const s = S * 0.075 * (b.t < 2 && Math.sin(t * 20) > 0 ? 0.85 : 1);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.ellipse(sx(b.x), sy(b.y) + 4, s * 0.9, s * 0.35, 0, 0, TAU);
      g.fill();
      g.save();
      g.translate(bx, by);
      g.rotate(Math.sin(t * 3) * 0.2);
      g.fillStyle = '#e8a04a';
      g.beginPath();
      g.ellipse(0, 0, s, s * 0.45, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#f7e3b5';
      g.fillRect(-s * 0.85, -s * 0.06, s * 1.7, s * 0.12);
      g.fillStyle = '#ffcf3a';
      for (let i = -2; i <= 2; i++) {
        g.beginPath();
        g.arc(i * s * 0.33, 0, s * 0.13, 0, TAU);
        g.fill();
      }
      g.restore();
      g.fillStyle = '#fff';
      g.font = `900 ${Math.round(S * 0.045)}px system-ui`;
      g.textAlign = 'center';
      g.fillText('¡BOCATA!', bx, by - s * 0.9);
    }

    // Bolas ordenadas por profundidad.
    const balls = this.players.filter((p) => p.state === 'ball' || p.state === 'falling').sort((a, b) => a.y - b.y);
    for (const p of balls) this.drawBall(g, p, sx(p.x), sy(p.y), S);

    // Chorros.
    for (const j of this.jets) {
      g.fillStyle = '#7fd8ff';
      g.beginPath();
      g.arc(sx(j.x), sy(j.y) - S * 0.03, S * 0.03, 0, TAU);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(sx(j.x) - S * 0.008, sy(j.y) - S * 0.038, S * 0.01, 0, TAU);
      g.fill();
    }

    // Patos de delante.
    for (const p of this.players) if (p.state === 'duck' && Math.sin(p.theta) >= 0) this.drawDuck(g, p, sx, sy, S);

    // Partículas.
    for (const q of this.particles) {
      const a = Math.max(0, Math.min(1, q.life * 2.5));
      if (q.ring) {
        const rr = (0.9 - q.life) * S * 0.25;
        g.strokeStyle = `rgba(255,255,255,${a * 0.8})`;
        g.lineWidth = 3;
        g.beginPath();
        g.ellipse(sx(q.x), sy(q.y), rr, rr * k, 0, 0, TAU);
        g.stroke();
        continue;
      }
      g.globalAlpha = a;
      g.fillStyle = q.color;
      g.beginPath();
      g.arc(sx(q.x), sy(q.y) - (q.z || 0) * S * 0.3, Math.max(1, q.size * S * 0.5), 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;

    // Textos flotantes.
    g.textAlign = 'center';
    for (const q of this.popups) {
      const f = q.t / q.t0;
      g.globalAlpha = Math.min(1, f * 3);
      g.font = `900 ${Math.round(S * 0.06)}px system-ui`;
      g.lineWidth = 6;
      g.strokeStyle = '#120f26';
      const yy = sy(q.y) - S * 0.12 - (1 - f) * S * 0.15;
      g.strokeText(q.text, sx(q.x), yy);
      g.fillStyle = q.color;
      g.fillText(q.text, sx(q.x), yy);
    }
    g.globalAlpha = 1;
    g.restore();

    this.drawHud(g, w, h, S);
  }

  tilePath(g, tile, dx, dy) {
    g.beginPath();
    if (tile.ri === 0) {
      g.arc(dx, dy, tile.r1, 0, TAU);
      return;
    }
    const gap = 0.004;
    g.arc(dx, dy, tile.r1 - gap, tile.a0 + gap / tile.r1, tile.a1 - gap / tile.r1);
    g.arc(dx, dy, tile.r0 + gap, tile.a1 - gap / tile.r0, tile.a0 + gap / tile.r0, true);
    g.closePath();
  }

  drawBall(g, p, x, y, S) {
    const falling = p.state === 'falling';
    const f = falling ? Math.max(0, 1 - p.fallT / 0.9) : 1;
    const R = (p.r || BALL_R) * S * f;
    if (R < 1) return;
    const yy = y - R * 0.9 + (falling ? (1 - f) * S * 0.12 : 0);
    if (!falling) {
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.beginPath();
      g.ellipse(x, y + R * 0.1, R * 1.05, R * 0.45, 0, 0, TAU);
      g.fill();
    }
    // Aro de carga.
    if (p.charging) {
      g.strokeStyle = p.charge >= 1 ? '#fff' : '#ffe08a';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(x, yy, R + 8, -Math.PI / 2, -Math.PI / 2 + TAU * p.charge);
      g.stroke();
    }
    const shakeX = p.charging ? Math.sin(this.time * 70) * p.charge * 3 : 0;
    const bx = x + shakeX;
    // Estela de embestida.
    if (p.dashT > 0) {
      for (let i = 1; i <= 3; i++) {
        g.globalAlpha = 0.18 * (4 - i) * (p.dashT / 0.32);
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(bx - p.vx * i * S * 0.025, yy - p.vy * i * S * 0.025 * SQUASH, R, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    const grad = g.createRadialGradient(bx - R * 0.35, yy - R * 0.4, R * 0.1, bx, yy, R);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.25, p.hitFlash > 0 ? '#ffffff' : p.color);
    grad.addColorStop(1, shade(p.color, -0.35));
    g.fillStyle = grad;
    g.beginPath();
    g.arc(bx, yy, R, 0, TAU);
    g.fill();
    g.lineWidth = Math.max(1.5, R * 0.08);
    g.strokeStyle = shade(p.color, -0.55);
    g.stroke();
    // Cara.
    const lx = p.look.x;
    const ly = p.look.y * SQUASH;
    const ex = bx + lx * R * 0.35;
    const ey = yy + ly * R * 0.3 - R * 0.1;
    const eyeR = R * 0.22;
    const squint = p.charging || p.dashT > 0;
    for (const side of [-1, 1]) {
      const ox = ex + side * R * 0.3;
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(ox, ey, eyeR, squint ? eyeR * 0.55 : eyeR, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#120f26';
      g.beginPath();
      g.arc(ox + lx * eyeR * 0.4, ey + ly * eyeR * 0.4, eyeR * 0.5, 0, TAU);
      g.fill();
      if (squint) {
        g.strokeStyle = '#120f26';
        g.lineWidth = Math.max(1.5, R * 0.07);
        g.beginPath();
        g.moveTo(ox - side * eyeR * 1.1, ey - eyeR * 1.3);
        g.lineTo(ox + side * eyeR * 0.9, ey - eyeR * 0.6);
        g.stroke();
      }
    }
    if (p.gordoT > 0) {
      g.fillStyle = 'rgba(255,90,90,0.55)';
      for (const side of [-1, 1]) {
        g.beginPath();
        g.ellipse(ex + side * R * 0.55, ey + R * 0.35, R * 0.16, R * 0.1, 0, 0, TAU);
        g.fill();
      }
    }
    if (falling) {
      g.fillStyle = '#120f26';
      g.beginPath();
      g.ellipse(ex, ey + R * 0.45, R * 0.12, R * 0.16, 0, 0, TAU);
      g.fill();
    }
    // Nombre.
    if (!falling) {
      g.font = `800 ${Math.round(Math.max(12, S * 0.038))}px system-ui`;
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = '#120f26';
      g.strokeText(p.name, bx, yy - R - 10);
      g.fillStyle = '#fff';
      g.fillText(p.name, bx, yy - R - 10);
    }
  }

  drawDuck(g, p, sx, sy, S) {
    const x = sx(Math.cos(p.theta) * DUCK_R);
    const y = sy(Math.sin(p.theta) * DUCK_R) + Math.sin(p.bob) * 3;
    const s = S * 0.06;
    const face = Math.cos(p.theta) > 0 ? -1 : 1; // mira hacia el centro
    g.save();
    g.translate(x, y);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.beginPath();
    g.ellipse(0, s * 0.45, s * 1.3, s * 0.35, 0, 0, TAU);
    g.fill();
    g.scale(face, 1);
    g.fillStyle = '#ffd93b';
    g.beginPath();
    g.ellipse(0, 0, s * 1.1, s * 0.6, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.arc(s * 0.6, -s * 0.7, s * 0.5, 0, TAU);
    g.fill();
    g.fillStyle = '#ff8c1a';
    g.beginPath();
    g.moveTo(s * 1.0, -s * 0.75);
    g.lineTo(s * 1.45, -s * 0.6);
    g.lineTo(s * 1.0, -s * 0.5);
    g.fill();
    g.fillStyle = '#120f26';
    g.beginPath();
    g.arc(s * 0.75, -s * 0.85, s * 0.09, 0, TAU);
    g.fill();
    // Pañuelo del color del jugador.
    g.fillStyle = p.color;
    g.fillRect(s * 0.2, -s * 0.35, s * 0.8, s * 0.18);
    g.restore();
    if (p.duckCd <= 0) {
      g.fillStyle = '#7fd8ff';
      g.beginPath();
      g.arc(x, y - s * 1.7, 5, 0, TAU);
      g.fill();
    }
    g.font = `800 ${Math.round(Math.max(11, S * 0.03))}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = p.color;
    g.fillText(p.name, x, y + s * 1.6);
  }

  drawHud(g, w, h, S) {
    // Marcador.
    const n = this.players.length;
    const cw = Math.min(260, w / n - 16);
    const ch = 54;
    const x0 = w / 2 - (n * (cw + 12) - 12) / 2;
    g.textAlign = 'left';
    this.players.forEach((p, i) => {
      const x = x0 + i * (cw + 12);
      const y = 16;
      g.fillStyle = 'rgba(18,15,38,0.78)';
      roundRect(g, x, y, cw, ch, 14);
      g.fill();
      g.strokeStyle = p.color;
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(x + 26, y + ch / 2, 14, 0, TAU);
      g.fill();
      g.font = '900 15px system-ui';
      g.fillStyle = '#120f26';
      g.textAlign = 'center';
      g.fillText(p.state === 'duck' ? '🦆' : p.isBot ? '🤖' : '', x + 26, y + ch / 2 + 5);
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.font = '800 17px system-ui';
      g.fillText(p.name, x + 48, y + 23, cw - 56);
      for (let k = 0; k < WIN_POINTS; k++) {
        g.fillStyle = k < p.points ? p.color : 'rgba(255,255,255,0.15)';
        g.beginPath();
        g.arc(x + 54 + k * 18, y + 38, 6, 0, TAU);
        g.fill();
      }
    });
    g.textAlign = 'center';
    g.font = '700 15px system-ui';
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillText(`Ronda ${this.round} · gana quien llegue a ${WIN_POINTS}`, w / 2, 16 + ch + 22);

    // Pista abajo.
    if (this.phase === 'play' && this.roundTime < 6) {
      g.font = '700 18px system-ui';
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.fillText('Inclina para rodar · mantén EMBESTIR y suelta · ¡ojo a las baldosas que tiemblan!', w / 2, h - 24);
    }

    if (this.banner) this.drawBanner(g, w, h, this.banner);
    if (this.phase === 'results') this.drawResults(g, w, h);
  }

  drawBanner(g, w, h, b) {
    const pop = b.big ? 1 + Math.max(0, b.t - 0.6) * 0.8 : 1;
    g.save();
    g.translate(w / 2, h * 0.42);
    g.scale(pop, pop);
    g.textAlign = 'center';
    g.font = `900 ${b.big ? Math.round(h * 0.2) : Math.round(h * 0.075)}px system-ui`;
    g.lineWidth = b.big ? 14 : 10;
    g.strokeStyle = '#120f26';
    g.strokeText(b.text, 0, 0);
    g.fillStyle = b.color || '#ffc312';
    g.fillText(b.text, 0, 0);
    if (b.sub) {
      g.font = `800 ${Math.round(h * 0.032)}px system-ui`;
      g.lineWidth = 6;
      g.strokeText(b.sub, 0, h * 0.06);
      g.fillStyle = '#fff';
      g.fillText(b.sub, 0, h * 0.06);
    }
    g.restore();
  }

  drawResults(g, w, h) {
    g.fillStyle = 'rgba(10,8,22,0.82)';
    g.fillRect(0, 0, w, h);
    const rank = this.ranking();
    g.textAlign = 'center';
    g.font = `900 ${Math.round(h * 0.08)}px system-ui`;
    g.fillStyle = '#ffc312';
    g.fillText('🏆 ¡FIN DEL SUMO! 🏆', w / 2, h * 0.16);
    // Podio.
    const order = [1, 0, 2, 3];
    const heights = [0.3, 0.22, 0.16, 0.1];
    const bw = Math.min(220, w * 0.16);
    order.forEach((idx, col) => {
      const p = rank[idx];
      if (!p) return;
      const x = w / 2 + (col - 1.5) * (bw + 18);
      const ph = h * heights[idx];
      const y = h * 0.8 - ph;
      g.fillStyle = shade(p.color, -0.2);
      roundRect(g, x - bw / 2, y, bw, ph, 12);
      g.fill();
      g.fillStyle = '#fff';
      g.font = `900 ${Math.round(h * 0.06)}px system-ui`;
      g.fillText(`${idx + 1}º`, x, y + h * 0.07);
      g.font = `800 ${Math.round(h * 0.03)}px system-ui`;
      g.fillText(p.name, x, y - h * 0.08);
      g.font = `700 ${Math.round(h * 0.02)}px system-ui`;
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.fillText(`${p.points} pts · ${p.knocks} tirados · ${p.splashes} 💦`, x, y - h * 0.045);
      // Bolita encima.
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(x, y - h * 0.15, h * 0.035, 0, TAU);
      g.fill();
    });
    g.font = `700 ${Math.round(h * 0.024)}px system-ui`;
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillText('El anfitrión elige en su móvil: 🔁 Revancha o 🏠 Menú   ·   (teclado: Enter / Esc)', w / 2, h * 0.92);
  }
}

// ------------------------------------------------------------------ utilidades
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let gg = (n >> 8) & 255;
  let b = n & 255;
  const f = (c) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
  r = f(r);
  gg = f(gg);
  b = f(b);
  return `rgb(${r},${gg},${b})`;
}
