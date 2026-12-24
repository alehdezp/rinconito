// Base 3D compartida: lienzo WebGL debajo del 2D, sol con sombras, cielo que se
// refleja, resplandor y nitidez que baja sola si el ordenador va justo.
import * as THREE from '/vendor/three.module.js';
import { clamp } from './common.js';

const quadVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Las subclases definen fit(w, h), que se llama al cambiar de tamaño. */
export class View3D {
  constructor(stage2d) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block';
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' }));
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    stage2d.before(this.canvas);
    this.quality = Math.min(window.devicePixelRatio || 1, 1.5);
    this.slow = 0;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#fff', 40, 90);
    this.hemi = new THREE.HemisphereLight('#fff', '#fff', 1);
    this.sun = new THREE.DirectionalLight('#fff', 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    Object.assign(this.sun.shadow.camera, { left: -22, right: 22, top: 16, bottom: -16, near: 1, far: 60 });
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.cam = new THREE.PerspectiveCamera(34, 1, 0.5, 260);
    this.u = { uTime: { value: 0 } };
    this.pm = new THREE.PMREMGenerator(gl);
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this.buildPost();
    this.dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 1), new THREE.MeshLambertMaterial(), 400);
    this.dust.setColorAt(0, this.color);
    this.dust.frustumCulled = false;
    this.dust.castShadow = true;
    this.scene.add(this.dust);
  }

  dispose() {
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.map?.dispose?.();
      o.material?.dispose?.();
    });
    this.env?.dispose();
    this.pm.dispose();
    for (const t of [this.rt, ...this.blur.flat()]) t.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
    this.canvas.remove();
  }

  // ------------------------------------------------------- resplandor y color
  buildPost() {
    const hf = { type: THREE.HalfFloatType };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...hf, samples: 4 });
    this.blur = [0, 1, 2].map(() => [new THREE.WebGLRenderTarget(4, 4, hf), new THREE.WebGLRenderTarget(4, 4, hf)]);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const flat = { depthTest: false, depthWrite: false, vertexShader: quadVS };
    this.blurM = new THREE.ShaderMaterial({
      ...flat,
      uniforms: { map: { value: null }, dir: { value: new THREE.Vector2() }, cut: { value: 0 } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec2 dir; uniform float cut;
        vec3 get(vec2 p){ vec3 c = min(texture2D(map, p).rgb, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); return cut > 0.0 ? c * smoothstep(cut, cut + 0.9, l) : c; }
        void main(){ vec3 c = get(vUv) * 0.227; c += (get(vUv + dir * 1.385) + get(vUv - dir * 1.385)) * 0.316; c += (get(vUv + dir * 3.23) + get(vUv - dir * 3.23)) * 0.0703; gl_FragColor = vec4(c, 1.0); }`,
    });
    this.outM = new THREE.ShaderMaterial({
      ...flat,
      uniforms: { map: { value: this.rt.texture }, b0: { value: this.blur[0][1].texture }, b1: { value: this.blur[1][1].texture }, b2: { value: this.blur[2][1].texture }, uTime: this.u.uTime },
      fragmentShader: `varying vec2 vUv; uniform sampler2D map, b0, b1, b2; uniform float uTime;
        vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        void main(){
          vec3 c = texture2D(map, vUv).rgb;
          c += texture2D(b0, vUv).rgb * 0.35 + texture2D(b1, vUv).rgb * 0.4 + texture2D(b2, vUv).rgb * 0.45;
          c = aces(c * 0.72);
          float l = dot(c, vec3(0.3, 0.59, 0.11));
          c = mix(vec3(l), c, 1.16);
          vec2 q = vUv - 0.5;
          c *= 1.0 - dot(q, q) * 0.55;
          c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.gl.setRenderTarget(target);
    this.gl.render(this.quad, this.ortho);
  }

  resize(w, h) {
    const key = `${w}x${h}@${this.quality}`;
    if (this.size === key) return;
    this.size = key;
    this.gl.setPixelRatio(this.quality);
    this.gl.setSize(w, h, false);
    const pw = Math.round(w * this.quality);
    const ph = Math.round(h * this.quality);
    this.rt.setSize(pw, ph);
    this.blur.forEach((pair, i) => pair.forEach((t) => t.setSize(Math.max(2, pw >> (i + 2)), Math.max(2, ph >> (i + 2)))));
    this.fit(w, h);
  }

  /** Sol, cielo y niebla: { sun: [color, fuerza, dirección], sky: [arriba, abajo, fuerza], fog: [color, cerca, lejos] }. */
  light(th) {
    this.sun.color.set(th.sun[0]);
    this.sun.intensity = th.sun[1];
    this.sun.position.set(...th.sun[2]).normalize().multiplyScalar(30);
    this.hemi.color.set(th.sky[0]);
    this.hemi.groundColor.set(th.sky[1]);
    this.hemi.intensity = th.sky[2] * 0.75;
    this.scene.fog.color.set(th.fog[0]);
    this.scene.fog.near = th.fog[1];
    this.scene.fog.far = th.fog[2];
    this.scene.background = new THREE.Color(th.fog[0]);
    // Cielo en miniatura para los reflejos.
    const env = new THREE.Scene();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(10, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { a: { value: new THREE.Color(th.sky[0]) }, b: { value: new THREE.Color(th.sky[1]) }, s: { value: new THREE.Color(th.sun[0]) }, d: { value: this.sun.position.clone().normalize() } },
        vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec3 v; uniform vec3 a, b, s, d; void main(){ vec3 n = normalize(v); vec3 c = mix(b * 0.45, a, smoothstep(-0.1, 0.35, n.y)); c += s * 14.0 * smoothstep(0.985, 0.995, dot(n, d)) + s * 0.6 * pow(max(dot(n, d), 0.0), 8.0); c += vec3(1.6) * smoothstep(0.06, 0.0, abs(n.y - 0.55)) * step(0.0, n.x); gl_FragColor = vec4(c, 1.0); }',
      }),
    );
    env.add(dome);
    this.env?.dispose();
    this.env = this.pm.fromScene(env, 0.02);
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.55;
    dome.geometry.dispose();
    dome.material.dispose();
  }

  /** Segundos desde el último fotograma. Si va justo, baja nitidez antes que fluidez. */
  frame() {
    const now = performance.now();
    const ms = now - (this.last || now);
    this.last = now;
    if (ms < 200) this.slow += ((ms > 21 ? 1 : 0) - this.slow) * 0.02;
    if (this.slow > 0.6 && this.quality > 0.6) {
      this.quality *= 0.82;
      this.slow = 0.2;
    }
    return Math.min(0.05, ms / 1000);
  }

  drawDust(particles) {
    particles.forEach((q, i) => {
      this.dummy.position.set(q.x, q.y, q.z);
      this.dummy.scale.setScalar(q.size * clamp((q.life / q.max) * 1.7, 0, 1));
      this.dummy.updateMatrix();
      this.dust.setMatrixAt(i, this.dummy.matrix);
      this.dust.setColorAt(i, this.color.set(q.color));
    });
    this.dust.count = particles.length;
    this.dust.instanceMatrix.needsUpdate = true;
    this.dust.instanceColor.needsUpdate = true;
  }

  /** Pinta la escena en this.rt; las subclases con pantalla partida la cambian. */
  draw() {
    this.gl.setRenderTarget(this.rt);
    this.gl.render(this.scene, this.cam);
  }

  /** Dibuja la escena, añade el resplandor y la saca a pantalla. */
  compose() {
    this.draw();
    let src = this.rt.texture;
    this.blur.forEach(([a, b], i) => {
      const un = this.blurM.uniforms;
      un.map.value = src;
      un.cut.value = i ? 0 : 1.7;
      un.dir.value.set(1.4 / a.width, 0);
      this.pass(this.blurM, a);
      un.map.value = a.texture;
      un.cut.value = 0;
      un.dir.value.set(0, 1.4 / a.height);
      this.pass(this.blurM, b);
      src = b.texture;
    });
    this.pass(this.outM, null);
  }

  /** Punto 3D → píxel del lienzo 2D. */
  at(x, y, z, w, h) {
    const v = new THREE.Vector3(x, y, z).project(this.cam);
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  }
}
