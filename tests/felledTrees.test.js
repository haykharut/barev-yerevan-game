import test from 'node:test'
import { carWalls } from '../src/carWalls.js'
import assert from 'node:assert/strict'
import { absence, breakingSpeed, pose, treeFelling } from '../src/felledTrees.js'

const tile = (...wood) => new Map([[0, { wood }]])
test('thicker trees need more speed and the old ones never break', () => {
  assert.ok(breakingSpeed(5) < 3)
  assert.ok(breakingSpeed(9) > breakingSpeed(7) && breakingSpeed(12) > breakingSpeed(9))
  assert.equal(breakingSpeed(16), Infinity)
})
test('a broken tree falls, disappears and grows back when nobody is in the way', () => {
  const f = treeFelling(), tree = [50, 50, 6, 1]
  f.watch(tile(tree))
  assert.equal(f.near(51, 50, 0.93), tree)
  assert.equal(f.near(53, 50, 0.93), undefined)
  f.fell(tree, 0, 3)
  assert.ok(f.changed && !f.changed)
  assert.equal(f.near(51, 50, 0.93), undefined, 'cars drive over it')
  assert.equal([...f.shown()].length, 1)
  for (let t = 0; t < absence - 1; t += 0.1) f.tick(0.1, { x: 50, z: 52 })
  assert.equal([...f.shown()].length, 0)
  for (let t = 0; t < 10; t += 0.1) f.tick(0.1, { x: 50, z: 52 })
  assert.ok(tree.felled, 'somebody stands there')
  for (let t = 0; t < 6; t += 0.1) f.tick(0.1, { x: 90, z: 52 })
  assert.ok(!tree.felled && !f.size)
})
test('a street that loads again still misses its broken tree', () => {
  const f = treeFelling()
  f.watch(tile())
  f.fell([10, 20, 6, 1], 1, 0)
  const again = [10, 20, 6, 1]
  f.adopt([again])
  assert.ok(again.felled)
  f.tick(0.1, null)
})
test('the fall ends flat and the new tree reaches its full size', () => {
  assert.equal(pose(0).lean, 0)
  assert.ok(pose(2).lean > 1.4 && pose(2).lean < 1.6)
  assert.equal(pose(60), null)
  assert.equal(pose(80, 9).scale, 1)
})

test('What a car knocked down is not solid any more', () => {
  const contact = carWalls({ boxes: [[1000], [1000], [20], [20], [0], [0], [100]], posts: [[], [], [], []] })
  assert.ok(contact(10.6, 10, 0.93, 0))
  contact.gone = (o) => Math.hypot(o.x - 10, o.z - 10) < 0.7
  assert.equal(contact(10.6, 10, 0.93, 0), null)
})
