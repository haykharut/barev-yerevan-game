import test from 'node:test'
import assert from 'node:assert/strict'
import { rideOf } from '../src/rides.js'
import { chassis, propel } from '../src/dynamics.js'
import { crumple, girth, meetCar, meetWall, reach, weight } from '../src/crash.js'

const h = 1 / 120, way = (a) => ({ x: Math.sin(a), z: -Math.cos(a) })
// A long wall on the right. The car comes at it at some angle, with the gas on.
function scrape(degrees, speed, seconds = 1) {
  const body = chassis(), start = (degrees * Math.PI) / 180, d = way(start)
  const v = { x: d.x * speed, z: d.z * speed }, p = { x: -girth - reach * d.x - 0.02, z: 0 }
  let yaw = start, deepest = 0
  for (let i = 0; i < seconds * 120; i++) {
    yaw = propel(body, v, yaw, 0, 1, false, false, h, false, rideOf('sedan'))
    const to = way(yaw)
    for (const s of [-reach, 0, reach]) {
      const depth = p.x + v.x * h + to.x * s + girth
      if (depth <= 0) continue
      deepest = Math.max(deepest, depth)
      body.skid = Math.max(body.skid, Math.min(1, meetWall(body, v, to.x * s, to.z * s, -1, 0, depth, h) / 1.2))
    }
    p.x += v.x * h
    p.z += v.z * h
  }
  return { speed: Math.hypot(v.x, v.z), yaw: (yaw * 180) / Math.PI, deepest, along: -p.z }
}

test('A car that meets a wall at an angle slides on along it', () => {
  for (const [angle, keeps] of [[10, 0.95], [20, 0.95], [35, 0.75], [50, 0.45]])
    for (const speed of [8, 15, 25]) {
      const r = scrape(angle, speed)
      assert.ok(r.speed > speed * keeps, `${angle}° at ${speed}: ${r.speed}`)
      assert.ok(Math.abs(r.yaw) < 12, 'it turns along the wall: ' + r.yaw)
      assert.ok(r.along > speed * 0.4, `${angle}° at ${speed} went ${r.along}`)
    }
})
test('Straight into a wall it stops within the length of its nose and hardly comes back', () => {
  let before = 0
  for (const speed of [3, 8, 11, 25]) {
    const r = scrape(90, speed)
    assert.ok(r.speed < 0.5 && Math.abs(r.along) < 0.1)
    assert.ok(r.deepest >= before && r.deepest < crumple + 0.25, 'deep: ' + r.deepest)
    before = r.deepest
  }
  assert.ok(scrape(90, 3).deepest < 0.15)
})
test('Two cars share a blow by their weight, and nothing is won', () => {
  const run = (mass, off = 0) => {
    const body = chassis(), v = { x: 0, z: -12 }, other = { velocity: { x: 0, z: 0 }, yawRate: 0, mass }
    for (let i = 0, gap = 0; i < 60; i++) {
      gap += (v.z - other.velocity.z) * h
      if (gap < 0) meetCar(body, v, 1680, other, off, -2.2, off, 2.2, 0, 1, -gap, h)
    }
    return { mine: -v.z, theirs: -other.velocity.z, turned: other.yawRate, body, v, other }
  }
  const equal = run(1680), truck = run(5660), light = run(1100), bus = run(Infinity)
  for (const [r, mass] of [[equal, 1680], [truck, 5660], [light, 1100]])
    assert.ok(Math.abs(1680 * r.mine + mass * r.theirs - 1680 * 12) < 1, 'momentum stays')
  assert.ok(light.mine > equal.mine && equal.mine > truck.mine && truck.mine > bus.mine)
  assert.ok(light.theirs > equal.theirs && equal.theirs > truck.theirs)
  assert.ok(Math.abs(bus.theirs) < 1e-9 && Math.abs(equal.turned) < 1e-9)
  // Hit on one end it spins away.
  assert.ok(Math.abs(run(1680, 0.6).turned) > 0.3)
})
test('Somebody hit is felt at the wheel, at every speed, and never stops the car', () => {
  for (let v = 1; v < 40; v++) {
    assert.ok(weight(v) > v * 0.06 && weight(v) < v * 0.41)
    assert.ok(weight(v + 1) > weight(v))
  }
})
