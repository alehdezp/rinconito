// Mando de PESCA REVUELTA: golpe de muñeca para lanzar, inclinar para mover el
// anzuelo, tirón para clavar y círculos (en el aire o con el dedo) para recoger.
//
// Los gestos se calculan aquí y a la pantalla solo le llegan números pequeños:
// ejes {x, y, c} (c = ritmo del carrete, 0..1.5) y botones cast / tug / junk.
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Vueltas por segundo → ritmo del carrete. Generoso con los que giran despacio. */
export const crankFromRevs = (revs) => (revs < 0.4 ? 0 : clamp(0.25 + revs * 0.42, 0, 1.5));

// ------------------------------------------------------- detector de manivela
//
// Al remover el móvil en círculos hay algún vector que da vueltas visto desde el
// propio móvil: la aceleración si solo se traslada, la vertical si se gira, o la
// velocidad angular si baila la muñeca. A cada uno le medimos lo mismo:
//   recorrido / tamaño             → velocidad de giro
//   área barrida / área de un círculo → redondez (1 círculo, 0 vaivén)
// Un vaivén gasta recorrido pero no barre área, así que agitar no cuenta. No
// importan el sentido, el plano ni el agarre.
class Channel {
  constructor(lo, hi) {
    this.lo = lo; // tamaño del gesto por debajo del cual es ruido…
    this.hi = hi; // …y a partir del cual es un giro sin dudas
    this.v = null;
    this.mean = null;
    this.prev = [0, 0, 0];
    this.area = [0, 0, 0];
    this.areaMax = 0;
    this.path = 0;
    this.size = 0;
    this.env = 0;
  }

  push(x, y, z, dt) {
    const raw = [x, y, z];
    if (!this.v) {
      this.v = [...raw];
      this.mean = [...raw];
    }
    const kf = 1 - Math.exp(-dt / 0.05);
    const km = 1 - Math.exp(-dt / 1);
    const cur = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      this.v[i] += (raw[i] - this.v[i]) * kf;
      this.mean[i] += (raw[i] - this.mean[i]) * km;
      cur[i] = this.v[i] - this.mean[i];
    }
    const p = this.prev;
    let n = Math.hypot(...cur);
    this.env += (n - this.env) * (1 - Math.exp(-dt / (n > this.env ? 0.06 : 0.14)));
    // Tope de tamaño: un golpe (el propio tirón) no debe tapar los círculos que vienen detrás.
    const cap = this.hi * 2;
    if (n > cap) {
      for (let i = 0; i < 3; i++) cur[i] *= cap / n;
      n = cap;
    }
    const step = Math.hypot(cur[0] - p[0], cur[1] - p[1], cur[2] - p[2]);
    const keep = Math.exp(-dt / 0.6);
    const long = Math.exp(-dt / 2); // memoria larga: el azar también barre área, pero sin sentido fijo
    const cross = [p[1] * cur[2] - p[2] * cur[1], p[2] * cur[0] - p[0] * cur[2], p[0] * cur[1] - p[1] * cur[0]];
    for (let i = 0; i < 3; i++) this.area[i] = this.area[i] * long + cross[i];
    this.areaMax = this.areaMax * long + n * step;
    this.path = this.path * keep + step;
    this.size = this.size * keep + n * dt;
    this.prev = cur;
  }

  /** Vueltas por segundo (0 si no son círculos). `on`: ya venía girando, somos menos estrictos. */
  revs(on) {
    if (this.size < 1e-6 || this.areaMax < 1e-9) return 0;
    const round = Math.hypot(...this.area) / this.areaMax;
    const speed = this.path / this.size / TAU;
    return Math.min(3.5, speed) * smooth(on ? 0.36 : 0.47, on ? 0.56 : 0.66, round) * smooth(this.lo, this.hi, this.env);
  }
}

export class CrankDetector {
  constructor() {
    this.reset();
  }

  reset() {
    this.acc = new Channel(0.7, 1.5); // m/s²
    this.up = new Channel(0.12, 0.26); // vector unitario
    this.gyro = new Channel(45, 90); // °/s
    this.turned = [0, 0, 0];
    this.g = null;
    this.out = 0;
  }

  /** s = { rot:[°/s ×3]|null, acc:[m/s² ×3]|null, accG:[…]|null, up:{x,y,z}|null } */
  push(s, dt) {
    dt = clamp(dt, 0.002, 0.06);
    let acc = s.acc;
    if (!acc && s.accG) {
      // Sin acelerómetro lineal: le quitamos la gravedad a ojo.
      if (!this.g) this.g = [...s.accG];
      const k = 1 - Math.exp(-dt / 0.8);
      for (let i = 0; i < 3; i++) this.g[i] += (s.accG[i] - this.g[i]) * k;
      acc = s.accG.map((v, i) => v - this.g[i]);
    }
    let best = 0;
    const on = this.out > 0.4;
    if (acc) {
      this.acc.push(...acc, dt);
      best = Math.max(best, this.acc.revs(on));
    }
    if (s.up) {
      this.up.push(s.up.x, s.up.y, s.up.z, dt);
      best = Math.max(best, this.up.revs(on));
    }
    if (s.rot) {
      this.gyro.push(...s.rot, dt);
      best = Math.max(best, this.gyro.revs(on));
      // Girar siempre hacia el mismo lado sobre un eje vertical no mueve ninguno
      // de los vectores de arriba: ahí cuenta el ángulo neto acumulado.
      const keep = Math.exp(-dt / 1.1);
      for (let i = 0; i < 3; i++) this.turned[i] = this.turned[i] * keep + s.rot[i] * dt;
      const net = Math.hypot(...this.turned);
      const now = Math.hypot(...s.rot);
      if (now > 90) best = Math.max(best, Math.min(3.5, net / 1.1 / 360) * smooth(200, 300, net));
    }
    this.out += (best - this.out) * (1 - Math.exp(-dt / (best > this.out ? 0.1 : 0.07)));
    return this.out;
  }
}

// ------------------------------------------------- golpe de muñeca y tirones
export class FlickDetector {
  constructor() {
    this.arm();
  }

  /** Antes de otro gesto hay que parar la mano: así recoger no lanza solo. */
  arm() {
    this.quiet = 0;
    this.ready = false;
    this.t = null;
    this.rot = 0;
    this.acc = 0;
  }

  /** Devuelve la fuerza 0..1 cuando termina un golpe, o null. */
  push(rot, acc, dt, gain = 1) {
    if (!this.ready) {
      this.quiet = rot < 130 && acc < 4 ? this.quiet + dt : 0;
      if (this.quiet > 0.18) this.ready = true;
      return null;
    }
    if (this.t == null) {
      if (rot < 210 && acc < 9) return null;
      this.t = 0;
    }
    this.t += dt;
    this.rot = Math.max(this.rot, rot);
    this.acc = Math.max(this.acc, acc);
    if (this.t < 0.2) return null;
    const byRot = (this.rot - 80) / 560;
    const byAcc = (this.acc - 3) / 26;
    const p = (this.rot ? byRot * 0.6 + byAcc * 0.4 : byAcc) * gain;
    this.arm();
    return clamp(p, 0.05, 1);
  }
}

/** Tirón: importa sobre todo lo vertical, pero vale cualquier sacudida seca. */
export function isTug(rot, acc, up, strict) {
  const n = acc ? Math.hypot(...acc) : 0;
  const vert = acc && up ? Math.abs(acc[0] * up.x + acc[1] * up.y + acc[2] * up.z) : n;
  const score = (vert * 0.7 + n * 0.3) / 7 + rot / 520;
  return score > (strict ? 1.9 : 1);
}

// ------------------------------------------------------------------- dibujo
const CSS = `
.pesca{--st:#2f7fb5;gap:10px!important;padding:12px!important;background:radial-gradient(100% 70% at 50% 45%,color-mix(in srgb,var(--st) 55%,transparent),transparent);transition:background .1s}
.pesca .pz-head{display:flex;flex-direction:column;align-items:center;gap:2px;min-height:104px;justify-content:center}
.pesca .pz-title{font-size:clamp(28px,calc(12 * var(--w)),54px);line-height:1;font-weight:900;margin:0;text-shadow:0 4px 0 rgba(0,0,0,.35)}
.pesca .pz-sub{font-size:20px;font-weight:800;margin:0;opacity:.95;max-width:340px}
.pesca .pz-zone{position:relative;width:min(calc(88 * var(--w)),calc(48 * var(--h)));aspect-ratio:1;touch-action:none;flex:none}
.pesca .pz-ring{position:absolute;inset:0;border-radius:50%;background:conic-gradient(var(--tc,#2ed573) calc(var(--t,0)*360deg),#0d2436 0)}
.pesca .pz-reel{position:absolute;inset:16px;border-radius:50%;background:radial-gradient(circle,#0c2233 0 24%,transparent 25%),repeating-conic-gradient(#3f6c87 0 12deg,#2b5169 12deg 45deg);border:6px solid #0c2233;box-shadow:inset 0 0 0 6px color-mix(in srgb,var(--pc) 80%,#000)}
.pesca .pz-knob{position:absolute;left:50%;top:9%;width:21%;height:21%;margin-left:-10.5%;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff9,transparent 45%),var(--pc);box-shadow:0 5px 0 rgba(0,0,0,.4)}
.pesca .pz-icon{position:absolute;inset:0;display:grid;place-items:center;font-size:min(calc(17 * var(--w)),calc(9 * var(--h)));line-height:1;pointer-events:none}
.pesca .pz-arrow{position:absolute;inset:0;display:none;place-items:center;font-size:min(calc(48 * var(--w)),calc(25 * var(--h)));line-height:1;font-weight:900;color:#fff;-webkit-text-stroke:4px #0c2233;pointer-events:none;animation:pz-up .55s infinite ease-out}
.pesca .pz-dot{position:absolute;left:50%;top:50%;width:26%;height:26%;margin:-13% 0 0 -13%;border-radius:50%;display:none;place-items:center;font-size:min(calc(10 * var(--w)),calc(5 * var(--h)));background:var(--pc);box-shadow:0 0 0 5px #0c2233,0 0 24px var(--pc)}
.pesca[data-s=cast] .pz-arrow,.pesca[data-s=bite] .pz-arrow{display:grid}
.pesca[data-s=cast] .pz-knob,.pesca[data-s=cast] .pz-icon,.pesca[data-s=bite] .pz-knob,.pesca[data-s=bite] .pz-icon,.pesca[data-s=fish] .pz-knob,.pesca[data-s=fish] .pz-icon{display:none}
.pesca[data-s=fish] .pz-dot{display:grid}
.pesca[data-s=cast]{--st:#1f8fb8}
.pesca[data-s=reel]{--st:#16a35a}
.pesca[data-s=stop]{--st:#ff1f3d}
.pesca[data-s=grab]{--st:#a63bff}
.pesca[data-s=tangle]{--st:#c056ff}
.pesca[data-s=lost],.pesca[data-s=stun]{--st:#5a5570}
.pesca[data-s=bite]{background:#ffc312;color:#120f26;animation:pz-flash .16s infinite alternate}
.pesca[data-s=bite] .pz-title{text-shadow:none}
.pesca[data-s=bite] .hint,.pesca[data-s=bite] .pz-pts{color:#120f26}
.pesca[data-s=stop]{background:#d3122e}
.pesca[data-s=stop] .pz-zone{animation:pz-shake .09s infinite}
.pesca .pz-junk{width:min(calc(84 * var(--w)),380px);min-height:64px;flex:none;font-size:20px;background:linear-gradient(180deg,#ffd166,#f59f00);color:#2b1700}
.pesca .pz-junk.no{filter:grayscale(1) brightness(.6)}
.pesca .hint{margin:0 auto 4px}
.pesca .pz-pts{font-weight:900;font-size:17px;color:var(--muted)}
@keyframes pz-up{from{transform:translateY(12%);opacity:.55}to{transform:translateY(-10%);opacity:1}}
@keyframes pz-flash{to{background:#fff}}
@keyframes pz-shake{50%{transform:translate(4px,-3px)}}
@media (orientation:landscape){
.pesca{display:grid!important;grid-template-columns:auto 1fr;grid-template-rows:1fr auto auto auto;column-gap:24px!important;row-gap:8px!important}
.pesca .pz-zone{grid-row:1/5;width:min(calc(72 * var(--h)),calc(44 * var(--w)))}
.pesca .pz-title{font-size:min(calc(6.4 * var(--w)),48px)}
.pesca .pz-icon{font-size:calc(17 * var(--h))}.pesca .pz-arrow{font-size:calc(44 * var(--h))}.pesca .pz-dot{font-size:calc(9 * var(--h))}
.pesca .pz-junk{justify-self:center;width:min(calc(44 * var(--w)),380px);min-height:52px}
}`;

// [título, con sensor, con el dedo, icono]
const TEXTS = {
  wait: ['¡PREPÁRATE!', '1 Lanza · 2 Tirón · 3 Gira', '1 Lanza · 2 Toca · 3 Gira', '🎣'],
  cast: ['¡LANZA!', 'Golpe seco de muñeca', 'Desliza hacia arriba, ¡rápido!', ''],
  fly: ['¡ALLÁ VA!', '', '', '🪝'],
  fish: ['¡BUSCA!', 'Inclina: lleva el anzuelo a un pez', 'Arrastra el anzuelo hasta un pez', ''],
  nib: ['QUIETO…', 'Está picoteando', 'Está picoteando', '👀'],
  bite: ['¡¡TIRA!!', '¡Tirón hacia arriba!', '¡Toca o desliza arriba!', ''],
  reel: ['¡GIRA, GIRA!', 'Círculos con el móvil, como un carrete', 'Círculos con el dedo', '🐟'],
  stop: ['¡QUIETO!', 'No gires, ¡que se parte!', 'Suelta el dedo, ¡que se parte!', '🛑'],
  grab: ['¡DALE FUERTE!', '¡Se agarró a la piedra!', '¡Se agarró a la piedra!', '🐙'],
  tangle: ['¡ENREDO!', '¡Gira más rápido!', '¡Gira más rápido!', '🧶'],
  stun: ['¡CHOLAZO!', 'Ves las estrellas…', 'Ves las estrellas…', '💫'],
  lost: ['¡NOOO!', '', '', '💨'],
  end: ['¡SE ACABÓ!', '', '', '🏁'],
};

export default function pesca(api) {
  const { h } = api;
  const title = h('h2', { class: 'pz-title' });
  const sub = h('p', { class: 'pz-sub' });
  const ring = h('div', { class: 'pz-ring' });
  const reel = h('div', { class: 'pz-reel' }, h('div', { class: 'pz-knob' }));
  const icon = h('div', { class: 'pz-icon' });
  const dot = h('div', { class: 'pz-dot' }, '🪝');
  const zone = h('div', { class: 'pz-zone' }, ring, reel, icon, dot, h('div', { class: 'pz-arrow' }, '⬆'));
  const pts = h('div', { class: 'pz-pts' });
  const junk = api.pressButton(h('button', { class: 'pad pz-junk no' }, h('span', { class: 'lbl' }, 'Sin trastos')), { onDown: () => api.emitBtn('junk') });
  const grip = h('p', { class: 'hint' });
  const el = h('section', { class: 'pesca', 'data-s': 'wait' }, h('style', {}, CSS), h('div', { class: 'pz-head' }, title, sub, pts), zone, junk, h('div', {}, grip, api.tools()));

  let state = 'wait';
  let data = {};
  let shown = '';
  let revs = 0; // sensor
  let last = 0;
  let calibAt = 0;
  let tugAt = 0;
  let angle = 0;
  const crank = new CrankDetector();
  const flick = new FlickDetector();
  const gain = [1, 1.45, 0.7][Number(localStorage.getItem('rinconito.arm')) % 3 || 0]; // el brazo elegido en Bolas Locas

  function setState(s) {
    if (s === state) return;
    state = s;
    el.dataset.s = s;
    if (s === 'cast') flick.arm();
    // Tras el lanzamiento la mano acaba en cualquier postura: esa es el reposo.
    if (s === 'fish') calibAt = performance.now() + 120;
    if (s === 'bite') api.buzz([60, 30, 60]);
    if (s !== 'fish') joy = { x: 0, y: 0 };
  }

  function draw() {
    const sensor = api.usingMotion();
    const t = TEXTS[state] || TEXTS.wait;
    const key = [state, sensor, data.n, data.v, data.p, data.j, data.jn, data.tg, data.why].join('|');
    if (key === shown) return;
    shown = key;
    title.textContent = state === 'bite' && data.v ? '¡¡ROBA!!' : state === 'lost' && data.why ? data.why : t[0];
    let line = sensor ? t[1] : t[2];
    if (state === 'reel' && data.n) line = `${data.n} · ${sensor ? 'círculos con el móvil' : 'círculos con el dedo'}`;
    if (state === 'bite' && data.v) line = `¡Quítaselo a ${data.v}!`;
    if (state === 'tangle' && data.v) line = `¡Gira más que ${data.v}!`;
    sub.textContent = line;
    icon.textContent = t[3];
    pts.textContent = data.p == null ? '' : `${Number(data.p) || 0} puntos`;
    const n = Number(data.j) || 0;
    junk.classList.toggle('no', !n);
    junk.firstChild.textContent = n ? `${data.jn || '🩴'} ×${n} ¡A ${String(data.tg || 'un rival').toUpperCase()}!` : 'Sin trastos: pesca una chola';
    grip.textContent = sensor ? '✊ ¡Agarra bien el móvil, que no salga volando!' : '';
  }

  // --- Sensores
  function onMotion(e) {
    const now = performance.now();
    const dt = last ? (now - last) / 1000 : 0.016;
    last = now;
    if (!api.usingMotion()) {
      revs = 0;
      return;
    }
    const vec = (o, a, b, c) => (o && o[a] != null && o[b] != null && o[c] != null ? [o[a], o[b], o[c]] : null);
    const rot = vec(e.rotationRate, 'beta', 'gamma', 'alpha'); // ejes x, y, z
    const acc = vec(e.acceleration, 'x', 'y', 'z');
    const accG = vec(e.accelerationIncludingGravity, 'x', 'y', 'z');
    revs = crank.push({ rot, acc, accG, up: api.motion.up }, dt);
    const rn = rot ? Math.hypot(...rot) : 0;
    const lin = acc || (accG && crank.g ? accG.map((v, i) => v - crank.g[i]) : null);
    const an = lin ? Math.hypot(...lin) : 0;
    if (state === 'cast') {
      const p = flick.push(rn, an, dt, gain);
      if (p != null) cast(p);
    } else if (state === 'bite' || state === 'fish' || state === 'nib') {
      if (now - tugAt > 500 && calibAt === 0 && isTug(rn, lin, api.motion.up, state !== 'bite')) tug();
    }
  }
  window.addEventListener('devicemotion', onMotion);

  function cast(p) {
    api.buzz([20, 30, 60]);
    api.emitBtn('cast', { p: Math.round(p * 100) / 100 });
  }
  function tug() {
    tugAt = performance.now();
    api.buzz(40);
    api.emitBtn('tug');
  }

  // --- Dedo: la misma zona sirve de látigo, palanca, tirón y carrete.
  let finger = null;
  let joy = { x: 0, y: 0 };
  let spin = 0; // vueltas/s, con signo
  let spinAt = 0;
  const polar = (e) => {
    const r = zone.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2, R: r.width / 2 };
  };
  function onDown(e) {
    e.preventDefault();
    if (finger) return;
    zone.setPointerCapture(e.pointerId);
    const q = polar(e);
    finger = { id: e.pointerId, ...q, a: Math.atan2(q.y, q.x), y0: q.y, t0: performance.now(), trail: [], state };
    if (state === 'bite') tug();
    else if (state === 'fish' && !api.usingMotion()) steer(q);
  }
  function steer(q) {
    const m = Math.max(1, Math.hypot(q.x, q.y) / (q.R * 0.7));
    joy = { x: q.x / (q.R * 0.7) / m, y: q.y / (q.R * 0.7) / m };
  }
  function onMove(e) {
    if (!finger || e.pointerId !== finger.id) return;
    const q = polar(e);
    const now = performance.now();
    finger.trail.push({ y: q.y, t: now });
    while (finger.trail.length && now - finger.trail[0].t > 160) finger.trail.shift();
    const rise = finger.trail[0].y - q.y;
    if (state === 'bite') {
      if (rise > q.R * 0.2 && now - tugAt > 300) tug();
    } else if (state === 'fish') {
      if (!api.usingMotion()) steer(q);
      // Un latigazo hacia arriba también vale como tirón.
      if (rise > q.R * 0.8 && now - tugAt > 500) tug();
    }
    const a = Math.atan2(q.y, q.x);
    let d = a - finger.a;
    if (d > Math.PI) d -= TAU;
    else if (d < -Math.PI) d += TAU;
    finger.a = a;
    if (Math.hypot(q.x, q.y) > q.R * 0.12 && Math.abs(d) < 1.6) {
      const dt = clamp((now - (spinAt || now - 16)) / 1000, 0.004, 0.1);
      spin += (d / TAU / dt - spin) * (1 - Math.exp(-dt / 0.12));
    }
    spinAt = now;
  }
  function onUp(e) {
    if (!finger || e.pointerId !== finger.id) return;
    const q = polar(e);
    const f = finger;
    finger = null;
    joy = { x: 0, y: 0 };
    if (state !== 'cast' || f.state !== 'cast') return;
    // Fuerza: mitad distancia, mitad velocidad del dedo.
    const rise = (f.y0 - q.y) / (q.R * 2);
    if (rise < 0.08) return;
    const speed = rise / Math.max(0.06, (performance.now() - f.t0) / 1000);
    cast(clamp(rise * 0.6 + speed * 0.16, 0.08, 1));
  }
  zone.addEventListener('pointerdown', onDown);
  zone.addEventListener('pointermove', onMove);
  zone.addEventListener('pointerup', onUp);
  zone.addEventListener('pointercancel', onUp);

  draw();
  return {
    el,
    tick() {
      const now = performance.now();
      if (calibAt && now > calibAt) {
        calibAt = 0;
        if (api.usingMotion()) api.motion.calibrateTilt();
      }
      if (now - spinAt > 90) spin *= 0.8;
      const c = crankFromRevs(Math.max(api.usingMotion() ? revs : 0, Math.abs(spin)));
      let v = { x: 0, y: 0 };
      if (state === 'fish' && !calibAt) v = api.usingMotion() ? api.tilt() : joy;
      api.emitAxis({ x: Math.round(v.x * 100) / 100, y: Math.round(v.y * 100) / 100, c: Math.round(c * 100) / 100 });
      angle += c * 0.24 * (spin < -0.05 ? -1 : 1);
      reel.style.transform = `rotate(${angle}rad)`;
      if (state === 'fish') dot.style.transform = `translate(${v.x * 130}%, ${v.y * 130}%)`;
      draw();
    },
    hud(d) {
      data = d;
      if (typeof d.s === 'string' && TEXTS[d.s]) setState(d.s);
      const t = clamp(Number(d.t) || 0, 0, 1);
      ring.style.setProperty('--t', t);
      ring.style.setProperty('--tc', state === 'tangle' ? '#c056ff' : t > 0.75 ? '#ff4757' : t > 0.5 ? '#ffc312' : '#2ed573');
      draw();
    },
    destroy() {
      window.removeEventListener('devicemotion', onMotion);
    },
  };
}
