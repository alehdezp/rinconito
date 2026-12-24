// Lo que se elige antes de correr, lo que se pega a la pella y las recetas.
export const SEXES = [
  { id: 'mago', name: 'Mago', icon: '🤠' },
  { id: 'maga', name: 'Maga', icon: '👒' },
];
export const HAIRS = [
  { name: 'Pelo castaño', icon: '#6b4028' },
  { name: 'Pelo moreno', icon: '#1f1613' },
  { name: 'Pelo canelo', icon: '#8a4a24' },
  { name: 'Pelo rubio', icon: '#e0a94a' },
];
export const GEAR = [
  { id: 'azar', name: 'Al azar', icon: '🎲' },
  { id: 'timple', name: 'Timple a la espalda', icon: '🎸' },
  { id: 'manta', name: 'Manta esperancera', icon: '🧣' },
  { id: 'racimo', name: 'Racimo de plátanos', icon: '🍌' },
  { id: 'gallina', name: 'Gallina en la cabeza', icon: '🐔' },
  { id: 'flor', name: 'Flores en el sombrero', icon: '🌺' },
  { id: 'gafas', name: 'Gafas de sol', icon: '🕶️' },
];
export const LISTS = { sex: SEXES, hair: HAIRS, gear: GEAR };

// need: kilos que hay que pesar para tragárselo (0 = siempre). kg: lo que suma.
// hw / hl: medio ancho y medio largo; big: estorba mientras no cabe.
export const KINDS = {
  almendra: { name: 'Almendra', many: 'almendras', icon: '🌰', need: 0, kg: 1.1, hw: 0.4, hl: 0.4 },
  pasa: { name: 'Pasa', many: 'pasas', icon: '🍇', need: 0, kg: 0.9, hw: 0.4, hl: 0.4 },
  miel: { name: 'Miel', many: 'cucharadas de miel', icon: '🍯', need: 0, kg: 1.3, hw: 0.45, hl: 0.45 },
  platano: { name: 'Plátano', many: 'plátanos', icon: '🍌', need: 0, kg: 1.5, hw: 0.45, hl: 0.45 },
  queso: { name: 'Queso', many: 'quesos', icon: '🧀', need: 0, kg: 1.9, hw: 0.45, hl: 0.45 },
  botella: { name: 'Botella de vino', many: 'botellas', icon: '🍾', need: 13, kg: 2, hw: 0.3, hl: 0.3, big: 1 },
  timple: { name: 'Timple', many: 'timples', icon: '🪕', need: 19, kg: 2.6, hw: 0.4, hl: 0.4, big: 1 },
  silla: { name: 'Silla', many: 'sillas', icon: '🪑', need: 26, kg: 3.4, hw: 0.55, hl: 0.55, big: 1 },
  barril: { name: 'Barril', many: 'barriles', icon: '🛢️', need: 35, kg: 4.4, hw: 0.6, hl: 0.6, big: 1 },
  cabra: { name: 'Cabra', many: 'cabras', icon: '🐐', need: 46, kg: 5.6, hw: 0.6, hl: 0.8, big: 1 },
  turista: { name: 'Turista', many: 'turistas', icon: '🏖️', need: 62, kg: 7.5, hw: 0.75, hl: 1.2, big: 1 },
  burro: { name: 'Burro', many: 'burros', icon: '🫏', need: 82, kg: 9.5, hw: 0.7, hl: 1.2, big: 1 },
  carreta: { name: 'Carreta', many: 'carretas', icon: '🛒', need: 108, kg: 14, hw: 1.1, hl: 1.7, big: 1 },
};
export const FOOD = ['almendra', 'pasa', 'miel', 'platano', 'queso'];
export const TIERS = Object.keys(KINDS).filter((k) => KINDS[k].big);

export const RECIPES = [
  { name: 'La de la abuela', list: ['almendra', 'pasa', 'miel'] },
  { name: 'La del pastor', list: ['queso', 'miel', 'almendra'] },
  { name: 'La de la platanera', list: ['platano', 'pasa', 'miel'] },
  { name: 'La de la romería', list: ['almendra', 'platano', 'queso'] },
];
