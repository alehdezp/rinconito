// Mando de «La Pella Más Grande»: frotar hacia delante, una y otra vez.
// Envía `frota` { l, x } mientras avanza el dedo (l: cuánto sube, x: cuánto se
// va a un lado, en pasadas) e `inc` (-1..1) si hay sensor. En diagonal, gira.
const PASS = 330; // px de una pasada entera: así vale igual en cualquier móvil
const CSS = `
.pel { gap: 10px !important; padding-bottom: 12px !important; }
.pel .top { width: 100%; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 2px 8px; }
.pel h2 { margin: 0; font-size: min(38px, calc(9.4 * var(--w))); line-height: 1; white-space: nowrap; }
.pel .rec { justify-self: end; display: flex; align-items: center; gap: min(6px, calc(1.2 * var(--w))); }
.pel .rec i { font-style: normal; --i: min(36px, calc(9.5 * var(--w))); font-size: calc(var(--i) * .6); line-height: var(--i); width: var(--i); height: var(--i); text-align: center; border-radius: 50%; background: #2a2348; filter: grayscale(1); opacity: .6; }
.pel .rec i.si { background: #7dff9a; filter: none; opacity: 1; }
.pel .say { grid-column: 1 / 3; margin: 0; font-size: 17px; font-weight: 800; min-height: 1.3em; line-height: 1.3; text-align: center; }
.pel .field { position: relative; flex: 1; width: 100%; min-height: 0; border-radius: 26px; border: 5px solid var(--pc); background: linear-gradient(90deg, #4f7a3a 9%, #6a3c2e 9.5% 12%, #0000 12.5% 87.5%, #6a3c2e 88% 90.5%, #4f7a3a 91%), #7a4636; touch-action: none; overflow: hidden; }
.pel .road { position: absolute; inset: -120px 0 0; background: repeating-linear-gradient(#0000 0 46px, #ffe08a66 46px 60px, #0000 60px 120px); mask: linear-gradient(90deg, #0000 20%, #000 40% 60%, #0000 80%); will-change: transform; }
.pel .ball { position: absolute; left: 50%; top: 42%; --d: min(150px, calc(20 * var(--h))); width: var(--d); height: var(--d); margin: calc(var(--d) / -2); border-radius: 50%; overflow: hidden; pointer-events: none; will-change: transform; background: #d9a45c; box-shadow: 0 10px 18px #0007; }
.pel .ball div { position: absolute; inset: -150px 0 0; font-size: 28px; line-height: 50px; text-align: center; word-spacing: 9px; will-change: transform; }
.pel .ball::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle at 35% 25%, #fff5, #0000 45%, #3a1c0a99); }
.pel.miel .ball { background: #ffae1a; }
.pel .tip { position: absolute; inset: auto 0 5%; text-align: center; pointer-events: none; font-weight: 900; font-size: min(27px, calc(7 * var(--w))); line-height: 1.15; text-shadow: 0 2px 6px #000b; }
.pel .tip small { display: block; font-size: 15px; font-weight: 700; }
.pel .hand { position: absolute; left: 50%; bottom: 24%; margin-left: -24px; font-size: 44px; line-height: 48px; width: 48px; text-align: center; pointer-events: none; animation: pelfa .62s infinite ease-out; }
.pel.frota .hand, .pel:not([data-st=corre]) .hand { display: none; }
.pel.alerta .field { border-color: #ff4757; animation: pelya .3s infinite alternate; }
.pel:not([data-st=corre]) .field { opacity: .75; }
@keyframes pelfa { from { transform: translateY(40px); opacity: 0 } 30% { opacity: 1 } to { transform: translateY(-110px); opacity: 0 } }
@keyframes pelya { to { filter: brightness(1.35) } }
@media (orientation: landscape) {
  #view > .pel { display: grid; grid-template: "f t" 1fr "f r" auto / 2fr 1fr; gap: 10px !important; }
  .pel .field { grid-area: f; height: 100%; } .pel .top { grid-area: t; grid-template-columns: 1fr; justify-items: center; align-content: center; } .pel .rec { justify-self: center; } .pel .say { grid-column: 1; font-size: 14px; } .pel .row { grid-area: r; } .pel h2 { font-size: 28px; }
}`;

export default function (api) {
  const { h } = api;
  const title = h('h2', {}, '5,0 kg');
  const rec = h('div', { class: 'rec' });
  const say = h('p', { class: 'say' }, '');
  const road = h('div', { class: 'road' });
  const skin = h('div', {}, '');
  const ball = h('div', { class: 'ball' }, skin);
  const tipBig = h('span', {}, '');
  const tipSmall = h('small', {}, '');
  const field = h('div', { class: 'field', id: 'pel-field' }, road, ball, h('div', { class: 'hand' }, '👆'), h('div', { class: 'tip' }, tipBig, tipSmall));
  const row = api.tools();
  const el = h('section', { class: 'tilt pel' }, h('style', {}, CSS), h('div', { class: 'top' }, title, rec, say), field, row);

  let last = {};
  let ev = null;
  let note = 0;
  let finger = null;
  let from = null;
  let sum = { l: 0, x: 0 };
  let sent = 0;
  let inc = 0;
  let rubbed = -1e9;
  let roll = 0;
  let speed = 0;
  let size = 0.8;
  const food = [];

  function paint() {
    const st = last.st || 'espera';
    el.dataset.st = st;
    el.classList.toggle('miel', last.miel > 0);
    el.classList.toggle('alerta', st === 'corre' && !!last.alerta);
    title.textContent = last.kg === '¿?' ? '¿¿ kg ??' : `${last.kg ?? '5,0'} kg`;
    const icons = last.rec || [];
    if (rec.dataset.k !== JSON.stringify(icons)) {
      rec.dataset.k = JSON.stringify(icons);
      rec.replaceChildren('👵', ...icons.map(([k, ok]) => h('i', { class: ok ? 'si' : '' }, k)));
    }
    if (!note) {
      say.textContent =
        st === 'corre'
          ? { charco: '💧 ¡Sal del charco!', palomas: '🕊️ ¡Frota, que se la comen!' }[last.alerta] || (last.miel ? `🍯 Pegajosa: ${last.miel} s` : last.next ? `Con ${last.next[1]} kg te tragas ${last.next[0]}` : '¡Ya te lo tragas todo!')
          : { espera: 'Mira la tele: ¡ya casi!', meta: '¡Has llegado a la plaza!', pesa: last.toca ? '¡TU PELLA, A LA BÁSCULA!' : 'A la báscula…' }[st];
    }
    tipBig.textContent = { espera: 'Prepara el dedo', corre: '¡FROTA! FA, FA, FA', meta: '¡A PESAR!', pesa: '⚖️' }[st];
    tipSmall.textContent = st === 'corre' || st === 'espera' ? (api.usingMotion() ? 'en diagonal o inclinando, giras' : 'en diagonal, giras') : '';
  }

  const at = (e) => ({ x: e.clientX, y: e.clientY });
  field.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    // Manda siempre el último dedo: se puede frotar con los dos pulgares.
    finger = e.pointerId;
    field.setPointerCapture?.(finger);
    from = at(e);
  });
  field.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    const to = at(e);
    const [dx, dy] = [(to.x - from.x) / PASS, (from.y - to.y) / PASS];
    from = to;
    if (dy < 0 && -dy > Math.abs(dx)) return; // volver atrás no cuenta
    sum.l += Math.max(0, dy);
    sum.x += dx;
    if (last.st === 'corre') rubbed = performance.now();
  });
  const end = (e) => {
    if (e.pointerId === finger) finger = null;
  };
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) field.addEventListener(k, end);
  paint();

  return {
    el,
    tick() {
      const now = performance.now();
      if (note && now > note) {
        note = 0;
        paint();
      }
      el.classList.toggle('frota', now - rubbed < 1500);
      if (sum.l + Math.abs(sum.x) > 0.004 && now - sent > 38) {
        sent = now;
        const q = (n) => Math.round(Math.max(-1, Math.min(1, n)) * 1000) / 1000;
        // Con `emitBtn` no se pierde ninguna pasada aunque la Wi-Fi vaya justa.
        api.emitBtn('frota', { l: q(sum.l), x: q(sum.x) });
        sum = { l: 0, x: 0 };
      }
      const raw = api.usingMotion() ? api.tilt().x : 0;
      const lean = Math.sign(raw) * Math.max(0, Math.abs(raw) - 0.2) * 1.25;
      // Con sensor se manda siempre: si se pierde un envío, llega el siguiente.
      if (api.usingMotion()) inc = 25;
      if (inc-- > 0) api.emitAxis({ inc: Math.round(lean * 100) / 100 });
      // La pella del móvil rueda y crece como la de la tele.
      speed += ((last.v || 0) - speed) * 0.1;
      roll = (roll + speed * 7) % 1200;
      size += ((last.r || 0.5) * 0.36 + 0.72 - size) * 0.1;
      ball.style.transform = `scale(${size.toFixed(3)})`;
      skin.style.transform = `translateY(${(roll % 150).toFixed(1)}px)`;
      road.style.transform = `translateY(${(roll % 120).toFixed(1)}px)`;
    },
    hud(d) {
      if (d.rec && last.rec) {
        // Lo que se va cogiendo aparece pegado en la bola.
        d.rec.forEach(([k, ok]) => ok && !food.includes(k) && food.push(k));
        const n = food.length ? 9 : 0; // tres filas, repetidas para que rueden sin costura
        const text = Array.from({ length: n }, (_, i) => food[i % food.length] + (i % 3 === 2 ? '\n' : ' ')).join('');
        if (skin.dataset.t !== text) {
          skin.dataset.t = text;
          skin.textContent = text + text + text;
          skin.style.whiteSpace = 'pre';
        }
      }
      last = { ...last, ...d };
      if (d.ev != null && d.ev !== ev) {
        if (ev != null && d.msg) {
          say.textContent = d.msg;
          note = performance.now() + 1400;
        }
        ev = d.ev;
      }
      paint();
    },
    destroy() {},
  };
}
