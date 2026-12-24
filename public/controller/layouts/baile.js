// Mando de «¡Al Baile de Magos!»: deslizar (carril, saltar, agacharse y bailar) y
// un botón enorme, el tanganazo.
// Envía `gesto` { d } con d = i, d, a o b (izquierda, derecha, arriba, abajo), en
// cuanto el dedo se ha movido lo justo y sin esperar a que se levante, y `ron`.
const CSS = `
.bai { gap: 10px !important; padding-bottom: 14px !important; }
.bai .top { width: 100%; text-align: center; }
.bai h2 { margin: 0; font-size: 24px; line-height: 1.1; min-height: 1.1em; }
.bai .say { margin: 2px 0 0; font-size: 16px; font-weight: 800; min-height: 1.3em; opacity: .92; }
.bai .ropa { display: flex; gap: 8px; width: 100%; max-width: 420px; flex: 0 0 auto; }
.bai .ropa div { position: relative; flex: 1; min-width: 0; text-align: center; border-radius: 14px; border: 3px dashed #6f689c; background: #1b1638; padding: 3px 0 2px; line-height: 1.1; }
.bai .ropa i { font-style: normal; font-size: 26px; opacity: .45; }
.bai .ropa small { display: block; font-size: 10px; font-weight: 800; }
.bai .ropa b { position: absolute; top: -7px; right: -4px; width: 20px; height: 20px; border-radius: 50%; font-size: 13px; line-height: 20px; }
.bai .ropa .si { border: 3px solid #35d06a; background: #10462a; } .bai .ropa .no { border: 3px solid #ff3b52; background: #600e1e; }
.bai .ropa .si i, .bai .ropa .no i { opacity: 1; } .bai .ropa .si b { background: #35d06a; } .bai .ropa .no b { background: #ff3b52; }
.bai .field { position: relative; flex: 1; width: 100%; min-height: 0; border-radius: 26px; border: 5px solid var(--pc); background: linear-gradient(#ffb27a, #e06a7a 48%, #6a4a6a 48.5%, #3a2c48); touch-action: none; overflow: hidden; }
.bai .tip { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-weight: 900; font-size: min(24px, calc(6.2 * var(--w))); text-align: center; pointer-events: none; text-shadow: 0 2px 6px #000a; }
.bai .tip b { font-size: min(76px, calc(15 * var(--h))); line-height: 1; } .bai .tip small { font-size: 15px; font-weight: 700; }
.bai .pop { position: absolute; left: 0; top: 0; width: 90px; line-height: 90px; margin: -45px; font-size: 70px; text-align: center; pointer-events: none; font-weight: 900; text-shadow: 0 3px 8px #000a; }
.bai #bai-ron { position: relative; overflow: hidden; flex: 0 0 auto; width: 100%; height: calc(20 * var(--h)); min-height: 84px; margin: 0; padding: 6px; font-size: min(30px, calc(7.6 * var(--w))); line-height: 1.1; background: #ffb52e; color: #2a1405; }
.bai #bai-ron > * { position: relative; } .bai #bai-ron small { font-size: 14px; opacity: .9; }
.bai #bai-ron u { position: absolute; inset: 0 auto 0 0; width: 0; background: #ff5a6e; transition: width .15s; }
.bai #bai-ron.nada { background: #3a3358; color: #cfc8ef; }
.bai #bai-ron.ojo { animation: baiojo .3s infinite alternate; }
.bai[data-st=baile] .field { border-color: #ffe45c; background: linear-gradient(#5a2a7a, #a83a7a); } .bai[data-st=baile] .tip { font-size: min(30px, calc(7.4 * var(--w))); } .bai[data-st=baile] .tip b { color: #ffe45c; font-size: min(130px, calc(24 * var(--h))); animation: baipaso .35s infinite alternate; }
.bai[data-st=espera] .field, .bai[data-st=espera] #bai-ron, .bai:not([data-st=corre]) #bai-ron { opacity: .45; }
.bai[data-st=llora], .bai.mal { background: #4a1828; } .bai[data-st=dentro] { background: #17502f; }
@keyframes baiojo { to { filter: brightness(1.3); } }
@keyframes baipaso { to { transform: scale(1.12); } }
@media (orientation: landscape) {
  #view > .bai { display: grid; grid-template: "f t" auto "f p" auto "f b" 1fr "f r" auto / 1.7fr 1fr; gap: 8px !important; }
  .bai .field { grid-area: f; height: 100%; } .bai .top { grid-area: t; } .bai .ropa { grid-area: p; } .bai #bai-ron { grid-area: b; height: 100%; min-height: 0; font-size: 21px; } .bai .row { grid-area: r; }
  .bai h2 { font-size: 19px; } .bai .say { font-size: 13px; } .bai .ropa i { font-size: 20px; } .bai .ropa small { font-size: 9px; } .bai .mini { padding: 5px 10px; }
}`;

const ARROW = { i: '⬅', d: '➡', a: '⬆', b: '⬇' };
const WORD = { i: 'A LA IZQUIERDA', d: 'A LA DERECHA', a: 'HACIA ARRIBA', b: 'HACIA ABAJO' };

export default function (api, ui) {
  const { h } = api;
  const title = h('h2', {}, '');
  const say = h('p', { class: 'say' }, '');
  const cells = ['CABEZA', 'TORSO', 'PIERNAS', 'PIES'].map((n) => {
    const i = h('i', {}, '·');
    const b = h('b', {}, '');
    return { i, b, el: h('div', {}, i, b, h('small', {}, n)) };
  });
  const big = h('b', {}, '');
  const tip = h('span', {}, '');
  const tipS = h('small', {}, '');
  const field = h('div', { class: 'field', id: 'bai-field' }, h('div', { class: 'tip' }, big, tip, tipS));
  const bar = h('u', {});
  const lbl = h('span', { class: 'lbl' }, '🥃 ¡TANGANAZO!');
  const small = h('small', {}, '');
  const ron = api.pressButton(h('button', { class: 'pad', id: 'bai-ron' }, bar, lbl, small), { onDown: () => api.emitBtn('ron') });
  // Aquí no se inclina nada: de la fila de siempre solo sirve «Menú».
  const row = api.tools();
  for (const b of [...row.children]) if (!/Menú/.test(b.textContent)) b.remove();
  const el = h('section', { class: 'tilt bai' }, h('style', {}, CSS), h('div', { class: 'top' }, title, say), h('div', { class: 'ropa' }, cells.map((c) => c.el)), field, ron, row.children.length > 0 && row);

  let last = {};
  let ev = null;
  let note = 0;
  let finger = null;
  let from = null;
  let sent = null;
  let box = null;

  const tell = (text, ms = 1800) => {
    say.textContent = text;
    note = performance.now() + ms;
  };
  const set = (n, text) => n.textContent !== text && (n.textContent = text);
  function paint() {
    const st = last.st || 'espera';
    el.dataset.st = st;
    el.classList.toggle('mal', st === 'puerta' && !!last.no);
    set(title, { espera: '¡A por el baile!', corre: last.suelo ? '¡REDONDA!' : `Vas ${last.pos}ª`, baile: '¡A BAILAR!', puerta: last.no ? '¡NO ENTRAS!' : '¡REVISIÓN!', dentro: last.lugar === 1 ? '¡GANASTE! 👑' : `¡DENTRO, ${last.lugar}ª!`, llora: 'A llorar a la esquina', tarde: 'Cerraron la puerta' }[st] || '');
    if (!note) set(say, { espera: 'Vas en ropa interior: vístete por el camino', corre: last.suelo ? 'Tres seguidos no, mi niña' : 'Coge solo ropa de mago', baile: 'Desliza hacia la flecha', puerta: 'El segurita te está mirando…', dentro: '¡Disfruta, que te lo has ganado!', llora: 'Y a beberse los tanganazos', tarde: 'Otra vez será' }[st] || '');
    (last.ropa || []).forEach(([icon, ok], i) => {
      const c = cells[i];
      if (!c) return;
      c.el.className = ok > 0 ? 'si' : ok < 0 ? 'no' : '';
      set(c.i, icon);
      set(c.b, ok > 0 ? '✔' : ok < 0 ? '✖' : '');
    });
    const [a, b, c] =
      st === 'baile'
        ? [ARROW[last.paso] || '🎶', last.paso ? `¡DESLIZA ${WORD[last.paso]}!` : '¡OLÉ!', (last.hecho || []).map((q) => (q ? '✔' : '✖')).join(' ')]
        : { puerta: ['🕶️', 'NO TE MUEVAS', ''], dentro: ['💃', '¡A BAILAR!', ''], llora: ['😭', 'BUAAAA', ''], tarde: ['🚪', 'SE CERRÓ', ''] }[st] || ['', 'DESLIZA', '⬅ ➡ carril · ⬆ salta · ⬇ se agacha'];
    set(big, a);
    set(tip, b);
    set(tipS, c);
    const can = st === 'corre' && !last.suelo;
    const risky = can && last.taj > 0.45;
    ron.classList.toggle('nada', !last.ron);
    ron.classList.toggle('ojo', risky && last.ron > 0);
    bar.style.width = `${Math.round((last.taj || 0) * 100)}%`;
    set(small, !last.ron ? 'busca chupitos por la calle' : risky ? '⚠ ¡vas cargada! espera un poco' : `${'🥃'.repeat(last.ron)} · acelerón, pero sube la tajada`);
  }

  function fly(d, e) {
    const o = h('div', { class: 'pop' }, ARROW[d]);
    field.append(o);
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const [dx, dy] = { i: [-120, 0], d: [120, 0], a: [0, -120], b: [0, 120] }[d];
    const done = () => o.remove();
    if (!o.animate) return done();
    o.animate([{ transform: `translate(${x}px, ${y}px)`, opacity: 1 }, { transform: `translate(${x + dx}px, ${y + dy}px) scale(1.4)`, opacity: 0 }], { duration: 320, easing: 'ease-out' }).finished.then(done, done);
  }
  field.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (finger != null) return;
    finger = e.pointerId;
    field.setPointerCapture?.(finger);
    box = field.getBoundingClientRect();
    from = { x: e.clientX, y: e.clientY };
    sent = null;
  });
  const read = (e) => {
    const [x, y] = [e.clientX - from.x, e.clientY - from.y];
    const need = Math.max(22, Math.min(box.width, box.height) * 0.09);
    if (Math.max(Math.abs(x), Math.abs(y)) < need) return;
    const d = Math.abs(x) > Math.abs(y) ? (x < 0 ? 'i' : 'd') : y < 0 ? 'a' : 'b';
    from = { x: e.clientX, y: e.clientY };
    // Seguir arrastrando hacia el mismo lado no repite el gesto; cambiar de rumbo, sí.
    if (d === sent) return;
    sent = d;
    api.emitBtn('gesto', { d });
    api.buzz(12);
    fly(d, e);
  };
  field.addEventListener('pointermove', (e) => e.pointerId === finger && read(e));
  const end = (e) => {
    if (e.pointerId !== finger) return;
    if (e.type === 'pointerup') read(e);
    if (e.type === 'pointerup' && !sent) tell('Desliza un poco más largo', 900);
    finger = null;
  };
  field.addEventListener('pointerup', end);
  field.addEventListener('pointercancel', end);
  field.addEventListener('lostpointercapture', end);
  paint();

  return {
    el,
    tick() {
      if (note && performance.now() > note) {
        note = 0;
        paint();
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
    destroy() {},
  };
}
