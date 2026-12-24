// PESCA REVUELTA — todos pescan a la vez en el mismo cacho de mar.
//
// - Golpe de muñeca para lanzar, inclinar para mover el anzuelo, tirón cuando
//   pica y girar para recoger. Si el pez tira (rojo) hay que PARAR o se parte.
// - Rivalidad: con tu anzuelo puedes robar el pescado enganchado de otro, las
//   liñas se enredan (duelo de manivela), los tiburones se lo comen por el
//   camino y la chatarra que pesques se le tira a la cara a quien vaya ganando.
// - Al final sube LA GUAGUA SUMERGIDA y todos tiran de ella a la vez.
import { TAU, INK, clamp, rand, pick, shade, roundRect, disc, label, drawBanner, drawScores, drawPodium } from './common.js';

const STEP = 1 / 120;
// Todo se calcula y se dibuja en un lienzo virtual de 1600×900.
const VW = 1600;
const VH = 900;
const SEA = 330; // superficie
const FLOOR = 838; // fondo
const T_SHARK = 38;
const T_RUSH = 72;
const T_BOSS = 104;
const BOSS_TIME = 42;

const SPECIES = {
  bocinegro: { name: 'Bocinegro', pts: 2, len: 66, v: 80, y: [410, 600], str: 0.35, w: 1, win: 1.3 },
  vieja: { name: 'Vieja', pts: 3, len: 74, v: 60, y: [470, 720], str: 0.5, w: 1.15, win: 1.15, picky: true },
  choco: { name: 'Choco', pts: 4, len: 62, v: 90, y: [430, 680], str: 0.45, w: 1.1, win: 1.05, ink: true },
  pulpo: { name: 'Pulpo', pts: 4, len: 76, v: 26, y: [790, 806], str: 0.6, w: 1.2, win: 1.25, grab: true },
  sama: { name: 'Sama', pts: 5, len: 106, v: 105, y: [520, 740], str: 0.95, w: 1.45, win: 1.05 },
  cherne: { name: 'Cherne', pts: 8, len: 146, v: 46, y: [690, 780], str: 1.2, w: 1.95, win: 1 },
};
const KINDS = Object.keys(SPECIES);
const MIX = [
  { bocinegro: 5, vieja: 4, choco: 2, pulpo: 1.5, sama: 1.5, cherne: 0.6 },
  { bocinegro: 3, vieja: 3, choco: 3, pulpo: 2, sama: 3, cherne: 1.2 },
  { bocinegro: 2, vieja: 2, choco: 3, pulpo: 2, sama: 4, cherne: 2.4 },
];
const JUNK = {
  chola: { icon: '🩴', hit: '¡CHOLAZO!' },
  bota: { icon: '🥾', hit: '¡BOTAZO!' },
  lata: { icon: '🥫', hit: '¡LATAZO!' },
};
const PHASES = [
  { t: 0, name: 'MAR EN CALMA' },
  { t: T_SHARK, name: '¡HAY TIBURÓN!', sub: 'Recoge rápido o se lo zampa', color: '#7fd8ff' },
  { t: T_RUSH, name: '¡HORA PUNTA!', sub: '¡Todo el pescado vale DOBLE!', color: '#ffc312' },
];
const YAY = ['¡ÑOS!', '¡AGÜITA!', '¡CHACHO!', '¡FUERTE PIEZA!', '¡PA’ LA CALDERA!'];
const HATS = ['cachorro', 'gorra', 'pamela', 'gorro'];

export default class Pesca {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    const n = ctx.participants.length;
    this.players = ctx.participants.map((p, i) => {
      // Dos muelles enfrentados: 1 y 3 a la izquierda, 2 y 4 a la derecha.
      const dir = i % 2 ? -1 : 1;
      const back = i > 1;
      const off = back ? 74 : 212;
      return {
        ...p,
        i,
        dir,
        foot: { x: dir > 0 ? off : VW - off, y: back ? 236 : 284 },
        state: 'cast',
        hook: { x: 0, y: 0 },
        fish: null,
        T: 0,
        over: 0,
        stun: 0,
        guard: 0,
        cd: 0,
        tangleCd: 4,
        input: { x: 0, y: 0, c: 0, at: -9 },
        c: 0,
        angle: 0,
        click: 0,
        pull: 0,
        points: 0,
        shown: 0,
        catches: 0,
        steals: 0,
        best: 0,
        boss: 0,
        junk: n > 1 ? ['chola'] : [],
        trophies: [],
        hudAt: 0,
        hudKey: '',
        ai: { wait: rand(0.3, 1.4), crank: rand(0.5, 0.74), skill: rand(0.75, 1), mode: '', rt: 0, eff: '', junk: rand(8, 16) },
      };
    });
    for (const p of this.players) this.home(p);
    this.phase = 'intro';
    this.stage = 0;
    this.clock = 0; // segundos de pesca
    this.wait = 3.4;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.fish = [];
    this.trash = [];
    this.sharks = [];
    this.sharkIn = 1.5;
    this.tangles = [];
    this.throws = [];
    this.flying = [];
    this.clouds = [];
    this.boss = null;
    this.particles = [];
    this.popups = [];
    this.weeds = Array.from({ length: 26 }, (_, i) => ({ x: 20 + i * 63 + rand(-20, 20), h: rand(26, 74), p: rand(0, 6), c: pick(['#1f6b4a', '#2c7d4f', '#7a3350']) }));
    this.rocks = Array.from({ length: 13 }, (_, i) => ({ x: i * 135 + rand(-30, 30), r: rand(34, 78), c: pick(['#1b2233', '#232a3d', '#1d1f30']) }));
    this.bubbles = Array.from({ length: 34 }, () => ({ x: rand(0, VW), y: rand(SEA, FLOOR), r: rand(1.5, 5), v: rand(18, 46) }));
    for (let i = 0; i < this.maxFish(); i++) this.spawnFish(true);
    for (let i = 0; i < 2; i++) this.spawnTrash(true);
  }

  // ------------------------------------------------------------------ flujo
  start() {
    this.audio.music('bolas');
    this.setBanner('PESCA REVUELTA', 'LANZA  ·  TIRÓN CUANDO PIQUE  ·  GIRA PARA RECOGER', 3.2);
    this.syncUi();
  }

  destroy() {
    this.audio.stopMusic();
  }

  setBanner(text, sub, t, color) {
    this.banner = { text, sub, t, t0: t, color };
  }

  mult() {
    return this.stage === 2 ? 2 : 1;
  }

  maxFish() {
    return 8 + this.players.length + this.stage * 2;
  }

  startBoss() {
    this.phase = 'boss';
    this.wait = BOSS_TIME;
    this.audio.music('race');
    this.tangles = [];
    this.sharks.forEach((s) => (s.leave = true));
    for (const f of this.fish) if (!f.by) this.scare(f, 99);
    this.trash = [];
    for (const p of this.players) {
      // Lo que ya venía enganchado se regala: nadie pierde su pieza por la sirena.
      if (p.fish) this.land(p);
      this.toCast(p, 0.6);
      if (this.players.length > 1 && p.junk.length < 3) p.junk.push(pick(Object.keys(JUNK)));
    }
    this.boss = { boss: true, x: VW / 2, y: FLOOR + 330, haul: 0, goal: 7 * this.players.length, mode: 'calm', modeT: 6, t: 0 };
    this.setBanner('¡LA GUAGUA SUMERGIDA!', '¡Enganchadla entre todos! El que más tire se la queda', 3.2, '#ffde59');
    this.audio.explode();
    this.horn();
    this.shake = 1;
    for (const p of this.players) this.ctx.vibrate(p.id, [200, 80, 200]);
  }

  endBoss(won) {
    const b = this.boss;
    const total = this.players.reduce((s, p) => s + p.boss, 0) || 1;
    const pool = 11 * this.players.length * (won ? 1 : 0.5 * clamp(b.haul / b.goal, 0, 1));
    const top = [...this.players].sort((x, y) => y.boss - x.boss)[0];
    for (const p of this.players) {
      const pts = Math.round((p.boss / total) * pool) + (won && p === top ? 8 : 0);
      p.points += pts;
      p.fish = null;
      p.state = 'end';
      if (pts) this.popup(p.foot.x + p.dir * 60, p.foot.y - 130, `+${pts}`, p.color, 2.6, 46);
      this.ctx.vibrate(p.id, won ? [120, 60, 120, 60, 300] : 300);
    }
    this.phase = 'outro';
    this.wait = 4.6;
    b.over = won ? { top, x0: b.x, y0: b.y, t: 0 } : { t: 0, y0: b.y };
    if (won) {
      this.setBanner(`¡${top.name.toUpperCase()} SE QUEDA LA GUAGUA!`, 'El reparto va según lo que tiró cada uno', 4.4, top.color);
      this.audio.fanfare();
      this.splash(b.x, 60);
      this.shake = 1.4;
    } else {
      this.setBanner('¡SE ESCAPÓ LA GUAGUA!', 'Próxima salida: dentro de cuarenta minutos', 4.4, '#ff7a45');
      this.horn();
    }
  }

  showResults() {
    this.phase = 'results';
    this.finished = true;
    this.banner = null;
    this.audio.fanfare();
    this.syncUi();
  }

  ranking() {
    return [...this.players].sort((a, b) => b.points - a.points || b.best - a.best || b.steals - a.steals);
  }

  // -------------------------------------------------------------------- mandos
  syncUi() {
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'results') {
        const place = this.ranking().indexOf(p) + 1;
        const solo = this.players.length === 1;
        this.ctx.ui(p.id, {
          layout: 'results',
          place,
          title: solo ? (p.points > 45 ? '¡Agüita, vaya caldero! 🍲' : '¡Hoy se come pescado! 🐟') : place === 1 ? '¡Patrón mayor del muelle! 🏆' : place === 2 ? '¡Por una escama!' : 'Hoy toca papas con mojo…',
          text: `${plural(p.points, 'punto', 'puntos')} · ${plural(p.catches, 'pieza', 'piezas')} · ${plural(p.steals, 'robo', 'robos')}`,
        });
      } else {
        this.ctx.ui(p.id, { layout: 'custom', name: 'pesca', key: 'pesca', calib: 1 });
        p.hudKey = '';
        this.sendHud(p);
      }
    }
  }

  /** Qué tiene que hacer ahora mismo este jugador (lo mismo en pantalla y móvil). */
  cue(p) {
    if (this.phase === 'intro') return 'wait';
    if (this.phase === 'outro') return 'end';
    if (p.stun > 0) return 'stun';
    if (p.state !== 'reel') return p.state;
    const m = p.fish?.mode;
    return m === 'warn' || m === 'surge' ? 'stop' : m === 'grab' ? 'grab' : 'reel';
  }

  sendHud(p) {
    if (p.isBot) return;
    const s = this.cue(p);
    const target = this.junkTarget(p);
    const data = {
      s,
      t: Math.round((p.state === 'tangle' ? this.tangleOf(p)?.prog[p.i] ?? 0 : p.T) * 50) / 50,
      n: p.fish ? (p.fish.boss ? 'La guagua' : SPECIES[p.fish.kind]?.name ?? '¡Vaya trasto!') : '',
      v: s === 'bite' ? p.steal?.by?.name ?? '' : s === 'tangle' ? this.tangleOf(p)?.ps.find((q) => q !== p)?.name ?? '' : '',
      p: p.points,
      j: p.junk.length,
      jn: p.junk.length ? JUNK[p.junk[0]].icon : '',
      tg: target ? target.name : '',
      why: p.why || '',
    };
    const key = JSON.stringify(data);
    const changed = s !== p.hudS;
    if (!changed && (this.time < p.hudAt || (key === p.hudKey && this.time < p.hudAt + 0.4))) return;
    p.hudS = s;
    p.hudKey = key;
    p.hudAt = this.time + 0.1; // los hud pueden perderse: se repiten
    this.ctx.hud(p.id, data);
  }

  input(id, data) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !data || typeof data !== 'object') return;
    if ('x' in data) p.input.x = clamp(Number(data.x) || 0, -1, 1);
    if ('y' in data) p.input.y = clamp(Number(data.y) || 0, -1, 1);
    if ('c' in data) {
      p.input.c = clamp(Number(data.c) || 0, 0, 1.5);
      p.input.at = this.time;
    }
    if (data.b === 'cast') this.cast(p, clamp(Number(data.p) || 0, 0, 1));
    else if (data.b === 'tug') this.tug(p);
    else if (data.b === 'junk') this.throwJunk(p);
  }

  // Teclado (jugador 1): espacio lo hace todo (mantener y soltar para lanzar,
  // tocar para clavar, mantener para recoger), WASD mueve el anzuelo y E tira trastos.
  key(e, down) {
    const p = this.players[0];
    const k = e.key.toLowerCase();
    this.keys = this.keys || {};
    if ('wasd'.includes(k)) {
      this.keys[k] = down;
      p.input.x = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      p.input.y = (this.keys.s ? 1 : 0) - (this.keys.w ? 1 : 0);
      p.keyboard = true;
    } else if (k === 'e' && down && !e.repeat) {
      p.keyboard = true;
      this.throwJunk(p);
    } else if (k === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      p.keyboard = true;
      this.keys.space = down;
      if (down && p.state === 'cast') this.charge = 0;
      else if (down) this.tug(p);
      else if (this.charge != null) {
        this.cast(p, this.charge);
        this.charge = null;
      }
    }
  }

  playersChanged() {}

  // ------------------------------------------------------------------ acciones
  hand(p) {
    return { x: p.foot.x + p.dir * 24, y: p.foot.y - 46 };
  }

  /** Punta de la caña; se dobla con la tensión. */
  tip(p) {
    const bend = p.state === 'reel' || p.state === 'tangle' ? 0.25 + p.T * 0.75 : p.state === 'nib' ? 0.12 : 0;
    const back = p.whip > 0 ? Math.sin((p.whip / 0.35) * Math.PI) : 0;
    return { x: p.foot.x + p.dir * (128 - bend * 14 - back * 90), y: p.foot.y - 118 + bend * 48 - back * 20 };
  }

  home(p) {
    const t = this.tip(p);
    p.hook.x = t.x;
    p.hook.y = t.y + 34;
  }

  toCast(p, wait = 0) {
    p.state = 'cast';
    p.fish = null;
    p.steal = null;
    p.T = 0;
    p.over = 0;
    p.cd = wait;
    p.ai.wait = rand(0.5, 1.5);
    this.home(p);
  }

  cast(p, power) {
    if (p.state !== 'cast' || p.cd > 0 || p.stun > 0 || (this.phase !== 'fish' && this.phase !== 'boss')) return;
    const from = this.tip(p);
    const x = clamp(from.x + p.dir * (70 + power * 1130), 300, VW - 300);
    p.state = 'fly';
    p.whip = 0.35;
    p.fly = { x0: from.x, y0: from.y, x1: x, t: 0, dur: 0.45 + power * 0.35, h: 90 + power * 120 };
    this.audio.whoosh();
  }

  tug(p) {
    if (p.stun > 0) return;
    if (p.state === 'bite') return this.hookUp(p);
    if (p.state === 'nib') {
      this.scare(p.lured, 3);
      this.popup(p.hook.x, p.hook.y - 40, '¡MUY PRONTO!', '#fff', 0.9, 26);
      this.backToFish(p, 0.6);
    } else if (p.state === 'fish' && p.cd <= 0) {
      p.hook.y = Math.max(SEA + 24, p.hook.y - 34);
      p.cd = 0.5;
      this.burst(p.hook.x, p.hook.y, ['#bfe8ff'], 5, 60);
    } else return;
    p.whip = 0.2;
  }

  backToFish(p, cd) {
    p.state = 'fish';
    p.lured = null;
    p.steal = null;
    p.cd = cd;
    p.ai.t = 0;
  }

  hookUp(p) {
    p.whip = 0.25;
    p.T = 0.15;
    p.over = 0;
    this.ctx.vibrate(p.id, 60);
    this.audio.dash(0.6);
    if (p.steal) {
      const f = p.steal;
      const victim = f.by;
      p.steal = null;
      if (!victim || victim.fish !== f) return this.backToFish(p, 0.3);
      this.lose(victim, `¡${p.name.toUpperCase()} TE LO ROBÓ!`, false);
      victim.fish = null;
      p.steals++;
      f.by = p;
      f.immune = 2.2;
      this.setMode(f, 'calm', rand(1.4, 2));
      p.fish = f;
      p.state = 'reel';
      this.popup(p.hook.x, p.hook.y - 46, '¡ROBADO!', p.color, 1.5, 44);
      this.audio.item();
      this.shake = Math.min(1, this.shake + 0.4);
      return;
    }
    if (this.phase === 'boss') {
      p.state = 'reel';
      p.fish = this.boss;
      p.grip = -p.dir * (p.i > 1 ? 112 : 180);
      this.popup(p.hook.x, p.hook.y - 40, '¡ENGANCHADA!', p.color, 1, 30);
      return;
    }
    const f = p.lured;
    p.lured = null;
    if (!f) return this.backToFish(p, 0.3);
    this.take(p, f);
    this.popup(p.hook.x, p.hook.y - 46, `¡${SPECIES[f.kind].name.toUpperCase()}!`, p.color, 1.1, 34);
    if (SPECIES[f.kind].ink) {
      this.clouds.push({ x: f.x, y: f.y, t: 4.5 });
      this.audio.squirt();
    }
  }

  take(p, f) {
    f.state = 'hook';
    f.by = p;
    f.immune = 0.8;
    p.fish = f;
    p.state = 'reel';
    f.idle = 0;
    f.grab = 0;
    this.setMode(f, SPECIES[f.kind]?.grab ? 'grab' : 'calm', rand(1.1, 2.2));
  }

  setMode(f, mode, t) {
    f.mode = mode;
    f.modeT = t;
  }

  scare(f, shy) {
    if (!f) return;
    f.state = 'flee';
    f.by = null;
    f.target = null;
    f.shy = shy;
    f.fleeT = shy > 50 ? 99 : 0.9;
    f.dir = f.x > VW / 2 === shy > 50 ? 1 : -1;
  }

  /** Se queda sin lo que tenía. `free`: el pez sigue por ahí. */
  lose(p, why, free = true) {
    const f = p.fish;
    if (f && !f.boss && free) this.scare(f, 4);
    p.fish = null;
    p.steal = null;
    p.lured = null;
    p.state = 'lost';
    p.why = why;
    p.lostT = this.phase === 'boss' ? 0.9 : 1.2;
    p.T = 0;
    this.ctx.vibrate(p.id, 300);
  }

  land(p) {
    const f = p.fish;
    p.fish = null;
    f.by = null;
    f.gone = true;
    const tip = this.tip(p);
    if (f.junk) {
      if (p.junk.length < 3) p.junk.push(f.kind);
      this.popup(tip.x, tip.y - 20, `¡${JUNK[f.kind].icon} pa’ tirar!`, '#ffd166', 1.4, 30);
      this.audio.pop();
      this.flying.push({ junk: f.kind, x: tip.x, y: tip.y + 20, p, t: 0 });
    } else {
      const sp = SPECIES[f.kind];
      const pts = sp.pts * this.mult();
      p.points += pts;
      p.catches++;
      p.best = Math.max(p.best, sp.pts);
      this.popup(tip.x + p.dir * 20, tip.y - 14, `+${pts}`, p.color, 1.6, sp.pts > 4 ? 60 : 46);
      if (sp.pts > 4) this.popup(tip.x + p.dir * 20, tip.y - 66, pick(YAY), '#fff', 1.4, 34);
      this.audio.item();
      if (sp.pts > 4) this.audio.win();
      this.flying.push({ kind: f.kind, x: tip.x, y: tip.y + 20, p, t: 0 });
      this.ctx.vibrate(p.id, [40, 40, 80]);
    }
    this.splash(tip.x + p.dir * 10, 14);
  }

  junkTarget(p) {
    if (!p.junk.length) return null;
    // Si un tiburón va a por tu pescado, el trasto es para él.
    if (p.fish && !p.fish.boss) {
      const s = this.sharks.find((q) => q.prey === p.fish && !q.leave && Math.abs(q.x - p.fish.x) < 420);
      if (s) return s;
    }
    const worth = (q) => q.points * 0.12 + (q.fish ? (q.fish.boss ? q.boss * 0.4 : (SPECIES[q.fish.kind]?.pts ?? 0)) : 0) - (q.guard > 0 ? 50 : 0);
    return this.players.filter((q) => q !== p).sort((a, b) => worth(b) - worth(a))[0] ?? null;
  }

  throwJunk(p) {
    if (p.stun > 0 || (this.phase !== 'fish' && this.phase !== 'boss') || !p.junk.length) return;
    const target = this.junkTarget(p);
    if (!target) return this.audio.denied(); // solo en el muelle y sin tiburón
    const kind = p.junk.shift();
    this.throws.push({ kind, p, target, x0: p.foot.x, y0: p.foot.y - 70, t: 0 });
    this.audio.whoosh();
  }

  junkHit(j) {
    const q = j.target;
    this.audio.smash();
    this.shake = Math.min(1, this.shake + 0.35);
    if (q.shark) {
      q.leave = true;
      q.prey = null;
      this.popup(q.x, q.y - 60, `${JUNK[j.kind].hit} ¡Fuera, bicho!`, j.p.color, 1.5, 36);
      this.splash(q.x, 16);
      return;
    }
    if (q.guard > 0) {
      this.popup(q.foot.x + q.dir * 40, q.foot.y - 120, '¡LA ESQUIVA!', '#fff', 1.1, 30);
      return;
    }
    q.stun = 1.5;
    q.guard = 6;
    if (q.state === 'bite' || q.state === 'nib') {
      this.scare(q.lured, 3);
      this.backToFish(q, 0.5);
    }
    this.popup(q.foot.x + q.dir * 50, q.foot.y - 122, JUNK[j.kind].hit, j.p.color, 1.5, 44);
    this.burst(q.foot.x, q.foot.y - 74, ['#ffde59', '#fff', '#ff7a1a'], 14, 220);
    this.ctx.vibrate(q.id, [150, 50, 150]);
    this.ctx.vibrate(j.p.id, 50);
  }

  // ---------------------------------------------------------------- simulación
  update(dt) {
    this.time += dt;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    for (const p of this.players) {
      p.shown += (p.points - p.shown) * Math.min(1, dt * 6);
      if (this.phase !== 'results') this.sendHud(p);
    }
    this.shake = Math.max(0, this.shake - dt * 2.4);
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
  }

  tick(dt) {
    for (const q of this.particles) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += (q.y < SEA ? 620 : -40) * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const b of this.bubbles) {
      b.y -= b.v * dt;
      if (b.y < SEA + 6) {
        b.y = FLOOR;
        b.x = rand(0, VW);
      }
    }
    for (const f of this.flying) f.t += dt / 0.75;
    for (const f of this.flying) {
      if (f.t < 1 || f.junk) continue;
      f.p.trophies.push(f.kind);
      if (f.p.trophies.length > 4) f.p.trophies.shift();
    }
    this.flying = this.flying.filter((f) => f.t < 1);
    if (this.phase === 'results') return;

    this.wait -= dt;
    if (this.phase === 'intro') {
      this.moveFish(dt);
      if (this.wait <= 0) {
        this.phase = 'fish';
        this.setBanner('¡A PESCAR!', '', 1, '#2ed573');
        this.audio.go();
      }
      return;
    }
    if (this.phase === 'outro') {
      this.boss.over.t += dt;
      if (this.wait <= 0) this.showResults();
      return;
    }

    if (this.phase === 'fish') {
      this.clock += dt;
      const next = PHASES[this.stage + 1];
      if (next && this.clock >= next.t) {
        this.stage++;
        this.setBanner(next.name, next.sub, 2.2, next.color);
        this.audio.fanfare();
        if (this.stage === 2) this.audio.music('lava');
      }
      if (this.clock >= T_BOSS) return this.startBoss();
      if (this.fish.length < this.maxFish() && Math.random() < dt * 2.4) this.spawnFish();
      if (this.trash.length < 3 + this.stage && Math.random() < dt * 0.7) this.spawnTrash();
      this.moveTangles(dt);
    } else this.moveBoss(dt);
    if (this.phase === 'outro') return;
    this.moveSharks(dt);

    for (const p of this.players) {
      if (p.keyboard && p.i === 0) p.c = this.keys?.space ? 0.85 : 0;
      else if (p.isBot || !this.ctx.isConnected(p.id)) this.think(p, dt);
      else p.c = this.time - p.input.at < 0.5 ? p.input.c : 0;
      this.movePlayer(p, dt);
    }
    this.moveFish(dt);
    this.moveTrash(dt);
    for (const c of this.clouds) c.t -= dt;
    this.clouds = this.clouds.filter((c) => c.t > 0);
    for (const j of [...this.throws]) {
      j.t += dt / 0.7;
      if (j.t < 1) continue;
      this.throws.splice(this.throws.indexOf(j), 1);
      this.junkHit(j);
    }
    if (this.charge != null) this.charge = (this.charge + dt * 0.8) % 1;
  }

  movePlayer(p, dt) {
    p.cd = Math.max(0, p.cd - dt);
    p.guard = Math.max(0, p.guard - dt);
    p.tangleCd = Math.max(0, p.tangleCd - dt);
    p.whip = Math.max(0, (p.whip || 0) - dt);
    if (p.stun > 0) {
      p.stun = Math.max(0, p.stun - dt);
      p.c = 0;
    }
    p.angle += p.c * 13 * dt;
    p.click += p.c * dt;
    if (p.click > 0.11) {
      p.click = 0;
      if (p.state === 'reel' || p.state === 'tangle') this.audio.tone({ freq: 900 + p.T * 900 + p.i * 60, dur: 0.02, type: 'square', vol: 0.035 });
    }
    const h = p.hook;
    switch (p.state) {
      case 'cast':
        this.home(p);
        break;
      case 'fly': {
        const f = p.fly;
        f.t = Math.min(1, f.t + dt / f.dur);
        h.x = f.x0 + (f.x1 - f.x0) * f.t;
        h.y = f.y0 + (SEA + 6 - f.y0) * f.t - Math.sin(f.t * Math.PI) * f.h;
        if (f.t >= 1) {
          this.splash(h.x, 10);
          this.audio.splash();
          p.sink = SEA + 120;
          p.empty = 0;
          this.backToFish(p, 0.15);
        }
        break;
      }
      case 'fish':
        this.moveHook(p, dt);
        break;
      case 'nib':
        p.t -= dt;
        h.y += Math.sin(this.time * 34) * 26 * dt;
        if (p.t <= 0) this.bite(p, SPECIES[p.lured?.kind]?.win ?? 1);
        break;
      case 'bite': {
        p.t -= dt;
        if (p.steal) {
          const f = p.steal;
          if (!f.by || Math.hypot(f.x - h.x, f.y - h.y) > 190 || f.y < SEA) {
            this.backToFish(p, 0.4);
            break;
          }
          h.x += (f.x - h.x) * Math.min(1, dt * 7);
          h.y += (f.y - h.y) * Math.min(1, dt * 7);
        } else if (this.boss) {
          h.x += (this.boss.x + (p.lure || 0) - h.x) * Math.min(1, dt * 6);
          h.y += (this.boss.y - 92 - h.y) * Math.min(1, dt * 6);
        }
        if (p.t > 0) break;
        if (p.lured) {
          this.scare(p.lured, 3);
          this.popup(h.x, h.y - 40, '¡SE FUE!', '#fff', 1, 28);
        }
        this.backToFish(p, this.boss ? 0.4 : 0.7);
        break;
      }
      case 'reel':
        this.reel(p, dt);
        break;
      case 'lost':
        p.lostT -= dt;
        if (p.lostT <= 0) {
          p.why = '';
          this.toCast(p, 0.1);
        }
        break;
    }
  }

  moveHook(p, dt) {
    const h = p.hook;
    if (this.boss) {
      // La guagua se traga cualquier anzuelo: aquí ya no hay que buscar.
      const b = this.boss;
      if (p.lure == null) p.lure = -p.dir * rand(110, 180);
      const dx = b.x + p.lure - h.x;
      const dy = b.y - 92 - h.y;
      const d = Math.hypot(dx, dy) || 1;
      const v = Math.min(d, 620 * dt);
      h.x += (dx / d) * v;
      h.y += (dy / d) * v;
      if (d < 20 && p.cd <= 0) this.bite(p, 2.2);
      return;
    }
    p.empty = p.c > 0.55 ? p.empty + dt : 0;
    if (p.empty > 0.35) {
      // Recoger en vacío para volver a lanzar.
      const t = this.tip(p);
      const d = Math.hypot(t.x - h.x, t.y - h.y) || 1;
      h.x += ((t.x - h.x) / d) * 620 * p.c * dt;
      h.y += ((t.y - h.y) / d) * 620 * p.c * dt;
      if (d < 60 || h.y < SEA) this.toCast(p, 0.35);
      return;
    }
    const drift = Math.sin(this.time * 0.7 + p.i) * 14 * (1 + this.stage);
    h.x = clamp(h.x + (p.input.x * 270 + drift) * dt, 270, VW - 270);
    if (Math.abs(p.input.y) > 0.12) p.sink = 0;
    const sink = p.sink && h.y < p.sink ? 130 : 0;
    h.y = clamp(h.y + (p.input.y * 270 + sink) * dt, SEA + 26, FLOOR - 26);
    if (p.cd > 0) return;

    // ¿Hay pescado ajeno a tiro?
    for (const q of this.players) {
      const f = q.fish;
      if (q === p || !f || f.boss || f.junk || f.immune > 0 || q.state !== 'reel' || f.y < SEA + 14) continue;
      if (Math.hypot(f.x - h.x, f.y - h.y) > 62) continue;
      if (p.lured) this.scare(p.lured, 1);
      p.lured = null;
      p.steal = f;
      this.bite(p, 1.1);
      this.ctx.vibrate(q.id, [50, 40, 50]);
      return;
    }
    for (const j of this.trash) {
      if (j.by || Math.hypot(j.x - h.x, j.y - h.y) > 34) continue;
      if (p.lured) this.scare(p.lured, 1);
      p.lured = null;
      this.take(p, j);
      this.popup(h.x, h.y - 40, `¡UNA ${j.kind.toUpperCase()}!`, '#ffd166', 1.1, 30);
      this.audio.boing();
      return;
    }
    if (p.lured) return;
    let best = null;
    let bd = 175;
    for (const f of this.fish) {
      if (f.state !== 'swim' || f.shy > 0) continue;
      const d = Math.hypot(f.x - h.x, f.y - h.y);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    if (best) {
      best.state = 'lure';
      best.target = p;
      best.lureT = 3;
      p.lured = best;
    }
  }

  bite(p, t) {
    p.state = 'bite';
    p.t = p.t0 = t;
    p.ai.wait = rand(0.4, 0.95);
    p.ai.miss = Math.random() < 0.2;
    this.ctx.vibrate(p.id, [90, 40, 90, 40, 200]);
    this.audio.tone({ freq: 880 + p.i * 110, dur: 0.09, type: 'square', vol: 0.16 });
    this.audio.tone({ freq: 1320 + p.i * 110, dur: 0.14, type: 'square', vol: 0.16, delay: 0.09 });
    this.splash(p.hook.x, 6);
  }

  reel(p, dt) {
    const f = p.fish;
    if (f.boss) return this.reelBoss(p, dt);
    const sp = SPECIES[f.kind] || { str: 0.15, w: 0.8 };
    f.immune = Math.max(0, f.immune - dt);
    const surge = f.mode === 'surge';
    f.modeT -= dt;
    if (f.mode === 'grab') {
      f.grab += p.c * dt;
      f.x += Math.sin(this.time * 40) * 30 * p.c * dt;
      if (f.grab > 1) {
        this.setMode(f, 'calm', rand(2, 3));
        this.popup(f.x, f.y - 46, '¡SE SOLTÓ!', '#fff', 0.9, 28);
        this.audio.boing();
      }
    } else if (f.modeT <= 0 && !f.junk) {
      if (f.mode === 'calm') {
        this.setMode(f, 'warn', 0.65);
        this.ctx.vibrate(p.id, 80);
      } else if (f.mode === 'warn') this.setMode(f, 'surge', rand(0.8, 1.1) + sp.str * 0.35);
      else this.setMode(f, 'calm', rand(1.3, 2.3));
    }

    // Tensión: girar en verde casi no carga; girar en rojo la dispara.
    this.tension(p, p.c * (surge ? 1.55 * sp.str + 0.2 : 0.42) + (surge ? 0.24 : 0.06), dt);
    if (p.over > 0.25) {
      this.popup(f.x, f.y - 40, '¡SE PARTIÓ!', '#ff4757', 1.4, 40);
      this.snap(p);
      return this.lose(p, '¡SE PARTIÓ!');
    }

    // Dejarlo mucho rato sin girar también lo pierde.
    f.idle = p.c < 0.05 && f.mode === 'calm' && p.stun <= 0 ? f.idle + dt : Math.max(0, f.idle - dt * 2);
    if (f.idle > 4.5 && !f.junk) return this.lose(p, '¡SE SOLTÓ!');

    const t = this.tip(p);
    const dx = t.x - f.x;
    const dy = t.y + 26 - f.y;
    const d = Math.hypot(dx, dy) || 1;
    let v = f.mode === 'grab' ? 0 : (p.c * 410) / sp.w;
    if (surge) v = v * 0.25 - 120 * sp.str;
    else if (p.stun > 0) v = -70 * sp.str;
    const wob = f.y > SEA + 20 ? Math.sin(this.time * (surge ? 17 : 7) + f.p) * (surge ? 130 : 40) : 0;
    f.x = clamp(f.x + ((dx / d) * v - (dy / d) * wob) * dt, 40, VW - 40);
    f.y = clamp(f.y + ((dy / d) * v + (dx / d) * wob * 0.6) * dt, t.y, FLOOR - 24);
    if (surge && f.y < SEA + 30) f.y = SEA + 30;
    f.dir = surge ? -Math.sign(dx) || 1 : Math.sign(dx) || 1;
    if (f.y < SEA + 8 && !f.out) {
      f.out = true;
      this.splash(f.x, 14);
    }
    p.hook.x = f.x;
    p.hook.y = f.y;
    if (d < 40) {
      this.land(p);
      this.toCast(p, 0.35);
    }
  }

  tension(p, want, dt) {
    p.T += (want - p.T) * (1 - Math.exp(-dt * (want > p.T ? 2.1 : 4.5)));
    p.T = clamp(p.T, 0, 1.15);
    p.over = p.T >= 1 ? p.over + dt : 0;
  }

  snap(p) {
    this.audio.tone({ freq: 1800, to: 200, dur: 0.18, type: 'sawtooth', vol: 0.2 });
    this.audio.clack(1);
    this.shake = Math.min(1, this.shake + 0.3);
    p.whip = 0.35;
  }

  // --- La guagua: verde tiran todos, con PARADA SOLICITADA no tira nadie.
  reelBoss(p, dt) {
    const b = this.boss;
    const surge = b.mode === 'surge';
    this.tension(p, p.c * (surge ? 1.6 : 0.42) + (surge ? 0.2 : 0.1), dt);
    p.hook.x = b.x + p.grip;
    p.hook.y = b.y - 92;
    if (p.over > 0.25) {
      this.popup(p.hook.x, p.hook.y - 40, '¡SE PARTIÓ!', p.color, 1.2, 36);
      this.snap(p);
      return this.lose(p, '¡SE PARTIÓ!');
    }
    if (surge) return;
    p.boss += p.c * dt;
    b.haul += p.c * dt;
  }

  moveBoss(dt) {
    const b = this.boss;
    b.t += dt;
    b.modeT -= dt;
    if (b.modeT <= 0) {
      if (b.mode === 'calm') {
        this.bossMode('warn', 0.6);
        this.audio.tone({ freq: 1200, dur: 0.12, type: 'sine', vol: 0.3 });
        this.audio.tone({ freq: 950, dur: 0.25, type: 'sine', vol: 0.3, delay: 0.13 });
        for (const p of this.players) this.ctx.vibrate(p.id, 120);
      } else if (b.mode === 'warn') this.bossMode('surge', rand(1.3, 2));
      else {
        this.bossMode('calm', rand(2.2, 3.6));
        this.horn();
      }
    }
    if (b.mode === 'surge') b.haul = Math.max(0, b.haul - 0.1 * this.players.length * dt);
    const pull = this.players.reduce((s, p) => s + (p.fish === b && b.mode === 'calm' ? -p.dir * p.c : 0), 0);
    const u = clamp(b.haul / b.goal, 0, 1);
    const jolt = b.mode === 'surge' ? Math.sin(this.time * 26) * 26 : 0;
    b.x += (VW / 2 + pull * 150 + jolt - b.x) * dt * 1.6;
    b.y += (715 - u * 335 + (b.mode === 'surge' ? 34 : 0) - b.y) * dt * 1.7;
    if (b.haul >= b.goal) this.endBoss(true);
    else if (this.wait <= 0) this.endBoss(false);
  }

  bossMode(mode, t) {
    this.setMode(this.boss, mode, t);
  }

  horn() {
    for (const [f, d] of [[233, 0], [294, 0], [233, 0.28], [294, 0.28]]) this.audio.tone({ freq: f, dur: 0.22, type: 'sawtooth', vol: 0.14, delay: d });
  }

  // ------------------------------------------------------------------- fauna
  spawnFish(anywhere) {
    const mix = MIX[this.stage];
    let r = Math.random() * Object.values(mix).reduce((a, b) => a + b, 0);
    let kind = 'bocinegro';
    for (const k of KINDS) {
      r -= mix[k];
      if (r < 0) {
        kind = k;
        break;
      }
    }
    const sp = SPECIES[kind];
    const dir = pick([-1, 1]);
    const y = rand(...sp.y);
    this.fish.push({ kind, dir, x: anywhere ? rand(320, VW - 320) : dir > 0 ? -80 : VW + 80, y, y0: y, p: rand(0, 6), v: sp.v * rand(0.8, 1.25), state: 'swim', shy: 0, turn: rand(3, 9) });
  }

  spawnTrash(anywhere) {
    const dir = pick([-1, 1]);
    this.trash.push({ junk: true, kind: pick(Object.keys(JUNK)), x: anywhere ? rand(400, 1200) : dir > 0 ? -40 : VW + 40, y: rand(440, 760), dir, p: rand(0, 6) });
  }

  moveTrash(dt) {
    for (const j of this.trash) {
      if (j.by) continue;
      if (j.state === 'flee') j.state = 'swim'; // se soltó de una caña: vuelve a la deriva
      j.x += j.dir * 26 * dt;
      j.y = clamp(j.y + Math.sin(this.time + j.p) * 10 * dt, SEA + 40, FLOOR - 30);
      j.out = false;
      if (j.x < -60 || j.x > VW + 60) j.gone = true;
    }
    this.trash = this.trash.filter((j) => !j.gone);
  }

  moveFish(dt) {
    const speed = 1 + this.stage * 0.18;
    for (const f of this.fish) {
      if (f.by) continue;
      f.out = false;
      f.shy = Math.max(0, f.shy - dt);
      const sp = SPECIES[f.kind];
      if (f.state === 'flee') {
        f.fleeT -= dt;
        f.x += f.dir * 330 * dt;
        f.y = clamp(f.y + (f.y < SEA + 60 ? 260 : 40) * dt, 0, FLOOR - 20);
        if (f.fleeT <= 0) {
          f.state = 'swim';
          f.y0 = clamp(f.y, ...sp.y);
        }
        if (f.x < -120 || f.x > VW + 120) f.gone = true;
        continue;
      }
      if (f.state === 'lure') {
        const p = f.target;
        const h = p.hook;
        f.lureT -= dt;
        const d = Math.hypot(h.x - f.x, h.y - f.y);
        if (p.lured !== f || (p.state !== 'fish' && p.state !== 'nib' && p.state !== 'bite') || f.lureT < 0 || (p.state === 'fish' && d > 230)) {
          if (p.lured === f && p.state === 'fish') p.lured = null;
          f.state = 'swim';
          f.y0 = f.y;
          f.shy = 1.2;
          continue;
        }
        f.dir = Math.sign(h.x - f.x) || f.dir;
        const stop = sp.len * 0.45;
        if (d > stop) {
          const v = (sp.v * 1.3 + 70) * speed;
          f.x += ((h.x - f.x) / d) * v * dt;
          f.y += ((h.y - f.y) / d) * v * dt;
        } else if (p.state === 'fish' && p.cd <= 0) {
          p.state = 'nib';
          p.t = sp.picky ? rand(0.7, 1.5) : rand(0.12, 0.45);
          f.lureT = 9;
          if (sp.picky) this.ctx.vibrate(p.id, [25, 90, 25]);
        }
        continue;
      }
      // Nadar: cada bicho a su aire.
      f.turn -= dt;
      if (f.turn <= 0) {
        f.turn = rand(3, 9);
        if (f.x > 300 && f.x < VW - 300) f.dir *= -1;
      }
      const gait = f.kind === 'choco' ? Math.max(0.2, Math.sin(this.time * 2.4 + f.p) * 2) : 1; // el choco va a chorros
      f.x += f.dir * f.v * speed * gait * dt;
      f.y0 = clamp(f.y0, ...sp.y);
      f.y += (f.y0 + Math.sin(this.time * 1.3 + f.p) * (f.kind === 'pulpo' ? 3 : 16) - f.y) * dt * 1.5;
      // Con tres, quien pesca solo a la derecha jugaría con ventaja: los peces le quedan más lejos.
      const right = this.players.length === 3 ? VW - 470 : VW - 150;
      if ((f.x < 150 && f.dir < 0) || (f.x > right && f.dir > 0)) f.dir *= -1;
    }
    this.fish = this.fish.filter((f) => !f.gone);
  }

  moveSharks(dt) {
    if (this.stage > 0 && !this.boss) {
      this.sharkIn -= dt;
      const max = this.stage === 2 && this.players.length > 1 ? 2 : 1;
      if (this.sharkIn <= 0 && this.sharks.length < max) {
        this.sharkIn = this.stage === 2 ? rand(4, 7) + (this.players.length < 2 ? 6 : 0) : rand(9, 13);
        const dir = pick([-1, 1]);
        this.sharks.push({ shark: true, x: dir > 0 ? -160 : VW + 160, y: rand(430, 600), dir, t: 0, hungry: rand(9, 13), bite: 0 });
        this.audio.tone({ freq: 82, dur: 0.3, type: 'sawtooth', vol: 0.3 });
        this.audio.tone({ freq: 87, dur: 0.3, type: 'sawtooth', vol: 0.3, delay: 0.35 });
      }
    }
    for (const s of this.sharks) {
      s.t += dt;
      s.bite = Math.max(0, s.bite - dt);
      if (s.t > s.hungry) s.leave = true;
      if (s.leave) {
        s.x += s.dir * 420 * dt;
        s.prey = null;
        if (s.x < -200 || s.x > VW + 200) s.gone = true;
        continue;
      }
      if (!s.prey || !s.prey.by || s.prey.y < SEA + 20) {
        const prey = this.players.filter((p) => p.state === 'reel' && p.fish && !p.fish.junk && !p.fish.boss && p.fish.y > SEA + 40).map((p) => p.fish);
        prey.sort((a, b) => SPECIES[b.kind].pts * 60 - Math.hypot(b.x - s.x, b.y - s.y) - (SPECIES[a.kind].pts * 60 - Math.hypot(a.x - s.x, a.y - s.y)));
        s.prey = prey[0] || null;
        if (s.prey) this.ctx.vibrate(s.prey.by.id, [40, 40, 40, 40]);
      }
      let tx = s.x + s.dir * 100;
      let ty = 520 + Math.sin(s.t) * 90;
      if (s.prey) {
        tx = s.prey.x;
        ty = s.prey.y;
      } else if ((s.x > VW - 200 && s.dir > 0) || (s.x < 200 && s.dir < 0)) s.dir *= -1;
      const d = Math.hypot(tx - s.x, ty - s.y) || 1;
      const v = s.prey ? 180 + this.stage * 20 : 130;
      if (s.prey) s.dir = Math.abs(tx - s.x) > 14 ? Math.sign(tx - s.x) : s.dir;
      s.x += ((tx - s.x) / d) * v * dt;
      s.y = clamp(s.y + ((ty - s.y) / d) * v * dt, SEA + 52, FLOOR - 50);
      if (s.prey && Math.hypot(s.prey.x - (s.x + s.dir * 60), s.prey.y - s.y) < 62) {
        const f = s.prey;
        const p = f.by;
        f.gone = true;
        s.bite = 0.5;
        s.leave = true;
        this.eaten = (this.eaten || 0) + 1;
        this.popup(f.x, f.y - 60, '¡ÑAM!', '#fff', 1.4, 58);
        this.burst(f.x, f.y, ['#fff', '#ff6b6b', '#bfe8ff'], 18, 170);
        this.audio.munch();
        this.shake = Math.min(1, this.shake + 0.5);
        this.lose(p, '¡SE LO COMIÓ!', false);
        f.by = null;
      }
    }
    this.sharks = this.sharks.filter((s) => !s.gone);
  }

  // --- Liñas enredadas: gana el que más rápido gire.
  tangleOf(p) {
    return this.tangles.find((t) => t.ps.includes(p));
  }

  moveTangles(dt) {
    const wet = (p) => p.state === 'reel' && p.fish && !p.fish.junk && p.tangleCd <= 0 && p.stun <= 0;
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i];
        const b = this.players[j];
        if (!wet(a) && !wet(b)) continue;
        const ok = (p) => wet(p) || (p.state === 'fish' && p.tangleCd <= 0);
        if (!ok(a) || !ok(b)) continue;
        const x = cross(this.tip(a), a.hook, this.tip(b), b.hook);
        if (!x || x.y < SEA + 10 || Math.random() > dt * 1.5) continue;
        this.tangles.push({ ps: [a, b], prog: { [a.i]: 0, [b.i]: 0 }, t: 5, x: x.x, y: x.y, fish: { [a.i]: a.fish, [b.i]: b.fish } });
        for (const p of [a, b]) {
          if (p.lured) this.scare(p.lured, 1);
          p.lured = null;
          p.state = 'tangle';
          p.T = 0.3;
          this.ctx.vibrate(p.id, [60, 30, 60, 30, 60]);
        }
        this.popup(x.x, x.y - 60, '¡ENREDO!', '#e29bff', 1.4, 50);
        this.audio.boing();
        this.tangled = (this.tangled || 0) + 1;
      }
    }
    for (const t of this.tangles) {
      t.t -= dt;
      const [a, b] = t.ps;
      for (const p of t.ps) {
        t.prog[p.i] = Math.min(1, t.prog[p.i] + (p.c * dt) / 1.9);
        const f = p.fish;
        if (f) {
          f.immune = 1;
          f.x += Math.sin(this.time * 19 + p.i) * 60 * dt;
          p.hook.x = f.x;
          p.hook.y = f.y;
        }
      }
      const pa = t.prog[a.i];
      const pb = t.prog[b.i];
      if (pa < 1 && pb < 1 && t.t > 0) continue;
      t.done = true;
      const win = pa === pb ? pick([a, b]) : pa > pb ? a : b;
      const lose = win === a ? b : a;
      const prize = lose.fish;
      win.tangleCd = 9;
      lose.tangleCd = 9;
      if (!win.fish && prize) {
        // Quien desenreda sin pieza se lleva la del otro.
        prize.by = win;
        win.fish = prize;
        win.steals++;
        this.lose(lose, `¡SE LO LLEVA ${win.name.toUpperCase()}!`, false);
      } else this.lose(lose, '¡TE LIARON!');
      this.popup(t.x, t.y - 50, `¡GANA ${win.name.toUpperCase()}!`, win.color, 1.5, 40);
      this.audio.item();
      win.T = 0.2;
      if (win.fish) {
        win.state = 'reel';
        win.fish.immune = 1.5;
        this.setMode(win.fish, 'calm', rand(1.6, 2.4));
      } else this.backToFish(win, 0.3);
    }
    this.tangles = this.tangles.filter((t) => !t.done);
  }

  // ------------------------------------------------------------------------ IA
  think(p, dt) {
    const ai = p.ai;
    p.input.x = 0;
    p.input.y = 0;
    p.c = 0;
    if (p.stun > 0) return;
    ai.wait -= dt;
    ai.junk -= dt;
    if (ai.junk <= 0 && p.junk.length) {
      const t = this.junkTarget(p);
      if (t && (t.shark || t.fish) && !(t.guard > 0)) {
        this.throwJunk(p);
        ai.junk = rand(6, 14);
      }
    }
    switch (p.state) {
      case 'cast': {
        if (ai.wait > 0 || p.cd > 0) return;
        const t = this.pickFish(p);
        const from = this.tip(p);
        const want = t ? (Math.abs(t.x - from.x) - 70) / 1130 : rand(0.2, 0.7);
        this.cast(p, clamp(want + rand(-0.09, 0.09), 0.02, 1));
        ai.give = rand(5, 8);
        break;
      }
      case 'fish': {
        ai.t = (ai.t || 0) + dt;
        if (this.boss) return;
        if (ai.t > ai.give) {
          p.c = 0.9;
          return;
        }
        // Robar si pasa algo bueno cerca; si no, a por el mejor pez.
        ai.think = (ai.think || 0) - dt;
        if (ai.think <= 0 || !ai.goal || ai.goal.gone) {
          ai.think = rand(0.4, 0.8);
          const prey = this.players.map((q) => (q !== p && q.state === 'reel' ? q.fish : null)).filter((f) => f && !f.junk && !f.boss && Math.hypot(f.x - p.hook.x, f.y - p.hook.y) < 330);
          ai.goal = prey[0] && Math.random() < 0.6 ? prey[0] : p.lured || this.pickFish(p, p.hook);
        }
        if (!ai.goal) return;
        const k = 0.008 * ai.skill;
        p.input.x = clamp((ai.goal.x - p.hook.x) * k, -0.85, 0.85);
        p.input.y = clamp((ai.goal.y - p.hook.y) * k, -0.85, 0.85);
        break;
      }
      case 'bite':
        if (ai.wait <= 0 && !ai.miss) this.tug(p);
        break;
      case 'tangle':
        p.c = ai.crank * 0.95;
        break;
      case 'reel': {
        const mode = p.fish.mode;
        if (mode !== ai.mode) {
          ai.mode = mode;
          ai.rt = rand(0.3, 0.75);
          if (mode === 'warn') ai.fool = Math.random() < 0.2; // a veces se emociona y no para
        }
        ai.rt -= dt;
        if (ai.rt <= 0) ai.eff = mode;
        const stop = ai.eff === 'warn' || ai.eff === 'surge';
        p.c = stop ? (ai.fool ? ai.crank : 0) : ai.crank * ai.skill;
        break;
      }
    }
  }

  pickFish(p, from) {
    let best = null;
    let bs = -Infinity;
    const at = from || { x: p.foot.x + p.dir * 480, y: 520 };
    for (const f of this.fish) {
      if (f.state !== 'swim' || f.shy > 0 || f.x < 290 || f.x > VW - 290) continue;
      const s = SPECIES[f.kind].pts * 45 - Math.hypot(f.x - at.x, f.y - at.y) * (from ? 1 : 0.5) + rand(0, 120);
      if (s > bs) {
        bs = s;
        best = f;
      }
    }
    return best;
  }

  // ----------------------------------------------------------------- efectos
  popup(x, y, text, color, t = 1.1, size = 34) {
    this.popups.push({ x: clamp(x, 130, VW - 130), y: Math.max(y, 158), text, color, t, t0: t, size });
    if (this.popups.length > 9) this.popups.shift();
  }

  burst(x, y, colors, n, v) {
    for (let i = 0; i < n && this.particles.length < 320; i++) {
      const a = rand(0, TAU);
      const life = rand(0.3, 0.7);
      this.particles.push({ x, y, vx: Math.cos(a) * v * rand(0.3, 1), vy: Math.sin(a) * v * rand(0.3, 1), life, max: life, color: colors[i % colors.length], r: rand(2.5, 7) });
    }
  }

  splash(x, n) {
    for (let i = 0; i < n && this.particles.length < 320; i++) {
      const life = rand(0.35, 0.8);
      this.particles.push({ x: x + rand(-14, 14), y: SEA - 2, vx: rand(-120, 120), vy: -rand(120, 260 + n * 5), life, max: life, color: pick(['#fff', '#cdeeff', '#8fd3f0']), r: rand(3, 7) });
    }
  }

  // ------------------------------------------------------------------ dibujo
  wave(x) {
    const a = 4 + this.stage * 3 + (this.phase === 'boss' ? 6 : 0);
    return SEA + Math.sin(x * 0.013 + this.time * 1.9) * a + Math.sin(x * 0.031 - this.time * 1.3) * a * 0.5;
  }

  render(g, w, h) {
    const s = Math.min(w / VW, h / VH);
    this.pad = { x: (w / s - VW) / 2, y: (h / s - VH) / 2 };
    const t = this.time;
    g.save();
    g.translate(w / 2 - (VW * s) / 2, h / 2 - (VH * s) / 2);
    g.scale(s, s);
    g.save();
    if (this.shake > 0) g.translate(rand(-1, 1) * this.shake * 10, rand(-1, 1) * this.shake * 10);
    this.drawSky(g, t);
    this.drawSea(g, t);
    for (const j of this.trash) this.drawTrash(g, j, t);
    for (const f of this.fish) if (!f.by) this.drawSwimmer(g, f, t);
    if (this.boss) this.drawBoss(g, t);
    for (const k of this.sharks) drawShark(g, k, t);
    this.drawPiers(g);
    for (const p of this.players) this.drawLine(g, p, t);
    for (const p of this.players) if (p.fish && !p.fish.boss) (p.fish.junk ? this.drawTrash(g, p.fish, t) : this.drawSwimmer(g, p.fish, t));
    this.drawClouds(g);
    this.drawSurface(g, t);
    for (const p of this.players) this.drawHook(g, p, t);
    for (const p of [...this.players].sort((a, b) => a.foot.y - b.foot.y)) this.drawAngler(g, p, t);
    for (const k of this.tangles) this.drawTangle(g, k, t);
    for (const f of this.flying) this.drawFlying(g, f);
    for (const j of this.throws) this.drawThrow(g, j);
    for (const q of this.particles) {
      g.globalAlpha = clamp((q.life / q.max) * 1.6, 0, 1);
      disc(g, q.x, q.y, q.r, q.color);
    }
    g.globalAlpha = 1;
    for (const p of this.players) this.drawCue(g, p, t);
    for (const q of this.popups) {
      const f = q.t / q.t0;
      const pop = 1 + Math.max(0, f - 0.85) * 3;
      g.globalAlpha = Math.min(1, f * 3);
      label(g, q.text, q.x, q.y - (1 - f) * 44, q.size * pop, q.color);
      g.globalAlpha = 1;
    }
    g.restore();
    if (this.phase !== 'results') this.drawHud(g, t);
    if (this.phase === 'outro') g.translate(0, 170); // debajo de la guagua aparcada
    drawBanner(g, VW, VH * 0.98, this.banner);
    g.restore();
    if (this.phase === 'results') drawPodium(g, w, h, '🎣 ¡A LA CALDERA! 🎣', this.ranking(), (p) => `${p.points} pts · ${plural(p.catches, 'pieza', 'piezas')} · ${plural(p.steals, 'robo', 'robos')}`);
  }

  drawSky(g, t) {
    const { x: px, y: py } = this.pad;
    const mood = this.phase === 'boss' || this.phase === 'outro' ? 3 : this.stage;
    this.mood = (this.mood ?? 0) + (mood - (this.mood ?? 0)) * 0.03;
    const m = this.mood;
    const sky = g.createLinearGradient(0, -py, 0, SEA);
    sky.addColorStop(0, ramp(['#2f8fd8', '#4a78c9', '#d5562f', '#171238'], m));
    sky.addColorStop(0.65, ramp(['#8fd2f5', '#a9c4e8', '#ff9d52', '#4b2a6b'], m));
    sky.addColorStop(1, ramp(['#e2f6ff', '#f4dcc4', '#ffd98a', '#a8486e'], m));
    g.fillStyle = sky;
    g.fillRect(-px - 20, -py - 20, VW + px * 2 + 40, SEA + py + 40);
    // Sol que se va poniendo.
    const sy = 96 + m * 78;
    disc(g, 1060, sy, 92, 'rgba(255,236,170,0.22)');
    disc(g, 1060, sy, 54, ramp(['#fff6cf', '#ffe9a8', '#fff0b0', '#ffb07a'], m));
    // El Teide a lo lejos y las casas de colores del risco.
    g.fillStyle = ramp(['#8fa3c9', '#8d93bd', '#8c4b5e', '#33204f'], m);
    g.beginPath();
    g.moveTo(420, SEA);
    g.quadraticCurveTo(690, 262, 772, 168);
    g.lineTo(828, 168);
    g.quadraticCurveTo(900, 256, 1190, SEA);
    g.fill();
    g.fillStyle = ramp(['#eef4ff', '#efe9ff', '#ffc7a0', '#6d5390'], m);
    g.beginPath();
    g.moveTo(748, 194);
    g.lineTo(772, 168);
    g.lineTo(828, 168);
    g.lineTo(847, 192);
    g.lineTo(818, 184);
    g.lineTo(798, 202);
    g.lineTo(778, 186);
    g.fill();
    g.fillStyle = ramp(['#6f7f5c', '#6e7560', '#5e3a3a', '#241a3a'], m);
    for (const d of [1, -1]) {
      const X = (v) => (d > 0 ? v : VW - v);
      g.beginPath();
      g.moveTo(X(-px - 20), SEA);
      g.lineTo(X(-px - 20), 140);
      g.quadraticCurveTo(X(220), 150, X(330), 262);
      g.quadraticCurveTo(X(420), 312, X(500), SEA);
      g.fill();
    }
    const cols = ['#ff7a6b', '#ffd166', '#7fd1c7', '#f5f0e6', '#8fb7ff', '#ff9ec4'];
    for (let i = 0; i < 22; i++) {
      const side = i % 2 ? 1 : -1;
      const k = i >> 1;
      const x0 = 14 + (k % 6) * 62 + (k > 5 ? 26 : 0);
      const y = 206 + (k > 5 ? 44 : 0) + (k % 6) * 13;
      const x = side < 0 ? x0 : VW - x0 - 44;
      g.fillStyle = m > 1.6 ? shade(cols[i % 6], -0.5) : cols[i % 6];
      g.fillRect(x, y, 44, SEA - y);
      g.fillStyle = m > 1.6 ? '#ffe08a' : 'rgba(30,40,70,0.55)';
      g.fillRect(x + 8, y + 10, 9, 12);
      g.fillRect(x + 27, y + 10, 9, 12);
    }
    // Mar del horizonte: asoma en los valles de las olas.
    g.fillStyle = ramp(['#1f8fb8', '#2787ab', '#a4586a', '#43306e'], m);
    g.fillRect(-px - 20, SEA - 4, VW + px * 2 + 40, 60);
    // Pardelas.
    g.strokeStyle = m > 2 ? '#d8c8ff' : '#33415c';
    g.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const x = ((t * (26 + i * 5) + i * 390) % (VW + 200)) - 100;
      const y = 110 + i * 19 + Math.sin(t + i) * 9;
      const f = Math.sin(t * 6 + i * 2) * 7;
      g.beginPath();
      g.moveTo(x - 15, y - f);
      g.quadraticCurveTo(x - 6, y - 5, x, y);
      g.quadraticCurveTo(x + 6, y - 5, x + 15, y - f);
      g.stroke();
    }
  }

  wavePath(g, off) {
    const { x: px, y: py } = this.pad;
    g.beginPath();
    g.moveTo(-px - 20, VH + py + 20);
    for (let x = -px - 20; x <= VW + px + 40; x += 28) g.lineTo(x, this.wave(x + off) + off * 0.05);
    g.lineTo(VW + px + 40, VH + py + 20);
    g.closePath();
  }

  drawSea(g, t) {
    const { x: px, y: py } = this.pad;
    const m = this.mood;
    const sea = g.createLinearGradient(0, SEA, 0, FLOOR + 30);
    sea.addColorStop(0, ramp(['#38b6d6', '#2f9cc2', '#c9705a', '#5a3a7d'], m));
    sea.addColorStop(0.35, ramp(['#1a86b5', '#17719f', '#5f4a78', '#2f2a66'], m));
    sea.addColorStop(1, ramp(['#0b3a63', '#0a3156', '#1d2550', '#120f33'], m));
    this.wavePath(g, 0);
    g.fillStyle = sea;
    g.fill();
    // Rayos de luz.
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 7; i++) {
      const x = 140 + i * 230 + Math.sin(t * 0.3 + i) * 40;
      g.beginPath();
      g.moveTo(x, SEA + 12);
      g.lineTo(x + 70, SEA + 12);
      g.lineTo(x - 60, FLOOR);
      g.lineTo(x - 190, FLOOR);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 2;
    for (const b of this.bubbles) {
      g.beginPath();
      g.arc(b.x + Math.sin(t * 2 + b.r * 9) * 4, b.y, b.r, 0, TAU);
      g.stroke();
    }
    // Fondo de piedra volcánica, algas y… una parada de guagua.
    for (const r of this.rocks) disc(g, r.x, FLOOR + 22, r.r * 1.5, r.c, r.r * 0.8);
    g.fillStyle = '#161a2b';
    g.fillRect(-px - 20, FLOOR + 14, VW + px * 2 + 40, VH - FLOOR + py + 20);
    g.lineWidth = 7;
    g.lineCap = 'round';
    for (const s of this.weeds) {
      g.strokeStyle = s.c;
      const a = Math.sin(t * 1.1 + s.p) * 13;
      g.beginPath();
      g.moveTo(s.x, FLOOR + 18);
      g.quadraticCurveTo(s.x - a, FLOOR + 10 - s.h / 2, s.x + a, FLOOR + 14 - s.h);
      g.stroke();
    }
    if (!this.boss) {
      g.strokeStyle = '#8d9ab5';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(806, FLOOR + 16);
      g.lineTo(800, FLOOR - 74);
      g.stroke();
      g.fillStyle = '#ffde59';
      roundRect(g, 766, FLOOR - 108, 68, 42, 7);
      g.fill();
      g.fillStyle = INK;
      g.textAlign = 'center';
      g.font = '900 15px system-ui';
      g.fillText('PARADA', 800, FLOOR - 89);
      g.font = '800 11px system-ui';
      g.fillText('LÍNEA 0', 800, FLOOR - 74);
    }
  }

  drawSurface(g, t) {
    const { x: px } = this.pad;
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.beginPath();
    for (let x = -px - 20; x <= VW + px + 40; x += 28) (x > -px - 20 ? g.lineTo(x, this.wave(x)) : g.moveTo(x, this.wave(x)));
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,255,255,0.3)';
    for (let i = 0; i < 20; i++) {
      const x = ((i * 131 + t * 22) % (VW + 160)) - 80;
      g.beginPath();
      g.moveTo(x, SEA + 20 + (i % 3) * 9);
      g.lineTo(x + 42, SEA + 20 + (i % 3) * 9);
      g.stroke();
    }
  }

  drawPiers(g) {
    const { x: px } = this.pad;
    for (const d of [1, -1]) {
      if (d < 0 && this.players.length < 2) continue;
      g.save();
      if (d < 0) {
        g.translate(VW, 0);
        g.scale(-1, 1);
      }
      // Pilotes con lapas.
      for (const x of [34, 134, 238]) {
        g.fillStyle = '#6b4a34';
        g.fillRect(x - 11, 300, 22, FLOOR - 280);
        g.fillStyle = 'rgba(10,50,90,0.42)';
        g.fillRect(x - 11, SEA, 22, FLOOR - SEA + 20);
        for (let k = 0; k < 4; k++) disc(g, x - 7 + (k % 2) * 13, SEA + 18 + k * 17, 6, '#c9c2ae');
      }
      const deck = (x0, x1, y, hh) => {
        g.fillStyle = '#7a5233';
        g.fillRect(x0, y, x1 - x0, hh);
        g.fillStyle = '#b98350';
        g.fillRect(x0, y, x1 - x0 + 8, 13);
        g.fillStyle = 'rgba(30,15,5,0.35)';
        for (let x = x0 + 24; x < x1; x += 34) g.fillRect(x, y + 13, 3, hh - 13);
      };
      deck(-px - 20, 142, 236, 80);
      deck(142, 268, 284, 36);
      // Neumáticos de defensa: tapan la esquina y le dan aire de muelle.
      g.lineWidth = 9;
      g.strokeStyle = '#17171f';
      g.beginPath();
      g.arc(266, 318, 15, 0, TAU);
      g.stroke();
      g.restore();
    }
  }

  drawAngler(g, p, t) {
    const { x, y } = p.foot;
    const c = p.stun > 0 ? shade(p.color, -0.2) : p.color;
    const cue = this.cue(p);
    const effort = p.c * Math.sin(p.angle) * 4;
    const lean = cue === 'reel' || cue === 'grab' || cue === 'tangle' ? -8 : cue === 'stop' ? 10 : 0;
    // Cubo con lo pescado.
    const bx = x - p.dir * 42;
    for (const [i, k] of p.trophies.slice(-3).entries()) {
      g.save();
      g.translate(bx + (i - 1) * 9, y - 38);
      g.rotate(-Math.PI / 2 + (i - 1) * 0.35);
      drawFish(g, k, 44, t);
      g.restore();
    }
    g.fillStyle = '#8fa1b8';
    g.beginPath();
    g.moveTo(bx - 21, y - 32);
    g.lineTo(bx + 21, y - 32);
    g.lineTo(bx + 16, y);
    g.lineTo(bx - 16, y);
    g.fill();
    g.fillStyle = p.color;
    g.fillRect(bx - 20, y - 26, 40, 6);

    g.save();
    g.translate(x, y);
    g.scale(p.dir, 1);
    g.rotate((lean / 180) * Math.PI);
    if (p.stun > 0) g.rotate(Math.sin(t * 13) * 0.13);
    // Botas, cuerpo y peto.
    g.fillStyle = '#2b2f45';
    roundRect(g, -17, -16, 16, 16, 4);
    g.fill();
    roundRect(g, 3, -16, 16, 16, 4);
    g.fill();
    g.fillStyle = c;
    roundRect(g, -20, -58, 42, 48, 14);
    g.fill();
    g.fillStyle = shade(p.color, -0.35);
    g.fillRect(-20, -30, 42, 9);
    // Cabeza.
    disc(g, 3, -74, 18, '#eebf93');
    disc(g, 10, -76, 2.8, INK);
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.beginPath();
    if (cue === 'stop' || cue === 'stun') g.arc(10, -65, 4, 0, TAU);
    else g.arc(8, -70, 6, 0.2, 1.7);
    g.stroke();
    this.drawHat(g, HATS[p.i], p.color);
    g.restore();

    // Caña, carrete y brazo.
    const hand = this.hand(p);
    const tip = this.tip(p);
    g.lineCap = 'round';
    g.strokeStyle = shade(p.color, -0.2);
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(x + p.dir * 8, y - 48);
    g.lineTo(hand.x, hand.y + effort);
    g.stroke();
    g.strokeStyle = '#2a1c14';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(hand.x - p.dir * 22, hand.y + 16);
    const mx = hand.x + (tip.x - hand.x) * 0.45 - p.dir * 8;
    const my = hand.y + (tip.y - hand.y) * 0.72 - 12;
    g.quadraticCurveTo(mx, my, tip.x, tip.y);
    g.stroke();
    g.strokeStyle = '#e8c07a';
    g.lineWidth = 2.5;
    g.stroke();
    disc(g, hand.x + p.dir * 4, hand.y + 9, 11, '#c9d3e6');
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(hand.x + p.dir * 4, hand.y + 9);
    g.lineTo(hand.x + p.dir * 4 + Math.cos(p.angle) * 15, hand.y + 9 + Math.sin(p.angle) * 15);
    g.stroke();
    disc(g, hand.x + p.dir * 4 + Math.cos(p.angle) * 15, hand.y + 9 + Math.sin(p.angle) * 15, 5, p.color);
    if (p.stun > 0) {
      for (let i = 0; i < 3; i++) emoji(g, '⭐', x + Math.cos(t * 6 + i * 2.1) * 32, y - 98 + Math.sin(t * 6 + i * 2.1) * 8, 24);
    }
    label(g, p.name, x, y + 29, 19, p.color, 'center', 900);
    p.junk.forEach((k, i) => emoji(g, JUNK[k].icon, x + p.dir * (38 + i * 20), y - 3, 24)); // munición, a los pies
  }

  drawHat(g, hat, color) {
    if (hat === 'cachorro') {
      disc(g, 3, -84, 29, '#26222e', 6);
      g.fillStyle = '#26222e';
      roundRect(g, -13, -106, 32, 23, 7);
      g.fill();
      g.fillStyle = color;
      g.fillRect(-13, -91, 32, 5);
    } else if (hat === 'gorra') {
      g.fillStyle = '#f5f0e6';
      g.beginPath();
      g.arc(3, -82, 18, Math.PI, 0);
      g.fill();
      g.fillStyle = color;
      roundRect(g, 10, -86, 26, 7, 3);
      g.fill();
    } else if (hat === 'pamela') {
      disc(g, 3, -84, 34, '#e8c987', 7);
      disc(g, 3, -91, 17, '#f2d79c', 13);
      g.fillStyle = color;
      g.fillRect(-13, -91, 32, 5);
    } else {
      g.fillStyle = '#ff9f43';
      g.beginPath();
      g.arc(3, -82, 19, Math.PI, 0);
      g.fill();
      g.fillRect(-17, -86, 40, 8);
      disc(g, 3, -102, 6, '#fff');
    }
  }

  lineColor(p) {
    return p.T > 0.8 ? (Math.sin(this.time * 40) > 0 ? '#fff' : '#ff2e4d') : p.T > 0.5 ? '#ffb02e' : shade(p.color, 0.45);
  }

  drawLine(g, p, t) {
    if (p.state === 'end' || p.state === 'lost') return;
    const a = this.tip(p);
    const b = p.hook;
    const tight = p.state === 'reel' || p.state === 'tangle' ? 1 - p.T * 0.7 : p.state === 'cast' ? 0.1 : 1;
    const sag = tight * Math.min(70, Math.abs(b.x - a.x) * 0.16);
    const k = this.tangleOf(p);
    g.strokeStyle = this.lineColor(p);
    g.lineWidth = p.T > 0.8 ? 5 : 3.5;
    g.beginPath();
    g.moveTo(a.x, a.y);
    if (k) {
      g.quadraticCurveTo((a.x + k.x) / 2, (a.y + k.y) / 2 + 14, k.x, k.y);
      g.quadraticCurveTo((b.x + k.x) / 2, (b.y + k.y) / 2 + 14, b.x, b.y);
    } else {
      const buzz = p.T > 0.7 ? Math.sin(t * 90) * 5 * p.T : 0;
      g.quadraticCurveTo((a.x + b.x) / 2 + buzz, (a.y + b.y) / 2 + sag + buzz, b.x, b.y - (p.fish ? 0 : 12));
    }
    g.stroke();
  }

  drawHook(g, p, t) {
    if (p.fish || p.state === 'lost' || p.state === 'end' || p.state === 'tangle') return;
    const { x, y } = p.hook;
    if (p.state !== 'cast' && p.state !== 'fly') {
      g.strokeStyle = p.color;
      g.lineWidth = 4;
      g.globalAlpha = 0.9;
      g.beginPath();
      g.arc(x, y, 24 + Math.sin(t * 5) * 2, 0, TAU);
      g.stroke();
      g.globalAlpha = 1;
    }
    g.strokeStyle = INK;
    g.lineWidth = 8;
    for (let i = 0; i < 2; i++) {
      g.beginPath();
      g.moveTo(x, y - 12);
      g.lineTo(x, y + 3);
      g.arc(x - 6, y + 3, 6, 0, Math.PI);
      g.stroke();
      g.strokeStyle = '#f1f5ff';
      g.lineWidth = 4;
    }
    disc(g, x, y - 12, 5, p.color);
  }

  drawSwimmer(g, f, t) {
    const sp = SPECIES[f.kind];
    const p = f.by;
    g.save();
    g.translate(f.x, f.y);
    if (p) {
      const tip = this.tip(p);
      const a = Math.atan2(tip.y - f.y, tip.x - f.x);
      if (f.y < SEA) g.rotate(-Math.PI / 2 + Math.sin(t * 22) * 0.3);
      else {
        const hot = f.mode === 'surge' || f.mode === 'warn';
        if (hot) {
          g.globalAlpha = 0.35 + 0.25 * Math.sin(t * 24);
          disc(g, 0, 0, sp.len * 0.75, '#ff2e4d', sp.len * 0.55);
          g.globalAlpha = 1;
        }
        g.scale(f.dir, 1);
        g.rotate((f.dir > 0 ? a : Math.PI - a) * (f.mode === 'surge' ? -0.3 : 0.6) + Math.sin(t * (hot ? 30 : 13)) * 0.12);
      }
    } else {
      g.scale(f.dir, 1);
      if (f.kind !== 'pulpo') g.rotate(Math.sin(t * 2 + f.p) * 0.05);
    }
    if (f.shy > 0 && !p) g.globalAlpha = 0.6;
    drawFish(g, f.kind, sp.len, t * (f.state === 'flee' || p ? 2.4 : 1) + f.p);
    g.restore();
  }

  drawTrash(g, j, t) {
    if (j.by && this.tangleOf(j.by)) return;
    g.save();
    g.translate(j.x, j.y);
    if (!j.by) disc(g, 0, 0, 27, 'rgba(255,255,255,0.14)');
    g.rotate(Math.sin(t * 1.4 + j.p) * 0.5);
    emoji(g, JUNK[j.kind].icon, 0, 15, 44);
    g.restore();
  }

  drawClouds(g) {
    for (const c of this.clouds) {
      const u = Math.min(1, (4.5 - c.t) * 2.2);
      g.globalAlpha = Math.min(0.88, c.t * 0.7);
      for (let i = 0; i < 8; i++) disc(g, c.x + Math.cos(i * 2.3) * 78 * u, c.y + Math.sin(i * 1.7) * 46 * u, (46 + (i % 3) * 13) * u, i % 2 ? '#120d26' : '#1d1638');
      g.globalAlpha = 1;
    }
  }

  drawTangle(g, k, t) {
    const [a, b] = k.ps;
    for (let i = 0; i < 7; i++) {
      g.strokeStyle = i % 2 ? a.color : b.color;
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(k.x, k.y, 34, 13 + (i % 3) * 5, i * 0.9 + t * 5 * (i % 2 ? 1 : -1), 0, TAU);
      g.stroke();
    }
    // Pulso entre los dos.
    const share = (k.prog[a.i] + 0.04) / (k.prog[a.i] + k.prog[b.i] + 0.08);
    const [l, r, u] = a.foot.x < b.foot.x ? [a, b, share] : [b, a, 1 - share];
    g.fillStyle = INK;
    roundRect(g, k.x - 116, k.y + 40, 232, 30, 15);
    g.fill();
    g.fillStyle = l.color;
    g.fillRect(k.x - 104, k.y + 47, 208 * u, 16);
    g.fillStyle = r.color;
    g.fillRect(k.x - 104 + 208 * u, k.y + 47, 208 * (1 - u), 16);
    g.fillStyle = '#fff';
    g.fillRect(k.x - 106 + 208 * u, k.y + 42, 5, 26);
    label(g, '¡GIRAD!', k.x, k.y - 44 + Math.sin(t * 16) * 4, 32, '#e29bff');
  }

  drawFlying(g, f) {
    const bx = f.p.foot.x - f.p.dir * 42;
    const by = f.p.foot.y - 34;
    const x = f.x + (bx - f.x) * f.t;
    const y = f.y + (by - f.y) * f.t - Math.sin(f.t * Math.PI) * 90;
    g.save();
    g.translate(x, y);
    g.rotate(f.t * 9 * -f.p.dir);
    if (f.junk) {
      emoji(g, JUNK[f.junk].icon, 0, 14, 40);
    } else drawFish(g, f.kind, SPECIES[f.kind].len * (1 - f.t * 0.45), this.time);
    g.restore();
  }

  drawThrow(g, j) {
    const q = j.target;
    const x1 = q.shark ? q.x : q.foot.x;
    const y1 = q.shark ? q.y : q.foot.y - 72;
    g.save();
    g.translate(j.x0 + (x1 - j.x0) * j.t, j.y0 + (y1 - j.y0) * j.t - Math.sin(j.t * Math.PI) * 130);
    g.rotate(j.t * 16);
    emoji(g, JUNK[j.kind].icon, 0, 18, 56);
    g.restore();
  }

  /** Lo que tiene que hacer cada uno: encima de su muñeco y en su anzuelo. */
  drawCue(g, p, t) {
    const cue = this.cue(p);
    const x = p.foot.x;
    const y = p.foot.y - 116;
    if (cue === 'bite') {
      const k = 1 + Math.sin(t * 28) * 0.12;
      const u = clamp(p.t / p.t0, 0, 1);
      g.strokeStyle = '#fff';
      g.lineWidth = 9;
      g.beginPath();
      g.arc(p.hook.x, p.hook.y, 46, -Math.PI / 2, -Math.PI / 2 + TAU * u);
      g.stroke();
      g.strokeStyle = p.color;
      g.lineWidth = 5;
      g.stroke();
      label(g, p.steal ? '¡ROBA!' : '¡TIRA!', p.hook.x, p.hook.y - 58, 46 * k, p.color);
      label(g, '❗', x, y + 6, 46 * k, '#ffc312');
      return;
    }
    if (cue === 'reel' || cue === 'stop' || cue === 'grab') {
      const w = 92;
      g.fillStyle = INK;
      roundRect(g, x - w / 2 - 4, y - 6, w + 8, 18, 9);
      g.fill();
      const T = clamp(p.T, 0, 1);
      g.fillStyle = T > 0.75 ? '#ff2e4d' : T > 0.5 ? '#ffb02e' : '#2ed573';
      roundRect(g, x - w / 2, y - 2, Math.max(4, w * T), 10, 5);
      g.fill();
      if (cue === 'stop') label(g, '¡QUIETO!', x, y - 14, 25 + Math.sin(t * 24) * 2, '#ff5c74');
      else label(g, cue === 'grab' ? '¡FUERTE!' : '¡GIRA!', x, y - 14, 22, cue === 'grab' ? '#d59bff' : '#7dffb0');
      const f = p.fish;
      if (f && !f.boss && !f.junk && f.y > SEA) label(g, `${SPECIES[f.kind].pts * this.mult()}`, f.x, f.y + SPECIES[f.kind].len * 0.42 + 26, 30, p.color);
      return;
    }
    if (cue === 'tangle') return label(g, '¡ENREDO!', x, y + 6, 22, '#e29bff');
    if (cue === 'cast' && this.phase !== 'intro') {
      label(g, '¡LANZA!', x, y + 8 + Math.sin(t * 7) * 3, 21, '#fff');
      if (p.keyboard && this.charge != null) {
        g.fillStyle = INK;
        g.fillRect(x - 50, y - 24, 100, 14);
        g.fillStyle = p.color;
        g.fillRect(x - 47, y - 21, 94 * this.charge, 8);
      }
    }
    if (cue === 'nib') label(g, '…', p.hook.x, p.hook.y - 34, 44, '#fff');
  }

  // --- LA GUAGUA SUMERGIDA: un pulpo con prisa al volante de la línea 0.
  drawBoss(g, t) {
    const b = this.boss;
    let { x, y } = b;
    let tilt = Math.sin(t * 1.6) * 0.04 + (b.mode === 'surge' ? Math.sin(t * 30) * 0.03 : 0);
    let size = 1;
    if (b.over) {
      const o = b.over;
      if (o.top) {
        // Sale volando y se queda aparcada en el muelle del que más tiró.
        const u = clamp(o.t / 1.7, 0, 1);
        const land = { x: o.top.dir > 0 ? 440 : VW - 440, y: 262 };
        x = o.x0 + (land.x - o.x0) * u;
        y = o.y0 + (land.y - o.y0) * u - Math.sin(u * Math.PI) * 190;
        tilt = u < 1 ? u * TAU * -o.top.dir : Math.sin(t * 3) * 0.05;
        size = 1 - u * 0.42;
      } else y += o.t * o.t * 130;
    }
    const stop = b.mode !== 'calm' && !b.over;
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    g.rotate(tilt);
    // Tentáculos por detrás.
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const x0 = side * (60 + (i >> 1) * 52);
      const s = Math.sin(t * 2.6 + i * 1.3) * 34;
      g.strokeStyle = i % 3 ? '#d94f9b' : '#b83a84';
      g.lineWidth = 30 - (i >> 1) * 4;
      g.beginPath();
      g.moveTo(x0, 40);
      g.bezierCurveTo(x0 + side * 60, 110, x0 + side * 130 + s, 50, x0 + side * (118 + (i >> 1) * 16) - s * 0.5, 140 + s * 0.7);
      g.stroke();
    }
    // Cabeza del conductor, por la escotilla del techo.
    disc(g, -20, -128, 62, '#e85cab', 56);
    g.fillStyle = '#e85cab';
    g.fillRect(-72, -130, 104, 50);
    for (const [ex, r] of [[-42, 19], [6, 16]]) {
      disc(g, ex, -124, r, '#fff');
      disc(g, ex + Math.sin(t * 2) * 5, -120, r * 0.48, INK);
    }
    g.strokeStyle = INK;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(-64, -150);
    g.lineTo(-28, stop ? -138 : -144);
    g.moveTo(24, -148);
    g.lineTo(-6, stop ? -136 : -142);
    g.stroke();
    g.fillStyle = '#1d3f94';
    roundRect(g, -66, -188, 92, 28, 10);
    g.fill();
    g.fillStyle = '#0e2560';
    roundRect(g, -80, -166, 118, 10, 5);
    g.fill();
    disc(g, -20, -174, 8, '#ffde59');
    // Carrocería.
    g.fillStyle = '#12255c';
    roundRect(g, -212, -92, 424, 176, 28);
    g.fill();
    const paint = g.createLinearGradient(0, -86, 0, 78);
    paint.addColorStop(0, '#ffe45c');
    paint.addColorStop(0.62, '#f7b500');
    paint.addColorStop(0.63, '#1f6fd1');
    paint.addColorStop(1, '#154a94');
    g.fillStyle = paint;
    roundRect(g, -205, -86, 410, 162, 24);
    g.fill();
    for (let i = 0; i < 5; i++) {
      g.fillStyle = '#0d2b45';
      roundRect(g, -188 + i * 64, -44, 54, 48, 8);
      g.fill();
      g.fillStyle = 'rgba(160,235,255,0.3)';
      g.fillRect(-182 + i * 64, -40, 10, 38);
      emoji(g, ['🦀', '🐟', '🐡', '🦐', '🐠'][i], -161 + i * 64, -8 + Math.sin(t * 6 + i) * 4, 32);
    }
    // Letrero luminoso: es el semáforo de todos.
    g.fillStyle = '#150d12';
    roundRect(g, -150, -82, 300, 32, 6);
    g.fill();
    g.fillStyle = stop ? (Math.sin(t * 22) > -0.3 ? '#ff3b4e' : '#5a1620') : '#ffb02e';
    g.font = '900 20px ui-monospace, Menlo, monospace';
    g.fillText(stop ? 'PARADA SOLICITADA' : '0 · FONDO DEL MAR', 0, -59);
    // Morro con faro y boca.
    disc(g, 178, 34, 17, '#fff6cf');
    disc(g, 178, 34, 9, stop ? '#ff3b4e' : '#ffde59');
    g.strokeStyle = '#0b1f47';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(110, 60);
    g.quadraticCurveTo(150, stop ? 40 : 74, 196, 58);
    g.stroke();
    for (const wx of [-120, 96]) {
      disc(g, wx, 82, 34, '#14141d');
      disc(g, wx, 82, 16, '#aeb9cc');
      g.strokeStyle = '#5b6577';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(wx - Math.cos(t * 5) * 14, 82 - Math.sin(t * 5) * 14);
      g.lineTo(wx + Math.cos(t * 5) * 14, 82 + Math.sin(t * 5) * 14);
      g.stroke();
    }
    // Lapas y algas de los años que lleva abajo.
    for (const [lx, ly] of [[-194, 40], [-180, 56], [60, 48], [196, -60], [-60, 62]]) disc(g, lx, ly, 8, '#d8d2bf', 6);
    g.strokeStyle = '#2c9d5f';
    g.lineWidth = 7;
    for (const ax of [-184, 172]) {
      g.beginPath();
      g.moveTo(ax, -88);
      g.quadraticCurveTo(ax + Math.sin(t * 2 + ax) * 16, -60, ax - 8 + Math.sin(t * 2 + ax) * 10, -36);
      g.stroke();
    }
    // Anzuelos clavados.
    if (!b.over) for (const p of this.players) if (p.fish === b) disc(g, p.grip, -90, 13, p.color);
    g.restore();
  }

  drawHud(g, t) {
    drawScores(g, VW, this.players, (p) => ({ value: Math.round(p.shown), icon: p.isBot ? '🤖' : '', active: this.phase === 'fish' && p === this.leader() }));
    if (this.phase === 'fish') {
      const left = Math.ceil(T_BOSS - this.clock);
      const hot = left <= 10;
      label(g, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, VW / 2, 116, hot ? 50 + Math.sin(t * 12) * 4 : 42, hot ? '#ff5c74' : '#fff');
      label(g, this.stage === 2 ? 'HORA PUNTA · ¡TODO ×2!' : PHASES[this.stage].name, VW / 2, 145, 20, PHASES[this.stage].color || '#ffc312', 'center', 800);
      // Tarifario del muelle.
      const n = KINDS.length;
      KINDS.forEach((k, i) => {
        const x = VW / 2 + (i - (n - 1) / 2) * 182;
        g.save();
        g.translate(x - 48, VH - 25);
        drawFish(g, k, 42, t);
        g.restore();
        label(g, SPECIES[k].name, x - 18, VH - 17, 18, '#dfe9ff', 'left', 800);
        const end = x - 8 + g.measureText(SPECIES[k].name).width;
        label(g, `${SPECIES[k].pts * this.mult()}`, end, VH - 16, 24, '#ffc312', 'left');
      });
    } else if (this.phase === 'boss') {
      // Barra de la guagua con lo que lleva tirado cada uno.
      const b = this.boss;
      const w = 620;
      const x0 = VW / 2 - w / 2;
      g.fillStyle = INK;
      roundRect(g, x0 - 7, 82, w + 14, 38, 19);
      g.fill();
      g.fillStyle = '#3a3370';
      g.fillRect(x0, 89, w, 24);
      const total = this.players.reduce((s, p) => s + p.boss, 0) || 1;
      let x = x0;
      for (const p of this.players) {
        const pw = (p.boss / total) * w * clamp(b.haul / b.goal, 0, 1);
        g.fillStyle = p.color;
        g.fillRect(x, 89, pw, 24);
        x += pw;
      }
      label(g, `🚌 ${Math.ceil(Math.max(0, this.wait))} s`, x0 + w + 58, 109, 26, this.wait < 10 ? '#ff5c74' : '#fff');
      if (!this.banner && b.t > 3) {
        const stop = b.mode !== 'calm';
        label(g, stop ? '¡QUIETOS TODOS!' : '¡GIRAD, GIRAD!', VW / 2, 164, 40 + Math.sin(t * 14) * 3, stop ? '#ff5c74' : '#7dffb0');
      }
    }
  }

  leader() {
    const [a, b] = this.ranking();
    return a.points > (b?.points ?? 0) ? a : null;
  }
}

// ------------------------------------------------------------------ utilidades
/** Emoji opaco: el alfa de `fillStyle` también se les aplica. */
function emoji(g, ch, x, y, size) {
  g.fillStyle = '#fff';
  g.font = `${size}px system-ui`;
  g.textAlign = 'center';
  g.fillText(ch, x, y);
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Corte de los segmentos ab y cd, o null. */
function cross(a, b, c, d) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-6) return null;
  const u = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const v = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  return u > 0 && u < 1 && v > 0 && v < 1 ? { x: a.x + rx * u, y: a.y + ry * u } : null;
}

/** Mezcla entre los colores de una lista: ramp(lista, 1.5) = mitad entre el 2.º y el 3.º. */
function ramp(cols, v) {
  const i = clamp(Math.floor(v), 0, cols.length - 2);
  const u = clamp(v - i, 0, 1);
  const a = parseInt(cols[i].slice(1), 16);
  const b = parseInt(cols[i + 1].slice(1), 16);
  const f = (s) => Math.round(((a >> s) & 255) * (1 - u) + ((b >> s) & 255) * u);
  return `rgb(${f(16)},${f(8)},${f(0)})`;
}

const LOOK = {
  bocinegro: { a: '#ffc2b8', b: '#e5766f', fat: 0.21, tail: '#8f2f3b', eye: 0.075 },
  vieja: { a: '#ff6a4d', b: '#c22d2f', fat: 0.2, tail: '#8d8f9d', eye: 0.06 },
  sama: { a: '#ffb27d', b: '#d8553e', fat: 0.25, tail: '#b23a35', eye: 0.06 },
  cherne: { a: '#a07a5c', b: '#5a3c2c', fat: 0.27, tail: '#3e2a20', eye: 0.055 },
};

/** Bicho de largo L centrado en el origen y mirando a la derecha. */
function drawFish(g, kind, L, t) {
  g.lineJoin = 'round';
  if (kind === 'pulpo') {
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = (i - 2.5) * 0.36;
      const s = Math.sin(t * 5 + i) * L * 0.09;
      g.strokeStyle = i % 2 ? '#a8364f' : '#c94a5f';
      g.lineWidth = L * 0.11;
      g.beginPath();
      g.moveTo(Math.sin(a) * L * 0.18, L * 0.02);
      g.quadraticCurveTo(Math.sin(a) * L * 0.5 + s, L * 0.2, Math.sin(a) * L * 0.62 - s, L * 0.34);
      g.stroke();
    }
    disc(g, 0, -L * 0.16, L * 0.25, '#d95d70', L * 0.29);
    disc(g, -L * 0.09, -L * 0.28, L * 0.06, 'rgba(255,255,255,0.35)');
    for (const x of [-0.09, 0.11]) {
      disc(g, x * L, -L * 0.1, L * 0.075, '#fff');
      disc(g, (x + 0.02) * L, -L * 0.095, L * 0.036, INK);
    }
    return;
  }
  if (kind === 'choco') {
    g.lineCap = 'round';
    g.strokeStyle = '#b98a63';
    g.lineWidth = L * 0.075;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(L * 0.3, (i - 1.5) * L * 0.07);
      g.quadraticCurveTo(L * 0.46, (i - 1.5) * L * 0.12, L * 0.58, (i - 1.5) * L * 0.1 + Math.sin(t * 7 + i) * L * 0.05);
      g.stroke();
    }
    disc(g, -L * 0.1, 0, L * 0.43, '#f0dcc0', L * (0.27 + Math.sin(t * 9) * 0.02));
    disc(g, -L * 0.1, 0, L * 0.37, '#c99b6e', L * 0.2);
    g.strokeStyle = '#8a5f3d';
    g.lineWidth = L * 0.045;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo((-0.34 + i * 0.14) * L, -L * 0.13);
      g.lineTo((-0.3 + i * 0.14) * L, L * 0.13);
      g.stroke();
    }
    disc(g, L * 0.27, 0, L * 0.15, '#d9ad80');
    disc(g, L * 0.29, -L * 0.04, L * 0.07, '#fff');
    disc(g, L * 0.31, -L * 0.04, L * 0.035, INK);
    return;
  }
  const s = LOOK[kind];
  const H = L * s.fat;
  const wag = Math.sin(t * 8) * L * 0.05;
  g.fillStyle = s.tail;
  g.beginPath(); // cola
  g.moveTo(-L * 0.3, 0);
  g.lineTo(-L * 0.5, -H * 0.95 + wag);
  g.quadraticCurveTo(-L * 0.4, wag, -L * 0.5, H * 0.95 + wag);
  g.closePath();
  g.fill();
  g.beginPath(); // aleta dorsal
  g.moveTo(L * 0.18, -H * 0.7);
  g.quadraticCurveTo(-L * 0.02, -H * 1.6, -L * 0.24, -H * 0.5);
  g.fill();
  const body = g.createLinearGradient(0, -H, 0, H);
  body.addColorStop(0, s.b);
  body.addColorStop(0.55, s.a);
  body.addColorStop(1, '#fff1e6');
  g.fillStyle = body;
  g.strokeStyle = 'rgba(18,15,38,0.55)';
  g.lineWidth = Math.max(1.5, L * 0.022);
  g.beginPath();
  g.moveTo(L * 0.5, H * 0.12);
  g.bezierCurveTo(L * 0.4, -H * 0.8, L * 0.1, -H * 1.25, -L * 0.36, -H * 0.2);
  g.lineTo(-L * 0.36, H * 0.2);
  g.bezierCurveTo(L * 0.05, H * 1.25, L * 0.36, H * 0.85, L * 0.5, H * 0.12);
  g.fill();
  g.stroke();
  if (kind === 'vieja') {
    disc(g, -L * 0.24, -H * 0.25, L * 0.075, '#ffd23f');
    disc(g, L * 0.2, H * 0.1, L * 0.09, '#9a9cab', H * 0.55);
  } else if (kind === 'bocinegro') {
    disc(g, L * 0.15, -H * 0.55, L * 0.045, '#7a2434');
    for (let i = 0; i < 4; i++) disc(g, L * (0.02 - i * 0.08), -H * 0.3, L * 0.016, '#5fa8ff');
  } else if (kind === 'sama') {
    g.strokeStyle = 'rgba(160,40,40,0.45)';
    g.lineWidth = L * 0.035;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(L * (0.1 - i * 0.1), -H * 0.75);
      g.lineTo(L * (0.06 - i * 0.1), H * 0.4);
      g.stroke();
    }
  } else {
    for (let i = 0; i < 6; i++) disc(g, L * (0.12 - i * 0.07), H * (i % 2 ? -0.35 : 0.1), L * 0.03, 'rgba(40,24,16,0.4)');
  }
  g.fillStyle = s.tail;
  g.beginPath(); // aleta del costado
  g.moveTo(L * 0.14, H * 0.2);
  g.quadraticCurveTo(-L * 0.04, H * (0.75 + Math.sin(t * 6) * 0.3), -L * 0.05, H * 0.15);
  g.fill();
  disc(g, L * 0.32, -H * 0.22, L * s.eye, '#fff');
  disc(g, L * 0.335, -H * 0.2, L * s.eye * 0.55, INK);
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1.5, L * 0.02);
  g.beginPath();
  if (kind === 'cherne') {
    g.moveTo(L * 0.34, H * 0.55); // el cherne siempre está de mal humor
    g.quadraticCurveTo(L * 0.4, H * 0.18, L * 0.485, H * 0.2);
  } else {
    g.moveTo(L * 0.4, H * 0.36);
    g.lineTo(L * 0.485, H * 0.18);
  }
  g.stroke();
}

function drawShark(g, s, t) {
  g.save();
  g.translate(s.x, s.y);
  g.scale(s.dir, 1);
  g.rotate(Math.sin(t * 5) * 0.04);
  const wag = Math.sin(t * 9) * 16;
  g.fillStyle = '#4c5d78';
  g.beginPath();
  g.moveTo(-92, 0);
  g.lineTo(-146, -50 + wag);
  g.quadraticCurveTo(-122, wag, -138, 34 + wag);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(-20, -30);
  g.quadraticCurveTo(-24, -74, -44, -84);
  g.quadraticCurveTo(-46, -46, -58, -26);
  g.fill();
  g.beginPath();
  g.moveTo(22, 20);
  g.lineTo(-24, 66);
  g.lineTo(-20, 20);
  g.fill();
  g.fillStyle = '#5f7391';
  g.beginPath();
  g.moveTo(112, -4);
  g.bezierCurveTo(70, -48, -30, -44, -100, -6);
  g.lineTo(-100, 6);
  g.bezierCurveTo(-30, 38, 60, 40, 112, -4);
  g.fill();
  g.fillStyle = '#e9eef7';
  g.beginPath();
  g.moveTo(98, 8);
  g.bezierCurveTo(50, 40, -30, 34, -90, 5);
  g.quadraticCurveTo(0, 16, 98, 8);
  g.fill();
  // Boca llena de dientes; se abre cuando hay presa.
  const open = s.bite > 0 ? 2 : s.prey ? 12 + Math.sin(t * 12) * 7 : 5;
  g.fillStyle = '#7a1526';
  g.beginPath();
  g.moveTo(98, 4);
  g.quadraticCurveTo(66, 4, 44, 14);
  g.quadraticCurveTo(66, 16 + open, 88, 12 + open);
  g.fill();
  g.fillStyle = '#fff';
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.moveTo(52 + i * 8, 11 - i * 1.2);
    g.lineTo(60 + i * 8, 10 - i * 1.2);
    g.lineTo(56 + i * 8, 18 - i * 0.6);
    g.fill();
  }
  disc(g, 66, -14, 7, '#fff');
  disc(g, 68, -13, 4, INK);
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(54, -25);
  g.lineTo(76, -18);
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(20,30,50,0.6)';
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(26 - i * 9, -10);
    g.lineTo(22 - i * 9, 12);
    g.stroke();
  }
  g.restore();
}
