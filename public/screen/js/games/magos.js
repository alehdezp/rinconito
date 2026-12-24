// Magos y magas (el traje típico canario) con ropa de quita y pon. Los
// comparten varios juegos: el modelo mira hacia +Z, con los pies en y = 0, y
// mide unas 2,1 unidades. Aquí también están las poses que se repiten.
import * as THREE from '/vendor/three.module.js';
import { Part } from './cabras/models.js';
import { shade } from './common.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const cyl = (a, b, h, n = 28, c = 10, open = false) => new THREE.CylinderGeometry(a, b, h, n, c, open);
const torus = (r, t, n = 26) => new THREE.TorusGeometry(r, t, 8, n);

/** Qué hay en cada hueco. `ok`: vale para entrar en el baile. */
export const WEAR = {
  head: {
    mago: { ok: true, name: { mago: 'Cachorro canario', maga: 'Sombrerito y pañuelo' }, icon: '🎩' },
    gorra: { name: 'Gorra de guiri', icon: '🧢' },
    papanoel: { name: 'Gorro de Navidad', icon: '🎅' },
  },
  top: {
    mago: { ok: true, name: { mago: 'Camisa y chaleco', maga: 'Blusa y justillo' }, icon: '🦺' },
    hippie: { name: 'Camiseta hippie', icon: '☮️' },
    futbol: { name: 'Camiseta de fútbol', icon: '⚽' },
  },
  legs: {
    mago: { ok: true, name: { mago: 'Calzón y fajín', maga: 'Falda de maga' }, icon: '👘' },
    hippie: { name: { mago: 'Pantalón hippie', maga: 'Falda hippie' }, icon: '🌈' },
    bermudas: { name: 'Bermudas de flores', icon: '🩳' },
  },
  feet: {
    mago: { ok: true, name: 'Zapatos de mago', icon: '👞' },
    cholas: { name: 'Cholas', icon: '🩴' },
    crocs: { name: 'Zuecos de goma', icon: '🐊' },
  },
};
export const wearName = (slot, id, sex) => {
  const n = WEAR[slot]?.[id]?.name;
  return typeof n === 'string' ? n : n?.[sex] || '';
};

const SKIN = ['#eab083', '#d99a6c', '#a56d45', '#f3c39c'];
const HAIR = ['#3a2015', '#1f1613', '#6b3a1c', '#c98a3a'];
const STRIPES = ['#c9203f', '#1b1420', '#ffcf3a', '#1f7f46', '#fff6e6', '#c9203f', '#2b4fa8'];
const tie = (v) => {
  const r = Math.hypot(v.x + 0.05, v.y % 0.7) * 9 + Math.atan2(v.y, v.x) * 1.6;
  return ['#ff5a8f', '#ffd23f', '#3ec9a7', '#5a7bff', '#b05aff'][((Math.floor(r) % 5) + 5) % 5];
};
const flowers = (base) => (v) => (Math.sin(v.x * 17 + v.y * 5) * Math.sin(v.y * 16) * Math.sin(v.z * 17 + 1) > 0.28 ? '#fff3c4' : base);

function tube(p, a, b, r0, r1, color, seg = 16, cuts = 10) {
  const A = new THREE.Vector3(...a);
  const d = new THREE.Vector3(...b).sub(A);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
  p.add(cyl(r1, r0, len, seg, cuts), color, { p: A.addScaledVector(d, len / 2).toArray(), q });
}

export const magoMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });

/**
 * sex: 'mago' | 'maga' · look: 0..3 (piel, pelo, cara) · color: el del jugador
 * wear: { head, top, legs, feet }; lo que falte sale en ropa interior.
 * Devuelve las articulaciones y `set(hueco, id)` para vestir en marcha.
 */
export function buildMago({ sex = 'mago', look = 0, color = '#ff4757', wear = {} }, mat = magoMaterial()) {
  const she = sex === 'maga';
  const skin = SKIN[look % 4];
  const hair = HAIR[look % 4];
  const root = new THREE.Group();
  const joint = (parent, x, y, z) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const body = joint(root, 0, 0, 0);
  const hips = joint(body, 0, 0.82, 0);
  const upper = joint(hips, 0, 0.08, 0);
  const head = joint(upper, 0, 0.74, 0);
  const sides = [-1, 1];
  const arms = sides.map((s) => {
    const arm = joint(upper, s * 0.33, 0.58, 0);
    return { arm, fore: joint(arm, 0, -0.32, 0) };
  });
  const legs = sides.map((s) => {
    const leg = joint(hips, s * 0.15, 0, 0);
    return { leg, shin: joint(leg, 0, -0.4, 0) };
  });
  const m = { root, body, hips, upper, head, arms, legs, wear: {}, sex, mat };

  const put = (part, parent, bag) => {
    const mesh = new THREE.Mesh(part.finish(null, [0, 0, 0], null).geometry, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    bag?.push(mesh);
    return mesh;
  };

  // ------------------------------------------------------------------ cara
  const f = new Part();
  tube(f, [0, -0.08, 0], [0, 0.08, 0], 0.1, 0.1, skin, 12, 2);
  f.ball([0, 0.3, 0], [0.27, 0.29, 0.26], skin, [0, 0, 0], 24);
  f.ball([0, 0.27, 0.265], [0.05, 0.05, 0.055], shade(skin, -0.08), [0, 0, 0], 10);
  for (const s of sides) {
    f.ball([s * 0.105, 0.34, 0.21], [0.062, 0.076, 0.045], '#ffffff', [0, 0, 0], 12);
    f.ball([s * 0.095, 0.335, 0.25], [0.031, 0.04, 0.017], '#20141c', [0, 0, 0], 10);
    f.limb([s * 0.05, 0.44, 0.235], [s * 0.165, 0.45, 0.2], 0.017, 0.011, hair, 7);
    f.ball([s * 0.165, 0.24, 0.19], [0.055, 0.04, 0.04], '#f08a7a', [0, 0, 0], 10);
    f.ball([s * 0.265, 0.3, 0], [0.04, 0.06, 0.04], skin, [0, 0, 0], 8);
    if (she) {
      f.limb([s * 0.14, 0.39, 0.225], [s * 0.19, 0.42, 0.215], 0.012, 0.006, '#20141c', 6);
      f.add(torus(0.045, 0.012, 14), '#ffd23f', { p: [s * 0.28, 0.2, 0.01] });
      for (let i = 0; i < 5; i++) f.ball([s * (0.27 + i * 0.012), 0.16 - i * 0.1, 0.06 + i * 0.012], [0.062, 0.068, 0.06], i % 2 ? hair : shade(hair, 0.1), [0, 0, 0], 9);
      f.ball([s * 0.33, -0.33, 0.115], 0.045, color, [0, 0, 0], 8);
    }
  }
  f.ball([0, 0.16, 0.225], [0.085, 0.045, 0.03], '#7a1f2e', [0, 0, 0], 12);
  f.add(new THREE.BoxGeometry(0.11, 0.022, 0.02), '#ffffff', { p: [0, 0.18, 0.248] });
  if (!she && look % 2 === 0) for (const s of sides) f.ball([s * 0.075, 0.215, 0.255], [0.085, 0.03, 0.035], hair, [0, 0, -s * 0.3], 10); // bigote
  f.ball([0, 0.37, -0.05], [0.285, 0.25, 0.265], hair, [0, 0, 0], 20);
  put(f, head);

  // ------------------------------------------------------------ piel y manos
  const under = new Part();
  under.ball([0, 0.3, 0], [0.25, 0.34, 0.18], (v) => (v.y > 0.5 ? skin : '#f7f4ec'), [0, 0, 0], 30); // camiseta de asillas
  for (const s of sides) under.limb([s * 0.12, 0.44, 0.15], [s * 0.13, 0.62, 0], 0.035, 0.035, '#f7f4ec', 8);
  put(under, upper);
  const pants = new Part();
  pants.ball([0, 0, 0], [0.265, 0.15, 0.19], flowers('#ff6b81'), [0, 0, 0], 26);
  put(pants, hips);
  arms.forEach(({ arm, fore }) => {
    const a = new Part();
    a.ball([0, 0, 0], 0.085, skin, [0, 0, 0], 10);
    a.limb([0, 0, 0], [0, -0.32, 0], 0.078, 0.066, skin, 12);
    put(a, arm);
    const b = new Part();
    b.limb([0, 0, 0], [0, -0.28, 0], 0.066, 0.052, skin, 12);
    b.ball([0, -0.33, 0], [0.065, 0.08, 0.065], skin, [0, 0, 0], 12);
    put(b, fore);
  });
  legs.forEach(({ leg, shin }) => {
    const a = new Part();
    a.limb([0, 0, 0], [0, -0.4, 0], 0.11, 0.082, skin, 12);
    put(a, leg);
    const b = new Part();
    b.limb([0, 0, 0], [0, -0.36, 0], 0.082, 0.055, skin, 12);
    b.ball([0, -0.375, 0.05], [0.06, 0.04, 0.12], skin, [0, 0, 0], 10);
    put(b, shin);
  });

  // ------------------------------------------------------------------- ropa
  const sleeve = (bag, up, down, cuff) =>
    arms.forEach(({ arm, fore }) => {
      const a = new Part();
      a.ball([0, 0.005, 0], 0.115, up, [0, 0, 0], 14);
      tube(a, [0, 0, 0], [0, -0.32, 0], 0.112, 0.105, up);
      put(a, arm, bag);
      if (!down) return;
      const b = new Part();
      b.ball([0, 0, 0], 0.104, down, [0, 0, 0], 12);
      tube(b, [0, 0, 0], [0, -0.23, 0], 0.104, 0.085, down);
      b.add(torus(0.07, 0.022, 18), cuff, { p: [0, -0.24, 0], r: [HALF, 0, 0] });
      put(b, fore, bag);
    });
  const skirt = (bag, color, r = 0.6) => {
    const p = new Part();
    const g = cyl(0.25, r, 0.66, 84, 14, true);
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      // Vuelo de la tela: más ondas cuanto más abajo.
      const k = 1 + 0.045 * (0.33 - a.getY(i)) * Math.sin(Math.atan2(a.getX(i), a.getZ(i)) * 14) * 1.5;
      a.setXYZ(i, a.getX(i) * k, a.getY(i), a.getZ(i) * k);
    }
    g.computeVertexNormals();
    p.add(g, color, { p: [0, -0.24, 0], s: [1, 1, 0.88] });
    return p;
  };
  const trousers = (bag, up, down, r = 0.15) =>
    legs.forEach(({ leg, shin }) => {
      const a = new Part();
      a.ball([0, 0, 0], r, up, [0, 0, 0], 14);
      tube(a, [0, 0, 0], [0, -0.42, 0], r, r * 0.95, up);
      put(a, leg, bag);
      if (!down) return;
      const b = new Part();
      tube(b, [0, 0.03, 0], [0, -0.33, 0], r * 0.8, r * 0.95, down);
      put(b, shin, bag);
    });

  const DRESS = {
    head: {
      mago(bag) {
        const p = new Part();
        if (she) {
          p.ball([0, 0.36, -0.045], [0.3, 0.28, 0.285], color, [0, 0, 0], 22); // pañuelo
          p.tuft([0, 0.2, -0.24], [0, -1, -0.5], 0.36, 0.17, color);
          p.add(cyl(0.3, 0.31, 0.028, 32, 1), '#f0c869', { p: [0, 0.635, 0.03], r: [0.16, 0, 0] });
          p.add(cyl(0.13, 0.17, 0.13, 26, 3), (v) => (v.y < 0.67 ? '#1b1420' : '#f7d98a'), { p: [0, 0.7, 0.02], r: [0.16, 0, 0] });
        } else {
          p.add(cyl(0.45, 0.46, 0.032, 36, 1), '#241a1c', { p: [0, 0.53, 0], r: [-0.06, 0, 0] });
          p.add(cyl(0.23, 0.275, 0.24, 30, 6), (v) => (v.y < 0.6 ? color : '#2e2225'), { p: [0, 0.65, -0.01], r: [-0.06, 0, 0] });
          p.ball([0, 0.76, -0.02], [0.23, 0.05, 0.225], '#2e2225', [0, 0, 0], 20);
        }
        put(p, head, bag);
      },
      gorra(bag) {
        const p = new Part();
        p.ball([0, 0.43, -0.02], [0.3, 0.22, 0.29], '#3e8bff', [0, 0, 0], 22);
        p.ball([0, 0.45, 0.28], [0.21, 0.025, 0.19], '#ff5a6e', [0.1, 0, 0], 18);
        p.ball([0, 0.53, 0.235], [0.09, 0.075, 0.03], '#ffffff', [-0.5, 0, 0], 12);
        for (const s of sides) p.ball([s * 0.105, 0.345, 0.255], [0.092, 0.06, 0.03], '#16161f', [0, 0, 0], 14);
        p.limb([-0.2, 0.36, 0.23], [0.2, 0.36, 0.23], 0.014, 0.014, '#16161f', 6);
        put(p, head, bag);
      },
      papanoel(bag) {
        const p = new Part();
        p.add(torus(0.265, 0.062, 28), '#ffffff', { p: [0, 0.48, -0.02], r: [HALF - 0.08, 0, 0] });
        p.limb([0, 0.48, -0.02], [0.06, 0.8, -0.08], 0.265, 0.13, '#e0213c', 22);
        p.limb([0.06, 0.79, -0.08], [0.3, 0.72, -0.12], 0.13, 0.05, '#e0213c', 16);
        p.ball([0.33, 0.68, -0.12], 0.075, '#ffffff', [0, 0, 0], 12);
        put(p, head, bag);
      },
    },
    top: {
      mago(bag) {
        const p = new Part();
        const vest = she ? '#a8182f' : '#3a2320';
        p.ball([0, 0.32, 0], [0.285, 0.36, 0.215], '#fffaf0', [0, 0, 0], 24);
        // Chaleco (o justillo) abierto por delante, con ribete del color del jugador.
        p.add(cyl(0.29, 0.285, 0.5, 40, 8, true).rotateY(0), (v) => (v.y > 0.51 || v.y < 0.09 ? color : vest), { p: [0, 0.3, 0], s: [1.03, 1, 0.8] });
        p.add(cyl(0.292, 0.288, 0.52, 10, 4, true).scale(1, 1, 1), '#fffaf0', { p: [0, 0.3, 0.012], s: [0.42, 1, 0.84] });
        if (she) for (let i = 0; i < 4; i++) for (const s of sides) p.limb([s * 0.085, 0.14 + i * 0.1, 0.235], [-s * 0.085, 0.22 + i * 0.1, 0.235], 0.011, 0.011, '#ffcf3a', 6);
        else for (let i = 0; i < 4; i++) p.ball([0, 0.16 + i * 0.1, 0.25], 0.018, '#c9a24a', [0, 0, 0], 8);
        p.add(torus(0.125, 0.035, 20), '#ffffff', { p: [0, 0.645, 0], r: [HALF, 0, 0] });
        put(p, upper, bag);
        sleeve(bag, '#fffaf0', '#fffaf0', she ? color : '#fffaf0');
      },
      hippie(bag) {
        const p = new Part();
        p.ball([0, 0.31, 0], [0.295, 0.37, 0.225], tie, [0, 0, 0], 40);
        p.add(torus(0.075, 0.014, 20), '#ffffff', { p: [0, 0.32, 0.232] });
        for (const a of [0, 2.5, -2.5]) p.limb([0, 0.32, 0.236], [Math.sin(a) * 0.07, 0.32 + Math.cos(a) * 0.07, 0.232], 0.012, 0.012, '#ffffff', 6);
        put(p, upper, bag);
        sleeve(bag, tie);
      },
      futbol(bag) {
        const p = new Part();
        const kit = (v) => (Math.floor(v.x * 9 + 40.5) % 2 ? '#ffffff' : '#2b62d9');
        p.ball([0, 0.31, 0], [0.295, 0.37, 0.225], kit, [0, 0, 0], 40);
        put(p, upper, bag);
        sleeve(bag, '#2b62d9');
      },
    },
    legs: {
      mago(bag) {
        if (she) {
          const p = skirt(bag, (v) => (v.y < -0.5 ? '#1b1420' : STRIPES[Math.floor(((Math.atan2(v.x, v.z) + Math.PI) / TAU) * 41.99) % 7]));
          p.add(new THREE.BoxGeometry(0.34, 0.42, 0.02, 14, 14, 1), (v) => (v.y < -0.28 ? color : '#fffaf0'), { p: [0, -0.19, 0.36], r: [-0.44, 0, 0] }); // delantal
          p.add(torus(0.245, 0.04, 30), color, { p: [0, 0.08, 0], r: [HALF, 0, 0], s: [1.05, 0.84, 1] });
          put(p, hips, bag);
          return;
        }
        const p = new Part();
        p.ball([0, -0.02, 0], [0.285, 0.17, 0.21], '#fff6e6', [0, 0, 0], 20);
        for (let i = 0; i < 3; i++) p.add(torus(0.258, 0.038, 30), i === 1 ? shade(color, -0.18) : color, { p: [0, 0.05 + i * 0.055, 0], r: [HALF, 0, 0], s: [1.05, 0.8, 1] }); // fajín
        p.tuft([0.2, 0.05, 0.14], [0.2, -1, 0.25], 0.34, 0.08, color);
        put(p, hips, bag);
        trousers(bag, '#fff6e6', null, 0.155);
        legs.forEach(({ shin }) => {
          const b = new Part();
          tube(b, [0, 0.04, 0], [0, -0.33, 0], 0.095, 0.08, (v) => (v.y > 0 ? color : '#2a1d1a')); // polainas
          put(b, shin, bag);
        });
      },
      hippie(bag) {
        const c = (v) => ['#ff8a3d', '#b05aff', '#3ec9a7', '#ffd23f', '#ff5a8f'][((Math.floor(v.y * 11 + Math.sin(Math.atan2(v.x, v.z) * 6) * 0.7) % 5) + 5) % 5];
        if (she) put(skirt(bag, c, 0.52), hips, bag);
        else {
          const p = new Part();
          p.ball([0, 0, 0], [0.29, 0.17, 0.215], c, [0, 0, 0], 30);
          put(p, hips, bag);
          trousers(bag, c, c, 0.165);
        }
      },
      bermudas(bag) {
        const c = flowers('#19a7a0');
        const p = new Part();
        p.ball([0, 0, 0], [0.29, 0.17, 0.215], c, [0, 0, 0], 34);
        put(p, hips, bag);
        legs.forEach(({ leg }) => {
          const a = new Part();
          tube(a, [0, 0.02, 0], [0, -0.33, 0], 0.15, 0.165, c, 26, 18);
          put(a, leg, bag);
        });
      },
    },
    feet: Object.fromEntries(
      ['mago', 'cholas', 'crocs'].map((id) => [
        id,
        (bag) =>
          legs.forEach(({ shin }) => {
            const p = new Part();
            if (id === 'mago') {
              p.ball([0, -0.37, 0.055], [0.082, 0.062, 0.155], '#4a2a17', [0, 0, 0], 16);
              p.add(new THREE.BoxGeometry(0.15, 0.03, 0.29), '#1f120b', { p: [0, -0.41, 0.055] });
              p.ball([0, -0.325, 0.11], [0.05, 0.03, 0.05], '#ffcf3a', [0, 0, 0], 10);
            } else if (id === 'cholas') {
              p.ball([0, -0.415, 0.06], [0.09, 0.022, 0.17], '#ff5ab0', [0, 0, 0], 16);
              for (const s of sides) p.limb([0, -0.35, 0.15], [s * 0.075, -0.385, 0.02], 0.018, 0.016, '#ffffff', 7);
            } else {
              p.ball([0, -0.365, 0.07], [0.105, 0.07, 0.165], (v) => (Math.sin(v.x * 60) * Math.sin(v.z * 60) > 0.6 && v.y > -0.34 ? '#1f5f2a' : '#6be04a'), [0, 0, 0], 30);
              p.add(torus(0.085, 0.018, 18), '#6be04a', { p: [0, -0.34, -0.02], r: [HALF - 0.4, 0, 0] });
            }
            put(p, shin, bag);
          }),
      ]),
    ),
  };

  const bags = {};
  /** Viste (o desviste, con null) un hueco: head, top, legs o feet. */
  m.set = (slot, id) => {
    if (m.wear[slot] === id) return;
    for (const mesh of bags[slot] || []) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    bags[slot] = [];
    m.wear[slot] = id;
    if (id) DRESS[slot][id](bags[slot]);
  };
  for (const slot of Object.keys(DRESS)) m.set(slot, wear[slot] ?? null);
  m.dispose = () => {
    root.traverse((o) => o.geometry?.dispose());
    root.removeFromParent();
  };
  return m;
}

// ------------------------------------------------------------------- poses
/** Todo a cero; las demás poses parten de aquí. */
export function poseRest(m) {
  m.body.position.set(0, 0, 0);
  m.body.rotation.set(0, 0, 0);
  m.body.scale.set(1, 1, 1);
  m.upper.rotation.set(0, 0, 0);
  m.head.rotation.set(0, 0, 0);
  m.arms.forEach(({ arm, fore }, i) => {
    arm.rotation.set(0, 0, i ? 0.16 : -0.16);
    fore.rotation.set(-0.15, 0, 0);
  });
  m.legs.forEach(({ leg, shin }) => {
    leg.rotation.set(0, 0, 0);
    shin.rotation.set(0, 0, 0);
  });
}

/** Correr: `ph` = fase (rad), `amp` 0..1, `drunk` 0..1 = tanganazos de más. */
export function poseRun(m, ph, amp = 1, drunk = 0) {
  poseRest(m);
  m.legs.forEach(({ leg, shin }, i) => {
    const s = Math.sin(ph + i * Math.PI);
    leg.rotation.x = -s * 0.85 * amp;
    shin.rotation.x = Math.max(0, Math.cos(ph + i * Math.PI)) * 1.25 * amp;
    m.arms[i].arm.rotation.x = s * 0.95 * amp;
    m.arms[i].fore.rotation.x = -0.15 - 1.15 * amp;
  });
  m.body.position.y = Math.abs(Math.cos(ph)) * 0.09 * amp;
  m.upper.rotation.set(0.2 * amp, Math.sin(ph) * 0.14 * amp, 0);
  m.body.rotation.z = Math.sin(ph * 0.31) * 0.26 * drunk;
  m.head.rotation.set(-0.12 * amp, 0, Math.sin(ph * 0.43) * 0.3 * drunk);
}

/** Bailar una isa: brazos arriba, castañuelas y saltito. `t` en segundos. */
export function poseDance(m, t, beat = 2.1) {
  poseRest(m);
  const b = t * beat * Math.PI;
  m.body.position.y = Math.abs(Math.sin(b)) * 0.14;
  m.body.rotation.y = Math.sin(b / 2) * 0.5;
  m.upper.rotation.z = Math.sin(b) * 0.1;
  m.arms.forEach(({ arm, fore }, i) => {
    const s = i ? 1 : -1;
    arm.rotation.set(-0.35, 0, s * (2.35 + Math.sin(b + i) * 0.18));
    fore.rotation.set(0, 0, s * (0.75 + Math.sin(b * 2) * 0.25));
  });
  m.legs.forEach(({ leg, shin }, i) => {
    const k = Math.max(0, Math.sin(b + i * Math.PI));
    leg.rotation.x = -k * 0.8;
    shin.rotation.x = k * 1.1;
  });
  m.head.rotation.z = Math.sin(b) * 0.14;
}

/** Sentado llorando en una esquina, con hipo. */
export function poseCry(m, t) {
  poseRest(m);
  m.body.position.y = -0.66;
  m.legs.forEach(({ leg, shin }, i) => {
    leg.rotation.set(-1.5, 0, i ? 0.22 : -0.22);
    shin.rotation.x = 0.15;
  });
  m.upper.rotation.x = 0.28 + Math.sin(t * 9) * 0.035;
  m.head.rotation.set(0.3 + Math.sin(t * 9) * 0.06, Math.sin(t * 1.3) * 0.12, 0);
  m.arms.forEach(({ arm, fore }, i) => {
    arm.rotation.set(-1.15, 0, i ? -0.18 : 0.18);
    fore.rotation.x = -1.75 + Math.sin(t * 9 + i) * 0.08;
  });
}
