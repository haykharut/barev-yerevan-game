// How each kind of car drives. Everything is a share of the plain saloon, which is 1.
// The numbers are for feel, set by hand, not measured on real cars.
//   pull, stop   how hard it accelerates and brakes
//   hold, tail   grip of all tyres, and of the rear against the front
//   turn         how readily the car starts and stops turning
//   spring, damp a soft spring leans and dives further, little damping lets it bob
//   low          how low the weight sits, below 1 leans less
const plain = { pull: 1, stop: 1, hold: 1, tail: 1, turn: 1, spring: 1, damp: 1, low: 1 }
// Batteries under the floor: heavy, flat, and all the pull at once.
const electric = { pull: 1.14, turn: 0.94, spring: 1.12, damp: 1.15, low: 0.75 }
const kinds = {
  'electric GT': { hold: 1.12, turn: 1.08, spring: 1.35, damp: 1.35, low: 0.75 },
  'electric-saloon': electric,
  'electric-crossover': electric,
  'electric-suv': { ...electric, hold: 0.96, turn: 0.88 },
  hatchback: { pull: 0.95, turn: 1.18, tail: 1.03 },
  // Light at the back and happy to slide.
  'old-saloon': { pull: 0.74, stop: 0.8, hold: 0.86, tail: 0.95, spring: 0.72, damp: 0.62 },
  SUV: { pull: 0.92, stop: 0.93, hold: 0.93, turn: 0.88, spring: 0.82, damp: 0.8 },
  'off-roader': { pull: 0.95, stop: 0.88, hold: 0.88, turn: 0.8, spring: 0.7, damp: 0.66 },
  niva: { pull: 0.72, stop: 0.82, hold: 0.86, spring: 0.72, damp: 0.66 },
  patrol: { pull: 1.15, stop: 1.08, hold: 1.05, spring: 1.15, damp: 1.15 },
  ambulance: { pull: 0.74, stop: 0.82, hold: 0.84, turn: 0.72, spring: 0.85, damp: 0.8 },
  fire: { pull: 0.6, stop: 0.72, hold: 0.76, turn: 0.58, spring: 0.95, damp: 0.85 },
}
// kind: a name from above, anything else is a plain saloon. roof: its height in metres.
export function rideOf(kind, roof = 1.48) {
  const { low, ...ride } = { ...plain, ...kinds[kind] }
  // A tall car leans and dives more.
  return { ...ride, tall: Math.min(1.6, Math.max(0.9, 1 + (roof - 1.48) * 1.35)) * low }
}
