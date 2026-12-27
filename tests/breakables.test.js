import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { back, breakables, gather, piecesOf, strength } from '../src/breakables.js'

function batch(rows) {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), rows.length), o = new T.Object3D()
  rows.forEach(([x, y, z, w, h, d, angle = 0], i) => {
    o.position.set(x, y, z)
    o.scale.set(w, h, d)
    o.rotation.y = angle
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  })
  return mesh
}
const bench = (x, z) => [[x - 0.7, 0.25, z, 0.09, 0.5, 0.46], [x + 0.7, 0.25, z, 0.09, 0.5, 0.46], [x, 0.5, z, 1.84, 0.07, 0.46]]
const lamp = (x, z) => [[x, 3.33, z, 0.12, 6.66, 0.12], [x, 0.44, z, 0.25, 0.88, 0.25], [x, 6.68, z, 0.75, 0.16, 0.41]]
const stone = (x, z) => [[x, 1, z, 1.1, 2, 0.35], [x, 0.2, z, 1.3, 0.4, 0.6]]
const flat = () => 0
const things = (rows) => gather([...piecesOf(batch(rows), flat)])

test('pieces that touch make one thing, and paving joins nothing', () => {
  const found = things([...bench(10, 10), ...bench(13, 10), ...lamp(20, 10), [15, 0.05, 10, 30, 0.1, 8]])
  assert.deepEqual(found.map((q) => [q.kind, q.pieces.length]).sort(), [['light', 3], ['light', 3], ['post', 3]])
})
test('benches break early, lamps need speed, stone crosses and house fronts never break', () => {
  const [a] = things(bench(0, 0)), [b] = things(lamp(0, 0)), [c] = things(stone(0, 0))
  assert.ok(strength(a) < 4)
  assert.ok(strength(b) > 7 && strength(b) < 14)
  assert.equal(strength(c), Infinity)
  assert.equal(things([[0, 3, 0, 1, 0.3, 0.3]]).length, 0, 'a lamp on a wall')
})
function street(rows, wall = () => false) {
  const mesh = batch(rows), key = {}
  return { mesh, own: breakables({ size: 144, floor: flat, wall, tile: (i, j) => i === 0 && j === 0 && { key, pieces: () => [...piecesOf(mesh, flat)] } }) }
}
test('a bench flies apart, lies flat and stands again when nobody is near', () => {
  const { mesh, own } = street(bench(50, 50)), before = [...mesh.instanceMatrix.array]
  const met = own.near(50, 51, 0.93)
  assert.equal(met.thing.kind, 'light')
  own.hit(met.thing, { x: 0, z: -1 }, 12)
  assert.equal(own.near(50, 51, 0.93), undefined)
  for (let t = 0; t < 7; t += 1 / 30) own.tick(1 / 30, { x: 50, z: 50 })
  for (let i = 0; i < 3; i++) {
    const y = mesh.instanceMatrix.array[i * 16 + 13]
    assert.ok(y > 0 && y < 0.2, 'on the ground')
  }
  for (let t = 0; t < back; t += 0.1) own.tick(0.1, { x: 55, z: 50 })
  assert.equal(own.size, 1)
  own.tick(0.1, { x: 120, z: 50 })
  assert.equal(own.size, 0)
  assert.deepEqual([...mesh.instanceMatrix.array], before)
})
test('things against a wall belong to the house', () => {
  assert.equal(street(bench(50, 50), () => true).own.near(50, 51, 0.93), undefined)
})
test('the box around a bench among the walls goes and comes back with it', () => {
  const mesh = batch(bench(50, 50)), key = {}, box = { w: 1, d: 0.4 }
  const own = breakables({ size: 144, floor: flat, wall: () => false, small: (s) => s.w < 1.8, own: () => [box],
    tile: (i, j) => i === 0 && j === 0 && { key, pieces: () => [...piecesOf(mesh, flat)] } })
  const thing = own.owner(box, 50, 51)
  assert.ok(thing)
  own.hit(thing, { x: 0, z: -1 }, 9)
  assert.ok(box.gone && !own.owner(box, 50, 51))
  for (let t = 0; t < back + 8; t += 0.1) own.tick(0.1, null)
  assert.ok(!box.gone)
})
