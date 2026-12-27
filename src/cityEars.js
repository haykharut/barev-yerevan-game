import { streets, distance } from './streets.js'
import { daylight } from './squareShow.js'
import { winter } from './season.js'
import { waters } from './waterPlaces.js'
import { cityAround } from './sound.js'

// Tells the sound of the city what is around the player: streets, trees, water and
// cars. The slow things are looked at a few times a second, one at a time.
export const canopy = { tiles: null }
const reach = 42, tile = 144
const around = [[0, 0], [48, 0], [-48, 0], [0, 48], [0, -48], [90, 90], [-90, -90]]

export function treesNear(tiles, p) {
  const out = []
  for (let i = Math.floor((p.x - reach) / tile); i <= Math.floor((p.x + reach) / tile); i++)
    for (let j = Math.floor((p.z - reach) / tile); j <= Math.floor((p.z + reach) / tile); j++)
      for (const t of tiles?.get(i * 2000 + j)?.wood ?? []) if (Math.abs(t[0] - p.x) < reach && Math.abs(t[1] - p.z) < reach) out.push(t)
  return out
}

export function cityEars(cars, play = cityAround) {
  const view = { p: { x: 0, y: 0, z: 0 }, ahead: { x: 0, z: 1 }, cars: cars.fleet, trees: [], roads: [], waters: [], hour: 12, winter: false, high: 0, own: null, inside: false, talking: false }
  const seen = around.map(() => null)
  let turn = 0, wait = 0
  return (dt, p, camera, { driving, car, inside, talking }) => {
    view.p.x = p.x
    view.p.y = p.y
    view.p.z = p.z
    const e = camera.matrixWorld.elements
    view.ahead.x = -e[8]
    view.ahead.z = -e[10]
    view.own = driving && car ? { car } : null
    view.inside = inside
    view.talking = talking
    if ((wait -= dt) < 0) {
      wait = 0.09
      const k = turn++ % (around.length + 1)
      if (k < around.length) {
        const [x, z] = around[k], q = streets.nearest(p.x + x, p.z + z)
        seen[k] = q && { edge: q.edge, d: distance(q, p), w: q.edge.street.w }
        const edges = new Map()
        for (const s of seen) if (s && s.d < (edges.get(s.edge.street)?.d ?? Infinity)) edges.set(s.edge.street, s)
        view.roads = [...edges.values()]
      } else {
        view.trees = treesNear(canopy.tiles, p)
        view.waters = waters.filter((q) => Math.abs(q.x - p.x) < 95 && Math.abs(q.z - p.z) < 95 && Math.abs((q.y ?? p.y) - p.y) < 40)
      }
      view.hour = daylight.minutes / 60
      view.winter = !!winter.value
      view.high = p.y - 6
    }
    play(dt, view)
  }
}
