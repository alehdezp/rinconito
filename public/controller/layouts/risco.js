// Mando de «Cabra al Risco»: deslizar hacia la repisa, un botón que cambia (súper
// brinco o bandera) y otro para tirar piedras.
// Envía `salta` { a, l } (a: 0 = arriba, + = derecha; l: largo del gesto, 0..1),
// `dibuja` con lo mismo mientras se arrastra, `suelta` si se anula, `accion` y `piedra`.
const CSS = `
.ris { gap: 12px !important; padding-bottom: 14px !important; }
.ris .top { width: 100%; text-align: center; }
.ris h2 { margin: 0; font-size: 26px; line-height: 1.1; min-height: 1.1em; }
.ris .say { margin: 2px 0 0; font-size: 17px; font-weight: 800; min-height: 1.3em; opacity: .9; }
.ris .field { position: relative; flex: 1; width: 100%; min-height: 0; border-radius: 26px; border: 5px solid var(--pc); background: linear-gradient(#5aa9d6, #a9d8e8 45%, #7a6a58 45.5%, #4a3d38); touch-action: none; overflow: hidden; }
.ris .field svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.ris .field line { stroke: var(--pc); stroke-width: 16; stroke-linecap: round; opacity: .85; }
.ris .goat { position: absolute; left: 0; top: 0; width: 72px; font-size: 62px; line-height: 72px; text-align: center; pointer-events: none; will-change: transform; }
.ris .tip { position: absolute; inset: 0 0 32%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-weight: 900; font-size: min(26px, calc(6.6 * var(--w))); text-align: center; pointer-events: none; text-shadow: 0 2px 6px #0009; }
.ris .tip small { font-size: 16px; font-weight: 700; }
.ris .field.on .tip { opacity: .15; }
.ris .keys { flex: 0 0 auto; display: flex; gap: 12px; width: 100%; height: calc(17 * var(--h)); min-height: 84px; }
.ris .keys button { flex: 1; min-width: 0; height: 100%; min-height: 0; padding: 6px; font-size: min(22px, calc(5.2 * var(--w))); line-height: 1.1; background: #2a2348; color: #fff; }
.ris #ris-stone { background: #c98a5a; color: #1a0f08; }
.ris[data-st=cima] #ris-stone, .ris[data-st=arriba] #ris-stone { display: none; }
.ris .keys small { font-size: 13px; }
.ris #ris-btn.ya { background: #a6ff6b; color: #12240a; animation: risya .35s infinite alternate; }
.ris[data-st=cima] #ris-btn { background: #ffd400; color: #14213a; font-size: min(28px, calc(7 * var(--w))); animation: risya .3s infinite alternate; }
.ris[data-st=cima] .field { border-color: #ffd400; } .ris[data-st=cima] .tip { font-size: min(38px, calc(9.5 * var(--w))); } .ris[data-st=cima] .goat { opacity: 0; }
.ris .keys .no { opacity: .4; }
.ris[data-st=espera] .field, .ris[data-st=cae] .field { opacity: .45; }
.ris[data-st=cae] { background: #6b1f2f; } .ris.tiembla .field { animation: ristem .09s infinite alternate; border-color: #ff4757; }
@keyframes risya { from { filter: brightness(1) } to { filter: brightness(1.3); transform: scale(1.02) } }
@keyframes ristem { from { transform: translateX(-4px) } to { transform: translateX(4px) } }
@media (orientation: landscape) {
  #view > .ris { display: grid; grid-template: "f t" auto "f b" 1fr "f r" auto / 2fr 1fr; gap: 10px !important; }
  .ris .field { grid-area: f; height: 100%; } .ris .top { grid-area: t; } .ris .keys { grid-area: b; height: 100%; flex-direction: column; } .ris .row { grid-area: r; } .ris h2 { font-size: 20px; } .ris .say { font-size: 14px; }
}`;

export default function (api, ui) {
  const { h } = api;
  const title = h('h2', {}, '');
  const say = h('p', { class: 'say' }, '');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  svg.append(line);
  const goat = h('div', { class: 'goat' }, '🐐');
  const tipBig = h('span', {}, '');
  const tipSmall = h('small', {}, '');
  const field = h('div', { class: 'field', id: 'ris-field' }, h('div', { class: 'tip' }, tipBig, tipSmall), svg, goat);
  const lbl = h('span', { class: 'lbl' }, '');
  const small = h('small', {}, '');
  const btn = api.pressButton(h('button', { class: 'pad', id: 'ris-btn' }, lbl, small), { onDown: () => api.emitBtn('accion') });
  const stoneL = h('span', { class: 'lbl' }, '🪨 PIEDRA');
  const stoneS = h('small', {}, '');
  const stone = api.pressButton(h('button', { class: 'pad', id: 'ris-stone' }, stoneL, stoneS), { onDown: () => api.emitBtn('piedra') });
  // Aquí no se inclina nada: de la fila de siempre solo sirve «Menú».
  const row = api.tools();
  for (const b of [...row.children]) if (!/Menú/.test(b.textContent)) b.remove();
  const el = h('section', { class: 'tilt ris' }, h('style', {}, CSS), h('div', { class: 'top' }, title, say), field, h('div', { class: 'keys' }, btn, stone), row.children.length > 0 && row);

  let last = {};
  let ev = null;
  let note = 0;
  let finger = null;
  let from = null;
  let to = null;
  let box = null;
  let drawn = false;
  const place = (x, y) => (goat.style.transform = `translate(${x - 36}px, ${y - 36}px)`);
  const rest = () => {
    place(field.clientWidth / 2, field.clientHeight * 0.8);
    for (const k of ['x1', 'y1', 'x2', 'y2']) line.setAttribute(k, -99);
  };
  function tell(text, ms = 1300) {
    say.textContent = text;
    note = performance.now() + ms;
  }
  function paint() {
    const st = last.st || 'espera';
    el.dataset.st = st;
    el.classList.toggle('tiembla', st === 'juega' && !!last.tiembla);
    title.textContent = { espera: ui.mountain, juega: `${last.pos}ª · ${last.alt} m`, cae: '¡TE DESPEÑAS!', cima: '¡LA CIMA!', arriba: `¡${last.lugar}ª EN LLEGAR!` }[st] || '';
    if (!note) say.textContent = { espera: 'Mira la tele y elige camino', juega: last.tiembla ? '¡Salta ya, que no aguantas!' : 'Desliza hacia una repisa', cae: 'Vuelves a la última repisa ancha', cima: '¡Aún no has ganado!', arriba: 'Bandera clavada. ¡A mirar!' }[st] || '';
    tipBig.textContent = st === 'cima' ? '👆 ¡TOCA, TOCA!' : st === 'arriba' ? '🚩' : 'DESLIZA PARA SALTAR';
    tipSmall.textContent = st === 'cima' ? 'en cualquier sitio, para clavar la bandera' : st === 'arriba' ? '' : 'corto = cerca · largo = lejos';
    const [a, b] = {
      cima: ['🚩 ¡CLÁVALA!', last.golpes === 1 ? '¡falta 1 golpe!' : `faltan ${last.golpes} golpes`],
      arriba: ['🚩 ¡CLAVADA!', 'espera a las demás'],
    }[st] || (last.hin ? ['🌿 ¡SÚPER BRINCO!', st === 'cae' ? '¡púlsalo y te salvas!' : 'también te salva'] : ['SÚPER BRINCO', 'busca hinojo 🌿']);
    lbl.textContent = a;
    small.textContent = b;
    btn.classList.toggle('ya', !!last.hin && (st === 'juega' || st === 'cae'));
    btn.classList.toggle('no', st === 'arriba');
    stone.classList.toggle('no', st !== 'juega' || last.cd > 0);
    stoneS.textContent = last.cd > 0 ? `en ${last.cd} s` : 'rompe el camino de otra';
  }
  const read = () => {
    const [x, y] = [to.x - from.x, to.y - from.y];
    const d = Math.hypot(x, y);
    const size = Math.min(box.width, box.height);
    if (d < Math.max(20, size * 0.08)) return null;
    const q = (n) => Math.round(n * 1000) / 1000;
    return { a: q(Math.atan2(x, -y)), l: q(Math.min(1, d / (size * 0.62))) };
  };
  const at = (e) => ({ x: e.clientX - box.left, y: e.clientY - box.top });
  field.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (last.st === 'cima') {
      // Aquí cada toque es un golpe, sin tener que apuntar a nada.
      api.emitBtn('accion');
      api.buzz(25);
      return;
    }
    if (finger != null || last.st !== 'juega') return;
    finger = e.pointerId;
    field.setPointerCapture?.(finger);
    box = field.getBoundingClientRect();
    from = to = at(e);
    place(from.x, from.y);
    field.classList.add('on');
  });
  field.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    to = at(e);
    place(to.x, to.y);
    for (const [k, v] of [['x1', from.x], ['y1', from.y], ['x2', to.x], ['y2', to.y]]) line.setAttribute(k, v.toFixed(0));
  });
  const end = (e) => {
    if (e.pointerId !== finger) return;
    finger = null;
    field.classList.remove('on');
    if (e.type === 'pointerup') to = at(e);
    const g = e.type === 'pointerup' ? read() : null;
    if (g) {
      api.emitBtn('salta', g);
      api.buzz(18);
    } else {
      if (drawn) api.emitBtn('suelta');
      if (e.type === 'pointerup') tell('Desliza más largo');
    }
    drawn = false;
    rest();
  };
  field.addEventListener('pointerup', end);
  field.addEventListener('pointercancel', end);
  field.addEventListener('lostpointercapture', end);
  paint();
  const ro = new ResizeObserver(() => finger == null && rest());
  ro.observe(field);

  return {
    el,
    tick() {
      if (note && performance.now() > note) {
        note = 0;
        paint();
      }
      const g = finger != null && read();
      if (!g) return;
      drawn = true;
      api.emitAxis({ b: 'dibuja', ...g });
    },
    hud(d) {
      last = { ...last, ...d };
      if (d.ev != null && d.ev !== ev) {
        if (ev != null && d.msg) tell(d.msg);
        ev = d.ev;
      }
      paint();
    },
    destroy() {
      ro.disconnect();
    },
  };
}
