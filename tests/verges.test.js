import test from 'node:test'
import assert from 'node:assert/strict'
import data from '../public/map/kentron.json' with { type: 'json' }
import { makeNetwork } from '../src/streets.js'
import { offRoad } from '../src/walkPlan.js'
import { intoGrass, verges } from '../src/verges.js'

const map = makeNetwork(data)
const roads = new Set()
for (let i = -65; i < -25; i++) for (let j = 5; j < 45; j++)
  for (const f of map.features(i, j)) if (f.type === 'road') roads.add(f)
const all = [...roads].flatMap((r) => verges(map, r).grass)
const middle = (q, t) => {
  const [a, b, c, d] = q, x = (p, o) => p.x + (o.x - p.x) * t, z = (p, o) => p.z + (o.z - p.z) * t
  return { x: (x(a, b) + x(d, c)) / 2, z: (z(a, b) + z(d, c)) / 2 }
}
test('grass strips stay off the asphalt and leave a walk in front of the houses', () => {
  assert.ok(all.length > 100)
  for (const q of all) for (const t of [0.1, 0.5, 0.9]) {
    const p = middle(q, t)
    assert.ok(offRoad(map, p, 0.5))
    assert.ok(!map.contact(p.x, p.z, 2.5), 'room to walk')
  }
})
test('no grass strip blocks the way to a crossing', () => {
  for (const q of all) for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const p = middle(q, t)
    for (const c of map.fixtures(Math.floor(p.x / 144), Math.floor(p.z / 144))) {
      if (c.kind !== 'crossing') continue
      const u = p.x - c.x, v = p.z - c.z, cos = Math.cos(c.angle), sin = Math.sin(c.angle)
      assert.ok(Math.abs(u * cos + v * sin) > 1.7 || Math.abs(v * cos - u * sin) > c.value * 0.05 + 3)
    }
  }
})
test('a tree on the paving behind a strip moves into the grass', () => {
  for (const [a, b, c, d] of all.slice(0, 60)) {
    const x = (a.x + b.x + d.x + c.x) / 4 + (d.x - a.x), z = (a.z + b.z + d.z + c.z) / 4 + (d.z - a.z)
    const spot = intoGrass(map, x, z)
    assert.ok(spot)
    const w = Math.hypot(d.x - a.x, d.z - a.z), t = ((spot[0] - a.x) * (d.x - a.x) + (spot[1] - a.z) * (d.z - a.z)) / w
    assert.ok(t > 0.7 && t < w - 0.7)
  }
})
