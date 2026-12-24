// Mando de «Cholazo Limpio»: arriba se desliza para tirar y abajo está el súper.
//
// Envía `tira` { a, c }: a = dirección del dedo (0 = arriba, + = derecha) y
// c = cuánto se curva al final. Mientras se arrastra manda `dibuja` con lo
// mismo, para que la pantalla enseñe por dónde irá la chola.
const CSS = `
.chl { gap: 12px !important; padding-bottom: 14px; }
.chl .top { width: 100%; text-align: center; }
.chl h2 { margin: 0; font-size: 26px; line-height: 1.1; min-height: 1.1em; }
.chl .say { margin: 2px 0 0; font-size: 17px; font-weight: 800; min-height: 1.3em; opacity: .9; }
.chl .field { position: relative; flex: 1; width: 100%; min-height: 0; border-radius: 26px; border: 5px solid var(--pc); background: radial-gradient(circle at 50% 100%, #4a3f7c, #1d1838 75%); touch-action: none; overflow: hidden; }
.chl .field svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.chl .field path { fill: none; stroke: var(--pc); stroke-width: 16; stroke-linecap: round; stroke-linejoin: round; opacity: .8; }
.chl .shoe { position: absolute; left: 0; top: 0; font-size: 72px; line-height: 1; pointer-events: none; will-change: transform; }
.chl .tip { position: absolute; inset: 0 0 30%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-weight: 900; font-size: 27px; text-align: center; pointer-events: none; opacity: .75; }
.chl .tip small { font-size: 16px; font-weight: 700; }
.chl .tip b { font-size: 46px; line-height: 1; animation: chlup 1s infinite ease-in-out; }
.chl .field.on .tip { opacity: .12; }
.chl #chl-super { position: relative; overflow: hidden; flex: 0 0 auto; width: 100%; height: calc(17 * var(--h)); min-height: 0; margin: 0; padding: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: min(27px, calc(7.4 * var(--w))); background: #2a2348; color: #fff; box-shadow: none; }
.chl #chl-super > * { position: relative; } .chl #chl-super small { font-size: 15px; }
.chl #chl-super i { position: absolute; inset: 0 auto 0 0; width: 0; background: #ff9f1c; transition: width .15s; }
.chl #chl-super.ya { background: #ffe45c; color: #1a1030; animation: chlya .35s infinite alternate; } .chl #chl-super.ya i { display: none; }
.chl[data-st=espera] .field, .chl[data-st=espera] #chl-super { opacity: .45; }
@keyframes chlya { from { filter: brightness(1) } to { filter: brightness(1.35); transform: scale(1.02) } }
@keyframes chlup { from { transform: translateY(35%) } to { transform: translateY(-35%) } }
@media (orientation: landscape) {
  .chl { display: grid !important; grid-template: "f t" auto "f s" 1fr "f r" auto / 2fr 1fr; gap: 10px !important; }
  .chl .field { grid-area: f; height: 100%; } .chl .top { grid-area: t; } .chl #chl-super { grid-area: s; height: 100%; } .chl .row { grid-area: r; } .chl h2 { font-size: 20px; } .chl .say { font-size: 14px; }
}`;

const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const angle = (p, q) => Math.atan2(q.x - p.x, p.y - q.y);

/** Trazo → { a, c }, o null si es demasiado corto. `size` = ancho de la zona. */
export function readSwipe(pts, size) {
  // Solo cuenta el final del trazo: así se puede corregir sin levantar el dedo.
  const cut = [pts.at(-1)];
  const along = [0];
  for (let i = pts.length - 2; i >= 0 && along.at(-1) < size * 0.85; i--) {
    along.push(along.at(-1) + Math.hypot(pts[i].x - cut.at(-1).x, pts[i].y - cut.at(-1).y));
    cut.push(pts[i]);
  }
  const len = along.at(-1);
  if (len < Math.max(24, size * 0.09)) return null;
  const at = (back) => {
    const s = len * back;
    let i = 1;
    while (i < along.length - 1 && along[i] < s) i++;
    const k = (s - along[i - 1]) / (along[i] - along[i - 1] || 1);
    return { x: cut[i - 1].x + (cut[i].x - cut[i - 1].x) * k, y: cut[i - 1].y + (cut[i].y - cut[i - 1].y) * k };
  };
  const whole = angle(at(1), at(0));
  const start = angle(at(1), at(0.5));
  const turn = wrap(angle(at(0.28), at(0)) - start);
  // El pulgar ya dibuja un arco sin querer: por debajo de unos 23° va recta.
  const extra = Math.abs(turn) - 0.4;
  if (extra <= 0) return { a: whole, c: 0 };
  return { a: whole + wrap(start - whole) * Math.min(1, extra / 0.35), c: Math.sign(turn) * Math.min(2, 0.4 + extra * 1.25) };
}

export default function (api, ui) {
  const { h } = api;
  const title = h('h2', {}, '');
  const say = h('p', { class: 'say' }, '');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.append(line);
  const shoe = h('div', { class: 'shoe' }, '🩴');
  const field = h('div', { class: 'field', id: 'chl-field' }, h('div', { class: 'tip' }, h('b', {}, '👆'), 'DESLIZA PARA TIRAR', h('small', {}, 'curva al final y la chola gira ↪')), svg, shoe);
  const bar = h('i', {});
  const lbl = h('span', { class: 'lbl' }, '');
  const small = h('small', {}, '');
  const sup = api.pressButton(h('button', { class: 'pad', id: 'chl-super' }, bar, lbl, small), { onDown: () => api.emitBtn('super') });
  // Aquí no se inclina nada: de la fila de siempre solo sirve «Menú».
  const row = api.tools();
  for (const b of [...row.children]) if (!/Menú/.test(b.textContent)) b.remove();
  const el = h('section', { class: 'tilt chl' }, h('style', {}, CSS), h('div', { class: 'top' }, title, say), field, sup, row.children.length > 0 && row);

  let last = {};
  let ev = null;
  let note = 0;
  let finger = null;
  let pts = [];
  let box = null;
  let drawn = false;
  const place = (x, y, turn = 0) => (shoe.style.transform = `translate(${x - 36}px, ${y - 36}px) rotate(${turn}rad)`);
  const rest = () => {
    const r = field.getBoundingClientRect();
    shoe.getAnimations?.().forEach((a) => a.cancel());
    place(r.width / 2, r.height * 0.8);
    line.setAttribute('d', '');
  };

  function tell(text, ms = 1100) {
    say.textContent = text;
    note = performance.now() + ms;
  }
  function paint() {
    const play = last.st === 'juega';
    el.dataset.st = play ? 'juega' : 'espera';
    title.textContent = play ? `${last.pts ?? 0} puntos${last.x > 1 ? ` · 🔥×${last.x}` : ''}` : `Eres ${ui.granny || 'la abuela'}`;
    if (!note) say.textContent = !play ? 'Tus nietos llevan tu color' : last.sup < 0 ? 'Desliza para cambiar de nieto' : 'Desliza hacia tu nieto';
    const ya = play && last.sup >= 1;
    sup.classList.toggle('ya', ya);
    bar.style.width = `${Math.max(0, last.sup || 0) * 100}%`;
    lbl.textContent = last.sup < 0 ? '¡FUM, FUM, FUM!' : ya ? '💥 ¡SÚPER CHOLAZO!' : 'SÚPER CHOLAZO';
    small.textContent = last.sup < 0 ? '' : ya ? '¡PÚLSALO YA!' : 'tira cholas para cargarlo';
  }

  const add = (e) => {
    const p = { x: e.clientX - box.left, y: e.clientY - box.top };
    const q = pts.at(-1);
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 2) pts.push(p);
  };
  // Hacia atrás no hay nietos: ese gesto no gasta chola.
  const read = () => {
    const g = pts.length > 1 && readSwipe(pts, Math.min(box.width, box.height));
    if (!g || Math.abs(g.a) > 1.75) return g ? 'atras' : null;
    const q = (n) => Math.round(n * 1000) / 1000;
    return { a: q(Math.max(-1.5, Math.min(1.5, g.a))), c: q(g.c) };
  };
  field.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (finger != null || last.st !== 'juega') return;
    finger = e.pointerId;
    field.setPointerCapture?.(finger);
    box = field.getBoundingClientRect();
    pts = [];
    add(e);
    rest();
    place(pts[0].x, pts[0].y);
    field.classList.add('on');
  });
  field.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    // Los gestos rápidos traen varios puntos por aviso.
    const list = e.getCoalescedEvents?.() || [];
    for (const q of list.length ? list : [e]) add(q);
    const p = pts.at(-1);
    place(p.x, p.y);
    line.setAttribute('d', `M${pts.slice(-60).map((q) => `${q.x.toFixed(0)} ${q.y.toFixed(0)}`).join('L')}`);
  });
  const end = (e) => {
    if (e.pointerId !== finger) return;
    finger = null;
    field.classList.remove('on');
    if (e.type === 'pointerup') add(e);
    const g = e.type === 'pointerup' ? read() : null;
    if (!g || g === 'atras') {
      if (drawn) api.emitBtn('suelta');
      if (e.type === 'pointerup') tell(g ? 'Desliza hacia arriba' : 'Desliza más largo');
      rest();
    } else {
      api.emitBtn('tira', g);
      api.buzz(g.c ? [15, 25, 35] : 20);
      line.setAttribute('d', '');
      const p = pts.at(-1);
      const out = g.a + g.c;
      shoe.animate?.([{ transform: shoe.style.transform }, { transform: `translate(${p.x - 36 + Math.sin(out) * 700}px, ${p.y - 36 - Math.cos(out) * 700}px) rotate(12rad)` }], { duration: 260 }).finished.then(() => finger == null && rest(), () => {});
    }
    drawn = false;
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
      if (finger == null) return;
      const g = read();
      if (g && g !== 'atras') {
        drawn = true;
        api.emitAxis({ b: 'dibuja', ...g });
      }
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
