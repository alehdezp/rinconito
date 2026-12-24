// La calle entera, desde la salida hasta la plaza del baile, y el cielo que va
// de la tarde a la noche según se avanza.
import * as THREE from '/vendor/three.module.js';
import { Part } from '../cabras/models.js';
import { banana, cactus, palm } from '../golf/props.js';
import { bottle, casa, done, extra, lanterns, mesh, mix, pennants, shot, timple } from './models.js';
import { poseDance, poseRest } from '../magos.js';
import { END, axis, heading, rise } from './route.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
export const ROAD = 3.35; // media calzada
const WALK = 5.1; // hasta dónde llega la acera
export const TOP = rise(END);
/** El rincón de llorar: detrás del muro de la plaza, bajo una farola. */
export const CORNER = { x: -9.2, z: -END + 0.2 };
export const cryAt = (i) => [CORNER.x + 0.1 + i * 1.55, TOP + 0.14, CORNER.z + (i % 2) * 0.35];
export const PARTY = -END - 17;
const rnd = (k) => Math.abs(Math.sin(k * 127.1 + 311.7) * 43758.5453) % 1;

const FEST = ['#ff4757', '#ffd23f', '#3ec9a7', '#ffffff', '#3e8bff', '#ff8a3d'];

function cobbles() {
  const n = 512;
  const [c, b] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: n, height: n }));
  const [g, q] = [c.getContext('2d'), b.getContext('2d')];
  g.fillStyle = '#7f6d5f';
  g.fillRect(0, 0, n, n);
  q.fillStyle = '#000';
  q.fillRect(0, 0, n, n);
  const rows = 12;
  const cols = 10;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const k = y * cols + x;
      const [w, h] = [n / cols, n / rows];
      const px = (x + (y % 2) * 0.5) * w + 3;
      const [sw, sh] = [w - 6 - rnd(k) * 4, h - 6 - rnd(k + 9) * 4];
      const tone = ['#c9b49c', '#b8a28b', '#d6c4ab', '#a9958a', '#c4a888'][Math.floor(rnd(k + 3) * 5)];
      for (const off of [0, -n]) {
        g.fillStyle = tone;
        g.beginPath();
        g.roundRect(px + off, y * h + 3, sw, sh, 12);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.16)';
        g.beginPath();
        g.roundRect(px + off + 4, y * h + 6, sw - 10, sh * 0.4, 9);
        g.fill();
        const r = q.createRadialGradient(px + off + sw / 2, y * h + 3 + sh / 2, 2, px + off + sw / 2, y * h + 3 + sh / 2, w * 0.62);
        r.addColorStop(0, '#fff');
        r.addColorStop(1, '#666');
        q.fillStyle = r;
        q.beginPath();
        q.roundRect(px + off, y * h + 3, sw, sh, 12);
        q.fill();
      }
    }
  }
  return [c, b].map((k, i) => {
    const t = new THREE.CanvasTexture(k);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (!i) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

export function sign(text, bg, fg, w = 1024, h = 160, size = 104) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  FEST.forEach((k, i) => {
    g.fillStyle = k;
    g.fillRect((i * w) / 6, 0, w / 6, h * 0.09);
    g.fillRect(((5 - i) * w) / 6, h * 0.91, w / 6, h * 0.09);
  });
  g.fillStyle = fg;
  g.font = `900 ${size}px system-ui`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h * 0.53, w * 0.94);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Stage {
  constructor(scene, mat, colors) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.mat = mat;
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.3, 2.1, 1.9) });
    this.street();
    this.houses();
    this.fiestaBits();
    this.plaza(colors);
    this.corner();
    this.sky(scene);
  }

  put(geo, x, y, z, ry = 0, k = 1, mat = this.mat, shadow = true) {
    const o = mesh(geo, mat, this.group, shadow);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.scale.setScalar(k);
    return o;
  }

  // -------------------------------------------------------------------- calle
  street() {
    const [map, bump] = cobbles();
    this.road = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.86, vertexColors: true });
    // Perfil de lado a lado: monte, acera, bordillo, calzada y vuelta.
    const cut = [[-46, -5], [-20, -1.6], [-9, -0.1], [-WALK, 0.14], [-ROAD - 0.16, 0.14], [-ROAD, 0], [ROAD, 0], [ROAD + 0.16, 0.14], [WALK, 0.14], [9, -0.1], [20, -1.6], [46, -5]];
    const CH = 34;
    for (let s0 = -34; s0 < END - 4; s0 += CH) {
      const pos = [];
      const col = [];
      const uv = [];
      const idx = [];
      const rows = 17;
      const C = new THREE.Color();
      let n = 0;
      for (let k = 0; k < cut.length - 1; k++) {
        const [a, b] = [cut[k], cut[k + 1]];
        const road = k === 5;
        const across = road ? [-1, -0.75, -0.5, -0.268, -0.265, -0.232, -0.229, 0, 0.229, 0.232, 0.265, 0.268, 0.5, 0.75, 1] : [-1, 1];
        const parts = across.length - 1;
        for (let j = 0; j <= rows; j++) {
          const s = Math.min(END - 4, s0 + (j / rows) * CH);
          for (let i = 0; i <= parts; i++) {
            const u = (across[i] + 1) / 2;
            const x = a[0] + (b[0] - a[0]) * u;
            const wild = k < 2 || k > 8;
            pos.push(axis(s) + x, rise(s) + a[1] + (b[1] - a[1]) * u + (wild && Math.abs(x) > 9 ? Math.sin(s * 0.13 + x) * 0.7 : 0), -s);
            // Las lindes entre carriles van en piedra clara, para leer la calle de un vistazo.
            const edge = road && [0.232, 0.265].includes(Math.abs(across[i]));
            const c = road ? (edge ? '#fff8e0' : '#e2d2c4') : k === 2 || k === 8 ? '#d8b98e' : wild ? (Math.floor(s / 6) % 2 ? '#8faa4e' : '#a8b45a') : k === 4 || k === 6 ? '#fff0d8' : '#e6d0b4';
            C.set(c).multiplyScalar(edge ? 1.7 : road ? 0.92 : 1.05);
            col.push(C.r, C.g, C.b);
            uv.push(x / 3.4, s / 3.8);
          }
        }
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < parts; i++) {
            const q = n + j * (parts + 1) + i;
            idx.push(q, q + 1, q + parts + 1, q + 1, q + parts + 2, q + parts + 1);
          }
        }
        n += (rows + 1) * (parts + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const o = mesh(g, this.road, this.group);
      o.castShadow = false;
    }
  }

  houses() {
    const paint = ['#ffcf6b', '#ff8f6b', '#7fc4d8', '#fff1dc', '#f2a0b4', '#a8cf8a', '#ffb04a', '#e87a5a', '#c9a8e0', '#fff1dc'];
    const kinds = paint.map((wall, i) => {
      const o = { w: [6.4, 5, 7.2, 5.6, 6, 4.6, 6.8, 5.2, 6.2, 7][i], floors: i % 4 === 1 ? 1 : 2, wall, trim: i % 3 ? '#ffffff' : '#fff0c8', wood: ['#7a4a26', '#2f6f4a', '#8a5228', '#5f3a20'][i % 4], balcony: ['largo', 'cajon', 'largo', 'macetas'][i % 4], seed: i };
      return { w: o.w, geo: casa(o) };
    });
    const green = [palm(), banana(), cactus()];
    for (const side of [-1, 1]) {
      let s = -30;
      let k = side > 0 ? 3 : 0;
      while (s < END - 24) {
        const gap = rnd(k * 3 + side) < 0.2 && s > 30;
        if (gap) {
          // Hueco entre casas: se ve el monte, con sus palmeras y plataneras.
          for (let i = 0; i < 3; i++) this.put(green[(k + i) % 3], axis(s + 2 + i * 2) + side * (7 + rnd(k + i) * 4), rise(s + 2 + i * 2) - 0.2, -(s + 2 + i * 2.2), rnd(k + i) * TAU, (k + i) % 3 === 2 ? 1 : 1.35);
          s += 7.5;
        } else {
          const h = kinds[Math.floor(rnd(k * 7.7 + side) * kinds.length)];
          const m = s + h.w / 2;
          this.put(h.geo, axis(m) + side * WALK, rise(m) + 0.1, -m, -side * HALF + (heading(m) - Math.PI * Math.sign(heading(m) || 1)));
          s += h.w + 0.25;
        }
        k++;
      }
    }
  }

  fiestaBits() {
    const flags = [pennants(5.2, FEST), pennants(5.2, ['#ffffff', '#1f7fd0', '#ffd23f'])];
    for (let s = 6, i = 0; s < END - 60; s += 15, i++) this.put(flags[i % 2], axis(s), rise(s) + 6.1, -s, 0);
    const [cord, glow] = lanterns(5.2);
    for (let s = END - 60; s < END - 8; s += 9) {
      this.put(cord, axis(s), rise(s) + 5.8, -s);
      this.put(glow, axis(s), rise(s) + 5.8, -s, 0, 1, this.glow, false);
    }
    this.lights = [cord, glow];
    // Farolas de hierro pegadas al bordillo.
    const p = new Part();
    p.limb([0, 0, 0], [0, 3.6, 0], 0.09, 0.055, '#2b2a36', 9);
    p.ball([0, 0.15, 0], [0.18, 0.18, 0.18], '#2b2a36', [0, 0, 0], 10);
    p.add(new THREE.ConeGeometry(0.3, 0.26, 6), '#2b2a36', { p: [0, 4.2, 0] });
    this.lamp = done(p);
    this.bulb = done(new Part().add(new THREE.CylinderGeometry(0.2, 0.13, 0.42, 6), '#ffe0a0', { p: [0, 3.85, 0] }));
    for (let s = 20, i = 0; s < END - 20; s += 26, i++) {
      const x = axis(s) + (i % 2 ? 1 : -1) * 4.5;
      this.put(this.lamp, x, rise(s) + 0.12, -s);
      this.put(this.bulb, x, rise(s) + 0.12, -s, 0, 1, this.glow, false);
    }
    // Público en la acera, animando.
    this.fans = [];
    const base = [0, 1, 2, 3].map((i) => {
      const m = extra({ sex: i % 2 ? 'maga' : 'mago', look: i, color: ['#d8303f', '#2f8f5a', '#f0a020', '#3e6bd0'][i], wear: { head: 'mago', top: 'mago', legs: 'mago', feet: 'mago' } }, this.mat);
      poseDance(m, i * 0.37 + 0.2);
      m.body.rotation.y = 0;
      m.root.updateMatrixWorld(true);
      return m;
    });
    for (let s = 26, i = 0; s < END - 30; s += 19 + rnd(i) * 14, i++) {
      const o = base[i % 4].root.clone();
      const side = i % 2 ? 1 : -1;
      o.position.set(axis(s) + side * 4.25, rise(s) + 0.14, -s);
      o.rotation.y = -side * (HALF + 0.5) + (side < 0 ? 0 : 0);
      this.group.add(o);
      this.fans.push({ o, y: o.position.y, k: i });
    }
  }

  // -------------------------------------------------------------------- plaza
  plaza(colors) {
    const y = TOP;
    const p = new Part();
    // Suelo ajedrezado y muro bajo encalado, con la puerta en medio.
    p.add(new THREE.BoxGeometry(44, 0.6, 46, 44, 1, 46), (v) => ((Math.floor((v.x + 60) / 2) + Math.floor((v.z + END + 90) / 2)) % 2 ? '#d99a6a' : '#f2d3a4'), { p: [0, y - 0.3, -END - 19] });
    for (const s of [-1, 1]) {
      p.add(new THREE.BoxGeometry(13.5, 2.1, 0.5, 12, 6, 1), (v) => (v.y < y + 0.5 ? '#b9785a' : '#fff4e2'), { p: [s * 9.6, y + 1.05, -END - 2.4] });
      p.add(new THREE.BoxGeometry(13.7, 0.2, 0.7), '#c05334', { p: [s * 9.6, y + 2.2, -END - 2.4] });
      // Portada de cantería.
      p.add(new THREE.BoxGeometry(1.15, 4.4, 1.1, 1, 9, 1), (v) => (Math.floor((v.y - y) * 2.05) % 2 ? '#a08d7c' : '#b9a693'), { p: [s * 2.5, y + 2.2, -END - 2.4] });
      p.add(new THREE.BoxGeometry(1.5, 0.3, 1.45), '#d2bfa8', { p: [s * 2.5, y + 4.5, -END - 2.4] });
      p.ball([s * 2.5, y + 4.95, -END - 2.4], 0.36, '#d2bfa8', [0, 0, 0], 16);
      for (let k = 0; k < 9; k++) p.ball([s * (1.86 - (k % 2) * 0.08), y + 0.5 + k * 0.45, -END - 1.86], 0.2, ['#ff4d6d', '#3fae4a', '#ffd23f', '#ff7ac0'][k % 4], [0, 0, 0], 8);
      // Cordón rojo de discoteca.
      for (const z of [1.2, 3.6]) {
        p.limb([s * 1.95, y, -END + z - 2], [s * 1.95, y + 1.05, -END + z - 2], 0.045, 0.045, '#ffcf3a', 10);
        p.ball([s * 1.95, y + 1.1, -END + z - 2], 0.09, '#ffcf3a', [0, 0, 0], 10);
        p.add(new THREE.CylinderGeometry(0.22, 0.25, 0.07, 16), '#ffcf3a', { p: [s * 1.95, y + 0.03, -END + z - 2] });
      }
      for (let k = 0; k < 8; k++) {
        const at = (u) => [s * 1.95, y + 1.02 - 0.4 * (1 - (2 * u - 1) ** 2), -END - 0.8 + u * 2.4];
        p.limb(at(k / 8), at((k + 1) / 8), 0.05, 0.05, '#d8203f', 8);
      }
    }
    p.add(new THREE.BoxGeometry(6.2, 0.35, 0.9), '#7a4a26', { p: [0, y + 4.15, -END - 2.4] });
    p.add(new THREE.BoxGeometry(3.4, 0.03, 9), '#c9203f', { p: [0, y + 0.025, -END + 0.4] }); // alfombra
    // Suelo llano delante de la puerta.
    p.add(new THREE.BoxGeometry(32, 0.5, 9, 24, 1, 8), (v) => ((Math.floor(v.x + 40) + Math.floor(-v.z)) % 2 ? '#cbb196' : '#bda186'), { p: [0, y - 0.255, -END + 1.6] });

    // Ayuntamiento, iglesia y escenario al fondo.
    const back = -END - 38;
    p.add(new THREE.BoxGeometry(10, 8, 6, 6, 12, 1), (v) => (v.y < y + 1 ? '#c98a5a' : '#fff4e2'), { p: [-9, y + 4, back - 2] });
    p.add(new THREE.BoxGeometry(4.2, 14, 4.2, 1, 14, 1), (v) => (Math.abs(v.x + 15.5) > 1.7 ? '#8a7668' : '#fff4e2'), { p: [-15.5, y + 7, back - 2] });
    p.add(new THREE.ConeGeometry(3.3, 3, 4), '#c05334', { p: [-15.5, y + 15.4, back - 2], r: [0, TAU / 8, 0] });
    p.add(new THREE.BoxGeometry(1.7, 2.6, 0.3), '#2a2030', { p: [-15.5, y + 11.4, back + 0.05] });
    p.ball([-15.5, y + 11.2, back + 0.2], [0.55, 0.7, 0.4], '#ffcf3a', [0, 0, 0], 14);
    p.add(new THREE.BoxGeometry(2.4, 3.6, 0.3), '#7a4a26', { p: [-9, y + 1.8, back + 1.05] });
    for (const x of [-12, -6]) p.add(new THREE.BoxGeometry(1.2, 2.2, 0.3), '#ffd98a', { p: [x, y + 4.6, back + 1.05] });
    p.add(new THREE.BoxGeometry(12, 1.2, 5), (v) => (Math.floor((v.x + 60) * 1.5) % 2 ? '#7a4a26' : '#8f5a30'), { p: [4, y + 0.6, back + 5] });
    for (const x of [-1.8, 9.8]) p.add(new THREE.CylinderGeometry(0.14, 0.18, 5.4, 10), (v) => (Math.floor(v.y * 2) % 2 ? '#ff4757' : '#ffffff'), { p: [x, y + 2.7, back + 7.2] });
    for (const x of [-1, 9]) {
      p.add(new THREE.BoxGeometry(1.2, 2.2, 1), '#1e1a28', { p: [x, y + 2.3, back + 6.4] });
      for (const k of [0, 1]) p.ball([x, y + 1.8 + k, back + 6.9], [0.38, 0.38, 0.1], '#4a4658', [0, 0, 0], 16);
    }
    this.put(done(p), 0, 0, 0);
    // El resto de la plaza: casas a los lados y kioscos.
    const sides = [casa({ w: 7.5, wall: '#ffcf6b', seed: 1 }), casa({ w: 6.5, wall: '#7fc4d8', wood: '#2f6f4a', seed: 2, balcony: 'cajon' }), casa({ w: 7, wall: '#ff8f6b', seed: 3 })];
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) this.put(sides[(i + (s > 0 ? 1 : 0)) % 3], s * 17, y, -END - 7 - i * 7.6, -s * HALF);
      // Y las que cierran la calle a los lados de la entrada.
      this.put(sides[s > 0 ? 0 : 2], s * 16.6, y, -END + 4.5, -s * HALF);
      this.put(sides[1], s * 9.4, y, -END + 24, -s * HALF);
      this.put(sides[s > 0 ? 2 : 0], s * 11, y, -END + 14.5, -s * HALF);
      this.put(palm(), s * 13.6, y, -END - 5.4, s, 1.5);
      this.put(palm(), s * 12.4, y, -END - 30, s * 2, 1.6);
    }
    const [cord, glow] = lanterns(12, 13, 1.7);
    for (let i = 0; i < 6; i++) for (const o of [[cord, this.mat], [glow, this.glow]]) this.put(o[0], 0, y + 6.6 + (i % 2) * 0.7, -END - 6 - i * 5, i % 2 ? 0.16 : -0.16, 1, o[1], false);
    this.put(this.lights[1], 0, y + 4.1, -END - 1.8, 0, 0.42, this.glow, false);
    const board = (tex, w, h, x, yy, z, ry = 0) => {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.55, side: THREE.DoubleSide }));
      o.position.set(x, yy, z);
      o.rotation.y = ry;
      this.group.add(o);
      return o;
    };
    this.signs = [board(sign('BAILE DE MAGOS', '#7a1428', '#ffe45c'), 5.8, 0.95, 0, y + 5, -END - 1.95), board(sign('¡VIVA LA ROMERÍA!', '#1d5c8a', '#ffffff'), 11.4, 1.5, 4, y + 5.6, back + 7.3)];

    // La gente del baile y la parranda del escenario.
    this.dancers = [];
    for (let i = 0; i < 12; i++) {
      const a = ((i % 6) / 5 - 0.5) * 2.1;
      const r = i < 6 ? 7.6 : 11.2;
      const o = extra({ sex: i % 2 ? 'maga' : 'mago', look: (i * 3) % 4, color: ['#d8303f', '#2f8f5a', '#f0a020', '#3e6bd0', '#a04ac0', '#e0559a'][i % 6], wear: { head: 'mago', top: 'mago', legs: 'mago', feet: 'mago' } }, this.mat);
      o.root.position.set(Math.sin(a) * r + (i < 6 ? 0 : 0.8), y, PARTY + 5.5 - Math.cos(a) * r);
      o.root.rotation.y = -a * 0.5;
      this.group.add(o.root);
      this.dancers.push({ m: o, i, base: o.root.rotation.y });
    }
    this.band = [];
    for (let i = 0; i < 4; i++) {
      const o = extra({ sex: i === 1 ? 'maga' : 'mago', look: i, color: ['#3e6bd0', '#d8303f', '#2f8f5a', '#f0a020'][i], wear: { head: 'mago', top: 'mago', legs: 'mago', feet: 'mago' } }, this.mat);
      const t = mesh(timple(i % 2 ? 1 : 1.5), this.mat, o.upper);
      t.position.set(-0.05, 0.24, 0.32);
      t.rotation.z = 0.25;
      o.root.position.set(0.4 + i * 2.4, y + 1.2, back + 5.4);
      this.group.add(o.root);
      this.band.push(o);
    }
  }

  corner() {
    const y = TOP;
    const { x, z } = CORNER;
    // Un poyo de piedra contra el muro, cajas de botellas y una farola triste.
    const p = new Part();
    p.add(new THREE.BoxGeometry(7.4, 0.14, 2.2, 8, 1, 2), '#a08d7c', { p: [x + 2.4, y + 0.07, z - 0.3] });
    p.add(new THREE.BoxGeometry(0.9, 0.6, 0.7), '#c98f45', { p: [x - 1.45, y + 0.44, z - 0.9], r: [0, 0.3, 0] });
    for (let i = 0; i < 6; i++) p.add(new THREE.BoxGeometry(0.92, 0.06, 0.72), '#8a5a28', { p: [x - 1.45, y + 0.2 + i * 0.1, z - 0.9], r: [0, 0.3, 0] });
    this.put(done(p), 0, 0, 0);
    const b = bottle();
    const [g, r] = shot();
    for (let i = 0; i < 4; i++) {
      const [cx, , cz] = cryAt(i);
      const o = this.put(b, cx + 0.62, y + 0.14, cz + 0.35, i);
      if (i % 2) {
        o.rotation.z = HALF;
        o.position.y += 0.11;
      }
      for (let k = 0; k < 4; k++) {
        const q = this.put(k % 3 ? g : r, cx + 0.42 + k * 0.17, y + 0.14, cz + 0.68 + (k % 2) * 0.16, 0, 0.5);
        if (k === 2) {
          q.rotation.z = HALF;
          q.position.y += 0.08;
        }
      }
    }
    this.put(this.lamp, x - 0.9, y, z + 0.35);
    this.put(this.bulb, x - 0.9, y, z + 0.35, 0, 1, this.glow, false);
  }

  // --------------------------------------------------------------------- cielo
  sky(scene) {
    // El cielo, el Teide y las nubes van con cada cámara: siempre lejos.
    this.far = new THREE.Group();
    scene.add(this.far);
    this.domeU = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, n: { value: 0 } };
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(620, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: this.domeU,
        vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 v; uniform vec3 a, b, c; uniform float n;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }
          void main(){ float y = v.y; vec3 k = mix(c, b, smoothstep(-0.05, 0.2, y)); k = mix(k, a, smoothstep(0.15, 0.7, y));
            vec2 q = vec2(atan(v.x, v.z) * 60.0, y * 90.0); vec2 f = fract(q) - 0.5; float s = step(0.965, h(floor(q))) * smoothstep(0.16, 0.0, length(f)); k += s * n * 1.6 * smoothstep(0.15, 0.4, y);
            gl_FragColor = vec4(k, 1.0); }`,
      }),
    );
    dome.renderOrder = -2;
    this.far.add(dome);
    this.peakM = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
    const cone = (pts, color, x, y, z, squash) => {
      const g = new THREE.LatheGeometry(pts.map((q) => new THREE.Vector2(...q)), 90);
      const a = g.attributes.position;
      const col = [];
      const C = new THREE.Color();
      for (let i = 0; i < a.count; i++) {
        const an = Math.atan2(a.getZ(i), a.getX(i));
        const k = 1 + Math.sin(an * 9 + a.getY(i) * 0.02) * 0.05 + Math.sin(an * 23) * 0.025;
        a.setX(i, a.getX(i) * k);
        a.setZ(i, a.getZ(i) * k * squash);
        C.set(color(a.getY(i), an));
        col.push(C.r, C.g, C.b);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const o = new THREE.Mesh(g, this.peakM);
      o.position.set(x, y, z);
      o.renderOrder = -1;
      this.far.add(o);
    };
    // El Teide, con nieve arriba, y la dorsal delante.
    const n = 26;
    const teide = Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      return [300 * (1 - u) ** 1.55 + 9, u * 190];
    });
    teide.push([0.01, 187]);
    cone(teide, (y, a) => (y > 138 + Math.sin(a * 11) * 16 ? '#ffffff' : mix('#7a6a94', '#a8705e', y / 150)), 30, -40, -470, 0.5);
    cone([[230, 0], [150, 26], [80, 46], [20, 56], [0.01, 57]], (y) => mix('#5f8f4e', '#7a8a5a', y / 50), -190, -50, -330, 0.6);
    cone([[200, 0], [130, 22], [60, 38], [0.01, 44]], (y) => mix('#527f48', '#86965e', y / 40), 180, -52, -300, 0.6);
    const puff = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), (this.cloudM = new THREE.MeshBasicMaterial({ fog: false })), 60);
    const d = new THREE.Object3D();
    for (let i = 0; i < 60; i++) {
      const g = Math.floor(i / 6);
      const s = 9 + rnd(i) * 9;
      d.position.set(-330 + g * 74 + (i % 6) * 11 + rnd(i + 4) * 8, 40 + rnd(g + 2) * 95 + rnd(i) * 5, -400 - rnd(g) * 60);
      d.scale.set(s * 1.5, s * 0.55, s);
      d.updateMatrix();
      puff.setMatrixAt(i, d.matrix);
    }
    puff.frustumCulled = false;
    puff.renderOrder = -1;
    this.far.add(puff);
  }

  /** Hora del día para una cámara: 0 = tarde, 1 = noche de fiesta. */
  mood(view, cam, k, haze) {
    const { sun, hemi, scene } = view;
    const L = (a, b, c) => (k < 0.5 ? mix(a, b, k * 2) : mix(b, c, k * 2 - 1));
    this.far.position.copy(cam.position);
    this.domeU.a.value.set(mix(L('#2f86d8', '#6a5fc0', '#1c1a52'), '#d9904a', haze * 0.8));
    this.domeU.b.value.set(mix(L('#a9dcf6', '#ff9f8a', '#6a3f8f'), '#e8a85a', haze * 0.9));
    this.domeU.c.value.set(mix(L('#fff0d0', '#ffd08a', '#ff8a6a'), '#f0b46a', haze));
    this.domeU.n.value = Math.max(0, k - 0.6) * 2.5;
    this.cloudM.color.set(mix(L('#ffffff', '#ffc9b0', '#8a5fa0'), '#f0b46a', haze * 0.7));
    this.peakM.color.set(mix(L('#ffffff', '#ffc8b0', '#8f78b8'), '#e8a860', haze * 0.6));
    sun.color.set(mix(L('#fff0d2', '#ffb070', '#c8a0ff'), '#ff9a4a', haze * 0.6));
    sun.intensity = (3.1 - 1.5 * Math.max(0, k * 2 - 1)) * (1 - haze * 0.35);
    hemi.color.set(L('#d4ecff', '#ffc8c0', '#b090e8'));
    hemi.groundColor.set(L('#d8a878', '#d08a70', '#a0604a'));
    hemi.intensity = 1.15 + 0.35 * k;
    scene.fog.color.set(mix(L('#cfe6f2', '#ffb898', '#7a4f8a'), '#e8a552', haze));
    scene.fog.near = 45 - 36 * haze;
    scene.fog.far = 210 - 158 * haze;
  }

  update(t) {
    for (const f of this.fans) f.o.position.y = f.y + Math.abs(Math.sin(t * 6 + f.k)) * 0.22;
    for (const { m, i, base } of this.dancers) {
      poseDance(m, t + (i % 2) * 0.03 + Math.floor(i / 2) * 0.12);
      m.root.rotation.y = base + Math.sin(t * 0.8 + Math.floor(i / 2)) * 0.5 + (i % 2 ? Math.sin(t * 1.65) : 0) * 0.6;
    }
    this.band.forEach((m, i) => {
      poseRest(m);
      m.body.position.y = Math.abs(Math.sin(t * 6.6 + i * 0.4)) * 0.06;
      m.head.rotation.set(0, Math.sin(t * 2 + i) * 0.3, Math.sin(t * 6.6 + i) * 0.12);
      strum(m, t + i);
    });
  }

  dispose() {
    this.road.map.dispose();
    this.road.bumpMap.dispose();
  }
}

/** Brazos de quien toca el timple. */
export function strum(m, t) {
  const [a, b] = m.arms;
  a.arm.rotation.set(-0.5, 0, -0.35);
  a.fore.rotation.set(-1.45, 0, 0.75 + Math.sin(t * 22) * 0.14);
  b.arm.rotation.set(-0.75, 0, 0.6);
  b.fore.rotation.set(-1.5, 0, 0.2 + Math.sin(t * 3) * 0.1);
}
