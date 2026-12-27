import { sprayDuck } from './albaPlan.js'
import { khorovats, atGrill, brazier, sprayCoals } from './khorovats.js'
import { sprayNote } from './isahakyanPlan.js'
import { waterSurface } from './basin.js'
import { jet } from './jet.js'
import { onSteps } from './sites.js'
import { inCentre, streets } from './streets.js'
import { carWall } from './carWalls.js'
import * as T from 'three'
import { camera, obstacles, V, PI, clamp, damp, scene, flat, mesh, std } from './engine.js'
import { ground, tyreSurface } from './terrain.js'
import { propel, stepCount, suspension } from './dynamics.js'
import { crumple, meetCar, meetWall, weight } from './crash.js'
import { dent, mend } from './dents.js'
import { dist, delta } from './actors.js'
import { waterFX, blaster } from './waterKit.js'
import { actionSound, impact, splashSound } from './sound.js'
import { parks } from './city.js'
import { furniture } from './breakables.js'
import { breakingSpeed, felling, trunkRadius } from './felledTrees.js'
import { knockPerson, react, shoved, sparks } from './knocked.js'

const lawn = (x, z) =>
  Math.abs(x) < 6.5 && parks.some(([center, length]) => Math.abs(z - center) < length / 2)
const forward = (a) => V(Math.sin(a), 0, -Math.cos(a))
const carDir = (v) => forward(PI - v.group.rotation.y)
function surface(x, z, wheel, y) {
  tyreSurface(x, z, wheel, y)
  if (lawn(x, z)) wheel.floor = 0.082
}
const ease = (a) => {
  const u = clamp(a, 0, 1)
  return u * u * (3 - 2 * u)
}
const near = (x, z, o, r) => Math.abs(x - o.x) < o.w + r && Math.abs(z - o.z) < o.d + r
const overlapsHeight = (o, y) => y < o.top - 0.07 && y > o.y - 1.45
const radius = 0.93
// What a car knocked down is no longer in the way.
carWall.gone = (o) => felling.downAt(o.x, o.z) || !!furniture.current?.downAt(o.x, o.z)
const probes = [-1.32, 0, 1.32]

export function chaseSurface(cars, blocked, rail) {
  // Check the same solid geometry and vehicles as the player, at the
  // pedestrian's elevation. A chase never follows a jump over a railing.
  return function chaseFloor(x, z, previous) {
    const y = ground(x, z, previous)
    if (Math.abs(y - previous) > 0.32 || blocked(x, z, 0.275, y) || (y < 3.24 && rail.blocked(x, z, 0.28))) return
    for (const v of cars) {
      if (Math.abs(v.pos.x - x) > 3 || Math.abs(v.pos.z - z) > 3 || y + 1.72 < v.pos.y) continue
      if (carDeck(v, x, z, 0.245) > y + 0.27) return
    }
    return y
  }
}

export function onMap(x, z, r = 0) {
  if (inCentre(x)) return streets.contains(x, z)
  if (x > 109 - r)
    return (
      (x <= 296 - r && z > 93 + r && z < 111 - r) ||
      (x >= 130 + r && x <= 296 - r && z >= 8 + r && z <= 169 - r)
    )
  return z >= -324 + r && z <= 172 - r && x >= -109 + r && (z >= 0 || Math.abs(x) <= 24.13 - r)
}

// Project local vehicle coordinates onto the world for collision and walking.
export function carDeck(v, x, z, margin = 0) {
  const a = v.group.rotation.y,
    dx = x - v.pos.x,
    dz = z - v.pos.z
  const left = dx * Math.cos(a) - dz * Math.sin(a)
  const front = dx * Math.sin(a) + dz * Math.cos(a)
  if (v.bus) return Math.abs(left) > v.girth + margin || Math.abs(front) > v.half + margin ? -Infinity : v.pos.y + v.roof
  const end = v.half ?? (v.name === 'hatchback' ? 2.04 : 2.28)
  if (Math.abs(left) > 0.94 + margin || Math.abs(front) > end + margin) return -Infinity
  const roof = v.roof * v.obj.scale.y
  const hood = ease((front - 0.56) / 0.99)
  const rear = ease((-front - 1.08) / (v.name === 'SUV' || (v.half && v.roof > 1.52) ? 1.49 : 0.93))
  const height = roof * (1 - hood * 0.42 - rear * 0.34)
  return v.pos.y + (height - front * Math.sin(v.group.rotation.x) + left * Math.sin(v.group.rotation.z))
}

// The same three overlapping circles form the footprint on a flat road or on steps.
function closest(v, point) {
  const dir = carDir(v)
  return v.pos
    .clone()
    .addScaledVector(dir, clamp((point.x - v.pos.x) * dir.x + (point.z - v.pos.z) * dir.z, -(v.reach ?? 1.32), v.reach ?? 1.32))
}

export function interactions(people, garage, fleet, onNote, onCoals, onDuck, onSplash) {
  const cars = garage.concat(fleet.map((v) => v.car))
  const props = new Set()
  const { effect, spark, tick: tickSparks } = sparks(scene)
  const water = waterFX(scene)
  // One removable sprayer for the current car. Its swivel and nozzle
  // follow the roof when the suspension pitches or the car takes a jump.
  const mount = new T.Group()
  mount.visible = false
  scene.add(mount)
  const pump = mesh(blaster(), std(0xffffff, { vertexColors: true, roughness: 0.42 }), 0, 0, 0, true, mount)
  pump.scale.setScalar(1.22)
  mesh(new T.CylinderGeometry(0.113, 0.181, 0.287, 12), std(0x116f94), 0, -0.19, 0, true, mount)
  mesh(new T.CylinderGeometry(0.196, 0.202, 0.053, 16), std(0xffc824), 0, -0.285, 0, true, mount)
  const socket = (own) => own.group.localToWorld(V(-0.21, own.roof * own.obj.scale.y + 0.201, 0.26))
  function swivel(own, sight, enabled) {
    mount.visible = !!own && enabled
    if (!mount.visible) return null
    mount.position.copy(socket(own))
    if (sight) pump.lookAt(sight.point)
    return pump.localToWorld(V(0, 0, 0.39))
  }

  const leafBit = new T.BoxGeometry(0.13, 0.012, 0.09), barkBit = new T.BoxGeometry(0.05, 0.05, 0.22)
  const leafGreen = flat(0x55702f), barkBrown = flat(0x6b5038)
  const flash = document.getElementById('contact')
  let shake = 0,
    cooldown = 0,
    impacts = 0,
    hitTime = 0
  function crash(at, speed) {
    if (speed < 1.25 || cooldown > 0) return
    const amount = clamp(speed / 16, 0.24, 1.2)
    if (speed > 3.5) impacts++
    actionSound('crash', amount)
    spark(at, amount * 2.3)
    shake = Math.max(shake, amount * 0.127)
    cooldown = 0.15
  }
  // Bark at the foot of a broken tree and leaves out of its crown.
  function splinter(at, dir, h) {
    actionSound('crash', clamp(h * 0.04, 0.2, 0.5))
    impact()
    for (let i = 0; i < 26; i++) {
      const leaf = i > 7
      const from = at.clone().add(V((Math.random() - 0.5) * h * (leaf ? 0.3 : 0.05), leaf ? h * (0.35 + 0.4 * Math.random()) : 0.4, (Math.random() - 0.5) * h * (leaf ? 0.3 : 0.05)))
      const item = effect(leaf ? leafBit : barkBit, leaf ? leafGreen : barkBrown, from, 0.6 + Math.random() * 0.7,
        V(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(leaf ? 3 : 5).addScaledVector(dir, 2.5))
      item.rotation.set(Math.random() * 3, Math.random() * 6, 0)
    }
  }
  function knockProp(o, dir, force) {
    if (o.down) return
    o.down = { time: 0, dir: dir.clone().setY(0).normalize(), travel: clamp(force * 0.13, 0.73, 3.8) }
    props.add(o)
  }
  const transform = new T.Matrix4(),
    part = new T.Matrix4()
  function topple(dt, p) {
    for (const o of props) {
      const h = o.down,
        t = (h.time += dt)
      if (t >= 20 && (near(p.x, p.z, o, 7) || garage.some((v) => near(v.pos.x, v.pos.z, o, 3)))) {
        h.time = 19
        continue
      }
      if (t > 1.1 && t < 20) continue
      const k = ease(t / 0.45) * (1 - ease((t - 20) / 0.78))
      const { x, z } = h.dir
      const a = k * (1.49 + 0.24 * Math.sin(Math.min(t, 0.9) * 15) * (1 - Math.min(1, t)))
      const shift = h.travel * k
      const lift = o.kind === 'table' ? 1.44 : o.kind === 'bench' ? 0.43 : o.kind === 'post' ? 0.087 : 0.18
      transform.makeTranslation(-o.x, -o.y, -o.z)
      transform.premultiply(part.makeRotationAxis(V(z, 0, -x), a))
      transform.premultiply(
        part.makeTranslation(
          o.x + x * shift,
          o.y + lift * k + Math.sin(PI * Math.min(1, t / 0.46)) * 0.27,
          o.z + z * shift,
        ),
      )
      for (const { mesh, i, matrix } of o.parts) {
        mesh.setMatrixAt(i, part.multiplyMatrices(transform, matrix))
        mesh.instanceMatrix.needsUpdate = true
      }
      if (t >= 20.78) {
        o.down = null
        props.delete(o)
      }
    }
  }

  function slide(x, z, p) {
    const y = ground(x, z, p.y)
    if (
      onMap(x, z, 0.18) &&
      (!inCentre(x) || !streets.contact(x, z, 0.2, y)) &&
      Math.abs(y - ground(p.x, p.z, p.y)) < 0.55 &&
      !obstacles.some((o) => !o.down && near(x, z, o, 0.19) && overlapsHeight(o, y))
    )
      return y
  }
  // Another car pushed it. It keeps what it got until it stands still again.
  function shove(car, { velocity, yawRate }) {
    if (!car.hit) {
      const line = fleet.find((entry) => entry.car === car)
      // A struck driver stops where the body settles. Pulling it immediately
      // back to the lane can drag it straight through the player's vehicle.
      if (line?.central) {
        line.stopped = true
        line.rolling = 0
      }
      car.hit = { time: 0, yaw: car.group.rotation.y, line, v: velocity, spin: 0 }
    }
    car.hit.time = 0
    car.hit.spin = clamp(-yawRate, -5, 5)
  }
  function coast(car, dt) {
    const { hit: h, pos: p } = car
    h.time += dt
    const x = p.x + h.v.x * dt,
      z = p.z + h.v.z * dt
    const dir = carDir(car)
    const danger = probes.some((s) => {
      const X = x + dir.x * s,
        Z = z + dir.z * s
      return (
        !onMap(X, Z, 0.9) ||
        (inCentre(X) && (streets.contact(X, Z, 0.9, p.y) || carWall(X, Z, 0.9, p.y))) ||
        obstacles.some((o) => !o.down && near(X, Z, o, 0.86) && overlapsHeight(o, ground(X, Z, p.y)))
      )
    })
    if (!danger) {
      p.x = x
      p.z = z
      car.group.rotation.y += h.spin * dt
    } else h.v.multiplyScalar(-0.18)
    // Tyres roll on easily and slide sideways badly.
    const ahead = h.v.dot(dir), aside = h.v.clone().addScaledVector(dir, -ahead)
    h.v.copy(dir).multiplyScalar(ahead * Math.exp(-dt * 1.7)).addScaledVector(aside, Math.exp(-dt * 3.6))
    h.spin *= Math.exp(-dt * 2.7)
    car.update(dt, h.v.length(), 0, true)
    const steps = stepCount(dt)
    for (let i = 0; i < steps; i++) suspension(car, PI - car.group.rotation.y, h.v, dt / steps, surface)
    if (h.line && h.time > 0.63)
      car.group.rotation.y += delta(car.group.rotation.y, h.yaw) * Math.min(1, dt * 4)
    if (h.time > 1.55 && car.body.load > 0.2 && Math.abs(car.body.vertical) < 0.3) {
      if (h.line) car.group.rotation.y = h.yaw
      car.hit = null
    }
  }

  // Resolve the nearest contact along the ray, including scenery between the player and an actor.
  function trace(origin, dir, range, own, ignoreBody) {
    let best = inCentre(origin.x) ? streets.rayDistance(origin, dir, range) : range,
      victim = null,
      vehicle = null,
      obstacle = null
    const ray = new T.Ray(origin, dir),
      box = new T.Box3(),
      point = V()
    function check(center, w, h, d) {
      box.min.set(center.x - w, center.y - h, center.z - d)
      box.max.set(center.x + w, center.y + h, center.z + d)
      if (!ray.intersectBox(box, point)) return false
      const distance = point.distanceTo(origin)
      if (distance >= best) return false
      best = distance
      return true
    }
    for (const actor of people) {
      if (actor.inactive || actor.body === ignoreBody) continue
      const p = actor.body.pos
      const r = dist(origin, p)
      if (r > range + 1) continue
      const pad = 0.07
      const down = actor.hit && actor.hit.force > 6 && actor.hit.time > 0.32 && actor.hit.time < 2
      if (
        check(p.clone().add(V(0, down ? 0.33 : 0.95, 0)), 0.33 + pad, (down ? 0.32 : 0.94) + pad, 0.33 + pad)
      )
        victim = actor
    }
    for (const v of cars) {
      if (v === own || dist(origin, v.pos) > range + 3) continue
      const a = carDir(v)
      for (const s of probes) {
        if (
          check(
            v.pos
              .clone()
              .addScaledVector(a, s)
              .add(V(0, v.roof * v.obj.scale.y * 0.5, 0)),
            0.97,
            v.roof * v.obj.scale.y * 0.5,
            0.97,
          )
        ) {
          vehicle = v
          victim = null
        }
      }
    }
    for (const o of obstacles) {
      if (o.down || !near(origin.x, origin.z, o, best + 0.1)) continue
      const pad = 0.035
      if (check(V(o.x, (o.y + o.top) / 2, o.z), o.w + pad, (o.top - o.y) / 2 + pad, o.d + pad)) {
        obstacle = o
        vehicle = victim = null
      }
    }
    for (let d = 0.24; d < best; d += 0.29) {
      ray.at(d, point)
      const waterLine = point.y < 0.38 ? waterSurface(point.x, point.z) : null
      if (point.y < (waterLine ?? ground(point.x, point.z, point.y) + 0.05)) {
        best = d
        obstacle = vehicle = victim = null
        break
      }
    }
    // The grill remains a surface after the challenge. Only the flare
    // state consumes the hit for scoring.
    const coals = sprayCoals(origin, dir, best)
    if (coals != null) return { point: ray.at(coals, V()), coals: true, hit: true }
    const duck = sprayDuck(origin, dir, best)
    if (duck) return { point: ray.at(duck.t, V()), duck, hit: true }
    const note = sprayNote(origin, dir, best)
    if (note) return { point: ray.at(note.t, V()), note, hit: true }
    return { point: ray.at(best, V()), victim, vehicle, obstacle, hit: best < range }
  }
  function confirm(point, center = false) {
    ;((impacts = 0), (hitTime = 0.14))
    flash.hidden = false
    const screen = center ? V() : point.clone().project(camera)
    flash.style.left = (screen.x + 1) * 50 + '%'
    flash.style.top = (1 - screen.y) * 50 + '%'
  }
  const caster = new T.Raycaster()
  const center = new T.Vector2()
  // Pick what is under the reticle, then check the path from the avatar.
  // A wall between the character and camera target must still stop the spray.
  function sight(p, own, mouse, assist, targets) {
    caster.setFromCamera(mouse || center, camera)
    const ray = caster.ray
    const from = own ? socket(own) : p.clone().add(V(0, 1.42, 0))
    if (targets) {
      let best = Infinity,
        target = null
      for (const m of targets) {
        if (!m.visible) continue
        const diff = m.position.clone().sub(ray.origin)
        const along = diff.dot(ray.direction)
        if (along <= 0) continue
        const gap = ray.distanceToPoint(m.position)
        if (gap > (assist ? Math.max(0.55, along * 0.36) : 0.5)) continue
        const score = assist ? gap / along : along
        if (score < best) {
          best = score
          target = m
        }
      }
      const point = target ? target.position.clone() : ray.at(16, V())
      return { point, target, hit: !!target, dir: point.clone().sub(from).normalize() }
    }
    let pick = trace(ray.origin, ray.direction, 26, own)
    if (assist && !own && khorovats.phase === 'flare' && atGrill(p)) {
      pick = { point: V(brazier.x, brazier.y, brazier.z), coals: true }
    }
    if (assist && !pick.duck && !pick.coals && !pick.note && !pick.victim && !pick.vehicle) {
      let score = 0.145
      for (const actor of people) {
        if (actor.inactive) continue
        const spot = actor.body.pos.clone().add(V(0, 1, 0))
        const diff = spot.clone().sub(from)
        const d = diff.length()
        const offset = ray.distanceToPoint(spot) / (d + 3)
        if (d > 18 || d < 0.3 || diff.dot(ray.direction) < 0.1 || offset >= score) continue
        const clear = trace(from, diff.normalize(), d + 0.2, own)
        if (clear.victim !== actor) continue
        score = offset
        pick = { point: spot }
      }
    }
    const dir = pick.point.clone().sub(from)
    const length = dir.length()
    if (length < 0.05 || dir.dot(ray.direction) < 0) dir.copy(ray.direction)
    dir.normalize()
    const contact = trace(from, dir, Math.min(18, length + 0.24), own)
    contact.dir = dir
    contact.blocked =
      (contact.hit || !!pick.victim || !!pick.vehicle) &&
      !contact.duck &&
      !contact.coals &&
      !contact.note &&
      !contact.vehicle &&
      !contact.victim &&
      from.distanceTo(contact.point) < length - 0.6
    return contact
  }

  // A water jet never enters the car or pedestrian collision solver.
  function spray(result, p, own, tip, precise) {
    const { point, victim, vehicle, obstacle, hit, target } = result
    const start = tip
    const distance = start.distanceTo(point)
    const { duration, high } = jet(distance)
    splashSound('jet', 0)
    water.arc(
      start,
      point,
      0.84,
      duration,
      high,
      0,
      () => {
        if (!hit || p.distanceTo(point) > 35) return false
        splashSound('splash', victim || target ? 0.36 : 0.17)
        if (result.note) onNote?.(result.note.i)
        if (result.coals) onCoals?.()
        if (result.duck) onDuck?.(result.duck.i)
        if (result.duck || result.coals || result.note || victim || vehicle || obstacle?.parts || target)
          confirm(point, precise)
        if (victim && !victim.hit && !victim.inactive && !victim.chase && !victim.wet && dist(victim.body.pos, point) < 1.5) {
          onSplash(victim, p, !!own)
        }
      },
      p,
    )
  }

  function returnSplash(body, p) {
    if (!body.canLift || !body.group.visible || dist(body.pos, p) > 8) return
    const hand = body.bones.LowerArm_R.localToWorld(V(0, -0.31, 0.02))
    const reply = p.clone().add(V(0, 1.1, 0))
    const dir = reply.clone().sub(hand).normalize()
    const path = trace(hand, dir, hand.distanceTo(reply), null, body)
    const end = path.hit ? path.point : reply
    water.arc(hand, end, 0.76, 0.38, 0.68, 0, () => {
      if (dist(end, p) < 1.24 && Math.abs(end.y - p.y) < 2.1) splashSound('splash', 0.47)
    })
  }

  // A car that came down from a jump among steps or posts would be held from all sides.
  // It is free until it is off them.
  function landedAmong(car, before, pitch) {
    const b = car.body,
      p = car.pos
    const some = (test) => probes.some((s) => test(p.x + before.x * s, p.z + before.z * s, radius, p.y - pitch * s))
    if (b.hang > 0.2) b.jumped = true
    if (b.hang) return false
    if (b.jumped) b.among = some(carWall.standsIn)
    else if (b.among) b.among = some(carWall)
    b.jumped = false
    return b.among
  }
  // Whoever stands in front of a car at this place falls.
  function knockDown(car, s, X, Y, Z, motion, force, velocity) {
    const at = V(X, Y + 0.59, Z)
    for (const actor of people) {
      if (actor.inactive) continue
      const q = actor.body.pos
      if (
        force < 0.38 ||
        actor.hit?.time < 0.88 ||
        q.y - Y > 1.56 ||
        Y - q.y > 1.48 ||
        dist(at, q) > 1.25
      )
        continue
      impacts++
      knockPerson(actor, shoved(X, Z, q, motion), force, bumper(car, velocity))
      impact()
      // A person weighs something: the nose dips, the car slows down and pulls to that side.
      // A light car feels it more.
      const lost = weight(force) * clamp(1680 / car.mass, 0.4, 1.35), b = car.body, way = carDir(car)
      const aside = clamp((q.x - X) * -way.z + (q.z - Z) * way.x, -0.9, 0.9)
      velocity.multiplyScalar(1 - lost / Math.max(force, 0.1))
      b.pitchRate += Math.sign(s || 1) * clamp(lost * 0.4, 0, 0.7)
      b.rollRate -= aside * lost * 0.3
      b.yawRate += aside * lost * 0.12
      shake = Math.max(shake, clamp(0.03 + lost * 0.035, 0, 0.1))
      if (force > 5) {
        actionSound('crash', clamp(force / 60, 0.1, 0.32))
        const [ahead, side] = local(car, q.x, q.z)
        if (Math.abs(ahead) > 1.5) dent(car, { x: 0, z: Math.sign(ahead), at: side, wide: 0.42, y: 0.72, deep: clamp((force - 4) * 0.008, 0.02, 0.12) })
      }
    }
  }

  // Metres ahead of the middle of a car and to its left, for a point in the world.
  const local = (v, x, z) => {
    const a = v.group.rotation.y, X = x - v.pos.x, Z = z - v.pos.z
    return [X * Math.sin(a) + Z * Math.cos(a), X * Math.cos(a) - Z * Math.sin(a)]
  }
  // The car as somebody who was just hit by it feels it.
  function bumper(v, velocity) {
    const half = v.half ?? 2.24, wide = v.girth ? 1.25 : 0.88
    return (q, r) => {
      if (Math.abs(q.x - v.pos.x) > half + 1 || Math.abs(q.z - v.pos.z) > half + 1) return null
      const [ahead, side] = local(v, q.x, q.z)
      const nose = half - v.body.crushed[0] + r - ahead, tail = half - v.body.crushed[1] + r + ahead, flank = wide + r - Math.abs(side)
      if (nose <= 0 || tail <= 0 || flank <= 0) return null
      const up = carDeck(v, q.x, q.z, r) + r - q.y
      if (!(up > 0)) return null
      const a = v.group.rotation.y, sin = Math.sin(a), cos = Math.cos(a), left = side < 0 ? -1 : 1
      const least = Math.min(nose, tail, flank)
      const [x, z] = least === flank ? [cos * left * flank, -sin * left * flank]
        : least === nose ? [sin * nose, cos * nose] : [-sin * tail, -cos * tail]
      return { x, z, up, vx: velocity.x, vz: velocity.z, sx: cos * left, sz: -sin * left }
    }
  }
  // The metal keeps what it took. (nx, nz) points out of the thing, which now stands
  // `far` metres from the middle of the car on that side.
  function crush(v, nx, nz, x, z, far, narrow) {
    const a = v.group.rotation.y
    const X = -(nx * Math.cos(a) - nz * Math.sin(a)), Z = -(nx * Math.sin(a) + nz * Math.cos(a))
    const [ahead, side] = local(v, x, z)
    const lost = dent(v, { x: X, z: Z, far: far + 0.05, at: side * Z - ahead * X, wide: narrow })
    // A shorter nose meets the next wall later.
    const end = Z > 0.7 ? 0 : Z < -0.7 ? 1 : -1
    if (lost && end >= 0) v.body.crushed[end] = clamp((v.half ?? 2.24) - far, v.body.crushed[end], crumple)
  }
  // One entry for each circle of the car in this frame: the deepest it was in something.
  const marks = [null, null, null]
  const note = (i, depth, nx, nz, x, z, far, narrow, other) => {
    if (depth > 0.07 && !(marks[i]?.depth >= depth)) marks[i] = { depth, nx, nz, x, z, far, narrow, other }
  }
  const partner = { velocity: null, yawRate: 0, mass: 0 }

  function drive(car, dt, velocity, yaw, steer, throttle, boost, drift) {
    const p = car.pos,
      b = car.body
    const steps = stepCount(dt),
      h = dt / steps
    let landing = 0,
      flight = 0
    marks.fill(null)
    for (let n = 0; n < steps; n++) {
      const before = forward(yaw)
      const a = propel(b, velocity, yaw, steer, throttle, boost, drift, h, car.name === 'electric GT', car.ride)
      const dir = forward(a)
      const motion = velocity.clone().normalize(),
        force = velocity.length()
      const pitch = Math.sin(car.group.rotation.x)
      const free = landedAmong(car, before, pitch)
      let shut = false, hardest = 0, spot = null
      for (const [i, whole] of probes.entries()) {
        // A crushed nose or tail is shorter.
        const s = i === 1 ? 0 : whole - Math.sign(whole) * b.crushed[i ? 0 : 1]
        const x = p.x + velocity.x * h,
          z = p.z + velocity.z * h
        const X = x + dir.x * s,
          Z = z + dir.z * s
        const Y = p.y - pitch * s
        const ox = p.x + before.x * s,
          oz = p.z + before.z * s
        const at = V(X, Y + 0.59, Z)
        const held = b.press[i] > 0
        let deepest = 0
        const meet = (wx, wz, narrow) => {
          const far = Math.hypot(wx, wz)
          // Right in the middle of something there is no way out to push to.
          if (far < 1e-6 || far >= radius) return
          const nx = wx / far, nz = wz / far, depth = radius - far
          // What a car already stands in lets it go, only not deeper.
          if (!held && depth > crumple && nx * (X - ox) + nz * (Z - oz) >= 0) return
          const closing = held ? 0 : -(velocity.x * nx + velocity.z * nz)
          const taken = meetWall(b, velocity, dir.x * s, dir.z * s, nx, nz, depth, h)
          deepest = Math.max(deepest, depth)
          if (taken > 0) {
            if (closing > hardest) (hardest = closing), (spot = V(X - nx * far, Y + 0.59, Z - nz * far))
            b.skid = Math.max(b.skid, Math.min(1, taken / 1.2))
            b.pitchRate += clamp(taken * 0.05, 0, 0.3) * Math.sign(s) * Math.abs(nx * dir.x + nz * dir.z)
            b.rollRate += clamp(taken * 0.1, 0, 0.4) * (nx * -dir.z + nz * dir.x)
            note(i, depth, nx, nz, X - nx * far, Z - nz * far, -(nx * dir.x + nz * dir.z) * s + far, narrow)
          }
          if (depth > crumple) {
            p.x += nx * (depth - crumple)
            p.z += nz * (depth - crumple)
          }
        }
        if (!onMap(X, Z, radius)) {
          // The end of the map does not give way.
          const normal = V(
            !onMap(X, oz, radius) ? Math.sign(ox - X) : 0,
            0,
            !onMap(ox, Z, radius) ? Math.sign(oz - Z) : 0,
          ).normalize()
          if (!normal.lengthSq()) normal.copy(motion).negate()
          const closing = Math.max(0, -velocity.dot(normal))
          crash(at.clone().addScaledVector(normal, -0.8), closing)
          velocity.addScaledVector(normal, closing)
          shut ||= (X - ox) * normal.x + (Z - oz) * normal.z < 0
        }
        if (inCentre(X)) {
          const smash = (thing, force) => {
            furniture.current.hit(thing, motion, force)
            crash(V(thing.x, Y + 0.45, thing.z), clamp(force * 0.35, 1.3, 9))
            velocity.multiplyScalar(1 - 0.03 - (thing.kind === 'post' ? 0.22 : 0.12) * (thing.need / force))
          }
          const wall = streets.contact(X, Z, radius, Y)
          // What gives way leaves its mark on the car, the rest stops it like a wall.
          const broke = (dx, dz, need, narrow) => {
            const far = Math.hypot(dx, dz) || 1, nx = dx / far, nz = dz / far, depth = 0.08 + 0.2 * Math.min(1, need / force)
            note(i, depth, nx, nz, X - nx * radius, Z - nz * radius, -(nx * dir.x + nz * dir.z) * s + radius - depth, narrow)
          }
          if (wall) {
            const thing = wall.site && furniture.current?.owner(wall.site, X, Z)
            if (thing && force > thing.need && wall.x * (X - ox) + wall.z * (Z - oz) < 0) {
              smash(thing, force)
              broke(wall.x, wall.z, thing.need, thing.kind === 'post' ? 0.45 : 0.8)
            } else meet(wall.x, wall.z)
          }
          const tree = felling.near(X, Z, radius + 0.15)
          let firm = null
          if (tree && Math.abs(Y - ground(tree[0], tree[1], Y)) < 1.4) {
            const dx = X - tree[0], dz = Z - tree[1], need = breakingSpeed(tree[2])
            if (force > need && dx * (X - ox) + dz * (Z - oz) < 0) {
              felling.fell(tree, motion.x, motion.z)
              splinter(V(tree[0], Y, tree[1]), motion, tree[2])
              shake = Math.max(shake, 0.03 + tree[2] * 0.006)
              velocity.multiplyScalar(1 - 0.05 - 0.3 * (need / force))
              broke(dx, dz, need, 0.45)
            } else {
              const far = Math.hypot(dx, dz) || 1, left = Math.max(0.01, far - trunkRadius(tree[2])) / far
              firm = [dx * left, dz * left, 0.45]
            }
          }
          const met = furniture.current?.near(X, Z, radius + 0.15)
          if (met && Math.abs(Y - ground(met.thing.x, met.thing.z, Y)) < 1.2) {
            const { thing, dx, dz, d } = met
            if (force > thing.need && (d < 0.01 || dx * (X - ox) + dz * (Z - oz) < 0)) {
              smash(thing, force)
              if (d >= 0.01) broke(dx, dz, thing.need, thing.kind === 'post' ? 0.45 : 0.8)
            } else if (d >= 0.01) firm ??= [dx, dz, thing.kind === 'post' ? 0.45 : 0]
          }
          // While it is pressed into something, that thing stays solid however deep it is in it.
          const thing = !free && (held ? carWall(X, Z, radius, Y) : carWall(X, Z, radius, Y, ox, oz))
          if (thing) meet(thing.x, thing.z, thing.thin)
          else if (firm && !free) meet(...firm)
        } else
          for (const o of obstacles) {
            if (o.down || !near(X, Z, o, radius) || !overlapsHeight(o, Y)) continue
            if (o.ledge && (Z >= oz || Y >= o.top - 0.45)) continue
            if (o.rail && Y > ground(o.x, Z) + 0.99) continue
            const dx = X - clamp(X, o.x - o.w, o.x + o.w),
              dz = Z - clamp(Z, o.z - o.d, o.z + o.d)
            if (Math.hypot(dx, dz) >= radius) continue
            if (o.parts && force > 0.38) {
              knockProp(o, motion, force)
              crash(V(o.x, o.y + 0.43, o.z), Math.max(force * 0.56, 2))
              velocity.multiplyScalar(0.985)
            } else meet(dx, dz, o.w < 0.35 && o.d < 0.35 ? 0.45 : 0)
          }
        knockDown(car, s, X, Y, Z, motion, force, velocity)
        for (const v of cars) {
          if (v === car || dist(v.pos, at) > 3.32 + (v.reach ?? 1.32) - 1.32 || Math.abs(Y - v.pos.y) > 1.65) continue
          const contact = closest(v, at),
            far = dist(at, contact), both = (v.girth ?? 0.93) + radius
          if (far >= both || far < 1e-6) continue
          const nx = (at.x - contact.x) / far, nz = (at.z - contact.z) / far, depth = both - far
          // Where it is pressed already, the way out is free.
          const incoming = fleet.find((entry) => entry.car === v)
          partner.velocity = v.hit?.v ?? (incoming ? carDir(v).multiplyScalar(incoming.rolling ?? incoming.speed) : V())
          partner.yawRate = -(v.hit?.spin ?? 0)
          // A bus hardly notices.
          partner.mass = v.bus ? Infinity : v.mass
          const cx = X - nx * radius, cz = Z - nz * radius
          const closing = held ? 0 : (partner.velocity.x - velocity.x) * nx + (partner.velocity.z - velocity.z) * nz
          const taken = meetCar(b, velocity, car.mass, partner, cx - x, cz - z, cx - v.pos.x, cz - v.pos.z, nx, nz, depth, h)
          deepest = Math.max(deepest, depth)
          if (depth > crumple) {
            p.x += nx * (depth - crumple)
            p.z += nz * (depth - crumple)
          }
          if (!taken) continue
          if (!v.bus) shove(v, partner)
          if (closing > hardest) (hardest = closing), (spot = V(cx, Y + 0.59, cz))
          b.skid = Math.max(b.skid, Math.min(1, taken / 1.5))
          b.pitchRate += clamp(taken * 0.05, 0, 0.3) * Math.sign(s) * Math.abs(nx * dir.x + nz * dir.z)
          // The two share the damage.
          note(i, depth / 2, nx, nz, cx, cz, -(nx * dir.x + nz * dir.z) * s + radius - depth / 2, 0.8, v)
        }
        b.press[i] = deepest
      }
      if (hardest > 0) crash(spot, hardest)
      if (!shut) {
        p.x += velocity.x * h
        p.z += velocity.z * h
        yaw = a
      }
      const airborne = b.hang
      const hit = suspension(car, yaw, velocity, h, surface)
      if (hit > 2.45 && hit > landing) {
        landing = hit
        flight = Math.max(flight, airborne)
        crash(p.clone().add(V(0, 0.14, 0)), hit * 1.16)
        velocity.multiplyScalar(1 - clamp((hit - 2.45) * 0.015, 0, 0.36))
      }
    }
    car.group.rotation.y = PI - yaw
    for (const m of marks) {
      if (!m) continue
      crush(car, m.nx, m.nz, m.x, m.z, m.far, m.narrow)
      if (m.other && !m.other.bus) {
        const [ahead, side] = local(m.other, m.x, m.z), a = m.other.group.rotation.y
        const X = m.nx * Math.cos(a) - m.nz * Math.sin(a), Z = m.nx * Math.sin(a) + m.nz * Math.cos(a)
        crush(m.other, -m.nx, -m.nz, m.x, m.z, ahead * Z + side * X - m.depth, 0.8)
      }
    }
    return { speed: velocity.x * Math.sin(yaw) - velocity.z * Math.cos(yaw), yaw, landing, flight }
  }
  function update(dt, p) {
    cooldown -= dt
    shake = damp(shake, 0, 12, dt)
    if (hitTime > 0 && (hitTime -= dt) <= 0) flash.hidden = true
    water.tick(dt)
    for (const actor of people) {
      if (actor.hit) react(actor, dt, slide, ground)
      if (actor.wet) actor.wet = Math.max(0, actor.wet - dt)
    }
    for (const v of cars) {
      if (v.hit) coast(v, dt)
      // Traffic comes back repaired, once it is out of sight.
      if (v.dents && !garage.includes(v) && dist(v.pos, p) > 120) mend(v)
    }
    topple(dt, p)
    tickSparks(dt)
  }
  function jolt() {
    if (shake > 0.002) {
      camera.position.x += shake * (Math.random() - 0.5) * 2
      camera.position.y += shake * (Math.random() - 0.5) * 1.4
      camera.updateMatrixWorld()
    }
  }
  const leaf = new T.BoxGeometry(0.12, 0.023, 0.077)
  const grass = flat(0x8ba541),
    dirt = flat(0x8e6c43)
  const tracks = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    flat(0x261d19, { transparent: true, opacity: 0.29, depthWrite: false }),
    240,
  )
  const mark = new T.Object3D()
  tracks.frustumCulled = false
  tracks.count = 0
  let slot = 0,
    dustTime = 0
  scene.add(tracks)
  function tyres(car, velocity, drift, dt) {
    const speed = velocity.length(), slide = drift ? 1 : car.body.slide || 0
    const p = car.pos
    if ((!inCentre(p.x) && p.z < 1.8) || onSteps(p.x, p.z) || car.body.load < 0.05 || Math.abs(speed) < 3)
      return
    dustTime -= dt
    const dir = carDir(car)
    for (const side of [-1, 1]) {
      const x = p.x - dir.x * 1.41 + dir.z * 0.78 * side,
        z = p.z - dir.z * 1.41 - dir.x * 0.78 * side
      if (lawn(x, z)) {
        if (dustTime > 0) continue
        const v = V(Math.random() - 0.5, 1.9 + Math.random(), Math.random() - 0.5).addScaledVector(
          dir,
          -speed * 0.16,
        )
        const bit = effect(leaf, Math.random() > 0.42 ? grass : dirt, V(x, 0.17, z), 0.34, v)
        bit.rotation.set(Math.random(), Math.random() * 3, Math.random())
      } else if (slide > 0.2) {
        mark.position.set(x, 0.021, z)
        // Along the way the tyre went, not the way the car points.
        mark.rotation.set(-PI / 2, Math.atan2(velocity.x, velocity.z), 0, 'YXZ')
        mark.scale.set(0.09 + 0.072 * slide, Math.abs(speed) * dt + 0.08, 1)
        mark.updateMatrix()
        tracks.setMatrixAt(slot, mark.matrix)
        slot = (slot + 1) % tracks.instanceMatrix.count
        tracks.count = Math.min(tracks.count + 1, tracks.instanceMatrix.count)
        tracks.instanceMatrix.needsUpdate = true
      }
    }
    if (dustTime <= 0) dustTime = 0.055
  }
  return {
    cars,
    drive,
    mend,
    sight,
    swivel,
    spray,
    returnSplash,
    update,
    jolt,
    tyres,
    get impacts() {
      return impacts
    },
  }
}
