// Mando de «A por Morenas»: palanca para correr y botón de lazo. Con una morena
// enganchada, todo el mando pasa a ser para tirar: deslizar hacia abajo en verde
// y quieta en rojo.
// Envía el eje { x, y } sin parar, `lazo` y `tira`.
const CSS = `
.mor { gap: 12px !important; padding-bottom: 14px !important; }
.mor .top { width: 100%; text-align: center; }
.mor h2 { margin: 0; font-size: 26px; line-height: 1.1; min-height: 1.1em; }
.mor .say { margin: 2px 0 0; font-size: 17px; font-weight: 800; min-height: 1.3em; opacity: .95; }
.mor .play { position: relative; flex: 1; width: 100%; min-height: 0; display: flex; flex-direction: column; gap: 12px; touch-action: none; }
.mor .field { position: relative; flex: 1; min-height: 0; width: 100%; border-radius: 26px; border: 5px solid var(--pc); background: radial-gradient(circle at 50% 55%, #2fb9c9, #0b5570 78%); overflow: hidden; touch-action: none; }
.mor .base, .mor .knob { position: absolute; left: 0; top: 0; border-radius: 50%; pointer-events: none; will-change: transform; }
.mor .base { width: 190px; height: 190px; margin: -95px; border: 6px solid #ffffff66; background: #ffffff1f; }
.mor .knob { width: 92px; height: 92px; margin: -46px; background: var(--pc); border: 6px solid #fff; box-shadow: 0 6px 0 #0005; }
.mor .tip { position: absolute; left: 0; right: 0; top: 10px; font-weight: 900; font-size: min(22px, calc(5.6 * var(--w))); text-align: center; pointer-events: none; text-shadow: 0 2px 6px #0009; }
.mor #mor-lazo { flex: 0 0 auto; width: 100%; height: calc(25 * var(--h)); min-height: 0; margin: 0; padding: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: min(38px, calc(9.4 * var(--w))); line-height: 1.1; background: #2a2348; color: #fff; }
.mor #mor-lazo small { font-size: 16px; }
.mor[data-st=quieta] #mor-lazo { background: #6a5320; }
.mor[data-st=ya] #mor-lazo { background: #ffe45c; color: #1a1030; animation: morya .28s infinite alternate; }
.mor[data-st=salpica] #mor-lazo { background: #2f9fe0; }
.mor .tug { position: absolute; inset: 0; border-radius: 26px; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; font-weight: 900; overflow: hidden; pointer-events: none; }
.mor[data-st=tira] .tug, .mor[data-st=aguanta] .tug { display: flex; }
.mor[data-st=tira] .tug { background: #25e07a; color: #04260f; }
.mor[data-st=aguanta] .tug { background: #e0263c; color: #fff; }
.mor[data-st=tira] .field, .mor[data-st=aguanta] .field, .mor[data-st=tira] #mor-lazo, .mor[data-st=aguanta] #mor-lazo { visibility: hidden; }
.mor .tug b { font-size: min(74px, calc(16 * var(--w)), calc(17 * var(--h))); line-height: 1; }
.mor .tug i { font-style: normal; font-size: min(110px, calc(19 * var(--h))); line-height: 1; }
.mor[data-st=tira] .tug i { animation: mordown .5s infinite ease-in; } .mor[data-st=aguanta] .tug b { animation: mortem .08s infinite alternate; }
.mor .tug span { font-size: 19px; }
.mor .tug em { position: absolute; left: 0; bottom: 0; height: 16px; width: 100%; background: #0005; transform-origin: 0 50%; }
.mor .pips { display: flex; gap: 5px; width: 84%; max-width: 420px; } .mor .pips u { flex: 1; height: 16px; border-radius: 6px; background: #0004; } .mor .pips u.on { background: #fff37a; box-shadow: 0 0 0 2px #0006; }
.mor.dado .tug { filter: brightness(1.5); }
.mor[data-st=culo] .field, .mor[data-st=pata] .field { border-color: #ff4757; filter: saturate(.4) brightness(.7); }
.mor[data-st=culo], .mor[data-st=pata] { background: #6b1f2f; }
.mor[data-st=bien] .field { border-color: #ffe45c; }
.mor[data-st=espera] .play { opacity: .55; }
@keyframes morya { from { filter: brightness(1) } to { filter: brightness(1.25); transform: scale(1.025) } }
@keyframes mordown { from { transform: translateY(-28%) } to { transform: translateY(28%) } }
@keyframes mortem { from { transform: translateX(-4px) } to { transform: translateX(4px) } }
@media (orientation: landscape) {
  #view > .mor { display: grid; grid-template: "t" auto "p" 1fr "r" auto / 1fr; gap: 6px !important; padding-block: 6px !important; }
  .mor .top { display: flex; gap: 14px; justify-content: center; align-items: baseline; } .mor h2 { font-size: 20px; } .mor .say { font-size: 15px; margin: 0; }
  .mor .play { flex-direction: row; height: 100%; } .mor .field { height: 100%; width: auto; flex: 1.25; } .mor #mor-lazo { flex: 1; width: auto; height: 100%; font-size: 30px; }
  .mor .base { width: 130px; height: 130px; margin: -65px; } .mor .knob { width: 68px; height: 68px; margin: -34px; }
  .mor .tug { flex-direction: row; flex-wrap: wrap; column-gap: 24px; } .mor .tug i { font-size: calc(24 * var(--h)); }
}`;

const FIGHT = new Set(['tira', 'aguanta']);

export default function (api, ui) {
  const { h } = api;
  const title = h('h2', {}, '');
  const say = h('p', { class: 'say' }, '');
  const base = h('div', { class: 'base' });
  const knob = h('div', { class: 'knob' });
  const field = h('div', { class: 'field', id: 'mor-field' }, base, knob, h('div', { class: 'tip' }, 'ARRASTRA PARA CORRER'));
  const lbl = h('span', { class: 'lbl' }, '');
  const small = h('small', {}, '');
  const btn = api.pressButton(h('button', { class: 'pad', id: 'mor-lazo' }, lbl, small), { onDown: () => !FIGHT.has(last.st) && api.emitBtn('lazo') });
  const icon = h('i', {}, '');
  const big = h('b', {}, '');
  const sub = h('span', {}, '');
  const pips = h('div', { class: 'pips' });
  const left = h('em', {});
  const tug = h('div', { class: 'tug', id: 'mor-tug' }, icon, big, sub, pips, left);
  const play = h('div', { class: 'play', id: 'mor-play' }, field, btn, tug);
  // Aquí no se inclina nada: de la fila de siempre solo sirve «Menú».
  const row = api.tools();
  for (const b of [...row.children]) if (!/Menú/.test(b.textContent)) b.remove();
  const el = h('section', { class: 'tilt mor' }, h('style', {}, CSS), h('div', { class: 'top' }, title, say), play, row.children.length > 0 && row);

  let last = {};
  let ev = null;
  let note = 0;
  let stick = null; // { id, x, y } dedo de la palanca y su centro
  let vec = { x: 0, y: 0 };
  const pulls = new Map(); // dedos que tiran: { top, armed }
  let flash = 0;

  const put = (o, x, y) => (o.style.transform = `translate(${x}px, ${y}px)`);
  const rest = () => {
    vec = { x: 0, y: 0 };
    const [x, y] = [field.clientWidth / 2, field.clientHeight * 0.55];
    put(base, x, y);
    put(knob, x, y);
  };
  function tell(text, ms = 1600) {
    say.textContent = text;
    note = performance.now() + ms;
  }
  function paint() {
    const st = last.st || 'espera';
    el.dataset.st = st;
    const pts = `${last.pts ?? 0} ${last.pts === 1 ? 'punto' : 'puntos'}`;
    title.textContent = { espera: ui.fisher || 'A por morenas', culo: '¡COLETAZO!', pata: '¡MORDISCO!', bien: `¡PAL BALDE! · ${pts}` }[st] || pts;
    if (!note) say.textContent = { espera: 'Mira la tele', corre: 'Busca una morena', quieta: 'Espera a que saque la cabeza', ya: '¡Cabeza fuera!', salpica: 'Tienes a otra al lado', tira: 'Desliza hacia abajo', aguanta: 'No toques nada' }[st] || '';
    const [a, b] = { ya: ['🪢 ¡LAZO YA!', '¡tiene la cabeza fuera!'], quieta: ['🪢 ESPERA…', 'aún no asoma la cabeza'], salpica: ['💦 ¡SALPICA!', 'empuja a la de al lado'] }[st] || ['🪢 LAZO', 'acércate a una morena'];
    lbl.textContent = a;
    small.textContent = b;
    if (!FIGHT.has(st)) return;
    const go = st === 'tira';
    icon.textContent = go ? '⬇\uFE0E' : '✋';
    big.textContent = go ? '¡TIRA!' : '¡AGUANTA!';
    sub.textContent = go ? '¡desliza hacia abajo, rápido!' : last.ag === 1 ? '¡al lazo le queda un fallo!' : 'está forcejeando: no tires';
    if (pips.childElementCount !== last.de) pips.replaceChildren(...Array.from({ length: last.de || 0 }, () => h('u', {})));
    [...pips.children].forEach((u, i) => u.classList.toggle('on', i < last.n));
  }

  // ------------------------------------------------------------------- dedos
  const aim = (e) => {
    const r = field.getBoundingClientRect();
    const R = base.offsetWidth * 0.42 || 70;
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    let [dx, dy] = [x - stick.x, y - stick.y];
    const m = Math.hypot(dx, dy);
    if (m > R) {
      // La palanca sigue al dedo: nunca se queda corta.
      stick.x += dx * (1 - R / m);
      stick.y += dy * (1 - R / m);
      dx *= R / m;
      dy *= R / m;
    }
    vec = { x: Math.round((dx / R) * 100) / 100, y: Math.round((dy / R) * 100) / 100 };
    put(base, stick.x, stick.y);
    put(knob, stick.x + dx, stick.y + dy);
  };
  const seat = (e) => {
    const r = field.getBoundingClientRect();
    stick = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top };
    aim(e);
  };
  play.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (FIGHT.has(last.st)) {
      play.setPointerCapture?.(e.pointerId);
      pulls.set(e.pointerId, { top: e.clientY, armed: true });
    } else if (!stick && field.contains(e.target)) {
      play.setPointerCapture?.(e.pointerId);
      seat(e);
    }
  });
  play.addEventListener('pointermove', (e) => {
    if (!FIGHT.has(last.st)) {
      pulls.delete(e.pointerId);
      if (stick?.id === e.pointerId) stick.lost ? seat(e) : aim(e);
      return;
    }
    // Vale el mismo dedo con el que venía corriendo, y subir y bajar sin levantarlo.
    if (!e.buttons && e.pointerType === 'mouse') return;
    const q = pulls.get(e.pointerId) || { top: e.clientY, armed: true };
    pulls.set(e.pointerId, q);
    const need = Math.max(26, Math.min(60, play.clientHeight * 0.09));
    if (q.armed) {
      q.top = Math.min(q.top, e.clientY);
      if (e.clientY - q.top < need) return;
      q.armed = false;
      q.low = e.clientY;
      api.emitBtn('tira');
      api.buzz(last.st === 'tira' ? 18 : [40, 30, 40]);
      el.classList.add('dado');
      flash = performance.now() + 90;
    } else {
      q.low = Math.max(q.low, e.clientY);
      if (q.low - e.clientY > 14) Object.assign(q, { armed: true, top: e.clientY });
    }
  });
  const end = (e) => {
    pulls.delete(e.pointerId);
    if (stick?.id !== e.pointerId) return;
    stick = null;
    rest();
  };
  play.addEventListener('pointerup', end);
  play.addEventListener('pointercancel', end);
  play.addEventListener('lostpointercapture', end);
  paint();
  const ro = new ResizeObserver(() => !stick && rest());
  ro.observe(field);

  return {
    el,
    tick() {
      const now = performance.now();
      if (note && now > note) {
        note = 0;
        paint();
      }
      if (flash && now > flash) {
        flash = 0;
        el.classList.remove('dado');
      }
      api.emitAxis(FIGHT.has(last.st) ? { x: 0, y: 0 } : vec);
    },
    hud(d) {
      const was = last.st;
      last = { ...last, ...d };
      if (d.ev != null && d.ev !== ev) {
        if (ev != null && d.msg) tell(d.msg);
        ev = d.ev;
      }
      if (FIGHT.has(last.st) && last.st !== was) {
        // Barra con lo que queda de verde o de rojo.
        left.getAnimations?.().forEach((a) => a.cancel());
        left.animate?.([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: last.dur || 1000, fill: 'forwards' });
        if (stick) stick.lost = true; // al soltarla, la palanca se recentra bajo el dedo
        vec = { x: 0, y: 0 };
      }
      paint();
    },
    destroy() {
      ro.disconnect();
    },
  };
}
