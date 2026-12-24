// Sensores del móvil → "volante".
//
// Idea clave: a partir de beta/gamma calculamos hacia dónde apunta el "arriba"
// del mundo visto desde el móvil (vector `up`, en ejes del dispositivo). Girar
// el móvil como un volante hace que ese vector rote dentro del plano de la
// pantalla, así que el ángulo de giro sale de ahí sin depender de si la página
// está en vertical u horizontal, ni de si el usuario tiene bloqueada la
// rotación. El "centro" (volante recto) se ajusta al eje más cercano al empezar
// cada carrera y se puede recentrar a mano.
const D2R = Math.PI / 180;
const MAX_WHEEL_DEG = 38; // giro de muñeca para ir a tope
const DEAD_ZONE = 0.05;
const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export class Motion {
  constructor() {
    /** off | pending | on | denied | unsupported */
    this.state = 'off';
    this.up = { x: 0, y: 1, z: 0 };
    this.neutral = { x: 0, y: 1 };
    this.lastEventAt = 0;
    this.lastOrientationAt = 0;
    this.onchange = null;
    this._offAxisSince = 0;
    this._listening = false;
    this._onOrientation = this._onOrientation.bind(this);
    this._onMotion = this._onMotion.bind(this);
  }

  get active() {
    return this.state === 'on' && performance.now() - this.lastEventAt < 1500;
  }

  /** Llamar DENTRO de un toque del usuario: iOS solo pide permiso así. */
  request() {
    if (!window.isSecureContext || typeof DeviceOrientationEvent === 'undefined') {
      this._set('unsupported');
      return Promise.resolve(false);
    }
    let permission;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      // Pedimos también DeviceMotion (lo usa el gesto de lanzar).
      const asks = [DeviceOrientationEvent.requestPermission()];
      if (typeof DeviceMotionEvent?.requestPermission === 'function') asks.push(DeviceMotionEvent.requestPermission().catch(() => 'denied'));
      permission = Promise.all(asks)
        .then(([r]) => r === 'granted')
        .catch(() => false);
    } else {
      permission = Promise.resolve(true);
    }
    if (this.state !== 'on') this._set('pending');
    return permission.then((ok) => {
      if (!ok) {
        this._set('denied');
        return false;
      }
      this._listen();
      return new Promise((resolve) => {
        setTimeout(() => {
          if (this.lastEventAt) resolve(true);
          else {
            this._set('unsupported');
            resolve(false);
          }
        }, 1500);
      });
    });
  }

  _listen() {
    if (this._listening) return;
    this._listening = true;
    window.addEventListener('deviceorientation', this._onOrientation);
    window.addEventListener('devicemotion', this._onMotion);
  }

  _set(state) {
    if (this.state === state) return;
    this.state = state;
    this.onchange?.(state);
  }

  _onOrientation(e) {
    if (e.beta == null || e.gamma == null) return;
    const b = e.beta * D2R;
    const g = e.gamma * D2R;
    const cb = Math.cos(b);
    // "Arriba" del mundo en ejes del móvil (x derecha, y hacia el borde
    // superior, z saliendo de la pantalla).
    this.lastOrientationAt = performance.now();
    this._feed(-Math.sin(g) * cb, Math.sin(b), Math.cos(g) * cb);
  }

  // Plan B para móviles sin giroscopio: la gravedad del acelerómetro.
  _onMotion(e) {
    this._sampleSwing(e);
    if (performance.now() - this.lastOrientationAt < 600) return;
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    const n = Math.hypot(a.x, a.y, a.z);
    if (n < 1) return;
    const s = isIOS ? -1 / n : 1 / n; // iOS invierte el signo
    this._feed(a.x * s, a.y * s, a.z * s);
  }

  // --- Gesto de lanzar: medimos lo fuerte que se balancea el brazo.
  startSwing() {
    this.swing = [];
  }

  /** Pico de giro (°/s) y de aceleración (m/s²) justo antes de soltar. */
  endSwing() {
    const samples = this.swing || [];
    this.swing = null;
    const since = performance.now() - 550;
    let rot = 0;
    let acc = 0;
    let n = 0;
    for (const s of samples) {
      if (s.t < since) continue;
      n++;
      rot = Math.max(rot, s.rot);
      acc = Math.max(acc, s.acc);
    }
    return { rot, acc, n };
  }

  _sampleSwing(e) {
    if (!this.swing) return;
    const r = e.rotationRate;
    const a = e.acceleration;
    const g = e.accelerationIncludingGravity;
    const rot = r && r.alpha != null ? Math.hypot(r.alpha, r.beta, r.gamma) : 0;
    let acc = 0;
    if (a && a.x != null) acc = Math.hypot(a.x, a.y, a.z);
    else if (g && g.x != null) acc = Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
    this.swing.push({ t: performance.now(), rot, acc });
    if (this.swing.length > 400) this.swing.shift();
  }

  _feed(x, y, z) {
    // Suavizado: suficiente para quitar temblor sin meter retraso. Tras un
    // silencio no se suaviza: si no, el centro se calibraría a medio camino.
    const k = performance.now() - this.lastEventAt > 1000 || !this.lastEventAt ? 1 : 0.55;
    const u = this.up;
    u.x += (x - u.x) * k;
    u.y += (y - u.y) * k;
    u.z += (z - u.z) * k;
    const n = Math.hypot(u.x, u.y, u.z) || 1;
    u.x /= n;
    u.y /= n;
    u.z /= n;
    this.lastEventAt = performance.now();
    if (this.state !== 'on') this._set('on');
  }

  /** Centro = el eje del móvil más cercano a la vertical (volante recto). */
  snapNeutral() {
    const { x, y } = this.up;
    const len = Math.hypot(x, y);
    if (len < 0.45) {
      // Móvil casi plano: usamos la orientación de la pantalla.
      const a = (screen.orientation?.angle ?? window.orientation ?? 0) * D2R;
      this.neutral = { x: Math.round(Math.sin(a)), y: Math.round(Math.cos(a)) };
      return;
    }
    this.neutral = Math.abs(x) > Math.abs(y) ? { x: Math.sign(x), y: 0 } : { x: 0, y: Math.sign(y) };
  }

  /** Centro = la postura actual, exacta. */
  calibrate() {
    const { x, y } = this.up;
    const len = Math.hypot(x, y);
    if (len < 0.4) return this.snapNeutral();
    this.neutral = { x: x / len, y: y / len };
  }

  /** Giro del volante en [-1, 1]; positivo = derecha. */
  steer() {
    const { x, y } = this.up;
    const len = Math.hypot(x, y);
    const n = this.neutral;
    // Si el jugador cambia de agarre (gira el móvil 90°), recentramos solos.
    if (len > 0.6 && (x * n.x + y * n.y) / len < 0.34) {
      const now = performance.now();
      if (!this._offAxisSince) this._offAxisSince = now;
      else if (now - this._offAxisSince > 700) {
        this.snapNeutral();
        this._offAxisSince = 0;
      }
    } else {
      this._offAxisSince = 0;
    }
    // Componente del "arriba" a lo largo de la derecha del volante.
    const comp = x * n.y - y * n.x;
    const s = -comp / Math.max(len, 0.5) / Math.sin(MAX_WHEEL_DEG * D2R);
    const a = Math.abs(s);
    if (a < DEAD_ZONE) return 0;
    return Math.sign(s) * Math.min(1, ((a - DEAD_ZONE) / (1 - DEAD_ZONE)) ** 1.15);
  }

  /** Modo "bandeja": la postura actual pasa a ser el reposo. */
  calibrateTilt() {
    this.tilt0 = { ...this.up };
  }

  /** Inclinación tipo bandeja en {x, y} ∈ [-1, 1] (x derecha, y hacia abajo de la pantalla). */
  tilt() {
    if (!this.tilt0) this.calibrateTilt();
    const u0 = this.tilt0;
    // Base del plano tangente en la postura de reposo: así inclinar 15° da lo
    // mismo con el móvil plano que medio levantado hacia la cara.
    const a = (screen.orientation?.angle ?? window.orientation ?? 0) * D2R;
    const right = tangent(Math.cos(a), -Math.sin(a), 0, u0);
    const down = tangent(Math.sin(a), Math.cos(a), 0, u0);
    const d = { x: this.up.x - u0.x, y: this.up.y - u0.y, z: this.up.z - u0.z };
    const S = Math.sin(16 * D2R);
    let x = -(d.x * right.x + d.y * right.y + d.z * right.z) / S;
    let y = (d.x * down.x + d.y * down.y + d.z * down.z) / S;
    const m = Math.hypot(x, y);
    if (m < 0.06) return { x: 0, y: 0 };
    if (m > 1) {
      x /= m;
      y /= m;
    }
    return { x, y };
  }

  /** ¿El móvil está físicamente en horizontal? +90 / -90 / 0 */
  physicalRotation(current) {
    const { x, y } = this.up;
    if (Math.hypot(x, y) < 0.5) return current;
    if (Math.abs(x) > Math.abs(y) * 1.3) return x > 0 ? 90 : -90;
    if (Math.abs(y) > Math.abs(x) * 1.3) return 0;
    return current;
  }
}

// Proyecta el eje (x, y, z) del móvil sobre el plano perpendicular a `u0`.
function tangent(x, y, z, u0) {
  const k = x * u0.x + y * u0.y + z * u0.z;
  const t = { x: x - k * u0.x, y: y - k * u0.y, z: z - k * u0.z };
  const n = Math.hypot(t.x, t.y, t.z) || 1;
  return { x: t.x / n, y: t.y / n, z: t.z / n };
}
