// La ropa vista por la lógica (sin three.js, para simular en Node): huecos,
// iconos y lo que dice el segurita. Las prendas en 3D están en `../magos.js`.
export const SLOTS = ['head', 'top', 'legs', 'feet'];
export const SLOT_NAME = { head: 'CABEZA', top: 'TORSO', legs: 'PIERNAS', feet: 'PIES' };
export const GOOD = 'mago'; // la prenda buena se llama igual en los cuatro huecos
export const BAD = { head: ['gorra', 'papanoel'], top: ['hippie', 'futbol'], legs: ['hippie', 'bermudas'], feet: ['cholas', 'crocs'] };
const ICON = {
  head: { '': '👤', mago: '🎩', gorra: '🧢', papanoel: '🎅' },
  top: { '': '🎽', mago: { mago: '👔', maga: '👚' }, hippie: '☮️', futbol: '⚽' },
  legs: { '': '🩲', mago: { mago: '👖', maga: '👗' }, hippie: '🌈', bermudas: '🩳' },
  feet: { '': '🦶', mago: '👞', cholas: '🩴', crocs: '🐊' },
};
export const icon = (slot, id, sex) => {
  const i = ICON[slot][id || ''];
  return typeof i === 'string' ? i : i[sex];
};
/** «Tienes … NO ENTRAS.» */
const FAULT = {
  head: { '': 'la cabeza al aire', gorra: 'una gorra de guiri', papanoel: 'un gorro de Navidad' },
  top: { '': 'solo la camisilla', hippie: 'una camiseta hippie', futbol: 'una camiseta de fútbol' },
  legs: { '': 'los calzones al aire', hippie: { mago: 'un pantalón hippie', maga: 'una falda hippie' }, bermudas: 'unas bermudas' },
  feet: { '': 'los pies descalzos', cholas: 'las cholas', crocs: 'unos zuecos de goma' },
};
export const fault = (slot, id, sex) => {
  const f = FAULT[slot][id || ''];
  return typeof f === 'string' ? f : f[sex];
};

export const SEXES = [
  { id: 'mago', name: 'Mago', icon: '🤵' },
  { id: 'maga', name: 'Maga', icon: '💃' },
];
// Mismo orden que las caras de `magos.js`.
const FACES = { mago: ['Bigote castaño', 'Moreno del sur', 'Bigote de medianías', 'Rubiales'], maga: ['Trenzas castañas', 'Morena del sur', 'Trigueña', 'Rubiales'] };
export const DOTS = ['#eab083', '#d99a6c', '#a56d45', '#f3c39c'];
export const HAIR = ['#3a2015', '#1f1613', '#6b3a1c', '#c98a3a'];
export const face = (look, sex) => [DOTS[look], FACES[sex][look]];
