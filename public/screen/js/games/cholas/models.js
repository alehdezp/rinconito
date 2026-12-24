// Abuelas, nietos y cholas. Todas las abuelas llevan chaleco de plumas y pelo
// rubio corto; lo demás (peinado, cuerpo, ropa, gafas) cambia en cada una.
import * as THREE from '/vendor/three.module.js';
import { Part } from '../cabras/models.js';
import { shade } from '../common.js';

const TAU = Math.PI * 2;
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n);
const torus = (r, t, n = 20) => new THREE.TorusGeometry(r, t, 8, n);
const HALF = Math.PI / 2;

/** Como Part.limb, pero con cortes a lo largo para que se vean los estampados. */
function tube(p, a, b, r0, r1, color, seg = 18, cuts = 16) {
  const A = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(A);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
  p.add(new THREE.CylinderGeometry(r1, r0, len, seg, cuts), color, { p: A.addScaledVector(d, len / 2).toArray(), q });
}

/** Tela acolchada: un tubo que abulta en cada canalón y se hunde en la costura. */
function padded(p, radius, y0, y1, puffs, depth, color, squash = 0.8, at = [0, 0, 0], r = [0, 0, 0]) {
  const pts = [];
  const n = puffs * 9;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const puff = Math.abs(Math.sin(u * puffs * Math.PI)) ** 0.55;
    pts.push(new THREE.Vector2(radius(u) * (1 - depth + depth * puff), y0 + (y1 - y0) * u));
  }
  const g = new THREE.LatheGeometry(pts, 40);
  const seam = shade(color, -0.42);
  const top = shade(color, 0.16);
  p.add(g, (v) => {
    const u = (v.y - y0 - at[1]) / (y1 - y0);
    const k = Math.abs(Math.sin(u * puffs * Math.PI));
    return k < 0.3 ? seam : (u * puffs) % 1 > 0.55 ? top : color;
  }, { p: at, r, s: [1, 1, squash] });
}

export const mats = () => ({
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
  puffy: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.35 }),
});

const geo = (p) => p.finish(null, [0, 0, 0], null).geometry;
function put(part, mat, parent, at = [0, 0, 0]) {
  const m = new THREE.Mesh(geo(part), mat);
  m.castShadow = m.receiveShadow = true;
  m.position.set(...at);
  parent.add(m);
  return m;
}
const joint = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

export function chola(color, strap = '#ffffff') {
  const p = new Part();
  const sole = (y, k, c) => p.add(new THREE.SphereGeometry(1, 20, 12), c, { p: [0, y, 0], s: [0.17 * k, 0.045, 0.36 * k] });
  sole(0, 1.04, '#fff4e0');
  sole(0.035, 1, color);
  p.limb([0, 0.07, 0.2], [0.13, 0.12, -0.02], 0.035, 0.032, strap, 7);
  p.limb([0, 0.07, 0.2], [-0.13, 0.12, -0.02], 0.035, 0.032, strap, 7);
  p.limb([0.13, 0.12, -0.02], [0.15, 0.03, -0.12], 0.032, 0.03, strap, 7);
  p.limb([-0.13, 0.12, -0.02], [-0.15, 0.03, -0.12], 0.032, 0.03, strap, 7);
  p.ball([0, 0.1, 0.2], 0.05, '#ffd23f', [0, 0, 0], 8);
  return geo(p);
}

// ------------------------------------------------------------------- abuelas
const SKIN = '#f2c09a';
const LOOKS = [
  // Carmensa: cardado de peluquería, gafas de ver la novela y collar de perlas.
  { wide: 1.12, tall: 1, hair: 'cardado', blond: ['#f6d774', '#e9bf4e'], sleeve: () => '#fff3e2', glasses: '#d6336c', pearls: true, legs: 'falda', cloth: (v) => (Math.sin(v.x * 21) * Math.sin(v.y * 19 + v.z * 21) > 0.35 ? '#ff8fb8' : '#5b3f8f') },
  // Mari Pino: alta y flaca, pelo de punta, mallas de leopardo.
  { wide: 0.86, tall: 1.13, hair: 'pincho', blond: ['#fff0a8', '#f2d265'], sleeve: (v) => (Math.floor(v.y * 15 + 40) % 2 ? '#ffffff' : '#27314f'), glasses: null, hoops: true, legs: 'pantalon', cloth: (v) => (Math.sin(v.x * 37 + v.y * 9) * Math.sin(v.y * 29) * Math.sin(v.z * 33 + 1) > 0.22 ? '#4a2c14' : '#d9a254') },
  // Fefa: bajita y ancha, permanente de rizos, delantal.
  { wide: 1.3, tall: 0.88, hair: 'rizos', blond: ['#ffe08a', '#e2b248'], sleeve: () => '#b98be0', glasses: '#2b2b38', legs: 'falda', apron: true, cloth: (v) => (Math.floor(v.y * 9 + 20) % 2 ? '#2f7f86' : '#25686e') },
  // Candelaria: melenita corta con flequillo, vaqueros y gafas de sol en la cabeza.
  { wide: 1, tall: 1.04, hair: 'melena', blond: ['#f9de86', '#d9a83e'], sleeve: () => '#ff9f6b', glasses: null, shades: true, legs: 'pantalon', cloth: () => '#3f64a8' },
];

function hairdo(p, L) {
  const [a, b] = L.blond;
  const mix = (v) => (Math.sin(v.x * 34 + v.y * 11) + Math.sin(v.z * 29) > 0.3 ? b : a);
  if (L.hair === 'cardado') {
    p.ball([0, 0.4, -0.06], [0.42, 0.34, 0.4], mix, [0, 0, 0], 24);
    p.ball([0, 0.56, -0.02], [0.33, 0.25, 0.32], mix, [0, 0, 0], 20);
    for (const s of [-1, 1]) {
      p.ball([s * 0.33, 0.26, -0.02], [0.13, 0.2, 0.2], mix);
      p.ball([s * 0.35, 0.1, 0.03], [0.07, 0.08, 0.09], a); // puntas hacia fuera
    }
    p.ball([0.08, 0.5, 0.24], [0.26, 0.13, 0.13], a, [0, 0, -0.25]);
  } else if (L.hair === 'pincho') {
    p.ball([0, 0.36, -0.05], [0.34, 0.29, 0.34], mix, [0, 0, 0], 20);
    for (let i = 0; i < 46; i++) {
      const y = 1 - (i / 45) * 0.95;
      const r = Math.sqrt(1 - y * y);
      const an = i * 2.4;
      const d = [Math.cos(an) * r, y, Math.sin(an) * r - 0.25];
      if (d[2] > 0.45 && y < 0.55) continue;
      p.tuft([d[0] * 0.3, 0.36 + d[1] * 0.25, d[2] * 0.3], [d[0], d[1] + 0.35, d[2]], 0.24, 0.075, i % 3 ? a : b);
    }
  } else if (L.hair === 'rizos') {
    p.ball([0, 0.34, -0.06], [0.33, 0.29, 0.32], b, [0, 0, 0], 16);
    for (let i = 0; i < 70; i++) {
      const y = 1 - (i / 69) * 1.35;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const an = i * 2.4;
      const z = Math.sin(an) * r;
      if (z > 0.35 && y < 0.42) continue;
      p.ball([Math.cos(an) * r * 0.37, 0.33 + y * 0.32, z * 0.36 - 0.05], 0.085 + (i % 3) * 0.012, i % 2 ? a : b, [0, 0, 0], 8);
    }
  } else {
    p.ball([0, 0.36, -0.06], [0.38, 0.31, 0.37], mix, [0, 0, 0], 24);
    p.ball([0, 0.14, -0.14], [0.37, 0.24, 0.27], mix, [0, 0, 0], 20);
    for (const s of [-1, 1]) p.ball([s * 0.32, 0.16, 0.05], [0.08, 0.24, 0.15], mix, [0, 0, s * 0.1]);
    for (let i = -3; i <= 3; i++) p.ball([i * 0.075, 0.46 - Math.abs(i) * 0.015, 0.26 - Math.abs(i) * 0.02], [0.055, 0.12, 0.06], i % 2 ? a : b, [-0.25, 0, i * 0.07], 9);
  }
}

/** Mira hacia +Z. Devuelve las articulaciones que anima el render. */
export function buildGranny(look, color, M) {
  const L = LOOKS[look];
  const w = L.wide;
  const root = new THREE.Group();
  const body = joint(root, 0, 0, 0);
  body.scale.setScalar(L.tall);

  // Piernas: una chola puesta y el otro pie descalzo.
  const legs = new Part();
  if (L.legs === 'falda') {
    legs.add(new THREE.CylinderGeometry(0.36 * w, 0.52 * w, 0.62, 56, 18), L.cloth, { p: [0, 0.66, 0], s: [1, 1, 0.84] });
    legs.add(torus(0.515 * w, 0.025, 26), '#ffffff', { p: [0, 0.36, 0], r: [HALF, 0, 0], s: [1, 0.84, 1] });
  } else legs.ball([0, 0.78, 0], [0.37 * w, 0.2, 0.3 * w], L.cloth, [0, 0, 0], 40);
  for (const s of [-1, 1]) {
    const x = s * 0.18 * w;
    if (L.legs === 'pantalon') tube(legs, [x, 0.76, 0], [x * 1.15, 0.13, 0], 0.17 * w, 0.1, L.cloth, 26, 26);
    else legs.limb([x, 0.42, 0], [x, 0.1, 0], 0.1, 0.075, (v) => (v.y < 0.2 ? '#ffffff' : SKIN), 12);
    legs.ball([x * 1.1, 0.075, 0.07], [0.1, 0.065, 0.19], L.legs === 'falda' ? '#ffffff' : SKIN, [0, 0, 0], 12);
  }
  put(legs, M.matte, body);
  const spare = new THREE.Mesh(chola(color), M.matte);
  spare.position.set(0.2 * w, 0.03, 0.08);
  spare.scale.setScalar(0.72);
  spare.castShadow = true;
  body.add(spare);

  // Tronco: jersey por dentro y el chaleco de plumas por fuera.
  const upper = joint(body, 0, 0.82, 0);
  const wool = new Part();
  wool.ball([0, 0.32, 0], [0.38 * w, 0.42, 0.3 * w], L.sleeve, [0, 0, 0], 18);
  wool.add(torus(0.13, 0.06), L.sleeve, { p: [0, 0.73, 0.01], r: [HALF, 0, 0] });
  wool.limb([0, 0.68, 0], [0, 0.86, 0.02], 0.11, 0.1, SKIN, 12);
  if (L.apron) {
    wool.add(new THREE.BoxGeometry(0.62 * w, 0.62, 0.04, 36, 28, 1), (v) => (Math.floor(v.x * 9 + 40) % 2 === Math.floor(v.y * 9 + 40) % 2 ? '#ffffff' : '#ff6b81'), { p: [0, -0.22, 0.42 * w], r: [-0.13, 0, 0] });
    wool.add(torus(0.4 * w, 0.03, 24), '#ffffff', { p: [0, 0, 0], r: [HALF, 0, 0], s: [1, 0.86, 1] });
  }
  // Brazo izquierdo en jarras.
  tube(wool, [0.4 * w, 0.56, 0], [0.74 * w, 0.27, -0.06], 0.115, 0.095, L.sleeve);
  wool.ball([0.74 * w, 0.27, -0.06], 0.1, L.sleeve, [0, 0, 0], 10);
  tube(wool, [0.74 * w, 0.27, -0.06], [0.48 * w, 0.02, 0.1], 0.092, 0.075, L.sleeve);
  wool.ball([0.45 * w, 0, 0.12], [0.09, 0.08, 0.1], SKIN, [0, 0, 0], 10);
  if (L.pearls) for (let i = 0; i < 13; i++) wool.ball([Math.sin((i / 12 - 0.5) * 3.4) * 0.23, 0.6 - Math.cos((i / 12 - 0.5) * 3) * 0.1, Math.cos((i / 12 - 0.5) * 3.4) * 0.12 + 0.27 * w], 0.035, '#fffaf0', [0, 0, 0], 8);
  put(wool, M.matte, upper);

  const vest = new Part();
  const dark = shade(color, -0.35);
  // Barriga redonda, hombros recogidos y cinco canalones de pluma.
  const girth = (u) => (0.5 + 0.045 * Math.sin(u * 3) - 0.13 * Math.max(0, u - 0.62) ** 1.3 * 6) * w;
  const LOW = -0.1;
  const TOP = 0.66;
  padded(vest, girth, LOW, TOP, 5, 0.13, color);
  vest.ball([0, TOP - 0.015, 0], [girth(1) * 0.93, 0.07, girth(1) * 0.75], color, [0, 0, 0], 26);
  padded(vest, () => 0.215, 0.64, 0.86, 2, 0.2, color, 0.95, [0, 0, -0.03], [-0.1, 0, 0]); // cuello
  for (const s of [-1, 1]) vest.add(torus(0.128, 0.052, 22), color, { p: [s * 0.4 * w, 0.52, 0], r: [0, HALF - s * 0.2, s * 0.25], s: [1, 1.1, 1] });
  // Cremallera, tirador y bolsillos.
  for (let i = 0; i < 12; i++) {
    const u = (i + 0.5) / 12;
    vest.add(box(0.045, 0.066, 0.03), '#f4f4fa', { p: [0, LOW + (TOP - LOW) * u, girth(u) * 0.8 * (0.9 + 0.1 * Math.abs(Math.sin(u * 5 * Math.PI))) + 0.012] });
  }
  vest.ball([0, 0.56, girth(0.86) * 0.8 + 0.035], [0.028, 0.05, 0.02], '#ffd23f', [0, 0, 0], 8);
  for (const s of [-1, 1]) vest.limb([s * 0.2 * w, 0.15, 0.4 * w], [s * 0.34 * w, 0.05, 0.31 * w], 0.017, 0.017, dark, 6);
  put(vest, M.puffy, upper);

  // Cabeza.
  const head = joint(upper, 0, 0.84, 0.03);
  const f = new Part();
  f.ball([0, 0.27, 0], [0.31, 0.32, 0.3], SKIN, [0, 0, 0], 24);
  f.ball([0, 0.13, 0.05], [0.24, 0.17, 0.23], SKIN, [0, 0, 0], 16);
  f.ball([0, 0.24, 0.31], [0.055, 0.06, 0.07], '#eaa984', [0, 0, 0], 10);
  for (const s of [-1, 1]) {
    f.ball([s * 0.19, 0.19, 0.22], [0.075, 0.055, 0.05], '#f29a8a', [0, 0, 0], 10);
    f.ball([s * 0.12, 0.31, 0.25], [0.072, 0.082, 0.055], '#ffffff', [0, 0, 0], 12);
    f.ball([s * 0.105, 0.305, 0.298], [0.034, 0.042, 0.02], '#2a1a24', [0, 0, 0], 10);
    f.ball([s * 0.125, 0.375, 0.262], [0.085, 0.032, 0.05], ['#7fc4e8', '#b98be0', '#7fd8b0', '#ff9fc4'][look], [0.2, 0, s * 0.25], 10); // sombra de ojos
    f.limb([s * 0.04, 0.4, 0.315], [s * 0.21, 0.465, 0.25], 0.022, 0.014, '#9a6a34', 7); // ceño
    f.ball([s * 0.31, 0.25, -0.01], [0.05, 0.075, 0.045], SKIN, [0, 0, 0], 8);
    if (L.hoops) f.add(torus(0.085, 0.017, 18), '#ffd23f', { p: [s * 0.34, 0.1, 0] });
    else f.ball([s * 0.335, 0.165, 0.01], 0.037, look === 2 ? '#ff5a5f' : '#fffaf0', [0, 0, 0], 8);
    f.limb([s * 0.12, 0.17, 0.262], [s * 0.15, 0.09, 0.225], 0.009, 0.007, '#d99a78', 5);
    if (L.glasses) {
      f.add(torus(0.1, 0.02, 20), L.glasses, { p: [s * 0.125, 0.3, 0.32], r: [0, s * 0.25, 0] });
      f.limb([s * 0.22, 0.32, 0.29], [s * 0.31, 0.31, 0.02], 0.014, 0.014, L.glasses, 6);
    }
    if (L.shades) f.ball([s * 0.13, 0.62, 0.17], [0.11, 0.035, 0.085], '#1e1a2e', [0.9, 0, 0], 12);
  }
  // Boca abierta, riñendo.
  f.ball([0, 0.095, 0.252], [0.085, 0.052, 0.04], '#d6304f', [0, 0, 0], 14);
  f.ball([0, 0.092, 0.272], [0.06, 0.032, 0.03], '#5a0f22', [0, 0, 0], 12);
  f.add(box(0.075, 0.017, 0.02), '#ffffff', { p: [0, 0.115, 0.293] });
  hairdo(f, L);
  put(f, M.matte, head);

  // Brazo de lanzar, con la chola en la mano.
  const arm = joint(upper, -0.42 * w, 0.55, 0);
  const a1 = new Part();
  a1.ball([0, 0, 0], 0.12, L.sleeve, [0, 0, 0], 12);
  tube(a1, [0, 0, 0], [0, -0.36, 0], 0.115, 0.095, L.sleeve);
  put(a1, M.matte, arm);
  const fore = joint(arm, 0, -0.36, 0);
  const a2 = new Part();
  a2.ball([0, 0, 0], 0.097, L.sleeve, [0, 0, 0], 10);
  tube(a2, [0, 0, 0], [0, -0.27, 0], 0.092, 0.075, L.sleeve);
  a2.limb([0, -0.26, 0], [0, -0.33, 0], 0.06, 0.06, SKIN, 10);
  a2.ball([0, -0.38, 0], [0.085, 0.095, 0.08], SKIN, [0, 0, 0], 12);
  if (look === 1 || look === 3) a2.add(torus(0.075, 0.02, 16), '#ffd23f', { p: [0, -0.3, 0], r: [HALF, 0, 0] });
  put(a2, M.matte, fore);
  const shoe = new THREE.Mesh(chola(color), M.matte);
  shoe.position.set(0, -0.5, 0.05);
  shoe.rotation.set(HALF, 0, 0);
  shoe.castShadow = true;
  fore.add(shoe);
  return { root, body, upper, head, arm, fore, shoe, spare, tall: L.tall };
}

// -------------------------------------------------------------------- nietos
const HAIR = ['#3a2418', '#8a4a22', '#1f1a22', '#c98a3a'];
const TONE = ['#f3c39c', '#d99a6c', '#8f5a3a', '#f7d0b0'];

/** Mira hacia +Z, con los pies en 0. */
export function buildKid(kind, variant, color, M) {
  const root = new THREE.Group();
  const body = joint(root, 0, 0, 0);
  const skin = TONE[variant];
  const hair = HAIR[(variant * 3 + (kind === 'movil' ? 1 : 0)) % 4];
  const big = kind === 'mayor';
  const p = new Part();
  const shirt = big ? (v) => (v.y < 0.52 ? '#5a5f78' : '#6d7391') : kind === 'super' ? color : (v) => (variant % 2 && Math.floor(v.y * 14) % 2 ? '#ffffff' : color);
  p.ball([0, 0.6, 0], big ? [0.29, 0.27, 0.25] : [0.215, 0.24, 0.17], shirt, [0, 0, 0], 18);
  p.ball([0, 0.42, 0], big ? [0.27, 0.12, 0.22] : [0.2, 0.1, 0.16], big ? (v) => (Math.sin(v.x * 40) > 0.6 ? '#ff6b81' : '#ffffff') : ['#2f3f6b', '#6b4a2f', '#3a3a44', '#4f7a3a'][variant], [0, 0, 0], 14);
  // Cara.
  const H = 1.02;
  p.ball([0, H, 0], [0.27, 0.26, 0.25], skin, [0, 0, 0], 22);
  for (const s of [-1, 1]) {
    p.ball([s * 0.1, H + 0.03, 0.21], [0.062, 0.075, 0.045], '#ffffff', [0, 0, 0], 12);
    p.ball([s * 0.095, H + 0.025, 0.252], [0.03, 0.038, 0.016], '#20141c', [0, 0, 0], 8);
    p.ball([s * 0.16, H - 0.07, 0.18], [0.05, 0.035, 0.04], '#f08a7a', [0, 0, 0], 8);
    p.ball([s * 0.265, H, 0], [0.045, 0.06, 0.04], skin, [0, 0, 0], 8);
    p.limb([s * 0.05, H + 0.14, 0.235], [s * 0.16, H + 0.125, 0.2], 0.015, 0.01, hair, 6);
  }
  p.ball([0, H - 0.02, 0.255], 0.03, skin, [0, 0, 0], 8);
  p.ball([0, H - 0.105, 0.215], [0.08, 0.04, 0.03], '#7a1f2e', [0, 0, 0], 12); // risa
  p.add(box(0.1, 0.02, 0.02), '#ffffff', { p: [0, H - 0.085, 0.24] });
  if (variant === 3) for (const [x, y] of [[-0.14, 0], [0.14, 0], [-0.11, -0.04], [0.11, -0.04]]) p.ball([x, H - 0.03 + y, 0.235], 0.011, '#c9743f', [0, 0, 0], 5);
  // Pelo.
  if (big) {
    p.ball([0, H + 0.07, -0.05], [0.29, 0.24, 0.27], '#3a2418', [0, 0, 0], 18);
    p.ball([0, H - 0.13, 0.08], [0.24, 0.15, 0.2], '#4a2e1c', [0, 0, 0], 16); // barba
    p.ball([0, H - 0.09, 0.262], [0.075, 0.025, 0.025], '#7a1f2e', [0, 0, 0], 10);
    p.ball([0, H + 0.33, -0.1], 0.09, '#3a2418', [0, 0, 0], 10); // moño
    p.add(torus(0.3, 0.032, 24), '#16161f', { p: [0, H + 0.02, 0] });
    for (const s of [-1, 1]) p.add(cyl(0.1, 0.1, 0.08, 16), (v) => (Math.abs(v.x) > 0.33 ? '#5ff5ff' : '#16161f'), { p: [s * 0.3, H, 0], r: [0, 0, HALF] });
  } else {
    p.ball([0, H + 0.07, -0.05], [0.285, 0.235, 0.265], hair, [0, 0, 0], 18);
    if (variant === 0) for (let i = 0; i < 9; i++) p.tuft([(i % 3) * 0.1 - 0.1, H + 0.26, -0.12 + Math.floor(i / 3) * 0.11], [(i % 3) - 1, 2.4, 0.4], 0.16, 0.06, hair);
    if (variant === 1)
      for (const s of [-1, 1]) {
        p.ball([s * 0.31, H + 0.12, -0.06], [0.1, 0.12, 0.1], hair, [0, 0, 0], 10);
        p.ball([s * 0.38, H - 0.04, -0.07], [0.07, 0.14, 0.07], hair, [0, 0, 0], 10);
        p.ball([s * 0.27, H + 0.15, -0.05], 0.05, color, [0, 0, 0], 8);
      }
    if (variant === 2) for (let i = 0; i < 34; i++) { const y = 1 - (i / 33) * 1.1; const r = Math.sqrt(1 - y * y); const z = Math.sin(i * 2.4) * r; if (z < 0.5 || y > 0.5) p.ball([Math.cos(i * 2.4) * r * 0.3, H + 0.08 + y * 0.25, z * 0.27 - 0.05], 0.075, hair, [0, 0, 0], 7); }
    if (variant === 3) {
      p.ball([0, H + 0.13, -0.02], [0.295, 0.2, 0.28], color, [0, 0, 0], 18); // gorra
      p.ball([0, H + 0.13, 0.27], [0.18, 0.025, 0.15], color, [0.12, 0, 0], 14);
      p.ball([0, H + 0.33, -0.02], 0.035, '#ffffff', [0, 0, 0], 6);
    }
  }
  if (kind === 'escondido') p.add(torus(0.17, 0.05, 16), '#ffffff', { p: [0, 0.8, 0], r: [HALF, 0, 0] });
  put(p, M.matte, body);

  const legs = [];
  const arms = [];
  for (const s of [-1, 1]) {
    const leg = joint(body, s * 0.1, 0.4, 0);
    const l = new Part();
    l.limb([0, 0, 0], [0, -0.32, 0], big ? 0.085 : 0.075, 0.055, skin, 10);
    l.ball([0, -0.35, 0.05], [0.075, 0.055, 0.12], big ? '#ffffff' : ['#ff5a5f', '#ffffff', '#ffd23f', '#3e8bff'][variant], [0, 0, 0], 10);
    put(l, M.matte, leg);
    legs.push(leg);
    const arm = joint(body, s * (big ? 0.27 : 0.21), 0.72, 0);
    const a = new Part();
    a.ball([0, 0, 0], big ? 0.1 : 0.08, big ? '#6d7391' : color, [0, 0, 0], 10);
    a.limb([0, 0, 0], [0, -0.14, 0], big ? 0.1 : 0.078, 0.066, big ? '#6d7391' : color, 10);
    a.limb([0, -0.12, 0], [0, -0.32, 0], 0.05, 0.043, skin, 9);
    a.ball([0, -0.34, 0], 0.056, skin, [0, 0, 0], 8);
    put(a, M.matte, arm);
    arms.push(arm);
  }
  const extra = new Part();
  let cape = null;
  let scooter = null;
  if (kind === 'movil') {
    extra.add(box(0.15, 0.25, 0.02), '#16161f', { p: [0, 0.74, 0.34], r: [-0.7, 0, 0] });
    extra.add(box(0.13, 0.22, 0.024), '#7fe8ff', { p: [0, 0.742, 0.336], r: [-0.7, 0, 0] });
    put(extra, M.matte, body);
  } else if (kind === 'mayor') {
    extra.ball([0, 0.68, 0.36], [0.17, 0.05, 0.08], '#ffffff', [0.5, 0, 0], 14);
    for (const s of [-1, 1]) extra.ball([s * 0.13, 0.65, 0.39], [0.055, 0.05, 0.08], '#ffffff', [0.8, 0, 0], 10);
    extra.ball([0.09, 0.73, 0.37], 0.022, '#ff4757', [0, 0, 0], 6);
    extra.ball([-0.09, 0.73, 0.37], 0.022, '#3e8bff', [0, 0, 0], 6);
    put(extra, M.matte, body);
  } else if (kind === 'super') {
    cape = joint(body, 0, 0.8, -0.13);
    extra.add(new THREE.PlaneGeometry(0.62, 0.72, 5, 5).translate(0, -0.36, 0), (v) => (v.y < -0.62 ? '#ffd23f' : '#ff3b5c'), {});
    extra.add(new THREE.PlaneGeometry(0.62, 0.72, 5, 5).translate(0, -0.36, 0).rotateY(Math.PI), '#c9203f', { p: [0, 0, 0.01] });
    put(extra, M.matte, cape);
    const mask = new Part();
    mask.add(torus(0.262, 0.045, 24), '#ff3b5c', { p: [0, H + 0.035, 0], r: [HALF, 0, 0], s: [1, 0.96, 1.5] });
    for (const s of [-1, 1]) {
      mask.ball([s * 0.1, H + 0.035, 0.262], [0.062, 0.06, 0.03], '#ffffff', [0, 0, 0], 10);
      mask.ball([s * 0.095, H + 0.03, 0.288], [0.028, 0.034, 0.012], '#20141c', [0, 0, 0], 8);
    }
    put(mask, M.matte, body);
  } else if (kind === 'patinete') {
    scooter = joint(root, 0, 0, 0);
    extra.add(box(0.17, 0.045, 0.75), (v) => (v.y > 0.12 ? '#2b2b38' : color), { p: [0, 0.12, 0.05] });
    extra.limb([0, 0.13, 0.4], [0, 0.82, 0.3], 0.03, 0.026, '#dfe4f2', 9);
    extra.limb([-0.22, 0.82, 0.3], [0.22, 0.82, 0.3], 0.03, 0.03, '#2b2b38', 9);
    for (const z of [-0.32, 0.42]) extra.add(cyl(0.08, 0.08, 0.06, 16), (v) => (Math.abs(v.x) > 0.029 ? '#dfe4f2' : '#2b2b38'), { p: [0, 0.08, z], r: [0, 0, HALF] });
    put(extra, M.matte, scooter);
    body.position.y = 0.13;
  }
  if (big) root.scale.setScalar(1.75);
  else root.scale.setScalar(1.22);
  return { root, body, legs, arms, cape, scooter, kind, big };
}

export function freeModel(root) {
  root.traverse((o) => o.geometry?.dispose());
  root.removeFromParent();
}
