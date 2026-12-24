// Utilidades compartidas por los minijuegos con Canvas 2D.
export const TAU = Math.PI * 2;
export const INK = '#120f26';
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

export function roundRect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function disc(g, x, y, r, color, ry = r) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, Math.max(0, r), Math.max(0, ry), 0, 0, TAU);
  g.fill();
}

/** Texto con borde oscuro, legible sobre cualquier fondo. */
export function label(g, text, x, y, size, color = '#fff', align = 'center', weight = 900) {
  g.font = `${weight} ${Math.round(size)}px system-ui`;
  g.textAlign = align;
  g.lineJoin = 'round';
  g.lineWidth = Math.max(3, size * 0.18);
  g.strokeStyle = INK;
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

export function drawBanner(g, w, h, b) {
  if (!b) return;
  const pop = 1 + Math.max(0, b.t - (b.t0 ?? b.t) + 0.2) * 1.2;
  g.save();
  g.translate(w / 2, h * 0.4);
  g.scale(pop, pop);
  label(g, b.text, 0, 0, b.big ? h * 0.18 : h * 0.08, b.color || '#ffc312');
  if (b.sub) label(g, b.sub, 0, h * 0.06, h * 0.034, '#fff', 'center', 800);
  g.restore();
}

/** Marcador superior: una tarjeta por jugador. */
export function drawScores(g, w, players, info) {
  const n = players.length;
  const cw = Math.min(250, w / n - 16);
  const x0 = w / 2 - (n * (cw + 12) - 12) / 2;
  players.forEach((p, i) => {
    const x = x0 + i * (cw + 12);
    const { value, icon, active, dim } = info(p);
    g.globalAlpha = dim ? 0.6 : 1;
    g.fillStyle = active ? 'rgba(60,50,120,0.92)' : 'rgba(18,15,38,0.8)';
    roundRect(g, x, 14, cw, 50, 14);
    g.fill();
    g.strokeStyle = p.color;
    g.lineWidth = active ? 5 : 3;
    g.stroke();
    disc(g, x + 26, 39, 15, p.color);
    g.textAlign = 'center';
    g.font = '16px system-ui';
    g.fillStyle = INK;
    g.fillText(icon || '', x + 26, 45);
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = '800 17px system-ui';
    g.fillText(p.name, x + 50, 45, cw - 110);
    g.textAlign = 'right';
    g.font = '900 24px system-ui';
    g.fillText(String(value), x + cw - 14, 47);
    g.globalAlpha = 1;
  });
}

/** Podio final. `detail(p)` devuelve la línea pequeña bajo el nombre. */
export function drawPodium(g, w, h, title, rank, detail) {
  g.fillStyle = 'rgba(10,8,22,0.9)';
  g.fillRect(0, 0, w, h);
  g.textAlign = 'center';
  g.fillStyle = '#ffc312';
  g.font = `900 ${Math.round(h * 0.075)}px system-ui`;
  g.fillText(title, w / 2, h * 0.16);
  const heights = [0.3, 0.22, 0.16, 0.1];
  const bw = Math.min(230, w * 0.17);
  const order = [1, 0, 2, 3].filter((i) => rank[i]);
  order.forEach((idx, col) => {
    const p = rank[idx];
    const x = w / 2 + (col - (order.length - 1) / 2) * (bw + 18);
    const ph = h * heights[idx];
    const y = h * 0.8 - ph;
    g.fillStyle = shade(p.color, -0.15);
    roundRect(g, x - bw / 2, y, bw, ph, 12);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `900 ${Math.round(h * 0.06)}px system-ui`;
    g.fillText(`${idx + 1}º`, x, y + h * 0.07);
    g.font = `800 ${Math.round(h * 0.03)}px system-ui`;
    g.fillText(p.name, x, y - h * 0.055);
    g.font = `700 ${Math.round(h * 0.019)}px system-ui`;
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillText(detail(p), x, y - h * 0.022, bw + 10);
    disc(g, x, y - h * 0.13, h * 0.035, p.color);
  });
  g.font = `700 ${Math.round(h * 0.024)}px system-ui`;
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillText('El anfitrión elige en su móvil: 🔁 Revancha o 🏠 Menú   ·   (teclado: Enter / Esc)', w / 2, h * 0.92);
}
