// Mando de DUELO AL AMANECER.
//
// Justicia: la pantalla manda el guion de la ronda con segundos de antelación y
// cada móvil da la señal él mismo, a la vez que los demás (relojes en hora), y
// mide su propio tiempo. Por la red solo viaja el resultado: que tu Wi-Fi vaya
// lenta retrasa la noticia, no tu disparo.
//
// `Reloj` y `Duelista` no tocan el DOM: así se simulan en Node.

// Altura del morro del móvil = seno de su inclinación (-1 al suelo, 0 horizontal).
const ENFUNDA = -0.77; // más bajo que 50°: enfundado
const SALE = -0.57; // por encima de 35° bajo la horizontal: ha salido de la funda
const APUNTA = -0.34; // a 20° de la horizontal: desenfundado
const MIN_SALIDA = 100; // ms: nadie reacciona antes; eso es adivinar
const QUIETO = 22; // °/s de temblor permitido al apuntar

/** Pone en hora el móvil con la pantalla: nos fiamos de la ida y vuelta más corta. */
export class Reloj {
  constructor() {
    this.n = 0;
    this.reinicia();
  }

  reinicia() {
    this.muestras = [];
    this.off = null;
    this.rtt = null;
    this.next = 0;
    this.rapidas = 12;
  }

  pide(t) {
    if (t < this.next) return null;
    this.next = t + (this.rapidas-- > 0 ? 180 : 1100);
    return { b: 'reloj', n: ++this.n, t };
  }

  llega(r, t) {
    if (!r || r.n === this.visto || !Number.isFinite(r.s)) return;
    this.visto = r.n;
    const rtt = t - r.t;
    if (!(rtt >= 0 && rtt < 3000)) return;
    this.muestras.push({ rtt, off: r.s - (r.t + rtt / 2) });
    if (this.muestras.length > 24) this.muestras.shift();
    const best = this.muestras.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    this.off = best.off;
    this.rtt = best.rtt;
  }

  local(s) {
    return s - this.off;
  }

  remoto(t) {
    return t + this.off;
  }
}

/** Una ronda vista desde un móvil. `emite` manda mensajes a la pantalla. */
export class Duelista {
  constructor(reloj, emite) {
    this.reloj = reloj;
    this.emite = emite;
    this.st = 'fuera'; // fuera | funda | saliendo | pulso
    this.r = null;
    this.limpia();
  }

  limpia() {
    this.plan = null;
    this.i = 0;
    this.actual = null; // lo último que ha salido
    this.senal = null; // cuándo dio la señal ESTE móvil
    this.tarde = 0;
    this.res = null;
    this.pulso = 0;
    if (this.st !== 'funda') this.st = 'fuera';
  }

  nueva(r) {
    if (r === this.r) return; // el mando se puede redibujar a mitad de ronda
    this.r = r;
    this.limpia();
    this.dice();
  }

  dice() {
    this.emite({ b: 'funda', ok: this.st === 'funda' });
  }

  carga(plan, t) {
    if (!plan || plan.id !== this.r || this.plan) return false;
    this.plan = plan;
    // Sin reloj en hora todavía: lo mejor que hay es cuándo llegó el guion.
    if (this.reloj.off == null) this.reloj.off = plan.now + 30 - t;
    this.emite({ b: 'plan', id: plan.id });
    return true;
  }

  /** Milisegundos hasta lo próximo que toca enseñar. */
  falta(t) {
    const ev = this.plan?.ev[this.i];
    return ev ? this.reloj.local(ev.t) - t : Infinity;
  }

  /** Avanza el guion; devuelve lo que hay que enseñar ahora mismo. */
  tick(t) {
    const out = [];
    if (!this.plan) return out;
    while (this.falta(t) <= 0) {
      const ev = this.plan.ev[this.i++];
      this.actual = ev;
      if (ev.go) {
        this.senal = t;
        this.tarde = t - this.reloj.local(ev.t);
      }
      out.push(ev);
    }
    if (!this.res && t >= this.reloj.local(this.plan.fin)) this.acaba(this.plan.go == null ? 'quieto' : this.plan.boom ? 'boom' : 'nada', t);
    return out;
  }

  acaba(ev, t, ms = null) {
    if (this.res) return;
    this.res = { ev, ms };
    this.emite({ b: 'duelo', id: this.plan.id, ev, ms: ms == null ? null : Math.round(ms * 10) / 10, s: Math.round(this.reloj.remoto(t)), tarde: Math.round(this.tarde), rtt: Math.round(this.reloj.rtt ?? -1) });
  }

  enfunda() {
    if (this.st === 'funda' || this.st === 'pulso') return;
    this.st = 'funda';
    if (!this.plan) this.dice();
  }

  sale(t) {
    if (this.st !== 'funda') return;
    this.st = 'fuera';
    if (!this.plan) return this.dice();
    if (this.res) return;
    if (this.senal == null || t - this.senal < MIN_SALIDA) this.acaba('pronto', t);
    else this.st = 'saliendo';
  }

  apunta(t) {
    if (this.st !== 'saliendo' || this.res) return;
    if (this.plan.hold) {
      this.st = 'pulso';
      this.emite({ b: 'duelo', id: this.plan.id, ev: 'saca' });
    } else {
      this.st = 'fuera';
      this.acaba('tiro', t, t - this.senal);
    }
  }

  /** Ronda de pulso: hay que sumar `hold` ms sin temblar. */
  aguanta(ok, dt, t) {
    if (this.st !== 'pulso' || this.res) return;
    this.pulso = Math.max(0, Math.min(1, this.pulso + (ok ? dt : -dt * 1.2) / this.plan.hold));
    if (this.pulso >= 1) this.acaba('tiro', t, t - this.senal);
  }

  /** Muestra del sensor: `y` es la altura del morro. Interpolamos el cruce para
   *  que no cuente si este móvil manda 60 o 100 muestras por segundo. */
  muestra(y, t) {
    const y0 = this.y ?? y;
    const t0 = this.t ?? t;
    this.y = y;
    this.t = t;
    const cruce = (lim) => (y > y0 && y0 < lim ? t0 + ((lim - y0) / (y - y0)) * (t - t0) : t);
    if (y < ENFUNDA) {
      this.dentro ??= t;
      if (t - this.dentro > 140) this.enfunda();
      return;
    }
    this.dentro = null;
    if (y > SALE) this.sale(cruce(SALE));
    if (y > APUNTA) this.apunta(cruce(APUNTA));
  }
}

// ------------------------------------------------------------------ sonido
// Propio del móvil: es quien da la señal. (Un iPhone en silencio no suena; para
// eso están el destello y los altavoces de la pantalla.)
let ac = null;
function despierta() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ac ??= new AC();
  if (ac.state !== 'running') ac.resume().catch(() => {});
}
function nota(freq, dur, { to, vol = 0.4, type = 'square', delay = 0 } = {}) {
  if (ac?.state !== 'running') return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
const SUENA = {
  campana: (d) => [1, 2.01, 2.76, 5.4].forEach((k, i) => nota(784 * k, 1.1 - i * 0.2, { type: 'sine', vol: 0.5 / (i + 1), delay: d })),
  cabra: (d) => [0, 1, 2, 3, 4].forEach((k) => nota(k % 2 ? 420 : 500, 0.08, { type: 'sawtooth', vol: 0.3, delay: d + k * 0.07 })),
  gallo: (d) => [[600, 0.1], [800, 0.1], [1050, 0.35]].forEach(([f, l], i) => nota(f, l, { to: f * 1.15, type: 'sawtooth', vol: 0.25, delay: d + i * 0.12 })),
  tapa: (d) => [1900, 2700].forEach((f) => nota(f, 0.25, { type: 'triangle', vol: 0.3, delay: d })),
  ya: (d) => nota(330, 0.3, { to: 180, vol: 0.3, delay: d }),
  item: (d) => nota(520, 0.09, { type: 'triangle', vol: 0.45, delay: d }),
};
const latencia = () => Math.min(0.12, ac?.outputLatency || ac?.baseLatency || 0);

// ------------------------------------------------------------------- mando
// El estado vive fuera del mando: cambiar de anfitrión o de sensor lo redibuja y
// no puede reiniciar la ronda.
const reloj = new Reloj();
let emitir = () => {};
const yo = new Duelista(reloj, (m) => emitir(m));
let pantalla = null;
let dedo = null; // dedo puesto en la funda táctil

const CSS = `
.du{position:relative;overflow:hidden;gap:10px!important}
.du-cuerpo{display:contents}
.du [hidden]{display:none!important}
.du .du-tipo{margin:0;font-size:clamp(20px,calc(6.4 * var(--m)),34px);font-weight:900;color:#ffc312;letter-spacing:.03em}
.du .du-regla{margin:0;font-size:clamp(16px,calc(4.6 * var(--m)),24px);font-weight:800;max-width:560px;line-height:1.25}
.du .du-centro{flex:1;min-height:0;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;position:relative}
.du .du-movil{font-size:min(calc(30 * var(--m)),calc(24 * var(--h)));line-height:1;animation:du-baja 1.3s infinite}
.du .du-gordo{font-weight:900;font-size:clamp(32px,calc(11.4 * var(--m)),84px);line-height:1.02;overflow-wrap:anywhere}
.du .du-emo{font-size:min(calc(46 * var(--m)),calc(34 * var(--h)));line-height:1}
.du .du-nota{margin:0;font-size:clamp(15px,calc(4.2 * var(--m)),20px);font-weight:800;color:var(--muted)}
.du .du-aviso{margin:0;padding:10px 14px;border-radius:14px;background:#ffc312;color:#241a00;font-weight:900;font-size:clamp(15px,calc(4.2 * var(--m)),19px)}
.du ol{margin:0;padding:0;list-style:none;display:grid;gap:10px;text-align:left;font-weight:800;font-size:clamp(16px,calc(4.5 * var(--m)),21px)}
.du ol li{display:flex;gap:12px;align-items:center}
.du ol span{font-size:1.9em;line-height:1}
.du .du-funda{width:min(calc(88 * var(--w)),460px);height:min(calc(25 * var(--h)),210px);border-radius:26px 26px 90px 90px;border:5px dashed #e9b872;background:linear-gradient(#8a5326,#5b3214);display:grid;place-items:center;font-weight:900;font-size:clamp(17px,calc(5 * var(--m)),24px);color:#ffe3bd;touch-action:none;padding:8px 20px}
.du .du-funda.on{border-style:solid;border-color:var(--pc);background:linear-gradient(#6d3f1a,#3f220c);box-shadow:0 0 34px var(--pc)}
.du .du-diana{position:absolute;width:min(calc(27 * var(--m)),150px);height:min(calc(27 * var(--m)),150px);border-radius:50%;transform:translate(-50%,-50%);touch-action:none;z-index:3;background:radial-gradient(circle,#fff 0 14%,#ff4757 15% 36%,#fff 37% 58%,#ff4757 59% 80%,#fff 81%);box-shadow:0 0 0 6px #120f26,0 8px 30px #0009}
.du .du-barra{width:min(calc(80 * var(--w)),420px);height:24px;border-radius:99px;background:#0007;overflow:hidden}
.du .du-barra i{display:block;height:100%;width:0;background:#2ed573}
.du[data-st=armado]{background:color-mix(in srgb,var(--pc) 34%,#0b0918)}
.du[data-st=item]{background:#fff3d6;color:#241a00}
.du[data-st=item] .du-tipo,.du[data-st=item] .du-regla{color:#6b4a10}
.du[data-st=senal]{animation:du-luz .16s steps(2) infinite;color:#120f26}
.du[data-st=senal] .du-tipo,.du[data-st=senal] .du-regla{color:#120f26}
.du[data-st=tiro]{background:linear-gradient(#37c6ff,#1670c9)}
.du[data-st=pronto]{background:linear-gradient(#ff6b57,#a81e3a)}
.du[data-st=tiro] :is(.du-tipo,.du-lugar,.du-nota),.du[data-st=pronto] :is(.du-tipo,.du-lugar,.du-nota){color:#fff}
.du-lugar{font-size:clamp(70px,calc(26 * var(--m)),130px);font-weight:900;line-height:1;color:var(--pc);text-shadow:0 6px 0 #0006}
@keyframes du-luz{0%{background:#fff}100%{background:#ffd000}}
@keyframes du-baja{0%,100%{transform:rotate(180deg) translateY(12px)}50%{transform:rotate(180deg) translateY(-12px)}}
@media (orientation:landscape){.du .du-listo{flex-direction:row;gap:26px}.du .du-funda{height:calc(30 * var(--h))}.du .du-tipo{font-size:20px}.du .du-regla{font-size:16px}}
`;

export default function (api, ui) {
  const { h } = api;
  emitir = (m) => api.emitBtn(m.b, m);
  if (ui.pantalla !== pantalla) {
    pantalla = ui.pantalla; // otra partida (u otra pantalla): otro reloj
    reloj.reinicia();
  }
  const ronda = ui.modo === 'ronda';
  if (ronda) yo.nueva(ui.r);

  const cuerpo = h('div', { class: 'du-cuerpo' });
  // Funda táctil: no se quita nunca del mando, porque el dedo sigue encima
  // mientras cambia todo lo demás.
  const funda = h('div', { class: `du-funda${dedo != null ? ' on' : ''}` }, 'MANTÉN EL DEDO AQUÍ');
  const el = h('section', { class: 'du' }, h('style', {}, CSS), cuerpo, funda);
  let sensor = null;
  let pintado = '';
  let timer = null;
  let sonados = yo.i;
  let giro = 0;
  let giroT = 0;
  let ultima = 0;
  let previo = null;
  let antes = performance.now();
  let diana = null;
  let mira = null; // dedo en la diana
  let ref = {};

  // «Centrar» e «Invertir» no pintan nada aquí; táctil y menú, sí.
  const utiles = () => {
    const row = api.tools();
    for (const b of [...row.children]) if (/Centrar|Invert/.test(b.textContent)) b.remove();
    return row;
  };

  const pon = (st, ...hijos) => {
    el.dataset.st = st;
    cuerpo.replaceChildren(...hijos.filter(Boolean));
    funda.hidden = true;
  };
  const cabeza = () => [h('p', { class: 'du-tipo' }, `${ui.icon} ${ui.nombre}`), h('p', { class: 'du-regla' }, ui.regla)];

  function listo() {
    const btn = api.pressButton(h('button', { class: 'big primary' }, '¡ESTOY LISTO!'), {
      onDown: () => {
        despierta();
        api.emitBtn('listo');
        btn.textContent = '¡Listo! Esperando…';
      },
    });
    pon(
      'listo',
      h('p', { class: 'du-tipo' }, '🌅 DUELO AL AMANECER'),
      h(
        'div',
        { class: 'du-centro du-listo' },
        h(
          'ol',
          {},
          sensor
            ? [h('li', {}, h('span', {}, '👇'), 'Móvil en la cadera, apuntando al suelo'), h('li', {}, h('span', {}, '🔔'), 'Con la señal, levántalo y apunta al frente'), h('li', {}, h('span', {}, '🩲'), 'Si te adelantas… ¡pantalones abajo!')]
            : [h('li', {}, h('span', {}, '👇'), 'Deja el dedo puesto en la funda'), h('li', {}, h('span', {}, '🔔'), 'Con la señal, suelta y toca la diana'), h('li', {}, h('span', {}, '🩲'), 'Si te adelantas… ¡pantalones abajo!')],
        ),
        h('div', { class: 'col' }, sensor && h('p', { class: 'du-aviso' }, '✊ ¡Agárralo FUERTE y deja sitio!'), h('p', { class: 'du-nota' }, '🔊 Sube el volumen y quita el silencio'), btn),
      ),
      utiles(),
    );
  }

  function fin() {
    pon(
      ui.tono || 'fin',
      h('p', { class: 'du-tipo' }, ui.titulo || ''),
      h('div', { class: 'du-centro' }, h('div', { class: 'du-lugar' }, ui.grande || ''), ui.texto && h('p', { class: 'du-regla' }, ui.texto), h('p', { class: 'du-nota' }, ui.nota || '')),
      utiles(),
    );
  }

  funda.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    despierta();
    dedo = e.pointerId;
    funda.classList.add('on');
    api.buzz(15);
    yo.enfunda();
    pinta();
  });
  const suelta = (e) => {
    if (e.pointerId === dedo) {
      dedo = null;
      funda.classList.remove('on');
      yo.sale(sello(e));
      pinta();
    }
    if (e.pointerId === mira) mira = null;
  };
  const mueve = (e) => {
    if (e.pointerId === mira) ref.dedo = { x: e.clientX, y: e.clientY };
  };

  function ponDiana() {
    // Sale al soltar y en sitio al azar: no vale esperarla con el otro pulgar.
    diana = h('div', { class: 'du-diana', style: { left: `${20 + Math.random() * 60}%`, top: `${18 + Math.random() * 40}%` } });
    ref.base = { x: parseFloat(diana.style.left), y: parseFloat(diana.style.top) };
    diana.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      mira = e.pointerId;
      ref.dedo = { x: e.clientX, y: e.clientY };
      yo.apunta(sello(e));
      pinta();
    });
    el.append(diana);
  }

  function pinta() {
    if (!ronda) return;
    const { st, res, actual, plan } = yo;
    const clave = [st, res?.ev, actual?.t, !!plan, sensor].join('|');
    if (clave === pintado) return;
    pintado = clave;
    if (res) {
      const T = {
        tiro: ['tiro', '💦', '¡DISPARASTE!', `${(res.ms / 1000).toFixed(3).replace('.', ',')} s`],
        pronto: ['pronto', '🩲', '¡ANTES DE TIEMPO!', 'Se te han caído los pantalones'],
        nada: ['espera', '😴', 'TE DORMISTE', 'Ni desenfundaste, mi niño'],
        boom: ['pronto', '💥', '¡BUM!', 'Demasiado tarde'],
        quieto: ['tiro', '😇', '¡NERVIOS DE ACERO!', 'Mira la pantalla'],
      }[res.ev];
      pon(T[0], h('div', { class: 'du-centro' }, h('div', { class: 'du-emo' }, T[1]), h('div', { class: 'du-gordo' }, T[2]), h('p', { class: 'du-regla' }, T[3])));
    } else if (st === 'pulso') {
      ref.barra = h('i', {});
      pon('armado', h('div', { class: 'du-centro' }, h('div', { class: 'du-gordo' }, sensor ? '¡QUIETO!' : '¡AGUANTA!'), h('p', { class: 'du-regla' }, sensor ? 'Apunta al frente sin temblar' : 'No sueltes la diana'), h('div', { class: 'du-barra' }, ref.barra)));
    } else if (st === 'fuera') {
      pon(
        'fuera',
        ...cabeza(),
        h('div', { class: 'du-centro' }, sensor && h('div', { class: 'du-movil' }, '📱'), h('div', { class: 'du-gordo' }, '¡ENFUNDA!'), h('p', { class: 'du-regla' }, sensor ? 'Baja el brazo: la parte de arriba del móvil, hacia el suelo' : 'Pon el dedo en la funda y no lo levantes'), sensor && h('p', { class: 'du-aviso' }, '✊ ¡Agárralo FUERTE!')),
        !plan && utiles(),
      );
    } else if (actual?.k === 'item') {
      pon('item', ...cabeza(), h('div', { class: 'du-centro' }, h('div', { class: actual.emo ? 'du-emo' : 'du-gordo' }, actual.v)));
    } else if (actual?.go) {
      pon('senal', h('div', { class: 'du-centro' }, h('div', { class: 'du-emo' }, '🔔'), h('div', { class: 'du-gordo' }, plan.boom ? '¡AGUANTA!' : '¡DESENFUNDA!')));
    } else if (actual) {
      const D = { cabra: ['🐐', '¡BEEEE!'], gallo: ['🐓', '¡KIKIRIKÍ!'], tapa: ['🍳', '¡CLONC!'], ya: ['🤥', actual.v] }[actual.k];
      pon('armado', ...cabeza(), h('div', { class: 'du-centro' }, h('div', { class: 'du-emo' }, D[0]), h('div', { class: 'du-gordo' }, D[1])));
    } else {
      // Sin botones: con el móvil en el puño se tocan sin querer.
      pon('armado', ...cabeza(), h('div', { class: 'du-centro' }, h('div', { class: 'du-gordo' }, plan ? 'QUIETO…' : 'ENFUNDADO ✓'), h('p', { class: 'du-nota' }, plan ? 'Espera la señal' : 'Esperando a los demás')));
    }
    if (sensor) return;
    funda.hidden = !!res || st === 'saliendo' || st === 'pulso';
    // Solo con la campana: en las demás rondas sería un chivatazo.
    funda.textContent = st === 'funda' && actual?.k === 'campana' && !plan.boom ? '¡SUELTA!' : 'MANTÉN EL DEDO AQUÍ';
    if (!res && st === 'saliendo' && !diana) ponDiana();
    else if ((res || st === 'funda') && diana) {
      diana.remove();
      diana = null;
    }
  }

  const sello = (e) => {
    const t = performance.now();
    return e.timeStamp > t - 120 && e.timeStamp <= t ? e.timeStamp : t; // mejor cuándo pasó que cuándo nos enteramos
  };
  const orienta = (e) => {
    if (e.beta == null || e.gamma == null || !sensor) return;
    const t = sello(e);
    const b = (e.beta * Math.PI) / 180;
    const c = (e.gamma * Math.PI) / 180;
    const u = [-Math.sin(c) * Math.cos(b), Math.sin(b), Math.cos(c) * Math.cos(b)];
    if (previo && t > previo.t && t - giroT > 300) {
      // Sin giroscopio aparte: el temblor sale de comparar posturas.
      const dot = Math.min(1, u[0] * previo.u[0] + u[1] * previo.u[1] + u[2] * previo.u[2]);
      giro += ((Math.acos(dot) * 57300) / (t - previo.t) - giro) * 0.3;
    }
    previo = { u, t };
    ultima = t;
    yo.muestra(u[1], t);
    pinta();
  };
  const gira = (e) => {
    const r = e.rotationRate;
    if (r?.alpha == null) return;
    giroT = performance.now();
    giro += (Math.hypot(r.alpha, r.beta, r.gamma) - giro) * 0.3;
  };

  function prepara() {
    sensor = api.usingMotion();
    pintado = '';
    if (!sensor && dedo == null && yo.st === 'funda') {
      yo.st = 'fuera';
      if (ronda && !yo.plan) yo.dice();
    }
    if (ronda) pinta();
    else if (ui.modo === 'fin') fin();
    else listo();
  }

  function tick() {
    const t = performance.now();
    const dt = Math.min(60, t - antes);
    antes = t;
    if (api.usingMotion() !== sensor) prepara();
    const p = reloj.pide(t);
    if (p) emitir(p);
    if (!ronda) return;
    if (sensor && t - ultima > 600) yo.muestra(api.motion.up.y, t); // móvil sin giroscopio
    // El sonido se programa un pelín antes para que salga clavado.
    while (yo.plan && sonados < yo.plan.ev.length) {
      const ev = yo.plan.ev[sonados];
      const en = (reloj.local(ev.t) - t) / 1000;
      if (en > 0.15) break;
      sonados++;
      if (en > -0.3 && !yo.res) SUENA[ev.k]?.(Math.max(0, en - latencia()));
    }
    guion(t);
    if (yo.st === 'pulso') {
      let ok = giro < QUIETO && yo.y > -0.45 && yo.y < 0.6;
      if (!sensor && diana) {
        diana.style.left = `${ref.base.x + Math.sin(t / 330) * 13}%`;
        diana.style.top = `${ref.base.y + Math.cos(t / 470) * 9}%`;
        const r = diana.getBoundingClientRect();
        ok = mira != null && Math.hypot(ref.dedo.x - r.left - r.width / 2, ref.dedo.y - r.top - r.height / 2) < r.width * 0.75;
      }
      yo.aguanta(ok, dt, t);
      if (ref.barra) ref.barra.style.width = `${yo.pulso * 100}%`;
      api.emitAxis({ pulso: Math.round(yo.pulso * 100) / 100 });
    }
    pinta();
  }

  /** Enseña lo que toque y se despierta justo para lo siguiente (tick va a 20 ms). */
  function guion(t) {
    for (const ev of yo.tick(t)) {
      if (yo.res) continue;
      api.buzz(ev.go && ev.k === 'campana' ? 220 : 35);
    }
    pinta();
    clearTimeout(timer);
    const f = yo.falta(performance.now());
    if (f < 60) timer = setTimeout(() => guion(performance.now()), Math.max(0, f));
  }

  const toques = ['pointerup', 'touchend', 'click']; // iOS solo activa el sonido al levantar el dedo
  toques.forEach((n) => window.addEventListener(n, despierta));
  window.addEventListener('pointerup', suelta);
  window.addEventListener('pointercancel', suelta);
  window.addEventListener('pointermove', mueve);
  window.addEventListener('deviceorientation', orienta);
  window.addEventListener('devicemotion', gira);
  prepara();

  return {
    el,
    tick,
    hud(d) {
      const t = performance.now();
      reloj.llega(d.reloj, t);
      if (ronda && yo.carga(d.plan, t)) pinta();
    },
    destroy() {
      clearTimeout(timer);
      toques.forEach((n) => window.removeEventListener(n, despierta));
      window.removeEventListener('pointerup', suelta);
      window.removeEventListener('pointercancel', suelta);
      window.removeEventListener('pointermove', mueve);
      window.removeEventListener('deviceorientation', orienta);
      window.removeEventListener('devicemotion', gira);
    },
  };
}
