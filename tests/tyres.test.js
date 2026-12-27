import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chassis, propel } from '../src/dynamics.js'
import { lock } from '../src/tyres.js'

const h = 1 / 120
// control(t) gives [steer, throttle, handbrake, boost].
function ride(speed, time, control, gt = false, tall = 1) {
  const b = chassis(tall), v = { x: 0, z: -speed }
  const log = []
  let yaw = 0
  for (let i = 0; i < time / h; i++) {
    const [steer, throttle = 0, handbrake = false, boost = false] = control(i * h)
    yaw = propel(b, v, yaw, steer, throttle, boost, handbrake, h, gt, true)
    const ahead = v.x * Math.sin(yaw) - v.z * Math.cos(yaw), right = v.x * Math.cos(yaw) + v.z * Math.sin(yaw)
    log.push({ yaw, turn: b.yawRate, speed: Math.hypot(v.x, v.z), slip: Math.atan2(-right, ahead), slide: b.slide })
  }
  return (t) => log[Math.min(log.length - 1, Math.round(t / h))]
}

test('The faster the car, the wider the turn, and full lock never spins it', () => {
  let last = 0
  for (const speed of [8, 14, 20, 26]) {
    const now = ride(speed, 3, () => [1, 0.5])(2), radius = now.speed / now.turn
    assert.ok(radius > last, `${speed}: ${radius}`)
    assert.ok(Math.abs(now.slip) < 0.2, `${speed}: ${now.slip}`)
    last = radius
  }
  assert.ok(lock(3) > 0.56 && lock(26) < 0.25)
})

test('The handbrake throws the tail out and it comes back by itself, not at once', () => {
  for (const gt of [false, true]) for (const speed of [13, 20]) for (const way of [1, -1]) {
    const at = ride(speed, 4, (t) => [t < 0.9 ? way : 0, 1, t < 0.7], gt)
    assert.ok(at(0.8).slip * way > 0.3, `${speed}: ${at(0.8).slip}`)
    assert.ok(at(0.8).slide > 0.5)
    assert.ok(at(1).slip * way > 0.1)
    assert.ok(Math.abs(at(3.5).slip) < 0.03 && Math.abs(at(3.5).turn) < 0.05)
    assert.ok(Math.abs(at(3.5).yaw) < 2.8)
  }
})

test('Straight driving stays straight, and left is the mirror of right', () => {
  const at = ride(24, 3, () => [0, 1])
  assert.equal(Math.abs(at(3).yaw), 0)
  for (const control of [(t) => [1, 1, t < 0.5], () => [1, -0.6], () => [1, 1, false, true]]) {
    const right = ride(20, 3, control)(2.5), left = ride(20, 3, (t) => { const c = control(t); return [-c[0], ...c.slice(1)] })(2.5)
    assert.ok(Math.abs(right.yaw + left.yaw) < 1e-9)
  }
})

test('Zigzag at speed does not end in a spin, in a tall car either', () => {
  for (const tall of [1, 1.6]) for (const gt of [false, true]) {
    const at = ride(26, 5, (t) => [t < 3 ? (Math.floor(t / 0.5) % 2 ? -1 : 1) : 0, 0.8], gt, tall)
    for (let t = 0; t < 5; t += 0.05) assert.ok(Math.abs(at(t).slip) < 0.5, `${t}: ${at(t).slip}`)
    assert.ok(Math.abs(at(4.8).turn) < 0.03)
  }
})
