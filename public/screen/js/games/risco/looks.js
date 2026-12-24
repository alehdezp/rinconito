// Lo que se elige antes de subir. El color sale de la misma paleta que las
// cabras de «Cabras a Tope».
import { GOATS } from '../cabras/looks.js';

// Las razas caprinas canarias; en la tinerfeña se distinguen la del norte y la del sur.
export const BREEDS = [
  { id: 'majorera', name: 'Majorera', icon: '🏜️' },
  { id: 'norte', name: 'Tinerfeña del norte', icon: '🌲' },
  { id: 'sur', name: 'Tinerfeña del sur', icon: '🌵' },
  { id: 'palmera', name: 'Palmera', icon: '🌴' },
];
export const GEAR = [
  { id: 'azar', name: 'Al azar', icon: '🎲' },
  { id: 'cencerro', name: 'Cencerro', icon: '🔔' },
  { id: 'hinojo', name: 'Hinojo en la boca', icon: '🌿' },
  { id: 'gnomo', name: 'Gnomo en la cabeza', icon: '🧙' },
  { id: 'flores', name: 'Corona de flores', icon: '🌺' },
  { id: 'gafas', name: 'Gafas de sol', icon: '🕶️' },
  { id: 'timple', name: 'Timple', icon: '🎸' },
  { id: 'casco', name: 'Casco de escalar', icon: '⛑️' },
];
export const LISTS = { breed: BREEDS, coat: GOATS, gear: GEAR };
export { GOATS };
