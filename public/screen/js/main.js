// Pantalla principal (el ordenador): menú, jugadores, bots y bucle de juego.
import { Audio } from './audio.js';
import { GAMES } from './games/registry.js';

export const SLOT_COLORS = ['#ff4757', '#3e8bff', '#2ed573', '#ffc312'];
const BOT_NAMES = ['Paco', 'Lola', 'Manolo', 'Conchi'];
const MAX_PLAYERS = 4;
const COLS = 5; // igual que `.games` en style.css y que tools/smoke.mjs

const canvas = document.getElementById('stage');
const g = canvas.getContext('2d');
const menuEl = document.getElementById('menu');
const slotsEl = document.getElementById('slots');
const gamesEl = document.getElementById('games');
const botsEl = document.getElementById('bots');
const soundEl = document.getElementById('sound');
const toastEl = document.getElementById('toast');

const audio = new Audio();
const socket = io({ auth: { role: 'screen' } });

const app = {
  players: [],
  stats: {},
  bots: localStorage.getItem('rinconito.bots') !== '0',
  focus: 0, // -1 = botón de bots; 0..n = minijuegos
  mode: 'menu',
  game: null,
  gameDef: null,
  seen: new Set(),
};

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

let toastTimer = null;
function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 2600);
}

const hostId = () => app.players.find((p) => p.isHost)?.id ?? null;

/** Humanos + bots rellenando huecos libres (si están activados). */
function participants() {
  const humans = app.players.map((p) => ({ id: p.id, slot: p.slot, name: p.name, color: p.color, isBot: false }));
  const used = new Set(humans.map((p) => p.slot));
  const bots = [];
  if (app.bots) {
    for (let s = 0; s < MAX_PLAYERS; s++) {
      if (!used.has(s)) bots.push({ id: `bot-${s}`, slot: s, name: BOT_NAMES[s], color: SLOT_COLORS[s], isBot: true });
    }
  }
  return [...humans, ...bots].sort((a, b) => a.slot - b.slot);
}

// --------------------------------------------------------------------- red
socket.on('connect', () => {
  if (app.mode === 'menu') sendLobbyUi();
  else app.game?.syncUi?.();
});
socket.on('server:info', (info) => {
  // SVG generado por nuestro propio servidor con la URL del mando.
  document.getElementById('qr').innerHTML = info.qrSvg;
  document.getElementById('url').textContent = info.controllerUrl;
});
socket.on('players', (list) => {
  const fresh = list.filter((p) => !app.seen.has(p.id));
  fresh.forEach((p) => app.seen.add(p.id));
  if (fresh.length) audio.join();
  app.players = list;
  renderSlots(new Set(fresh.map((p) => p.id)));
  if (app.mode === 'menu') sendLobbyUi();
  app.game?.playersChanged?.(list);
});
socket.on('stats', (id, s) => {
  app.stats[id] = s;
  if (app.mode === 'menu') renderSlotsSoon();
});
socket.on('input', (id, data) => handleInput(id, data));
socket.on('replaced', () => {
  const b = document.getElementById('blocked');
  b.textContent = 'Otra pantalla ha tomado el control. Recarga para recuperarlo.';
  b.hidden = false;
});

function sendLobbyUi() {
  const def = GAMES[app.focus];
  const focus = app.focus < 0 ? `Bots: ${app.bots ? 'SÍ' : 'NO'}` : def.title + (def.soon ? ' (próximamente)' : '');
  const host = app.players.find((p) => p.isHost);
  socket.emit('ui', 'all', { layout: 'lobby', key: focus, focus, hostName: host?.name });
}

// ------------------------------------------------------------------ menú
let slotsTimer = null;
function renderSlotsSoon() {
  if (slotsTimer) return;
  slotsTimer = setTimeout(() => {
    slotsTimer = null;
    renderSlots();
  }, 250);
}

function renderSlots(joined = new Set()) {
  const bySlot = new Map(app.players.map((p) => [p.slot, p]));
  const cards = [];
  for (let s = 0; s < MAX_PLAYERS; s++) {
    const p = bySlot.get(s);
    const c = p?.color ?? SLOT_COLORS[s];
    if (p) {
      const st = app.stats[p.id] || {};
      const ping = st.ping ?? p.ping;
      const badges = [];
      if (!p.connected) badges.push(h('span', { class: 'badge bad' }, 'reconectando…'));
      else {
        if (ping != null) badges.push(h('span', { class: `badge ${ping < 45 ? 'good' : ping < 90 ? 'ok' : 'bad'}` }, `${ping} ms`));
        const tr = st.transport ?? p.transport;
        if (tr) badges.push(h('span', { class: 'badge', title: tr === 'websocket' ? 'WebSocket (rápido)' : 'HTTP (iPhone con certificado propio)' }, tr === 'websocket' ? 'WS' : 'HTTP'));
        const mo = st.motion ?? p.motion;
        if (mo) badges.push(h('span', { class: 'badge' }, mo === 'tilt' ? '🎯 sensor' : mo === 'pending' ? '… sensor' : '👆 táctil'));
      }
      cards.push(
        h(
          'div',
          { class: `slot${p.connected ? '' : ' off'}${joined.has(p.id) ? ' joined' : ''}`, style: { '--c': c } },
          p.isHost && h('span', { class: 'crown', title: 'Anfitrión' }, '👑'),
          h('div', { class: 'avatar' }, (p.name || '?').slice(0, 1).toUpperCase()),
          h('div', { class: 'who' }, h('div', { class: 'name', text: p.name }), h('div', { class: 'meta' }, badges)),
        ),
      );
    } else if (app.bots) {
      cards.push(
        h(
          'div',
          { class: 'slot', style: { '--c': c } },
          h('div', { class: 'avatar' }, '🤖'),
          h('div', { class: 'who' }, h('div', { class: 'name' }, BOT_NAMES[s]), h('div', { class: 'meta' }, h('span', { class: 'badge' }, 'bot · sale si entra alguien'))),
        ),
      );
    } else {
      cards.push(
        h(
          'div',
          { class: 'slot empty', style: { '--c': c } },
          h('div', { class: 'avatar' }, String(s + 1)),
          h('div', { class: 'who' }, h('div', { class: 'name muted' }, 'Libre'), h('div', { class: 'meta' }, 'Escanea el QR')),
        ),
      );
    }
  }
  slotsEl.replaceChildren(...cards);
}

function renderGames() {
  gamesEl.replaceChildren(
    ...GAMES.map((def, i) =>
      h(
        'button',
        {
          class: `game${def.soon ? ' soon' : ''}${app.focus === i ? ' focus' : ''}`,
          style: { '--g': def.color },
          onclick: () => {
            app.focus = i;
            renderFocus();
            startGame(def);
          },
          onmouseenter: () => {
            if (app.focus !== i) {
              app.focus = i;
              renderFocus();
            }
          },
        },
        h('span', { class: 'icon' }, def.icon),
        h('span', { class: 'title', text: def.title }),
        h('span', { class: 'players', text: def.players }),
      ),
    ),
  );
}

function renderFocus() {
  [...gamesEl.children].forEach((el, i) => el.classList.toggle('focus', i === app.focus));
  const def = GAMES[app.focus];
  document.getElementById('detail').textContent = def ? def.desc : 'Los bots ocupan los huecos libres y salen en cuanto entra alguien.';
  botsEl.classList.toggle('focus', app.focus === -1);
  botsEl.classList.toggle('on', app.bots);
  botsEl.textContent = `🤖 Rellenar con bots: ${app.bots ? 'SÍ' : 'NO'}`;
  sendLobbyUi();
}

function toggleBots() {
  app.bots = !app.bots;
  localStorage.setItem('rinconito.bots', app.bots ? '1' : '0');
  audio.move();
  renderSlots();
  renderFocus();
}
botsEl.addEventListener('click', toggleBots);

function navigate(b) {
  const n = GAMES.length;
  const f = app.focus;
  let next = f;
  if (b === 'left' && f > 0 && f % COLS > 0) next = f - 1;
  else if (b === 'right' && f >= 0 && f % COLS < COLS - 1 && f + 1 < n) next = f + 1;
  else if (b === 'up') next = f >= COLS ? f - COLS : -1;
  else if (b === 'down') next = f < 0 ? 0 : f + COLS < n ? f + COLS : f;
  else if (b === 'a') {
    if (f < 0) toggleBots();
    else startGame(GAMES[f]);
    return;
  }
  if (next !== f) {
    app.focus = next;
    audio.move();
    renderFocus();
  }
}

function updateSoundButton() {
  soundEl.classList.toggle('locked', audio.locked);
  soundEl.textContent = audio.locked ? '🔈 Haz clic para activar el sonido' : audio.muted ? '🔇 Sonido apagado' : '🔊 Sonido';
}
audio.onstate = () => {
  updateSoundButton();
  if (!audio.locked && app.mode === 'menu') audio.music('menu');
};
soundEl.addEventListener('click', (e) => {
  e.stopPropagation();
  if (audio.locked) audio.unlock();
  else audio.toggleMute();
});

// -------------------------------------------------------------- partidas
async function startGame(def) {
  if (app.mode !== 'menu') return;
  if (def.soon) {
    audio.denied();
    toast(`«${def.title}» aún está en el horno. ¡Pronto!`);
    return;
  }
  const parts = participants();
  if (parts.length < def.minPlayers) {
    audio.denied();
    toast(`Hacen falta al menos ${def.minPlayers} jugadores. Activa los bots (B) o que entre alguien más.`);
    return;
  }
  app.mode = 'loading';
  let Game;
  try {
    Game = (await def.load()).default;
  } catch (err) {
    console.error(err);
    app.mode = 'menu';
    toast('No se pudo cargar el minijuego (mira la consola).');
    return;
  }
  audio.select();
  app.gameDef = def;
  app.game = new Game({
    canvas,
    audio,
    participants: parts,
    ui: (to, payload) => socket.emit('ui', to, payload),
    hud: (to, data) => socket.emit('hud', to, data),
    vibrate: (to, pattern) => socket.emit('vibrate', to, pattern),
    isConnected: (id) => app.players.find((p) => p.id === id)?.connected ?? false,
    hostId,
  });
  app.mode = 'game';
  menuEl.hidden = true;
  app.game.start();
}

function backToMenu() {
  app.game?.destroy?.();
  app.game = null;
  app.mode = 'menu';
  menuEl.hidden = false;
  audio.stopWind();
  audio.music('menu');
  renderSlots();
  renderFocus();
}

function restartGame() {
  const def = app.gameDef;
  app.game?.destroy?.();
  app.game = null;
  app.mode = 'menu';
  startGame(def);
}

function handleInput(id, data) {
  if (!data || typeof data !== 'object') return;
  const isHost = id === hostId();
  if (app.mode === 'game') {
    if (data.b === 'menu' && isHost) return backToMenu();
    if (data.b === 'again' && isHost && app.game?.finished) return restartGame();
    app.game?.input(id, data);
  } else if (app.mode === 'menu' && isHost && data.b && !('down' in data && !data.down)) {
    navigate(data.b);
  }
}

// --------------------------------------------------------------- teclado
const KEYMAP = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'a', ' ': 'a' };
addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.key === 'm' || e.key === 'M') {
    audio.toggleMute();
    return;
  }
  if (app.mode === 'menu') {
    if (e.key === 'b' || e.key === 'B') return toggleBots();
    const b = KEYMAP[e.key];
    if (b) {
      e.preventDefault();
      navigate(b);
    }
  } else if (app.mode === 'game') {
    if (e.key === 'Escape') return backToMenu();
    if (e.key === 'Enter' && app.game?.finished) return restartGame();
    app.game?.key?.(e, true);
  }
});
addEventListener('keyup', (e) => app.mode === 'game' && app.game?.key?.(e, false));
addEventListener('pointerdown', () => audio.unlock());

// ------------------------------------------------------------------ bucle
let dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = Math.round(innerWidth * dpr);
  const hgt = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== hgt) {
    canvas.width = w;
    canvas.height = hgt;
  }
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (app.game) {
    resize();
    try {
      app.game.update(dt);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      app.game.render(g, innerWidth, innerHeight);
    } catch (err) {
      console.error(err);
      toast('El minijuego ha petado: vuelta al menú (mira la consola).');
      backToMenu();
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Para pruebas automáticas (tools/smoke.mjs).
window.__rinconito = {
  unlock: (id) => delete GAMES.find((d) => d.id === id).soon,
  app, startGame: (id) => startGame(GAMES.find((d) => d.id === id)), backToMenu, participants };

renderGames();
renderSlots();
renderFocus();
updateSoundButton();
