// DUELO AL AMANECER — móvil enfundado; con la señal, desenfunda y apunta.
//
// Quién gana NO lo decide el orden en que llegan los mensajes:
// - `armar()` escribe el guion de la ronda (amagos, señal, final) y lo manda a
//   los móviles segundos antes. Cada uno da la señal a la vez y cronometra el
//   desenfunde con su propio reloj (ver controller/layouts/duelo.js).
// - Aquí se comprueba que el tiempo sea posible y se espera a que lleguen todos
//   (o a que pase GRACIA) antes de decir quién ha ganado.
import { TAU, INK, clamp, rand, pick, shuffle, shade, roundRect, disc, label, drawScores, drawPodium } from './common.js';

const STEP = 1 / 120;
const LIMITE = 2.6; // s para desenfundar tras la señal
const GRACIA = 0.9; // s de margen para resultados que vienen por una red lenta
const MIN_TIRO = 120; // ms: menos que esto no es reaccionar, es adivinar
const EMPATE = 4; // ms: por debajo no lo distinguen ni los relojes
const PULSO = 800; // ms quieto en la ronda de pulso
const PREMIO = { 1: [3], 2: [3, 1], 3: [3, 2, 1], 4: [3, 2, 1, 0] };

const TIPOS = {
  campana: { icon: '🔔', nombre: 'LA CAMPANA', regla: 'Desenfunda cuando suene la CAMPANA. Solo la campana.' },
  palabra: { icon: '📜', nombre: 'LA PALABRA', regla: 'Desenfunda solo cuando salga «#»' },
  objeto: { icon: '👀', nombre: 'OJO AL DATO', regla: 'Desenfunda solo cuando salga #' },
  pulso: { icon: '🎯', nombre: 'PULSO DE ACERO', regla: 'Con la campana, desenfunda… y APUNTA SIN TEMBLAR' },
  abuela: { icon: '👵', nombre: '¿LADRÓN O ABUELA?', regla: 'Dispara solo al LADRÓN 🦹. ¡Puede que ni aparezca!' },
  mecha: { icon: '🧨', nombre: 'EL ÚLTIMO GANA', regla: 'Tras la campana, desenfunda LO MÁS TARDE posible… ¡antes del BUM!' },
  final: { icon: '🌅', nombre: 'DUELO FINAL', regla: 'Solo la CAMPANA, no te fíes de nada. ¡PUNTOS DOBLES!' },
};
const PALABRAS = [
  ['MOJO', ['MOZO', 'OJO', 'ROJO', 'COJO', 'MONO', 'MOJADO', 'FLOJO']],
  ['PAPA', ['PIPA', 'PAPEL', 'TAPA', 'CAPA', 'PALA', 'MAPA', 'PUPA']],
  ['GOFIO', ['GOLFO', 'OFICIO', 'GOLFISTA', 'GORDO', 'GOTEO', 'ODIO']],
  ['GUAGUA', ['AGUA', 'GUAPA', 'PIRAGUA', 'GUASA', 'PARAGUAS', 'YEGUA']],
  ['CABRA', ['CEBRA', 'COBRA', 'SOBRA', 'CABLE', 'PALABRA', 'CALABRIA']],
  ['TIMPLE', ['TEMPLE', 'SIMPLE', 'TRIPLE', 'TIMBRE', 'TEMBLÓ']],
];
const OBJETOS = [
  ['🍌', ['🌽', '🍋', '🌙', '⭐', '🧀', '🐤', '🌻']],
  ['🐐', ['🐑', '🐕', '🐎', '🐄', '🦌', '🐖']],
  ['🥔', ['🥚', '🍞', '🥜', '🥐', '🏈', '🧅']],
];
const INOCENTES = [['👵', 'LA ABUELA'], ['🐐', 'LA CABRA'], ['👶', 'EL CHIQUILLO'], ['🧑‍🍳', 'EL COCINERO'], ['🐔', 'LA GALLINA'], ['💂', 'EL GUIRI'], ['🤶', 'LA TÍA PINO']];
const AMAGOS = ['cabra', 'gallo', 'ya', 'tapa'];
const FALSOS_YA = ['¡YA… CASI!', '¡YA… MERO!', '¡YA… TE GUSTARÍA!', '¡YA… MAÑANA!', '¡YA… VERÁS!'];
const MOFAS = ['¡ÑOS!', '¡AGÜITA!', '¡CHACHO!', '¡TOMA MOJO!', '¡A REMOJO!'];
const ARMAS = [
  { col: ['#4fd1ff', '#bdf0ff', '#2ba6e6'], golpe: '¡CHOF!' }, // pistola de agua
  { col: ['#ffe14d', '#fff3a8', '#e0b400'], golpe: '¡PLÁTANO!' },
  { col: ['#5fbf3a', '#a5e070', '#3b8a22'], golpe: '¡MOJO VERDE!' },
  { col: ['#ead2a0', '#fff1cf', '#cfae6d'], golpe: '¡GOFIO!' },
];
const PIEL = ['#e8b98a', '#c98d5e', '#f0c8a0', '#a9714a'];

const seg = (ms) => `${(ms / 1000).toFixed(3).replace('.', ',')} s`;
const suave = (u) => u * u * (3 - 2 * u);
const rampa = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
function mezcla(a, b, k) {
  const n = parseInt(a.slice(1), 16);
  const m = parseInt(b.slice(1), 16);
  const f = (s) => Math.round(((n >> s) & 255) * (1 - k) + ((m >> s) & 255) * k);
  return `rgb(${f(16)},${f(8)},${f(0)})`;
}

export default class Duelo {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.now = ctx.now || (() => performance.now()); // reloj de pared (ms), el que se comparte con los móviles
    this.finished = false;
    this.partida = Math.random().toString(36).slice(2, 8);
    this.players = ctx.participants.map((p, i) => ({
      ...p,
      i,
      arma: p.slot % ARMAS.length,
      points: 0,
      wins: 0,
      best: Infinity,
      falsas: 0,
      listo: false,
      funda: false,
      sumaPulso: 0,
      res: null,
    }));
    const medio = shuffle(['palabra', 'objeto', 'pulso', 'abuela', 'mecha']);
    // Siempre hay un ladrón que no aparece; a veces hay una segunda ronda en la
    // que sí, para que los que repiten no puedan ir a tiro hecho.
    this.abuelas = [false];
    if (Math.random() < 0.35) {
      medio[medio.indexOf('objeto')] = 'abuela';
      this.abuelas = shuffle([true, false]);
    }
    this.rondas = ['campana', ...medio, 'final'];
    this.round = 0;
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.flash = 0;
    this.particles = [];
    this.popups = [];
    this.tiros = [];
    this.cam = { x: 0.5, y: 0.55, z: 1 };
    this.alba = 0;
    this.sus = 0;
    this.bola = { x: -0.2, v: 0, next: 4 };
    this.estrellas = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random() * 0.45, r: rand(0.6, 1.8), p: rand(0, 6) }));
    this.matas = Array.from({ length: 13 }, (_, i) => ({ x: (i + rand(0.1, 0.9)) / 13, y: rand(0.66, 0.76), s: rand(0.6, 1.2), k: i % 3 }));
    this.limpia();
  }

  // ------------------------------------------------------------------ flujo
  start() {
    this.audio.stopMusic();
    this.fase('intro');
    this.rasgueo();
  }

  destroy() {
    this.audio.stopMusic();
    this.audio.stopWind();
  }

  fase(f) {
    this.phase = f;
    this.t0 = this.time;
    this.syncUi();
  }

  get t() {
    return this.time - this.t0;
  }

  auto(p) {
    return !p.keyboard && (p.isBot || !this.ctx.isConnected(p.id));
  }

  limpia() {
    for (const p of this.players) Object.assign(p, { res: null, saca: false, arm: 0, pulso: 0, pant: 0, moja: null, gorro: null, hollin: false, golpe: 0, salto: 0, ganado: 0, lugar: 0, acked: false, reenvio: 0, tKb: null });
    this.plan = null;
    this.actual = null;
    this.quedan = null;
    this.tiros = [];
    this.lanz = null;
  }

  newRound() {
    this.limpia();
    this.tipo = this.rondas[this.round++];
    const T = TIPOS[this.tipo];
    this.buena = this.tipo === 'palabra' ? pick(PALABRAS) : this.tipo === 'objeto' ? pick(OBJETOS) : null;
    this.regla = this.buena ? T.regla.replace('#', this.buena[0]) : T.regla;
    for (const p of this.players) p.funda = this.auto(p) || !!p.keyboard;
    this.rasgueo();
    this.audio.setWind(0.35);
    this.fase('funda');
  }

  /** Guion de la ronda en segundos de juego; `go` es la señal (null = no hay). */
  armar() {
    const ev = [];
    let t = this.time + rand(2.4, 3.6);
    const amagos = (n) => {
      for (const k of shuffle(AMAGOS).slice(0, n)) {
        ev.push({ t, k, v: k === 'ya' ? pick(FALSOS_YA) : null });
        t += rand(1.1, 2.1);
      }
    };
    const items = (n, no, si, emo, extra = {}) => {
      const lista = shuffle(no).slice(0, n);
      for (const v of si ? [...lista, si] : lista) {
        ev.push({ t, k: 'item', emo, go: v === si, ...(Array.isArray(v) ? { v: v[0], n: v[1] } : { v }), ...extra });
        t += rand(0.95, 1.55);
      }
    };
    const T = this.tipo;
    if (T === 'palabra') items(2 + Math.floor(rand(0, 4)), this.buena[1], this.buena[0], false);
    else if (T === 'objeto') items(2 + Math.floor(rand(0, 4)), this.buena[1], this.buena[0], true);
    else if (T === 'abuela') items(this.abuelas[0] ? 1 + Math.floor(rand(0, 3)) : 4, INOCENTES, this.abuelas.shift() ? ['🦹', '¡EL LADRÓN!'] : null, true);
    else {
      amagos(T === 'campana' ? pick([0, 1, 1]) : T === 'final' ? pick([1, 2, 3]) : pick([0, 1]));
      ev.push({ t: t + rand(0, 1.4), k: 'campana', go: true });
    }
    const go = ev.find((e) => e.go)?.t ?? null;
    this.boom = T === 'mecha' ? rand(2.6, 5.4) : 0;
    const fin = go == null ? t + 0.7 : go + (this.boom || (T === 'pulso' ? 6 : LIMITE));
    // Ancla: a partir de aquí el tiempo de juego y el de pared van pegados.
    this.ancla = { wall: this.now(), time: this.time + this.acc };
    this.plan = { id: `${this.partida}-${this.round}`, ev, go, fin };
    const w = (x) => Math.round(this.pared(x) * 10) / 10;
    this.guion = {
      id: this.plan.id,
      ev: ev.map((e) => ({ t: w(e.t), k: e.k, v: e.v, emo: e.emo, go: e.go || undefined })),
      go: go == null ? null : w(go),
      fin: w(fin),
      hold: T === 'pulso' ? PULSO : 0,
      boom: this.boom ? 1 : 0,
    };
    for (const p of this.players) p.bot = this.pensar();
    this.latido = this.time + 0.4;
    this.fase('espera');
  }

  /** De segundos de juego a milisegundos de pared. */
  pared(t) {
    return this.ancla.wall + (t - this.ancla.time) * 1000;
  }

  /** Lo que hará la IA esta ronda: cuándo y qué. */
  pensar() {
    const { ev, go, fin } = this.plan;
    // Picar con un amago, como cualquiera.
    for (const e of ev) {
      if (e.go) break;
      const pica = this.tipo === 'abuela' ? 0.075 : e.k === 'item' ? 0.03 : e.k === 'ya' ? 0.1 : 0.05;
      if (Math.random() < pica) return { t: e.t + rand(0.32, 0.6), ev: 'pronto' };
    }
    if (go == null) return { t: fin, ev: 'quieto' };
    if (Math.random() < 0.03) return { t: go - rand(0.1, 0.7), ev: 'pronto' }; // los nervios
    if (this.boom) {
      const t = this.boom - 0.12 - Math.random() ** 1.6 * 1.5;
      return Math.random() < 0.14 ? { t: go + this.boom, ev: 'boom' } : { t: go + t, ev: 'tiro', ms: t * 1000 };
    }
    // Reacción + levantar el brazo: campana con cola hacia lo lento.
    const lee = this.plan.ev.find((e) => e.go).k === 'item' ? 90 : 0;
    const ms = 430 + lee + (Math.random() + Math.random() + Math.random()) * 120 + (Math.random() < 0.12 ? rand(100, 350) : 0);
    if (this.tipo === 'pulso') return { t: go + (ms + PULSO + Math.random() ** 2 * 1100) / 1000, saca: go + ms / 1000, ev: 'tiro' };
    return { t: go + ms / 1000, ev: 'tiro', ms };
  }

  // -------------------------------------------------------------- resultados
  /** Apunta el resultado de un jugador. Solo cuenta el primero. */
  aplica(p, ev, ms, cuando) {
    if (p.res || this.phase !== 'espera') return;
    p.res = { ev, ms };
    const s = this.sitio(p);
    const X = s.x - s.dir * (s.s < 1 ? 0.09 : 0.03); // que no tape el letrero
    const Y = s.y - 0.44 * s.s;
    if (ev === 'pronto') {
      p.falsas++;
      const e = [...this.plan.ev].reverse().find((q) => !q.go && q.t < cuando - 0.1);
      p.res.culpa = e && cuando - e.t < 1.3 ? e.n || e.v || { cabra: 'la cabra', gallo: 'el gallo', tapa: 'un caldero' }[e.k] : null;
      this.popup(X, Y, '¡SE ADELANTÓ!', '#ff6b57', 1.7);
      this.audio.boing();
      this.audio.tone({ freq: 700, to: 140, dur: 0.6, type: 'triangle', vol: 0.25, delay: 0.1 });
      this.ctx.vibrate(p.id, [60, 40, 160]);
    } else if (ev === 'boom') {
      p.hollin = true;
      this.audio.explode();
      this.shake = 1;
      this.chispas(s.x, s.y - 0.25 * s.s, ['#ffde59', '#ff7a1a', '#3b3b45', '#6b6470'], 34, 0.5);
      this.popup(X, Y, '¡BUM!', '#ffde59');
      this.ctx.vibrate(p.id, 300);
    } else if (ev === 'tiro') {
      if (this.tipo === 'mecha') this.audio.whoosh();
      this.audio.tone({ freq: 95, to: 60, dur: 0.2, type: 'sine', vol: 0.4 });
    }
  }

  /** Mensaje de un móvil con el resultado de su propio cronómetro. */
  informe(p, d) {
    if (this.phase !== 'espera' || d.id !== this.plan.id || p.res) return;
    if (d.ev === 'saca') {
      if (this.plan.go != null && this.time > this.plan.go - 0.25) p.saca = true;
      return;
    }
    const { go, fin } = this.plan;
    const ahora = this.time;
    if (d.ev === 'pronto') {
      const s = Number(d.s);
      return this.aplica(p, 'pronto', null, Number.isFinite(s) ? Math.min(ahora, ahora + (s - this.now()) / 1000) : ahora);
    }
    if (d.ev === 'quieto') return go == null && ahora > fin - 0.4 ? this.aplica(p, 'quieto') : undefined;
    if (go == null) return d.ev === 'tiro' ? this.aplica(p, 'pronto', null, ahora) : undefined;
    if (d.ev === 'nada' || d.ev === 'boom') return ahora > fin - 0.4 ? this.aplica(p, this.boom ? 'boom' : 'nada') : undefined;
    if (d.ev !== 'tiro') return;
    const ms = Number(d.ms);
    if (d.ms == null || !Number.isFinite(ms)) return;
    // Un disparo que aún no ha podido ocurrir no se admite.
    if (this.pared(go) + ms > this.now() + 250) return;
    if (Math.abs(Number(d.tarde) || 0) > 150) return this.aplica(p, 'nula'); // su móvil estaba dormido
    if (ms < MIN_TIRO + (this.tipo === 'pulso' ? PULSO : 0)) return this.aplica(p, 'pronto', null, go);
    if (ms > (fin - go) * 1000 + 30) return this.aplica(p, this.boom ? 'boom' : 'nada');
    this.aplica(p, 'tiro', ms);
  }

  resolver() {
    const doble = this.tipo === 'final' ? 2 : 1;
    this.doble = doble;
    const nogo = this.plan.go == null;
    const bien = this.players.filter((p) => p.res.ev === (nogo ? 'quieto' : 'tiro'));
    if (nogo) for (const p of bien) Object.assign(p, { lugar: 1, ganado: 2 });
    else {
      bien.sort((a, b) => (this.boom ? b.res.ms - a.res.ms : a.res.ms - b.res.ms));
      const tabla = PREMIO[this.players.length] || PREMIO[4];
      let base = 0;
      bien.forEach((p, i) => {
        if (Math.abs(p.res.ms - bien[base].res.ms) > EMPATE) base = i;
        p.lugar = base + 1;
        p.ganado = (tabla[base] ?? 0) * doble;
        if (!this.boom && this.tipo !== 'pulso') p.best = Math.min(p.best, p.res.ms);
      });
    }
    for (const p of this.players) if (p.res.ev === 'pronto' || p.res.ev === 'boom') p.ganado = -Math.min(1, p.points);
    this.gana = nogo ? [] : bien.filter((p) => p.lugar === 1);
    for (const p of nogo ? bien : this.gana) p.wins++;
    this.nogo = nogo;
    this.golpeado = 0;
    // Quién le tira a quién: el ganador a los demás; la abuela, a los bocazas.
    if (nogo) this.lanz = this.players.filter((p) => p.res.ev === 'pronto').map((a) => ({ de: null, a }));
    else {
      const otros = this.players.filter((p) => !this.gana.includes(p));
      const blancos = otros.length ? otros : this.gana;
      this.lanz = this.gana.length && this.players.length > 1 ? blancos.map((a, i) => ({ de: this.gana.filter((q) => q !== a)[i % Math.max(1, this.gana.length - (otros.length ? 0 : 1))], a })) : [];
    }
    this.mofas = shuffle(MOFAS);
    this.durTiro = this.lanz.length ? 3.1 : 1.9;
    this.fase('tiro');
    if (this.gana.length) this.motivo();
    else if (nogo && bien.length) this.audio.win();
  }

  cobrar() {
    for (const p of this.players) p.points += p.ganado;
    this.popups = [];
    this.fase('tabla');
    this.audio.clack(1);
  }

  siguiente() {
    if (this.round < this.rondas.length) return this.newRound();
    this.finished = true;
    this.audio.stopWind();
    this.audio.fanfare();
    this.audio.music('bolas');
    this.fase('results');
  }

  ranking() {
    return [...this.players].sort((a, b) => b.points - a.points || b.wins - a.wins || a.best - b.best || a.falsas - b.falsas);
  }

  // -------------------------------------------------------------------- mandos
  syncUi() {
    for (const p of this.players) this.sendUi(p);
  }

  sendUi(p) {
    if (p.isBot) return;
    const base = { layout: 'custom', name: 'duelo', pantalla: this.partida };
    if (this.phase === 'results') {
      const place = this.ranking().indexOf(p) + 1;
      this.ctx.ui(p.id, {
        layout: 'results',
        place,
        title: place === 1 ? '¡La mano más rápida de Maspalomas! 🤠' : place === 2 ? '¡Por un pestañeo!' : 'Más café por la mañana…',
        text: `${p.points} puntos · ${p.wins} ${p.wins === 1 ? 'duelo ganado' : 'duelos ganados'}${p.best < 9999 ? ` · mejor tiro ${seg(p.best)}` : ''}${p.falsas ? ` · ${p.falsas}× sin pantalones` : ''}`,
      });
    } else if (this.phase === 'intro') this.ctx.ui(p.id, { ...base, key: `i${this.partida}`, modo: 'intro' });
    else if (this.phase === 'funda' || this.phase === 'espera') {
      const T = TIPOS[this.tipo];
      // Misma clave en las dos fases: el mando no se redibuja y el dedo sigue
      // en la funda. El guion va aparte, por hud, hasta que el móvil confirma.
      this.ctx.ui(p.id, { ...base, key: `r${this.partida}${this.round}`, modo: 'ronda', r: `${this.partida}-${this.round}`, icon: T.icon, nombre: T.nombre, regla: this.regla });
    } else if (this.phase === 'tabla') {
      const { ev, ms } = p.res;
      const bien = ev === 'tiro' || ev === 'quieto';
      this.ctx.ui(p.id, {
        ...base,
        key: `f${this.partida}${this.round}`,
        modo: 'fin',
        tono: ev === 'pronto' || ev === 'boom' ? 'pronto' : p.lugar === 1 ? 'tiro' : 'espera',
        titulo: p.lugar === 1 ? (this.nogo ? '😇 ¡NERVIOS DE ACERO!' : '🏆 ¡DUELO GANADO!') : ev === 'pronto' ? '🩲 ¡Te adelantaste!' : ev === 'boom' ? '💥 ¡Chamuscado!' : ev === 'nula' ? '📵 A tu móvil se le fue la señal' : ev === 'nada' ? '😴 Te dormiste' : '💦 ¡Empapado!',
        grande: bien && !this.nogo ? `${p.lugar}º` : { pronto: '🩲', boom: '💥', quieto: '😇', nada: '😴', nula: '📵' }[ev],
        texto: ms != null ? (this.boom ? `a ${seg(this.boom * 1000 - ms)} del BUM` : seg(ms)) : '',
        nota: `${p.ganado > 0 ? '+' : ''}${p.ganado} puntos · llevas ${p.points}`,
      });
    }
  }

  playersChanged() {}

  input(id, d) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !d) return;
    if (d.b === 'reloj') {
      if (Number.isFinite(d.t) && Number.isFinite(d.n)) this.ctx.hud(id, { reloj: { n: d.n, t: d.t, s: this.now() } });
    } else if (d.b === 'listo') {
      if (!p.listo) this.audio.join();
      p.listo = true;
    } else if (d.b === 'funda') {
      p.funda = !!d.ok;
      p.acked = false; // si ha recargado la página, necesita otra vez el guion
    } else if (d.b === 'plan') p.acked = d.id === this.plan?.id;
    else if (d.b === 'duelo') this.informe(p, d);
    else if ('pulso' in d && p.saca) p.pulso = clamp(Number(d.pulso) || 0, 0, 1);
  }

  // Teclado (jugador 1): espacio desenfunda; en la ronda de pulso, mantenerlo.
  key(e, down) {
    if (e.key !== ' ') return;
    e.preventDefault();
    if (e.repeat) return;
    const p = this.players[0];
    p.keyboard = true;
    if (!down) {
      p.tKb = null;
      return;
    }
    p.listo = true;
    if (this.phase !== 'espera' || p.res) return;
    const { go } = this.plan;
    const ms = go == null ? -1 : this.now() - this.pared(go);
    if (ms < MIN_TIRO) this.aplica(p, 'pronto', null, this.time);
    else if (this.tipo === 'pulso') {
      p.saca = true;
      p.tKb = ms;
    } else this.aplica(p, 'tiro', ms);
  }

  // ---------------------------------------------------------------- simulación
  update(dt) {
    // Si el navegador da un tirón, `dt` llega recortado. Lo recuperamos para que
    // la campana de la pantalla suene a la vez que las de los móviles.
    if (this.ancla && this.phase === 'espera') {
      const falta = (this.now() - this.ancla.wall) / 1000 - (this.time + this.acc + dt - this.ancla.time);
      if (falta > 0.025) dt += Math.min(falta, 15);
    }
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.time += STEP;
      this.tick(STEP);
    }
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.flash = Math.max(0, this.flash - dt * 3);
  }

  tick(dt) {
    const lento = this.phase === 'tiro' && this.t > 0.95 && this.t < 1.75 ? 0.35 : 1;
    this.efectos(dt * lento);
    const t = this.t;
    switch (this.phase) {
      case 'intro': {
        for (const p of this.players) if (p.keyboard || (this.auto(p) && t > 1 + p.i * 0.5)) p.listo = true;
        if ((t > 5 && this.players.every((p) => p.listo)) || t > 18) this.newRound();
        break;
      }
      case 'funda':
        for (const p of this.players) if (this.auto(p)) p.funda = true;
        if ((t > 3.4 && this.players.every((p) => p.funda)) || t > 9) this.armar();
        break;
      case 'espera':
        this.esperar(dt);
        break;
      case 'tiro':
        this.disparar();
        if (t > this.durTiro) this.cobrar();
        break;
      case 'tabla':
        if (t > 3.2) this.siguiente();
        break;
    }
  }

  esperar(dt) {
    const { ev, go, fin } = this.plan;
    const now = this.time;
    for (const p of this.players) {
      if (this.auto(p)) {
        if (p.bot.saca && now > p.bot.saca) {
          p.saca = true;
          p.pulso = rampa(now, p.bot.saca, p.bot.t);
        }
        if (now >= p.bot.t) this.aplica(p, p.bot.ev, p.bot.ms ?? (go == null ? null : (now - go) * 1000), now);
      } else if (p.keyboard) {
        if (p.saca && !p.res) {
          p.pulso = clamp(p.pulso + (p.tKb != null ? dt : -dt) / (PULSO / 1000), 0, 1);
          if (p.pulso >= 1) this.aplica(p, 'tiro', (now - go) * 1000);
        }
        if (go == null && now > fin) this.aplica(p, 'quieto');
      } else if (!p.acked && !p.res && now > p.reenvio) {
        p.reenvio = now + 0.2;
        this.ctx.hud(p.id, { plan: { ...this.guion, now: this.now() } });
      }
    }
    for (const e of ev) {
      if (!e.snd && e.t - now < 0.1) {
        e.snd = true;
        // Los altavoces tardan: adelantamos lo que el navegador nos diga.
        this.suena(e, Math.max(0, e.t - now - Math.min(0.09, this.audio.ctx?.outputLatency || 0)));
      }
      if (!e.done && e.t <= now) {
        e.done = true;
        e.at = now;
        this.actual = e;
        if (e.k === 'campana') {
          this.shake = 0.35;
          this.flash = 0.7;
        } else if (e.k === 'tapa') this.chispas(0.5, 0.7, ['#cfd3dc', '#8d93a3'], 9, 0.3);
      }
    }
    if (now > this.latido && !this.players.some((p) => p.res)) {
      this.latido = now + 1.05 - Math.min(0.5, this.t * 0.06);
      this.audio.tone({ freq: 62, to: 42, dur: 0.16, type: 'sine', vol: 0.5 });
      this.audio.tone({ freq: 56, to: 38, dur: 0.18, type: 'sine', vol: 0.35, delay: 0.17 });
    }
    if (this.boom && go && now > go && now < go + this.boom && now > (this.tictac || 0)) {
      this.tictac = now + 0.13;
      this.audio.noise({ dur: 0.1, vol: 0.12, type: 'highpass', freq: 4500 });
    }
    if (now > fin + GRACIA) for (const p of this.players) this.aplica(p, go == null ? 'quieto' : this.boom ? 'boom' : 'nada');
    // Con todos dentro, un respiro de suspense y se dice.
    if (this.players.every((p) => p.res)) {
      this.quedan ??= now + (this.players.some((p) => p.res.ev === 'tiro') ? 0.75 : 1.3);
      if (now > this.quedan) this.resolver();
    }
  }

  /** Reparto de leña: zum al ganador, disparo a cámara lenta y remojón. */
  disparar() {
    const t = this.t;
    if (!this.lanz.length) return;
    if (!this.volando && t > 0.95) {
      this.volando = true;
      if (!this.nogo) this.flash = 0.5;
      this.tiros = this.lanz.map((l, i) => ({ ...l, u: 0, ini: 0.95 + i * 0.08 }));
      const a = this.gana[0]?.arma;
      if (this.nogo) this.audio.whoosh();
      else if (a === 1) this.audio.pop();
      else if (a === 3) this.audio.dash(1);
      else this.audio.squirt();
    }
    for (const q of this.tiros) {
      q.u = rampa(t, q.ini, q.ini + 0.72);
      if (q.u >= 1 && !q.fin) {
        q.fin = true;
        this.impacto(q);
      } else if (q.u > 0 && q.u < 1 && q.de && Math.random() < 0.5) {
        const [x, y] = this.trayecto(q);
        this.particles.push({ x, y, vx: rand(-0.03, 0.03), vy: rand(-0.02, 0.05), g: 0.4, life: 0.5, max: 0.5, color: pick(ARMAS[q.de.arma].col), size: rand(3, 8) });
      }
    }
    if (t > this.durTiro - 0.05) this.volando = false;
  }

  impacto({ de, a }) {
    const s = this.sitio(a);
    const y = s.y - 0.36 * s.s;
    this.shake = 0.6;
    if (de) {
      a.moja = de.arma;
      this.chispas(s.x, y, ARMAS[de.arma].col, 34, 0.55);
      this.audio[de.arma === 3 ? 'crumble' : 'splat']();
      if (!this.golpeado++) this.popup(s.x, y - 0.12, ARMAS[de.arma].golpe, ARMAS[de.arma].col[0]);
      else this.popup(s.x, y - (s.s < 1 ? 0.2 : 0.12), this.mofas[this.golpeado % this.mofas.length], '#fff');
    } else {
      a.golpe = 1;
      this.audio.smash();
      this.popup(s.x, y - 0.12, '¡CHANCLAZO!', '#ff8fc7');
    }
    // El sombrero, a volar.
    a.gorro = { x: 0, y: 0, vx: -rand(26, 46), vy: -rand(110, 150), a: 0, va: rand(-9, -5) };
    this.ctx.vibrate(a.id, 120);
  }

  trayecto(q) {
    const b = this.sitio(q.a);
    const to = [b.x, b.y - 0.36 * b.s];
    let from = [0.5, 0.42];
    if (q.de) {
      const a = this.sitio(q.de);
      from = [a.x + a.dir * 0.09 * a.s, a.y - 0.3 * a.s];
    }
    return [from[0] + (to[0] - from[0]) * q.u, from[1] + (to[1] - from[1]) * q.u - Math.sin(q.u * Math.PI) * 0.12];
  }

  efectos(dt) {
    for (const q of this.particles) {
      q.life -= dt;
      q.vy += (q.g ?? 0.9) * dt;
      q.x += q.vx * dt * 0.6;
      q.y += q.vy * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const q of this.popups) q.t -= dt;
    this.popups = this.popups.filter((q) => q.t > 0);
    const ease = (v, a, k) => v + (a - v) * Math.min(1, dt * k);
    for (const p of this.players) {
      const gana = this.gana?.includes(p) && this.phase === 'tiro';
      const arriba = p.res?.ev === 'tiro' || p.saca || (p.res?.ev === 'pronto' && this.time);
      p.arm = ease(p.arm, arriba && this.phase !== 'tabla' ? 1 : 0, 16);
      p.pant = ease(p.pant, p.res?.ev === 'pronto' ? 1 : 0, 9);
      p.salto = gana && this.t > 1.9 ? Math.abs(Math.sin(this.time * 9 + p.i)) : 0;
      if (p.gorro) {
        const q = p.gorro;
        q.vy += 330 * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.a += q.va * dt;
        if (q.y > 90) Object.assign(q, { y: 90, vx: 0, vy: 0, va: 0, a: Math.PI });
      }
    }
    // Cámara.
    let c = { x: 0.5, y: 0.55, z: 1 };
    let k = 3;
    if (this.phase === 'espera') c.z = 1 + Math.min(0.1, this.t * 0.012);
    if (this.phase === 'tiro' && this.lanz.length) {
      const g = this.gana[0];
      const t = this.t;
      if (t < 1.05 && g) {
        const s = this.sitio(g);
        c = { x: s.x + s.dir * 0.05, y: s.y - 0.3 * s.s, z: 2.1 };
        k = 9;
      } else if (t < 1.75) {
        c = { x: 0.5, y: 0.6, z: 1.12 };
        k = 7;
      }
    }
    for (const a of ['x', 'y', 'z']) this.cam[a] = ease(this.cam[a], c[a], k);
    const hay = this.phase === 'espera' && !this.boom && this.players.some((p) => p.res?.ev === 'tiro');
    this.sus = ease(this.sus, hay ? 1 : 0, hay ? 12 : 9);
    this.alba = ease(this.alba, this.phase === 'results' ? 1 : (this.round - 1) / (this.rondas.length - 1), 0.8);
    // Aulaga rodante.
    this.bola.next -= dt;
    if (this.bola.next < 0) Object.assign(this.bola, { x: -0.1, v: rand(0.1, 0.2), next: rand(11, 18) });
    this.bola.x += this.bola.v * dt;
  }

  chispas(x, y, colores, n, v) {
    for (let i = 0; i < n && this.particles.length < 420; i++) {
      const a = rand(0, TAU);
      const s = rand(0.2, 1) * v;
      const life = rand(0.4, 1);
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - v * 0.5, life, max: life, color: colores[i % colores.length], size: rand(3, 11) });
    }
  }

  popup(x, y, text, color, t = 1.3) {
    this.popups.push({ x, y, text, color, t, t0: t });
  }

  // ------------------------------------------------------------------ sonido
  suena(e, d) {
    const a = this.audio;
    if (e.k === 'campana') [1, 2.01, 2.76, 5.4].forEach((k, i) => a.tone({ freq: 392 * k, dur: 2.4 - i * 0.5, type: 'sine', vol: 0.55 / (i + 1), attack: 0.003, delay: d }));
    else if (e.k === 'item') {
      a.tone({ freq: 300, to: 180, dur: 0.1, type: 'triangle', vol: 0.45, delay: d });
      a.noise({ dur: 0.05, vol: 0.25, freq: 1800, delay: d });
    } else if (e.k === 'cabra') for (let k = 0; k < 7; k++) a.tone({ freq: k % 2 ? 400 : 480, dur: 0.08, type: 'sawtooth', vol: 0.2, delay: d + k * 0.07 });
    else if (e.k === 'gallo') [[620, 740, 0.12], [780, 900, 0.12], [1000, 1180, 0.22], [1150, 700, 0.5]].reduce((q, [f, to, l]) => (a.tone({ freq: f, to, dur: l, type: 'sawtooth', vol: 0.16, delay: q }), q + l * 0.95), d);
    else if (e.k === 'tapa') [1870, 2650, 3720].forEach((f) => a.tone({ freq: f, dur: 0.35, type: 'triangle', vol: 0.18, delay: d }));
    else a.tone({ freq: 330, to: 200, dur: 0.35, type: 'square', vol: 0.18, delay: d });
  }

  /** Rasgueo de timple para la carta de cada ronda. */
  rasgueo() {
    const notas = this.round % 2 ? [440, 523, 659, 880] : [392, 494, 587, 784];
    for (let k = 0; k < 3; k++) notas.forEach((f, i) => this.audio.tone({ freq: f, dur: 0.35, type: 'triangle', vol: 0.16, attack: 0.003, delay: [0, 0.32, 0.48][k] + i * 0.022 }));
  }

  motivo() {
    [[330, 0], [494, 0.16], [440, 0.32], [659, 0.5]].forEach(([f, d]) => this.audio.tone({ freq: f, dur: 0.3, type: 'square', vol: 0.12, delay: d }));
  }

  // ------------------------------------------------------------------ dibujo
  /** Sitio de cada duelista en fracciones de pantalla. */
  sitio(p) {
    const n = this.players.length;
    const S = {
      1: [[0.25, 0.905, 1]],
      2: [[0.2, 0.905, 1.12], [0.8, 0.905, 1.12]],
      3: [[0.15, 0.905, 1], [0.85, 0.905, 1], [0.3, 0.8, 0.76]],
      4: [[0.13, 0.905, 1], [0.87, 0.905, 1], [0.285, 0.8, 0.76], [0.715, 0.8, 0.76]],
    }[n][p.i];
    return { x: S[0], y: S[1], s: S[2], dir: S[0] < 0.5 ? 1 : -1 };
  }

  render(g, w, h) {
    const t = this.time;
    g.save();
    const { x, y, z } = this.cam;
    // Que el zum no enseñe lo que hay fuera del decorado.
    const cx = clamp(x, 0.5 / z, 1 - 0.5 / z) * w;
    const cy = clamp(y, 0.5 / z, 1 - 0.5 / z) * h;
    g.translate(w / 2, h / 2);
    if (this.shake > 0) g.translate(rand(-1, 1) * this.shake * 10, rand(-1, 1) * this.shake * 10);
    g.scale(z, z);
    g.translate(-cx, -cy);
    this.drawEscena(g, w, h, t);
    this.drawCentro(g, w, h, t);
    if (this.sus > 0.01) {
      // ¿Quién ha sido? Contraluz hasta que se sabe.
      g.fillStyle = `rgba(24,8,34,${0.62 * this.sus})`;
      g.fillRect(-40, -40, w + 80, h + 80);
      const sol = g.createRadialGradient(w / 2, h * 0.52, 0, w / 2, h * 0.52, h * 0.55);
      sol.addColorStop(0, `rgba(255,240,190,${this.sus})`);
      sol.addColorStop(0.42, `rgba(255,196,84,${0.95 * this.sus})`);
      sol.addColorStop(0.46, `rgba(255,120,50,${0.4 * this.sus})`);
      sol.addColorStop(1, 'rgba(255,120,50,0)');
      g.fillStyle = sol;
      g.fillRect(-40, -40, w + 80, h + 80);
    }
    if (this.phase !== 'intro') {
      const orden = [...this.players].sort((a, b) => this.sitio(a).y - this.sitio(b).y);
      for (const p of orden) this.drawDuelista(g, w, h, p, t);
    }
    for (const q of this.tiros) if (q.u > 0 && q.u < 1) this.drawTiro(g, w, h, q);
    for (const q of this.particles) {
      g.globalAlpha = clamp((q.life / q.max) * 1.6, 0, 1);
      disc(g, q.x * w, q.y * h, (q.size * h) / 900, q.color);
    }
    g.globalAlpha = 1;
    for (const q of this.popups) {
      const f = q.t / q.t0;
      const pop = 1 + Math.max(0, f - 0.85) * 3;
      g.globalAlpha = Math.min(1, f * 4);
      const medio = (q.text.length * h * 0.052 * 0.42) / w + 0.01;
      label(g, q.text, clamp(q.x, medio, 1 - medio) * w, q.y * h - (1 - f) * h * 0.05, h * 0.052 * pop, q.color);
      g.globalAlpha = 1;
    }
    g.restore();

    if (this.flash > 0) {
      g.fillStyle = `rgba(255,250,225,${this.flash * 0.8})`;
      g.fillRect(0, 0, w, h);
    }
    if (this.phase === 'espera' || this.phase === 'tiro') this.drawCine(g, w, h);
    if (this.phase === 'espera') this.drawOjos(g, w, h, t);
    this.drawHud(g, w, h, t);
  }

  drawEscena(g, w, h, t) {
    const k = this.alba;
    const H = h * 0.6; // horizonte
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, mezcla('#1a1140', '#3f86d6', k));
    sky.addColorStop(0.45, mezcla('#5b2a72', '#8cc4ee', k));
    sky.addColorStop(0.78, mezcla('#e0587a', '#ffd7a0', k));
    sky.addColorStop(1, mezcla('#ffb052', '#fff0c4', k));
    g.fillStyle = sky;
    g.fillRect(-40, -40, w + 80, H + 60);
    for (const s of this.estrellas) {
      g.globalAlpha = clamp((1 - k * 1.6) * (0.6 + 0.4 * Math.sin(t * 2 + s.p)), 0, 1);
      disc(g, s.x * w, s.y * h, s.r, '#fff');
    }
    g.globalAlpha = 1;
    // Sol saliendo del mar.
    const sy = H - h * (0.02 + 0.2 * k);
    const sol = g.createRadialGradient(w / 2, sy, h * 0.05, w / 2, sy, h * 0.62);
    sol.addColorStop(0, 'rgba(255,236,170,0.95)');
    sol.addColorStop(0.3, 'rgba(255,190,90,0.4)');
    sol.addColorStop(1, 'rgba(255,150,80,0)');
    g.fillStyle = sol;
    g.fillRect(-40, -40, w + 80, H + 60);
    disc(g, w / 2, sy, h * 0.135, '#fff1bd');
    for (let i = 0; i < 7; i++) {
      const x = ((i * 0.171 + t * 0.0025) % 1.2) - 0.1;
      const y = 0.1 + ((i * 0.37) % 1) * 0.36;
      g.fillStyle = mezcla('#c8557f', '#ffffff', k);
      g.globalAlpha = 0.42;
      g.beginPath();
      g.ellipse(x * w, y * h, w * 0.09, h * 0.011, 0, 0, TAU);
      g.ellipse(x * w + w * 0.03, y * h - h * 0.012, w * 0.045, h * 0.011, 0, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
    }
    // Mar con el reflejo.
    g.fillStyle = mezcla('#7a3f78', '#3fa0c8', k);
    g.fillRect(-40, H, w + 80, h * 0.07);
    for (let i = 0; i < 26; i++) {
      const y = H + ((i * 0.618) % 1) * h * 0.055;
      const l = (0.012 + 0.03 * Math.abs(Math.sin(t * 1.3 + i))) * w;
      g.fillStyle = 'rgba(255,232,170,0.7)';
      g.fillRect(w / 2 + Math.sin(i * 7.7) * h * 0.17 - l / 2, y, l, 2.5);
    }
    this.drawFaro(g, w * 0.075, H + h * 0.02, h * 0.3, k, t);
    // Dunas: cara al sol y cara en sombra.
    const duna = (y0, amp, f, ph, luz, som) => {
      const Y = (x) => h * (y0 - amp * Math.abs(Math.sin(x * f + ph)) ** 1.5);
      g.fillStyle = luz;
      g.beginPath();
      g.moveTo(-40, h + 40);
      for (let i = 0; i <= 60; i++) g.lineTo(-40 + (i / 60) * (w + 80), Y(i / 60));
      g.lineTo(w + 40, h + 40);
      g.fill();
      g.fillStyle = som;
      for (let c = Math.ceil((ph - Math.PI / 2) / Math.PI); c < 9; c++) {
        const x = (c * Math.PI + Math.PI / 2 - ph) / f;
        if (x < -0.1 || x > 1.1) continue;
        const lado = x < 0.5 ? -1 : 1; // la sombra cae al otro lado del sol
        g.beginPath();
        g.moveTo(x * w, Y(x));
        g.quadraticCurveTo((x + lado * 0.05) * w, h * (y0 - amp * 0.35), (x + (lado * 0.95) / f) * w, h * (y0 + 0.012));
        g.quadraticCurveTo((x + lado * 0.03) * w, h * (y0 + 0.03), (x - lado * 0.02) * w, h * (y0 + 0.03));
        g.quadraticCurveTo((x + lado * 0.03) * w, h * (y0 - amp * 0.4), x * w, Y(x));
        g.fill();
      }
    };
    duna(0.665, 0.075, 7, 0.4, mezcla('#c77a5c', '#f0cf94', k), mezcla('#8a4560', '#cfa066', k));
    duna(0.71, 0.06, 9.5, 2.1, mezcla('#d98e5e', '#f6d99c', k), mezcla('#9a5160', '#d8ab6c', k));
    const suelo = g.createLinearGradient(0, h * 0.69, 0, h);
    suelo.addColorStop(0, mezcla('#e59d62', '#f9e0a8', k));
    suelo.addColorStop(1, mezcla('#8f4a52', '#d9a965', k));
    g.fillStyle = suelo;
    g.fillRect(-40, h * 0.7, w + 80, h * 0.36);
    g.strokeStyle = mezcla('#7b3d4a', '#c09052', k);
    g.globalAlpha = 0.35;
    for (let i = 0; i < 12; i++) {
      const y = h * (0.725 + 0.27 * (i / 12) ** 1.35);
      g.lineWidth = 1 + i * 0.35;
      g.beginPath();
      for (let j = 0; j <= 30; j++) g.lineTo(-40 + (j / 30) * (w + 80), y + Math.sin(j * 0.9 + i * 1.7) * (2 + i * 0.7));
      g.stroke();
    }
    g.globalAlpha = 1;
    for (const m of this.matas) this.drawMata(g, m.x * w, (m.y + 0.02) * h, m.s * h * 0.045, m.k, k);
    if (this.bola.x < 1.1) {
      const bx = this.bola.x * w;
      const by = h * 0.8 - Math.abs(Math.sin(this.bola.x * 26)) * h * 0.035;
      const r = h * 0.03;
      disc(g, bx, h * 0.832, r, 'rgba(60,20,40,0.3)', r * 0.25);
      g.save();
      g.translate(bx, by);
      g.rotate(this.bola.x * 38);
      g.strokeStyle = '#8a5a34';
      g.lineWidth = 2.5;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.ellipse(0, 0, r, r * Math.abs(Math.cos(i * 0.7)), i * 0.9, 0, TAU);
        g.stroke();
      }
      g.restore();
    }
  }

  drawFaro(g, x, y, H, k, t) {
    const c = mezcla('#5a2f56', '#cfae8c', k);
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x - H * 0.075, y);
    g.lineTo(x - H * 0.045, y - H * 0.8);
    g.lineTo(x + H * 0.045, y - H * 0.8);
    g.lineTo(x + H * 0.075, y);
    g.fill();
    g.fillRect(x - H * 0.068, y - H * 0.83, H * 0.136, H * 0.04);
    g.fillRect(x - H * 0.03, y - H * 0.94, H * 0.06, H * 0.12);
    disc(g, x, y - H * 0.94, H * 0.032, c);
    g.fillRect(x - H * 0.24, y - H * 0.12, H * 0.48, H * 0.14);
    disc(g, x, y - H * 0.885, H * 0.03 * (1 + 0.5 * Math.max(0, Math.sin(t * 1.6))), '#fff3b0');
  }

  drawMata(g, x, y, s, tipo, k) {
    disc(g, x, y, s * 0.9, 'rgba(60,20,40,0.25)', s * 0.16);
    if (tipo === 0) {
      // Tunera
      for (const [dx, dy, r, a] of [[0, 0.5, 0.45, 0], [-0.42, 1.05, 0.34, -0.5], [0.4, 1.1, 0.36, 0.5], [0.05, 1.5, 0.3, 0.1]]) {
        g.fillStyle = mezcla('#3f5148', '#5f9a4e', k);
        g.beginPath();
        g.ellipse(x + dx * s, y - dy * s, r * s * 0.8, r * s * 1.25, a, 0, TAU);
        g.fill();
        disc(g, x + (dx + 0.1) * s, y - (dy + r * 1.2) * s, s * 0.1, '#e0486b');
      }
      return;
    }
    g.strokeStyle = mezcla(tipo === 1 ? '#5c5a3c' : '#6b4a3c', tipo === 1 ? '#8aa055' : '#b39a5c', k);
    g.lineWidth = Math.max(2, s * 0.09);
    for (let i = -4; i <= 4; i++) {
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + i * s * 0.1, y - s * 0.6, x + i * s * 0.24, y - s * (1 - Math.abs(i) * 0.11));
      g.stroke();
    }
  }

  /** Lo que manda en cada ronda: espadaña con campana, letrero o casa. */
  drawCentro(g, w, h, t) {
    if (this.phase === 'intro' || this.phase === 'results') return;
    const e = this.actual;
    const hace = e ? this.time - e.at : 99;
    if (this.tipo === 'abuela') {
      const furia = this.phase === 'tiro' && this.nogo && this.lanz.length; // la abuela se asoma a dar lo suyo
      if (furia) this.drawCasa(g, w / 2, h * 0.75, h * 0.42, { v: '👵' }, Math.min(0.9, this.t));
      else this.drawCasa(g, w / 2, h * 0.75, h * 0.42, e, hace);
    }
    else if (this.buena) this.drawLetrero(g, w / 2, h * 0.76, h, e, hace);
    else this.drawEspadana(g, w / 2, h * 0.755, h * 0.42, e, hace, t);
    if (e && this.phase === 'espera' && e.k !== 'item' && e.k !== 'campana' && hace < 1.5 && this.sus < 0.15) {
      const pop = 1 + Math.max(0, 0.16 - hace) * 4;
      const txt = { cabra: '¡BEEEE!', gallo: '¡KIKIRIKÍ!', tapa: '¡CLONC!' }[e.k];
      if (txt) label(g, txt, w / 2 + (e.k === 'cabra' ? h * 0.34 : 0), h * (e.k === 'cabra' ? 0.52 : 0.21), h * 0.075 * pop, '#fff');
      else label(g, hace < 0.45 ? '¡YA…' : e.v, w / 2, h * 0.24, h * 0.13 * pop, hace < 0.45 ? '#ffc312' : '#fff');
    }
    if (this.boom && this.plan?.go && this.time > this.plan.go && this.phase === 'espera') this.drawMecha(g, w, h, t);
  }

  drawEspadana(g, x, y, H, e, hace, t) {
    const k = this.alba;
    const W = H * 0.36;
    const cal = mezcla('#d9a7a0', '#fff8ec', k);
    const som = mezcla('#8a5468', '#d8c3a8', k);
    const piedra = mezcla('#3d2438', '#6d5a55', k);
    g.fillStyle = 'rgba(50,14,44,0.35)';
    g.beginPath();
    g.moveTo(x - W * 0.6, y);
    g.lineTo(x + W * 0.6, y);
    g.lineTo(x + W * 1.1, y + H * 0.5);
    g.lineTo(x - W * 1.1, y + H * 0.5);
    g.fill();
    const muro = () => {
      g.beginPath();
      g.moveTo(x - W / 2, y);
      g.lineTo(x - W / 2, y - H * 0.62);
      g.quadraticCurveTo(x - W * 0.36, y - H * 0.66, x - W * 0.34, y - H * 0.76);
      g.quadraticCurveTo(x, y - H * 1.02, x + W * 0.34, y - H * 0.76);
      g.quadraticCurveTo(x + W * 0.36, y - H * 0.66, x + W / 2, y - H * 0.62);
      g.lineTo(x + W / 2, y);
      // Hueco de la campana (se ve el cielo detrás).
      g.moveTo(x + W * 0.24, y - H * 0.38);
      g.lineTo(x + W * 0.24, y - H * 0.6);
      g.arc(x, y - H * 0.6, W * 0.24, 0, Math.PI, true);
      g.lineTo(x - W * 0.24, y - H * 0.38);
      g.closePath();
    };
    muro();
    g.fillStyle = cal;
    g.fill('evenodd');
    g.strokeStyle = piedra;
    g.lineWidth = H * 0.022;
    g.stroke();
    g.fillStyle = som;
    g.fillRect(x + W * 0.36, y - H * 0.6, W * 0.12, H * 0.6);
    g.fillStyle = piedra;
    for (let i = 0; i < 6; i++) g.fillRect(x - W / 2, y - H * (0.09 + i * 0.1), W * (i % 2 ? 0.12 : 0.18), H * 0.05);
    g.fillRect(x - W * 0.6, y - H * 0.04, W * 1.2, H * 0.05);
    g.fillRect(x - W * 0.3, y - H * 0.38, W * 0.6, H * 0.025);
    g.fillStyle = mezcla('#4a2a22', '#7a4a2a', k);
    roundRect(g, x - W * 0.15, y - H * 0.26, W * 0.3, H * 0.24, W * 0.14);
    g.fill();
    // Campana
    const suena = e?.k === 'campana';
    const a = suena ? Math.sin(hace * 13) * 0.75 * Math.exp(-hace * 0.7) : Math.sin(t * 0.9) * 0.03;
    g.save();
    g.translate(x, y - H * 0.655);
    if (suena && hace < 1.4) {
      g.strokeStyle = '#fff6c9';
      for (let i = 0; i < 3; i++) {
        const u = (hace * 1.5 + i / 3) % 1;
        g.globalAlpha = (1 - u) * (1 - hace / 1.4);
        g.lineWidth = H * 0.025;
        g.beginPath();
        g.arc(0, H * 0.1, H * (0.15 + u * 0.75), 0, TAU);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    g.rotate(a);
    const b = H * 0.105;
    g.fillStyle = mezcla('#8a5a1f', '#e0a63a', 0.35 + k * 0.65);
    g.beginPath();
    g.moveTo(-b * 0.5, 0);
    g.quadraticCurveTo(-b * 0.55, b * 1.1, -b, b * 1.7);
    g.lineTo(b, b * 1.7);
    g.quadraticCurveTo(b * 0.55, b * 1.1, b * 0.5, 0);
    g.quadraticCurveTo(0, -b * 0.4, -b * 0.5, 0);
    g.fill();
    g.fillStyle = '#5c3a12';
    g.fillRect(-b, b * 1.55, b * 2, b * 0.2);
    disc(g, 0, b * 1.95, b * 0.24, '#3a2410');
    g.restore();
    // Veleta: el gallo que se cree despertador. Y la cabra, a lo suyo.
    const canta = e?.k === 'gallo' && hace < 1.2 && this.phase === 'espera';
    this.bicho(g, '🐓', x, y - H * 0.9 - (canta ? H * 0.04 : 0), H * (canta ? 0.24 : 0.13), canta ? Math.sin(hace * 30) * 0.12 : 0);
    const bala = e?.k === 'cabra' && hace < 1.2 && this.phase === 'espera';
    this.bicho(g, '🐐', x + W * 0.95, y + H * 0.03 - (bala ? Math.abs(Math.sin(hace * 9)) * H * 0.12 : 0), H * (bala ? 0.27 : 0.19), 0);
    if (suena && hace < 1.6 && this.phase === 'espera' && this.sus < 0.15 && !this.boom) label(g, '¡TOLÓN!', x, y - H * 1.08, H * 0.2 * (1 + Math.max(0, 0.15 - hace) * 4), '#ffc312');
  }

  bicho(g, emo, x, y, s, a, flip = false) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    if (flip) g.scale(-1, 1);
    g.font = `${Math.round(s)}px system-ui`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText(emo, 0, 0);
    g.restore();
  }

  drawLetrero(g, x, y, h, e, hace) {
    const W = h * 0.68;
    const H = h * 0.27;
    const top = h * 0.25;
    g.fillStyle = '#6b3f22';
    g.fillRect(x - W * 0.42, top, h * 0.025, y - top);
    g.fillRect(x + W * 0.42 - h * 0.025, top, h * 0.025, y - top);
    const giro = e ? clamp(hace / 0.09, 0.08, 1) : 1; // se da la vuelta con cada palabra
    g.save();
    g.translate(x, top + H / 2);
    g.scale(1, giro);
    g.fillStyle = '#4a2814';
    roundRect(g, -W / 2 - 8, -H / 2 - 8, W + 16, H + 16, 20);
    g.fill();
    g.fillStyle = e ? '#fff3d6' : '#c98d52';
    roundRect(g, -W / 2, -H / 2, W, H, 14);
    g.fill();
    g.strokeStyle = 'rgba(90,50,20,0.25)';
    g.lineWidth = 3;
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo(-W / 2 + 10, -H / 2 + (H * i) / 4);
      g.lineTo(W / 2 - 10, -H / 2 + (H * i) / 4 + 4);
      g.stroke();
    }
    g.textAlign = 'center';
    g.fillStyle = '#2b1608';
    if (!e) {
      g.font = `900 ${Math.round(H * 0.3)}px system-ui`;
      g.fillText('ATENTOS…', 0, H * 0.1);
    } else if (e.emo) {
      g.font = `${Math.round(H * 0.8)}px system-ui`;
      g.fillText(e.v, 0, H * 0.29);
    } else {
      g.font = `900 ${Math.round(H * (e.v.length > 6 ? 0.4 : 0.55))}px system-ui`;
      g.fillText(e.v, 0, H * 0.19, W - 30);
    }
    g.restore();
  }

  drawCasa(g, x, y, H, e, hace) {
    const k = this.alba;
    const W = H * 1.25;
    const cal = mezcla('#dba79c', '#fff6e6', k);
    const mad = mezcla('#4d2620', '#7f4a24', k);
    g.fillStyle = 'rgba(50,14,44,0.35)';
    g.fillRect(x - W * 0.52, y, W * 1.04, H * 0.09);
    g.fillStyle = cal;
    g.fillRect(x - W / 2, y - H, W, H);
    // Tejado de teja
    g.fillStyle = mezcla('#8a3a3a', '#c9623a', k);
    g.beginPath();
    g.moveTo(x - W * 0.56, y - H);
    g.lineTo(x - W * 0.47, y - H * 1.17);
    g.lineTo(x + W * 0.47, y - H * 1.17);
    g.lineTo(x + W * 0.56, y - H);
    g.fill();
    for (let i = 0; i < 17; i++) disc(g, x - W * 0.53 + i * W * 0.066, y - H, W * 0.034, i % 2 ? '#b5532f' : '#d8744a');
    g.fillStyle = mad;
    roundRect(g, x - W * 0.42, y - H * 0.34, W * 0.18, H * 0.34, 6);
    g.fill();
    g.fillRect(x + W * 0.24, y - H * 0.3, W * 0.18, H * 0.2);
    // Ventana del balcón
    const vw = W * 0.4;
    const vh = H * 0.44;
    const vy = y - H * 0.9;
    const abre = e && this.phase !== 'funda' ? clamp(hace / 0.1, 0, 1) * (hace > 0.95 && !e.go ? clamp(1 - (hace - 0.95) / 0.1, 0, 1) : 1) : 0;
    g.fillStyle = '#2a1226';
    g.fillRect(x - vw / 2, vy, vw, vh);
    if (e && abre > 0) {
      g.fillStyle = 'rgba(255,205,110,0.85)';
      g.fillRect(x - vw / 2, vy, vw, vh);
      g.save();
      g.beginPath();
      g.rect(x - vw / 2, vy, vw, vh);
      g.clip();
      this.bicho(g, e.v, x, vy + vh * 0.88 + (1 - abre) * vh, vh * 0.8, Math.sin(hace * 9) * 0.05);
      g.restore();
    }
    // Contraventanas verdes
    const hoja = vw * 0.5 * (1 - abre * 0.82);
    g.fillStyle = mezcla('#2f5a4c', '#2f8a5c', k);
    g.fillRect(x - vw / 2 - vw * 0.4 * abre, vy, hoja + 2, vh);
    g.fillRect(x + vw / 2 - hoja + vw * 0.4 * abre, vy, hoja + 2, vh);
    // Balcón de madera
    g.fillStyle = mad;
    g.fillRect(x - W * 0.36, y - H * 0.48, W * 0.72, H * 0.035);
    g.fillRect(x - W * 0.36, y - H * 0.36, W * 0.72, H * 0.04);
    for (let i = 0; i <= 12; i++) g.fillRect(x - W * 0.355 + i * W * 0.0575, y - H * 0.47, W * 0.018, H * 0.12);
    if (e && hace < 1.1 && this.phase === 'espera') label(g, e.n, x, y - H * 1.24, H * 0.13, '#fff');
  }

  drawMecha(g, w, h, t) {
    const u = clamp((this.time - this.plan.go) / this.boom, 0, 1);
    // Arde a tirones: mirarla ayuda, contar no.
    const q = clamp(1 - (u + 0.07 * Math.sin(u * 12.57)), 0, 1);
    const x0 = w / 2 + h * 0.13;
    const y0 = h * 0.34;
    const L = h * 0.42;
    const at = (s) => [x0 + s * L, y0 + Math.sin(s * 9) * h * 0.022 - s * h * 0.03];
    g.lineCap = 'round';
    g.strokeStyle = INK;
    g.lineWidth = 15;
    const traza = (hasta) => {
      g.beginPath();
      for (let i = 0; i <= 30; i++) g.lineTo(...at((i / 30) * hasta));
      g.stroke();
    };
    traza(q);
    g.strokeStyle = '#f2dcae';
    g.lineWidth = 8;
    traza(q);
    const temb = (1 - q) * 6;
    g.save();
    g.translate(w / 2 + rand(-temb, temb), y0 + rand(-temb, temb));
    disc(g, 0, 0, h * 0.13 * (1 + (1 - q) * 0.15), '#2a2440');
    disc(g, -h * 0.045, -h * 0.05, h * 0.03, 'rgba(255,255,255,0.5)');
    if (u >= 1) label(g, '¡BUM!', 0, h * 0.035, h * 0.12, '#ffc312');
    else {
      // Una bomba con cara de saber lo que le espera.
      for (const q of [-1, 1]) {
        disc(g, q * h * 0.042, h * 0.005, h * 0.03, '#fff', h * (0.03 + u * 0.012));
        disc(g, q * h * 0.042 + h * 0.012, h * 0.005 - h * 0.01 * (1 - u), h * 0.012, INK);
      }
      disc(g, 0, h * 0.075, h * (0.014 + u * 0.018), '#ff6b57', h * (0.008 + u * 0.022));
    }
    g.restore();
    if (u < 1) {
      const [fx, fy] = at(q);
      for (let i = 0; i < 7; i++) {
        const a = t * 30 + i * 0.9;
        disc(g, fx + Math.cos(a) * rand(2, 20), fy + Math.sin(a * 1.3) * rand(2, 20), rand(3, 8), i % 2 ? '#ffde59' : '#ff7a1a');
      }
      disc(g, fx, fy, 11, '#fff6d0');
    }
  }

  // --- Personajes: manta esperancera y cachorro. 100 unidades de alto, mirando a la derecha.
  drawDuelista(g, w, h, p, t) {
    const s = this.sitio(p);
    const u = (0.37 * h * s.s) / 100;
    const X = s.x * w;
    const Y = s.y * h;
    // Sombra larga, a contraluz: se abre desde el sol hacia nosotros.
    g.save();
    g.translate(X, Y);
    g.transform(1, 0, (s.x - 0.5) * -1.6, -0.5, 0, 0);
    g.scale(s.dir * u, u);
    g.globalAlpha = 0.28;
    this.cuerpo(g, p, t, '#2a0a2c');
    g.restore();

    const plano = this.phase === 'tiro' && this.gana.length && !this.gana.includes(p) ? 1 - rampa(this.t, 0.05, 0.25) * (1 - rampa(this.t, 0.95, 1.15)) : 1;
    g.save();
    g.globalAlpha = 0.12 + 0.88 * plano;
    g.translate(X, Y - p.salto * 7 * u);
    g.scale(s.dir * u, u);
    if (p.moja != null || p.golpe) g.rotate(-0.13 - 0.03 * Math.sin(t * 20));
    this.cuerpo(g, p, t, this.sus > 0.35 ? INK : null);
    g.restore();
    if (this.phase === 'tabla' || plano < 0.9) return;
    const n = this.sus > 0.35 ? '#fff' : p.color;
    label(g, p.name, X, Y + h * 0.034, h * 0.03 * Math.max(0.85, s.s), n);
    if (this.phase === 'espera' && p.saca && !p.res) {
      g.fillStyle = INK;
      roundRect(g, X - 74, Y - 128 * u - 26, 148, 24, 12);
      g.fill();
      g.fillStyle = '#2ed573';
      roundRect(g, X - 70, Y - 128 * u - 22, 140 * p.pulso, 16, 8);
      g.fill();
    }
  }

  cuerpo(g, p, t, plano) {
    const c = (x) => plano || x;
    const col = p.hollin ? '#4a4550' : p.color;
    const osc = p.hollin ? '#2f2b36' : shade(p.color, -0.32);
    const piel = p.hollin ? '#5a5058' : PIEL[p.slot % 4];
    const resp = Math.sin(t * 2.2 + p.i * 1.7) * 0.8;
    const pant = p.pant;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const linea = (color, ancho, ...pts) => {
      g.strokeStyle = c(color);
      g.lineWidth = ancho;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    };
    // Piernas (y calzoncillos si toca)
    const pantalon = '#3b3350';
    linea(pant > 0.3 ? piel : pantalon, 10, [-6, -42], [-13, -5]);
    linea(pant > 0.3 ? piel : pantalon, 10, [6, -42], [13, -5]);
    linea('#2a1a14', 9, [-14, -3], [-7, -3]);
    linea('#2a1a14', 9, [12, -3], [20, -3]);
    if (pant > 0.05) {
      const y = -40 + pant * 32;
      g.fillStyle = c('#fff');
      roundRect(g, -14, -47, 28, 19, 5);
      g.fill();
      for (const [x, yy] of [[-8, -40], [0, -35], [8, -41], [-9, -32], [9, -32]]) disc(g, x, yy, 2.2, c('#ff5f8f'));
      g.fillStyle = c(pantalon);
      roundRect(g, -20, y - 4, 40, 11, 5);
      g.fill();
    }
    // Brazo de atrás, en jarras
    linea(osc, 9, [-9, -70 + resp], [-22, -56], [-13, -46]);
    // Manta
    const bajo = pant > 0.3 ? -46 : -36;
    g.fillStyle = c(col);
    g.beginPath();
    g.moveTo(-9, -77 + resp);
    g.quadraticCurveTo(-24, -62, -25, bajo);
    g.quadraticCurveTo(0, bajo + 7, 22, bajo);
    g.quadraticCurveTo(21, -62, 10, -77 + resp);
    g.closePath();
    g.fill();
    if (!plano) {
      g.save();
      g.clip();
      g.fillStyle = osc;
      g.fillRect(-30, bajo - 9, 60, 4);
      g.fillStyle = '#fff4dc';
      g.fillRect(-30, bajo - 4, 60, 2.5);
      g.fillStyle = 'rgba(20,8,40,0.16)';
      g.fillRect(-30, -90, 15, 70);
      g.fillStyle = 'rgba(255,240,200,0.28)';
      g.fillRect(13, -90, 14, 70); // el sol le da de cara
      if (p.moja != null) for (const [x, y, r] of [[4, -66, 9], [-9, -55, 7], [11, -50, 8], [-2, -44, 6]]) disc(g, x, y, r, ARMAS[p.moja].col[0]);
      g.restore();
      g.strokeStyle = osc;
      g.lineWidth = 1.4;
      for (let x = -22; x <= 20; x += 4) {
        g.beginPath();
        g.moveTo(x, bajo + 3);
        g.lineTo(x - 0.5, bajo + 8);
        g.stroke();
      }
    }
    // Funda al cinto
    if (pant < 0.3) {
      g.fillStyle = c('#8a5326');
      roundRect(g, 10, -47, 11, 16, 4);
      g.fill();
    }
    this.cabeza(g, p, t, plano, piel, resp);
    // Brazo del arma: de la funda al frente.
    const a = suave(clamp(p.arm, 0, 1));
    const tiembla = p.saca && !p.res ? Math.sin(t * 34) * 1.2 : 0;
    const nervio = !a && this.phase === 'espera' ? Math.sin(t * 17 + p.i * 2) * 0.9 : 0;
    const ang = 1.25 - a * 1.33;
    const hx = 7 + Math.cos(ang) * 31 + nervio;
    const hy = -68 + Math.sin(ang) * 31 + tiembla;
    const mx = 7 + Math.cos(ang + 0.5 * (1 - a)) * 15;
    const my = -68 + Math.sin(ang + 0.5 * (1 - a)) * 15;
    linea(osc, 9.5, [6, -69 + resp], [mx, my], [hx, hy]);
    if (a > 0.08) {
      g.save();
      g.translate(hx, hy);
      g.rotate((1 - a) * 1.1);
      this.arma(g, p.arma, c);
      g.restore();
    }
    disc(g, hx, hy, 5, c(piel));
  }

  cabeza(g, p, t, plano, piel, resp) {
    const c = (x) => plano || x;
    const y = -87 + resp;
    const pelo = ['#2b1a14', '#6b3a1c', '#d8d2cc', '#1d1a22'][p.slot % 4];
    if (p.slot % 4 === 1) {
      g.strokeStyle = c(pelo); // trenza
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(-9, y + 1);
      g.quadraticCurveTo(-18, y + 12, -13, y + 27);
      g.stroke();
      disc(g, -13, y + 27, 3.4, c('#fff4dc'));
    }
    disc(g, 1, y, 12.5, c(piel), 13.5);
    disc(g, -8, y - 2, 6, c(pelo), 9);
    if (!plano) {
      const susto = p.res?.ev === 'pronto' || p.moja != null || p.golpe || p.hollin;
      const feliz = p.lugar === 1 && this.phase !== 'espera';
      for (const x of [3.5, 10]) {
        if (feliz) {
          g.strokeStyle = INK;
          g.lineWidth = 1.7;
          g.beginPath();
          g.arc(x, y - 0.5, 2.4, Math.PI, TAU);
          g.stroke();
        } else {
          disc(g, x, y - 1.5, 2.9, '#fff', susto ? 4 : 2.1);
          disc(g, x + (susto ? 0 : 0.9), y - 1.5, 1.5, INK);
          if (!susto) {
            g.strokeStyle = pelo;
            g.lineWidth = 2.2;
            g.beginPath();
            g.moveTo(x - 3.4, y - 5.4);
            g.lineTo(x + 3, y - 4);
            g.stroke();
          }
        }
      }
      disc(g, 14, y + 2.6, 2.6, shade(PIEL[p.slot % 4], -0.12));
      g.strokeStyle = INK;
      g.lineWidth = 1.6;
      g.beginPath();
      if (susto) g.ellipse(8, y + 8.5, 2.2, 3, 0, 0, TAU);
      else if (feliz) g.arc(7, y + 5.5, 4, 0.2, Math.PI - 0.2);
      else {
        g.moveTo(5, y + 8);
        g.lineTo(11, y + 7.4);
      }
      g.stroke();
      g.strokeStyle = pelo;
      if (p.slot % 4 === 0) {
        g.lineWidth = 3; // bigotazo
        g.beginPath();
        g.moveTo(0, y + 6.5);
        g.quadraticCurveTo(6, y + 2.5, 9.5, y + 4.5);
        g.quadraticCurveTo(14, y + 2.8, 17, y + 6.5);
        g.stroke();
      } else if (p.slot % 4 === 2) {
        g.lineWidth = 5; // barba
        g.beginPath();
        g.moveTo(-6, y + 6);
        g.quadraticCurveTo(3, y + 17, 12, y + 10.5);
        g.stroke();
      } else if (p.slot % 4 === 3) {
        g.strokeStyle = '#ffd75e';
        g.lineWidth = 1.3; // gafas
        for (const x of [3.5, 10.5]) {
          g.beginPath();
          g.arc(x, y - 1.5, 3.9, 0, TAU);
          g.stroke();
        }
      }
      if (p.moja != null) {
        const [a, b] = ARMAS[p.moja].col;
        disc(g, -2, y - 9, 8, a, 5.5);
        disc(g, 9, y - 8, 5, b, 4);
        for (let i = 0; i < 4; i++) disc(g, -8 + i * 6, y - 4 + ((t * 26 + i * 9) % 26), 1.9, a, 3);
        if (p.moja === 1) this.bicho(g, '🍌', 0, y - 8, 19, -0.5);
      }
      if (p.golpe) {
        disc(g, 0, y - 12, 5.5, '#ff7d8f', 6.5);
        for (let i = 0; i < 3; i++) this.bicho(g, '⭐', Math.cos(t * 5 + i * 2.1) * 17, y - 17 + Math.sin(t * 5 + i * 2.1) * 4, 9, 0);
      }
      if (p.hollin) for (let i = 0; i < 3; i++) disc(g, -4 + i * 5 + Math.sin(t * 3 + i) * 3, y - 24 - ((t * 14 + i * 9) % 26), 4 + i, 'rgba(70,64,80,0.45)');
    }
    // Cachorro (sombrero), que puede salir volando.
    g.save();
    if (p.gorro) {
      g.translate(p.gorro.x, y - 9 + p.gorro.y);
      g.rotate(p.gorro.a);
    } else g.translate(0.5, y - 8.5);
    disc(g, 0, 0, 20, c('#241c2c'), 4.4);
    g.fillStyle = c('#2e2437');
    g.beginPath();
    g.moveTo(-11.5, 0);
    g.quadraticCurveTo(-12, -13, -7, -14.5);
    g.quadraticCurveTo(0, -11, 7, -14.5);
    g.quadraticCurveTo(12, -13, 11.5, 0);
    g.fill();
    g.fillStyle = c(p.color);
    g.fillRect(-11.6, -4.6, 23.2, 3.4);
    g.restore();
  }

  arma(g, tipo, c) {
    if (tipo === 1) {
      g.strokeStyle = c('#ffd93b');
      g.lineWidth = 7;
      g.beginPath();
      g.arc(9, 9, 15, -2.6, -0.75);
      g.stroke();
      disc(g, 20.5, -1.4, 2.6, c('#5b3d14'));
    } else if (tipo === 2) {
      g.fillStyle = c('#4fae33');
      roundRect(g, 0, -5, 17, 10, 4);
      g.fill();
      g.fillRect(16, -2.4, 8, 4.8);
      g.fillStyle = c('#fff4dc');
      g.fillRect(4, -5, 7, 10);
      disc(g, 25, 0, 3, c('#c0392b'));
    } else if (tipo === 3) {
      g.fillStyle = c('#d9bd88');
      roundRect(g, 0, -8, 19, 15, 6);
      g.fill();
      g.fillStyle = c('#a8763a');
      g.fillRect(3, -2.5, 12, 4);
      g.fillStyle = c('#d9bd88');
      roundRect(g, 17, -5, 6, 9, 2);
      g.fill();
    } else {
      g.fillStyle = c('#19c3b2');
      roundRect(g, -1, -5, 23, 7.5, 3);
      g.fill();
      roundRect(g, 0, -1, 7, 12, 3);
      g.fill();
      g.fillStyle = c('#ff8a3d');
      roundRect(g, 4, -11, 10, 7, 3);
      g.fill();
      g.fillRect(21, -3.6, 4.5, 4.6);
    }
  }

  drawTiro(g, w, h, q) {
    if (!q.de) {
      const [x, y] = this.trayecto(q);
      return this.bicho(g, '🩴', x * w, y * h, h * 0.1, q.u * 16);
    }
    const col = ARMAS[q.de.arma].col;
    for (let i = 0; i < 9; i++) {
      const u = q.u - i * 0.035;
      if (u <= 0) break;
      const [x, y] = this.trayecto({ ...q, u });
      const r = h * (0.021 - i * 0.0014);
      if (q.de.arma === 1) {
        if (i % 4 === 0) this.bicho(g, '🍌', x * w, y * h, h * 0.075, u * 20);
      } else {
        disc(g, x * w + Math.sin(i * 3) * 5, y * h + Math.cos(i * 5) * 5, r, col[i % 3]);
        if (!i) disc(g, x * w - r * 0.3, y * h - r * 0.3, r * 0.35, '#fff');
      }
    }
  }

  // --- Cine: bandas negras y primeros planos de ojos
  drawCine(g, w, h) {
    const b = h * 0.035;
    g.fillStyle = 'rgba(10,6,18,0.92)';
    g.fillRect(0, h - b, w, b);
  }

  drawOjos(g, w, h, t) {
    // Solo antes de que pueda pasar nada (el primer amago tarda más de 2 s).
    const u = this.t;
    if (u > 2) return;
    const n = this.players.length;
    const H = Math.min(h * 0.24, (h * 0.78) / n);
    const y0 = h * 0.52 - (n * H) / 2;
    this.players.forEach((p, i) => {
      const lado = i % 2 ? 1 : -1;
      const ent = suave(rampa(u, i * 0.1, i * 0.1 + 0.25)) - suave(rampa(u, 1.65, 1.95));
      if (ent <= 0) return;
      const off = (1 - ent) * w * lado;
      const y = y0 + i * H;
      const piel = PIEL[p.slot % 4];
      g.save();
      g.translate(off, 0);
      const franja = () => {
        g.beginPath();
        g.moveTo(-20, y + 10);
        g.lineTo(w + 20, y - 4);
        g.lineTo(w + 20, y + H - 10);
        g.lineTo(-20, y + H + 4);
        g.closePath();
      };
      franja();
      g.fillStyle = piel;
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = shade(piel, -0.18);
      g.fillRect(0, y, w, H * 0.3);
      const cx = w / 2 + Math.sin(t * 0.9 + i) * 8;
      const e = H * 0.74;
      // Nariz y patas de gallo
      g.strokeStyle = shade(piel, -0.28);
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(cx - e * 0.22, y + H * 0.62);
      g.quadraticCurveTo(cx - e * 0.45, y + H * 1.02, cx, y + H * 0.98);
      g.quadraticCurveTo(cx + e * 0.45, y + H * 1.02, cx + e * 0.22, y + H * 0.62);
      for (const q of [-1, 1]) for (const k of [-0.16, 0, 0.16]) {
        g.moveTo(cx + q * e * 2.2, y + H * (0.57 + k * 0.5));
        g.lineTo(cx + q * e * 2.62, y + H * (0.57 + k * 1.4));
      }
      g.stroke();
      const mira = Math.sin(t * 2.1 + i * 2) * 0.35;
      for (const s of [-1, 1]) {
        const x = cx + s * e * 1.25;
        g.fillStyle = '#fff';
        g.beginPath();
        g.ellipse(x, y + H * 0.57, e * 0.78, e * 0.27, 0, 0, TAU);
        g.fill();
        g.save();
        g.clip();
        disc(g, x + mira * e, y + H * 0.57, e * 0.3, shade(p.color, -0.25));
        disc(g, x + mira * e, y + H * 0.57, e * 0.15, INK);
        disc(g, x + mira * e - e * 0.09, y + H * 0.5, e * 0.06, '#fff');
        g.restore();
        g.strokeStyle = shade(piel, -0.45);
        g.lineWidth = 4;
        g.beginPath();
        g.ellipse(x, y + H * 0.57, e * 0.78, e * 0.27, 0, Math.PI, TAU);
        g.stroke();
        g.strokeStyle = ['#2b1a14', '#6b3a1c', '#e8e2dc', '#1d1a22'][p.slot % 4];
        g.lineWidth = H * 0.12;
        g.lineCap = 'butt';
        g.beginPath();
        g.moveTo(x - s * e * 0.95, y + H * 0.36);
        g.lineTo(x + s * e * 0.8, y + H * 0.22);
        g.stroke();
      }
      // Gota de sudor y ala del sombrero
      const gy = y + H * (0.2 + ((t * 0.35 + i * 0.3) % 0.8));
      disc(g, cx + e * 3.1, gy, H * 0.06, '#bfe9ff', H * 0.09);
      g.fillStyle = '#241c2c';
      g.fillRect(-20, y - 10, w + 40, H * 0.17);
      g.restore();
      g.strokeStyle = p.color;
      g.lineWidth = 9;
      franja();
      g.stroke();
      label(g, p.name, lado < 0 ? 40 : w - 40, y + H * 0.88, H * 0.19, p.color, lado < 0 ? 'left' : 'right');
      g.restore();
    });
  }

  // --- Rótulos
  drawHud(g, w, h, t) {
    if (this.phase === 'results') {
      drawPodium(g, w, h, '🌅 ¡SE ACABÓ EL DUELO! 🌅', this.ranking(), (p) => `${p.points} pts${p.best < 9999 ? ` · mejor ${seg(p.best)}` : ''}${p.falsas ? ` · ${p.falsas}× 🩲` : ''}`);
      return;
    }
    if (this.phase === 'intro') return this.drawIntro(g, w, h, t);
    drawScores(g, w, this.players, (p) => ({ value: p.points, icon: p.isBot ? '🤖' : '', active: this.phase === 'tabla' && p.lugar === 1 }));
    if (this.phase === 'funda') this.drawCarta(g, w, h, t);
    else if (this.phase === 'espera') {
      const T = TIPOS[this.tipo];
      if (this.sus > 0.4) label(g, '¿QUIÉN HA SIDO?', w / 2, h * 0.19, h * 0.08, '#fff');
      else label(g, `${T.icon} ${this.regla}`, w / 2, h * 0.985, h * 0.028, '#fff', 'center', 800);
      if (this.t > 2) {
        const tarde = this.players.filter((p) => !p.funda && !p.res && !this.auto(p));
        if (tarde.length && this.t < 5 && !this.actual) label(g, `¡Enfunda, ${tarde.map((p) => p.name).join(' y ')}!`, w / 2, h * 0.14, h * 0.045, '#ffc312');
      }
    } else if (this.phase === 'tiro') this.drawTitular(g, w, h);
    else if (this.phase === 'tabla') this.drawTabla(g, w, h);
  }

  drawTitular(g, w, h) {
    const u = this.t;
    const pop = 1 + Math.max(0, 0.2 - u) * 3;
    let txt;
    let sub = '';
    let col = '#ffc312';
    if (this.gana.length) {
      txt = this.gana.length > 1 ? '¡EMPATE!' : `¡${this.gana[0].name.toUpperCase()}!`;
      col = this.gana.length > 1 ? '#fff' : this.gana[0].color;
      const ms = this.gana[0].res.ms;
      sub = this.boom ? `a ${seg(this.boom * 1000 - ms)} del BUM` : seg(ms);
    } else if (this.nogo) {
      const n = this.lanz.length;
      txt = n ? '¡QUE NO ERA EL LADRÓN!' : '¡NERVIOS DE ACERO!';
      sub = n ? 'La abuela ha sacado la chancla' : 'Nadie ha picado: puntos para todos';
    } else {
      txt = '¡VAYA TROPA!';
      sub = 'Nadie ha dado una';
    }
    label(g, txt, w / 2, h * 0.2, Math.min(h * 0.11, (w * 1.35) / txt.length) * pop, col);
    if (sub) label(g, sub, w / 2, h * 0.265, h * 0.05, '#fff', 'center', 800);
  }

  papel(g, x, y, w, h, a = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = 'rgba(20,6,30,0.45)';
    roundRect(g, -w / 2 + 10, -h / 2 + 14, w, h, 12);
    g.fill();
    g.fillStyle = '#f7e3b5';
    roundRect(g, -w / 2, -h / 2, w, h, 12);
    g.fill();
    g.strokeStyle = '#7a4a22';
    g.lineWidth = 5;
    roundRect(g, -w / 2 + 12, -h / 2 + 12, w - 24, h - 24, 8);
    g.stroke();
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) disc(g, sx * (w / 2 - 24), sy * (h / 2 - 24), 6, '#7a4a22');
  }

  parrafo(g, txt, x, y, max, lh) {
    let l = '';
    for (const pal of txt.split(' ')) {
      if (l && g.measureText(`${l} ${pal}`).width > max) {
        g.fillText(l, x, y);
        y += lh;
        l = pal;
      } else l = l ? `${l} ${pal}` : pal;
    }
    g.fillText(l, x, y);
    return y;
  }

  drawCarta(g, w, h, t) {
    const T = TIPOS[this.tipo];
    const u = suave(rampa(this.t, 0, 0.35));
    const W = h * 0.84;
    const H = h * 0.56;
    this.papel(g, w / 2, h * 0.44 - (1 - u) * h, W, H, -0.015 + Math.sin(t * 1.4) * 0.004);
    g.textAlign = 'center';
    g.fillStyle = '#8a4b1f';
    g.font = `900 ${Math.round(h * 0.03)}px system-ui`;
    g.fillText(`DUELO ${this.round} DE ${this.rondas.length}`, 0, -H * 0.38);
    g.font = `${Math.round(h * 0.12)}px system-ui`;
    g.fillStyle = '#2b1608';
    g.fillText(T.icon, 0, -H * 0.13);
    g.font = `900 ${Math.round(h * 0.068)}px system-ui`;
    g.fillText(T.nombre, 0, H * 0.045, W - 70);
    g.font = `800 ${Math.round(h * 0.037)}px system-ui`;
    g.fillStyle = '#5b3214';
    this.parrafo(g, this.regla, 0, H * 0.165, W - 110, h * 0.045);
    // Quién ha enfundado ya
    const n = this.players.length;
    this.players.forEach((p, i) => {
      const x = (i - (n - 1) / 2) * W * 0.23;
      const y = H * 0.375;
      disc(g, x, y, h * 0.026, p.funda ? p.color : '#cdb58a');
      g.font = `900 ${Math.round(h * 0.03)}px system-ui`;
      g.fillStyle = '#fff';
      g.fillText(p.funda ? '✓' : '…', x, y + h * 0.011);
      g.font = `800 ${Math.round(h * 0.018)}px system-ui`;
      g.fillStyle = '#5b3214';
      g.fillText(p.name, x, y + h * 0.047, W * 0.21);
    });
    g.restore();
    const faltan = this.players.filter((p) => !p.funda);
    const parpa = faltan.length && Math.sin(t * 7) > 0;
    label(g, faltan.length ? `👇 ¡A enfundar, ${faltan.map((p) => p.name).join(', ')}!` : '👇 Móvil en la cadera, apuntando al suelo', w / 2, h * 0.8, h * 0.045, parpa ? '#ffc312' : '#fff');
  }

  drawTabla(g, w, h) {
    const n = this.players.length;
    const u = suave(rampa(this.t, 0, 0.3));
    const W = Math.min(w * 0.7, h * 1.15);
    const fila = h * 0.115;
    const H = fila * n + h * 0.17;
    this.papel(g, w / 2, h * 0.5 - (1 - u) * h, W, H);
    g.textAlign = 'center';
    g.fillStyle = '#8a4b1f';
    g.font = `900 ${Math.round(h * 0.042)}px system-ui`;
    const T = TIPOS[this.tipo];
    g.fillText(`${T.icon} ${T.nombre}${this.doble > 1 ? ' · ×2' : ''}`, 0, -H / 2 + h * 0.075);
    const orden = [...this.players].sort((a, b) => (a.lugar || 9) - (b.lugar || 9) || (a.res.ev === 'pronto') - (b.res.ev === 'pronto'));
    const tope = this.boom ? this.boom * 1000 : Math.max(900, ...this.players.map((p) => p.res.ms || 0));
    orden.forEach((p, i) => {
      const y = -H / 2 + h * 0.145 + i * fila + fila * 0.4;
      const ver = rampa(this.t, 0.25 + i * 0.12, 0.7 + i * 0.12);
      const { ev, ms, culpa } = p.res;
      const x0 = -W / 2 + 40;
      if (p.lugar === 1) {
        g.fillStyle = 'rgba(255,195,18,0.4)';
        roundRect(g, x0 - 10, y - fila * 0.44, W - 60, fila * 0.88, 14);
        g.fill();
      }
      disc(g, x0 + h * 0.035, y, h * 0.034, p.color);
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = `900 ${Math.round(h * 0.034)}px system-ui`;
      g.fillText(p.lugar ? `${p.lugar}º` : { pronto: '🩲', boom: '💥', nada: '😴', nula: '📵' }[ev] || '·', x0 + h * 0.035, y + h * 0.012);
      g.textAlign = 'left';
      g.fillStyle = '#2b1608';
      g.font = `900 ${Math.round(h * 0.036)}px system-ui`;
      g.fillText(p.name, x0 + h * 0.09, y + h * 0.013, W * 0.22);
      const bx = -W * 0.14;
      const bw = W * 0.34;
      g.font = `900 ${Math.round(h * 0.034)}px system-ui`;
      if (ev === 'tiro') {
        g.fillStyle = 'rgba(90,50,20,0.18)';
        roundRect(g, bx, y - h * 0.03, bw, h * 0.022, 8);
        g.fill();
        g.fillStyle = p.color;
        roundRect(g, bx, y - h * 0.03, Math.max(8, bw * clamp(ms / tope, 0, 1) * ver), h * 0.022, 8);
        g.fill();
        g.fillStyle = '#2b1608';
        g.fillText(this.boom ? `a ${seg(tope - ms)} del BUM` : seg(ms), bx, y + h * 0.032, bw);
      } else {
        const txt = { pronto: culpa ? `Picó con ${culpa.toLowerCase().replace(/[¡!]/g, '')}` : 'Se adelantó', boom: 'Chamuscado', nada: 'Se durmió', nula: 'Móvil sin señal', quieto: 'Ni pestañeó 😇' }[ev];
        g.fillStyle = ev === 'quieto' ? '#1c7a42' : '#b0302c';
        g.fillText(txt, bx, y + h * 0.013, bw + W * 0.04);
      }
      g.textAlign = 'right';
      g.fillStyle = p.ganado > 0 ? '#1c7a42' : p.ganado < 0 ? '#b0302c' : '#8a6a45';
      g.font = `900 ${Math.round(h * 0.052)}px system-ui`;
      g.fillText(p.ganado > 0 ? `+${p.ganado}` : String(p.ganado).replace('-', '−'), W / 2 - 46, y + h * 0.018);
    });
    g.restore();
  }

  drawIntro(g, w, h, t) {
    label(g, 'DUELO AL AMANECER', w / 2, h * 0.16, h * 0.105, '#ffc312');
    const pasos = [
      ['1', 'ENFUNDA', 'Móvil en la cadera, apuntando al suelo'],
      ['2', 'ESPERA', 'No te fíes: habrá amagos'],
      ['3', '¡DESENFUNDA!', 'Con la señal, levántalo y apunta al frente'],
    ];
    const W = Math.min(w * 0.27, h * 0.46);
    pasos.forEach(([n, tit, txt], i) => {
      const x = w / 2 + (i - 1) * (W + h * 0.035);
      const H = h * 0.47;
      this.papel(g, x, h * 0.46, W, H, (i - 1) * 0.018);
      // Un duelista de muestra haciendo el gesto
      const fig = { ...this.players[0], res: null, pant: 0, moja: null, gorro: null, hollin: false, golpe: 0, lugar: 0, saca: false, i, arm: i === 2 ? clamp(Math.sin(t * 2.6) * 3 + 0.6, 0, 1) : 0 };
      if (this.players.length > i) Object.assign(fig, { slot: this.players[i].slot, color: this.players[i].color, arma: this.players[i].arma });
      g.save();
      g.beginPath();
      g.rect(-W / 2 + 14, -H / 2 + 14, W - 28, H * 0.62);
      g.fillStyle = ['#ffcf8a', '#f3a27a', '#ffe08a'][i];
      g.fill();
      g.clip();
      g.translate(-h * 0.03, H * 0.105);
      g.scale(h * 0.00235, h * 0.00235);
      this.cuerpo(g, fig, t, null);
      g.restore();
      if (i === 1) {
        this.bicho(g, '🐐', W * 0.3, H * 0.08, h * 0.075, Math.sin(t * 5) * 0.1);
        this.bicho(g, '🐓', W * 0.3, -H * 0.2, h * 0.06, Math.sin(t * 6) * 0.1);
      } else if (i === 2) this.bicho(g, '🔔', W * 0.27, -H * 0.24, h * 0.085, Math.sin(t * 16) * 0.35);
      g.textAlign = 'center';
      g.fillStyle = '#2b1608';
      g.font = `900 ${Math.round(h * 0.04)}px system-ui`;
      g.fillText(`${n}. ${tit}`, 0, H * 0.24, W - 40);
      g.font = `700 ${Math.round(h * 0.026)}px system-ui`;
      g.fillStyle = '#5b3214';
      this.parrafo(g, txt, 0, H * 0.325, W - 60, h * 0.032);
      g.restore();
    });
    label(g, '✊ ¡Agarrad FUERTE el móvil y dejaos sitio! · Subid el volumen y quitad el silencio', w / 2, h * 0.79, h * 0.034, '#fff');
    const n = this.players.length;
    this.players.forEach((p, i) => {
      const x = w / 2 + (i - (n - 1) / 2) * h * 0.3;
      g.fillStyle = p.listo ? p.color : 'rgba(18,15,38,0.75)';
      roundRect(g, x - h * 0.135, h * 0.85, h * 0.27, h * 0.065, 18);
      g.fill();
      g.strokeStyle = p.color;
      g.lineWidth = 4;
      g.stroke();
      g.textAlign = 'center';
      g.fillStyle = p.listo ? INK : '#fff';
      g.font = `900 ${Math.round(h * 0.028)}px system-ui`;
      g.fillText(`${p.name} ${p.listo ? '✓' : '…'}`, x, h * 0.892, h * 0.25);
    });
  }
}
