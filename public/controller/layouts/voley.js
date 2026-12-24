// Mando de «Vóley Salado»: media pantalla izquierda es un joystick flotante
// (aparece donde apoyas el pulgar) y a la derecha un botón enorme que lo mismo
// saca, recibe, coloca, remata o bloquea según el momento.
// Envía `axis` { x, y } (x: derecha +, y: arriba −, como en pantalla) y
// `action` { down } (solo cuenta al pulsar).
const CSS = `
.vol { gap: 8px !important; padding-bottom: 12px !important; min-width: 0; }
.vol .top { width: 100%; min-width: 0; text-align: center; }
.vol h2 { margin: 0; font-size: min(27px, calc(7.2 * var(--w)), calc(4.6 * var(--h))); line-height: 1.1; min-height: 1.1em; letter-spacing: .01em; }
.vol .say { margin: 2px 0 0; font-size: min(16px, calc(4.4 * var(--w)), calc(3 * var(--h))); font-weight: 800; min-height: 1.3em; opacity: .92; }
.vol .score { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; font-weight: 900; }
.vol .score b { min-width: min(46px, calc(12 * var(--w))); padding: 3px min(12px, calc(3 * var(--w))); border-radius: 12px; font-size: min(25px, calc(6.6 * var(--w)), calc(4 * var(--h))); line-height: 1.15; color: #10142c; text-align: center; }
.vol .score b.nos { background: var(--nos); box-shadow: 0 0 0 3px #fff4 inset; }
.vol .score b.ellos { background: var(--ellos); opacity: .92; }
.vol .score span { font-size: min(22px, calc(6 * var(--w))); opacity: .7; }
.vol .who { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; gap: 6px; font-size: min(13px, calc(3.6 * var(--w))); font-weight: 800; opacity: .85; margin-top: -3px; }
.vol .who i { display: inline-block; width: 11px; height: 11px; border-radius: 50%; background: var(--me, #fff); box-shadow: 0 0 0 2px #fff4; }
.vol .play { flex: 1; width: 100%; min-height: 0; min-width: 0; display: flex; align-items: flex-end; justify-content: space-between; gap: 6px; }
.vol .stick-zone { position: relative; align-self: stretch; flex: 1 1 0; min-width: 0; min-height: 0; touch-action: none; }
.vol .stick { pointer-events: none; position: absolute; left: 50%; top: 55%; width: min(calc(36 * var(--w)), calc(30 * var(--h))); height: min(calc(36 * var(--w)), calc(30 * var(--h))); margin: 0; transform: translate(-50%, -50%); border-radius: 50%; border: 4px solid color-mix(in srgb, var(--pc) 70%, #fff); background: radial-gradient(circle at 50% 45%, #3a3572, #1b1740 72%); box-shadow: 0 6px 0 #0006, inset 0 0 0 3px #ffffff14; }
.vol .stick::before { content: ''; position: absolute; inset: 18%; border-radius: 50%; border: 2px dashed #ffffff26; }
.vol .knob { position: absolute; left: 50%; top: 50%; width: 40%; height: 40%; margin: -20% 0 0 -20%; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff9, transparent 45%), var(--pc); box-shadow: 0 0 22px var(--pc); will-change: transform; }
.vol .stick-zone small { position: absolute; bottom: 2px; left: 50%; transform: translateX(-50%); font-size: min(11px, calc(3 * var(--w))); font-weight: 800; letter-spacing: .06em; opacity: .65; pointer-events: none; }
.vol .stick-zone.on .stick { border-color: #fff; }
.vol .stick-zone.on small { opacity: .25; }
.vol #vol-btn { position: relative; flex: 0 0 auto; align-self: center; width: min(calc(44 * var(--w)), calc(34 * var(--h))); height: min(calc(44 * var(--w)), calc(34 * var(--h))); min-width: 0; min-height: 0; max-width: 230px; max-height: 230px; border-radius: 50%; padding: 6px; background: linear-gradient(180deg, color-mix(in srgb, var(--pc) 85%, #fff), var(--pc)); color: #10142c; font-size: min(28px, calc(6.4 * var(--w)), calc(4.6 * var(--h))); line-height: 1.05; }
.vol #vol-btn small { font-size: min(13px, calc(3.3 * var(--w)), calc(2.4 * var(--h))); font-weight: 800; opacity: .82; max-width: 94%; line-height: 1.1; }
.vol #vol-btn.ya { background: linear-gradient(180deg, #c9ff8a, #6ee83c); animation: volya .32s infinite alternate; }
.vol #vol-btn.apagado { filter: saturate(.45) brightness(.82); }
.vol[data-st=saca] #vol-btn, .vol[data-st=ataca] #vol-btn, .vol[data-st=bloquea] #vol-btn { box-shadow: 0 7px 0 #0007, 0 0 0 5px #ffe45c88; }
.vol[data-st=saca] .stick-zone { opacity: .45; }
.vol[data-st=recibe] .stick, .vol[data-st=ataca] .stick, .vol[data-st=bloquea] .stick { border-color: #ffe45c; }
@keyframes volya { from { filter: brightness(1); } to { filter: brightness(1.25); transform: scale(1.03); } }
@media (orientation: landscape) {
  #view > .vol { display: grid; grid-template: "t s" auto "p p" 1fr "r r" auto / 1fr auto; gap: 4px 10px !important; padding: 6px 14px !important; }
  .vol .top { grid-area: t; display: flex; align-items: baseline; justify-content: flex-start; gap: 10px; padding-left: 6px; text-align: left; min-width: 0; }
  .vol .score { grid-area: s; justify-self: end; padding-right: 6px; }
  .vol .who { display: none; }
  .vol h2 { font-size: min(20px, calc(3.1 * var(--w))); } .vol .say { font-size: min(14px, calc(2.2 * var(--w))); min-height: 0; }
  .vol .play { grid-area: p; align-items: stretch; }
  .vol .row { grid-area: r; }
  .vol .stick-zone { align-self: stretch; }
  .vol .stick { left: 50%; top: 50%; width: min(calc(28 * var(--w)), calc(50 * var(--h))); height: min(calc(28 * var(--w)), calc(50 * var(--h))); }
  .vol #vol-btn { align-self: center; width: min(calc(28 * var(--w)), calc(58 * var(--h))); height: min(calc(28 * var(--w)), calc(58 * var(--h))); font-size: min(24px, calc(3.4 * var(--w)), calc(9 * var(--h))); }
  .vol #vol-btn small { font-size: min(12px, calc(1.9 * var(--w)), calc(4.4 * var(--h))); }
  .vol .score b { font-size: min(19px, calc(3 * var(--w))); padding: 2px 10px; min-width: 0; }
  .vol .score span { font-size: min(18px, calc(2.8 * var(--w))); }
  .vol .stick-zone small { bottom: 0; }
}`;

const TEAM_COLORS = ['#ff7a45', '#19b5d8'];
const TITLES = {
  saca: '¡TE TOCA SACAR!',
  recibe: '¡A RECIBIR!',
  coloca: '¡A COLOCAR!',
  ataca: '¡A REMATAR!',
  envia: '¡DEVUÉLVELA!',
  bloquea: '¡TAPA YA!',
  red: 'AGUANTA EN LA RED',
  sube: '¡SUBE A LA RED!',
  fuera: '¡VA FUERA!',
  apoyo: '¡APOYA A TU COMPI!',
  espera: 'VÓLEY SALADO',
};
const SAYS = {
  saca: 'Toca cuando la mirilla pase por donde quieras mandarla',
  recibe: 'Ve al aro dorado y toca cuando llegue',
  coloca: 'Toca para levantar la pelota a tu compi',
  ataca: 'Corre a la red y remata apuntando con el joystick',
  envia: 'Toca para devolverla por encima de la red',
  bloquea: '¡Salta ahora que rematan!',
  red: 'Espera en la red y salta con ¡TAPA! cuando bajen a rematar',
  sube: 'Tu compi coloca: corre a la red para rematar',
  fuera: 'Déjala pasar, que se va fuera: no la toques',
  apoyo: 'Tu compi la toca: colócate donde te toca',
  espera: 'Mira la tele y colócate en tu campo',
};
const BTN = {
  saca: ['¡SACA!', 'cuando pase la mirilla'],
  recibe: ['¡DALE!', 'al llegar la bola'],
  coloca: ['¡COLOCA!', 'toca al tenerla'],
  ataca: ['¡REMATA!', 'apunta con el joystick'],
  envia: ['¡DALE!', 'para devolverla'],
  bloquea: ['¡TAPA!', 'salta al remate'],
  red: ['¡TAPA!', 'cuando rematen'],
  sube: ['¡DALE!', 'toca al tenerla'],
  fuera: ['¡DALE!', 'solo si no va fuera'],
  apoyo: ['¡DALE!', 'si te llega, dale'],
  espera: ['¡DALE!', 'toca al tenerla'],
};
const READY = new Set(['recibe', 'coloca', 'ataca', 'envia', 'apoyo', 'bloquea']);

export default function (api, ui) {
  const { h } = api;
  const title = h('h2', {}, 'VÓLEY SALADO');
  const say = h('p', { class: 'say' }, '');
  const scoreNos = h('b', { class: 'nos' }, '0');
  const scoreEllos = h('b', { class: 'ellos' }, '0');
  const score = h('div', { class: 'score' }, scoreNos, h('span', {}, '–'), scoreEllos);
  const whoDot = h('i', {});
  const who = h('div', { class: 'who' }, whoDot, h('span', {}, ''));
  const knob = h('div', { class: 'knob' });
  const stick = h('div', { class: 'stick', id: 'vol-stick' }, knob);
  const zone = h('div', { class: 'stick-zone' }, stick, h('small', {}, 'MOVER'));
  const lbl = h('span', { class: 'lbl' }, '¡DALE!');
  const small = h('small', {}, '');
  const btn = api.pressButton(h('button', { class: 'pad', id: 'vol-btn' }, lbl, small), {
    onDown: () => api.emitBtn('action', { down: true }),
    onUp: () => api.emitBtn('action', { down: false }),
  });
  // Aquí no se inclina nada: de la fila de siempre solo sirve «Menú».
  const row = api.tools();
  for (const b of [...row.children]) if (!/Menú/.test(b.textContent)) b.remove();
  const el = h('section', { class: 'tilt vol' }, h('style', {}, CSS), h('div', { class: 'top' }, title, say), score, who, h('div', { class: 'play' }, zone, btn), row.children.length > 0 && row);

  let last = {};
  let ev = null;
  let note = 0;
  let finger = null;
  let origin = { x: 0, y: 0 };
  let R = 60;
  let joy = { x: 0, y: 0 };

  const tell = (text, ms = 1700) => {
    say.textContent = text;
    note = performance.now() + ms;
  };
  const set = (node, text) => node.textContent !== text && (node.textContent = text);

  function paint() {
    const st = last.st || 'espera';
    el.dataset.st = st;
    const eq = last.eq === 1 ? 1 : 0;
    el.style.setProperty('--nos', TEAM_COLORS[eq]);
    el.style.setProperty('--ellos', TEAM_COLORS[1 - eq]);
    el.style.setProperty('--pc', TEAM_COLORS[eq]);
    el.style.setProperty('--me', last.col || TEAM_COLORS[eq]);
    const s = last.s || [0, 0];
    set(scoreNos, String(s[eq] ?? 0));
    set(scoreEllos, String(s[1 - eq] ?? 0));
    set(who.lastChild, last.yo ? `Eres ${last.yo}${last.compi ? ` · vas con ${last.compi}` : ''}` : '');
    who.style.display = last.yo ? '' : 'none';
    set(title, TITLES[st] || 'VÓLEY SALADO');
    if (!note) set(say, SAYS[st] || '');
    const [a, b] = BTN[st] || BTN.espera;
    const ya = !!last.listo && READY.has(st);
    set(lbl, ya ? (st === 'bloquea' ? '¡TAPA YA!' : '¡DALE YA!') : a);
    set(small, ya ? '¡ahora!' : b);
    btn.classList.toggle('ya', ya);
    btn.classList.toggle('apagado', st === 'espera' && !last.saque);
  }

  // --- joystick flotante: aparece donde apoyas el pulgar en la mitad izquierda
  const readJoy = (e) => {
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const m = Math.hypot(dx, dy);
    if (m > R) {
      dx = (dx / m) * R;
      dy = (dy / m) * R;
    }
    joy = { x: Math.round((dx / R) * 1000) / 1000, y: Math.round((dy / R) * 1000) / 1000 };
    knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  };
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (finger != null) return;
    finger = e.pointerId;
    zone.setPointerCapture?.(finger);
    zone.classList.add('on');
    const zr = zone.getBoundingClientRect();
    const sr = stick.getBoundingClientRect();
    R = Math.max(28, (sr.width / 2) * 0.82);
    const pad = sr.width / 2 + 2;
    const ox = Math.max(pad, Math.min(zr.width - pad, e.clientX - zr.left));
    const oy = Math.max(pad, Math.min(zr.height - pad, e.clientY - zr.top));
    origin = { x: zr.left + ox, y: zr.top + oy };
    stick.style.left = `${ox}px`;
    stick.style.top = `${oy}px`;
    readJoy(e);
    api.emitAxis({ x: joy.x, y: joy.y });
    api.buzz(8);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    readJoy(e);
    api.emitAxis({ x: joy.x, y: joy.y });
  });
  const end = (e) => {
    if (e.pointerId !== finger) return;
    finger = null;
    zone.classList.remove('on');
    joy = { x: 0, y: 0 };
    stick.style.left = '';
    stick.style.top = '';
    knob.style.transform = '';
    api.emitAxis({ x: 0, y: 0 });
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  zone.addEventListener('lostpointercapture', end);

  paint();

  return {
    el,
    tick() {
      if (note && performance.now() > note) {
        note = 0;
        paint();
      }
      api.emitAxis({ x: joy.x, y: joy.y });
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
      finger = null;
    },
  };
}
