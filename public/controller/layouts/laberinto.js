// Mando de "Laberinto a 4 Manos": una palanca vertical (tu esquina) y el brinco.
// Con sensor: levantar la punta del móvil sube la esquina. Táctil: arrastrar la
// palanca arriba o abajo. Envía { h: -1..1 }, positivo = arriba.
const PLACE = ['arriba a la izquierda', 'arriba a la derecha', 'abajo a la derecha', 'abajo a la izquierda'];

const CSS = `
.lab { gap: 10px !important; padding: 10px 14px !important; }
.lab .main { flex: 1; min-height: 0; max-height: 340px; width: 100%; max-width: 460px; display: flex; gap: 26px; align-items: stretch; justify-content: center; }
.lab .lever { position: relative; flex: 0 0 34%; border-radius: 28px; background: #1b1740; border: 4px solid #3a3370; touch-action: none; }
.lab .lever.touch { border: 4px dashed var(--pc); }
.lab .lever i { position: absolute; left: 0; right: 0; text-align: center; font-style: normal; font-weight: 900; font-size: 13px; color: var(--muted); }
.lab .lever i:first-child { top: 6px; } .lab .lever i:nth-child(2) { bottom: 6px; }
.lab .lever .zero { position: absolute; left: 12%; right: 12%; top: 50%; border-top: 3px dashed rgba(255,255,255,.25); }
.lab .knob { position: absolute; left: 8%; right: 8%; top: 50%; height: 62px; margin-top: -31px; border-radius: 20px; display: grid; place-items: center; font-size: 30px; font-weight: 900; color: #120f24; background: linear-gradient(180deg, #fff6, transparent 60%), var(--pc); box-shadow: 0 0 20px var(--pc); }
.lab .board { position: relative; width: min(calc(42 * var(--w)), calc(34 * var(--h))); aspect-ratio: 1.25; border-radius: 10px; background: #cf9a63; border: 7px solid #7a4f2a; }
.lab .board b { position: absolute; width: 34px; height: 34px; border-radius: 50%; background: #55496f; border: 3px solid #14112a; display: grid; place-items: center; font-size: 17px; color: #120f24; }
.lab .board b.mine { width: 62px; height: 62px; background: var(--pc); border-color: #fff; font-size: 34px; z-index: 1; }
.lab .board b.twin { width: 48px; height: 48px; background: var(--pc); border: 3px dashed #fff; font-size: 26px; }
.lab .side { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 36px; }
.lab .side p { margin: 0; font-weight: 800; font-size: 15px; line-height: 1.25; }
.lab.crazy { animation: labshake .12s infinite alternate; }
.lab.crazy .lever, .lab.crazy .board { opacity: .45; }
.lab .action { min-height: calc(15 * var(--h)); }
@keyframes labshake { from { transform: translateX(-4px) } to { transform: translateX(4px) } }
@media (orientation: landscape) {
  .lab { display: grid !important; grid-template-columns: 1.5fr 1fr; grid-template-rows: auto 1fr auto; padding: 6px 12px !important; gap: 6px 14px !important; }
  .lab .hint, .lab .main { grid-column: 1; } .lab .main { grid-row: 2 / 4; } .lab .hint { grid-row: 1; max-width: none; }
  .lab .status { grid-column: 2; grid-row: 1; } .lab .action { grid-column: 2; grid-row: 2; width: 100%; height: 100%; min-height: 0; }
  .lab .row { grid-column: 2; grid-row: 3; } .lab .board { width: calc(42 * var(--h)); }
}`;

export default function (api) {
  const { h } = api;
  const sensor = api.usingMotion();
  const knob = h('div', { class: 'knob' }, '●');
  const lever = h('div', { class: `lever${sensor ? '' : ' touch'}`, id: 'lab-lever' }, h('i', {}, '▲ SUBE'), h('i', {}, '▼ BAJA'), h('div', { class: 'zero' }), knob);
  const dots = [['left', 'top'], ['right', 'top'], ['right', 'bottom'], ['left', 'bottom']].map((side) => h('b', { 'data-side': side.join(' ') }));
  const where = h('p', {}, '');
  const hops = h('small', {}, '');
  const status = h('div', { class: 'status' }, '');
  const action = api.pressButton(h('button', { class: 'pad action', id: 'lab-hop' }, h('span', { class: 'lbl' }, '¡BRINCO!'), hops), {
    onDown: () => api.emitBtn('action', { down: true }),
    onUp: () => api.emitBtn('action', { down: false }),
  });
  const el = h(
    'section',
    { class: 'tilt lab' },
    h('style', {}, CSS),
    h('p', { class: 'hint' }, sensor ? 'Levanta la punta del móvil: tu esquina SUBE. Bájala: BAJA.' : 'Arrastra la palanca: tu esquina SUBE o BAJA.'),
    h('div', { class: 'main' }, lever, h('div', { class: 'side' }, h('div', { class: 'board' }, dots), where)),
    status,
    action,
    api.tools(),
  );

  let corner = -1;
  let twin = -1;
  let touch = 0;
  let id = null;
  const drag = (e) => {
    const r = lever.getBoundingClientRect();
    touch = Math.max(-1, Math.min(1, (r.top + r.height / 2 - e.clientY) / ((r.height - 62) / 2)));
  };
  if (!sensor) {
    lever.addEventListener('pointerdown', (e) => {
      if (id != null) return;
      e.preventDefault();
      id = e.pointerId;
      lever.setPointerCapture?.(id);
      drag(e);
    });
    lever.addEventListener('pointermove', (e) => e.pointerId === id && drag(e));
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      touch = 0; // al soltar, la esquina vuelve al medio
    };
    lever.addEventListener('pointerup', end);
    lever.addEventListener('pointercancel', end);
  }

  const place = () => {
    dots.forEach((d, c) => {
      const mine = c === corner;
      const back = c === twin;
      d.className = mine ? 'mine' : back ? 'twin' : '';
      d.textContent = '';
      const off = mine ? -26 : back ? -20 : -14;
      d.style.cssText = d.dataset.side.split(' ').map((s) => `${s}:${off}px`).join(';');
    });
    where.textContent = corner < 0 ? '' : twin >= 0 ? `Tu esquina: ${PLACE[corner]}. La de enfrente va al revés.` : `Tu esquina: ${PLACE[corner]}`;
  };
  place();

  return {
    el,
    tick() {
      // Inclinación +y = la punta del móvil está más alta.
      const v = sensor ? api.tilt().y : touch;
      api.emitAxis({ h: Math.round(v * 1000) / 1000 });
      const travel = (lever.clientHeight - 74) / 2;
      knob.style.transform = `translateY(${(-v * travel).toFixed(1)}px)`;
      const sign = v > 0.12 ? '▲' : v < -0.12 ? '▼' : '●';
      if (knob.textContent !== sign) {
        knob.textContent = sign;
        if (corner >= 0) dots[corner].textContent = sign === '●' ? '' : sign;
        if (twin >= 0) dots[twin].textContent = sign === '▲' ? '▼' : sign === '▼' ? '▲' : '';
      }
    },
    hud(d) {
      const c = Number.isInteger(d.corner) ? d.corner : -1;
      const w = Number.isInteger(d.twin) ? d.twin : -1;
      if (c !== corner || w !== twin) {
        if (corner >= 0) api.buzz([40, 30, 90]);
        corner = c;
        twin = w;
        place();
      }
      if (d.hops != null) hops.textContent = d.hops > 0 ? `${d.hops === 1 ? 'queda 1' : `quedan ${Number(d.hops)}`} para TODO el equipo` : 'no quedan brincos';
      action.style.opacity = d.hops === 0 ? 0.4 : 1;
      status.textContent = d.status || '';
      el.classList.toggle('crazy', !!d.crazy);
    },
  };
}
