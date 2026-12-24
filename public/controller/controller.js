// Mando: la página que abre cada móvil.
// La pantalla (ordenador) decide qué layout ve cada jugador mandando eventos
// `ui`; aquí solo dibujamos ese layout y enviamos entradas lo más rápido posible.
import { Motion } from './motion.js';

const view = document.getElementById('view');
const frame = document.getElementById('frame');
const bar = document.getElementById('bar');

const ROLL_ITEMS = ['sandia', 'aceite', 'petardo', 'paraguas'];
const ITEM_EMOJI = { sandia: '🍉', aceite: '🛢️', petardo: '🧨', paraguas: '☂️', platano: '🍌', papas: '🥔', gofio: '🥣', cabra: '🐐', bomba: '💣' };
const ITEM_NAME = { sandia: 'Sandía', aceite: 'Aceite', petardo: 'Petardo', paraguas: 'Paraguas', platano: 'Plátano', papas: 'Saco de papas', gofio: 'Gofio', cabra: 'Cabra', bomba: '¡BOMBA!' };
const ARM_LEVELS = [
  { label: '💪 Brazo normal', gain: 1 },
  { label: '💪 Brazo suave', gain: 1.45 },
  { label: '💪 Brazo bestia', gain: 0.7 },
];
const isAndroid = /Android/i.test(navigator.userAgent);

const state = {
  socket: null,
  me: null,
  ui: null,
  hud: {},
  motion: new Motion(),
  forceTouch: localStorage.getItem('rinconito.touch') === '1',
  invert: localStorage.getItem('rinconito.invert') === '1',
  arm: Number(localStorage.getItem('rinconito.arm')) % 3 || 0,
  touchSteer: 0,
  touchVec: { x: 0, y: 0 },
  ping: null,
  rot: 0,
  renderedKey: '',
};

const playerId =
  sessionStorage.getItem('rinconito.playerId') ||
  (() => {
    const id = crypto.randomUUID?.() ?? `p-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    sessionStorage.setItem('rinconito.playerId', id);
    return id;
  })();

let pageVersion = null;
fetch('/version')
  .then((r) => (r.ok ? r.text() : null))
  .then((v) => (pageVersion = v))
  .catch(() => {});

// ------------------------------------------------------------------ helpers
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? el.style.setProperty(sk, sv) : (el.style[sk] = sv);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function buzz(ms = 12) {
  navigator.vibrate?.(ms);
}

function emitBtn(b, extra) {
  state.socket?.emit('btn', { b, ...extra });
}

/** Botón que responde al tocar (no al soltar): menos retraso que `click`. */
function pressButton(el, { onDown, onUp }) {
  let active = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (active != null) return;
    active = e.pointerId;
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('down');
    buzz();
    onDown?.();
  });
  const release = (e) => {
    if (active !== e.pointerId) return;
    active = null;
    el.classList.remove('down');
    onUp?.();
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('lostpointercapture', release);
  return el;
}

function padButton(label, cls, b, opts = {}) {
  const el = h('button', { class: `pad ${cls}` }, ...(Array.isArray(label) ? label : [label]));
  return pressButton(el, {
    onDown: () => emitBtn(b, opts.hold ? { down: true } : undefined),
    onUp: () => opts.hold && emitBtn(b, { down: false }),
  });
}

// ----------------------------------------------------------------- conexión
function join(name) {
  name = name.trim().slice(0, 12);
  localStorage.setItem('rinconito.name', name);
  // Todo esto tiene que ocurrir dentro del toque (iOS/Android lo exigen).
  if (!state.forceTouch) state.motion.request();
  requestWakeLock();
  document.activeElement?.blur(); // con el teclado abierto las medidas salen mal
  fullTries = 0;
  goFull();
  history.pushState(null, '');
  connect(name);
}

function connect(name) {
  state.socket?.disconnect();
  const socket = io({ auth: { role: 'controller', playerId, name }, reconnectionDelayMax: 2000 });
  state.socket = socket;
  showMessage({ title: 'Conectando…', text: '' });

  socket.on('connect', updateBar);
  socket.on('disconnect', (reason) => {
    updateBar();
    if (reason === 'io server disconnect') return; // nos han echado (sala llena)
    showMessage({ title: 'Conexión perdida', text: 'Reconectando…' });
    state.renderedKey = '';
  });
  socket.on('you', (me) => {
    const hostChanged = state.me?.isHost !== me.isHost;
    state.me = me;
    document.documentElement.style.setProperty('--pc', me.color);
    updateBar();
    if (hostChanged) render(true);
  });
  socket.on('ui', (ui) => {
    const prev = state.ui;
    state.ui = ui;
    if (ui.calib != null && ui.calib !== prev?.calib) {
      if (ui.layout === 'wheel') state.motion.snapNeutral();
      else state.motion.calibrateTilt();
    }
    if (ui.layout !== prev?.layout) state.hud = {};
    render();
  });
  socket.on('hud', (data) => {
    Object.assign(state.hud, data);
    updateHud();
  });
  // El mando ha cambiado desde que se abrió la página: recargar (solo en el menú).
  socket.on('version', (v) => {
    if (pageVersion && v !== pageVersion && state.ui?.layout === 'lobby') location.reload();
  });
  socket.on('vibrate', (pattern) => navigator.vibrate?.(pattern));
  socket.on('full', ({ maxPlayers }) => {
    state.socket = null;
    renderJoin(`La partida está llena (máximo ${maxPlayers} jugadores).`);
  });
}

// Medición de latencia y estado de sensores, cada segundo.
setInterval(() => {
  const s = state.socket;
  if (!s?.connected) return;
  const t0 = performance.now();
  s.emit('p', t0, () => {
    state.ping = performance.now() - t0;
    updateBar();
  });
  s.emit('stats', { ping: state.ping, transport: s.io.engine?.transport?.name, motion: motionLabel() });
}, 1000);

function motionLabel() {
  if (state.forceTouch) return 'touch';
  if (state.motion.state === 'pending') return 'pending';
  return state.motion.active ? 'tilt' : 'touch';
}

function usingMotion() {
  return !state.forceTouch && state.motion.active;
}

// Entradas analógicas: 50 veces por segundo. Enviar sin parar también evita
// que la Wi-Fi del móvil entre en ahorro de energía (más latencia).
setInterval(() => {
  const layout = state.ui?.layout;
  if (layout === 'wheel') {
    const s = usingMotion() ? state.motion.steer() * (state.invert ? -1 : 1) : state.touchSteer;
    state.socket?.connected && state.socket.volatile.emit('axis', { s: Math.round(s * 1000) / 1000 });
    drawWheel(s);
  } else if (layout === 'tilt') {
    let v = usingMotion() ? state.motion.tilt() : state.touchVec;
    if (usingMotion() && state.invert) v = { x: -v.x, y: -v.y };
    state.socket?.connected && state.socket.volatile.emit('axis', { x: Math.round(v.x * 1000) / 1000, y: Math.round(v.y * 1000) / 1000 });
    drawTilt(v);
  } else if (layout === 'custom') {
    custom?.tick?.();
  } else if (layout === 'throw') {
    let v = usingMotion() ? state.motion.tilt() : state.touchVec;
    if (usingMotion() && state.invert) v = { x: -v.x, y: -v.y };
    const touch = usingMotion() ? {} : { t: 1, pull: Math.round((state.pull || 0) * 100) / 100 };
    state.socket?.connected && state.socket.volatile.emit('axis', { x: Math.round(v.x * 1000) / 1000, y: Math.round(v.y * 1000) / 1000, ...touch });
    const arrow = document.getElementById('aim-arrow');
    if (arrow) arrow.style.transform = `rotate(${v.x * 40}deg)`;
  } else if (layout === 'lobby') {
    drawWheel(usingMotion() ? state.motion.steer() * (state.invert ? -1 : 1) : 0);
  }
  updateRotation();
}, 20);

let wakeLock = null;
async function requestWakeLock() {
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
  } catch {
    wakeLock = null;
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.socket) requestWakeLock();
});

// Con la rotación bloqueada el sistema no gira la página aunque cojas el
// móvil en horizontal: en el volante la giramos nosotros.
function updateRotation() {
  let rot = 0;
  if (state.ui?.layout === 'wheel' && usingMotion() && innerHeight > innerWidth) {
    rot = state.motion.physicalRotation(state.rot);
  }
  if (rot !== state.rot) {
    state.rot = rot;
    frame.dataset.rot = String(rot);
  }
}
// ------------------------------------------------- pantalla y medidas
// La barra del navegador entra y sale, y no siempre avisa: medimos lo que se ve
// de verdad y repetimos un poco después de cada cambio.
function setViewportVars() {
  const v = window.visualViewport;
  const w = Math.round(v ? v.width * v.scale : innerWidth);
  const hh = Math.round(v ? v.height * v.scale : innerHeight);
  const st = document.documentElement.style;
  st.setProperty('--vw', `${w}px`);
  st.setProperty('--vh', `${hh}px`);
  scrollTo(0, 0);
  fullBtn.hidden = !canFull() || !state.socket || !!document.fullscreenElement;
}
let settleTimers = [];
function viewportChanged() {
  settleTimers.forEach(clearTimeout);
  setViewportVars();
  settleTimers = [120, 450, 1100].map((ms) => setTimeout(setViewportVars, ms));
}
const fullBtn = document.getElementById('full');
// Con «versión para ordenador» Android no dice que es Android: miramos el dedo.
const touchOnly = isAndroid || (matchMedia('(pointer: coarse)').matches && !/iPhone|iPad|Macintosh/.test(navigator.userAgent));
const canFull = () => touchOnly && !!document.documentElement.requestFullscreen;

/** Dentro de un toque: Android solo la concede así. */
let fullTries = 0;
function goFull() {
  if (!canFull() || document.fullscreenElement || fullTries > 4) return;
  fullTries++;
  document.documentElement
    .requestFullscreen({ navigationUI: 'hide' })
    .then(() => (fullTries = 0))
    .catch(() => {})
    .finally(viewportChanged);
}
fullBtn.addEventListener('click', () => {
  fullTries = 0;
  goFull();
});
// Si se sale (gesto de atrás, una notificación…), vuelve con el siguiente toque.
document.addEventListener('pointerup', (e) => state.socket && e.target !== fullBtn && goFull(), true);
document.addEventListener('fullscreenchange', viewportChanged);
addEventListener('resize', viewportChanged);
addEventListener('orientationchange', viewportChanged);
addEventListener('pageshow', viewportChanged);
window.visualViewport?.addEventListener('resize', viewportChanged);
// Deslizar desde el borde es «atrás» en Android: que no se salga de la partida.
addEventListener('popstate', () => state.socket && history.pushState(null, ''));

/** Pone las unidades de los mandos y, si algo no cabe, lo encoge entero. */
function fit() {
  const w = view.clientWidth;
  const hh = view.clientHeight;
  if (!w || !hh) return;
  const st = document.documentElement.style;
  st.setProperty('--w', `${w / 100}px`);
  st.setProperty('--h', `${hh / 100}px`);
  st.setProperty('--m', `${Math.min(w, hh) / 100}px`);
  const el = view.firstElementChild;
  if (!el) return;
  const set = (k) => Object.assign(el.style, k < 1 ? { flex: 'none', width: `${w / k}px`, height: `${hh / k}px`, transform: `scale(${k})` } : { flex: '', width: '', height: '', transform: '' });
  set(1);
  let k = 1;
  // Al encoger, los textos se recolocan: un par de vueltas afinan.
  for (let i = 0; i < 4; i++) {
    const over = Math.max(el.scrollHeight / el.clientHeight, el.scrollWidth / el.clientWidth);
    if (over <= 1.004 || k <= 0.5) break;
    k = Math.max(0.5, k / over);
    set(k);
  }
}
let fitTimer = 0;
const fitSoon = () => (fitTimer = fitTimer || setTimeout(() => ((fitTimer = 0), fit()), 200));
new ResizeObserver(fit).observe(view);
new MutationObserver((list) => (list.some((m) => m.target === view) ? fit() : fitSoon())).observe(view, { childList: true, subtree: true, characterData: true });
viewportChanged();

// ------------------------------------------------------------------ barra
function updateBar() {
  const me = state.me;
  bar.hidden = !me;
  if (!me) return;
  document.getElementById('me-dot').style.background = me.color;
  document.getElementById('me-name').textContent = me.name;
  document.getElementById('me-host').hidden = !me.isHost;
  const net = document.getElementById('net');
  if (!state.socket?.connected) {
    net.textContent = 'sin conexión';
    net.className = 'bad';
  } else if (state.ping != null) {
    const ms = Math.round(state.ping);
    net.textContent = `${ms} ms`;
    net.className = ms < 45 ? 'good' : ms < 90 ? 'ok' : 'bad';
  }
}

// ---------------------------------------------------------------- layouts
function render(force = false) {
  const ui = state.ui;
  if (!ui) return;
  const key = `${ui.layout}|${ui.name ?? ''}|${ui.key ?? ''}|${state.me?.isHost}|${state.forceTouch}|${state.motion.state}`;
  if (!force && key === state.renderedKey) return;
  state.renderedKey = key;
  if (ui.layout !== 'custom') closeCustom();
  switch (ui.layout) {
    case 'lobby':
      return renderLobby(ui);
    case 'tilt':
      return renderTilt(ui);
    case 'throw':
      return renderThrow(ui);
    case 'wheel':
      return renderWheel(ui);
    case 'results':
      return renderResults(ui);
    case 'noscreen':
      return showMessage({ title: 'Esperando a la pantalla…', text: 'Abre el juego en el ordenador.' });
    case 'custom':
      return renderCustom(ui);
    case 'message':
      return showMessage(ui);
    default:
      // Un layout que no conozco: este móvil tiene una versión vieja del mando.
      return location.reload();
  }
}

// --- Mandos propios de un minijuego: layouts/<nombre>.js (ver docs/minijuegos.md)
let custom = null; // { module, mount } del mando activo
const customApi = {
  h,
  pressButton,
  buzz,
  emitBtn,
  setStatus,
  motion: state.motion,
  usingMotion,
  get me() {
    return state.me;
  },
  get hud() {
    return state.hud;
  },
  /** Ejes analógicos: llamar desde tick() (50 veces por segundo). */
  emitAxis(data) {
    if (state.socket?.connected) state.socket.volatile.emit('axis', data);
  },
  /** Inclinación {x, y} ya con táctil de reserva e inversión aplicados. */
  tilt() {
    if (!usingMotion()) return state.touchVec;
    const v = state.motion.tilt();
    return state.invert ? { x: -v.x, y: -v.y } : v;
  },
  attachJoystick,
  quitToMenu,
  /** Fila estándar: centrar, invertir, sensor/táctil y salir al menú. */
  tools() {
    return h(
      'div',
      { class: 'row' },
      usingMotion() && h('button', { class: 'mini', onclick: () => (state.motion.calibrateTilt(), buzz(30)) }, '⟳ Centrar'),
      usingMotion() && invertButton(),
      touchToggle(),
      state.me?.isHost && h('button', { class: 'mini', onclick: quitToMenu }, '✕ Menú'),
    );
  },
};

function closeCustom() {
  custom?.destroy?.();
  custom = null;
}

async function renderCustom(ui) {
  if (!/^[a-z0-9-]+$/.test(ui.name || '')) return;
  const key = state.renderedKey;
  let mod;
  try {
    mod = await import(`./layouts/${ui.name}.js`);
  } catch (err) {
    console.error(err);
    showMessage({ title: 'No se pudo cargar el mando', text: 'Recarga la página' });
    return;
  }
  if (state.renderedKey !== key) return; // mientras cargaba ha cambiado de mando
  closeCustom();
  const inst = mod.default(customApi, ui);
  view.replaceChildren(inst.el);
  custom = inst;
  updateHud();
}

state.motion.onchange = () => {
  updateBar();
  render();
};

function renderJoin(error) {
  frame.dataset.rot = '0';
  const input = h('input', {
    id: 'name',
    maxlength: '12',
    placeholder: 'Tu nombre',
    value: localStorage.getItem('rinconito.name') || '',
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'go',
  });
  const go = () => join(input.value);
  input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  view.replaceChildren(
    h(
      'section',
      { class: 'join' },
      h('h1', { class: 'logo' }, 'RINCONITO'),
      h('p', { class: 'sub' }, 'Tu móvil es el mando'),
      input,
      h('button', { class: 'big primary', onclick: go }, '¡ENTRAR!'),
      error && h('p', { class: 'error' }, error),
      h('p', { class: 'note' }, 'Al entrar te pedirá permiso para el giroscopio: acéptalo para jugar inclinando el móvil.'),
    ),
  );
}

function showMessage(ui) {
  state.renderedKey = `message|${ui.title}|${ui.text}`;
  view.replaceChildren(
    h('section', { class: 'message' }, ui.emoji && h('div', { class: 'emoji' }, ui.emoji), h('h2', {}, ui.title || ''), ui.text && h('p', {}, ui.text)),
  );
}

function sensorNote() {
  const m = state.motion.state;
  if (state.forceTouch) return h('button', { class: 'chip', onclick: () => setTouch(false) }, '👆 Táctil · usar giroscopio');
  if (m === 'on') return h('button', { class: 'chip good', onclick: () => setTouch(true) }, '🎯 Giroscopio activo · usar táctil');
  if (m === 'pending') return h('span', { class: 'chip' }, 'Activando sensores…');
  if (m === 'denied') return h('button', { class: 'chip bad', onclick: () => state.motion.request() }, '🚫 Permiso denegado · reintentar');
  if (m === 'off') return h('button', { class: 'chip', onclick: () => state.motion.request() }, '🎯 Activar giroscopio');
  return h('span', { class: 'chip bad' }, 'Sin giroscopio: usarás el táctil');
}

function setTouch(on) {
  state.forceTouch = on;
  localStorage.setItem('rinconito.touch', on ? '1' : '0');
  if (!on && state.motion.state !== 'on') state.motion.request();
  render(true);
}

function renderLobby(ui) {
  const me = state.me;
  const host = me?.isHost;
  const wheel = wheelSvg();
  const parts = [h('div', { class: 'lobby-top' }, h('p', { class: 'focus' }, ui.focus ? `▶ ${ui.focus}` : ''))];
  if (host) {
    const dir = (b, label) => pressButton(h('button', { class: `dpad d-${b}` }, label), { onDown: () => emitBtn(b) });
    parts.push(
      h('p', { class: 'hint' }, '👑 Eres el anfitrión: elige minijuego'),
      h('div', { class: 'dpad-grid' }, dir('up', '▲'), dir('left', '◀'), dir('right', '▶'), dir('down', '▼')),
      pressButton(h('button', { class: 'big primary' }, '¡A JUGAR!'), { onDown: () => emitBtn('a') }),
    );
  } else {
    parts.push(
      h('p', { class: 'hint' }, `Esperando a que ${ui.hostName || 'el anfitrión'} elija…`),
      h('div', { class: 'test' }, wheel, h('p', {}, 'Prueba: gira el móvil como un volante')),
    );
  }
  parts.push(h('div', { class: 'sensor' }, sensorNote()));
  view.replaceChildren(h('section', { class: `lobby${host ? ' host' : ''}` }, ...parts));
}

// --- Sumo y similares: inclinación tipo bandeja + un botón grande
function renderTilt(ui) {
  const pad = h('div', { class: 'tilt-pad' }, h('div', { class: 'tilt-ring' }), h('div', { class: 'tilt-dot', id: 'tilt-dot' }));
  if (!usingMotion()) attachJoystick(pad);
  const label = [ui.itemButton && h('span', { class: 'emoji', id: 'hud-item' }, '·'), h('span', { class: 'lbl' }, ui.button || '¡ACCIÓN!'), ui.buttonHint && h('small', {}, ui.buttonHint)].filter(Boolean);
  const action = padButton(label, `action ${ui.mode || ''}`, 'action', { hold: true });
  const extra = h(
    'div',
    { class: 'row' },
    usingMotion() && h('button', { class: 'mini', onclick: () => (state.motion.calibrateTilt(), buzz(30)) }, '⟳ Centrar'),
    usingMotion() && invertButton(),
    touchToggle(),
    state.me?.isHost && h('button', { class: 'mini', onclick: quitToMenu }, '✕ Menú'),
  );
  view.replaceChildren(
    h(
      'section',
      { class: `tilt ${ui.mode || ''}` },
      h('p', { class: 'hint' }, ui.hint || (usingMotion() ? 'Inclina el móvil como una bandeja' : 'Arrastra el círculo')),
      pad,
      h('div', { class: 'status', id: 'hud-status' }),
      action,
      extra,
    ),
  );
  updateHud();
}

function attachJoystick(pad) {
  let id = null;
  const move = (e) => {
    const r = pad.getBoundingClientRect();
    const R = r.width / 2;
    let x = (e.clientX - (r.left + R)) / (R * 0.8);
    let y = (e.clientY - (r.top + R)) / (R * 0.8);
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    state.touchVec = { x, y };
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    id = e.pointerId;
    pad.setPointerCapture(id);
    move(e);
  });
  pad.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    state.touchVec = { x: 0, y: 0 };
  };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
}

function drawTilt(v) {
  const dot = document.getElementById('tilt-dot');
  if (dot) dot.style.transform = `translate(calc(-50% + ${v.x * 38} * var(--m)), calc(-50% + ${v.y * 38} * var(--m)))`;
}

// --- Lanzar: apuntar inclinando y balancear el brazo (o tirachinas táctil)
function renderThrow(ui) {
  if (state.thrownUi === ui) return showThrown(); // ya ha tirado en este turno
  const sensor = usingMotion();
  const aim = h('div', { class: 'aim' }, h('div', { class: 'aim-arrow', id: 'aim-arrow' }, '⬆'));
  let action;
  if (sensor) {
    const text = h('span', { class: 'lbl' }, 'MANTÉN PULSADO');
    const small = h('small', {}, 'cuando tengas la puntería');
    action = h('button', { class: 'pad action' }, h('span', { class: 'step-n' }, '2'), text, small);
    pressButton(action, {
      onDown: () => {
        state.motion.startSwing();
        emitBtn('aim', { down: true });
        text.textContent = '¡BALANCEA EL BRAZO!';
        small.textContent = 'y suelta el BOTÓN (¡no el móvil!)';
      },
      onUp: () => {
        text.textContent = 'MANTÉN PULSADO';
        small.textContent = 'cuando tengas la puntería';
        throwFromSwing();
      },
    });
  } else {
    action = h('div', { class: 'sling' }, h('div', { class: 'sling-ball', id: 'sling-ball' }), h('span', {}, '⬇ ARRASTRA LA BOLA HACIA ABAJO Y SUELTA ⬇'));
    attachSling(action);
  }
  view.replaceChildren(
    h(
      'section',
      { class: 'tilt throw' },
      h('h2', { class: 'turn' }, ui.title || '🎯 ¡TE TOCA TIRAR!'),
      sensor && h('p', { class: 'step' }, h('span', { class: 'step-n' }, '1'), 'Inclina el móvil ◀ ▶ para apuntar'),
      aim,
      h('div', { class: 'status', id: 'hud-status' }),
      action,
      h(
        'div',
        { class: 'row' },
        sensor && h('button', { class: 'mini big-mini', onclick: () => setTouch(true) }, '👆 Prefiero tirar con el dedo'),
        !sensor && state.forceTouch && h('button', { class: 'mini big-mini', onclick: () => setTouch(false) }, '💪 Tirar balanceando el brazo'),
        sensor && h('button', { class: 'mini', onclick: () => (state.motion.calibrateTilt(), buzz(30)) }, '⟳ Centrar'),
        sensor && h('button', { class: 'mini', onclick: cycleArm }, ARM_LEVELS[state.arm].label),
        sensor && invertButton(),
        state.me?.isHost && h('button', { class: 'mini', onclick: quitToMenu }, '✕ Menú'),
      ),
    ),
  );
  updateHud();
}

/** Bola en marcha: el mismo jugador le da efecto. */
function showThrown() {
  state.thrownUi = state.ui;
  const sensor = usingMotion();
  state.touchVec = { x: 0, y: 0 };
  const aim = h('div', { class: 'aim' }, h('div', { class: 'aim-arrow', id: 'aim-arrow' }, '⬆'));
  if (!sensor) attachJoystick(aim);
  view.replaceChildren(
    h('section', { class: 'tilt throw' }, h('h2', { class: 'turn' }, '¡VA LA BOLA!'), aim, h('p', { class: 'step' }, sensor ? 'Inclina ◀ ▶ para darle efecto y esquivar' : 'Arrastra la flecha ◀ ▶ para darle efecto'), h('div', { class: 'status', id: 'hud-status' })),
  );
}

function cycleArm() {
  state.arm = (state.arm + 1) % ARM_LEVELS.length;
  localStorage.setItem('rinconito.arm', String(state.arm));
  buzz(20);
  render(true);
}

function throwFromSwing() {
  const { rot, acc, n } = state.motion.endSwing();
  // Sin balanceo no hay lanzamiento: así un toque sin querer no gasta la bola.
  if (!n) {
    // Este móvil no da datos de movimiento: pasamos al tirachinas.
    emitBtn('aim', { down: false });
    setTouch(true);
    return;
  }
  if (rot < 80 && acc < 3) {
    emitBtn('aim', { down: false });
    setStatus('¡Más fuerte! Mantén, balancea el brazo y suelta');
    buzz([40, 40, 40]);
    return;
  }
  const byRot = (rot - 80) / 560;
  const byAcc = (acc - 3) / 26;
  const p = (rot ? byRot * 0.6 + byAcc * 0.4 : byAcc) * ARM_LEVELS[state.arm].gain;
  buzz([20, 30, 60]);
  emitBtn('throw', { p: Math.max(0, Math.min(1, p)) });
  showThrown();
}

function setStatus(text) {
  const el = document.getElementById('hud-status');
  if (el) el.textContent = text;
}

function attachSling(zone) {
  let id = null;
  let start = null;
  let power = 0;
  const ball = () => document.getElementById('sling-ball');
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    id = e.pointerId;
    start = { x: e.clientX, y: e.clientY };
    power = 0;
    zone.setPointerCapture(id);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const span = zone.getBoundingClientRect().height * 0.75;
    const dx = e.clientX - start.x;
    const dy = Math.max(0, e.clientY - start.y);
    power = Math.min(1, dy / span);
    state.touchVec = { x: Math.max(-1, Math.min(1, -dx / (span * 0.5))), y: 0 };
    ball().style.transform = `translate(calc(-50% + ${dx}px), ${Math.min(dy, span)}px)`;
    state.pull = power;
    setStatus(`Fuerza ${Math.round(power * 100)}%`);
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    ball().style.transform = '';
    state.pull = 0;
    if (power > 0.05) {
      emitBtn('throw', { p: power, a: state.touchVec.x });
      showThrown();
    } else setStatus('Arrastra más: cuanto más bajes, más lejos llega');
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}

// --- Carreras: volante + 3 botones
function wheelSvg() {
  return h('div', {
    class: 'wheel',
    id: 'wheel',
    // SVG estático (sin datos del usuario): seguro como innerHTML.
  });
}
const WHEEL_SVG = `<svg viewBox="-50 -50 100 100" aria-hidden="true">
  <circle r="44" fill="none" stroke="#2a2550" stroke-width="12"/>
  <circle r="44" fill="none" stroke="var(--pc)" stroke-width="7"/>
  <path d="M-44 0 H-12 M12 0 H44 M0 12 V44" stroke="#2a2550" stroke-width="9" stroke-linecap="round"/>
  <circle r="15" fill="#2a2550"/><circle r="9" fill="var(--pc)"/>
  <rect x="-4" y="-50" width="8" height="12" rx="3" fill="#fff"/>
</svg>`;

function drawWheel(s) {
  const w = document.getElementById('wheel');
  if (!w) return;
  if (!w.firstChild) w.innerHTML = WHEEL_SVG;
  w.style.transform = `rotate(${s * 100}deg)`;
}

function renderWheel(ui) {
  const goat = ui.mode === 'cabras';
  const steerZone = h('div', { class: 'steer-zone' }, wheelSvg());
  if (!usingMotion()) attachSteerDrag(steerZone);
  const lasso = goat && padButton([h('span', { class: 'emoji' }, '🪢'), h('span', { class: 'lbl' }, 'LAZO'), h('small', {}, 'al de delante')], 'drift', 'lasso');
  if (lasso) lasso.id = 'hud-lasso';
  const jump = goat && padButton([h('span', { class: 'emoji' }, '🐐'), h('span', { class: 'lbl' }, 'SALTAR'), h('small', {}, 'en el aire: ¡truco!')], 'turbo jump', 'jump', { hold: true });
  if (jump) jump.id = 'hud-jump';
  const drift = padButton([h('span', { class: 'lbl' }, 'DERRAPE'), h('small', {}, 'mantén')], 'drift', 'drift', { hold: true });
  const item = padButton([h('span', { class: 'emoji', id: 'hud-item' }, '·'), h('span', { class: 'lbl' }, 'OBJETO')], 'item', 'item');
  const turbo = padButton([h('span', { class: 'petards', id: 'hud-turbo' }, ''), h('span', { class: 'lbl' }, 'PETARDO')], 'turbo', 'turbo');
  view.replaceChildren(
    h(
      'section',
      { class: 'wheel-layout' },
      lasso || drift,
      h(
        'div',
        { class: 'center' },
        h('div', { class: 'pos', id: 'hud-pos' }, ''),
        steerZone,
        h('div', { class: 'status', id: 'hud-status' }, usingMotion() ? 'Gira el móvil como un volante' : 'Arrastra a izquierda/derecha'),
        h(
          'div',
          { class: 'row' },
          usingMotion() && h('button', { class: 'mini', onclick: () => (state.motion.calibrate(), buzz(30)) }, '⟳ Centrar'),
          usingMotion() && invertButton(),
          touchToggle(),
          state.me?.isHost && h('button', { class: 'mini', onclick: quitToMenu }, '✕ Menú'),
        ),
      ),
      h('div', { class: 'right' }, jump || [item, turbo]),
    ),
  );
  updateHud();
}

function invertButton() {
  return h('button', { class: `mini${state.invert ? ' on' : ''}`, onclick: () => setInvert(!state.invert) }, state.invert ? '⇄ Invertido' : '⇄ Invertir');
}

function setInvert(on) {
  state.invert = on;
  localStorage.setItem('rinconito.invert', on ? '1' : '0');
  buzz(30);
  render(true);
}

/** Cambiar entre sensor y táctil (solo si hay sensor que elegir). */
function touchToggle() {
  if (usingMotion()) return h('button', { class: 'mini', onclick: () => setTouch(true) }, '👆 Usar táctil');
  if (state.forceTouch) return h('button', { class: 'mini', onclick: () => setTouch(false) }, '🎯 Usar sensor');
  return null;
}

function attachSteerDrag(zone) {
  let id = null;
  let x0 = 0;
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    id = e.pointerId;
    x0 = e.clientX;
    zone.setPointerCapture(id);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const span = zone.getBoundingClientRect().width * 0.35;
    state.touchSteer = Math.max(-1, Math.min(1, (e.clientX - x0) / span));
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    state.touchSteer = 0;
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}

let rollTimer = null;
function updateHud() {
  const d = state.hud;
  custom?.hud?.(d);
  const pos = document.getElementById('hud-pos');
  if (pos) pos.innerHTML = d.pos ? `<b>${Number(d.pos)}º</b><span>/${Number(d.of) || ''}</span>` : '';
  const status = document.getElementById('hud-status');
  if (status && d.status != null) status.textContent = d.status;
  const item = document.getElementById('hud-item');
  if (item) {
    clearInterval(rollTimer);
    if (d.rolling) {
      const keys = ROLL_ITEMS;
      let i = 0;
      rollTimer = setInterval(() => (item.textContent = ITEM_EMOJI[keys[i++ % keys.length]]), 70);
    } else {
      item.textContent = ITEM_EMOJI[d.item] || '·';
      item.title = ITEM_NAME[d.item] || '';
    }
    item.parentElement.classList.toggle('has', !!d.item && !d.rolling);
  }
  const lasso = document.getElementById('hud-lasso');
  if (lasso && 'lasso' in d) lasso.style.opacity = d.lasso ? 1 : 0.4;
  const jump = document.getElementById('hud-jump');
  if (jump && 'style' in d) jump.style.setProperty('--charge', `${Math.round(d.style * 100)}%`);
  const lbl = document.querySelector('.tilt .action .emoji ~ .lbl');
  if (lbl && 'item' in d) lbl.textContent = d.item ? `${ITEM_NAME[d.item]}${d.ammo ? ` ×${d.ammo}` : ''}` : 'Sin munición';
  const turbo = document.getElementById('hud-turbo');
  if (turbo) {
    const t = Number(d.turbo) || 0;
    const full = Math.floor(t + 1e-6);
    turbo.textContent = full ? '🧨'.repeat(full) : '—';
    turbo.parentElement.style.setProperty('--charge', `${Math.round((t - full) * 100)}%`);
    turbo.parentElement.classList.toggle('has', full > 0);
  }
}

function renderResults(ui) {
  const host = state.me?.isHost;
  view.replaceChildren(
    h(
      'section',
      { class: 'results' },
      ui.place && h('div', { class: 'place' }, `${ui.place}º`),
      h('h2', {}, ui.title || ''),
      ui.text && h('p', {}, ui.text),
      host
        ? h(
            'div',
            { class: 'col' },
            pressButton(h('button', { class: 'big primary' }, '🔁 Revancha'), { onDown: () => emitBtn('again') }),
            pressButton(h('button', { class: 'big' }, '🏠 Menú'), { onDown: () => emitBtn('menu') }),
          )
        : h('p', { class: 'hint' }, 'El anfitrión decide si hay revancha…'),
    ),
  );
}

/** Pregunta dentro de la página: confirm() saca al móvil de la pantalla completa. */
function ask(title, text, yes, onYes) {
  const close = () => box.remove();
  const box = h(
    'div',
    { class: 'ask' },
    h('h2', {}, title),
    h('p', {}, text),
    h('button', { class: 'big primary', onclick: () => (close(), onYes()) }, yes),
    h('button', { class: 'big', onclick: close }, 'Seguir jugando'),
  );
  frame.append(box);
}
function quitToMenu() {
  ask('¿Salir al menú?', 'La partida se acaba para todos.', 'Salir', () => emitBtn('menu'));
}

// No queremos zoom, menú contextual ni scroll elástico en el mando.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

renderJoin();

// Para tools/fit.mjs: enseña un mando concreto sin partida.
window.__mando = {
  show(ui, hud, motion) {
    state.me = { name: 'Kitatepalla', color: '#2ed573', isHost: true };
    document.documentElement.style.setProperty('--pc', state.me.color);
    updateBar();
    fullBtn.hidden = false;
    state.motion.state = motion ? 'on' : 'off';
    state.motion.lastEventAt = motion ? Infinity : 0;
    state.ui = ui;
    state.hud = hud || {};
    render(true);
  },
};
