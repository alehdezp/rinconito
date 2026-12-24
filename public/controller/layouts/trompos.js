// Mando de «¡Trompazo!»: palanca, botón de clavarse y embestir, y botón de la
// bestia, que se va llenando. En el lanzamiento todo el mando es la cuerda y en
// el duelo, un sitio donde tocar sin parar.
// Envía el eje { x, y } y los botones `tira`, `clava {down}`, `bestia` y `toca`.
const CSS = `
.tro { gap: 10px !important; padding-bottom: 12px !important; }
.tro .top { width: 100%; display: flex; flex-direction: column; gap: 6px; }
.tro .top p { margin: 0; text-align: center; font-size: 19px; font-weight: 900; min-height: 1.25em; }
.tro .giro { position: relative; height: 24px; border-radius: 12px; background: #ffffff22; overflow: hidden; }
.tro .giro u { position: absolute; inset: 0; background: var(--pc); transform-origin: 0 50%; }
.tro .giro b { position: absolute; inset: 0; text-align: center; font-size: 14px; line-height: 24px; text-shadow: 0 1px 3px #000; }
.tro.poco .giro u { background: #ff4d5e; animation: trop .25s infinite alternate; }
.tro .play { position: relative; flex: 1; width: 100%; min-height: 0; display: flex; flex-direction: column; gap: 10px; touch-action: none; }
.tro .field { position: relative; flex: 1; min-height: 0; width: 100%; border-radius: 26px; border: 5px solid var(--pc); background: radial-gradient(circle at 50% 55%, #4a3a86, #171030 78%); overflow: hidden; touch-action: none; }
.tro .base, .tro .knob { position: absolute; left: 0; top: 0; border-radius: 50%; pointer-events: none; will-change: transform; }
.tro .base { width: 180px; height: 180px; margin: -90px; border: 6px solid #ffffff55; background: #ffffff18; }
.tro .knob { width: 88px; height: 88px; margin: -44px; background: var(--pc); border: 6px solid #fff; box-shadow: 0 6px 0 #0005; }
.tro .tip { position: absolute; left: 0; right: 0; top: 10px; font-weight: 900; font-size: min(20px, calc(5.2 * var(--w))); text-align: center; pointer-events: none; text-shadow: 0 2px 6px #0009; }
.tro .btns { flex: 0 0 calc(27 * var(--h)); min-height: 0; display: flex; gap: 10px; width: 100%; }
.tro .btns button { position: relative; flex: 1; min-width: 0; height: 100%; margin: 0; padding: 6px; border-radius: 26px; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; font-weight: 900; font-size: min(27px, calc(6.6 * var(--w))); line-height: 1.1; color: #fff; touch-action: none; }
.tro .btns small { font-size: min(14px, calc(3.6 * var(--w))); font-weight: 800; opacity: .9; }
.tro #tro-clava { background: var(--pc); color: #120f24; }
.tro #tro-clava.down { background: #8fe9ff; }
.tro #tro-bestia { background: #241d46; }
.tro #tro-bestia > * { position: relative; }
.tro #tro-bestia u { position: absolute; inset: 0; background: var(--gl); opacity: .6; transform-origin: 50% 100%; transform: scaleY(0); }
.tro #tro-bestia i { font-style: normal; font-size: min(46px, calc(8 * var(--h))); line-height: 1.05; }
.tro.lista #tro-bestia { color: #14080a; animation: trob .3s infinite alternate; } .tro.lista #tro-bestia u { opacity: 1; }
.tro .big { position: absolute; inset: 0; border-radius: 26px; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; font-weight: 900; overflow: hidden; background: #2a1f58; touch-action: none; }
.tro .big b { font-size: min(68px, calc(15 * var(--w)), calc(17 * var(--h))); line-height: 1; }
.tro .big span { font-size: 19px; padding: 0 10px; }
.tro .big i { font-style: normal; font-size: min(100px, calc(17 * var(--h))); line-height: 1; }
.tro .big em { position: absolute; left: 0; bottom: 0; height: 24px; width: 100%; background: var(--pc); transform-origin: 0 50%; }
.tro[data-m=lanza] .big, .tro[data-m=duelo] .big { display: flex; } .tro[data-m=lanza] .field, .tro[data-m=lanza] .btns, .tro[data-m=duelo] .field, .tro[data-m=duelo] .btns { visibility: hidden; }
.tro[data-m=lanza] .big em { display: none; } .tro[data-m=lanza] .big.ya { background: #1fc466; color: #04260f; } .tro[data-m=lanza] .big { gap: 34px; } .tro[data-m=lanza] .big i { animation: trod .6s infinite ease-in; }
.tro[data-m=lanza] .big.hecho { background: #171030; } .tro .big.hecho i { animation: none !important; }
.tro[data-m=duelo] .big { background: var(--gl); color: #14080a; } .tro[data-m=duelo] .big.down { filter: brightness(1.4); }
.tro[data-m=duelo] .big b { animation: trob .12s infinite alternate; }
.tro[data-m=fuera] .field { border-style: dashed; } .tro[data-m=fuera] #tro-bestia { display: none; }
.tro[data-m=mira] .play { opacity: .5; }
@keyframes trop { to { filter: brightness(1.6) } } @keyframes trob { to { filter: brightness(1.25); transform: scale(1.03) } } @keyframes trod { from { transform: translateY(-30%) } to { transform: translateY(35%) } }
@media (orientation: landscape) {
  #view > .tro { display: grid; grid-template: "t" auto "p" 1fr "r" auto / 1fr; gap: 6px !important; padding-block: 6px !important; }
  .tro .top { flex-direction: row; align-items: center; } .tro .giro { flex: 1; height: 20px; } .tro .giro b { line-height: 20px; font-size: 12px; } .tro .top p { flex: 1; font-size: 15px; }
  .tro .play { flex-direction: row; height: 100%; } .tro .field { height: 100%; width: auto; flex: 1.1; } .tro .btns { flex: 1.2; height: 100%; }
  .tro .base { width: 126px; height: 126px; margin: -63px; } .tro .knob { width: 64px; height: 64px; margin: -32px; } .tro .btns button { font-size: min(22px, calc(3.2 * var(--w))); }
  .tro .btns small { font-size: 12px; } .tro .big { flex-direction: row; flex-wrap: wrap; column-gap: 22px; }
}`;

export default function (api, ui) {
  const { h } = api;
  const say = h('p', {}, '');
  const spin = h('u', {});
  const base = h('div', { class: 'base' });
  const knob = h('div', { class: 'knob' });
  const tip = h('div', { class: 'tip' }, 'ARRASTRA PARA MOVERTE');
  const field = h('div', { class: 'field', id: 'tro-field' }, base, knob, tip);
  const [cl, cs] = [h('span', {}, ''), h('small', {}, '')];
  const clava = api.pressButton(h('button', { id: 'tro-clava' }, cl, cs), { onDown: () => api.emitBtn('clava', { down: true }), onUp: () => api.emitBtn('clava', { down: false }) });
  const fill = h('u', {});
  const [bl, bs] = [h('span', {}, ''), h('small', {}, '')];
  const bestia = api.pressButton(h('button', { id: 'tro-bestia' }, fill, h('i', {}, ui.icon || '🐉'), bl, bs), { onDown: () => api.emitBtn('bestia') });
  const [bi, bb, bt, be] = [h('i', {}, ''), h('b', {}, ''), h('span', {}, ''), h('em', {})];
  const big = h('div', { class: 'big', id: 'tro-big' }, bi, bb, bt, be);
  const play = h('div', { class: 'play' }, field, h('div', { class: 'btns' }, clava, bestia), big);
  // Aquí no se inclina nada: de la fila de siempre solo sirve «Menú».
  const row = api.tools();
  for (const b of [...row.children]) if (!/Menú/.test(b.textContent)) b.remove();
  const el = h('section', { class: 'tilt tro' }, h('style', {}, CSS), h('div', { class: 'top' }, h('div', { class: 'giro' }, spin, h('b', {}, 'GIRO')), say), play, row.children.length > 0 && row);
  el.style.setProperty('--gl', ui.glow || '#ff6a1f');

  let last = { st: 'espera', giro: 100, pod: 0 };
  let ev = null;
  let note = 0;
  let stick = null;
  let vec = { x: 0, y: 0 };
  let goAt = 0; // momento del «¡YA!» en el reloj del móvil
  let pulled = false;
  let pull = null; // { y, x } donde empezó el tirón

  const put = (o, x, y) => (o.style.transform = `translate(${x}px, ${y}px)`);
  const rest = () => {
    vec = { x: 0, y: 0 };
    const [x, y] = [field.clientWidth / 2, field.clientHeight * 0.56];
    put(base, x, y);
    put(knob, x, y);
  };
  const mode = () => ({ lanza: 'lanza', lanzada: 'lanza', duelo: 'duelo', fuera: 'fuera', mira: 'mira', espera: 'mira' })[last.st] || 'corre';

  function paint() {
    const { st } = last;
    const m = mode();
    if (el.dataset.m !== m) el.dataset.m = m;
    const full = last.pod >= 100;
    el.classList.toggle('lista', full && m === 'corre');
    el.classList.toggle('poco', last.giro < 30 && m === 'corre');
    spin.style.transform = `scaleX(${(last.giro || 0) / 100})`;
    fill.style.transform = `scaleY(${(last.pod || 0) / 100})`;
    if (!note) say.textContent = { mira: '¡Mira la tele!', espera: 'Mira la tele', mia: `¡${ui.beast || 'Tu bestia'}!`, reta: '¡Suelta la tuya y hay DUELO!', fuera: 'Apunta y tira papas', duelo: '¡Duelo de bestias!', lanza: '¡Prepárate!' }[st] || (full ? '¡Suelta la bestia!' : last.giro < 30 ? '¡Te queda poco giro!' : `${last.pts || 0} puntos`);
    const out = m === 'fuera';
    tip.textContent = out ? 'ARRASTRA PARA APUNTAR' : 'ARRASTRA PARA MOVERTE';
    cl.textContent = out ? (last.papa ? '🥔 ¡PAPAZO!' : '🥔 Pelando otra…') : 'EMBESTIR';
    cs.textContent = out ? 'cae donde apuntas' : 'mantén: te clavas · suelta: ¡zas!';
    bl.textContent = full ? (st === 'reta' ? '¡DUELO!' : '¡BESTIA!') : 'BESTIA';
    bs.textContent = full ? '¡púlsalo ya!' : `${last.pod || 0} %`;
    if (m === 'lanza') launchText();
    else if (m === 'duelo') {
      big.className = big.classList.contains('down') ? 'big down' : 'big';
      bi.textContent = ui.icon || '🐉';
      bb.textContent = '¡TOCA!';
      bt.textContent = 'sin parar, con los dos pulgares';
      be.style.transform = `scaleX(${(last.duel ?? 50) / 100})`;
    }
  }
  function launchText() {
    const left = goAt - performance.now();
    const done = pulled || last.st === 'lanzada';
    big.className = `big${done ? ' hecho' : left <= 0 ? ' ya' : ''}`;
    bi.textContent = done ? '🌪️' : '⬇\uFE0E';
    const text = done ? '¡LANZADA!' : left <= 0 ? '¡YA!' : String(Math.min(3, Math.ceil(left / 1000)));
    if (bb.textContent !== text) {
      bb.textContent = text;
      if (!done) api.buzz(left <= 0 ? 80 : 20);
    }
    bt.textContent = done ? 'mira la tele' : 'tira de la cuerda: desliza hacia abajo justo en el ¡YA!';
  }

  // ------------------------------------------------------------------- dedos
  const aim = (e) => {
    const r = field.getBoundingClientRect();
    const k = field.offsetWidth / r.width || 1; // por si el mando va encogido
    const L = base.offsetWidth * 0.42 || 70;
    const [x, y] = [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
    if (!stick.set) Object.assign(stick, { set: true, x, y });
    let [dx, dy] = [x - stick.x, y - stick.y];
    const m = Math.hypot(dx, dy);
    if (m > L) {
      stick.x += dx * (1 - L / m);
      stick.y += dy * (1 - L / m);
      dx *= L / m;
      dy *= L / m;
    }
    vec = { x: Math.round((dx / L) * 100) / 100, y: Math.round((dy / L) * 100) / 100 };
    put(base, stick.x, stick.y);
    put(knob, stick.x + dx, stick.y + dy);
  };
  field.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (stick) return;
    field.setPointerCapture?.(e.pointerId);
    stick = { id: e.pointerId };
    aim(e);
  });
  play.addEventListener('pointermove', (e) => {
    if (stick?.id === e.pointerId) return aim(e);
    // El dedo que viene de tirar de la cuerda (o del duelo) sigue valiendo de palanca.
    if (stick || !e.buttons || e.target.closest?.('button') || !['corre', 'fuera'].includes(mode())) return;
    stick = { id: e.pointerId };
    aim(e);
  });
  const end = (e) => {
    if (stick?.id !== e.pointerId) return;
    stick = null;
    rest();
  };
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) play.addEventListener(k, end);

  big.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (mode() === 'duelo') {
      api.emitBtn('toca');
      api.buzz(12);
      big.classList.add('down');
      setTimeout(() => big.classList.remove('down'), 60);
    } else {
      big.setPointerCapture?.(e.pointerId);
      pull = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  });
  big.addEventListener('pointermove', (e) => {
    if (pull?.id !== e.pointerId || pulled || mode() !== 'lanza') return;
    // Se puede esperar con el dedo apoyado: cuenta el tirón, no el roce.
    pull.y = Math.min(pull.y, e.clientY);
    if (e.clientY - pull.y < 34) return;
    if (goAt - performance.now() > 1050) return void (pull.y = e.clientY);
    pulled = true;
    api.emitBtn('tira');
    api.buzz(60);
    launchText();
  });
  for (const k of ['pointerup', 'pointercancel']) big.addEventListener(k, () => (pull = null));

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
      if (mode() === 'lanza') launchText();
      api.emitAxis(vec);
    },
    hud(d) {
      const was = mode();
      last = { ...last, ...d };
      if (d.go != null) {
        // El aviso que menos ha tardado en llegar es el que marca la hora.
        const at = performance.now() + d.go;
        goAt = was === 'lanza' && goAt ? Math.min(goAt, at) : at;
      }
      if (d.ev != null && d.ev !== ev) {
        if (ev != null && d.msg) {
          say.textContent = d.msg;
          note = performance.now() + 1500;
        }
        ev = d.ev;
      }
      paint();
    },
    destroy() {
      ro.disconnect();
    },
  };
}
