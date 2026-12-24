---
title: "Rinconito: minijuegos de fiesta con el móvil como mando — Decision rationale"
description: "Consequential choices, reasons and reconsideration conditions"
tags: [goal, intent]
created: 2026-12-23
updated: "2026-12-23 14Z"
status: active
owns: "Consequential choices, reasons and reconsideration conditions"
---

# Rinconito: minijuegos de fiesta con el móvil como mando — Decision rationale

## Governing decisions

### D1 — Mando web por Wi-Fi, no app ni Bluetooth

- Decision: página web servida por el ordenador, con Socket.IO sobre HTTPS local.
- Basis: el usuario pidió «lo que funcione más rápido» y una recomendación; elección del agente.
- Why: funciona en Android y iPhone sin instalar nada. Safari en iPhone no tiene Web Bluetooth, y una app nativa obligaría a mantener dos.
- Reconsider if: la latencia molesta en juegos reales incluso con certificado válido.

### D2 — La lógica vive en la pantalla

- Decision: el servidor solo reparte mensajes; los mandos dibujan lo que la pantalla les dice.
- Basis: elección del agente.
- Why: añadir un juego no toca el servidor y se pueden simular partidas en Node.
- Reconsider if: se quiere jugar en remoto.

### D3 — Bolas Locas por turnos con sabotaje

- Decision: tira uno y los demás le lanzan cosas a la bola, bombas incluidas.
- Basis: petición explícita del usuario; sustituye a la propuesta del agente de tirar todos a la vez.
