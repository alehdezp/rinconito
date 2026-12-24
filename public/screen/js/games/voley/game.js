// VÓLEY SALADO — 2 contra 2 en la arena, con reglas de vóley playa.
//
// - Punto por jugada: gana el set quien llega antes a 15 con dos de ventaja
//   (el formato del set decisivo de vóley playa, en corto para una fiesta).
//   Con 16-16 hay tope: el punto 17 se lleva el set (como en los torneos de playa).
// - El que gana la jugada saca, y dentro de cada pareja el saque se alterna:
//   saca siempre el compañero que no sacó la vez anterior.
// - Cambio de campo cada 5 puntos jugados (la suma de los dos marcadores).
// - Tres toques por equipo (recepción → colocación → remate). El bloqueo
//   cuenta como toque. Un mismo jugador no puede tocar dos veces seguidas.
// - La red se puede tocar y el balón puede pasar al otro lado (¡let!).
// - El balón que toca la línea es bueno; fuera de las antentas o del campo, fuera.
//
// La pantalla es una sola vista 3D (el motor de «Cabra al Risco»): el jugador
// mueve su atleta por su campo como si fuese un cursor y pulsa ¡DALE! para
// sacar, recibir, colocar, rematar o bloquear. Al rematar, el joystick apunta:
// arriba/abajo elige lado de la pista, hacia delante/atrás la profundidad.
import { clamp, rand, pick } from '../common.js';

export const STEP = 1 / 120;
export const COURT = { halfL: 8, halfW: 4 };
export const NET_H = 2.43; // red de vóley playa masculino
export const NET_HALF = 4.42; // hasta los postes
export const ANTENNA_Z = 4.04; // las antenas mandan: por fuera es fuera
export const BALL_R = 0.19; // un pelín más grande que el de verdad, para verlo bien de lejos
export const G = 10.5;
export const TARGET = 15; // set decisivo
export const WIN_BY = 2;
export const CAP = 17; // tope: en 16-16 gana el que haga el 17
export const SWITCH_EVERY = 5; // cambio de campo cada 5 puntos jugados
export const INTRO_T = 5.4;
export const POINT_T = 2.7;
export const SERVE_MAX = 9; // si nadie saca, sale solo
export const REACH = 1.65; // radio al que se puede golpear
export const REACH_Y = 3.1; // altura máxima de golpeo
export const HIT_BUFFER = 0.24; // margen de perdón al pulsar
export const SPEED = 5.3;
export const SPIKE_Y = 3.05; // altura del mate al rematar
export const SET_ZONE_X = 2.05; // dónde se deja la pelota para colocar
export const ATTACK_X = 0.85; // dónde cae la colocación para rematar
export const TEAM_COLORS = ['#ff7a45', '#19b5d8'];
export const SLOT_COLORS = ['#ff4757', '#3e8bff', '#2ed573', '#ffc312'];
export const BOT_NAMES = ['Paco', 'Lola', 'Manolo', 'Conchi'];
const LET_CHANCE = 0.3; // probabilidad de que un balón que besa la red pase

const clampNum = (v, a, b) => clamp(Number(v) || 0, a, b);

// ------------------------------------------------------------- física del balón
/** Tiro parabólico que pasa por un punto y toca el suelo en otro (con un apex dado). */
export function arc(from, to, apex) {
  apex = Math.max(apex, from.y + 0.35, to.y + 0.35);
  const vy = Math.sqrt(2 * G * (apex - from.y));
  const t = vy / G + Math.sqrt((2 * (apex - to.y)) / G);
  return { vx: (to.x - from.x) / t, vy, vz: (to.z - from.z) / t, T: t };
}

/** Golpe directo: sale de `from` y llega a `to` en T segundos. */
export function strike(from, to, T) {
  return { vx: (to.x - from.x) / T, vy: (to.y - from.y + 0.5 * G * T * T) / T, vz: (to.z - from.z) / T, T };
}

/** Altura y z al cruzar la red (x = 0) dentro del vuelo, o null. */
export function crossAt(from, v) {
  if (!v.vx) return null;
  const t = -from.x / v.vx;
  if (t <= 0 || t >= v.T) return null;
  return { t, y: from.y + v.vy * t - 0.5 * G * t * t, z: from.z + v.vz * t };
}

/** Arco que además pasa la red con holgura (para saques, envíos y dejadas). */
export function arcOver(from, to, apex = 5, clear = 0.55) {
  let a = apex;
  for (let i = 0; i < 18; i++) {
    const v = arc(from, to, a);
    const c = crossAt(from, v);
    if (!c || c.y >= NET_H + clear) return v;
    a += 0.45;
  }
  return arc(from, to, a);
}

/** Dónde y cuándo tocará el suelo el balón (sin red ni jugadores). */
export function landingOf(b) {
  const disc = b.vy * b.vy + 2 * G * (b.y - BALL_R);
  if (disc < 0) return null;
  const t = (b.vy + Math.sqrt(disc)) / G;
  if (t < 0) return null;
  return { t, x: b.x + b.vx * t, z: b.z + b.vz * t };
}

const inCourtX = (x) => Math.abs(x) <= COURT.halfL + BALL_R * 0.5;
const inCourtZ = (z) => Math.abs(z) <= COURT.halfW + BALL_R * 0.5;

export default class Voley {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.rnd = Math.random;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.phase = 'intro';
    this.phaseT = INTRO_T;
    this.introT = 0;
    this.lastTick = 4;
    this.particles = [];
    this.popups = [];
    this.banner = null;
    this.point = null;
    this.pendingSwitch = false;
    this.matchWon = false;
    this.serveTeam = 0;
    this.server = null;
    this.serveT = 0;
    this.reticle = { x: 0, z: 0 };
    this.hudT = 0;
    this.hudSent = new Map();
    this.renderer = null;
    this.stats = { rallies: 0, maxTouches: 0 };

    // Siempre cuatro atletas: si falta alguno (p. ej. sin bots), entra un bot de relleno.
    const list = ctx.participants.slice(0, 4).map((p, i) => ({ ...p, i }));
    while (list.length < 4) {
      const s = list.length;
      list.push({ id: `bot-relleno-${s}`, slot: s, name: BOT_NAMES[s], color: SLOT_COLORS[s], isBot: true, i: s });
    }
    this.players = list.map((p) => ({
      ...p,
      team: p.i < 2 ? 0 : 1,
      idx: p.i % 2,
      mate: null,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      joy: { x: 0, y: 0 },
      buffer: 0,
      pressCd: 0,
      blockUntil: 0,
      blockCd: 0,
      jump: null,
      swing: null,
      hitFx: null,
      keyboard: false,
      speedMul: p.isBot ? 0.92 : 1,
      last: [0, ''],
      stats: { serves: 0, aces: 0, spikes: 0, blocks: 0, digs: 0, faults: 0 },
      ai: { t: 0, tx: 0, tz: 0, serveZ: null, serveAt: 0, blockRoll: null, pressAt: null },
    }));
    this.teams = [0, 1].map((id) => {
      const players = this.players.filter((p) => p.team === id);
      players[0].mate = players[1];
      players[1].mate = players[0];
      return { id, color: TEAM_COLORS[id], side: id === 0 ? -1 : 1, score: 0, players, lastServer: null };
    });
    this.ball = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, state: 'none', heldBy: null, lastTeam: -1, lastPlayer: null, touches: 0, lastHitKind: '', prevHitKind: '', liveT: 0 };
    this.formation(this.serverFor(0));
  }

  start() {
    this.audio.music('playa');
    this.startMatch();
    this.syncUi();
  }

  destroy() {
    this.audio.stopMusic();
    this.destroyed = true;
    this.renderer?.dispose();
  }

  // ------------------------------------------------------------------ equipos
  teamOf(p) {
    return this.teams[p.team];
  }

  sideOf(p) {
    return this.teams[p.team].side;
  }

  /** El que no sacó la vez anterior de este equipo (regla de vóley playa). */
  serverFor(teamId) {
    const t = this.teams[teamId];
    return t.players.find((p) => p !== t.lastServer) || t.players[0];
  }

  teamLabel(id) {
    return this.teams[id].players.map((p) => p.name).join(' y ');
  }

  /** Equipo que defiende el lado x (el de la izquierda tiene side = -1). */
  teamAtX(x) {
    return x < 0 ? this.teams.find((t) => t.side < 0) : this.teams.find((t) => t.side > 0);
  }

  /** Coloca a los cuatro en formación de saque. */
  formation(server) {
    const st = server.team;
    for (const t of this.teams) {
      for (const p of t.players) {
        p.joy.x = 0;
        p.joy.y = 0;
        p.vx = 0;
        p.vz = 0;
        p.buffer = 0;
        p.pressCd = 0;
        p.blockCd = 0;
        p.blockUntil = 0;
        p.jump = null;
        p.swing = null;
        p.hitFx = null;
        Object.assign(p.ai, { t: 0, serveZ: null, serveAt: 0, blockRoll: null, pressAt: null, sig: '', reactAt: 0 });
        const s = t.side;
        if (p === server) {
          p.x = s * 8.85;
          p.z = 0;
        } else if (p.team === st) {
          p.x = s * 2.5;
          p.z = p.idx ? 1.6 : -1.6;
        } else {
          p.x = s * 4.5;
          p.z = p.idx ? 2.1 : -2.1;
        }
        p.ai.tx = p.x;
        p.ai.tz = p.z;
      }
    }
  }

  startMatch() {
    this.finished = false;
    this.teams[0].side = -1;
    this.teams[1].side = 1;
    for (const t of this.teams) {
      t.score = 0;
      t.lastServer = null;
      for (const p of t.players) p.stats = { serves: 0, aces: 0, spikes: 0, blocks: 0, digs: 0, faults: 0 };
    }
    this.serveTeam = 0;
    this.pendingSwitch = false;
    this.matchWon = false;
    this.point = null;
    this.banner = null;
    this.popups = [];
    this.particles = [];
    this.stats = { rallies: 0, maxTouches: 0 };
    this.phase = 'intro';
    this.phaseT = INTRO_T;
    this.introT = 0;
    this.lastTick = 4;
    const first = this.serverFor(0);
    this.server = first;
    this.formation(first);
    const hand = this.handOf(first);
    Object.assign(this.ball, { x: hand.x, y: hand.y, z: hand.z, vx: 0, vy: 0, vz: 0, state: 'held', heldBy: first, lastTeam: -1, lastPlayer: null, touches: 0, lastHitKind: '', prevHitKind: '', liveT: 0 });
    this.syncUi();
  }

  // -------------------------------------------------------------------- UI
  syncUi() {
    const winner = this.matchWon ? this.point?.winner : null;
    for (const p of this.players) {
      if (p.isBot) continue;
      if (this.phase === 'results') {
        const won = p.team === winner;
        const ws = this.teams[winner].score;
        const ls = this.teams[1 - winner].score;
        const s = p.stats;
        const mine = `${s.spikes} ${s.spikes === 1 ? 'remate' : 'remates'} · ${s.aces} ${s.aces === 1 ? 'ace' : 'aces'} · ${s.blocks} ${s.blocks === 1 ? 'bloqueo' : 'bloqueos'}`;
        this.ctx.ui(p.id, {
          layout: 'results',
          place: won ? 1 : 2,
          title: won ? '¡Campeones de la arena! 🏆' : '¡Segundos, pero con salero! 🥥',
          text: `${ws}–${ls} · ${p.name}: ${mine}`,
        });
      } else {
        this.ctx.ui(p.id, { layout: 'custom', name: 'voley', key: 'v' });
      }
    }
    this.hudSent.clear();
  }

  tell(p, text) {
    p.last = [p.last[0] + 1, text];
    this.sendHud(p);
  }

  tellTeam(teamId, text) {
    for (const p of this.teams[teamId].players) if (!p.isBot) this.tell(p, text);
  }

  sendHud(p) {
    if (p.isBot) return;
    const side = this.sideOf(p);
    const b = this.ball;
    const land = landingOf(b);
    const inCourt = !!land && Math.abs(land.x) <= COURT.halfL + BALL_R * 0.5 && Math.abs(land.z) <= COURT.halfW + BALL_R * 0.5;
    // P: dónde va a caer dentro de nuestro campo (si va fuera, no se va a por ella).
    const P = land && land.x * side > 0.15 && inCourt ? land : null;
    const goingOut = !!land && land.x * side > 0.15 && !inCourt;
    const mine = b.lastTeam === p.team;
    const allowed = !(mine && (b.lastPlayer === p || b.touches >= 3));
    let st = 'espera';
    let listo = 0;
    if (this.phase === 'serve') {
      st = p === this.server ? 'saca' : 'espera';
    } else if (this.phase === 'rally' && b.state === 'live') {
      // ¿La tengo ahora mismo al alcance? (para que el botón brille con «¡DALE YA!»)
      const mySide = b.x * side > -0.3;
      if (allowed && mySide && P && b.y <= REACH_Y && Math.hypot(b.x - p.x, b.z - p.z) <= REACH) listo = 1;
      if (P && allowed) {
        const mate = p.mate;
        const n = mine ? b.touches + 1 : 1;
        const dMe = Math.hypot(p.x - P.x, p.z - P.z);
        const dMate = Math.hypot(mate.x - P.x, mate.z - P.z);
        const nearNet = Math.abs(P.x) <= 2.6;
        if (n === 1) st = 'recibe';
        else if (n === 2) st = 'coloca';
        else st = nearNet ? 'ataca' : 'envia';
        if (dMate + 1.1 < dMe && !(mine && b.lastPlayer === mate)) st = 'apoyo';
      } else if (goingOut) {
        st = 'fuera';
      } else if (mine && b.lastPlayer === p && (b.lastHitKind === 'receive' || b.lastHitKind === 'free')) {
        // Acabo de recibir: mi compi va a colocar, así que me toca subir a la red.
        st = 'sube';
      } else {
        // Balón del rival en su campo: aguantar en la red y saltar cuando baje a rematar.
        const rival = b.lastTeam >= 0 && b.lastTeam !== p.team;
        const highNearNet = rival && b.x * side < 0.1 && b.y > NET_H - 0.4 && Math.abs(b.x) <= 3.2;
        if (highNearNet && Math.abs(p.x) <= 2.1) {
          const now = b.vy < 0.6 && b.y <= 3.75 && b.y >= NET_H - 0.35 && Math.abs(b.x) <= 2.45;
          if (now) {
            st = 'bloquea';
            const dx = b.x - p.x;
            const dz = b.z - p.z;
            if (Math.abs(p.x) <= 1.5 && dx * dx + dz * dz <= 1.7 * 1.7) listo = 1;
          } else st = 'red';
        }
      }
    }
    const data = {
      st,
      listo,
      s: [this.teams[0].score, this.teams[1].score],
      eq: p.team,
      saque: this.phase === 'serve' && p === this.server ? 1 : 0,
      yo: p.name,
      compi: p.mate.name,
      col: p.color,
      ev: p.last[0],
      msg: p.last[1],
    };
    const json = JSON.stringify(data);
    if (this.hudSent.get(p.id) === json) return;
    this.hudSent.set(p.id, json);
    this.ctx.hud(p.id, data);
  }

  // --------------------------------------------------------------- entradas
  input(id, d) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !d) return;
    if (d.b === 'axis') return; // los ejes entran por `d.b === undefined`
    if (typeof d.x === 'number' || typeof d.y === 'number') {
      if (!('b' in d)) {
        p.joy.x = clampNum(d.x, -1, 1);
        p.joy.y = clampNum(d.y, -1, 1);
      }
      return;
    }
    if (d.b === 'action' || d.b === 'dale' || d.b === 'hit') {
      if (d.down === false) return;
      p.keyboard = false;
      this.pressAction(p);
    }
  }

  /** Teclado (jugador 1): WASD o flechas para moverse, espacio para ¡DALE! */
  key(e, down) {
    const k = { ArrowLeft: 'a', ArrowRight: 'd', ArrowUp: 'w', ArrowDown: 's' }[e.key] || e.key.toLowerCase();
    const isSpace = e.key === ' ' || e.code === 'Space';
    if (!'wasd'.includes(k) && !isSpace) return;
    e.preventDefault?.();
    const p0 = this.players[0];
    this.keys = this.keys || {};
    if (isSpace) {
      if (!down || e.repeat) return;
      p0.keyboard = true;
      this.tickKeyboard(); // la dirección pulsada cuenta ya para apuntar el remate
      this.pressAction(p0);
      return;
    }
    this.keys[k] = down;
    if (down) p0.keyboard = true;
  }

  tickKeyboard() {
    const p0 = this.players[0];
    if (!p0.keyboard) return;
    const k = this.keys || {};
    const x = (k.d ? 1 : 0) - (k.a ? 1 : 0);
    const y = (k.s ? 1 : 0) - (k.w ? 1 : 0);
    const m = Math.hypot(x, y) || 1;
    p0.joy.x = x / m;
    p0.joy.y = y / m;
  }

  /** Si alguien reconecta (o entra/sale), se le reenvía el HUD aunque no haya cambiado. */
  playersChanged() {
    this.hudSent.clear();
    for (const p of this.players) this.sendHud(p);
  }

  handOf(p) {
    const s = this.sideOf(p);
    return { x: p.x - s * 0.42, y: 1.32, z: p.z + 0.3 };
  }

  // ---------------------------------------------------------------- acciones
  pressAction(p) {
    p.pressCd = Math.max(p.pressCd, 0);
    if (this.phase === 'serve') {
      if (p === this.server && this.serveT > 0.25) this.doServer(p);
      return;
    }
    if (this.phase !== 'rally') return;
    if (p.pressCd > 0) return;
    p.pressCd = 0.16;
    this.tryPress(p);
  }

  tryPress(p) {
    const b = this.ball;
    if (b.state !== 'live' || this.phase !== 'rally') return;
    const side = this.sideOf(p);
    // ¿Bloqueo? Balón del rival, en su campo, alto y cerca de la red, y el jugador en la red.
    // (Nunca se bloquea un balón propio: eso sería tocar dos veces o un cuarto toque.)
    const rivalBall = b.lastTeam >= 0 && b.lastTeam !== p.team;
    if (rivalBall && b.x * side < 0.12 && Math.abs(b.x) <= 2.7 && b.y > NET_H - 0.6 && Math.abs(p.x) <= 1.9 && p.blockCd <= 0) {
      p.jump = { t: 0, T: 0.64, kind: 'block' };
      p.blockUntil = this.time + 0.5;
      p.blockCd = 1.1;
      p.swing = { kind: 'block', t: 0 };
      this.sfx('jump');
      this.ctx.vibrate(p.id, 12);
      return;
    }
    // Si no, se guarda la intención un instante: así vale pulsar justo antes de que llegue.
    if (b.x * side > -3.2) {
      p.buffer = this.time + HIT_BUFFER;
      this.tryHit(p);
    }
  }

  inReach(p) {
    const b = this.ball;
    if (b.state !== 'live') return false;
    const side = this.sideOf(p);
    if (b.x * side < -0.3) return false;
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    if (dx * dx + dz * dz > REACH * REACH) return false;
    return b.y <= REACH_Y && b.y >= 0.05;
  }

  canHit(p) {
    const b = this.ball;
    const mine = b.lastTeam === p.team;
    return !(mine && (b.lastPlayer === p || b.touches >= 3));
  }

  tryHit(p) {
    if (!this.inReach(p) || !this.canHit(p)) {
      if (this.ball.state === 'live' && this.ball.lastTeam === p.team && (this.ball.lastPlayer === p || this.ball.touches >= 3)) p.buffer = 0;
      return false;
    }
    const b = this.ball;
    const mine = b.lastTeam === p.team;
    const n = mine ? b.touches + 1 : 1;
    p.buffer = 0;
    this.doHit(p, n);
    return true;
  }

  /** Punto de la pista al que va el pase de recepción (zona de colocación). */
  setZone(p) {
    const side = this.sideOf(p);
    const mate = p.mate;
    const b = this.ball;
    return { x: side * SET_ZONE_X, z: clamp(p.z * 0.3 + mate.z * 0.45 + b.z * 0.1, -2.9, 2.9) };
  }

  /** A dónde apunta un humano con el joystick (o la IA si lleva el atleta un bot). */
  aimTarget(p) {
    const side = this.sideOf(p);
    const jx = clampNum(p.joy.x, -1, 1);
    const jy = clampNum(p.joy.y, -1, 1);
    const mag = Math.hypot(jx, jy);
    // Teclado y móvil apuntan con su joystick; bots (o humanos desconectados) buscan el hueco solos.
    const auto = p.keyboard ? false : p.isBot || !this.ctx.isConnected(p.id);
    if (mag < 0.35 || auto) return this.botAim(p);
    const toward = clamp(jx * -side, -1, 1); // +1 = al fondo de la pista contraria
    const x = -side * clamp(3.4 + (toward + 1) * 2.05, 2.6, 7.5);
    const z = clamp(p.z + jy * 3.2, -3.5, 3.5);
    return { x, z };
  }

  /** El bot busca el hueco más lejos de los defensores, con algo de error. */
  botAim(p) {
    const side = this.sideOf(p);
    const opp = this.teams[1 - p.team].players;
    const cands = [[5.8, -2.7], [5.8, 2.7], [4.8, 0], [6.9, 0], [3.6, -2.3], [3.6, 2.3], [4.2, -1.2], [4.2, 1.2]];
    let best = cands[0];
    let bs = -1;
    for (const [d, z] of cands) {
      const x = -side * d;
      const s = Math.min(...opp.map((o) => Math.hypot(o.x - x, o.z - z))) + this.rand(0, 0.9);
      if (s > bs) {
        bs = s;
        best = [d, z];
      }
    }
    if (this.rnd() < 0.25) best = pick(cands);
    const err = 0.45;
    return { x: -side * clamp(best[0] + this.rand(-err, err), 2.7, 7.5), z: clamp(best[1] + this.rand(-err, err), -3.5, 3.5) };
  }

  /** Golpe de remate (o dejada si el hueco está cerca de la red). */
  spikeLaunch(C, target) {
    const depth = Math.abs(target.x);
    const to = { x: target.x, y: BALL_R, z: target.z };
    if (depth < 3.3) return arcOver(C, to, Math.max(C.y + 0.45, 3.6), 0.3);
    const dist = Math.hypot(to.x - C.x, to.z - C.z);
    const T = clamp(0.4 + dist * 0.024, 0.5, 0.8);
    const v = strike(C, to, T);
    const c = crossAt(C, v);
    // Si el mate va claramente contra la red (muy bajo), se convierte en dejada alta;
    // si pasa justo por la cinta puede besarla: ¡let o red! (como en la playa de verdad).
    if (!c || c.y < NET_H - 0.2) return arcOver(C, to, Math.max(C.y + 0.8, 4.1), 0.32);
    return v;
  }

  doHit(p, n) {
    const b = this.ball;
    const side = this.sideOf(p);
    const mate = p.mate;
    const prevKind = b.lastHitKind;
    const wasTeam = b.lastTeam;
    const from = { x: b.x, y: Math.max(b.y, 0.5), z: b.z };
    b.lastTeam = p.team;
    b.lastPlayer = p;
    b.touches = n;
    b.prevHitKind = prevKind;
    b.liveT = 0;
    if (wasTeam !== p.team) this.stats.rallies++;
    this.stats.maxTouches = Math.max(this.stats.maxTouches, n);
    let kind;
    let label;
    let color = p.color;
    if (n === 1) {
      // RECEPCIÓN / DEFENSA: la pelota sube a la zona de colocación.
      const to = this.setZone(p);
      this.launch(from, this.arcLaunch(from, { x: to.x, y: BALL_R, z: to.z }, 4.25));
      kind = 'receive';
      if (prevKind === 'spike') {
        p.stats.digs++;
        label = '¡DEFENSA!';
      } else if (prevKind === 'serve') label = '¡RECEPCIÓN!';
      else if (prevKind === 'block') label = '¡LA SALVA!';
      else label = '¡TOQUE!';
      this.sfx('bump');
    } else if (n === 2) {
      // COLOCACIÓN: alta y cerca de la red, en el carril del compañero.
      const to = { x: side * ATTACK_X, z: clamp(mate.z, -3.3, 3.3) };
      this.launch(from, this.arcLaunch(from, { x: to.x, y: BALL_R, z: to.z }, 4.75));
      kind = 'set';
      label = '¡COLOCADA!';
      this.sfx('set');
    } else if (b.y >= 1.75 && Math.abs(b.x) <= 2.6) {
      // REMATE: salta y la manda abajo, al hueco que marque el joystick.
      const C = { x: b.x, y: Math.max(b.y, SPIKE_Y), z: b.z };
      b.x = C.x;
      b.y = C.y;
      b.z = C.z;
      this.launch(C, this.spikeLaunch(C, this.aimTarget(p)));
      kind = 'spike';
      label = '¡REMATE!';
      p.stats.spikes++;
      p.jump = { t: 0, T: 0.62, kind: 'spike' };
      this.sfx('spike');
      this.shake = Math.min(0.5, this.shake + 0.28);
      this.burst(C.x, C.y, C.z, '#fff2c0', 8, 2.4);
      this.ctx.vibrate(p.id, [18, 20, 45]);
    } else {
      // ENVÍO: toque alto para devolverla al otro campo sin remate.
      const target = this.aimTarget(p);
      this.launch(from, this.arcLaunch(from, { x: target.x, y: BALL_R, z: target.z }, 4.9, 0.6));
      kind = 'free';
      label = '¡ENVÍO!';
      this.sfx('bump');
    }
    b.lastHitKind = kind;
    p.swing = { kind, t: 0 };
    p.hitFx = { kind, t: 0 };
    this.popups.push({ x: b.x, y: Math.max(2.85, b.y + 0.9), z: b.z, text: label, color, t: 0.95, t0: 0.95 });
  }

  arcLaunch(from, to, apex, clear = 0.55) {
    return arcOver(from, to, apex, clear);
  }

  launch(from, v) {
    const b = this.ball;
    b.x = from.x;
    b.y = from.y;
    b.z = from.z;
    b.vx = v.vx;
    b.vy = v.vy;
    b.vz = v.vz;
  }

  // ------------------------------------------------------------------ saque
  updateReticle() {
    const recvSide = -this.teams[this.serveTeam].side;
    const t = this.serveT;
    this.reticle.z = Math.sin(t * 2.25) * 3.05;
    this.reticle.x = recvSide * (5.0 + Math.sin(t * 1.35 + 0.7) * 1.55);
  }

  doServer(p) {
    if (this.phase !== 'serve' || p !== this.server) return;
    const team = this.teams[p.team];
    const side = team.side;
    const b = this.ball;
    const from = { x: b.x, y: b.y, z: b.z };
    const target = { x: this.reticle.x, y: BALL_R, z: this.reticle.z };
    const apex = 5.6;
    const v = arcOver(from, target, apex, 0.85);
    b.state = 'live';
    b.heldBy = null;
    b.lastTeam = p.team;
    b.lastPlayer = p;
    b.touches = 1;
    b.lastHitKind = 'serve';
    b.prevHitKind = '';
    b.liveT = 0;
    team.lastServer = p;
    this.launch(from, v);
    p.stats.serves++;
    p.swing = { kind: 'serve', t: 0 };
    p.hitFx = { kind: 'serve', t: 0 };
    this.phase = 'rally';
    this.serveT = 0;
    this.sfx('serve');
    this.ctx.vibrate(p.id, 20);
    this.banner = null;
    this.popups = this.popups.filter((q) => q.kind !== 'serve');
    this.ballTrailReset?.();
  }

  // ------------------------------------------------------------------ bucle
  update(dt) {
    this.time += dt;
    this.acc += dt;
    let guard = 0;
    while (this.acc >= STEP && guard++ < 8) {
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
      q.vy -= 11 * dt;
      q.y += q.vy * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0 && q.y > -0.2);
    if (this.banner && this.time - this.banner.t > 1.8) this.banner = null;
    if ((this.hudT -= dt) <= 0) {
      this.hudT = 0.1;
      for (const p of this.players) this.sendHud(p);
    }
  }

  tick(dt) {
    if (this.phase === 'results') return;
    if (this.phase === 'intro') {
      this.phaseT -= dt;
      this.introT += dt;
      const n = Math.ceil(this.phaseT);
      if (n !== this.lastTick && n >= 1 && n <= 3) {
        this.lastTick = n;
        this.sfx('tick');
      }
      if (this.phaseT <= 0) {
        this.beginServe(false);
        this.banner = { text: '¡A JUGAR!', color: '#ffe45c', t: this.time };
        this.sfx('go');
        this.ctx.vibrate('all', 90);
      }
      return;
    }
    if (this.phase === 'point') {
      this.phaseT -= dt;
      this.tickBall(dt);
      if (this.phaseT <= 0) {
        if (this.matchWon) this.finishMatch();
        else this.beginServe(true);
      }
      return;
    }

    if (this.phase === 'serve') {
      this.serveT += dt;
      this.updateReticle();
      this.tickKeyboard();
      for (const p of this.players) {
        if (this.isAI(p)) this.think(p, dt);
        this.move(p, dt);
      }
      this.tickBall(dt);
      if (this.serveT >= SERVE_MAX) this.doServer(this.server);
      return;
    }

    // phase === 'rally'
    this.tickKeyboard();
    for (const p of this.players) {
      if (this.isAI(p)) this.think(p, dt);
      this.move(p, dt);
    }
    this.separate(dt);
    this.tickBall(dt);
    if (this.phase === 'rally' && this.ball.state === 'live' && this.ball.liveT > 14) {
      // Por si acaso: un balón eterno no debería existir; se da la jugada por perdida.
      const last = this.ball.lastTeam;
      this.endRally(last < 0 ? 0 : 1 - last, 'fuera', '¡FUERA!');
    }
  }

  beginServe(switched) {
    if (switched && this.pendingSwitch) {
      for (const t of this.teams) t.side *= -1;
      this.pendingSwitch = false;
      this.banner = { text: '¡CAMBIO DE CAMPO!', sub: `Van ${this.teams[0].score + this.teams[1].score} puntos`, color: '#ffe45c', t: this.time };
    }
    const teamId = this.serveTeam;
    const server = this.serverFor(teamId);
    this.server = server;
    this.formation(server);
    this.point = null;
    this.phase = 'serve';
    this.serveT = 0;
    this.updateReticle();
    const h = this.handOf(server);
    Object.assign(this.ball, { x: h.x, y: h.y, z: h.z, vx: 0, vy: 0, vz: 0, state: 'held', heldBy: server, lastTeam: -1, lastPlayer: null, touches: 0, lastHitKind: '', prevHitKind: '', liveT: 0 });
    if (!this.banner) this.banner = null;
    for (const p of this.players) this.sendHud(p);
    for (const p of this.teams[teamId].players) {
      if (p.isBot) continue;
      this.tell(p, p === server ? 'Toca cuando la mirilla pase por donde quieras mandarla' : 'Saca tu compi: súbete a la red');
    }
    for (const p of this.teams[1 - teamId].players) if (!p.isBot) this.tell(p, '¡Ojo al saque! Colócate para recibir');
  }

  endRally(winnerId, reason, text, spot = null) {
    if (this.phase !== 'rally') return;
    const w = this.teams[winnerId];
    const l = this.teams[1 - winnerId];
    const b = this.ball;
    w.score++;
    if (reason === 'ace' && b.lastPlayer) b.lastPlayer.stats.aces++;
    if (reason === 'fuera' && b.lastPlayer && b.lastTeam === winnerId) b.lastPlayer.stats.aces += b.lastHitKind === 'serve' ? 1 : 0;
    const won = w.score >= CAP || (w.score >= TARGET && w.score - l.score >= WIN_BY);
    const total = w.score + l.score;
    this.serveTeam = winnerId;
    this.phase = 'point';
    this.phaseT = POINT_T;
    this.point = { winner: winnerId, reason, text, won, t: this.time };
    this.matchWon = won;
    this.pendingSwitch = !won && total > 0 && total % SWITCH_EVERY === 0;
    this.banner = null;
    this.popups = []; // que no asomen los cartelitos del golpe por detrás del cartel del punto
    this.shake = Math.min(0.6, this.shake + 0.25);
    if (spot) this.burst(spot.x, 0.15, spot.z, '#f8e6b8', 16, 3.2);
    this.sfx(won ? 'fanfare' : 'point');
    if (reason === 'fuera') this.sfx('whistle');
    this.ctx.vibrate('all', won ? [80, 60, 80, 60, 200] : 70);
    if (reason === 'fuera' && b.lastPlayer) b.lastPlayer.stats.faults++;
    for (const p of this.players) {
      if (p.isBot) continue;
      this.tell(p, p.team === winnerId ? `¡Punto vuestro! ${text}` : `Punto para ${this.teamLabel(winnerId)}`);
    }
    if (won) this.matchWon = true;
  }

  finishMatch() {
    this.phase = 'results';
    this.finished = true;
    this.banner = null;
    this.sfx('fanfare');
    this.syncUi();
  }

  // ------------------------------------------------------------- movimiento
  isAI(p) {
    return !p.keyboard && (p.isBot || !this.ctx.isConnected(p.id));
  }

  move(p, dt) {
    p.pressCd = Math.max(0, p.pressCd - dt);
    p.blockCd = Math.max(0, p.blockCd - dt);
    if (p.jump) {
      p.jump.t += dt;
      if (p.jump.t >= p.jump.T) {
        if (p.jump.kind !== 'jump') this.burst(p.x, 0.06, p.z, '#f2ddb0', 5, 1.5);
        p.jump = null;
      }
    }
    if (p.swing) {
      p.swing.t += dt;
      if (p.swing.t > 0.42) p.swing = null;
    }
    if (p.hitFx) {
      p.hitFx.t += dt;
      if (p.hitFx.t > 0.5) p.hitFx = null;
    }
    const side = this.sideOf(p);
    const frozen = this.phase === 'serve' && p === this.server;
    let jx = clampNum(p.joy.x, -1, 1);
    let jy = clampNum(p.joy.y, -1, 1);
    const m = Math.hypot(jx, jy);
    if (m > 1) {
      jx /= m;
      jy /= m;
    }
    if (frozen || this.phase === 'intro' || this.phase === 'point' || this.phase === 'results') {
      jx = 0;
      jy = 0;
    }
    // En un salto (bloqueo o remate) casi no se puede corregir el sitio en el aire.
    if (p.jump) {
      jx *= 0.3;
      jy *= 0.3;
    }
    const speed = SPEED * (p.speedMul || 1) * (p.buffer || p.blockUntil > this.time ? 0.88 : 1);
    const k = Math.min(1, dt * 14);
    p.vx += (jx * speed - p.vx) * k;
    p.vz += (jy * speed - p.vz) * k;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    const minX = side < 0 ? -9.5 : 0.38;
    const maxX = side < 0 ? -0.38 : 9.5;
    p.x = clamp(p.x, minX, maxX);
    p.z = clamp(p.z, -4.9, 4.9);
    if (p.buffer) {
      if (this.time > p.buffer) p.buffer = 0;
      else if (this.phase === 'rally') this.tryHit(p);
    }
    if (p.blockUntil && this.time <= p.blockUntil) this.checkBlock(p);
    else if (p.blockUntil && this.time > p.blockUntil) p.blockUntil = 0;
  }

  /** Que no se apilen unos encima de otros (solo empujón visual). */
  separate(dt) {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i];
        const b = ps[j];
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= 0.62 || d === 0) continue;
        dx /= d;
        dz /= d;
        const push = (0.62 - d) * Math.min(1, dt * 10) * 0.5;
        a.x -= dx * push;
        a.z -= dz * push;
        b.x += dx * push;
        b.z += dz * push;
      }
    }
  }

  checkBlock(p) {
    const b = this.ball;
    if (b.state !== 'live' || this.phase !== 'rally') return;
    const side = this.sideOf(p);
    if (b.lastTeam < 0 || b.lastTeam === p.team) return; // solo se bloquea lo del rival
    if (b.x * side > -0.02) return; // ya no está en el campo contrario
    // El bloqueador tiene que seguir pegado a la red y con el balón a su alcance
    // (el rematador golpea a ~0,85 m de la red y el bloqueador salta a ~0,6 m).
    if (Math.abs(p.x) > 1.45) return;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 1.75) return;
    if (b.y < NET_H - 0.25 || b.y > 3.75) return;
    const C = { x: b.x, y: b.y, z: b.z };
    b.lastTeam = p.team;
    b.lastPlayer = p;
    b.touches = 1;
    b.prevHitKind = b.lastHitKind;
    b.lastHitKind = 'block';
    b.liveT = 0;
    p.blockUntil = 0;
    p.stats.blocks++;
    const oppSide = -side;
    const tx = oppSide * clamp(Math.abs(C.x) + this.rand(1.8, 3.2), 2.4, 7.2);
    const tz = clamp(C.z + this.rand(-1.9, 1.9), -3.5, 3.5);
    this.launch(C, strike(C, { x: tx, y: BALL_R, z: tz }, 0.56));
    p.swing = { kind: 'block', t: 0 };
    p.hitFx = { kind: 'block', t: 0 };
    this.popups.push({ x: C.x, y: C.y + 0.45, z: C.z, text: '¡BLOQUEO!', color: p.color, t: 1, t0: 1 });
    this.sfx('block');
    this.shake = Math.min(0.6, this.shake + 0.3);
    this.ctx.vibrate(p.id, [15, 20, 40]);
    this.burst(C.x, C.y, C.z, '#fff2c0', 6, 2);
  }

  // ------------------------------------------------------------ física balón
  tickBall(dt) {
    const b = this.ball;
    if (b.state === 'none') return;
    if (b.state === 'held') {
      const p = b.heldBy;
      if (!p) return;
      const h = this.handOf(p);
      b.x = h.x;
      b.y = h.y + Math.sin(this.time * 2.4) * 0.03;
      b.z = h.z;
      return;
    }
    const px = b.x;
    const py = b.y;
    const pz = b.z;
    b.vy -= G * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    if (b.state === 'dead') {
      if (b.y <= BALL_R) {
        b.y = BALL_R;
        if (b.vy < -1.15) {
          this.burst(b.x, 0.08, b.z, '#f2ddb0', 5, 1.6);
          this.sfx('land');
          b.vy = -b.vy * 0.3;
          b.vx *= 0.68;
          b.vz *= 0.68;
        } else {
          b.vy = 0;
          b.vx *= 0.8;
          b.vz *= 0.8;
          if (Math.hypot(b.vx, b.vz) < 0.25) {
            b.vx = 0;
            b.vz = 0;
          }
        }
      }
      return;
    }

    b.liveT += dt;
    // ¿Cruza la red?
    if ((px > 0 && b.x <= 0) || (px < 0 && b.x >= 0)) {
      const u = px / (px - b.x || 1);
      const yc = py + (b.y - py) * u;
      const zc = pz + (b.z - pz) * u;
      if (Math.abs(zc) > ANTENNA_Z) {
        // Por fuera de las antenas: fuera.
        this.endRally(1 - b.lastTeam, 'fuera', b.lastHitKind === 'serve' ? '¡SAQUE FUERA!' : '¡FUERA!', { x: b.x, z: b.z });
        return;
      }
      if (yc < NET_H + 0.02) {
        // Toca la red: casi siempre se queda de este lado; a veces besa y pasa.
        const from = Math.sign(px) || 1;
        const speed = Math.abs(b.vx);
        const letPass = yc > NET_H - 0.34 && speed > 4.2 && this.rnd() < LET_CHANCE;
        this.sfx('net');
        if (letPass) {
          b.x = -from * 0.15;
          b.vx *= 0.24;
          b.vy = Math.min(b.vy, 1.1) * 0.55;
          b.vz *= 0.3;
          this.popups.push({ x: 0, y: Math.max(yc, 2.2), z: zc, text: '¡RED Y PASA!', color: '#ffe45c', t: 0.95, t0: 0.95 });
        } else {
          b.x = from * 0.16;
          b.vx = -b.vx * 0.12;
          b.vy = Math.min(b.vy, 0) * 0.3 + 0.25;
          b.vz *= 0.3;
          this.popups.push({ x: 0, y: Math.max(yc, 2.1), z: zc, text: '¡RED!', color: '#ffffff', t: 0.7, t0: 0.7 });
        }
        return;
      }
    }
    // ¿Toca arena? Se calcula el punto exacto within del paso para cantar bien las líneas.
    if (b.y <= BALL_R && b.vy < 0) {
      const u = py > BALL_R ? clamp((py - BALL_R) / (py - b.y || 1), 0, 1) : 1;
      b.x = px + (b.x - px) * u;
      b.z = pz + (b.z - pz) * u;
      b.y = BALL_R;
      this.land();
    }
  }

  land() {
    const b = this.ball;
    b.y = BALL_R;
    b.state = 'dead';
    const inX = inCourtX(b.x);
    const inZ = inCourtZ(b.z);
    const lastTeam = b.lastTeam < 0 ? 0 : b.lastTeam;
    let winner;
    let reason = 'suelo';
    let text;
    if (inX && inZ) {
      const landTeam = this.teamAtX(b.x);
      winner = 1 - landTeam.id;
      const own = lastTeam === landTeam.id;
      if (own) text = '¡SE QUEDÓ EN SU CAMPO!';
      else if (b.lastHitKind === 'serve' && b.touches === 1) {
        reason = 'ace';
        text = '¡ACE!';
      } else if (b.lastHitKind === 'spike') {
        reason = 'remate';
        text = '¡PUNTO DE REMATE!';
      } else if (b.lastHitKind === 'block') {
        reason = 'bloqueo';
        text = '¡BLOQUEO!';
      } else text = '¡BALÓN AL SUELO!';
    } else {
      winner = 1 - lastTeam;
      reason = 'fuera';
      text = b.lastHitKind === 'serve' ? '¡SAQUE FUERA!' : '¡FUERA!';
    }
    this.burst(b.x, 0.1, b.z, '#f8e6b8', 10, 2.4);
    this.sfx('land');
    this.endRally(winner, reason, text, { x: b.x, z: b.z });
  }

  /** Predicción del punto de caída (para la mirilla de arena y la IA). */
  landing() {
    const b = this.ball;
    if (b.state !== 'live') return null;
    return landingOf(b);
  }

  // -------------------------------------------------------------------- IA
  think(p, dt) {
    const ai = p.ai;
    ai.t -= dt;
    if (ai.t <= 0) {
      ai.t = 0.05;
      this.decide(p);
    }
    const dx = ai.tx - p.x;
    const dz = ai.tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.14) {
      p.joy.x = 0;
      p.joy.y = 0;
    } else {
      const sp = Math.min(1, d / 0.5);
      p.joy.x = (dx / d) * sp;
      p.joy.y = (dz / d) * sp;
    }
  }

  pickServeTarget(p) {
    const opp = this.teams[1 - p.team].players;
    const side = this.sideOf(p);
    const cands = [-3.0, -1.5, 0, 1.5, 3.0];
    let best = 0;
    let bs = -1;
    for (const z of cands) {
      const x = -side * 4.8;
      const s = Math.min(...opp.map((o) => Math.hypot(o.x - x, o.z - z))) + this.rand(0, 0.7);
      if (s > bs) {
        bs = s;
        best = z;
      }
    }
    return best + this.rand(-0.35, 0.35);
  }

  decide(p) {
    const b = this.ball;
    const team = this.teams[p.team];
    const side = team.side;
    const mate = p.mate;
    const ai = p.ai;
    let tx = p.x;
    let tz = p.z;

    if (this.phase === 'serve') {
      if (p === this.server) {
        if (ai.serveZ == null) {
          ai.serveZ = this.pickServeTarget(p);
          ai.serveAt = this.time + this.rand(0.55, 1.7);
        }
        ai.tx = p.x;
        ai.tz = p.z;
        if (this.serveT > 0.4 && this.time >= ai.serveAt && Math.abs(this.reticle.z - ai.serveZ) < 0.42) this.pressAction(p);
        return;
      }
      if (p.team === this.serveTeam) {
        tx = side * 2.5;
        tz = p.idx ? 1.5 : -1.5;
      } else {
        tx = side * 4.3;
        tz = p.idx ? 2.0 : -2.0;
      }
      ai.tx = tx;
      ai.tz = tz;
      return;
    }
    if (this.phase !== 'rally') return;

    // Tiempo de reacción: tras un golpe del rival se lo piensan un poco antes de moverse.
    const sig = `${b.lastTeam}|${b.lastHitKind}|${b.touches}`;
    if (ai.sig !== sig) {
      ai.sig = sig;
      if (b.lastTeam !== p.team) ai.reactAt = this.time + (b.lastHitKind === 'spike' ? this.rand(0.32, 0.54) : b.lastHitKind === 'block' ? this.rand(0.14, 0.3) : this.rand(0.06, 0.18));
      else ai.reactAt = this.time + 0.04;
      ai.pressAt = null;
    }
    if (this.time < (ai.reactAt || 0)) {
      ai.tx = p.x;
      ai.tz = p.z;
      return;
    }

    const land = this.landing();
    const P = land ? { x: land.x, z: land.z } : null;
    const onOurSide = b.x * side > 0;
    // Solo se va a por el balón si va a caer dentro de nuestro campo (si va fuera, se deja ir).
    const inFuture = !!P && P.x * side > 0.15 && Math.abs(P.x) <= COURT.halfL + 0.25 && Math.abs(P.z) <= COURT.halfW + 0.25 && b.state === 'live';
    const mine = b.lastTeam === p.team;
    const n = mine ? b.touches + 1 : 1;
    const canHit = !(mine && (b.lastPlayer === p || b.touches >= 3));
    const mateCan = !(mine && (b.lastPlayer === mate || b.touches >= 3));

    // 1) ¿Bloqueo? Solo el que está claramente más cerca de la red, con el balón
    //    en el campo contrario, alto y bajando hacia nosotros (un remate, no un pase).
    const netMan = Math.abs(p.x) + 0.35 < Math.abs(mate.x) && Math.abs(p.x) <= 2.1;
    if (netMan && !onOurSide && b.vy < 0.8 && b.vx * side > 0.8 && b.y > NET_H - 0.4 && b.y < 4.1 && Math.abs(b.x) < 3.1) {
      if (ai.blockRoll == null) ai.blockRoll = this.rnd() < 0.55;
      if (ai.blockRoll) {
        ai.tx = side * 0.62;
        ai.tz = clamp(b.z, -3.1, 3.1);
        if (Math.abs(b.x) > 0.65 && Math.abs(b.x) < 2.3 && b.y > NET_H - 0.15 && b.y < 3.75 && b.vy < 0.5 && Math.abs(p.x) < 1.25 && Math.abs(p.z - b.z) < 1.35 && p.blockCd <= 0) this.tryPress(p);
        return;
      }
    }
    if (onOurSide) ai.blockRoll = null;

    // 2) El balón viene a nuestro campo (o ya está en él): quién lo toca.
    if (inFuture) {
      const dMe = Math.hypot(p.x - P.x, p.z - P.z);
      const dMate = Math.hypot(mate.x - P.x, mate.z - P.z);
      let meHits = canHit;
      if (canHit && mateCan) {
        const bias = mate.isBot ? 0 : p.isBot ? -0.3 : 0;
        meHits = dMe <= dMate + bias;
      }
      if (meHits && canHit) {
        tx = P.x;
        tz = P.z;
        const dx = b.x - p.x;
        const dz = b.z - p.z;
        const r = REACH * 0.84;
        const reach = dx * dx + dz * dz <= r * r && b.y <= REACH_Y - 0.08 && b.y >= 0.12 && b.x * side > -0.25;
        if (reach) {
          if (ai.pressAt == null) ai.pressAt = this.time + this.rand(0.02, 0.1);
          if (this.time >= ai.pressAt && !p.buffer) {
            this.pressAction(p);
            if (p.buffer) ai.pressAt = null;
          }
        } else ai.pressAt = null;
      } else {
        ai.pressAt = null;
        if (n === 2) {
          // Esperar en la red para rematar la colocación.
          tx = side * 1.15;
          tz = clamp(p.z, -3.2, 3.2);
        } else if (n === 1) {
          // Ir a colocar.
          tx = side * SET_ZONE_X;
          tz = clamp(P.z * 0.5 + (p.idx ? 0.9 : -0.9), -2.7, 2.7);
        } else {
          tx = side * 2.6;
          tz = clamp(P.z * 0.4 + (p.idx ? 1.4 : -1.4), -3, 3);
        }
      }
    } else if (!onOurSide) {
      // Tiene el balón el rival y no viene para acá. El que está más cerca de la
      // red se queda vigilando el bloqueo; el otro cubre la defensa.
      const netMan = Math.abs(p.x) + 0.35 < Math.abs(mate.x) && Math.abs(p.x) <= 3.0;
      if (netMan) {
        tx = side * 1.55;
        tz = clamp(b.z * 0.45 + (p.idx ? 0.5 : -0.5), -3.0, 3.0);
      } else {
        tx = side * 4.4;
        tz = P ? clamp(P.z * 0.35 + (p.idx ? 1.3 : -1.3), -3.2, 3.2) : p.idx ? 1.6 : -1.6;
      }
      ai.pressAt = null;
    } else {
      // Acabamos de mandarla al otro campo: volver a la posición.
      tx = side * 3.0;
      tz = clamp(b.z * 0.25 + (p.idx ? 1.3 : -1.3), -3.2, 3.2);
      ai.pressAt = null;
    }
    ai.tx = tx;
    ai.tz = tz;
  }

  // ---------------------------------------------------------------- efectos
  burst(x, y, z, color, n, v) {
    for (let i = 0; i < n && this.particles.length < 320; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(0.2, 1) * v;
      const life = rand(0.3, 0.8);
      this.particles.push({ x, y, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rand(0.8, 1.8) * Math.sqrt(v) * 1.1, life, max: life, color, size: rand(0.07, 0.17) });
    }
  }

  rand(a, b) {
    return a + this.rnd() * (b - a);
  }

  /** Sonidos propios, sintetizados con el motor de audio del juego. */
  sfx(name) {
    const a = this.audio;
    if (!a) return;
    switch (name) {
      case 'bump':
        a.tone({ freq: 330, to: 190, dur: 0.09, type: 'triangle', vol: 0.3 });
        a.noise({ dur: 0.05, vol: 0.18, freq: 1500, type: 'bandpass' });
        break;
      case 'set':
        a.tone({ freq: 520, to: 380, dur: 0.07, type: 'triangle', vol: 0.24 });
        break;
      case 'spike':
        a.noise({ dur: 0.16, vol: 0.55, freq: 2600, to: 700, type: 'bandpass' });
        a.tone({ freq: 260, to: 80, dur: 0.14, type: 'sine', vol: 0.5 });
        break;
      case 'serve':
        a.noise({ dur: 0.2, vol: 0.32, freq: 1700, to: 600, type: 'bandpass' });
        a.tone({ freq: 230, to: 110, dur: 0.1, type: 'sine', vol: 0.35 });
        break;
      case 'block':
        a.bump(1);
        a.clack(0.9);
        break;
      case 'jump':
        a.tone({ freq: 170, to: 320, dur: 0.16, type: 'triangle', vol: 0.16 });
        break;
      case 'net':
        a.noise({ dur: 0.16, vol: 0.22, freq: 2400, to: 900, type: 'bandpass', q: 0.7 });
        break;
      case 'land':
        a.noise({ dur: 0.22, vol: 0.34, freq: 750, to: 140, type: 'lowpass' });
        break;
      case 'tick':
        a.tick();
        break;
      case 'go':
        a.go();
        break;
      case 'point':
        a.win();
        break;
      case 'fanfare':
        a.fanfare();
        break;
      case 'whistle':
        a.tone({ freq: 2150, dur: 0.16, type: 'square', vol: 0.11 });
        a.tone({ freq: 2350, dur: 0.22, type: 'square', vol: 0.11, delay: 0.16 });
        break;
      default:
        break;
    }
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
      g.fillStyle = '#1c7fb8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = '800 32px system-ui';
      g.textAlign = 'center';
      g.fillText(this.failed ? 'Este navegador no puede con el 3D (WebGL)' : 'Preparando la arena… 🏖️', w / 2, h / 2);
      return;
    }
    this.renderer.render(g, w, h);
  }
}
