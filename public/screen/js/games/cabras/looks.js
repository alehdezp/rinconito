// Lo que se puede elegir antes de correr. El móvil solo manda «siguiente» o
// «anterior»: la pantalla es la que sabe qué hay.
export const RIDERS = [
  { id: 'vaquero', name: 'Vaquero', icon: '🤠' },
  { id: 'platano', name: 'Plátano', icon: '🍌' },
  { id: 'maga', name: 'Maga', icon: '💃' },
  { id: 'papa', name: 'Papa arrugada', icon: '🥔' },
];

// Pelo, lomo y patas, barriga y cuernos.
export const GOATS = [
  { id: 'canela', name: 'Canela', fur: '#b8692e', dark: '#3d2010', belly: '#e8b878', horn: '#8c7355' },
  { id: 'negra', name: 'Negra', fur: '#3a3340', dark: '#17121c', belly: '#7a6e80', horn: '#b0a084' },
  { id: 'blanca', name: 'Blanca', fur: '#f3ead8', dark: '#b39f80', belly: '#ffffff', horn: '#8c7355' },
  { id: 'gris', name: 'Gris', fur: '#8d93a3', dark: '#343845', belly: '#d5d9e2', horn: '#5d5348' },
  { id: 'rosa', name: 'Rosa chicle', fur: '#ff7cc4', dark: '#a8246f', belly: '#ffd0ea', horn: '#fff0b0' },
  { id: 'azul', name: 'Azul mar', fur: '#38a8f0', dark: '#124a8c', belly: '#b8ecff', horn: '#fff0b0' },
  { id: 'verde', name: 'Verde lagarto', fur: '#5fcf4a', dark: '#1c6b34', belly: '#d8ffa8', horn: '#e0a040' },
  { id: 'oro', name: 'De oro', fur: '#ffc42e', dark: '#c26a00', belly: '#fff0a0', horn: '#fff8dc' },
];

export const HATS = [
  { id: 'azar', name: 'Al azar', icon: '🎲' },
  { id: 'cachorro', name: 'Cachorro canario', icon: '🎩' },
  { id: 'montera', name: 'Montera canaria', icon: '🧢' },
  { id: 'paja', name: 'Sombrerito de paja', icon: '👒' },
  { id: 'navidad', name: 'Gorro de Navidad', icon: '🎅' },
  { id: 'vaquero-rojo', name: 'Vaquero rojo', icon: '🤠', color: '#e8303f' },
  { id: 'vaquero-azul', name: 'Vaquero azul', icon: '🤠', color: '#2f78f0' },
  { id: 'vaquero-verde', name: 'Vaquero verde', icon: '🤠', color: '#1fb865' },
  { id: 'vaquero-rosa', name: 'Vaquero rosa', icon: '🤠', color: '#ff5fb8' },
  { id: 'vaquero-lila', name: 'Vaquero lila', icon: '🤠', color: '#9655ff' },
];

export const LISTS = { rider: RIDERS, goat: GOATS, hat: HATS };
