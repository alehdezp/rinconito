// LABERINTO A 4 MANOS — un tablero, cuatro esquinas, un equipo.
//
// - Cada jugador sube o baja UNA esquina; la bola rueda cuesta abajo. Si la
//   esquina de enfrente no tiene dueño, también es suya, pero al revés.
//   Así, con 2, 3 o 4 jugadores siempre hacen falta las dos diagonales.
// - El botón da un brinco: las bolas saltan los agujeros y se alejan de tu
//   esquina. Hay 3 por nivel PARA TODO EL EQUIPO.
// - Se gana o se pierde juntos (3 niveles de 6), pero cada uno tiene monedas de
//   su color, y al final se reparten medallas… y culpas.
import { TAU, INK, clamp, rand, pick, shade, roundRect, disc, label, drawBanner } from './common.js';

const STEP = 1 / 120;
const W = 18; // casillas del tablero
const H = 11;
const R = 0.38; // radio de la bola
const HOLE = 0.5;
const GOAL = 0.8;
const ACC = 11; // casillas/s² con el tablero a tope
const DRAG = 1.15;
const VMAX = 9;
const WARP = 0.6; // cuánto se alabea: la esquina más cercana a la bola manda más
const HOPS = 3;
const NEED = 3; // niveles para que el equipo gane
const NAV = 4; // celdas de navegación por casilla
// Esquinas en el sentido de las agujas: arriba-izq., arriba-der., abajo-der., abajo-izq.
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

// '#' pared · 'O' agujero · 'S' salida · 'G' meta · '$' moneda · 'T' árbol o
// tambor · '~' suelo lento · 'V' boca de lava que crece
const LEVELS = [
  {
    id: 'caldera', name: 'CALDERA DE TABURIENTE', sub: 'Para calentar: una bola, sin sustos', time: 36, lives: 3, events: [],
    map: [
      '......O...........',
      '.S.............$..',
      '..........O.......',
      '############......',
      '................$.',
      '...$..............',
      '........O.........',
      '......############',
      '...O..............',
      '.............O..G.',
      '.....$............',
    ],
  },
  {
    id: 'dunas', name: 'DUNAS DE MASPALOMAS', sub: '¡Alisio! El viento sopla cuando le da la gana', time: 38, lives: 3, events: ['alisio'],
    map: [
      '..................',
      '.S.....O....~~..$.',
      '..........O.......',
      '###############...',
      '$.............#...',
      '..O..#####.G..#..O',
      '...~~....#....#...',
      '...~~....######..$',
      '..................',
      '.....$..O....~~...',
      'O................O',
    ],
  },
  {
    id: 'laurisilva', name: 'BOSQUE DE GARAJONAY', sub: 'Los duendes del monte cambian las esquinas de dueño', time: 38, lives: 3, events: ['cambio'],
    map: [
      '....T....#....T...',
      '.S.......#..$.....',
      '...T.....#........',
      '.....O......T....O',
      '..T..#.......#....',
      '.....#..T....#....',
      '###############...',
      'O.......T.........',
      '....T.......#..$..',
      '..G..$......#.....',
      '....O.T..$..#..O..',
    ],
  },
  {
    id: 'barranco', name: 'BARRANCO DE MASCA', sub: 'Dos bolas y un lagarto con prisa', time: 42, lives: 4, events: ['lagarto'],
    map: [
      '.S..#......#......',
      '....#......#....O.',
      '.S..#......#...$..',
      '....#..O...#......',
      '....#...#..#..#...',
      '....#...#..#..#...',
      'O.......#.....#...',
      '........#.....#...',
      '....O...#..O..#.G.',
      '........#.....#...',
      '..$....$#.....#..$',
    ],
  },
  {
    id: 'carnaval', name: 'CALLE DEL CARNAVAL', sub: 'Tres bolas… y una esquina que viene de fiesta', time: 43, lives: 6, events: ['loca'],
    map: [
      '.S.....#..........',
      '.......#...T....O.',
      '.S.....#..........',
      '...T...#...####...',
      '.S.........#.G....',
      '..O........#......',
      '......T....####...',
      '####.$###.........',
      'O..........T...T..',
      '..$..T......O....O',
      '..........$.....$.',
    ],
  },
  {
    id: 'volcan', name: '¡EL VOLCÁN!', sub: 'La boca de lava crece · Y TODO LO DEMÁS TAMBIÉN', time: 44, lives: 6, events: ['alisio', 'loca', 'cambio', 'lagarto'],
    map: [
      '.........#...#....',
      '..$......#...#..$.',
      '....#....#...#....',
      '.O..#........#....',
      '.S..#...........O.',
      '.S..#....V........',
      '.S..#.............',
      '.O..#........###..',
      '....#....#...#....',
      '..$......#...#.G..',
      '.........#...#..$.',
    ],
  },
];

const EVENTS = {
  alisio: { icon: '💨', warn: 1.1, dur: 2, gap: [2.6, 4.2] },
  cambio: { icon: '🔄', warn: 2, dur: 0.6, gap: [5, 7] },
  loca: { icon: '🤪', warn: 1.1, dur: 2.5, gap: [4, 6] },
  lagarto: { icon: '🦎', warn: 0.9, dur: 6, gap: [2, 3.5] },
};
const OUCH = ['¡ÑOS!', '¡AGÜITA!', '¡CHACHO!', '¡FUERTE DESASTRE!', '¡AL FONDO!', '¡MUCHACHO!'];
const CHEER = ['¡DALE!', '¡ESO ES!', '¡QUÉ FINURA!', '¡AGÜITA!', '¡VENGA, VENGA!'];

const THEMES = {
  caldera: { sky: ['#5aa9e6', '#ffe3c2'], floor: ['#d98a5b', '#cf7d50'], edge: '#7a3d2a', top: '#8e4a35', front: '#5e2c22', side: '#6d3529', slow: '#b9683f', tree: '#3f7d4a' },
  dunas: { sky: ['#37a6e6', '#fff0c9'], floor: ['#f4d58d', '#eecb7c'], edge: '#a87b3c', top: '#fffaf0', front: '#d9cbb0', side: '#e8dcc4', slow: '#d9ae5a', tree: '#3f9d57' },
  laurisilva: { sky: ['#0f3d2e', '#6fb08a'], floor: ['#5f9a5b', '#568f53'], edge: '#3b2a1c', top: '#7f9d3f', front: '#5a3d26', side: '#6b4a2e', slow: '#3f7a4a', tree: '#1f6b3c' },
  barranco: { sky: ['#ffb26b', '#ffe6b8'], floor: ['#c9a27a', '#bf976e'], edge: '#4d3a3f', top: '#75626b', front: '#453740', side: '#55454e', slow: '#a07c58', tree: '#3f8d4a' },
  carnaval: { sky: ['#1a1046', '#7a2f8f'], floor: ['#5d5a78', '#565370'], edge: '#2b2745', top: '#ffd166', front: '#ef476f', side: '#c9375c', slow: '#7a3f8f', tree: '#ff4fa3' },
  volcan: { sky: ['#14060f', '#a82a1a'], floor: ['#80656c', '#775d65'], edge: '#1f141c', top: '#33262f', front: '#1a111b', side: '#251a26', slow: '#6d3a35', tree: '#5a4a3a' },
};
const HOUSES = [['#ff8fab', '#d9647f'], ['#ffd166', '#d9a53a'], ['#7bdff2', '#4bb0c6'], ['#b8f2a0', '#84c46a'], ['#cdb4ff', '#9a7fd6']];

// Medallas: siempre se las lleva quien de verdad tiene la cifra más alta.
const MEDALS = [
  { id: 'maña', icon: '🧤', name: 'MANITAS DE PLATA', by: (p) => p.help, min: 1, text: (p, g) => `${g.helpPct(p)} % del trabajo bueno` },
  { id: 'culpa', icon: '🕳️', name: 'TRAGABOLAS', by: (p) => p.lost, min: 1, text: (p) => (p.lost === 1 ? '1 bola al hoyo' : `${p.lost} bolas al hoyo`) },
  { id: 'perras', icon: '🪙', name: 'ALMA DE PESETERO', by: (p) => p.coins, min: 1, text: (p) => (p.coins === 1 ? '1 perra para el bolsillo' : `${p.coins} perras para el bolsillo`) },
  { id: 'gol', icon: '⚽', name: 'PIE DE ORO', by: (p) => p.goals, min: 1, text: (p) => (p.goals === 1 ? 'metió 1 bola' : `metió ${p.goals} bolas`) },
  { id: 'salto', icon: '🦘', name: 'PULGA CANARIA', by: (p) => p.hops, min: 1, text: (p) => (p.hops === 1 ? 'gastó 1 brinco del equipo' : `gastó ${p.hops} brincos del equipo`) },
  { id: 'mueble', icon: '🪑', name: 'MUEBLE DEL SALÓN', by: (p) => -p.moves, min: -Infinity, text: () => 'quien menos se movió' },
  { id: 'inquieto', icon: '🫨', name: 'CULO INQUIETO', by: (p) => p.moves, min: 1, text: () => 'quien más meneó el tablero' },
];

const cellOf = (map, x, y) => (x < 0 || y < 0 || x >= W || y >= H ? '#' : map[y][x]);

export default class Laberinto {
  constructor(ctx) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.finished = false;
    this.players = ctx.participants.slice(0, 4).map((p) => ({
      ...p,
      raw: 0, // lo que pide el mando, -1 (abajo) … 1 (arriba)
      h: 0, // altura real, con inercia
      coins: 0,
      help: 0,
      lost: 0,
      goals: 0,
      hops: 0,
      moves: 0,
      busy: 0,
      hopCd: 0,
      ai: { t: 0, noise: 0, hop: 0, queue: [] },
    }));
    this.levelIx = -1;
    this.results = []; // { id, won, time }
    this.time = 0;
    this.acc = 0;
    this.shake = 0;
    this.particles = [];
    this.popups = [];
    this.balls = [];
    this.corner = [0, 0, 0, 0]; // altura de cada esquina
    this.deco = Array.from({ length: 60 }, () => ({ a: Math.random(), b: Math.random(), c: Math.random() }));
  }

  // ------------------------------------------------------------------ flujo
  start() {
    this.audio.music('bolas');
    this.nextLevel();
  }

  destroy() {
    this.audio.stopMusic();
  }

  nextLevel() {
    this.levelIx++;
    const def = LEVELS[this.levelIx];
    if (!def) return this.showResults();
    this.level = def;
    this.loadMap(def.map);
    // Cada nivel, las esquinas (y el jugador con dos) rotan.
    this.rot = this.levelIx % 4;
    this.assign();
    this.lives = def.lives;
    this.hops = HOPS;
    this.clock = def.time;
    this.event = null;
    this.eventIn = 3;
    this.lastEvent = null;
    this.wind = null;
    this.crazy = -1;
    this.lizard = null;
    this.navIn = 0;
    this.buildNav();
    this.phase = 'intro';
    this.phaseT = this.levelIx ? 3.4 : 6.5;
    this.outcome = null;
    this.setBanner(def.name, `Nivel ${this.levelIx + 1} de ${LEVELS.length} · ${def.sub}`, this.levelIx ? 2.1 : 3.2);
    if (this.levelIx) this.audio.fanfare();
    if (this.levelIx === LEVELS.length - 1) this.audio.music('lava');
    this.syncUi();
  }

  loadMap(map) {
    this.map = map;
    this.holes = [];
    this.trees = [];
    this.coins = [];
    this.balls = [];
    this.lava = null;
    const spots = [];
    map.forEach((row, y) =>
      [...row].forEach((c, x) => {
        const at = { x: x + 0.5, y: y + 0.5 };
        if (c === 'O') this.holes.push({ ...at, r: HOLE });
        else if (c === 'T') this.trees.push({ ...at, r: 0.45, bump: 0 });
        else if (c === '$') spots.push(at);
        else if (c === 'G') this.goal = at;
        else if (c === 'S') this.balls.push(this.newBall(at, this.balls.length));
        else if (c === 'V') {
          this.lava = { ...at, r: HOLE, lava: true };
          this.holes.push(this.lava);
        }
      }),
    );
    const n = this.players.length;
    const first = this.levelIx % n;
    const total = Math.floor(spots.length / n) * n; // las mismas para todos
    for (let i = 0; i < total; i++) this.coins.push({ ...spots[i], owner: this.players[(first + i) % n], p: i });
  }

  newBall(at, ix) {
    return { ix, x: at.x, y: at.y, z: 0, vx: 0, vy: 0, vz: 0, start: { x: at.x, y: at.y }, state: 'cage', t: 0, trail: [], trailIn: 0, push: {}, last: null, lastT: 0, spin: 0, fear: 0 };
  }

  /** Reparte las esquinas. own[c] = { p, sign }: sign -1 es la esquina "al revés". */
  assign() {
    const n = this.players.length;
    this.own = [null, null, null, null];
    this.players.forEach((p, i) => {
      p.corner = (((i + this.levelIx) % n) + this.rot) % 4;
      p.twin = -1;
      this.own[p.corner] = { p, sign: 1 };
    });
    for (let c = 0; c < 4; c++) {
      if (this.own[c]) continue;
      const other = this.own[(c + 2) % 4]; // con 1 jugador puede no haber nadie
      this.own[c] = other && other.sign > 0 ? { p: other.p, sign: -1 } : { p: this.players[0], sign: -1 };
      if (other && other.sign > 0) other.p.twin = c;
    }
  }

  endLevel(won, why) {
    if (this.phase !== 'play') return;
    this.results.push({ id: this.level.id, won, time: this.level.time - this.clock });
    this.outcome = won;
    this.phase = 'outro';
    this.phaseT = 2.4;
    this.event = null;
    this.wind = null;
    this.crazy = -1;
    this.setBanner(won ? pick(['¡NIVEL SUPERADO!', '¡LO SACARON!', '¡FUERTE EQUIPO!']) : why, won ? `Sobraron ${Math.ceil(this.clock)} segundos` : 'Que cada cual se busque su excusa', 2.4, won ? '#2ed573' : '#ff4757');
    if (won) this.audio.win();
    else this.audio.crash();
    for (const p of this.players) this.ctx.vibrate(p.id, won ? [60, 40, 60, 40, 120] : 400);
    this.sendHud();
  }

  showResults() {
    this.phase = 'results';
    this.finished = true;
    this.banner = null;
    this.cleared = this.results.filter((r) => r.won).length;
    this.teamWin = this.cleared >= NEED;
    this.giveMedals();
    this.audio.stopWind?.();
    if (this.teamWin) this.audio.fanfare();
    else this.audio.denied();
    this.syncUi();
  }

  giveMedals() {
    for (const p of this.players) p.medals = [];
    for (const m of MEDALS) {
      const best = Math.max(...this.players.map(m.by));
      if (best < m.min) continue;
      const top = this.players.filter((p) => m.by(p) === best);
      // Con empate se la lleva quien menos medallas tenga.
      const p = top.sort((a, b) => a.medals.length - b.medals.length)[0];
      if ((m.id === 'mueble' || m.id === 'inquieto') && p.medals.length) continue; // de relleno
      p.medals.push(m);
    }
    for (const p of this.players) if (!p.medals.length) p.medals.push({ icon: '🥔', name: 'PAPA ARRUGADA', text: () => 'ni fu ni fa, pero acompaña' });
  }

  helpPct(p) {
    const total = this.players.reduce((s, q) => s + q.help, 0);
    return total > 0 ? Math.round((p.help / total) * 100) : 0;
  }

  setBanner(text, sub, t, color) {
    this.banner = { text, sub, t, t0: t, color };
  }

  // -------------------------------------------------------------------- mandos
  syncUi() {
    for (const p of this.players) this.sendUi(p);
    this.sendHud();
  }

  sendUi(p) {
    if (p.isBot) return;
    if (this.phase === 'results') {
      const m = p.medals[0];
      this.ctx.ui(p.id, {
        layout: 'results',
        title: this.teamWin ? '¡Equipo de primera! 🎉' : 'Se nos fue de las manos… 🫠',
        text: `${this.cleared} de ${LEVELS.length} niveles · Tu medalla: ${m.icon} ${m.name} (${m.text(p, this)})`,
      });
    } else {
      // La postura de reposo se toma una vez por nivel, mientras sale el rótulo.
      this.ctx.ui(p.id, { layout: 'custom', name: 'laberinto', key: 'j', calib: this.levelIx + 1 });
    }
  }

  sendHud() {
    if (this.phase === 'results') return;
    for (const p of this.players) {
      if (p.isBot) continue;
      const crazy = this.crazy === p.corner;
      let status = 'La bola rueda cuesta abajo';
      if (this.phase === 'intro') status = '¡Prueba a mover tu esquina!';
      else if (this.phase === 'outro') status = this.outcome ? '¡Nivel superado!' : 'Nivel perdido…';
      else if (crazy) status = '🤪 ¡Tu esquina se ha vuelto loca!';
      else if (this.event?.kind === 'cambio' && this.event.warn > 0) status = '🔄 ¡Van a cambiar las esquinas!';
      this.ctx.hud(p.id, { corner: p.corner, twin: p.twin, hops: this.hops, crazy, status });
    }
  }

  input(id, data) {
    const p = this.players.find((q) => q.id === id);
    if (!p || !data) return;
    if ('h' in data) p.raw = clamp(Number(data.h) || 0, -1, 1);
    if (data.b === 'action' && data.down) this.hop(p);
  }

  // Teclado (jugador 1): W/S suben y bajan su esquina, espacio da el brinco.
  key(e, down) {
    const p = this.players[0];
    const k = e.key.toLowerCase();
    this.keys = this.keys || {};
    if (k === 'w' || k === 's' || k === 'arrowup' || k === 'arrowdown') {
      e.preventDefault?.();
      this.keys[k === 'w' || k === 'arrowup' ? 'up' : 'down'] = down;
      p.keyboard = true;
      p.raw = (this.keys.up ? 0.8 : 0) - (this.keys.down ? 0.8 : 0);
    } else if (k === ' ') {
      e.preventDefault?.();
      p.keyboard = true;
      if (down && !e.repeat) this.hop(p);
    }
  }

  playersChanged() {}

  isAuto(p) {
    return !p.keyboard && (p.isBot || !this.ctx.isConnected(p.id));
  }

  // ------------------------------------------------------------------ acciones
  /** Golpe en tu esquina: las bolas saltan y se alejan de ella. */
  hop(p) {
    if (this.phase !== 'play' || p.hopCd > 0) return;
    p.hopCd = 0.7;
    if (this.hops <= 0) {
      this.audio.denied();
      this.ctx.vibrate(p.id, 30);
      return;
    }
    this.hops--;
    p.hops++;
    const [sx, sy] = CORNERS[p.corner];
    const cx = sx < 0 ? 0 : W;
    const cy = sy < 0 ? 0 : H;
    for (const b of this.balls) {
      if (b.state !== 'roll') continue;
      const d = Math.hypot(b.x - cx, b.y - cy) || 1;
      b.vx += ((b.x - cx) / d) * 2.4;
      b.vy += ((b.y - cy) / d) * 2.4;
      b.vz = 5;
      b.z = Math.max(b.z, 0.01);
      b.last = p;
      b.lastWhy = 'hop';
      b.lastT = 1.1;
    }
    this.shake = Math.min(1, this.shake + 0.5);
    this.audio.boing();
    this.audio.bump(0.8);
    this.burst(cx, cy, [p.color, '#fff'], 16, 4);
    this.popup(clamp(cx, 2.4, W - 2.4), clamp(cy, 1.6, H - 0.6), this.hops ? '¡BRINCO!' : '¡ÚLTIMO BRINCO!', p.color);
    for (const q of this.players) this.ctx.vibrate(q.id, q === p ? 60 : 30);
    this.sendHud();
  }

  // --------------------------------------------------------------- navegación
  // Mapa de distancias a la meta (Dijkstra). Lo usan los bots, el reparto de
  // méritos y las pruebas. Pasar pegado a un agujero cuesta más.
  buildNav() {
    const nw = W * NAV;
    const nh = H * NAV;
    const cost = new Float32Array(nw * nh);
    for (let j = 0; j < nh; j++) {
      for (let i = 0; i < nw; i++) {
        const x = (i + 0.5) / NAV;
        const y = (j + 0.5) / NAV;
        if (this.solidAt(x, y, 0.32)) {
          cost[j * nw + i] = Infinity;
          continue;
        }
        let c = 1;
        for (const o of this.holes) {
          const gap = Math.hypot(o.x - x, o.y - y) - o.r;
          if (gap < 0.05) c += 60;
          else if (gap < 0.9) c += (0.9 - gap) * 3.5;
        }
        if (this.solidAt(x, y, 0.55)) c += 0.25;
        cost[j * nw + i] = c;
      }
    }
    const dist = new Float64Array(nw * nh).fill(Infinity); // con Float32 el redondeo repite nodos sin fin
    const heap = [];
    const push = (d, k) => {
      let i = heap.push([d, k]) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= heap[i][0]) break;
        [heap[up], heap[i]] = [heap[i], heap[up]];
        i = up;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const g = Math.floor(this.goal.y * NAV) * nw + Math.floor(this.goal.x * NAV);
    dist[g] = 0;
    push(0, g);
    while (heap.length) {
      const [d, k] = pop();
      if (d > dist[k]) continue;
      const i = k % nw;
      const j = (k - i) / nw;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = i + di;
          const b = j + dj;
          if ((!di && !dj) || a < 0 || b < 0 || a >= nw || b >= nh) continue;
          const q = b * nw + a;
          if (cost[q] === Infinity || (di && dj && (cost[j * nw + a] === Infinity || cost[b * nw + i] === Infinity))) continue;
          const nd = d + ((cost[q] + cost[k]) / 2) * (di && dj ? 1.414 : 1);
          if (nd < dist[q]) {
            dist[q] = nd;
            push(nd, q);
          }
        }
      }
    }
    this.nav = { nw, nh, cost, dist };
  }

  navIx(x, y) {
    const { nw, nh } = this.nav;
    return clamp(Math.floor(y * NAV), 0, nh - 1) * nw + clamp(Math.floor(x * NAV), 0, nw - 1);
  }

  /** Punto al que conviene ir desde (x, y): un par de casillas camino adelante. */
  guide(x, y, ahead = 1.7) {
    const { nw, nh, dist, cost } = this.nav;
    let k = this.navIx(x, y);
    let best = k;
    for (let s = 0; s < ahead * NAV; s++) {
      const i = k % nw;
      const j = (k - i) / nw;
      let next = k;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = i + di;
          const b = j + dj;
          if (a < 0 || b < 0 || a >= nw || b >= nh) continue;
          if (dist[b * nw + a] < dist[next]) next = b * nw + a;
        }
      }
      if (next === k) break;
      k = next;
      // En línea recta y sin tocar nada: si no, nos quedamos con el anterior.
      const tx = ((k % nw) + 0.5) / NAV;
      const ty = (Math.floor(k / nw) + 0.5) / NAV;
      let clear = true;
      for (let u = 0.15; u < 1 && clear; u += 0.15) clear = cost[this.navIx(x + (tx - x) * u, y + (ty - y) * u)] < 4;
      if (clear || s < 3) best = k;
      else break;
    }
    return { x: ((best % nw) + 0.5) / NAV, y: (Math.floor(best / nw) + 0.5) / NAV, d: dist[this.navIx(x, y)] };
  }

  solidAt(x, y, r) {
    if (x < r || y < r || x > W - r || y > H - r) return true;
    for (let cy = Math.floor(y - r); cy <= Math.floor(y + r); cy++) {
      for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
        if (cellOf(this.map, cx, cy) !== '#') continue;
        if (Math.hypot(x - clamp(x, cx, cx + 1), y - clamp(y, cy, cy + 1)) < r) return true;
      }
    }
    return this.trees.some((t) => Math.hypot(x - t.x, y - t.y) < r + t.r);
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
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vz -= 12 * dt;
      q.z = Math.max(0, q.z + q.vz * dt);
    }
    if (this.particles.length) this.particles = this.particles.filter((q) => q.life > 0);
    if (this.phase === 'results') return;

    this.phaseT -= dt;
    this.moveCorners(dt);
    this.hudIn = (this.hudIn ?? 0) - dt;
    if (this.hudIn <= 0) {
      this.hudIn = 0.5;
      this.sendHud();
    }

    if (this.phase === 'intro') {
      if (this.phaseT <= 0) {
        this.phase = 'play';
        this.banner = null;
        this.audio.go();
        for (const b of this.balls) b.state = 'roll';
        for (const p of this.players) this.ctx.vibrate(p.id, 80);
        this.sendHud();
      }
    } else if (this.phase === 'play') {
      const before = Math.ceil(this.clock);
      this.clock -= dt;
      if (Math.ceil(this.clock) !== before && before <= 9) this.audio.tick();
      this.moveLava(dt);
      this.tickEvents(dt);
      this.moveLizard(dt);
      this.physics(dt);
      if (this.balls.every((b) => b.state === 'home')) this.endLevel(true);
      else if (this.lives <= 0) this.endLevel(false, '¡SIN VIDAS!');
      else if (this.clock <= 0) this.endLevel(false, '¡SE ACABÓ EL TIEMPO!');
    } else if (this.phase === 'outro') {
      this.physics(dt);
      if (this.phaseT <= 0) this.nextLevel();
    }
  }

  moveCorners(dt) {
    // Cuánto juegan los humanos: si no hacen nada, los bots tampoco se matan.
    const humans = this.players.filter((p) => !this.isAuto(p));
    let busy = 0;
    for (const p of this.players) {
      p.hopCd = Math.max(0, p.hopCd - dt);
      if (this.isAuto(p)) this.think(p, dt);
      const old = p.h;
      p.h += (p.raw - p.h) * Math.min(1, dt * 11);
      const speed = Math.abs(p.h - old) / dt;
      if (this.phase === 'play') p.moves += Math.abs(p.h - old);
      p.busy += (Math.min(1, Math.abs(p.h) * 1.6 + speed * 0.3) - p.busy) * dt * 0.7;
      if (humans.includes(p)) busy += p.busy / humans.length;
    }
    this.effort = humans.length ? clamp(0.2 + busy * 1.1, 0.2, 1) : 1;

    for (let c = 0; c < 4; c++) {
      const { p, sign } = this.own[c];
      let h = p.h * sign;
      if (c === this.crazy) h = clamp(Math.sin(this.time * 5.1) * 0.8 + Math.sin(this.time * 8.7 + 1) * 0.5, -1, 1);
      if (this.phase === 'outro') h *= 0.3;
      this.corner[c] += (h - this.corner[c]) * Math.min(1, dt * 14);
    }
    const [a, b, c, d] = this.corner;
    this.gx = (a + d - b - c) / 4;
    this.gy = (a + b - c - d) / 4;
    this.gw = (a + c - b - d) / 4;
    this.lift = (a + b + c + d) / 4;
  }

  /** Aceleración que da subir la esquina `c` una unidad, con la bola en (x, y). */
  influence(c, x, y) {
    const [sx, sy] = CORNERS[c];
    const X = (x / W) * 2 - 1;
    const Y = (y / H) * 2 - 1;
    return [((-sx - WARP * sx * sy * Y) / 4) * ACC, ((-sy - WARP * sx * sy * X) / 4) * ACC];
  }

  /** Lo mismo para un jugador (con sus dos esquinas si las tiene). */
  force(p, x, y) {
    let [fx, fy] = this.crazy === p.corner ? [0, 0] : this.influence(p.corner, x, y);
    if (p.twin >= 0 && this.crazy !== p.twin) {
      const [tx, ty] = this.influence(p.twin, x, y);
      fx -= tx;
      fy -= ty;
    }
    return [fx, fy];
  }

  moveLava(dt) {
    if (!this.lava) return;
    const u = 1 - this.clock / this.level.time;
    this.lava.r = HOLE + 1.15 * Math.min(1, u * 1.35) + 0.05 * Math.sin(this.time * 3);
    this.navIn -= dt;
    if (this.navIn <= 0) {
      this.navIn = 2;
      this.buildNav();
    }
  }

  // -------------------------------------------------------------- incidencias
  tickEvents(dt) {
    const kinds = this.level.events;
    if (!kinds.length) return;
    const ev = this.event;
    if (!ev) {
      this.eventIn -= dt;
      if (this.eventIn > 0 || this.clock < 3) return;
      const kind = pick(kinds.length > 1 ? kinds.filter((k) => k !== this.lastEvent) : kinds);
      this.lastEvent = kind;
      const e = { kind, warn: EVENTS[kind].warn, t: EVENTS[kind].dur, on: false };
      if (kind === 'alisio') {
        const k = Math.floor(rand(0, 8));
        e.a = k * (TAU / 8);
        e.text = `¡ALISIO! ${'➡↘⬇↙⬅↖⬆↗'[k]}`;
      } else if (kind === 'loca') {
        e.c = Math.floor(rand(0, 4));
        e.text = `¡LA ESQUINA DE ${this.own[e.c].p.name.toUpperCase()} SE VUELVE LOCA!`;
      } else if (kind === 'cambio') {
        e.dir = pick([1, 3]);
        e.text = '¡LAS ESQUINAS CAMBIAN DE DUEÑO!';
      } else e.text = '¡UN LAGARTO!';
      this.event = e;
      this.audio.tone({ freq: 700, to: 1100, dur: 0.14, vol: 0.16 });
      this.audio.tone({ freq: 700, to: 1100, dur: 0.14, vol: 0.16, delay: 0.18 });
      this.sendHud();
      return;
    }
    if (ev.warn > 0) {
      const before = Math.ceil(ev.warn);
      ev.warn -= dt;
      if (ev.kind === 'cambio' && Math.ceil(ev.warn) !== before) this.audio.tick();
      if (ev.warn > 0) return;
      ev.on = true;
      if (ev.kind === 'alisio') {
        this.wind = { x: Math.cos(ev.a), y: Math.sin(ev.a) };
        this.audio.noise({ dur: 2, vol: 0.4, type: 'bandpass', freq: 500, to: 1600, q: 0.8 });
      } else if (ev.kind === 'loca') {
        this.crazy = ev.c;
        this.audio.quack();
        this.ctx.vibrate(this.own[ev.c].p.id, [80, 40, 80, 40, 80, 40, 80]);
      } else if (ev.kind === 'cambio') {
        this.rot = (this.rot + ev.dir) % 4;
        this.assign();
        this.audio.item();
        for (const p of this.players) this.ctx.vibrate(p.id, [50, 30, 120]);
      } else this.spawnLizard();
      this.sendHud();
      return;
    }
    ev.t -= dt;
    if (ev.t > 0 && !(ev.kind === 'lagarto' && !this.lizard)) return;
    if (ev.kind === 'alisio') this.wind = null;
    if (ev.kind === 'loca') this.crazy = -1;
    this.event = null;
    this.eventIn = rand(...EVENTS[ev.kind].gap);
    this.sendHud();
  }

  // El lagarto cruza el laberinto por los pasillos, de un lado al otro.
  spawnLizard() {
    const free = (x, y) => cellOf(this.map, x, y) !== '#' && cellOf(this.map, x, y) !== 'T';
    const left = Math.random() < 0.5;
    const ends = [0, W - 1].map((x) => pick(Array.from({ length: H }, (_, y) => y).filter((y) => free(x, y))));
    const from = [0, ends[0]];
    const to = [W - 1, ends[1]];
    const prev = new Map([[from.join(), null]]);
    const queue = [from];
    while (queue.length) {
      const [x, y] = queue.shift();
      if (x === to[0] && y === to[1]) break;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].sort(() => Math.random() - 0.5);
      for (const [dx, dy] of dirs) {
        const k = `${x + dx},${y + dy}`;
        if (prev.has(k) || !free(x + dx, y + dy)) continue;
        prev.set(k, [x, y]);
        queue.push([x + dx, y + dy]);
      }
    }
    const path = [];
    for (let c = to; c; c = prev.get(c.join())) path.push({ x: c[0] + 0.5, y: c[1] + 0.5 });
    if (!left) path.reverse();
    const a = path[0];
    path.unshift({ x: a.x < W / 2 ? -1.6 : W + 1.6, y: a.y });
    const z = path[path.length - 1];
    path.push({ x: z.x < W / 2 ? -2.5 : W + 2.5, y: z.y });
    this.lizard = { x: path[0].x, y: path[0].y, path, i: 1, a: 0, hit: 0, tail: [] };
    this.audio.noise({ dur: 0.4, vol: 0.25, type: 'highpass', freq: 2500, to: 1200 });
  }

  moveLizard(dt) {
    const l = this.lizard;
    if (!l) return;
    l.hit = Math.max(0, l.hit - dt);
    const to = l.path[l.i];
    const dx = to.x - l.x;
    const dy = to.y - l.y;
    const d = Math.hypot(dx, dy);
    const s = 6.2 * dt;
    if (d <= s) {
      l.x = to.x;
      l.y = to.y;
      if (++l.i >= l.path.length) {
        this.lizard = null;
        return;
      }
    } else {
      l.x += (dx / d) * s;
      l.y += (dy / d) * s;
      const want = Math.atan2(dy, dx);
      l.a += Math.atan2(Math.sin(want - l.a), Math.cos(want - l.a)) * Math.min(1, dt * 14);
    }
    l.tail.unshift({ x: l.x, y: l.y });
    if (l.tail.length > 62) l.tail.pop();
    for (const b of this.balls) {
      if (b.state !== 'roll' || b.z > 0.6) continue;
      const bx = b.x - l.x;
      const by = b.y - l.y;
      const q = Math.hypot(bx, by) || 0.01;
      if (q > R + 0.42) continue;
      b.vx = (bx / q) * 3 + Math.cos(l.a) * 3.2;
      b.vy = (by / q) * 3 + Math.sin(l.a) * 3.2;
      b.last = null;
      b.lastWhy = 'lagarto';
      b.lastT = 1.2;
      if (l.hit <= 0) {
        l.hit = 0.6;
        this.audio.bump(0.8);
        this.popup(b.x, b.y, '¡LAGARTAZO!', '#9be15d');
      }
    }
  }

  // ------------------------------------------------------------------- física
  physics(dt) {
    for (const b of this.balls) {
      b.t += dt;
      if (b.state === 'fall') {
        b.x += (b.hole.x - b.x) * Math.min(1, dt * 9);
        b.y += (b.hole.y - b.y) * Math.min(1, dt * 9);
        if (b.t > 0.75 && this.phase === 'play') this.respawn(b);
      } else if (b.state === 'wait') {
        b.z = Math.max(0, 5 * (1 - b.t / 0.55));
        if (b.t > 0.75) {
          b.state = 'roll';
          b.z = b.vz = 0;
        }
      } else if (b.state === 'home') {
        b.x += (this.goal.x + Math.cos(b.ix * 2.1) * 0.32 * (this.balls.length > 1) - b.x) * Math.min(1, dt * 8);
        b.y += (this.goal.y + Math.sin(b.ix * 2.1) * 0.26 * (this.balls.length > 1) - b.y) * Math.min(1, dt * 8);
      } else if (b.state === 'roll') this.roll(b, dt);
    }
    for (let i = 0; i < this.balls.length; i++) for (let j = i + 1; j < this.balls.length; j++) this.collide(this.balls[i], this.balls[j]);
  }

  roll(b, dt) {
    if (b.z > 0 || b.vz > 0) {
      b.vz -= 20 * dt;
      b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = b.vz = 0;
        this.audio.clack(0.4);
        this.burst(b.x, b.y, ['#fff', '#d9c7a0'], 5, 1.5);
      }
    }
    const ground = b.z <= 0;
    b.lastT = Math.max(0, b.lastT - dt);
    if (ground) {
      // Quién está empujando: sirve para repartir méritos y culpas.
      const g = this.guide(b.x, b.y, 1);
      const gd = Math.hypot(g.x - b.x, g.y - b.y);
      const X = (b.x / W) * 2 - 1;
      const Y = (b.y / H) * 2 - 1;
      b.vx += (this.gx - WARP * this.gw * Y) * ACC * dt;
      b.vy += (this.gy - WARP * this.gw * X) * ACC * dt;
      const fade = 1 - dt * 2.2;
      for (const p of this.players) {
        const [fx, fy] = this.force(p, b.x, b.y);
        const q = (b.push[p.id] ||= { x: 0, y: 0 });
        q.x = q.x * fade + fx * p.h * dt;
        q.y = q.y * fade + fy * p.h * dt;
        if (this.phase === 'play' && gd > 0.1) p.help += Math.max(0, ((g.x - b.x) * fx + (g.y - b.y) * fy) / gd * p.h) * dt;
      }
      if (this.wind) {
        b.vx += this.wind.x * 3.6 * dt;
        b.vy += this.wind.y * 3.6 * dt;
      }
      const slow = cellOf(this.map, Math.floor(b.x), Math.floor(b.y)) === '~' ? 3 : 1;
      const k = Math.max(0, 1 - DRAG * slow * dt);
      b.vx *= k;
      b.vy *= k;
    }
    const v = Math.hypot(b.vx, b.vy);
    if (v > VMAX) {
      b.vx *= VMAX / v;
      b.vy *= VMAX / v;
    }
    b.spin += v * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    this.hitWalls(b);

    b.fear = 0;
    if (ground) {
      for (const o of this.holes) {
        const d = Math.hypot(o.x - b.x, o.y - b.y);
        if (d < o.r) return this.fall(b, o);
        b.fear = Math.max(b.fear, 1 - (d - o.r) / 0.9);
      }
      if (Math.hypot(this.goal.x - b.x, this.goal.y - b.y) < GOAL) return this.score(b);
    }
    for (const c of this.coins) {
      if (c.gone || Math.hypot(c.x - b.x, c.y - b.y) > 0.75) continue;
      c.gone = true;
      c.owner.coins++;
      this.audio.item();
      this.popup(c.x, c.y, `¡PERRA PA’ ${c.owner.name.toUpperCase()}!`, c.owner.color);
      this.burst(c.x, c.y, ['#ffe45c', c.owner.color], 12, 2.5);
      this.ctx.vibrate(c.owner.id, [40, 30, 40]);
    }
    // Migas de pan para volver un poco atrás si se cae.
    b.trailIn -= dt;
    if (b.trailIn <= 0 && ground) {
      b.trailIn = 0.25;
      if (b.fear < 0.25) b.trail.push({ x: b.x, y: b.y, t: this.clock });
      if (b.trail.length > 40) b.trail.shift();
    }
  }

  hitWalls(b) {
    const bounce = (nx, ny, e, min = 0) => {
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) return;
      const out = Math.max(-vn * e, min);
      b.vx += (out - vn) * nx;
      b.vy += (out - vn) * ny;
      if (vn < -1.6) this.audio.clack(-vn / 9);
    };
    // Primero el choque más hondo: así las juntas entre bloques no frenan.
    for (let n = 0; n < 3; n++) {
      let best = null;
      for (let cy = Math.floor(b.y - R); cy <= Math.floor(b.y + R); cy++) {
        for (let cx = Math.floor(b.x - R); cx <= Math.floor(b.x + R); cx++) {
          if (cx < 0 || cy < 0 || cx >= W || cy >= H || this.map[cy][cx] !== '#') continue;
          const dx = b.x - clamp(b.x, cx, cx + 1);
          const dy = b.y - clamp(b.y, cy, cy + 1);
          const d = Math.hypot(dx, dy);
          if (d < R && d > 0 && (!best || d < best.d)) best = { d, dx, dy };
        }
      }
      if (!best) break;
      const nx = best.dx / best.d;
      const ny = best.dy / best.d;
      b.x += nx * (R - best.d);
      b.y += ny * (R - best.d);
      bounce(nx, ny, 0.32);
    }
    for (const t of this.trees) {
      const dx = b.x - t.x;
      const dy = b.y - t.y;
      const d = Math.hypot(dx, dy);
      if (d >= R + t.r || d === 0) continue;
      b.x = t.x + (dx / d) * (R + t.r);
      b.y = t.y + (dy / d) * (R + t.r);
      const drum = this.level.id === 'carnaval';
      const vn = -(b.vx * dx + b.vy * dy) / d;
      if (vn > 0.8) {
        t.bump = this.time;
        if (drum) this.audio.tone({ freq: 190, to: 80, dur: 0.18, type: 'sine', vol: 0.5 });
      }
      bounce(dx / d, dy / d, drum ? 1 : 0.4, drum && vn > 0.8 ? 3.4 : 0);
    }
    if (b.x < R) (b.x = R), bounce(1, 0, 0.32);
    if (b.x > W - R) (b.x = W - R), bounce(-1, 0, 0.32);
    if (b.y < R) (b.y = R), bounce(0, 1, 0.32);
    if (b.y > H - R) (b.y = H - R), bounce(0, -1, 0.32);
  }

  collide(a, b) {
    if (a.state !== 'roll' || b.state !== 'roll' || Math.abs(a.z - b.z) > 0.6) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d >= 2 * R || d === 0) return;
    const nx = dx / d;
    const ny = dy / d;
    const o = (2 * R - d) / 2;
    a.x -= nx * o;
    a.y -= ny * o;
    b.x += nx * o;
    b.y += ny * o;
    const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rel < 0) {
      const j = rel * 0.9;
      a.vx += j * nx;
      a.vy += j * ny;
      b.vx -= j * nx;
      b.vy -= j * ny;
      if (rel < -1.2) this.audio.clack(-rel / 7);
    }
    this.hitWalls(a); // separarlas no puede meterlas en un muro
    this.hitWalls(b);
  }

  /** Quien más ha empujado la bola hacia (dx, dy) en el último medio segundo. */
  pusher(b, dx, dy) {
    let best = null;
    let top = 0.12;
    for (const p of this.players) {
      const q = b.push[p.id];
      const k = q ? q.x * dx + q.y * dy : 0;
      if (k > top) {
        top = k;
        best = p;
      }
    }
    return best;
  }

  fall(b, hole) {
    const v = Math.hypot(b.vx, b.vy) || 1;
    let who = this.pusher(b, b.vx / v, b.vy / v);
    let text = pick(OUCH);
    let color = '#ff4757';
    if (b.lastT > 0) who = b.last;
    if (who) {
      who.lost++;
      text = `¡CULPA DE ${who.name.toUpperCase()}!`;
      color = who.color;
      this.ctx.vibrate(who.id, [150, 60, 250]);
    } else if (b.lastT > 0 && b.lastWhy === 'lagarto') text = '¡CULPA DEL LAGARTO!';
    else if (this.wind) text = '¡CULPA DEL ALISIO!';
    b.state = 'fall';
    b.t = 0;
    b.hole = hole;
    this.lives--;
    this.shake = Math.min(1.2, this.shake + 0.7);
    this.popup(b.x, b.y, text, color, 1.6);
    this.burst(hole.x, hole.y, hole.lava ? ['#ffde59', '#ff7a1a', '#ff3b1f'] : ['#3b3b45', '#8d8577'], 18, 3);
    if (hole.lava) this.audio.splash();
    this.audio.tone({ freq: 620, to: 90, dur: 0.6, type: 'triangle', vol: 0.3 });
    for (const p of this.players) if (p !== who) this.ctx.vibrate(p.id, 120);
  }

  respawn(b) {
    // Un par de segundos atrás, en un sitio que siga siendo seguro.
    const ok = (q) => q.t - this.clock > 2.4 && this.holes.every((o) => Math.hypot(o.x - q.x, o.y - q.y) > o.r + 0.8);
    const spot = b.trail.filter(ok).pop() || b.start;
    b.trail = b.trail.filter((q) => q.t >= (spot.t ?? Infinity));
    Object.assign(b, { x: spot.x, y: spot.y, z: 5, vx: 0, vy: 0, vz: 0, state: 'wait', t: 0, push: {}, lastT: 0, fear: 0 });
    this.audio.pop();
  }

  score(b) {
    const who = this.pusher(b, this.goal.x - b.x, this.goal.y - b.y);
    if (who) who.goals++;
    b.state = 'home';
    b.t = 0;
    b.fear = 0;
    const left = this.balls.filter((q) => q.state !== 'home').length;
    this.popup(this.goal.x, this.goal.y, left ? `¡DENTRO! ${left > 1 ? `Faltan ${left}` : 'Falta 1'}` : '¡DENTRO!', who?.color || '#2ed573', 1.5);
    this.burst(this.goal.x, this.goal.y, ['#ffe45c', '#2ed573', '#fff', who?.color || '#fff'], 30, 4);
    this.audio.win();
    for (const p of this.players) this.ctx.vibrate(p.id, 80);
  }

  // ------------------------------------------------------------------------ IA
  /** Hacia dónde habría que acelerar una bola para llevarla a la meta. */
  wish(b) {
    const g = this.guide(b.x, b.y);
    const dx = g.x - b.x;
    const dy = g.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = clamp(4.1 - Math.max(0, b.fear) * 1.7, 1.4, 4.1) * clamp(0.45 + d * 0.4, 0.5, 1);
    let ax = ((dx / d) * speed - b.vx) * 3.4;
    let ay = ((dy / d) * speed - b.vy) * 3.4;
    if (this.wind) {
      ax -= this.wind.x * 2.4;
      ay -= this.wind.y * 2.4;
    }
    return { ax, ay, d: g.d };
  }

  think(p, dt) {
    const ai = p.ai;
    ai.t -= dt;
    ai.hop -= dt;
    if (ai.t > 0) return;
    ai.t = rand(0.12, 0.24); // reflejos de persona, no de máquina
    if (this.phase !== 'play') {
      p.raw = this.phase === 'intro' ? Math.sin(this.time * 2 + p.slot * 2) * 0.5 : 0;
      return;
    }
    const rolling = this.balls.filter((b) => b.state === 'roll');
    if (!rolling.length) {
      p.raw = 0;
      return;
    }
    // Todos a por la bola que va delante; con las demás, solo evitar desastres.
    const plan = rolling.map((b) => ({ b, ...this.wish(b) })).sort((a, b) => a.d - b.d);
    let want = 0;
    plan.forEach(({ b, ax, ay }, i) => {
      const [fx, fy] = this.force(p, b.x, b.y);
      const share = 1 / Math.max(0.5, (fx * fx + fy * fy) * (p.twin >= 0 ? 1 : 2));
      const w = i === 0 ? 1 : b.fear > 0.3 ? 0.8 * b.fear : 0.12;
      want += (ax * fx + ay * fy) * share * w;
    });
    ai.noise = ai.noise * 0.86 + rand(-1, 1) * 0.26;
    // De vez en cuando se distrae mirando pa'l mar.
    if (this.time > (ai.lapse ??= this.time + rand(3, 9)) + 0.8) ai.lapse = this.time + rand(4, 10);
    if (this.time > ai.lapse) want = -want * 0.6;
    // Enfrente de un humano, el bot hace de contrapeso: la diagonal la lleva
    // la persona. Así los bots ayudan, pero no juegan solos.
    const human = this.own[(p.corner + 2) % 4].p;
    if (human !== p && !this.isAuto(human)) want = -human.h * 0.8 + want * 0.15;
    // Una partida solo de bots llevaría a la perfección si no fueran más lentos.
    const people = this.players.some((q) => !this.isAuto(q));
    ai.queue.push(clamp(want * this.effort + ai.noise, -1, 1));
    while (ai.queue.length > (people ? 1 : 2)) p.raw = ai.queue.shift();
    // Brinco de emergencia. Si hay gente jugando, no gastan los dos últimos.
    const spare = people ? 2 : 0;
    if (this.hops <= spare || ai.hop > 0) return;
    for (const b of rolling) {
      if (b.z > 0 || b.fear < 0.55) continue;
      const doomed = this.holes.some((o) => o.r < 1.2 && Math.hypot(o.x - b.x - b.vx * 0.16, o.y - b.y - b.vy * 0.16) < o.r * 0.8);
      if (!doomed) continue;
      ai.hop = rand(1.5, 3);
      if (Math.random() < 0.3) this.hop(p);
      return;
    }
  }

  // ----------------------------------------------------------------- efectos
  burst(x, y, colors, n, v) {
    for (let i = 0; i < n && this.particles.length < 400; i++) {
      const a = rand(0, TAU);
      const s = rand(0.3, 1) * v;
      const life = rand(0.35, 0.9);
      this.particles.push({ x, y, z: 0.2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(1.5, 3) * Math.sqrt(v), life, max: life, color: colors[i % colors.length], size: rand(0.06, 0.15) });
    }
  }

  popup(x, y, text, color, t = 1.2) {
    this.popups.push({ x, y, text, color, t, t0: t });
    if (this.popups.length > 5) this.popups.shift();
  }

  // ------------------------------------------------------------------ dibujo
  // Cámara alta y algo inclinada: se ven subir y bajar las esquinas de verdad.
  surf(x, y) {
    const X = (x / W) * 2 - 1;
    const Y = (y / H) * 2 - 1;
    return (this.lift * 0.5 - this.gx * X - this.gy * Y + WARP * this.gw * X * Y) * 1.7;
  }

  /** z es la altura sobre el tablero; con `abs`, altura absoluta. */
  proj(x, y, z = 0, abs = false) {
    const dx = x - W / 2;
    const dy = y - H / 2;
    const hgt = abs ? z : z + this.surf(x, y);
    const s = this.f / (34 - dy * 0.47 - hgt * 0.88);
    return { x: this.cx + dx * s, y: this.cy + (dy * 0.88 - hgt * 0.47) * s, s };
  }

  quad(g, pts, color, line = color) {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y, z], i) => {
      const q = this.proj(x, y, z);
      if (i) g.lineTo(q.x, q.y);
      else g.moveTo(q.x, q.y);
    });
    g.closePath();
    g.fill();
    if (line) {
      g.strokeStyle = line; // tapa las rayitas entre piezas
      g.lineWidth = 1;
      g.stroke();
    }
  }

  ring(x, y, r, z = 0, n = 22) {
    const pts = [];
    for (let i = 0; i < n; i++) pts.push([x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r, z]);
    return pts;
  }

  render(g, w, h) {
    this.f = Math.min(w * 0.0362, h * 0.0665) * 34;
    this.cx = w / 2;
    this.cy = h * 0.555;
    const t = this.time;
    const level = this.level || LEVELS[0];
    const th = THEMES[level.id];
    if (this.phase === 'results') return this.drawResults(g, w, h, t);
    g.save();
    if (this.shake > 0) g.translate(rand(-1, 1) * this.shake * 8, rand(-1, 1) * this.shake * 8);
    this.drawBackdrop(g, w, h, t, th, level.id);
    this.drawPosts(g, t, true);
    this.drawBoard(g, t, th, level.id);
    this.drawPosts(g, t, false);
    this.drawWind(g, w, h, t);
    for (const q of this.particles) {
      const s = this.proj(q.x, q.y, q.z);
      g.globalAlpha = clamp((q.life / q.max) * 1.5, 0, 1);
      disc(g, s.x, s.y, Math.max(1.5, q.size * s.s), q.color);
    }
    g.globalAlpha = 1;
    this.drawChips(g, w, h, t);
    for (const q of this.popups) {
      const f = q.t / q.t0;
      const s = this.proj(q.x, q.y, 0.9);
      g.globalAlpha = Math.min(1, f * 3);
      const size = h * 0.042;
      g.font = `900 ${Math.round(size)}px system-ui`;
      const half = g.measureText(q.text).width / 2 + 12;
      label(g, q.text, clamp(s.x, half, w - half), Math.max(h * 0.2, s.y - (1 - f) * h * 0.06), size, q.color);
      g.globalAlpha = 1;
    }
    g.restore();
    this.drawHud(g, w, h, t);
  }

  drawBackdrop(g, w, h, t, th, id) {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, th.sky[0]);
    sky.addColorStop(0.55, th.sky[1]);
    g.fillStyle = sky;
    g.fillRect(-20, -20, w + 40, h + 40);
    const hill = (color, y, amp, freq, ph) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(-20, h + 20);
      for (let x = -20; x <= w + 40; x += 40) g.lineTo(x, y + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 2.7 + ph * 2) * amp * 0.35);
      g.lineTo(w + 40, h + 20);
      g.fill();
    };
    if (id === 'caldera') {
      // Paredes de la caldera con el Roque Idafe y pinos.
      hill('#b9826f', h * 0.2, h * 0.07, 0.006, 1);
      hill('#96573f', h * 0.33, h * 0.05, 0.009, 4);
      g.fillStyle = '#7a4030';
      g.beginPath();
      g.moveTo(w * 0.045, h * 0.62);
      g.lineTo(w * 0.07, h * 0.2);
      g.lineTo(w * 0.088, h * 0.17);
      g.lineTo(w * 0.105, h * 0.24);
      g.lineTo(w * 0.135, h * 0.62);
      g.fill();
      hill('#6b8f4e', h * 0.6, h * 0.03, 0.008, 2);
      hill('#4f7a43', h * 0.8, h * 0.03, 0.006, 5);
      for (const d of this.deco.slice(0, 26)) {
        const x = d.a * w;
        const y = h * (0.6 + d.b * 0.4);
        const s = h * (0.03 + d.b * 0.04);
        for (let k = 0; k < 3; k++) {
          g.fillStyle = k % 2 ? '#2f6b3c' : '#27592f';
          g.beginPath();
          g.moveTo(x, y - s * (2.2 - k * 0.5));
          g.lineTo(x - s * (0.4 + k * 0.18), y - s * (1.2 - k * 0.5));
          g.lineTo(x + s * (0.4 + k * 0.18), y - s * (1.2 - k * 0.5));
          g.fill();
        }
      }
    } else if (id === 'dunas') {
      g.fillStyle = '#1f9bc4';
      g.fillRect(-20, h * 0.2, w + 40, h * 0.2);
      for (let i = 0; i < 18; i++) {
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fillRect(((i * 173 + t * 18) % (w + 100)) - 50, h * 0.22 + ((i * 31) % (h * 0.1)), 40, 2);
      }
      // El faro.
      const fx = w * 0.93;
      g.fillStyle = '#fffaf0';
      g.beginPath();
      g.moveTo(fx - h * 0.018, h * 0.36);
      g.lineTo(fx - h * 0.011, h * 0.12);
      g.lineTo(fx + h * 0.011, h * 0.12);
      g.lineTo(fx + h * 0.018, h * 0.36);
      g.fill();
      g.fillStyle = '#c0392b';
      g.fillRect(fx - h * 0.015, h * 0.105, h * 0.03, h * 0.018);
      hill('#f2cf86', h * 0.36, h * 0.035, 0.007, 0.5);
      hill('#e5bb69', h * 0.56, h * 0.05, 0.005, 3);
      hill('#d6a853', h * 0.8, h * 0.05, 0.006, 1);
    } else if (id === 'laurisilva') {
      for (let k = 0; k < 2; k++) {
        for (let i = 0; i < 16; i++) {
          const d = this.deco[i + k * 16];
          const x = ((i + d.a) / 16) * w;
          const tw = h * (0.02 + k * 0.018 + d.b * 0.012);
          g.fillStyle = k ? '#2a2018' : '#28503c';
          g.beginPath();
          g.moveTo(x - tw, h * (0.75 + k * 0.3));
          g.quadraticCurveTo(x + tw * (d.c - 0.5) * 6, h * 0.4, x - tw * 0.6, -10);
          g.lineTo(x + tw * 0.7, -10);
          g.quadraticCurveTo(x + tw * 2 + tw * (d.c - 0.5) * 6, h * 0.4, x + tw * 1.2, h * (0.75 + k * 0.3));
          g.fill();
          disc(g, x, h * (0.02 + d.b * 0.1), h * (0.07 + d.c * 0.05), k ? '#1d5a35' : '#2f7a50', h * 0.06);
        }
        hill(k ? '#1c4a2c' : '#2d6b45', h * (0.62 + k * 0.2), h * 0.03, 0.008, k * 3);
      }
      for (let i = 0; i < 7; i++) disc(g, ((i * 311 + t * 22) % (w + 700)) - 350, h * (0.22 + (i % 4) * 0.2), w * 0.2, 'rgba(220,240,225,0.13)', h * 0.055);
    } else if (id === 'barranco') {
      disc(g, w / 2, h * 0.14, h * 0.09, '#fff1c9');
      g.fillStyle = '#2f8fb0';
      g.fillRect(w * 0.3, h * 0.19, w * 0.4, h * 0.2);
      const wall = (dir, off, color) => {
        const X = (u) => (dir > 0 ? u * w : w - u * w);
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(X(-0.02), -20);
        g.lineTo(X(0.36 - off), -20);
        g.lineTo(X(0.38 - off), h * 0.1);
        g.lineTo(X(0.42 - off), h * 0.24);
        g.lineTo(X(0.45 - off), h * 0.5);
        g.lineTo(X(0.52 - off), h + 20);
        g.lineTo(X(-0.02), h + 20);
        g.fill();
      };
      [[0, '#a9705a'], [0.09, '#8a5648'], [0.2, '#6b4038']].forEach(([o, c]) => (wall(1, o, c), wall(-1, o + 0.02, c)));
      g.strokeStyle = 'rgba(0,0,0,0.13)';
      g.lineWidth = 7;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.moveTo(-10, h * (0.08 + i * 0.11));
        g.lineTo(w * 0.2, h * (0.12 + i * 0.11));
        g.moveTo(w + 10, h * (0.05 + i * 0.11));
        g.lineTo(w * 0.8, h * (0.1 + i * 0.11));
        g.stroke();
      }
      hill('#5c7a42', h * 0.9, h * 0.03, 0.009, 2);
    } else if (id === 'carnaval') {
      const bw = w / 11;
      for (let i = 0; i < 11; i++) {
        const [c, dark] = HOUSES[(i * 2) % HOUSES.length];
        const top = h * (0.13 + ((i * 7) % 5) * 0.018);
        g.fillStyle = shade(c, -0.45);
        g.fillRect(i * bw, top, bw + 1, h);
        g.fillStyle = shade(dark, -0.45);
        g.fillRect(i * bw, top, bw + 1, h * 0.014);
        for (let k = 0; k < 14; k++) {
          const on = (i * 5 + k * 3) % 4;
          g.fillStyle = on ? '#ffdf8a' : '#2a2250';
          g.fillRect(i * bw + bw * (k % 2 ? 0.58 : 0.18), top + h * (0.05 + Math.floor(k / 2) * 0.12), bw * 0.24, h * 0.06);
        }
      }
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i <= 34; i++) {
          const u = i / 34;
          const y = h * (0.1 + r * 0.05) + Math.sin(u * Math.PI * 3 + r) ** 2 * h * 0.05;
          disc(g, u * w, y, 5, ['#ffe45c', '#ff4fa3', '#4bd8ff', '#7dff8a'][(i + r + Math.floor(t * 3)) % 4]);
        }
      }
      for (const d of this.deco) {
        g.fillStyle = ['#ffe45c', '#ff4fa3', '#4bd8ff', '#7dff8a', '#fff'][Math.floor(d.c * 5)];
        g.fillRect((d.a * w + Math.sin(t * 2 + d.b * 9) * 20) % w, (d.b * h + t * (40 + d.c * 60)) % h, 7, 5);
      }
    } else {
      // Volcán en erupción.
      g.fillStyle = '#26101a';
      g.beginPath();
      g.moveTo(-20, h * 0.75);
      g.lineTo(w * 0.4, h * 0.13);
      g.lineTo(w * 0.6, h * 0.13);
      g.lineTo(w + 20, h * 0.75);
      g.lineTo(w + 20, h + 20);
      g.lineTo(-20, h + 20);
      g.fill();
      for (const [x0, x1, x2, lw] of [[0.44, 0.24, 0.1, 9], [0.56, 0.78, 0.92, 11], [0.42, 0.15, 0.02, 6], [0.58, 0.9, 1, 6]]) {
        g.strokeStyle = '#ff5a1f';
        g.lineWidth = lw + Math.sin(t * 3 + x0 * 20) * 2;
        g.beginPath();
        g.moveTo(w * x0, h * 0.13);
        g.quadraticCurveTo(w * x1, h * 0.35, w * x2, h * 1.05);
        g.stroke();
        g.strokeStyle = '#ffd23f';
        g.lineWidth = lw * 0.35;
        g.stroke();
      }
      for (let i = 0; i < 40; i++) {
        const u = (t * 0.5 + i * 0.137) % 1;
        const a = ((i * 2.4) % 2) - 1;
        disc(g, w / 2 + a * u * w * 0.42, h * 0.14 - Math.sin(u * Math.PI * 0.8) * h * 0.18 + u * u * h * 0.3, 6 * (1 - u) + 2, i % 2 ? '#ffde59' : '#ff5a1f');
      }
    }
  }

  /** Los cuatro gatos hidráulicos que suben y bajan el tablero. */
  drawPosts(g, t, back) {
    for (let c = 0; c < 4; c++) {
      const [sx, sy] = CORNERS[c];
      if (sy < 0 !== back) continue;
      const { p, sign } = this.own[c];
      const x = sx < 0 ? -0.55 : W + 0.55;
      const y = sy < 0 ? -0.3 : H + 0.45;
      const top = this.surf(clamp(x, 0, W), clamp(y, 0, H));
      const a = this.proj(x, y, -3, true);
      const b = this.proj(x, y, top, true);
      const u = b.s;
      disc(g, a.x, a.y, 0.75 * u, 'rgba(0,0,0,0.35)', 0.4 * u);
      g.fillStyle = '#8f93b3';
      g.fillRect(b.x - 0.16 * u, b.y, 0.32 * u, a.y - b.y);
      g.fillStyle = shade(p.color, -0.35);
      g.fillRect(a.x - 0.34 * u, (a.y + b.y) / 2 + 0.6 * u, 0.68 * u, Math.max(0, (a.y - b.y) / 2 - 0.6 * u));
      disc(g, b.x, b.y + 0.14 * u, 0.62 * u, shade(p.color, -0.45), 0.4 * u);
      disc(g, b.x, b.y, 0.62 * u, c === this.crazy ? (Math.sin(t * 24) > 0 ? '#ff4fa3' : '#fff') : p.color, 0.4 * u);
      if (sign < 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 3;
        g.setLineDash([5, 5]);
        g.beginPath();
        g.ellipse(b.x, b.y, 0.5 * u, 0.3 * u, 0, 0, TAU);
        g.stroke();
        g.setLineDash([]);
      }
      const hgt = this.corner[c];
      if (Math.abs(hgt) > 0.15) this.arrow(g, b.x, b.y, 0.26 * u, hgt > 0, INK);
    }
  }

  arrow(g, x, y, r, up, color) {
    const k = up ? -1 : 1;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y + k * r);
    g.lineTo(x + r, y - k * r * 0.7);
    g.lineTo(x - r, y - k * r * 0.7);
    g.fill();
  }

  drawBoard(g, t, th, id) {
    const last = id === 'volcan';
    // Canto de madera y marco.
    const e = 0.42;
    this.quad(g, [[-e, H + e, 0.35], [W + e, H + e, 0.35], [W + e, H + e, -0.75], [-e, H + e, -0.75]], shade(hexOf(th.edge), -0.35));
    this.quad(g, [[-e, -e, 0.35], [W + e, -e, 0.35], [W + e, H + e, 0.35], [-e, H + e, 0.35]], th.edge, INK);
    this.quad(g, [[0, 0, 0.3], [W, 0, 0.3], [W, 0, 0], [0, 0, 0]], shade(hexOf(th.edge), -0.25));
    // Suelo a dos tonos: más claro donde está alto y oscuro donde baja.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = this.map[y][x];
        if (c === '#') continue;
        const base = c === '~' ? th.slow : th.floor[(x + y) % 2];
        const z = clamp(this.surf(x + 0.5, y + 0.5) * 0.15, -0.26, 0.2);
        const col = shade(base, z);
        this.quad(g, [[x, y, 0], [x + 1, y, 0], [x + 1, y + 1, 0], [x, y + 1, 0]], col);
        if (c === '~') {
          g.strokeStyle = 'rgba(80,50,20,0.35)';
          g.lineWidth = 2;
          for (const o of [0.3, 0.7]) {
            const a = this.proj(x, y + o);
            const m = this.proj(x + 0.5, y + o - 0.18);
            const b = this.proj(x + 1, y + o);
            g.beginPath();
            g.moveTo(a.x, a.y);
            g.quadraticCurveTo(m.x, m.y, b.x, b.y);
            g.stroke();
          }
        }
      }
    }
    // La esquina de cada uno, pintada de su color.
    CORNERS.forEach(([sx, sy], c) => {
      const x = sx < 0 ? 0 : W;
      const y = sy < 0 ? 0 : H;
      g.globalAlpha = 0.55;
      this.quad(g, [[x, y, 0.01], [x - sx * 1.7, y, 0.01], [x, y - sy * 1.7, 0.01]], this.own[c].p.color, null);
      g.globalAlpha = 1;
    });
    this.drawGoal(g, t);
    for (const o of this.holes) this.drawHole(g, o, t, last);
    for (const c of this.coins) if (!c.gone) this.drawCoin(g, c, t);
    if (this.phase === 'intro') this.drawRoute(g, t);
    for (const b of this.balls) if (b.state === 'fall') this.drawBall(g, b, t);

    // Con volumen: fila a fila, del fondo hacia aquí.
    for (let y = 0; y < H; y++) {
      this.drawWallRow(g, y, th, id, t);
      for (const tr of this.trees) if (Math.floor(tr.y) === y) this.drawTree(g, tr, t, th, id);
      const l = this.lizard;
      if (l && clamp(Math.floor(l.y), 0, H - 1) === y) this.drawLizard(g, l, t);
      for (const b of this.balls) if (b.state !== 'fall' && clamp(Math.floor(b.y), 0, H - 1) === y) this.drawBall(g, b, t);
    }
    this.drawGoalLabel(g, t);
  }

  drawGoalLabel(g, t) {
    const q = this.proj(this.goal.x, this.goal.y, 1.1 + Math.sin(t * 5) * 0.08);
    label(g, 'META', q.x, q.y, 0.42 * q.s, '#7dffae');
  }

  drawWallRow(g, y, th, id, t) {
    const z = 0.45; // bajas, para que no tapen la bola
    const row = this.map[y];
    for (let x = 0; x < W; x++) {
      if (row[x] !== '#' || (x && row[x - 1] === '#')) continue;
      let x1 = x;
      while (x1 < W && row[x1] === '#') x1++;
      const house = id === 'carnaval' ? HOUSES[(x + y * 2) % HOUSES.length] : null;
      const top = house ? house[0] : th.top;
      const front = house ? house[1] : th.front;
      const side = house ? shade(house[1], -0.2) : th.side;
      if (x > W / 2) this.quad(g, [[x, y, 0], [x, y + 1, 0], [x, y + 1, z], [x, y, z]], side);
      if (x1 < W / 2) this.quad(g, [[x1, y, 0], [x1, y + 1, 0], [x1, y + 1, z], [x1, y, z]], side);
      this.quad(g, [[x, y, z], [x1, y, z], [x1, y + 1, z], [x, y + 1, z]], top);
      for (let i = x; i < x1; i++) {
        this.drawWallTop(g, i, y, z, id, t);
        if (cellOf(this.map, i, y + 1) === '#' && y + 1 < H) continue;
        this.quad(g, [[i, y + 1, 0], [i + 1, y + 1, 0], [i + 1, y + 1, z], [i, y + 1, z]], front);
        if (house) this.quad(g, [[i + 0.3, y + 1, 0.12], [i + 0.7, y + 1, 0.12], [i + 0.7, y + 1, 0.38], [i + 0.3, y + 1, 0.38]], '#ffe9a8');
        else if (id === 'dunas') this.quad(g, [[i + 0.38, y + 1, 0], [i + 0.62, y + 1, 0], [i + 0.62, y + 1, 0.3], [i + 0.38, y + 1, 0.3]], '#3f8f8a');
        else if (id === 'volcan') this.quad(g, [[i + 0.1, y + 1, 0.12], [i + 0.55, y + 1, 0.3], [i + 0.9, y + 1, 0.16], [i + 0.5, y + 1, 0.2]], '#ff6a1f', null);
        else this.quad(g, [[i, y + 1, 0.18], [i + 1, y + 1, 0.18], [i + 1, y + 1, 0.26], [i, y + 1, 0.26]], shade(hexOf(th.front), 0.14), null);
      }
    }
  }

  drawWallTop(g, x, y, z, id, t) {
    const k = (x * 7 + y * 13) % 5;
    const q = this.proj(x + 0.3 + k * 0.1, y + 0.45, z);
    if (id === 'laurisilva') {
      disc(g, q.x, q.y, 0.3 * q.s, '#93b34a', 0.2 * q.s);
      if (k === 2) disc(g, q.x + 0.1 * q.s, q.y - 0.08 * q.s, 0.12 * q.s, '#ff6b6b', 0.09 * q.s);
    } else if (id === 'caldera' || id === 'barranco') {
      disc(g, q.x, q.y, 0.26 * q.s, 'rgba(255,255,255,0.1)', 0.17 * q.s);
      if (k === 1) {
        // Verode: la planta de las paredes canarias.
        for (let i = 0; i < 6; i++) disc(g, q.x + Math.cos(i) * 0.16 * q.s, q.y - 0.1 * q.s + Math.sin(i) * 0.1 * q.s, 0.11 * q.s, i % 2 ? '#7fae4e' : '#5d8f3f');
      }
    } else if (id === 'dunas') {
      disc(g, q.x, q.y, 0.3 * q.s, '#d9cbb0', 0.24 * q.s);
      disc(g, q.x, q.y - 0.05 * q.s, 0.27 * q.s, k % 2 ? '#f08a5d' : '#4fb3bf', 0.22 * q.s);
      disc(g, q.x - 0.08 * q.s, q.y - 0.13 * q.s, 0.08 * q.s, 'rgba(255,255,255,0.6)');
    } else if (id === 'carnaval') {
      this.quad(g, [[x + 0.15, y + 0.2, z], [x + 0.85, y + 0.2, z], [x + 0.85, y + 0.35, z], [x + 0.15, y + 0.35, z]], 'rgba(255,255,255,0.28)', null);
    } else if (id === 'volcan') {
      g.globalAlpha = 0.55 + 0.35 * Math.sin(t * 3 + k);
      this.quad(g, [[x + 0.1, y + 0.5, z], [x + 0.45, y + 0.35, z], [x + 0.9, y + 0.6, z], [x + 0.5, y + 0.5, z]], '#ff6a1f', null);
      g.globalAlpha = 1;
    }
  }

  drawGoal(g, t) {
    const { x, y } = this.goal;
    const pulse = 0.5 + 0.5 * Math.sin(t * 5);
    this.quad(g, this.ring(x, y, GOAL + 0.12 + pulse * 0.12, 0.01), 'rgba(46,213,115,0.45)', null);
    this.quad(g, this.ring(x, y, GOAL, 0.01), '#0e5c33', null);
    this.quad(g, this.ring(x, y, GOAL * 0.78, 0.01), '#2ed573', null);
    this.quad(g, this.ring(x, y, GOAL * 0.5, 0.01), '#eafff1', null);
    const s = this.proj(x, y, 0);
    if (!this.balls.some((b) => b.state === 'home')) {
      g.font = `${Math.round(0.95 * s.s)}px system-ui`;
      g.textAlign = 'center';
      g.fillText('🏁', s.x, s.y + 0.3 * s.s);
    }
  }

  drawHole(g, o, t) {
    if (o.lava) {
      const wob = this.ring(o.x, o.y, o.r + 0.3, 0.01, 30).map(([x, y, z], i) => [o.x + (x - o.x) * (1 + 0.05 * Math.sin(t * 4 + i)), o.y + (y - o.y) * (1 + 0.05 * Math.sin(t * 4 + i)), z]);
      this.quad(g, wob, 'rgba(255,90,31,0.45)', null);
      this.quad(g, this.ring(o.x, o.y, o.r, 0.01, 30), '#e8391a', '#ffd23f');
      this.quad(g, this.ring(o.x, o.y, o.r * (0.72 + 0.05 * Math.sin(t * 5)), 0.01, 26), '#ff7a1a', null);
      this.quad(g, this.ring(o.x, o.y, o.r * 0.4, 0.01), '#ffd23f', null);
      for (let i = 0; i < 4; i++) {
        const u = (t * 0.8 + i * 0.27) % 1;
        const q = this.proj(o.x + Math.cos(i * 2.2) * o.r * 0.6, o.y + Math.sin(i * 2.2) * o.r * 0.6, u * 1.2);
        g.globalAlpha = 1 - u;
        disc(g, q.x, q.y, (0.14 - u * 0.08) * q.s, '#ffde59');
      }
      g.globalAlpha = 1;
      return;
    }
    this.quad(g, this.ring(o.x, o.y, o.r + 0.09, 0.01), 'rgba(0,0,0,0.35)', null);
    this.quad(g, this.ring(o.x, o.y, o.r, 0.01), '#0c0814', null);
    this.quad(g, this.ring(o.x, o.y + 0.1, o.r * 0.78, 0.01), '#221833', null);
  }

  drawCoin(g, c, t) {
    const q = this.proj(c.x, c.y, 0.3 + Math.sin(t * 3 + c.p) * 0.08);
    const s = this.proj(c.x, c.y);
    disc(g, s.x, s.y, 0.28 * s.s, 'rgba(0,0,0,0.28)', 0.16 * s.s);
    const f = Math.abs(Math.cos(t * 2.4 + c.p));
    g.fillStyle = c.owner.color;
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(q.x, q.y, (0.1 + 0.26 * f) * q.s, 0.36 * q.s, 0, 0, TAU);
    g.fill();
    g.stroke();
    if (f > 0.45) {
      g.fillStyle = INK;
      g.font = `900 ${Math.round(0.42 * q.s)}px system-ui`;
      g.textAlign = 'center';
      g.fillText('₧', q.x, q.y + 0.15 * q.s);
    }
  }

  /** En la presentación, unos puntitos enseñan el camino. */
  drawRoute(g, t) {
    let { x, y } = this.balls[0].start;
    for (let i = 0; i < 90; i++) {
      const n = this.guide(x, y, 0.5);
      if (Math.hypot(n.x - x, n.y - y) < 0.05) break;
      x = n.x;
      y = n.y;
      const q = this.proj(x, y, 0.02);
      const k = 0.5 + 0.5 * Math.sin(t * 8 - i * 0.5);
      disc(g, q.x, q.y, (0.06 + 0.07 * k) * q.s, `rgba(255,255,255,${0.45 + 0.5 * k})`);
    }
  }

  drawTree(g, tr, t, th, id) {
    const s = this.proj(tr.x, tr.y);
    const hit = Math.max(0, 1 - (t - (tr.bump || -9)) * 4);
    const u = s.s;
    disc(g, s.x + 0.1 * u, s.y + 0.08 * u, 0.55 * u, 'rgba(0,0,0,0.3)', 0.34 * u);
    if (id === 'carnaval') {
      const top = this.proj(tr.x, tr.y, 0.5 + hit * 0.15);
      g.fillStyle = '#d6336c';
      g.fillRect(s.x - 0.45 * u, top.y, 0.9 * u, s.y - top.y);
      disc(g, s.x, s.y, 0.45 * u, '#d6336c', 0.3 * u);
      g.strokeStyle = '#ffe45c';
      g.lineWidth = 3;
      g.beginPath();
      for (let i = 0; i <= 6; i++) g.lineTo(s.x + (-0.42 + i * 0.14) * u, i % 2 ? top.y + 0.3 * u : s.y + 0.2 * u);
      g.stroke();
      disc(g, top.x, top.y, 0.47 * u * (1 + hit * 0.2), '#ffe45c', 0.33 * u);
      disc(g, top.x, top.y, 0.38 * u, '#fffbe9', 0.26 * u);
      return;
    }
    g.fillStyle = '#5a3d26';
    const top = this.proj(tr.x + hit * 0.1, tr.y, 0.95);
    g.beginPath();
    g.moveTo(s.x - 0.36 * u, s.y + 0.1 * u);
    g.lineTo(top.x - 0.16 * u, top.y);
    g.lineTo(top.x + 0.16 * u, top.y);
    g.lineTo(s.x + 0.36 * u, s.y + 0.1 * u);
    g.fill();
    for (const [dx, dy, r, k] of [[-0.3, 0, 0.36, -0.15], [0.32, -0.02, 0.34, -0.1], [0, -0.22, 0.42, 0.05], [0.05, 0.02, 0.32, 0.16]]) disc(g, top.x + dx * u, top.y + dy * u, r * u, shade(hexOf(th.tree), k), r * u * 0.85);
  }

  drawLizard(g, l, t) {
    const at = (i) => l.tail[Math.min(l.tail.length - 1, i)] || l;
    const nx = -Math.sin(l.a);
    const ny = Math.cos(l.a);
    const wig = (i) => Math.sin(t * 22 - i * 0.35) * 0.1;
    g.lineCap = 'round';
    for (const [i, sd] of [[6, 1], [6, -1], [24, 1], [24, -1]]) {
      const p = at(i);
      const f = at(Math.max(0, i - 3));
      const r = at(i + 3);
      const an = Math.hypot(f.x - r.x, f.y - r.y) > 0.05 ? Math.atan2(f.y - r.y, f.x - r.x) : l.a;
      const a = this.proj(p.x, p.y, 0.1);
      const k = Math.sin(t * 24 + i + sd) * 0.12;
      const b = this.proj(p.x - Math.sin(an) * 0.5 * sd + Math.cos(an) * k, p.y + Math.cos(an) * 0.5 * sd + Math.sin(an) * k, 0);
      g.strokeStyle = '#4f7a26';
      g.lineWidth = 0.14 * a.s;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    for (let i = 60; i >= 0; i -= 3) {
      const p = at(i);
      const q = this.proj(p.x + nx * wig(i), p.y + ny * wig(i), 0.15);
      disc(g, q.x, q.y, (i < 27 ? 0.31 : 0.31 - (i - 27) * 0.0082) * q.s, i % 6 ? '#5f8f2f' : '#86b83f');
    }
    const hd = this.proj(l.x + Math.cos(l.a) * 0.35, l.y + Math.sin(l.a) * 0.35, 0.2);
    disc(g, hd.x, hd.y, 0.32 * hd.s, '#74a637', 0.28 * hd.s);
    for (const sd of [1, -1]) {
      const q = this.proj(l.x + Math.cos(l.a) * 0.42 + nx * 0.17 * sd, l.y + Math.sin(l.a) * 0.42 + ny * 0.17 * sd, 0.4);
      disc(g, q.x, q.y, 0.1 * q.s, '#fff');
      disc(g, q.x, q.y, 0.055 * q.s, INK);
    }
  }

  drawBall(g, b, t) {
    const k = b.state === 'fall' ? Math.max(0, 1 - b.t / 0.5) : 1;
    if (k <= 0) return;
    const s = this.proj(b.x, b.y);
    const q = this.proj(b.x, b.y, b.z + R * 0.8);
    const rad = R * q.s * k * (b.state === 'home' ? 0.85 : 1);
    if (b.state !== 'fall') disc(g, s.x + 0.06 * s.s, s.y + 0.05 * s.s, R * s.s * (1 / (1 + b.z * 0.5)), 'rgba(0,0,0,0.38)', R * s.s * 0.62 * (1 / (1 + b.z * 0.5)));
    const tint = ['#fff4d6', '#ffd9ec', '#d6f1ff'][b.ix % 3];
    const grad = g.createRadialGradient(q.x - rad * 0.35, q.y - rad * 0.45, rad * 0.1, q.x, q.y, rad);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.55, tint);
    grad.addColorStop(1, shade(tint, -0.45));
    g.fillStyle = grad;
    g.strokeStyle = INK;
    g.lineWidth = Math.max(2, rad * 0.12);
    g.beginPath();
    g.arc(q.x, q.y, rad, 0, TAU);
    g.fill();
    g.stroke();
    // Cara: mira adonde va y se asusta cerca de un agujero.
    const v = Math.hypot(b.vx, b.vy);
    const lx = v > 0.3 ? (b.vx / v) * rad * 0.3 : 0;
    const ly = v > 0.3 ? (b.vy / v) * rad * 0.22 : 0;
    const scared = b.state === 'fall' || b.fear > 0.35 || b.z > 0.3;
    for (const e of [-1, 1]) {
      disc(g, q.x + lx + e * rad * 0.34, q.y + ly - rad * 0.1, rad * (scared ? 0.27 : 0.2), '#fff');
      disc(g, q.x + lx * 1.25 + e * rad * 0.34, q.y + ly * 1.25 - rad * 0.1, rad * (scared ? 0.1 : 0.14), INK);
    }
    if (scared) disc(g, q.x + lx, q.y + ly + rad * 0.42, rad * 0.16, INK, rad * (0.2 + 0.05 * Math.sin(t * 30)));
    else {
      g.lineWidth = rad * 0.1;
      g.beginPath();
      g.arc(q.x + lx, q.y + ly + rad * 0.2, rad * 0.24, 0.3, Math.PI - 0.3);
      g.stroke();
    }
    if (b.state === 'wait' || b.state === 'cage') {
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(q.x, q.y, rad + 5 + Math.sin(t * 9) * 3, 0, TAU);
      g.stroke();
    }
  }

  drawWind(g, w, h, t) {
    const ev = this.event;
    if (ev?.kind !== 'alisio') return;
    const dx = Math.cos(ev.a);
    const dy = Math.sin(ev.a);
    g.strokeStyle = `rgba(255,255,255,${ev.on ? 0.75 : 0.3})`;
    g.lineWidth = 4;
    g.lineCap = 'round';
    this.deco.slice(0, ev.on ? 46 : 16).forEach((d) => {
      const u = (t * (ev.on ? 1.3 : 0.5) + d.c) % 1;
      const x = d.a * w + dx * (u - 0.5) * w * 0.5;
      const y = h * 0.15 + d.b * h * 0.8 + dy * (u - 0.5) * w * 0.5;
      g.globalAlpha = Math.sin(u * Math.PI);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + dx * 60, y + dy * 60);
      g.stroke();
    });
    g.globalAlpha = 1;
  }

  // Ficha de cada esquina: dueño, altura y monedas. También hace de marcador.
  drawChips(g, w, h, t) {
    const cw = clamp(w * 0.092, 84, 170);
    const ch = cw * 1.42;
    const swap = this.event?.kind === 'cambio' && this.event.warn > 0;
    for (let c = 0; c < 4; c++) {
      const [sx, sy] = CORNERS[c];
      const { p, sign } = this.own[c];
      const crazy = c === this.crazy;
      const wob = crazy || swap ? Math.sin(t * 30 + c) * 4 : 0;
      const x = (sx < 0 ? 12 : w - 12 - cw) + wob;
      const y = sy < 0 ? h * 0.15 : h - 14 - ch;
      const px = sx < 0 ? -0.55 : W + 0.55;
      const py = sy < 0 ? -0.3 : H + 0.45;
      const post = this.proj(px, py, this.surf(clamp(px, 0, W), clamp(py, 0, H)), true);
      g.strokeStyle = p.color;
      g.lineWidth = 5;
      if (sign < 0) g.setLineDash([10, 8]);
      g.beginPath();
      g.moveTo(sx < 0 ? x + cw : x, y + ch * 0.55);
      g.lineTo(post.x - sx * -0.6 * post.s, post.y);
      g.stroke();
      g.fillStyle = 'rgba(18,15,38,0.88)';
      roundRect(g, x, y, cw, ch, 16);
      g.fill();
      g.lineWidth = 5;
      g.stroke();
      g.setLineDash([]);
      // Nombre.
      g.save();
      roundRect(g, x + 2, y + 2, cw - 4, ch * 0.22, 13);
      g.fillStyle = p.color;
      g.fill();
      g.fillStyle = INK;
      g.textAlign = 'center';
      g.font = `900 ${Math.round(cw * 0.155)}px system-ui`;
      g.fillText(p.name, x + cw / 2, y + ch * 0.155, cw - 14);
      g.restore();
      // Medidor de altura.
      const bx = x + cw * 0.2;
      const by = y + ch * 0.29;
      const bw = cw * 0.2;
      const bh = ch * 0.64;
      const hgt = clamp(this.corner[c], -1, 1);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      roundRect(g, bx, by, bw, bh, bw / 2);
      g.fill();
      const mid = by + bh / 2;
      const ky = mid - (hgt * (bh - bw)) / 2;
      g.fillStyle = shade(p.color, -0.25);
      g.fillRect(bx + bw * 0.28, Math.min(mid, ky), bw * 0.44, Math.abs(ky - mid));
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillRect(bx - 4, mid - 1.5, bw + 8, 3);
      disc(g, bx + bw / 2, ky, bw * 0.62, crazy ? '#ff4fa3' : p.color);
      // Flecha grande y monedas.
      const ax = x + cw * 0.7;
      const ay = y + ch * 0.45;
      if (crazy || swap) {
        g.font = `${Math.round(cw * 0.34)}px system-ui`;
        g.textAlign = 'center';
        g.fillText(crazy ? '🤪' : '🔄', ax, ay + cw * 0.13);
      } else if (Math.abs(hgt) > 0.12) this.arrow(g, ax, ay, cw * (0.1 + 0.08 * Math.abs(hgt)), hgt > 0, '#fff');
      else {
        g.fillStyle = 'rgba(255,255,255,0.4)';
        g.fillRect(ax - cw * 0.12, ay - 3, cw * 0.24, 6);
      }
      if (sign < 0) {
        g.textAlign = 'center';
        g.fillStyle = '#fff';
        g.font = `800 ${Math.round(cw * 0.115)}px system-ui`;
        g.fillText('AL', ax, y + ch * 0.77);
        g.fillText('REVÉS', ax, y + ch * 0.86);
      } else {
        disc(g, x + cw * 0.58, y + ch * 0.82, cw * 0.085, p.color);
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.stroke();
        g.textAlign = 'left';
        g.fillStyle = '#fff';
        g.font = `900 ${Math.round(cw * 0.22)}px system-ui`;
        g.fillText(String(p.coins), x + cw * 0.71, y + ch * 0.87);
      }
    }
  }

  drawHud(g, w, h, t) {
    if (!this.level) return;
    const bar = h * 0.115;
    const grad = g.createLinearGradient(0, 0, 0, bar * 1.25);
    grad.addColorStop(0, 'rgba(10,8,22,0.85)');
    grad.addColorStop(1, 'rgba(10,8,22,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, bar * 1.25);
    // Niveles jugados.
    label(g, this.level.name, 18, h * 0.045, h * 0.03, '#ffc312', 'left', 900);
    LEVELS.forEach((_, i) => {
      const r = this.results[i];
      const x = 18 + h * 0.016 + i * h * 0.042;
      const now = i === this.levelIx && !r;
      disc(g, x, h * 0.082, h * 0.016, r ? (r.won ? '#2ed573' : '#ff4757') : now ? '#fff' : 'rgba(255,255,255,0.22)');
      g.fillStyle = INK;
      g.font = `900 ${Math.round(h * 0.022)}px system-ui`;
      g.textAlign = 'center';
      g.fillText(r ? (r.won ? '✓' : '✗') : String(i + 1), x, h * 0.09);
    });
    label(g, `hacen falta ${NEED}`, 18 + h * 0.27, h * 0.09, h * 0.021, '#fff', 'left', 700);
    // Vidas y brincos del equipo.
    const size = h * 0.034;
    g.font = `${Math.round(size)}px system-ui`;
    g.textAlign = 'right';
    g.fillStyle = '#fff';
    for (let i = 0; i < this.level.lives; i++) {
      g.globalAlpha = i < this.lives ? 1 : 0.25;
      g.fillText(i < this.lives ? '❤️' : '🖤', w - 16 - i * size * 1.25, h * 0.048);
    }
    g.globalAlpha = 1;
    label(g, `BRINCOS ${'●'.repeat(Math.max(0, this.hops))}${'○'.repeat(HOPS - Math.max(0, this.hops))}`, w - 18, h * 0.094, h * 0.026, this.hops ? '#7bdff2' : '#8d8aa8', 'right', 900);
    // Reloj.
    const left = Math.max(0, this.clock);
    const hurry = this.phase === 'play' && left < 10;
    label(g, String(Math.ceil(left)), w / 2, h * 0.095, h * (hurry ? 0.1 + 0.012 * Math.sin(t * 12) : 0.085), hurry ? '#ff4757' : '#fff');
    // Aviso de la incidencia en curso.
    const ev = this.event;
    if (ev && this.phase === 'play' && !(ev.kind === 'lagarto' && ev.on)) {
      const text = ev.kind === 'cambio' && ev.warn > 0 ? `${EVENTS.cambio.icon} ${ev.text} ${Math.ceil(ev.warn)}` : `${EVENTS[ev.kind].icon} ${ev.text}`;
      const y = h * 0.152;
      const s = h * 0.034;
      g.font = `900 ${Math.round(s)}px system-ui`;
      const tw = g.measureText(text).width + 40;
      g.fillStyle = Math.sin(t * 14) > 0 || ev.on ? '#ff4757' : '#c81d4a';
      roundRect(g, w / 2 - tw / 2, y - s * 0.95, tw, s * 1.4, 12);
      g.fill();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.fillText(text, w / 2, y + s * 0.1);
    }
    if (this.phase === 'intro' && this.levelIx < 2) this.drawHowTo(g, w, h);
    if (this.banner) {
      g.fillStyle = 'rgba(10,8,22,0.55)';
      g.fillRect(0, h * 0.29, w, h * 0.2);
    }
    drawBanner(g, w, h, this.banner);
    if (this.phase === 'play' && !this.popups.length && left > 4 && left < this.level.time - 4 && Math.floor(t / 4) % 4 === 0 && this.balls.some((b) => b.state === 'roll' && Math.hypot(b.vx, b.vy) > 3.4)) {
      label(g, CHEER[Math.floor(t / 16) % CHEER.length], w / 2, h * 0.985, h * 0.03, '#fff');
    }
  }

  drawHowTo(g, w, h) {
    const twin = this.players.some((p) => p.twin >= 0);
    const lines = [
      'Levanta la punta del móvil y TU ESQUINA SUBE · bájala y BAJA',
      twin ? 'Quien no tiene a nadie enfrente mueve dos: una sube y la otra baja' : 'La bola rueda cuesta abajo · Cada cual recoge las monedas de su color',
      `BRINCO: salta los agujeros · hay ${HOPS} para todo el equipo`,
    ];
    const s = h * 0.028;
    g.font = `800 ${Math.round(s)}px system-ui`;
    const tw = Math.min(w * 0.72, Math.max(...lines.map((l) => g.measureText(l).width)) + 50);
    g.fillStyle = 'rgba(18,15,38,0.9)';
    roundRect(g, w / 2 - tw / 2, h * 0.8, tw, s * 5.1, 16);
    g.fill();
    g.strokeStyle = '#c056ff';
    g.lineWidth = 4;
    g.stroke();
    g.textAlign = 'center';
    lines.forEach((l, i) => {
      g.fillStyle = ['#fff', '#ffe45c', '#7bdff2'][i];
      g.fillText(l, w / 2, h * 0.8 + s * (1.45 + i * 1.45), tw - 30);
    });
  }

  // Resultado del equipo: niveles arriba, una ficha con medallas por persona.
  drawResults(g, w, h, t) {
    const win = this.teamWin;
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, win ? '#1c5a4a' : '#4a1d3a');
    bg.addColorStop(1, '#0e0b1f');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    if (win) {
      for (const d of this.deco) {
        g.fillStyle = this.players[Math.floor(d.c * this.players.length)].color;
        g.fillRect(d.a * w + Math.sin(t * 2 + d.b * 9) * 16, (d.b * h + t * (50 + d.c * 70)) % h, 9, 6);
      }
    }
    const n = this.cleared;
    const title = n === LEVELS.length ? '¡LEYENDAS DEL TABLERO!' : win ? '¡FUERTE EQUIPO!' : n === NEED - 1 ? '¡POR UN PELO, CHACHO!' : '¡QUÉ TENDERETE DE EQUIPO!';
    label(g, title, w / 2, h * 0.115, h * 0.078, win ? '#ffc312' : '#ff8a9a');
    label(g, `${n} de ${LEVELS.length} niveles · ${win ? 'ganan todos juntos' : `hacían falta ${NEED}: pierden todos juntos`}`, w / 2, h * 0.17, h * 0.032, '#fff', 'center', 800);
    // Niveles.
    const lw = Math.min(w * 0.145, h * 0.27);
    LEVELS.forEach((l, i) => {
      const r = this.results[i];
      const x = w / 2 + (i - (LEVELS.length - 1) / 2) * (lw + 10);
      const y = h * 0.205;
      g.fillStyle = r?.won ? 'rgba(46,213,115,0.22)' : 'rgba(255,71,87,0.2)';
      roundRect(g, x - lw / 2, y, lw, h * 0.115, 12);
      g.fill();
      g.strokeStyle = r?.won ? '#2ed573' : '#ff4757';
      g.lineWidth = 3;
      g.stroke();
      g.textAlign = 'center';
      g.font = `900 ${Math.round(h * 0.042)}px system-ui`;
      g.fillStyle = r?.won ? '#2ed573' : '#ff4757';
      g.fillText(r?.won ? '✓' : '✗', x, y + h * 0.047);
      g.fillStyle = '#fff';
      g.font = `800 ${Math.round(h * 0.0185)}px system-ui`;
      g.fillText(l.name, x, y + h * 0.077, lw - 12);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.font = `700 ${Math.round(h * 0.019)}px system-ui`;
      g.fillText(r?.won ? `en ${Math.round(r.time)} s` : 'perdido', x, y + h * 0.102);
    });
    // Fichas personales.
    const k = this.players.length;
    const cw = Math.min(w * 0.225, h * 0.42);
    const ch = h * 0.5;
    this.players.forEach((p, i) => {
      const x = w / 2 + (i - (k - 1) / 2) * (cw + w * 0.012) - cw / 2;
      const y = h * 0.355;
      g.fillStyle = 'rgba(18,15,38,0.92)';
      roundRect(g, x, y, cw, ch, 18);
      g.fill();
      g.strokeStyle = p.color;
      g.lineWidth = 5;
      g.stroke();
      g.fillStyle = p.color;
      roundRect(g, x + 2, y + 2, cw - 4, h * 0.052, 15);
      g.fill();
      g.fillStyle = INK;
      g.textAlign = 'center';
      g.font = `900 ${Math.round(h * 0.032)}px system-ui`;
      g.fillText(p.name, x + cw / 2, y + h * 0.038, cw - 20);
      const cx = x + cw / 2;
      const medals = p.medals.slice(0, 2);
      medals.forEach((m, j) => {
        const one = medals.length === 1;
        const my = y + h * (one ? 0.155 : 0.12 + j * 0.125);
        g.font = `${Math.round(h * (one ? 0.08 : 0.05))}px system-ui`;
        g.fillText(m.icon, cx, my);
        g.font = `900 ${Math.round(h * 0.026)}px system-ui`;
        g.fillStyle = '#ffc312';
        g.fillText(m.name, cx, my + h * (one ? 0.05 : 0.034), cw - 18);
        g.font = `700 ${Math.round(h * 0.02)}px system-ui`;
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.fillText(m.text(p, this), cx, my + h * (one ? 0.08 : 0.059), cw - 18);
      });
      const rows = [['Trabajo bueno', `${this.helpPct(p)} %`], ['Perras', p.coins], ['Bolas al hoyo', p.lost], ['Brincos gastados', p.hops]];
      rows.forEach(([a, b], j) => {
        const ry = y + h * (0.355 + j * 0.036);
        g.fillStyle = j % 2 ? 'transparent' : 'rgba(255,255,255,0.07)';
        g.fillRect(x + 8, ry - h * 0.025, cw - 16, h * 0.036);
        g.textAlign = 'left';
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.font = `700 ${Math.round(h * 0.021)}px system-ui`;
        g.fillText(a, x + 18, ry, cw * 0.66);
        g.textAlign = 'right';
        g.fillStyle = '#fff';
        g.font = `900 ${Math.round(h * 0.024)}px system-ui`;
        g.fillText(String(b), x + cw - 18, ry);
      });
    });
    g.textAlign = 'center';
    g.font = `700 ${Math.round(h * 0.024)}px system-ui`;
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillText('El anfitrión elige en su móvil: 🔁 Revancha o 🏠 Menú   ·   (teclado: Enter / Esc)', w / 2, h * 0.93);
  }
}

const hexOf = (c) => (c[0] === '#' ? c : '#888888');
