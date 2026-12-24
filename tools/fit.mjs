// ¿Caben todos los mandos? Abre cada uno en tamaños de móvil reales, con la
// barra del navegador puesta y quitada, y avisa si un botón o un texto se sale
// de la pantalla o se corta. Uso: node tools/fit.mjs [carpeta-capturas] [juego]
// Los juegos nuevos traen sus casos en `tools/smoke/<id>.mjs`: export const fit.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { chromium } from 'playwright-core';

const OUT = path.resolve(process.argv[2] || 'fit-shots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const [HTTP, HTTPS] = [await freePort(), await freePort()];
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: HTTP, HTTPS_PORT: HTTPS, HOST_IP: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((res) => server.stdout.on('data', (d) => String(d).includes('listo') && res()));

const SIZES = {
  'galaxy-barra': [360, 598], // Galaxy S con barra de direcciones y botones abajo
  'galaxy-completa': [360, 780],
  'galaxy-tumbado-barra': [740, 264],
  'galaxy-tumbado': [780, 360],
  'fold-cerrado': [280, 560],
  'ultra-barra': [412, 760],
};
const duelo = { layout: 'custom', name: 'duelo', pantalla: 1 };
const LAYOUTS = {
  lobby: [{ layout: 'lobby', focus: 'Minigolf a Toda Leche' }],
  resultados: [{ layout: 'results', place: 1, title: '¡La chola más rápida de Canarias! 🏆', text: '270½ puntos · 120 de 180 cholazos · 14 a nietos del vecino' }],
  mensaje: [{ layout: 'message', emoji: '🌴', title: 'Suelo resbaladizo', text: 'Las bolas ruedan el doble. ¡Cuidado con la fuerza!' }],
  volante: [{ layout: 'wheel', key: 'a' }, { pos: 2, of: 4, item: 'sandia', turbo: 2.4 }],
  'volante-cabras': [{ layout: 'wheel', key: 'b', mode: 'cabras' }, { pos: 2, of: 4 }],
  sumo: [{ layout: 'tilt', key: 'a', mode: 'ball', button: 'EMBESTIR', buttonHint: 'mantén para cargar · suelta', hint: 'Inclina el móvil para rodar' }],
  sabotaje: [{ layout: 'tilt', key: 'b', itemButton: true, button: 'PLÁTANO', buttonHint: '¡tírasela a la bola!', hint: 'Tira Kitatepalla · mueve tu mirilla inclinando' }],
  tirar: [{ layout: 'throw', key: 'a' }],
  golf: [{ layout: 'custom', name: 'golf', key: 'a' }, { st: 'juega', hoyo: 1 }],
  'golf-arena': [{ layout: 'custom', name: 'golf', key: 'b' }, { st: 'arena', dig: 0.5 }],
  cholas: [{ layout: 'custom', name: 'cholas', key: 'a', granny: 'Candelaria' }, { st: 'juega', pts: '120½', x: 3, sup: 1 }],
  elegir: [{ layout: 'custom', name: 'cabras', key: 'a' }, { rider: ['🥔', 'Papa arrugada'], goat: ['#5fcf4a', 'Verde lagarto'], hat: ['🎩', 'Cachorro canario'], ready: false, left: 20 }],
  'elegir-risco': [{ layout: 'custom', name: 'cabras', key: 'b', title: 'Elige tu cabra', rows: [['breed', 'Raza'], ['coat', 'Color'], ['gear', 'Accesorio']], hint: '' }, { breed: ['🌲', 'Tinerfeña del norte'], coat: ['#5fcf4a', 'Verde lagarto'], gear: ['🧙', 'Gnomo en la cabeza'], ready: false, left: 20 }],
  risco: [{ layout: 'custom', name: 'risco', key: 'a', mountain: 'Roque de Agando' }, { st: 'juega', hin: 1, pos: 2, alt: 1755, golpes: 3 }],
  'risco-cima': [{ layout: 'custom', name: 'risco', key: 'b', mountain: 'Roque de Agando' }, { st: 'cima', hin: 0, pos: 1, alt: 1813, golpes: 2 }],
  camarero: [{ layout: 'custom', name: 'camarero', key: 'a' }],
  laberinto: [{ layout: 'custom', name: 'laberinto', key: 'a' }],
  pesca: [{ layout: 'custom', name: 'pesca', key: 'a' }],
  'duelo-intro': [{ ...duelo, key: 'a', modo: 'intro' }],
  'duelo-ronda': [{ ...duelo, key: 'b', modo: 'ronda', r: '1-1', icon: '🔔', nombre: 'La palabra', regla: 'Solo vale MOJO. Ni COJO, ni ROJO, ni PIOJO.' }],
  'duelo-fin': [{ ...duelo, key: 'c', modo: 'fin', tono: 'tiro', titulo: '📵 A tu móvil se le fue la señal', grande: '1º', texto: '0,345 s', nota: 'Siguiente duelo en un momento' }],
};
const only = process.argv[3];
if (only) for (const k of Object.keys(LAYOUTS)) if (!k.includes(only)) delete LAYOUTS[k];
for (const f of fs.readdirSync('tools/smoke')) {
  if (!only || f === `${only}.mjs`) Object.assign(LAYOUTS, (await import(`./smoke/${f}`)).fit);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const bad = [];
let checks = 0;
/** Mira qué se sale, qué se corta y si se ha tenido que encoger mucho. */
const inspect = () => {
  const out = [];
  const el = document.querySelector('#view > *');
  const bar = document.querySelector('#bar').getBoundingClientRect();
  const k = Number(/scale\(([\d.]+)/.exec(el.style.transform)?.[1] || 1);
  for (const q of el.querySelectorAll('button, h1, h2, p, .dial, .field, .tilt-pad, .aim, .sling, .tray, .board')) {
    const r = q.getBoundingClientRect();
    if (!r.width || !r.height || q.hidden || getComputedStyle(q).display === 'none') continue;
    const name = q.id || q.className || q.tagName;
    if (r.left < -1.5 || r.right > innerWidth + 1.5 || r.bottom > innerHeight + 1.5 || r.top < bar.bottom - 1.5) out.push(`se sale: ${name} «${q.textContent.slice(0, 24)}»`);
    if (q.tagName === 'BUTTON' && (q.scrollWidth > q.clientWidth + 3 || q.scrollHeight > q.clientHeight + 3)) out.push(`texto cortado: ${name} «${q.textContent.slice(0, 24)}»`);
  }
  return { out, k };
};
await Promise.all(
  Object.entries(SIZES).map(async ([size, [width, height]]) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => bad.push(`${size}: ${e.message}`));
    // Sin pantalla completa: justo el caso en que la barra se queda.
    await page.addInitScript(() => (Element.prototype.requestFullscreen = () => Promise.reject(new Error('no'))));
    await page.goto(`http://localhost:${HTTP}/m/`);
    await page.waitForSelector('#name');
    for (const motion of [false, true]) {
      for (const [name, [ui, hud]] of Object.entries(LAYOUTS)) {
        await page.evaluate(([u, d, m]) => window.__mando.show(u, d, m), [ui, hud, motion]);
        await sleep(name.startsWith('lobby') ? 350 : 420);
        const { out, k } = await page.evaluate(inspect);
        checks++;
        for (const o of new Set(out)) bad.push(`${size} · ${name}${motion ? ' (sensor)' : ''}: ${o}`);
        if (k < 0.62) bad.push(`${size} · ${name}${motion ? ' (sensor)' : ''}: encogido al ${Math.round(k * 100)} %`);
        await page.screenshot({ path: path.join(OUT, `${size}-${name}${motion ? '-sensor' : ''}.png`) });
      }
    }
  }),
);
await browser.close();
server.kill();
if (!checks) bad.push(`no hay ningún mando que mirar para «${only}»`);
console.log(`${checks} pantallas miradas`);
console.log(bad.length ? `❌ ${bad.length}\n  - ${bad.join('\n  - ')}` : '✅ Todo cabe');
process.exit(bad.length ? 1 : 0);
