// Servidor de Rinconito.
//
// Papel: sirve los ficheros estáticos y hace de "centralita" entre los móviles
// (mandos) y la pantalla (el navegador del ordenador). La lógica de los
// minijuegos vive en la pantalla; aquí solo se gestionan conexiones, huecos de
// jugador (colores), anfitrión y reenvío de mensajes.
//
//   móvil ──https/wss──▶ servidor ──ws (localhost)──▶ pantalla
//         ◀── ui / vibrar / hud ──        ◀── ui / vibrar / hud ──
//
// Puertos: HTTP 8080 (pantalla en el propio ordenador) y HTTPS 8443 (móviles:
// el giroscopio solo funciona en HTTPS).
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { loadOrCreateCert } from './cert.js';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUBLIC = path.join(ROOT, 'public');
const HTTP_PORT = Number(process.env.PORT || 8080);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 8443);
const MAX_PLAYERS = 4;
const RECONNECT_GRACE_MS = 30_000;
const COLORS = [
  { name: 'Rojo', hex: '#ff4757' },
  { name: 'Azul', hex: '#3e8bff' },
  { name: 'Verde', hex: '#2ed573' },
  { name: 'Amarillo', hex: '#ffc312' },
];

// ---------------------------------------------------------------- red local
function lanAddresses() {
  const skip = /^(lo|utun|awdl|llw|bridge|vboxnet|vmnet|docker|veth|br-|tailscale|zt|tun|tap)/i;
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (skip.test(name)) continue;
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const score = a.address.startsWith('192.168.') ? 3 : a.address.startsWith('10.') ? 2 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 1 : 0;
      out.push({ name, address: a.address, score });
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out.map((a) => a.address);
}

const findIps = () => (process.env.HOST_IP ? [process.env.HOST_IP] : lanAddresses());
let ips = findIps(); // se revisa cada pocos segundos: ver watchIps()
let httpsPort = HTTPS_PORT; // puede cambiar si el puerto está ocupado
let controllerUrl = '';

// ------------------------------------------------------- ficheros estáticos
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};
const MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile/i;

function serveStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }

  if (pathname === '/') {
    // Un móvil que entra en la raíz va directo al mando.
    return redirect(res, MOBILE_UA.test(req.headers['user-agent'] || '') ? '/m/' : '/screen/');
  }
  if (pathname === '/version') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end(controllerVersion());
    return;
  }
  if (pathname === '/m') return redirect(res, '/m/');
  if (pathname.startsWith('/m/')) pathname = '/controller/' + pathname.slice(3);
  if (pathname.endsWith('/')) pathname += 'index.html';

  const file = path.normalize(path.join(PUBLIC, pathname));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  fs.stat(file, (err, stat) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
      return;
    }
    if (stat.isDirectory()) return redirect(res, pathname + '/');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
}

// Cambia cuando se edita el mando: así los móviles saben que deben recargar.
function controllerVersion() {
  const dir = path.join(PUBLIC, 'controller');
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(html|js|css)$/.test(f));
  return String(Math.max(...files.map((f) => fs.statSync(path.join(dir, f)).mtimeMs)));
}

function redirect(res, location) {
  res.writeHead(302, { Location: location }).end();
}

// ------------------------------------------------------------ estado de sala
/** @type {Map<string, {id:string, slot:number, name:string, color:string, colorName:string, socketId:string|null, connected:boolean, ping:number|null, transport:string|null, motion:string|null, removeTimer:any}>} */
const players = new Map();
let screen = null; // socket de la pantalla activa
let lastUiAll = null; // último layout enviado a todos (para quien reconecta)
const lastUiByPlayer = new Map();

function hostId() {
  let best = null;
  for (const p of players.values()) {
    if (p.connected && (!best || p.slot < best.slot)) best = p;
  }
  return best?.id ?? null;
}

function publicPlayer(p, host) {
  return {
    id: p.id,
    slot: p.slot,
    name: p.name,
    color: p.color,
    colorName: p.colorName,
    connected: p.connected,
    isHost: p.id === host,
    ping: p.ping,
    transport: p.transport,
    motion: p.motion,
  };
}

function broadcastPlayers() {
  const host = hostId();
  const list = [...players.values()].sort((a, b) => a.slot - b.slot).map((p) => publicPlayer(p, host));
  screen?.emit('players', list);
  for (const p of players.values()) {
    if (p.socketId) io.to(p.socketId).emit('you', publicPlayer(p, host));
  }
}

function cleanName(raw, fallback) {
  const name = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12);
  return name || fallback;
}

function freeSlot() {
  const used = new Set([...players.values()].map((p) => p.slot));
  for (let i = 0; i < MAX_PLAYERS; i++) if (!used.has(i)) return i;
  return -1;
}

function sendCurrentUi(p) {
  if (!p.socketId) return;
  if (!screen) {
    io.to(p.socketId).emit('ui', { layout: 'noscreen' });
    return;
  }
  const ui = lastUiByPlayer.get(p.id) ?? lastUiAll;
  if (ui) io.to(p.socketId).emit('ui', ui);
}

// --------------------------------------------------------------- servidores
const certDir = path.join(ROOT, '.cert');
const tls = await loadOrCreateCert(certDir, ips);
const httpServer = http.createServer(serveStatic);
const httpsServer = https.createServer(tls, serveStatic);

const io = new Server({
  // Mensajes pequeños y frecuentes: mejor sin compresión.
  perMessageDeflate: false,
  httpCompression: false,
  pingInterval: 5000,
  pingTimeout: 8000,
  cors: { origin: true },
});
io.attach(httpServer);
io.attach(httpsServer);

io.on('connection', (socket) => {
  const auth = socket.handshake.auth || {};
  if (auth.role === 'screen') onScreen(socket);
  else onController(socket, auth);
});

/** Dirección y QR para los móviles. */
async function sendInfo(socket) {
  const qrSvg = await QRCode.toString(controllerUrl, { type: 'svg', margin: 1, color: { dark: '#14112a', light: '#ffffff' } });
  socket.emit('server:info', { controllerUrl, qrSvg, maxPlayers: MAX_PLAYERS, ips, httpsPort });
}

async function onScreen(socket) {
  if (screen && screen.id !== socket.id) {
    screen.emit('replaced');
    screen.disconnect(true);
  }
  screen = socket;
  lastUiAll = null;
  lastUiByPlayer.clear();
  console.log('🖥️  Pantalla conectada');

  await sendInfo(socket);
  broadcastPlayers();

  // La pantalla decide qué ve cada mando.
  socket.on('ui', (to, ui) => {
    if (to === 'all') {
      lastUiAll = ui;
      lastUiByPlayer.clear();
      const version = ui?.layout === 'lobby' ? controllerVersion() : null;
      for (const p of players.values()) {
        if (!p.socketId) continue;
        io.to(p.socketId).emit('ui', ui);
        if (version) io.to(p.socketId).emit('version', version);
      }
    } else {
      const p = players.get(to);
      if (!p) return;
      lastUiByPlayer.set(to, ui);
      if (p.socketId) io.to(p.socketId).emit('ui', ui);
    }
  });
  // Datos en vivo (objeto, posición, turbo…) sin cambiar el layout. No son
  // "volatile": en iPhone (HTTP) se perderían los que llegan justo tras un `ui`.
  socket.on('hud', (to, data) => {
    const p = players.get(to);
    if (p?.socketId) io.to(p.socketId).emit('hud', data);
  });
  socket.on('vibrate', (to, pattern) => {
    if (to === 'all') {
      for (const p of players.values()) if (p.socketId) io.to(p.socketId).volatile.emit('vibrate', pattern);
    } else {
      const p = players.get(to);
      if (p?.socketId) io.to(p.socketId).volatile.emit('vibrate', pattern);
    }
  });

  socket.on('disconnect', () => {
    if (screen?.id !== socket.id) return;
    screen = null;
    console.log('🖥️  Pantalla desconectada');
    for (const p of players.values()) if (p.socketId) io.to(p.socketId).emit('ui', { layout: 'noscreen' });
  });
}

function onController(socket, auth) {
  let player = auth.playerId ? players.get(String(auth.playerId)) : null;

  if (player) {
    // Reconexión: recupera su hueco y su color.
    clearTimeout(player.removeTimer);
    if (player.socketId && player.socketId !== socket.id) io.sockets.sockets.get(player.socketId)?.disconnect(true);
    player.socketId = socket.id;
    player.connected = true;
    if (auth.name) player.name = cleanName(auth.name, player.name);
  } else {
    const slot = freeSlot();
    if (slot < 0) {
      socket.emit('full', { maxPlayers: MAX_PLAYERS });
      socket.disconnect(true);
      return;
    }
    const id = typeof auth.playerId === 'string' && /^[\w-]{6,40}$/.test(auth.playerId) ? auth.playerId : `p-${Math.random().toString(36).slice(2, 10)}`;
    player = {
      id,
      slot,
      name: cleanName(auth.name, `Jugador ${slot + 1}`),
      color: COLORS[slot].hex,
      colorName: COLORS[slot].name,
      socketId: socket.id,
      connected: true,
      ping: null,
      transport: null,
      motion: null,
      removeTimer: null,
    };
    players.set(id, player);
    console.log(`📱 ${player.name} se une (${player.colorName})`);
  }

  const me = player;
  broadcastPlayers();
  sendCurrentUi(me);

  // Entradas del mando → pantalla. Los ejes van "volatile": si uno se pierde,
  // llega otro 20 ms después, no tiene sentido reenviarlo.
  socket.on('axis', (data) => {
    screen?.volatile.emit('input', me.id, data);
  });
  socket.on('btn', (data) => {
    screen?.emit('input', me.id, data);
  });
  // Medición de latencia: el móvil mide ida y vuelta con este ack.
  socket.on('p', (t, ack) => {
    if (typeof ack === 'function') ack(t);
  });
  socket.on('stats', (s) => {
    if (!s || typeof s !== 'object') return;
    me.ping = Number.isFinite(s.ping) ? Math.round(s.ping) : null;
    me.transport = s.transport === 'websocket' ? 'websocket' : 'polling';
    me.motion = ['tilt', 'touch', 'pending'].includes(s.motion) ? s.motion : null;
    screen?.volatile.emit('stats', me.id, { ping: me.ping, transport: me.transport, motion: me.motion });
  });
  socket.on('rename', (name) => {
    me.name = cleanName(name, me.name);
    broadcastPlayers();
  });

  socket.on('disconnect', () => {
    if (me.socketId !== socket.id) return; // ya reconectó por otro socket
    me.socketId = null;
    me.connected = false;
    broadcastPlayers();
    me.removeTimer = setTimeout(() => {
      players.delete(me.id);
      lastUiByPlayer.delete(me.id);
      console.log(`👋 ${me.name} se ha ido`);
      broadcastPlayers();
    }, RECONNECT_GRACE_MS);
  });
}

// Si un puerto está ocupado (p. ej. Tailscale usa el 8443), probamos el siguiente.
function listen(server, port, tries = 10) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      if (err.code === 'EADDRINUSE' && tries > 1) resolve(listen(server, port + 1, tries - 1));
      else reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port);
  });
}

const httpPort = await listen(httpServer, HTTP_PORT);
httpsPort = await listen(httpsServer, HTTPS_PORT);
const urlFor = (ip) => `https://${ip || '127.0.0.1'}:${httpsPort}/m/`;
controllerUrl = urlFor(ips[0]);

const line = '─'.repeat(58);
console.log(`\n${line}\n  🎮  RINCONITO listo\n${line}`);
console.log(`  Pantalla (abre en este ordenador):  http://localhost:${httpPort}`);
console.log(`  Mandos (móviles, misma Wi-Fi):      ${controllerUrl}`);
if (ips.length > 1) console.log(`  Otras IPs de este equipo: ${ips.slice(1).join(', ')}  (usa HOST_IP=… para elegir)`);
console.log(`  En el móvil acepta el aviso de seguridad (certificado propio).\n${line}\n`);

// Si el router cambia la IP del ordenador, el QR se actualiza solo.
async function watchIps() {
  const now = findIps();
  // Sin red un momento (Wi-Fi reconectando): esperamos a tener IP otra vez.
  if (now.length && now.join() !== ips.join()) {
    try {
      httpsServer.setSecureContext(await loadOrCreateCert(certDir, now));
      ips = now;
      controllerUrl = urlFor(ips[0]);
      console.log(`🌐 Nueva IP. Mandos: ${controllerUrl}`);
      if (screen) await sendInfo(screen);
    } catch (err) {
      console.error('No se pudo actualizar la IP:', err.message); // se reintenta en la próxima vuelta
    }
  }
  setTimeout(watchIps, 5000).unref();
}
if (!process.env.HOST_IP) setTimeout(watchIps, 5000).unref();
