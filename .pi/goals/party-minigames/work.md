---
title: "Rinconito: minijuegos de fiesta con el móvil como mando — Remaining work"
description: "Open intent branches and unresolved possibilities"
tags: [goal, intent]
created: 2026-12-23
updated: "2026-12-23 14Z"
status: active
owns: "Open intent branches and unresolved possibilities"
---

# Rinconito: minijuegos de fiesta con el móvil como mando — Remaining work

## Open work

### S2 — ¿Se sienten bien los gestos en móviles reales?

- Why: es el corazón del juego y no se puede probar automáticamente.
- Understanding: la conversión de balanceo a fuerza en Bolas Locas (`throwFromSwing` en `controller.js`) sale de valores estimados, no medidos.
- Next: opinión del grupo sobre volante, inclinación, lanzamiento (Bolas Locas), círculos y tirón (Pesca) desenfundar (Duelo) y golpe de muñeca (Minigolf, `SOFT`/`HARD` en `controller/whip.js`); ajustar con eso. También la dificultad, afinada solo con bots.

## Pending possibilities — not commitments

### P1 — Mejor conexión para iPhone

- Why it matters: hoy va por HTTP, con más retraso que Android.
- Unresolved: dominio con certificado válido, o autoridad propia con `mkcert` en cada iPhone. Decide el usuario.
- Revisit when: alguien con iPhone note retraso.
