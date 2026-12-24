// Mando de Camarero Loco: la bandeja con sus vasos (o joystick táctil) y el grito.
const FULL = Math.sin((26 * Math.PI) / 180); // más recorrido que los 16° del mando estándar: aquí importa el pulso

const CSS = `
.cam{gap:10px!important}
.cam .tray{position:relative;width:min(calc(86 * var(--w)),calc(48 * var(--h)));height:min(calc(86 * var(--w)),calc(48 * var(--h)));touch-action:none;border-radius:50%}
.cam canvas{width:100%;height:100%;display:block}
.cam .pad.action{min-height:calc(17 * var(--h))}
.cam .pad.action::after{content:'';position:absolute;inset:0;background:rgba(10,8,22,.62);transform-origin:right;transform:scaleX(var(--cd,0))}
@media (orientation:landscape){
  #view>section.cam{display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto 1fr auto;gap:6px 18px!important;justify-items:center;padding:8px 18px}
  .cam .tray{grid-row:1/5;width:min(calc(48 * var(--w)),calc(100 * var(--h) - 24px));height:min(calc(48 * var(--w)),calc(100 * var(--h) - 24px))}
  .cam .pad.action{width:100%;min-height:0;height:100%}
}`;

export default function (api) {
  const { h } = api;
  const sensor = api.usingMotion();
  const canvas = h('canvas', { width: 480, height: 480 });
  const tray = h('div', { class: 'tray' }, canvas);
  if (!sensor) api.attachJoystick(tray);
  const btn = h('button', { class: 'pad action' }, h('span', { class: 'lbl' }, '¡CUIDADO QUE VOY!'), h('small', {}, 'aparta a la gente'));
  api.pressButton(btn, { onDown: () => api.emitBtn('action', { down: true }), onUp: () => api.emitBtn('action', { down: false }) });
  const el = h(
    'section',
    { class: 'tilt cam' },
    h('style', {}, CSS),
    h('p', { class: 'hint' }, sensor ? 'Móvil plano. Inclina poco: agarran. Mucho: ¡resbalan!' : 'Arrastra: dentro de la raya agarran, fuera corres… ¡y resbalan!'),
    tray,
    h('div', { class: 'status', id: 'hud-status' }),
    btn,
    api.tools(),
  );

  const g = canvas.getContext('2d');
  const color = api.me?.color || '#2ed573';
  const shown = new Map(); // id → vaso suavizado entre mensajes
  let target = [];
  let grip = 0.6;
  let frame = 0;
  let lastBuzz = 0;

  /** Dirección de siempre, pero sin tope a los 16°. */
  function lean() {
    const v = api.tilt();
    const m = Math.hypot(v.x, v.y);
    const { up, tilt0 } = api.motion;
    if (!api.usingMotion() || !m || !tilt0) return v;
    const dot = Math.max(-1, Math.min(1, up.x * tilt0.x + up.y * tilt0.y + up.z * tilt0.z));
    const k = (dot < 0 ? 1 : Math.min(1, Math.sqrt(1 - dot * dot) / FULL)) / m;
    return { x: v.x * k, y: v.y * k };
  }

  function draw(v) {
    const R = 206;
    const m = Math.hypot(v.x, v.y);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, 480, 480);
    g.translate(240, 240);
    const risk = Math.max(0, ...[...shown.values()].map((c) => Math.hypot(c.u, c.v)));
    circle(0, 0, R + 24, risk > 0.72 ? '#ff4757' : color);
    circle(0, 0, R + 8, '#c5ccdb');
    // El brillo se va hacia el lado bajo: se nota cuánto estás inclinando.
    const l = g.createRadialGradient(v.x * R * 0.7, v.y * R * 0.7, 10, 0, 0, R * 1.25);
    l.addColorStop(0, m > grip ? '#ffd2b8' : '#ffffff');
    l.addColorStop(1, '#a9b2c6');
    g.fillStyle = l;
    g.beginPath();
    g.arc(0, 0, R, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(30,26,61,0.22)';
    g.lineWidth = 3;
    g.setLineDash([12, 12]);
    g.beginPath();
    g.arc(0, 0, R * (sensor ? 0.72 : 0.8 * grip), 0, 7);
    g.stroke();
    g.setLineDash([]);
    for (const c of shown.values()) {
      const x = c.u * R;
      const y = c.v * R;
      const danger = Math.hypot(c.u, c.v) > 0.72;
      circle(x + 5, y + 9, 36, 'rgba(20,17,42,0.25)');
      circle(x, y, 36, danger ? '#ff4757' : '#f4f8ff');
      circle(x, y, 30, '#8f97ab');
      circle(x + v.x * 5, y + v.y * 5, 30 * Math.sqrt(Math.max(0.03, c.fill)), c.barra ? '#8a4f28' : '#ffae1f');
      if (c.fill > 0.75) circle(x + v.x * 9, y + v.y * 9, 20, '#fffdf3');
    }
    if (!sensor) {
      g.globalAlpha = 0.85;
      circle(v.x * R * 0.8, v.y * R * 0.8, 30, color);
      g.globalAlpha = 1;
      g.strokeStyle = '#14112a';
      g.lineWidth = 5;
      g.stroke();
    }
    if (risk > 0.75 && performance.now() - lastBuzz > 220) {
      lastBuzz = performance.now();
      api.buzz(18);
    }
  }

  function circle(x, y, r, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }

  return {
    el,
    tick() {
      const v = lean();
      api.emitAxis({ x: Math.round(v.x * 1000) / 1000, y: Math.round(v.y * 1000) / 1000 });
      for (const c of target) {
        const s = shown.get(c.id);
        if (!s) shown.set(c.id, { ...c });
        else {
          s.u += (c.u - s.u) * 0.25;
          s.v += (c.v - s.v) * 0.25;
          s.fill = c.fill;
        }
      }
      if (frame++ % 2 === 0) draw(v);
    },
    hud(d) {
      if (Array.isArray(d.tray)) {
        target = d.tray.map(([id, u, v, fill, barra]) => ({ id, u, v, fill, barra }));
        const ids = new Set(target.map((c) => c.id));
        for (const id of shown.keys()) if (!ids.has(id)) shown.delete(id);
      }
      if (d.grip) grip = d.grip;
      if (d.cd != null) btn.style.setProperty('--cd', String(d.cd));
    },
    destroy() {
      shown.clear();
    },
  };
}
