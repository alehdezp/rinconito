// Los atletas de Vóley Salado y el balón de playa. Cada pieza móvil se funde
// en una sola malla con colores por vértice y su contorno (como en Cabra al Risco).
import * as THREE from '/vendor/three.module.js';
import { INK, Part, blob, joint } from '../cabras/models.js';

export const mats = () => ({
  skin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 }),
});

// Cuatro peinados y tonos de piel para que los cuatro se distingan bien.
export const LOOKS = [
  { skin: '#f2c6a0', hair: '#2a1a12', style: 'short', shades: true, visor: false },
  { skin: '#c98a5e', hair: '#3b2214', style: 'pony', shades: false, visor: false },
  { skin: '#8d5a3c', hair: '#e2b85c', style: 'curly', shades: false, visor: true },
  { skin: '#f6d3b3', hair: '#141018', style: 'bun', shades: true, visor: false },
];

const SHORTS = '#f2eee2';
const SHOE_SOLE = '#ffffff';

/** Un atleta de playa: camiseta del color del jugador, pantalón claro y zapatillas a juego. */
export function buildAthlete({ color, look }, M) {
  const L = LOOKS[look % LOOKS.length];
  const root = new THREE.Group();
  const body = joint(root, 0, 0, 0); // se agacha y bota entero
  const put = (part, parent) => {
    const m = new THREE.Mesh(part.finish(null, [0, 0, 0], null).geometry, M.skin);
    m.castShadow = true;
    m.add(new THREE.Mesh(m.geometry, INK));
    parent.add(m);
    return m;
  };

  // --- tronco: camiseta con franja blanca en el pecho y cuello
  const t = new Part();
  t.add(
    blob((v) => {
      const low = Math.max(0, -v.y);
      v.set(v.x * (0.23 + 0.03 * low), v.y * 0.32 + 1.17, v.z * (0.14 + 0.02 * low));
    }, 26, 18),
    (v) => (Math.abs(v.y - 1.2) < 0.042 ? '#ffffff' : color),
  );
  t.limb([0, 0.9, 0], [0, 1.02, 0], 0.195, 0.21, SHORTS, 16); // cintura del pantalón
  t.limb([0, 1.45, 0], [0, 1.56, 0], 0.062, 0.055, L.skin, 12); // cuello
  // dos rayas blancas en los costados
  for (const s of [-1, 1]) t.limb([s * 0.2, 0.98, 0], [s * 0.225, 1.36, 0], 0.02, 0.02, '#ffffff', 6);
  put(t, body);

  // --- cabeza
  const head = joint(body, 0, 1.56, 0.01);
  const h = new Part();
  h.add(
    blob((v) => v.set(v.x * 0.148, v.y * 0.172 + 0.12, v.z * 0.152 + 0.012), 26, 20),
    L.skin,
  );
  // orejas
  for (const s of [-1, 1]) h.ball([s * 0.148, 0.11, 0.0], [0.03, 0.045, 0.03], L.skin, [0, 0, 0], 8);
  // ojos, cejas y boca
  for (const s of [-1, 1]) {
    h.ball([s * 0.055, 0.125, 0.148], [0.022, 0.028, 0.02], '#1a1016', [0, 0, 0], 8);
    h.ball([s * 0.058, 0.172, 0.142], [0.04, 0.011, 0.012], L.hair, [0, 0, s * 0.12], 6);
  }
  h.ball([0, 0.052, 0.152], [0.045, 0.013, 0.014], '#a63d3d', [0, 0, 0], 8);
  // pelo
  if (L.style === 'short') {
    h.ball([0, 0.215, -0.015], [0.158, 0.115, 0.165], L.hair, [0, 0, 0], 16);
    h.ball([0, 0.24, 0.075], [0.13, 0.06, 0.07], L.hair, [0.25, 0, 0], 12);
  } else if (L.style === 'pony') {
    h.ball([0, 0.21, -0.02], [0.16, 0.12, 0.168], L.hair, [0, 0, 0], 16);
    h.ball([0, 0.25, 0.06], [0.13, 0.065, 0.08], L.hair, [0.2, 0, 0], 12);
    h.limb([0, 0.17, -0.12], [0, 0.02, -0.3], 0.062, 0.03, L.hair, 10);
    h.limb([0, 0.02, -0.3], [0, -0.16, -0.33], 0.03, 0.012, L.hair, 8);
    h.ball([0, 0.17, -0.12], 0.05, color, [0, 0, 0], 10); // goma del pelo a juego
  } else if (L.style === 'curly') {
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const r = i % 2 ? 0.115 : 0.135;
      h.ball([Math.cos(a) * r, 0.24 + Math.sin(a * 2 + i) * 0.035, Math.sin(a) * r * 0.95 - 0.02], [0.072, 0.07, 0.072], L.hair, [0, 0, 0], 9);
    }
    h.ball([0, 0.26, 0.02], [0.14, 0.085, 0.15], L.hair, [0, 0, 0], 12);
  } else {
    h.ball([0, 0.2, -0.02], [0.158, 0.115, 0.165], L.hair, [0, 0, 0], 16);
    h.ball([0, 0.29, -0.07], 0.075, L.hair, [0, 0, 0], 12);
    h.ball([0, 0.23, 0.07], [0.13, 0.05, 0.075], L.hair, [0.25, 0, 0], 12);
  }
  if (L.visor) {
    // visera del color del jugador
    h.add(new THREE.CylinderGeometry(0.158, 0.162, 0.055, 20, 1, true), color, { p: [0, 0.205, 0.0], r: [0.06, 0, 0] });
    h.add(new THREE.CylinderGeometry(0.15, 0.2, 0.03, 20, 1, false, -0.95, 1.9), color, { p: [0, 0.195, 0.05], r: [0.1, 0, 0] });
  }
  if (L.shades) {
    for (const s of [-1, 1]) {
      h.ball([s * 0.062, 0.132, 0.155], [0.052, 0.032, 0.022], '#15121f', [0, 0, s * 0.08], 10);
      h.limb([s * 0.11, 0.14, 0.14], [s * 0.152, 0.13, 0.02], 0.012, 0.012, '#15121f', 6);
    }
    h.limb([-0.02, 0.136, 0.168], [0.02, 0.136, 0.168], 0.011, 0.011, '#15121f', 6);
  }
  put(h, head);

  // --- brazos (hombro → codo → mano)
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = joint(body, s * 0.245, 1.4, 0);
    const a = new Part();
    a.limb([0, 0.02, 0], [0, -0.1, 0], 0.072, 0.064, color, 12); // manga
    a.limb([0, -0.08, 0], [0, -0.27, 0], 0.052, 0.046, L.skin, 10);
    put(a, sh);
    const el = joint(sh, 0, -0.27, 0);
    const f = new Part();
    f.limb([0, 0.01, 0], [0, -0.23, 0], 0.047, 0.04, L.skin, 10);
    f.limb([0, -0.17, 0], [0, -0.215, 0], 0.052, 0.05, '#ffffff', 10); // muñequera
    f.ball([0, -0.275, 0], [0.056, 0.062, 0.052], L.skin, [0, 0, 0], 10);
    put(f, el);
    arms.push({ sh, el, s });
  }

  // --- piernas (cadera → rodilla → pie)
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = joint(body, s * 0.108, 0.9, 0);
    const th = new Part();
    th.limb([0, 0.04, 0], [0, -0.21, 0], 0.105, 0.092, SHORTS, 12);
    th.limb([s * 0.07, 0.0, 0], [s * 0.095, -0.2, 0], 0.022, 0.02, color, 8); // franja del pantalón
    th.limb([0, -0.19, 0], [0, -0.42, 0], 0.08, 0.064, L.skin, 10);
    put(th, hip);
    const knee = joint(hip, 0, -0.42, 0);
    const sn = new Part();
    sn.limb([0, 0.01, 0], [0, -0.28, 0], 0.064, 0.05, L.skin, 10);
    sn.limb([0, -0.25, 0], [0, -0.36, 0], 0.056, 0.05, '#ffffff', 10); // calcetín
    sn.ball([0, -0.425, 0.055], [0.078, 0.058, 0.145], color, [0, 0, 0], 12); // zapatilla a juego
    sn.add(new THREE.BoxGeometry(0.14, 0.03, 0.26), SHOE_SOLE, { p: [0, -0.472, 0.05] }); // suela
    put(sn, knee);
    legs.push({ hip, knee, s });
  }

  return { root, body, head, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1], look: L };
}

/** Textura del balón de playa: gajos de colores con costuras blancas. */
export function ballTexture() {
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 240;
  const g = c.getContext('2d');
  const cols = ['#ffd23f', '#2f8fff', '#ffffff', '#ff5d4d', '#2ed573', '#ffd23f'];
  const w = c.width / cols.length;
  cols.forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect(i * w, 0, w + 1, c.height);
    const gr = g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0.16)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    gr.addColorStop(1, 'rgba(0,0,0,0.16)');
    g.fillStyle = gr;
    g.fillRect(i * w, 0, w, c.height);
  });
  g.fillStyle = '#ffffff';
  for (let i = 0; i <= cols.length; i++) g.fillRect(i * w - 2, 0, 4, c.height);
  g.fillRect(0, c.height * 0.24, c.width, 3);
  g.fillRect(0, c.height * 0.76, c.width, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
