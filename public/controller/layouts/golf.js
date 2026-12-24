// Mando de «Minigolf a Toda Leche»: el móvil es el palo.
//
// Siempre la misma pantalla (qué pasa, un círculo y un botón grande); lo que
// cambia es el estado: jugar, arena, agua, gaviota o esperar.
// Envía ejes {x, y} (y p = tirón, en táctil) y botones hit {p, a} / shake.
import { Whip } from '../whip.js';

const CSS = `
.golf { gap: 12px !important; transition: background .15s; }
.golf h2 { margin: 0; font-size: 34px; line-height: 1; }
.golf .say { margin: 0; font-size: 18px; font-weight: 800; min-height: 1.3em; }
.golf .dial { position: relative; flex: 0 0 auto; width: min(calc(76 * var(--w)), calc(40 * var(--h))); height: min(calc(76 * var(--w)), calc(40 * var(--h))); border-radius: 50%; border: 6px solid var(--pc); background: radial-gradient(circle, #3f8f4a 0%, #2a6b3a 62%, #1c4a2c 100%); touch-action: none; }
.golf .arrow { position: absolute; left: 50%; top: 50%; width: 20%; height: 44%; margin-left: -10%; transform-origin: 50% 0; }
.golf .arrow::before { content: ''; position: absolute; inset: 0; background: var(--pc); clip-path: polygon(30% 0, 70% 0, 70% 62%, 100% 62%, 50% 100%, 0 62%, 30% 62%); filter: drop-shadow(0 0 6px #0008); }
.golf .ball { position: absolute; left: 50%; top: 50%; width: 24%; height: 24%; margin: -12%; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff, #dfe6ee 60%, #9aa6b8); box-shadow: 0 6px 14px #0008; }
.golf .pic { position: absolute; inset: 0; display: grid; place-items: center; font-size: min(calc(34 * var(--w)), calc(18 * var(--h))); line-height: 1; }
.golf .bar { width: min(calc(76 * var(--w)), 320px); height: 16px; border-radius: 9px; background: #0007; overflow: hidden; }
.golf .bar i { display: block; height: 100%; width: 0; background: #ffe45c; }
.golf .action { min-height: calc(17 * var(--h)); font-size: 27px !important; }
.golf .action small { font-size: 15px; }
.golf .action.off { opacity: .35; }
.golf[data-st=arena] { background: #8a5a1c; } .golf[data-st=arena] .dial { background: radial-gradient(circle, #ffe0a0, #d99a45); animation: golfshake .1s infinite alternate; }
.golf[data-st=agua] { background: #0d4a78; } .golf[data-st=agua] .dial { background: radial-gradient(circle, #5fd0ff, #1470b0); }
.golf[data-st=gaviota] .dial { background: radial-gradient(circle, #cfeeff, #5aa8e0); }
.golf[data-st=dentro] { background: #1c6b3a; }
@keyframes golfshake { from { transform: translateX(-5px) rotate(-2deg) } to { transform: translateX(5px) rotate(2deg) } }
@media (orientation: landscape) {
  .golf { display: grid !important; grid-template-columns: auto 1fr; grid-template-rows: auto auto auto 1fr auto; column-gap: 18px !important; justify-items: center; align-items: center; }
  .golf .dial { grid-column: 1; grid-row: 1 / 6; width: calc(66 * var(--h)); height: calc(66 * var(--h)); } .golf > :not(.dial):not(style) { grid-column: 2; } .golf .action { width: 100%; height: 100%; min-height: 64px; }
}`;

export default function (api) {
  const { h } = api;
  const sensor = api.usingMotion();
  const title = h('h2', {}, '');
  const say = h('p', { class: 'say' }, '');
  const arrow = h('div', { class: 'arrow' });
  const ball = h('div', { class: 'ball' });
  const pic = h('div', { class: 'pic' }, '');
  const dial = h('div', { class: 'dial', id: 'golf-dial' }, arrow, ball, pic);
  const fill = h('i', {});
  const lbl = h('span', { class: 'lbl' }, '');
  const small = h('small', {}, '');
  const btn = api.pressButton(h('button', { class: 'pad action', id: 'golf-btn' }, lbl, small), { onDown: down, onUp: up });
  const el = h('section', { class: 'tilt golf' }, h('style', {}, CSS), title, say, dial, h('div', { class: 'bar' }, fill), btn, api.tools());

  let st = 'espera';
  let aim = 0;
  let aimed = false;
  const whip = new Whip(api.motion);
  let lock = null; // la puntería se congela al pulsar
  let drag = null;
  let vec = { x: 0, y: 0 };
  let pull = 0;
  let note = 0;
  let lastShake = 0;
  let hoyo = 0;
  let tiempo = '';

  const TEXT = {
    espera: () => ['Hoyo ' + (hoyo || ''), 'Mira la pantalla: ¿dónde está la bandera?', '', 'PREPÁRATE', ''],
    juega: () => (sensor ? ['¡DALE!', 'Inclina para apuntar', '', 'MANTÉN Y GOLPEA', 'toque corto = golpecito'] : ['¡DALE!', 'Arrastra hacia atrás y suelta', '', 'GOLPECITO', 'suave, para cuando estés cerca']),
    arena: () => ['¡ENTERRADA!', sensor ? '¡SACUDE EL MÓVIL!' : '¡Dale al botón sin parar!', '🏖️', '¡ESCARBA!', sensor ? 'o pulsa muchas veces' : ''],
    agua: () => ['¡CHOF!', 'Vuelves enseguida', '💦', '…', ''],
    dentro: () => ['¡DENTRO!', `${tiempo} segundos`, '⛳', '¡BIEN!', ''],
    gaviota: () => ['¡ERES GAVIOTA!', sensor ? 'Inclina para volar sobre los demás' : 'Arrastra para volar sobre los demás', '🐦', '¡PICOTAZO!', 'cuando estés encima de una bola'],
  };
  function paint() {
    const [a, b, c, d, e] = TEXT[st]();
    title.textContent = a;
    say.textContent = b;
    pic.textContent = c;
    lbl.textContent = d;
    small.textContent = e;
    el.dataset.st = st;
    const play = st === 'juega' || st === 'espera';
    arrow.style.display = ball.style.display = play ? '' : 'none';
    btn.classList.toggle('off', st === 'espera' || st === 'agua' || st === 'dentro');
    fill.style.width = '0';
  }
  function tell(text, ms = 900) {
    say.textContent = text;
    note = performance.now() + ms;
  }

  function hit(p) {
    // Hasta que no se apunta por primera vez, manda la flecha de la pantalla.
    api.emitBtn('hit', aimed ? { p, a: aim } : { p });
    api.buzz(p > 0.5 ? [15, 20, 50] : 20);
    fill.style.width = `${p * 100}%`;
    tell(p > 0.85 ? '¡LEÑAZO!' : p > 0.4 ? '¡Buen golpe!' : 'Suave…', 700);
  }

  function down() {
    if (st === 'gaviota' || st === 'arena') {
      api.emitBtn('hit', { p: 0 });
      return;
    }
    if (st !== 'juega') return;
    if (!sensor) return hit(0.1);
    lock = api.tilt();
    whip.start();
    lbl.textContent = '¡GOLPE DE MUÑECA!';
    small.textContent = 'sin soltar el móvil';
  }
  function up() {
    if (lock && st === 'juega') {
      const p = whip.release();
      if (p === 'weak') tell('Más seco: ¡golpe de muñeca!', 1400);
      else if (p) hit(p === 'tap' ? 0.1 : p);
    }
    lock = null;
    if (st === 'juega') [lbl.textContent, small.textContent] = TEXT.juega().slice(3);
  }

  // Táctil: tirachinas para pegar y palanca para volar.
  const move = (e) => {
    const r = dial.getBoundingClientRect();
    const k = r.width * 0.5;
    let x = (e.clientX - drag.x) / k;
    let y = (e.clientY - drag.y) / k;
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    if (st === 'gaviota') vec = { x, y };
    else {
      pull = Math.min(1, m);
      if (pull > 0.08) {
        vec = { x: -x / Math.min(m, 1), y: -y / Math.min(m, 1) };
        aim = Math.atan2(vec.y, vec.x);
        aimed = true;
      }
      fill.style.width = `${pull * 100}%`;
      ball.style.transform = `translate(${x * 130}%, ${y * 130}%)`;
    }
  };
  if (!sensor) {
    dial.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (drag) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      dial.setPointerCapture?.(e.pointerId);
      if (st === 'arena') api.emitBtn('shake');
    });
    dial.addEventListener('pointermove', (e) => drag?.id === e.pointerId && move(e));
    const end = (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      ball.style.transform = '';
      if (st === 'juega' && pull > 0.08 && e.type === 'pointerup') hit(Math.max(0.1, pull));
      pull = 0;
      vec = { x: 0, y: 0 };
    };
    dial.addEventListener('pointerup', end);
    dial.addEventListener('pointercancel', end);
  }
  paint();

  return {
    el,
    tick() {
      const now = performance.now();
      const v = sensor ? lock || api.tilt() : vec;
      if (sensor && Math.hypot(v.x, v.y) > 0.15 && !lock) {
        aim = Math.atan2(v.y, v.x);
        aimed = true;
      }
      const q = (n) => Math.round(n * 1000) / 1000;
      api.emitAxis(sensor ? { x: q(v.x), y: q(v.y) } : { x: q(v.x), y: q(v.y), p: q(pull) });
      arrow.style.transform = `rotate(${aim - Math.PI / 2}rad)`;
      if (note && now > note) {
        note = 0;
        paint();
      }
      if (!sensor) return;
      if (st === 'arena') {
        if (!api.motion.swing) api.motion.startSwing();
        const s = api.motion.swing.at(-1);
        if (s && now - s.t < 80 && now - lastShake > 110 && (s.rot > 220 || s.acc > 9)) {
          lastShake = now;
          api.emitBtn('shake');
          api.buzz(15);
        }
        return;
      }
      const p = lock && whip.poll();
      if (p) hit(p);
    },
    hud(d) {
      if (d.hoyo) hoyo = d.hoyo;
      if (d.time) tiempo = d.time;
      if (d.st && d.st !== st && TEXT[d.st]) {
        st = d.st;
        lock = null;
        note = 0;
        pull = 0;
        vec = { x: 0, y: 0 };
        paint();
        if (st === 'juega') api.buzz(60);
      }
      if (st === 'espera') title.textContent = TEXT.espera()[0];
      if (st === 'arena') fill.style.width = `${(d.dig || 0) * 100}%`;
      if (st === 'gaviota') btn.classList.toggle('off', !!d.cd);
    },
    destroy() {
      api.motion.endSwing?.();
    },
  };
}
