import test from 'node:test'
import assert from 'node:assert/strict'
import { birdsong, busy, loud, passing, place, roar } from '../src/citySoundPlan.js'
import { treesNear } from '../src/cityEars.js'
import { waters } from '../src/waterPlaces.js'

test('a sound is on its own side and louder when near', () => {
  const me = { x: 0, y: 0, z: 0 }, ahead = { x: 0, z: 1 }
  // Facing +z in this world, the right hand points to -x.
  assert.ok(place(me, ahead, { x: -6, z: 1 }).pan > 0.5 && place(me, ahead, { x: 6, z: 1 }).pan < -0.5)
  assert.ok(loud(4, 9) > loud(30, 9) * 3)
})
test('a passing car is foreseen, a parked one is not', () => {
  const me = { x: 0, z: 0 }
  assert.deepEqual(passing(me, { x: -30, z: 5 }, 10, 0), { t: 3, d: 5 })
  assert.ok(passing(me, { x: 30, z: 5 }, 10, 0).t < 0)
  assert.equal(passing(me, { x: -30, z: 5 }, 0, 0), null)
})
test('the hours, the season and the streets are heard', () => {
  assert.ok(busy(18) > busy(4) * 3)
  assert.equal(birdsong(1, false), 0)
  assert.ok(birdsong(6, false) > birdsong(13, false) && birdsong(9, true) < birdsong(9, false))
  assert.ok(roar([{ d: 5, w: 14 }]) > roar([{ d: 80, w: 14 }]) * 3)
})
test('trees and water are looked up around the player', () => {
  const tiles = new Map([[-42 * 2000 + 19, { wood: [[-5990, 2760, 9, 0], [-5910, 2760, 9, 0]] }]])
  assert.equal(treesNear(tiles, { x: -5985, z: 2770 }).length, 1)
  assert.equal(treesNear(null, { x: 0, z: 0 }).length, 0)
  assert.ok(waters.length > 30 && waters.every((q) => Number.isFinite(q.x + q.z)))
})
