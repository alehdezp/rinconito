# Guía para crear un minijuego

Lee antes `public/screen/js/games/bolas.js` (ejemplo completo y reciente) y `public/screen/js/games/common.js` (utilidades de dibujo).

## Ficheros de un minijuego `<id>`

| Fichero | Qué es |
| --- | --- |
| `public/screen/js/games/<id>.js` | El juego (clase por defecto) |
| `public/controller/layouts/<id>.js` | Mando propio, solo si no basta con los que hay |
| `tools/smoke/<id>.mjs` | Ganchos de la prueba automática |

## Pantalla

`constructor(ctx)`, `start()`, `input(id, data)`, `key(e, down)`, `update(dt)`, `render(g, w, h)`, `syncUi()`, `playersChanged(list)`, `destroy()` y `finished`.

- `ctx.participants`: `{ id, slot, name, color, isBot }[]`, de 1 a 4. Un humano desconectado (`!ctx.isConnected(id)`) lo juega la IA.
- `ctx.ui(id, layout)`: qué mando ve ese jugador. `ctx.hud(id, data)`: datos en vivo (puede perderse alguno). `ctx.vibrate(id, ms | patrón)` (solo Android).
- `update` usa paso fijo interno. El juego tiene que acabar solo aunque nadie toque nada y poner `finished = true`; entonces manda el layout `results` (`{ place, title, text }`) y la pantalla de podio (`drawPodium`).
- La lógica no puede tocar `document` ni `window`: así se simulan partidas de bots en Node.
- `ctx.audio`: efectos de `audio.js`, o `tone()`/`noise()` para sonidos propios. Música: `audio.music('isa' | 'bolas' | 'lava' | 'sumo' | 'race' | 'menu')`.
- 3D: hereda de `View3D` (`games/view3d.js`) e impórtalo dentro de `render()`, para que la lógica siga funcionando en Node. Ejemplo: `cholas/`.
- Magos y magas con ropa de quita y pon, y sus poses (correr, bailar, llorar): `games/magos.js`.
- `key()`: teclado para que el jugador 1 pueda probar sin móvil (pon `p.keyboard = true` para apagar su IA).

## Mandos ya hechos

- `{ layout: 'tilt', key, calib, button, buttonHint, hint, mode }`: envía ejes `{x, y}` y `{ b: 'action', down }`. Con `itemButton: true` el botón enseña `hud.item`.
- `{ layout: 'throw', key, calib }`: `{x, y}`, `{ b: 'aim', down }` y `{ b: 'throw', p: 0..1 }`.
- `{ layout: 'wheel', key, calib }`: `{ s: -1..1 }` y botones `drift`, `turbo`, `item`.
- `{ layout: 'message', emoji, title, text }`.

Si cambia `calib`, el móvil toma la postura actual como reposo. Si cambia `key`, se redibuja el mando.

## Mando propio

`ctx.ui(id, { layout: 'custom', name: '<id>', key, calib, ...loQueQuieras })` carga `layouts/<id>.js`:

```js
export default function (api, ui) {
  const el = api.h('section', { class: 'tilt' }, /* … */ api.tools());
  return {
    el,
    tick() {},      // 50 veces por segundo: api.emitAxis(api.tilt())
    hud(data) {},   // al llegar ctx.hud
    destroy() {},   // quitar listeners y temporizadores
  };
}
```

`api`: `h`, `pressButton`, `buzz`, `emitBtn(b, extra)`, `emitAxis`, `tilt()`, `motion`, `usingMotion()`, `attachJoystick`, `setStatus`, `tools()`, `me`, `hud`.

- Cada mando necesita **alternativa táctil** cuando `!api.usingMotion()`.
- Los gestos (`devicemotion`) se escuchan dentro del layout y se quitan en `destroy()`. El permiso ya está pedido.
- Estilos: reutiliza las clases de `controller/style.css`; lo demás, en línea o en un `<style>` dentro de `el`.
- Golpe de muñeca: `new Whip(api.motion)` de `controller/whip.js` (lo usa `golf`).
- Medidas: usa `calc(N * var(--w))`, `var(--h)` y `var(--m)` (1 % del hueco real) en vez de `vw`, `vh` y `vmin`, que no descuentan la barra del navegador. Si algo no cabe, `fit()` encoge el mando entero.
- Nada de `confirm()` ni `alert()`: sacan al móvil de la pantalla completa. Para salir al menú, `api.quitToMenu`.
- Las entradas llegan de la red: valida y acota números en la pantalla.

## Pruebas

`node tools/fit.mjs <carpeta>` abre todos los mandos en tamaños de móvil reales, con y sin la barra del navegador, y avisa si algo se sale o se corta. Tus casos van en `tools/smoke/<id>.mjs`: `export const fit = { '<id>-loquesea': [ui, hud] }`. Para mirar solo tu juego: `node tools/fit.mjs <carpeta> <id>`.

```sh
node tools/smoke.mjs <id> <carpeta-capturas>
```

Los ganchos opcionales son `press(f)` (qué pulsa cada mando simulado cada 1,5 s; `f.uis.at(-1)` es su último layout) y `play({ phone, screen, fakes, log, errors, sleep, shot })` (jugar con el móvil emulado y sacar capturas).
