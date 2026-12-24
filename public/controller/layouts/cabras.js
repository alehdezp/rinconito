// Mando de «Cabras a Tope» antes de correr: elegir jinete, cabra y sombrero.
// La carrera usa el volante de siempre (`wheel`).
const CSS = `
.cab { gap: 12px !important; }
.cab h2 { margin: 0; font-size: 26px; }
.cab .rows { width: min(calc(94 * var(--w)), 460px); display: flex; flex-direction: column; gap: 10px; }
.cab .opt { display: grid; grid-template-columns: 74px 1fr 74px; align-items: center; background: #1e1a3d; border-radius: 20px; border: 3px solid #3a3370; overflow: hidden; }
.cab .opt button { height: 84px; font-size: 32px; font-weight: 900; background: #3a3370; color: #fff; }
.cab .opt button.down { background: var(--pc); color: #120f24; }
.cab .opt small { display: block; color: var(--muted); font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; }
.cab .opt b { display: block; font-size: 20px; line-height: 1.15; }
.cab .opt i { font-style: normal; font-size: 26px; line-height: 1.1; }
.cab .opt i.dot { display: inline-block; width: 26px; height: 26px; border-radius: 50%; border: 3px solid #fff; vertical-align: middle; }
.cab.ready .rows, .cab.ready .rnd { opacity: .35; pointer-events: none; }
.cab .rnd { padding: 12px 20px; font-size: 18px; }
@media (orientation: landscape) {
  #view > .cab { display: grid; grid-template: "t t t" auto "o o o" auto "r l m" auto "p p p" auto / auto 1fr auto; place-content: center; align-items: center; justify-items: center; gap: 8px 12px !important; }
  .cab h2 { grid-area: t; font-size: 21px; } .cab .rows { grid-area: o; flex-direction: row; width: 100%; } .cab .rnd { grid-area: r; padding: 10px 14px; font-size: 16px; } .cab #cab-listo { grid-area: l; width: 100%; } .cab .hint { grid-area: p; }
  .cab .opt { flex: 1; grid-template-columns: 48px 1fr 48px; } .cab .opt b { font-size: 16px; } .cab .opt button { height: min(84px, calc(34 * var(--h))); }
}`;

/** Sirve para otros juegos: `ui.rows` = [[clave, rótulo]] y `ui.title`. */
export default function (api, ui) {
  const { h } = api;
  const cells = {};
  const row = (k, title) => {
    const icon = h('i', {}, '');
    const name = h('b', {}, '…');
    cells[k] = { icon, name };
    const arrow = (d, t) => api.pressButton(h('button', { id: `cab-${k}-${d > 0 ? 'mas' : 'menos'}` }, t), { onDown: () => api.emitBtn('pick', { k, d }) });
    return h('div', { class: 'opt' }, arrow(-1, '◀'), h('div', {}, h('small', {}, title), icon, name), arrow(1, '▶'));
  };
  const lbl = h('span', {}, '¡LISTO!');
  const left = h('p', { class: 'hint' }, '');
  const el = h(
    'section',
    { class: 'cab' },
    h('style', {}, CSS),
    h('h2', {}, ui.title || '¿Quién vas a ser?'),
    h('div', { class: 'rows' }, (ui.rows || [['rider', 'Jinete'], ['goat', 'Cabra'], ['hat', 'Sombrero']]).map(([k, t]) => row(k, t))),
    api.pressButton(h('button', { class: 'mini rnd', id: 'cab-azar' }, '🎲 Sorpréndeme'), { onDown: () => api.emitBtn('random') }),
    api.pressButton(h('button', { class: 'big primary', id: 'cab-listo' }, lbl), { onDown: () => api.emitBtn('ready') }),
    left,
    api.me?.isHost && h('button', { class: 'mini', onclick: api.quitToMenu }, '✕ Menú'),
  );
  return {
    el,
    tick() {},
    hud(d) {
      for (const k of Object.keys(cells)) {
        if (!d[k]) continue;
        const [icon, name] = d[k];
        const dot = icon.startsWith('#'); // un color en vez de un dibujo
        cells[k].icon.className = dot ? 'dot' : '';
        cells[k].icon.style.background = dot ? icon : '';
        cells[k].icon.textContent = dot ? '' : icon;
        cells[k].name.textContent = name;
      }
      if ('ready' in d) {
        el.classList.toggle('ready', d.ready);
        lbl.textContent = d.ready ? '✔ Listo · tocar para cambiar' : '¡LISTO!';
        left.textContent = d.ready ? 'Esperando a los demás…' : `Empieza en ${Number(d.left) || 0} s${ui.hint ?? ' · pon el móvil en horizontal al salir'}`;
      }
    },
    destroy() {},
  };
}
