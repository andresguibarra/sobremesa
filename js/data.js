// Datos compartidos entre anfitrión y clientes.
export const FINGERS = ['pulgar', 'índice', 'mayor', 'anular', 'meñique'];
export const COLORS = ['#e0392b', '#d9a441', '#4fa3d1', '#9b6bd3', '#5fbf7a', '#e07ab0', '#e8e1d0', '#ef7f2a'];
export const BOT_NAMES = ['Tito', 'Chiqui', 'El Ruso', 'Pocho', 'Moni', 'Coco', 'Tano', 'Beba', 'Cacho', 'Nené'];
export const MAX_PLAYERS = 8;

// pose: extensión de cada dedo [pulgar..meñique], 1 = estirado, 0 = cerrado.
// need: índices de dedos que hacen falta. anim: animación de la muñeca.
export const GESTURES = [
  { k: '1', id: 'fy', name: 'Fuck you', pose: [0, 0, 1, 0, 0], need: [2], anim: 'raise' },
  { k: '2', id: 'fy2', name: 'Fuck you lento', pose: [0, 0, 1, 0, 0], need: [2], anim: 'twist' },
  { k: '3', id: 'qtp', name: '¿Qué te pasa?', pose: [.55, .45, .45, .45, .45], need: [], min: 3, anim: 'shake' },
  { k: '4', id: 'point', name: 'Señalar', pose: [0, 1, 0, 0, 0], need: [1], anim: 'point' },
  { k: '5', id: 'look', name: 'Te estoy mirando', pose: [0, 1, 1, 0, 0], need: [1, 2], anim: 'look' },
  { k: '6', id: 'neck', name: 'Cortar el cuello', pose: [0, 1, 0, 0, 0], need: [1], anim: 'swipe' },
  { k: '7', id: 'loser', name: 'L de perdedor', pose: [1, 1, 0, 0, 0], need: [0, 1], anim: 'raise' },
  { k: '8', id: 'gun', name: 'Pistolita', pose: [1, 1, 1, 0, 0], need: [0, 1], anim: 'gun' },
  { k: '9', id: 'down', name: 'Pulgar abajo', pose: [1, 0, 0, 0, 0], need: [0], anim: 'thumbdown' },
  { k: '0', id: 'up', name: 'Pulgar arriba', pose: [1, 0, 0, 0, 0], need: [0], anim: 'raise' },
  { k: 'q', id: 'horns', name: 'Cuernitos', pose: [0, 1, 0, 0, 1], need: [1, 4], anim: 'shake' },
  { k: 'e', id: 'bye', name: 'Chau chau', pose: [1, 1, 1, 1, 1], need: [], anim: 'wave' },
  { k: 'r', id: 'clap', name: 'Aplauso lento', pose: [1, 1, 1, 1, 1], need: [], anim: 'slap' },
  { k: 't', id: 'drum', name: 'Tamborilear', pose: [.6, .6, .6, .6, .6], need: [], anim: 'drum' },
  { k: 'y', id: 'punch', name: 'Piña a la mesa', pose: [0, 0, 0, 0, 0], need: [], anim: 'punch' },
  { k: 'u', id: 'stump', name: 'Mostrar el muñón', pose: [1, 1, 1, 1, 1], need: [], missing: true, anim: 'raise' },
];

export function canGesture(g, fingers) {
  if (g.need.some(i => !fingers[i])) return 'Te falta el ' + FINGERS[g.need.find(i => !fingers[i])];
  const n = fingers.filter(Boolean).length;
  if (g.min && n < g.min) return 'No te alcanzan los dedos';
  if (g.missing && n === 5) return 'Todavía no perdiste ningún dedo';
  return '';
}

export const GAMES = {
  ppt: { title: 'Piedra, papel o tijera', instr: 'Elegí antes de que se termine el tiempo. Pierde el que peor le va contra todos.' },
  reflejo: { title: 'El Picoteador', instr: 'Cuando el punzón se ponga rojo, tocá lo más rápido que puedas. Si tocás antes o no tocás, perdés.' },
  gallina: { title: 'El Botón Gallina', instr: 'Mantené apretado. El que suelta primero pierde… pero si explota con vos apretando, perdés vos. Si ni apretás, también.' },
};
