// Render pseudo-3D (estilo recreativa de los 80/90) con pantalla partida.
// La calle se dibuja como una sucesión de tramos proyectados de lejos a cerca;
// cada "sprite" (obstáculos, carritos, partículas…) se dibuja en metros
// escalados según su distancia a la cámara.
import { SEG, ROAD_HALF, CURB, WALL, TRACK_LEN } from './track.js';
import { fmtTime } from './game.js';

const DRAW = 105; // tramos visibles (≈420 m)
const CAM_BACK = 6.5;
const CAM_H = 3.1;
const FOG = '#ffc9a0';
const ITEM_EMOJI = { sandia: '🍉', aceite: '🛢️', petardo: '🧨', paraguas: '☂️' };
const ROLL = Object.values(ITEM_EMOJI);
const FLAGS = ['#ff4757', '#ffc312', '#2ed573', '#3e8bff', '#ff6bd6', '#ffffff'];
const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Renderer {
  constructor(game) {
    this.game = game;
    this.cache = new Map();
    this.proj = Array.from({ length: DRAW + 2 }, () => ({}));
    const segs = game.track.segs;
    this.curveSum = new Float32Array(segs.length);
    let acc = 0;
    segs.forEach((s, i) => {
      acc += s.curve;
      this.curveSum[i] = acc;
    });
  }

  // Mezcla un color con la neblina del fondo (cacheado: se pide muchísimo).
  fog(hex, f) {
    const q = Math.round(clamp(f, 0, 1) * 20);
    const key = hex + q;
    let c = this.cache.get(key);
    if (!c) {
      const a = rgb(hex);
      const b = rgb(FOG);
      const t = q / 20;
      c = `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
      this.cache.set(key, c);
    }
    return c;
  }

  render(g, w, h) {
    const game = this.game;
    const humans = game.racers.filter((r) => !r.isBot);
    const followed = humans.length ? humans : [game.racers[0]];
    const rects = layout(followed.length, w, h);
    this.bucket(followed);
    followed.forEach((r, i) => this.renderView(g, r, rects[i]));
    if (followed.length === 3) this.renderMapPanel(g, rects[3]);
    // Separadores.
    g.fillStyle = '#120f26';
    if (followed.length >= 2) g.fillRect(0, h / 2 - 3, w, 6);
    if (followed.length >= 3) g.fillRect(w / 2 - 3, 0, 6, h);
    this.renderOverlay(g, w, h);
  }

  // Reparte todo lo dibujable por tramo, una vez por fotograma.
  bucket(followed) {
    const game = this.game;
    const minZ = Math.min(...followed.map((r) => r.z)) - CAM_BACK - SEG;
    const maxZ = Math.max(...followed.map((r) => r.z)) - CAM_BACK + DRAW * SEG;
    const b = new Map();
    const add = (z, item) => {
      if (z < minZ || z > maxZ) return;
      const i = Math.floor(z / SEG);
      let arr = b.get(i);
      if (!arr) b.set(i, (arr = []));
      item.z = z;
      arr.push(item);
    };
    for (const d of game.track.decor) add(d.z, { type: 'decor', d, x: d.x });
    for (const o of game.obstacles) {
      if (!o.alive) continue;
      add(game.obsZ(o), { type: 'obs', o, x: game.obsX(o) });
    }
    for (const oil of game.oils) add(oil.z, { type: 'oil', o: oil, x: oil.x });
    for (const m of game.melons) add(m.z, { type: 'melon', o: m, x: m.x });
    for (const r of game.racers) add(r.z, { type: 'racer', r, x: r.x });
    for (const q of game.particles) add(q.z, { type: 'part', q, x: q.x });
    for (const arr of b.values()) arr.sort((p, q) => q.z - p.z);
    this.buckets = b;
  }

  renderView(g, me, rect) {
    const game = this.game;
    const segs = game.track.segs;
    const w = rect.w;
    const h = rect.h;
    g.save();
    g.beginPath();
    g.rect(rect.x, rect.y, w, h);
    g.clip();
    g.translate(rect.x, rect.y);

    // Cámara.
    me.camX += (me.x - me.camX) * 0.25;
    me.fovKick = (me.fovKick || 0) + ((me.boostT > 0 ? 1 : 0) - (me.fovKick || 0)) * 0.08;
    const camZ = me.z - CAM_BACK;
    const base = clamp(Math.floor(camZ / SEG), 0, segs.length - 1);
    const roadY = (z) => {
      const s = segs[clamp(Math.floor(z / SEG), 0, segs.length - 1)];
      return s.y + (s.y2 - s.y) * ((z - s.z) / SEG);
    };
    const camY = roadY(me.z) + CAM_H + me.y * 0.6;
    const shake = me.shake * 7;
    const sh = shake ? Math.sin(game.t * 60) * shake : 0;
    const K = Math.min(0.62 * w, 1.15 * h) * (1 - 0.13 * me.fovKick);
    const horizon = h * 0.42 + sh;
    const cx = w / 2 + sh * 0.6;
    const camX = me.camX;
    const cam = { camX, camZ, camY, K, horizon, cx };

    // Cielo de atardecer + sol + montes.
    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#2b1b5e');
    sky.addColorStop(0.55, '#c44d79');
    sky.addColorStop(1, FOG);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, horizon + 2);
    g.fillStyle = FOG;
    g.fillRect(0, horizon, w, h - horizon);
    const shift = this.curveSum[base] * 4;
    const sunX = w / 2 - (((shift % (w * 2)) + w * 3) % (w * 2)) + w;
    g.fillStyle = 'rgba(255,236,170,0.9)';
    g.beginPath();
    g.arc(sunX, horizon - h * 0.11, h * 0.08, 0, TAU);
    g.fill();
    g.fillStyle = '#b3567a';
    g.beginPath();
    g.moveTo(0, horizon);
    for (let x = 0; x <= w + 20; x += 20) {
      const u = (x + shift * 1.5) / w;
      g.lineTo(x, horizon - h * (0.05 + 0.035 * Math.sin(u * 7) + 0.02 * Math.sin(u * 17 + 1)));
    }
    g.lineTo(w, horizon);
    g.fill();

    // Proyección de tramos (de cerca a lejos).
    const proj = this.proj;
    let xoff = 0;
    let dx = -segs[base].curve * 0.008 * ((camZ - segs[base].z) / SEG);
    let count = 0;
    for (let n = 0; n <= DRAW; n++) {
      const s = segs[base + n];
      if (!s) break;
      const p = proj[n];
      p.s = s;
      p.offA = xoff;
      p.offB = xoff + dx;
      xoff += dx;
      dx += s.curve * 0.008;
      const zA = s.z - camZ;
      const zB = zA + SEG;
      p.zA = zA;
      p.scA = K / Math.max(zA, 0.6);
      p.scB = K / Math.max(zB, 0.6);
      p.xA = cx + (p.offA - camX) * p.scA;
      p.yA = horizon - (s.y - camY) * p.scA;
      p.xB = cx + (p.offB - camX) * p.scB;
      p.yB = horizon - (s.y2 - camY) * p.scB;
      p.f = clamp((n / DRAW - 0.45) / 0.55, 0, 1);
      count = n + 1;
    }

    // Dibujo de lejos a cerca: suelo, fachadas y sprites de cada tramo.
    for (let n = count - 1; n >= 0; n--) {
      const p = proj[n];
      const s = p.s;
      if (p.zA + SEG > 0.6) this.drawSegment(g, p, n);
      const items = this.buckets.get(s.i);
      if (items) for (const it of items) this.drawItem(g, it, p, cam, me);
    }

    this.drawViewHud(g, me, w, h);
    g.restore();
  }

  drawSegment(g, p, n) {
    const s = p.s;
    const f = p.f;
    const { xA, yA, xB, yB, scA, scB } = p;
    if (yB >= yA - 0.01 && p.zA > 0) {
      // Tramo de espaldas (tras una loma): solo fachadas.
    } else {
      const lightTile = s.i % 2 === 0;
      quad(g, xA - WALL * scA, yA, xA + WALL * scA, yA, xB + WALL * scB, yB, xB - WALL * scB, yB, this.fog(lightTile ? '#d9cbb6' : '#cbbca6', f));
      const asphalt = Math.floor(s.i / 2) % 2 ? '#5b5866' : '#55525f';
      quad(g, xA - ROAD_HALF * scA, yA, xA + ROAD_HALF * scA, yA, xB + ROAD_HALF * scB, yB, xB - ROAD_HALF * scB, yB, this.fog(asphalt, f));
      const curb = this.fog(s.i % 2 ? '#e63946' : '#f1f1f1', f);
      for (const side of [-1, 1]) {
        const a0 = side * ROAD_HALF;
        const a1 = side * (ROAD_HALF + CURB);
        quad(g, xA + a0 * scA, yA, xA + a1 * scA, yA, xB + a1 * scB, yB, xB + a0 * scB, yB, curb);
      }
      if (s.i % 3 !== 0) {
        const line = this.fog('#f2efe6', f);
        for (const lx of [-3.5, 0, 3.5]) {
          const lw = lx === 0 ? 0.09 : 0.07;
          quad(g, xA + (lx - lw) * scA, yA, xA + (lx + lw) * scA, yA, xB + (lx + lw) * scB, yB, xB + (lx - lw) * scB, yB, line);
        }
      }
      // Línea de meta: tablero de ajedrez.
      if (s.z <= TRACK_LEN && TRACK_LEN < s.z + SEG) {
        const cols = 12;
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < cols; c++) {
            if ((r + c) % 2) continue;
            const x0 = -ROAD_HALF + (c / cols) * ROAD_HALF * 2;
            const x1 = x0 + (ROAD_HALF * 2) / cols;
            const t0 = r / 2;
            const t1 = (r + 1) / 2;
            const ax = xA + (xB - xA) * t0;
            const ay = yA + (yB - yA) * t0;
            const as = scA + (scB - scA) * t0;
            const bx = xA + (xB - xA) * t1;
            const by = yA + (yB - yA) * t1;
            const bs = scA + (scB - scA) * t1;
            quad(g, ax + x0 * as, ay, ax + x1 * as, ay, bx + x1 * bs, by, bx + x0 * bs, by, '#111');
          }
        }
      }
    }
    // Fachadas a ambos lados.
    for (const side of [-1, 1]) {
      const b = side < 0 ? s.left : s.right;
      if (!b) continue;
      const X = side * WALL;
      const ax = xA + X * scA;
      const bx = xB + X * scB;
      const hA = b.h * scA;
      const hB = b.h * scB;
      quad(g, ax, yA, ax, yA - hA, bx, yB - hB, bx, yB, this.fog(side < 0 ? b.color : shadeHex(b.color, -0.12), f));
      // Cornisa.
      quad(g, ax, yA - hA, ax, yA - hA + 0.5 * scA, bx, yB - hB + 0.5 * scB, bx, yB - hB, this.fog(shadeHex(b.color, -0.3), f));
      if (b.first) {
        g.strokeStyle = this.fog(shadeHex(b.color, -0.35), f);
        g.lineWidth = Math.max(1, 0.15 * scA);
        g.beginPath();
        g.moveTo(ax, yA);
        g.lineTo(ax, yA - hA);
        g.stroke();
      }
      if (n < 70) {
        // Ventanas con contraventanas y, a veces, una puerta.
        const t0 = 0.22;
        const t1 = 0.78;
        const px0 = ax + (bx - ax) * t0;
        const py0 = yA + (yB - yA) * t0;
        const ps0 = scA + (scB - scA) * t0;
        const px1 = ax + (bx - ax) * t1;
        const py1 = yA + (yB - yA) * t1;
        const ps1 = scA + (scB - scA) * t1;
        const win = this.fog('#2b3a55', f);
        const shut = this.fog('#2e7d4f', f);
        for (let fl = 1; fl < b.floors + 1; fl++) {
          const y0 = fl * 3.4 + 0.4;
          const y1 = y0 + 1.6;
          if (y1 > b.h - 0.8) break;
          quad(g, px0, py0 - y0 * ps0, px0, py0 - y1 * ps0, px1, py1 - y1 * ps1, px1, py1 - y0 * ps1, win);
          // Balcón.
          quad(g, px0, py0 - (y0 - 0.1) * ps0, px0, py0 - (y0 + 0.5) * ps0, px1, py1 - (y0 + 0.5) * ps1, px1, py1 - (y0 - 0.1) * ps1, this.fog('#3b3b45', f));
          if ((s.i + fl) % 3 === 0) {
            g.fillStyle = this.fog(['#ff4d6d', '#ff9f1c', '#c77dff'][(s.i + fl) % 3], f);
            g.fillRect(Math.min(px0, px1), py0 - (y0 + 0.75) * ps0, Math.abs(px1 - px0), 0.3 * ps0);
          }
        }
        if (b.door) {
          quad(g, px0, py0, px0, py0 - 2.5 * ps0, px1, py1 - 2.5 * ps1, px1, py1, this.fog(b.door, f));
        } else if (s.i % 2) {
          quad(g, px0, py0 - 0.9 * ps0, px0, py0 - 2.4 * ps0, px1, py1 - 2.4 * ps1, px1, py1 - 0.9 * ps1, shut);
        }
      }
    }
  }

  // Proyección de un punto del mundo dentro del tramo `p`.
  project(p, cam, z, x, yUp) {
    const dz = z - cam.camZ;
    if (dz < 1) return null;
    const t = (z - p.s.z) / SEG;
    const off = p.offA + (p.offB - p.offA) * t;
    const ry = p.s.y + (p.s.y2 - p.s.y) * t;
    const sc = cam.K / dz;
    return { sx: cam.cx + (off + x - cam.camX) * sc, sy: cam.horizon - (ry + yUp - cam.camY) * sc, sc, dz };
  }

  drawItem(g, it, p, cam, me) {
    const game = this.game;
    const alpha = 1 - p.f * 0.85;
    if (it.type === 'part') {
      const q = it.q;
      const pr = this.project(p, cam, it.z, q.x, q.y);
      if (!pr) return;
      g.globalAlpha = alpha * clamp(q.life / q.max * 1.5, 0, 1);
      g.fillStyle = q.color;
      const sz = Math.max(1.5, q.size * pr.sc);
      g.fillRect(pr.sx - sz / 2, pr.sy - sz / 2, sz, sz);
      g.globalAlpha = 1;
      return;
    }
    if (it.type === 'oil') {
      const pr = this.project(p, cam, it.z, it.x, 0);
      if (!pr) return;
      const rx = it.o.r * pr.sc;
      const ry = rx * clamp(CAM_H / pr.dz, 0.06, 0.6);
      g.globalAlpha = alpha * clamp(it.o.life, 0, 1);
      g.fillStyle = '#17141f';
      g.beginPath();
      g.ellipse(pr.sx, pr.sy, rx, ry, 0, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(160,120,255,0.55)';
      g.lineWidth = Math.max(1, ry * 0.15);
      g.beginPath();
      g.ellipse(pr.sx - rx * 0.1, pr.sy - ry * 0.1, rx * 0.6, ry * 0.5, 0, 0, TAU);
      g.stroke();
      g.globalAlpha = 1;
      return;
    }
    if (it.type === 'racer') {
      const r = it.r;
      const ground = this.project(p, cam, it.z, r.x, 0);
      if (!ground) return;
      // Sombra.
      g.globalAlpha = alpha * (r.y > 0 ? 0.3 : 0.2);
      g.fillStyle = '#000';
      g.beginPath();
      g.ellipse(ground.sx, ground.sy, 0.85 * ground.sc, 0.85 * ground.sc * clamp(CAM_H / ground.dz, 0.06, 0.22), 0, 0, TAU);
      g.fill();
      g.globalAlpha = alpha;
      const pr = r.y > 0 ? this.project(p, cam, it.z, r.x, r.y) : ground;
      g.save();
      g.translate(pr.sx, pr.sy);
      g.scale(pr.sc, pr.sc);
      drawCart(g, r, game.t, false);
      g.restore();
      if (r !== me && pr.sc > 4) {
        const fs = clamp(0.45 * pr.sc, 10, 22);
        g.font = `800 ${fs}px system-ui`;
        g.textAlign = 'center';
        const ty = pr.sy - 3.0 * pr.sc;
        const tw = g.measureText(r.name).width + fs;
        g.fillStyle = r.color;
        roundRect(g, pr.sx - tw / 2, ty - fs * 1.05, tw, fs * 1.4, fs * 0.5);
        g.fill();
        g.fillStyle = '#120f26';
        g.fillText(r.name, pr.sx, ty);
      }
      g.globalAlpha = 1;
      return;
    }
    if (it.type === 'melon') {
      const pr = this.project(p, cam, it.z, it.x, 0);
      if (!pr) return;
      g.globalAlpha = alpha;
      g.save();
      g.translate(pr.sx, pr.sy);
      g.scale(pr.sc, pr.sc);
      drawMelon(g, it.o.rot);
      g.restore();
      g.globalAlpha = 1;
      return;
    }
    const o = it.type === 'obs' ? it.o : it.d;
    const pr = this.project(p, cam, it.z, it.x, 0);
    if (!pr) return;
    g.globalAlpha = alpha;
    g.save();
    g.translate(pr.sx, pr.sy);
    g.scale(pr.sc, pr.sc);
    switch (o.kind) {
      case 'crate':
        drawCrate(g);
        break;
      case 'cone':
        drawCone(g);
        break;
      case 'barrier':
        drawBarrier(g, o.hw, game.t);
        break;
      case 'van':
        drawVan(g);
        break;
      case 'barrel':
        drawBarrel(g, it.x / 0.55);
        break;
      case 'cart':
        drawCart(g, null, game.t, true);
        break;
      case 'ramp':
        drawRamp(g);
        break;
      case 'box':
        drawBox(g, game.t + o.x);
        break;
      case 'lamp':
        drawLamp(g, Math.sign(o.x));
        break;
      case 'bunting':
        drawBunting(g, o.hue, game.t);
        break;
      case 'banner':
        drawBanner(g, o);
        break;
    }
    g.restore();
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- HUD
  drawViewHud(g, r, w, h) {
    const game = this.game;
    const u = Math.min(w, h * 1.6) / 900;
    const rank = game.ranking();
    const pos = rank.indexOf(r) + 1;
    // Posición.
    g.textAlign = 'left';
    g.lineJoin = 'round';
    g.font = `900 ${Math.round(92 * u)}px system-ui`;
    g.lineWidth = 12 * u;
    g.strokeStyle = '#120f26';
    g.strokeText(`${pos}º`, 22 * u, 100 * u);
    g.fillStyle = r.color;
    g.fillText(`${pos}º`, 22 * u, 100 * u);
    const pw = g.measureText(`${pos}º`).width;
    g.font = `800 ${Math.round(34 * u)}px system-ui`;
    g.lineWidth = 7 * u;
    g.strokeText(`/${game.racers.length}`, 26 * u + pw, 100 * u);
    g.fillStyle = '#fff';
    g.fillText(`/${game.racers.length}`, 26 * u + pw, 100 * u);
    g.font = `800 ${Math.round(24 * u)}px system-ui`;
    g.strokeText(r.name, 24 * u, 134 * u);
    g.fillText(r.name, 24 * u, 134 * u);

    // Velocidad y distancia.
    g.textAlign = 'right';
    g.font = `900 ${Math.round(56 * u)}px system-ui`;
    g.lineWidth = 9 * u;
    const kmh = Math.round(r.v * 3.6);
    g.strokeText(String(kmh), w - 70 * u, 74 * u);
    g.fillStyle = r.boostT > 0 ? '#ffc312' : '#fff';
    g.fillText(String(kmh), w - 70 * u, 74 * u);
    g.font = `800 ${Math.round(20 * u)}px system-ui`;
    g.lineWidth = 5 * u;
    g.strokeText('km/h', w - 70 * u, 100 * u);
    g.fillStyle = '#fff';
    g.fillText('km/h', w - 70 * u, 100 * u);
    if (!r.finished) {
      const left = Math.max(0, Math.round(TRACK_LEN - r.z));
      g.strokeText(`meta a ${left} m`, w - 70 * u, 128 * u);
      g.fillText(`meta a ${left} m`, w - 70 * u, 128 * u);
    }

    // Progreso de todos (barra vertical a la derecha).
    const bx = w - 34 * u;
    const by0 = 40 * u;
    const by1 = h - 60 * u;
    g.fillStyle = 'rgba(18,15,38,0.55)';
    roundRect(g, bx - 7 * u, by0 - 8 * u, 14 * u, by1 - by0 + 16 * u, 7 * u);
    g.fill();
    g.font = `${Math.round(18 * u)}px system-ui`;
    g.textAlign = 'center';
    g.fillText('🏁', bx, by0 - 12 * u);
    for (const q of [...game.racers].sort((a, b) => (a === r) - (b === r))) {
      const t = clamp(q.z / TRACK_LEN, 0, 1);
      const yy = by1 - (by1 - by0) * t;
      g.fillStyle = q.color;
      g.beginPath();
      g.arc(bx, yy, (q === r ? 11 : 7) * u, 0, TAU);
      g.fill();
      if (q === r) {
        g.lineWidth = 3 * u;
        g.strokeStyle = '#fff';
        g.stroke();
      }
    }

    // Petardos (abajo a la izquierda).
    const iy = h - 30 * u;
    g.textAlign = 'left';
    g.font = `${Math.round(38 * u)}px system-ui`;
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = i < Math.floor(r.turbo + 1e-6) ? 1 : 0.22;
      g.fillText('🧨', 20 * u + i * 44 * u, iy);
    }
    g.globalAlpha = 1;
    const frac = r.turbo >= 3 ? 1 : r.turbo - Math.floor(r.turbo);
    g.fillStyle = 'rgba(18,15,38,0.6)';
    roundRect(g, 22 * u, iy + 8 * u, 128 * u, 8 * u, 4 * u);
    g.fill();
    g.fillStyle = '#ff4757';
    roundRect(g, 22 * u, iy + 8 * u, Math.max(1, 128 * u * frac), 8 * u, 4 * u);
    g.fill();

    // Objeto (abajo a la derecha, junto a la barra).
    const box = 76 * u;
    const ox = w - 64 * u - box;
    const oy = h - 18 * u - box;
    g.fillStyle = 'rgba(18,15,38,0.7)';
    roundRect(g, ox, oy, box, box, 16 * u);
    g.fill();
    g.lineWidth = 4 * u;
    g.strokeStyle = r.item ? '#c0b6ff' : 'rgba(255,255,255,0.2)';
    g.stroke();
    g.textAlign = 'center';
    g.font = `${Math.round(48 * u)}px system-ui`;
    const em = r.rollT > 0 ? ROLL[Math.floor(game.t * 14) % ROLL.length] : ITEM_EMOJI[r.item];
    if (em) g.fillText(em, ox + box / 2, oy + box * 0.7);

    // Efectos de estado.
    if (r.shieldT > 0) {
      g.font = `800 ${Math.round(20 * u)}px system-ui`;
      g.fillStyle = '#7fd8ff';
      g.fillText(`☂️ ${Math.ceil(r.shieldT)}s`, ox + box / 2, oy - 8 * u);
    }
    if (r.boostT > 0) {
      // Líneas de velocidad.
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 2 * u;
      for (let i = 0; i < 14; i++) {
        const a = (i * 2.4 + game.t * 3) % TAU;
        const r0 = Math.min(w, h) * (0.45 + ((game.t * 3 + i * 0.37) % 0.3));
        g.beginPath();
        g.moveTo(w / 2 + Math.cos(a) * r0, h * 0.45 + Math.sin(a) * r0 * 0.6);
        g.lineTo(w / 2 + Math.cos(a) * (r0 + 60 * u), h * 0.45 + Math.sin(a) * (r0 + 60 * u) * 0.6);
        g.stroke();
      }
    }

    // Avisos flotantes de este jugador.
    g.textAlign = 'center';
    r.popups.forEach((q, i) => {
      const f = q.t / q.t0;
      const sc = 1 + Math.max(0, f - 0.8) * 1.5;
      g.save();
      g.translate(w / 2, h * 0.3 + i * 48 * u - (1 - f) * 20 * u);
      g.scale(sc, sc);
      g.globalAlpha = Math.min(1, f * 4);
      g.font = `900 ${Math.round(44 * u)}px system-ui`;
      g.lineWidth = 9 * u;
      g.strokeStyle = '#120f26';
      g.strokeText(q.text, 0, 0);
      g.fillStyle = q.color;
      g.fillText(q.text, 0, 0);
      g.restore();
    });
    g.globalAlpha = 1;

    if (game.phase === 'race' && game.raceT < 5 && !r.finished) {
      g.font = `700 ${Math.round(20 * u)}px system-ui`;
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.strokeStyle = '#120f26';
      g.lineWidth = 5 * u;
      const msg = 'Gira el móvil · DERRAPE: mantén y suelta · roza obstáculos = 🧨';
      g.strokeText(msg, w / 2, h - 26 * u);
      g.fillText(msg, w / 2, h - 26 * u);
    }
    if (r.finished && game.phase !== 'results') {
      g.fillStyle = 'rgba(18,15,38,0.35)';
      g.fillRect(0, 0, w, h);
      g.font = `900 ${Math.round(110 * u)}px system-ui`;
      g.lineWidth = 14 * u;
      g.strokeStyle = '#120f26';
      g.strokeText(`${r.place}º`, w / 2, h * 0.55);
      g.fillStyle = r.place === 1 ? '#ffc312' : '#fff';
      g.fillText(`${r.place}º`, w / 2, h * 0.55);
      g.font = `800 ${Math.round(32 * u)}px system-ui`;
      g.lineWidth = 7 * u;
      g.strokeText(fmtTime(r.finishTime), w / 2, h * 0.55 + 50 * u);
      g.fillStyle = '#fff';
      g.fillText(fmtTime(r.finishTime), w / 2, h * 0.55 + 50 * u);
    }
  }

  renderMapPanel(g, rect) {
    const game = this.game;
    g.save();
    g.translate(rect.x, rect.y);
    g.fillStyle = '#1e1a3d';
    g.fillRect(0, 0, rect.w, rect.h);
    const u = Math.min(rect.w, rect.h * 1.6) / 900;
    g.textAlign = 'left';
    g.font = `900 ${Math.round(40 * u)}px system-ui`;
    g.fillStyle = '#ffc312';
    g.fillText('CLASIFICACIÓN', 40 * u, 70 * u);
    game.ranking().forEach((r, i) => {
      const y = 130 * u + i * 62 * u;
      g.fillStyle = r.color;
      g.beginPath();
      g.arc(60 * u, y - 12 * u, 20 * u, 0, TAU);
      g.fill();
      g.fillStyle = '#fff';
      g.font = `900 ${Math.round(34 * u)}px system-ui`;
      g.fillText(`${i + 1}º  ${r.name}${r.isBot ? ' 🤖' : ''}`, 95 * u, y);
      g.font = `700 ${Math.round(22 * u)}px system-ui`;
      g.fillStyle = '#a49fc8';
      g.fillText(r.finished ? fmtTime(r.finishTime) : `${Math.round(r.z)} m`, rect.w - 190 * u, y);
    });
    g.restore();
  }

  renderOverlay(g, w, h) {
    const game = this.game;
    const b = game.banner;
    if (b) {
      const pop = b.big ? 1 + Math.max(0, b.t - 0.6) * 0.9 : 1;
      g.save();
      g.translate(w / 2, h / 2);
      g.scale(pop, pop);
      g.textAlign = 'center';
      g.font = `900 ${Math.round(h * 0.22)}px system-ui`;
      g.lineWidth = 16;
      g.strokeStyle = '#120f26';
      g.strokeText(b.text, 0, h * 0.07);
      g.fillStyle = b.color || '#ffc312';
      g.fillText(b.text, 0, h * 0.07);
      g.restore();
    }
    if (game.phase === 'countdown') {
      g.textAlign = 'center';
      g.font = `800 ${Math.round(h * 0.03)}px system-ui`;
      g.fillStyle = '#fff';
      g.strokeStyle = '#120f26';
      g.lineWidth = 6;
      const msg = '📱 Coged el móvil en horizontal, como un volante';
      g.strokeText(msg, w / 2, h * 0.92);
      g.fillText(msg, w / 2, h * 0.92);
    }
    // Teletipo de jugadas.
    g.textAlign = 'center';
    game.feed.forEach((f, i) => {
      const y = h - 70 - (game.feed.length - 1 - i) * 30;
      g.globalAlpha = Math.min(1, f.t * 2);
      g.font = '800 20px system-ui';
      const tw = g.measureText(f.text).width + 30;
      g.fillStyle = 'rgba(18,15,38,0.75)';
      roundRect(g, w / 2 - tw / 2, y - 21, tw, 30, 15);
      g.fill();
      g.fillStyle = '#fff';
      g.fillText(f.text, w / 2, y);
    });
    g.globalAlpha = 1;
    if (game.phase === 'results') this.renderResults(g, w, h);
  }

  renderResults(g, w, h) {
    const game = this.game;
    g.fillStyle = 'rgba(10,8,22,0.93)';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.font = `900 ${Math.round(h * 0.075)}px system-ui`;
    g.fillStyle = '#ffc312';
    g.fillText('🏁 ¡FIN DE LA BAJADA! 🏁', w / 2, h * 0.14);
    const rank = game.ranking();
    const order = [1, 0, 2, 3];
    const heights = [0.3, 0.22, 0.16, 0.1];
    const bw = Math.min(230, w * 0.17);
    order.forEach((idx, col) => {
      const r = rank[idx];
      if (!r) return;
      const x = w / 2 + (col - 1.5) * (bw + 18);
      const ph = h * heights[idx];
      const y = h * 0.78 - ph;
      g.fillStyle = r.color;
      roundRect(g, x - bw / 2, y, bw, ph, 12);
      g.fill();
      g.fillStyle = '#120f26';
      g.font = `900 ${Math.round(h * 0.06)}px system-ui`;
      g.fillText(`${idx + 1}º`, x, y + h * 0.07);
      g.save();
      g.translate(x, y - 6);
      const s = h * 0.06;
      g.scale(s, s);
      drawCart(g, { ...r, vx: 0, boostT: 0, stunT: 0, invulnT: 0, shieldT: 0, spin: 0, driftHeld: false }, game.t, false);
      g.restore();
      g.fillStyle = '#fff';
      g.font = `800 ${Math.round(h * 0.03)}px system-ui`;
      g.fillText(r.name, x, y - h * 0.2);
      g.font = `700 ${Math.round(h * 0.019)}px system-ui`;
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.fillText(`${r.finished ? fmtTime(r.finishTime) : 'sin llegar'} · ${r.stats.near} roces · ${r.stats.hits} 🍉`, x, y - h * 0.17);
    });
    g.font = `700 ${Math.round(h * 0.024)}px system-ui`;
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillText('El anfitrión elige en su móvil: 🔁 Revancha o 🏠 Menú   ·   (teclado: Enter / Esc)', w / 2, h * 0.9);
  }
}

// =================================================================== sprites
// Todo en metros: origen en el suelo, centro del objeto; y negativa = arriba.

function drawCart(g, r, t, empty) {
  const color = r ? r.color : '#9aa5b1';
  g.save();
  if (r) {
    if (r.invulnT > 0 && r.stunT <= 0) g.globalAlpha *= 0.55 + 0.35 * Math.sin(t * 30);
    if (r.stunT > 0) g.scale(Math.cos(r.spin) || 0.05, 1);
    const lean = clamp(-r.vx / 14, -1, 1) * 0.1 + (r.driftHeld ? r.steer * 0.12 : 0);
    g.transform(1, 0, lean, 1, 0, 0);
  } else {
    g.rotate(Math.sin(t * 9) * 0.03);
  }
  // Llamas del petardo.
  if (r && r.boostT > 0) {
    const fl = 0.6 + Math.random() * 0.5;
    g.fillStyle = 'rgba(255,120,30,0.85)';
    g.beginPath();
    g.ellipse(0, -0.3, 0.45 * fl, 0.32 * fl, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,230,120,0.95)';
    g.beginPath();
    g.ellipse(0, -0.32, 0.25 * fl, 0.18 * fl, 0, 0, TAU);
    g.fill();
  }
  // Ruedas.
  g.fillStyle = '#1a1a22';
  g.fillRect(-0.78, -0.3, 0.24, 0.3);
  g.fillRect(0.54, -0.3, 0.24, 0.3);
  g.fillStyle = '#8a96a3';
  g.fillRect(-0.82, -0.42, 1.64, 0.09);
  if (r && !empty) {
    // Conductor dentro de la cesta (se ve a través de la rejilla).
    g.fillStyle = shadeHex(color, -0.15);
    roundRect(g, -0.42, -1.6, 0.84, 0.95, 0.25);
    g.fill();
    g.fillStyle = '#f1c27d';
    g.beginPath();
    g.arc(0, -1.62, 0.12, 0, TAU);
    g.fill();
    // Casco (lo vemos por detrás).
    g.fillStyle = color;
    g.beginPath();
    g.arc(0, -1.9, 0.34, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.fillRect(-0.05, -2.23, 0.1, 0.62);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.arc(-0.12, -2.02, 0.1, 0, TAU);
    g.fill();
    if (r.boostT > 0 || r.finished) {
      // Brazos arriba: ¡yuju!
      g.strokeStyle = shadeHex(color, -0.15);
      g.lineWidth = 0.14;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-0.35, -1.45);
      g.lineTo(-0.65, -2.2);
      g.moveTo(0.35, -1.45);
      g.lineTo(0.65, -2.2);
      g.stroke();
    }
  }
  // Cesta de rejilla.
  g.fillStyle = 'rgba(205,215,228,0.18)';
  g.beginPath();
  g.moveTo(-0.74, -0.42);
  g.lineTo(0.74, -0.42);
  g.lineTo(0.88, -1.35);
  g.lineTo(-0.88, -1.35);
  g.closePath();
  g.fill();
  g.strokeStyle = '#d6dee8';
  g.lineWidth = 0.035;
  g.beginPath();
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    g.moveTo(-0.74 + 1.48 * u, -0.42);
    g.lineTo(-0.88 + 1.76 * u, -1.35);
  }
  for (const yy of [-0.65, -0.9, -1.12]) {
    const k = (-0.42 - yy) / 0.93;
    const half = 0.74 + 0.14 * k;
    g.moveTo(-half, yy);
    g.lineTo(half, yy);
  }
  g.stroke();
  g.lineWidth = 0.06;
  g.strokeRect(-0.88, -1.35, 1.76, 0.0001);
  // Asa con el color del jugador.
  g.fillStyle = '#cfd8e3';
  g.fillRect(-0.95, -1.42, 1.9, 0.08);
  g.fillStyle = color;
  g.fillRect(-0.6, -1.45, 1.2, 0.14);
  if (r && !empty) {
    // Banderín para reconocerse de lejos.
    g.strokeStyle = '#ddd';
    g.lineWidth = 0.05;
    g.beginPath();
    g.moveTo(0.8, -1.35);
    g.lineTo(0.8, -2.7);
    g.stroke();
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0.8, -2.7);
    g.lineTo(1.45 + Math.sin(t * 12) * 0.08, -2.5);
    g.lineTo(0.8, -2.3);
    g.fill();
    // Matrícula con el número.
    g.fillStyle = '#fff';
    g.fillRect(-0.28, -0.85, 0.56, 0.34);
    g.fillStyle = color;
    textM(g, String((r.slot ?? 0) + 1), 0, -0.56, 0.3);
    // Petardo atado detrás.
    g.fillStyle = '#d62828';
    g.fillRect(-0.12, -0.5, 0.24, 0.16);
  }
  g.restore();
  if (r && r.shieldT > 0) {
    // Paraguas.
    g.strokeStyle = '#444';
    g.lineWidth = 0.05;
    g.beginPath();
    g.moveTo(0, -1.9);
    g.lineTo(0, -2.9);
    g.stroke();
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#fff' : r.color;
      g.beginPath();
      g.moveTo(0, -3.2);
      g.arc(0, -2.75, 1.05, Math.PI + (i / 6) * Math.PI, Math.PI + ((i + 1) / 6) * Math.PI);
      g.closePath();
      g.fill();
    }
  }
  if (r && r.stunT > 0) {
    g.fillStyle = '#ffe14d';
    for (let k = 0; k < 3; k++) {
      const a = t * 7 + (k * TAU) / 3;
      star(g, Math.cos(a) * 0.55, -2.35 + Math.sin(a) * 0.15, 0.13);
    }
  }
}

function drawCrate(g) {
  g.fillStyle = '#c8873a';
  g.fillRect(-0.75, -1.1, 1.5, 1.1);
  g.strokeStyle = '#8a5520';
  g.lineWidth = 0.06;
  g.strokeRect(-0.75, -1.1, 1.5, 1.1);
  g.beginPath();
  g.moveTo(-0.75, -0.37);
  g.lineTo(0.75, -0.37);
  g.moveTo(-0.75, -0.74);
  g.lineTo(0.75, -0.74);
  g.stroke();
  for (let i = 0; i < 4; i++) {
    const x = -0.52 + i * 0.35;
    g.fillStyle = '#ff9f1a';
    g.beginPath();
    g.arc(x, -1.2, 0.17, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.arc(x - 0.05, -1.26, 0.05, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#2e7d32';
  g.fillRect(-0.2, -1.4, 0.1, 0.06);
}

function drawCone(g) {
  g.fillStyle = '#333';
  g.fillRect(-0.4, -0.08, 0.8, 0.08);
  g.fillStyle = '#ff7a1a';
  g.beginPath();
  g.moveTo(-0.32, -0.08);
  g.lineTo(0, -0.9);
  g.lineTo(0.32, -0.08);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(-0.2, -0.38);
  g.lineTo(-0.12, -0.58);
  g.lineTo(0.12, -0.58);
  g.lineTo(0.2, -0.38);
  g.fill();
}

function drawBarrier(g, hw, t) {
  g.fillStyle = '#555';
  for (let x = -hw + 0.3; x <= hw - 0.2; x += 2.2) g.fillRect(x - 0.06, -0.75, 0.12, 0.75);
  g.save();
  g.beginPath();
  g.rect(-hw, -1.25, hw * 2, 0.55);
  g.clip();
  g.fillStyle = '#fff';
  g.fillRect(-hw, -1.25, hw * 2, 0.55);
  g.fillStyle = '#e63946';
  for (let x = -hw - 1; x < hw + 1; x += 0.9) {
    g.beginPath();
    g.moveTo(x, -0.7);
    g.lineTo(x + 0.45, -0.7);
    g.lineTo(x + 0.9, -1.25);
    g.lineTo(x + 0.45, -1.25);
    g.fill();
  }
  g.restore();
  g.strokeStyle = '#333';
  g.lineWidth = 0.05;
  g.strokeRect(-hw, -1.25, hw * 2, 0.55);
  const on = Math.sin(t * 8) > 0;
  g.fillStyle = on ? '#ffd23f' : '#7a6420';
  for (const x of [-hw + 0.25, hw - 0.25]) {
    g.beginPath();
    g.arc(x, -1.38, 0.13, 0, TAU);
    g.fill();
  }
}

function drawVan(g) {
  g.fillStyle = '#1a1a22';
  g.fillRect(-1.15, -0.45, 0.4, 0.45);
  g.fillRect(0.75, -0.45, 0.4, 0.45);
  g.fillStyle = '#f2f2f2';
  roundRect(g, -1.25, -2.7, 2.5, 2.35, 0.15);
  g.fill();
  g.fillStyle = '#d8d8d8';
  g.fillRect(-1.25, -0.6, 2.5, 0.25);
  g.fillStyle = '#2b3a55';
  g.fillRect(-1.05, -2.5, 0.95, 0.6);
  g.fillRect(0.1, -2.5, 0.95, 0.6);
  g.strokeStyle = '#bbb';
  g.lineWidth = 0.04;
  g.beginPath();
  g.moveTo(0, -2.6);
  g.lineTo(0, -0.62);
  g.stroke();
  g.fillStyle = '#e63946';
  g.fillRect(-1.22, -1.0, 0.18, 0.38);
  g.fillRect(1.04, -1.0, 0.18, 0.38);
  g.fillStyle = '#2e7d32';
  g.fillRect(-1.25, -1.55, 2.5, 0.38);
  g.fillStyle = '#fff';
  textM(g, 'FRUTAS PACO', 0, -1.25, 0.26);
}

function drawBarrel(g, roll) {
  g.fillStyle = '#8b5a2b';
  g.beginPath();
  g.arc(0, -0.55, 0.55, 0, TAU);
  g.fill();
  g.strokeStyle = '#5c3a17';
  g.lineWidth = 0.07;
  g.beginPath();
  g.arc(0, -0.55, 0.42, 0, TAU);
  g.stroke();
  g.lineWidth = 0.05;
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = roll + (i * Math.PI) / 4;
    g.moveTo(Math.cos(a) * 0.42, -0.55 + Math.sin(a) * 0.42);
    g.lineTo(-Math.cos(a) * 0.42, -0.55 - Math.sin(a) * 0.42);
  }
  g.stroke();
  g.fillStyle = '#3b2610';
  g.beginPath();
  g.arc(0, -0.55, 0.08, 0, TAU);
  g.fill();
}

function drawRamp(g) {
  g.fillStyle = '#7a5a2e';
  g.beginPath();
  g.moveTo(-1.75, 0);
  g.lineTo(1.75, 0);
  g.lineTo(1.55, -0.85);
  g.lineTo(-1.55, -0.85);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffc312';
  g.beginPath();
  g.moveTo(-1.6, -0.06);
  g.lineTo(1.6, -0.06);
  g.lineTo(1.45, -0.8);
  g.lineTo(-1.45, -0.8);
  g.closePath();
  g.fill();
  g.fillStyle = '#1a1a22';
  for (let i = -1; i <= 1; i++) {
    const x = i * 0.9;
    g.beginPath();
    g.moveTo(x - 0.35, -0.2);
    g.lineTo(x, -0.62);
    g.lineTo(x + 0.35, -0.2);
    g.lineTo(x + 0.2, -0.2);
    g.lineTo(x, -0.44);
    g.lineTo(x - 0.2, -0.2);
    g.fill();
  }
}

function drawBox(g, t) {
  const bob = Math.sin(t * 4) * 0.12;
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.ellipse(0, 0, 0.45, 0.1, 0, 0, TAU);
  g.fill();
  g.save();
  g.translate(0, -1.15 + bob);
  g.rotate(Math.sin(t * 2) * 0.25);
  const hue = (t * 80) % 360;
  g.fillStyle = `hsl(${hue},90%,60%)`;
  roundRect(g, -0.5, -0.5, 1, 1, 0.18);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  roundRect(g, -0.4, -0.4, 0.8, 0.8, 0.14);
  g.fill();
  g.fillStyle = `hsl(${hue},90%,45%)`;
  textM(g, '?', 0, 0.22, 0.65);
  g.restore();
}

function drawMelon(g, rot) {
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath();
  g.ellipse(0, 0, 0.45, 0.1, 0, 0, TAU);
  g.fill();
  g.save();
  g.translate(0, -0.46);
  g.rotate(rot);
  g.fillStyle = '#2e9e44';
  g.beginPath();
  g.arc(0, 0, 0.45, 0, TAU);
  g.fill();
  g.strokeStyle = '#155d27';
  g.lineWidth = 0.08;
  for (let i = -1; i <= 1; i++) {
    g.beginPath();
    g.ellipse(i * 0.18, 0, 0.08, 0.42, 0, 0, TAU);
    g.stroke();
  }
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.4)';
  g.beginPath();
  g.arc(-0.15, -0.65, 0.09, 0, TAU);
  g.fill();
}

function drawLamp(g, side) {
  g.fillStyle = '#2f3440';
  g.fillRect(-0.07, -5.2, 0.14, 5.2);
  g.fillRect(-0.18, -0.4, 0.36, 0.4);
  g.strokeStyle = '#2f3440';
  g.lineWidth = 0.1;
  g.beginPath();
  g.moveTo(0, -5.1);
  g.quadraticCurveTo(-side * 0.4, -5.6, -side * 0.9, -5.4);
  g.stroke();
  const lx = -side * 0.9;
  const glow = g.createRadialGradient(lx, -5.2, 0.05, lx, -5.2, 1.4);
  glow.addColorStop(0, 'rgba(255,230,150,0.9)');
  glow.addColorStop(1, 'rgba(255,230,150,0)');
  g.fillStyle = glow;
  g.beginPath();
  g.arc(lx, -5.2, 1.4, 0, TAU);
  g.fill();
  g.fillStyle = '#fff3c4';
  g.fillRect(lx - 0.18, -5.35, 0.36, 0.2);
}

function drawBunting(g, hue, t) {
  const y0 = -7.4;
  const sag = 1.1;
  const x0 = -WALL + 0.2;
  const x1 = WALL - 0.2;
  const yAt = (x) => y0 + sag * (1 - ((x - (x0 + x1) / 2) / ((x1 - x0) / 2)) ** 2);
  g.strokeStyle = '#555';
  g.lineWidth = 0.04;
  g.beginPath();
  for (let x = x0; x <= x1; x += 0.5) (x === x0 ? g.moveTo(x, yAt(x)) : g.lineTo(x, yAt(x)));
  g.stroke();
  let k = hue;
  for (let x = x0 + 0.4; x < x1 - 0.3; x += 0.85) {
    const y = yAt(x);
    const sway = Math.sin(t * 3 + x) * 0.06;
    g.fillStyle = FLAGS[k++ % FLAGS.length];
    g.beginPath();
    g.moveTo(x - 0.3, y);
    g.lineTo(x + 0.3, y);
    g.lineTo(x + sway, y + 0.7);
    g.closePath();
    g.fill();
  }
}

function drawBanner(g, o) {
  const half = ROAD_HALF + 0.8;
  g.fillStyle = '#3a3f4b';
  g.fillRect(-half - 0.12, -6.8, 0.24, 6.8);
  g.fillRect(half - 0.12, -6.8, 0.24, 6.8);
  if (o.finish) {
    const cols = 16;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < cols; c++) {
        g.fillStyle = (r + c) % 2 ? '#111' : '#fff';
        g.fillRect(-half + (c / cols) * half * 2, -6.8 + r * 0.4, (half * 2) / cols + 0.01, 0.4);
      }
    }
    g.fillStyle = o.color;
    g.fillRect(-half, -6.0, half * 2, 1.3);
    g.fillStyle = '#120f26';
    textM(g, o.text, 0, -4.95, 1.05);
  } else {
    g.fillStyle = o.color;
    g.fillRect(-half, -6.8, half * 2, 1.5);
    g.fillStyle = '#fff';
    textM(g, o.text, 0, -5.6, 1.0);
  }
}

// ------------------------------------------------------------ utilidades
function layout(n, w, h) {
  if (n <= 1) return [{ x: 0, y: 0, w, h }];
  if (n === 2) return [{ x: 0, y: 0, w, h: h / 2 }, { x: 0, y: h / 2, w, h: h / 2 }];
  const hw = w / 2;
  const hh = h / 2;
  return [
    { x: 0, y: 0, w: hw, h: hh },
    { x: hw, y: 0, w: hw, h: hh },
    { x: 0, y: hh, w: hw, h: hh },
    { x: hw, y: hh, w: hw, h: hh },
  ];
}

function quad(g, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.lineTo(x3, y3);
  g.lineTo(x4, y4);
  g.closePath();
  g.fill();
}

// Texto en metros: escalamos un tamaño "normal" en vez de pedir fuentes diminutas.
function textM(g, text, x, y, size) {
  g.save();
  g.translate(x, y);
  g.scale(size / 100, size / 100);
  g.font = '900 100px system-ui';
  g.textAlign = 'center';
  g.fillText(text, 0, 0);
  g.restore();
}

function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

function roundRect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex, amt) {
  const [r, g, b] = rgb(hex);
  const f = (c) => Math.round(clamp(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt, 0, 255));
  return `#${[f(r), f(g), f(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
