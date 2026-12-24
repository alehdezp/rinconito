// Lo que se elige antes de lanzar: la bestia (el ataque especial) y la punta (cómo se mueve).
export const BEASTS = [
  { id: 'dragon', name: 'Dragón del Teide', icon: '🐉', glow: '#ff6a1f', shout: '¡DRAGÓN DEL TEIDE!', move: '¡FUUUUN!', tip: 'escupe dos llamaradas en línea recta' },
  { id: 'morena', name: 'Morena Gigante', icon: '🐍', glow: '#ffd21f', shout: '¡MORENA GIGANTE!', move: '¡ÑAM!', tip: 'persigue, muerde y escupe fuera' },
  { id: 'guirre', name: 'Guirre de la Calima', icon: '🦅', glow: '#5fe0ff', shout: '¡GUIRRE DE LA CALIMA!', move: '¡FUSSSH!', tip: 'levanta un remolino que arrastra a todos' },
  { id: 'cabra', name: 'Cabra Titán', icon: '🐐', glow: '#a6ff5a', shout: '¡CABRA TITÁN!', move: '¡PUMBA!', tip: 'cae tres veces del cielo a pisotones' },
];
// acc: empuje · mass: aguante a los empujones · atk: daño · def: aguante al daño · keep: giro que gasta
export const TIPS = [
  { id: 'ataque', name: 'Punta de ataque', icon: '⚔️', acc: 1.16, mass: 0.97, atk: 1.26, def: 0.98, keep: 1.04 },
  { id: 'defensa', name: 'Punta de defensa', icon: '🛡️', acc: 0.92, mass: 1.18, atk: 0.95, def: 1.1, keep: 1.04 },
  { id: 'aguante', name: 'Punta de aguante', icon: '♾️', acc: 1, mass: 0.97, atk: 0.96, def: 1.03, keep: 0.72 },
];
export const LISTS = { beast: BEASTS, tip: TIPS };
