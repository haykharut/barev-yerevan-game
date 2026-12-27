import * as T from 'three'

// Street furniture is drawn as boxes and cylinders in shared batches, without
// anything that says which of them make up one bench. Pieces that touch belong
// together. Size and weight then decide what a car does to a thing: light ones
// come apart, posts topple in one piece, heavy ones stop the car.
export const back = 75 // seconds until a thing stands again
const unseen = 38 // and nobody is this near
const cell = 4

// A piece is { x, z, low, high, w, d, cos, sin, volume, ref }: the middle, the
// height over the ground, half the width and depth, and its turn.
const corners = (p) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [
  p.x + p.cos * p.w * a - p.sin * p.d * b, p.z + p.sin * p.w * a + p.cos * p.d * b])
function apart(a, b, slack) {
  if (a.low > b.high + slack || b.low > a.high + slack) return true
  const dx = b.x - a.x, dz = b.z - a.z
  for (const [u, v] of [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]]) {
    const reach = (p) => p.w * Math.abs(p.cos * u + p.sin * v) + p.d * Math.abs(-p.sin * u + p.cos * v)
    if (Math.abs(dx * u + dz * v) > reach(a) + reach(b) + slack) return true
  }
  return false
}
// Metres from a point to the piece, and the way out of it.
export function toPiece(p, x, z) {
  const dx = x - p.x, dz = z - p.z
  const u = dx * p.cos + dz * p.sin, v = -dx * p.sin + dz * p.cos
  const a = Math.max(-p.w, Math.min(p.w, u)), b = Math.max(-p.d, Math.min(p.d, v))
  const qx = p.x + p.cos * a - p.sin * b, qz = p.z + p.sin * a + p.cos * b
  return { d: Math.hypot(x - qx, z - qz), dx: x - qx, dz: z - qz }
}

export function gather(pieces) {
  // Paving, kerbs, walls and roofs would tie the whole street together.
  // Only the arm of a traffic light over a wide road may be that long.
  const arm = (p) => p.low > 3 && Math.min(p.w, p.d) < 0.12 && p.high - p.low < 0.3 && Math.max(p.w, p.d) < 7
  const loose = pieces.filter((p) => p.high > 0.17 && (Math.max(p.w, p.d) < 2.4 || arm(p)) && p.high - p.low < 9)
  const parent = loose.map((_, i) => i)
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const grid = new Map()
  loose.forEach((p, i) => {
    const r = Math.hypot(p.w, p.d) + 0.04
    for (let u = Math.floor((p.x - r) / cell); u <= Math.floor((p.x + r) / cell); u++)
      for (let v = Math.floor((p.z - r) / cell); v <= Math.floor((p.z + r) / cell); v++) {
        const key = u * 65536 + v
        const list = grid.get(key)
        if (!list) {
          grid.set(key, [i])
          continue
        }
        for (const k of list) if (root(k) !== root(i) && !apart(loose[k], p, 0.045)) parent[root(k)] = root(i)
        list.push(i)
      }
  })
  const groups = new Map()
  loose.forEach((p, i) => {
    const r = root(i)
    if (!groups.has(r)) groups.set(r, [])
    groups.get(r).push(p)
  })
  return [...groups.values()].map(thing).filter(Boolean)
}
function thing(pieces) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, low = Infinity, high = -Infinity, volume = 0
  for (const p of pieces) {
    for (const [x, z] of corners(p)) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z))
    low = Math.min(low, p.low)
    high = Math.max(high, p.high)
    volume += p.volume
  }
  const wide = Math.hypot(x1 - x0, z1 - z0)
  // Lamps on walls and awnings don't stand on the ground. Fences and façades go on and on.
  if (low > 0.35 || high < 0.3 || wide > (high > 5 && volume < 1 ? 14 : 6.2) || pieces.length > 170) return
  // A post stands where its lowest pieces are, not in the middle of its arm.
  const foot = pieces.filter((p) => p.low < low + 0.25)
  const x = foot.reduce((n, p) => n + p.x, 0) / foot.length, z = foot.reduce((n, p) => n + p.z, 0) / foot.length
  // A tall lantern may weigh a lot and still go over. A stone cross may not.
  const slender = high > 1.9 && volume < (high > 3 ? 1.25 : 0.3)
  const kind = slender ? 'post' : volume > 0.55 || high > 1.9 ? 'heavy' : 'light'
  return { pieces, x, z, wide, high, volume, kind, reach: Math.max(...pieces.map((p) => Math.hypot(p.x - x, p.z - z) + Math.hypot(p.w, p.d))) }
}
// The speed in m/s that breaks it.
export function strength({ kind, high, volume }) {
  if (kind === 'heavy') return Infinity
  return kind === 'post' ? 2 + high * 1.1 + volume * 3 : 1.6 + volume * 7
}

const up = new T.Vector3(0, 1, 0)
const axis = new T.Vector3(), turn = new T.Quaternion(), pivot = new T.Matrix4(), shift = new T.Matrix4()
// A post turns about its foot and comes to rest on its arm or lamp.
export function toppled(out, thing, floor, dir, t, thick = 0.12) {
  const fall = Math.min(1, t / 0.95)
  const bounce = t > 0.95 ? Math.sin(Math.min(1, (t - 0.95) / 0.3) * Math.PI) * 0.045 : 0
  const lean = Math.pow(fall, 2.2) * (Math.PI / 2 - 0.02) - bounce
  const slide = 0.7 * (1 - (1 - fall) ** 2)
  axis.set(dir.z, 0, -dir.x)
  out.makeTranslation(-thing.x, -floor, -thing.z)
  out.premultiply(pivot.makeRotationAxis(axis, lean))
  return out.premultiply(shift.makeTranslation(thing.x + dir.x * slide, floor + thick * fall, thing.z + dir.z * slide))
}

// One board or leg of a thing that comes apart. It flies, tumbles, and ends flat
// on the ground with its thinnest side up.
export function flying(matrix, thing, dir, force, chance) {
  const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3()
  matrix.decompose(p, q, s)
  const size = [Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)], thin = size.indexOf(Math.min(...size))
  const push = Math.min(11, 1.2 + force * 0.42) * (0.55 + chance() * 0.7)
  const v = new T.Vector3(dir.x * push, 1.4 + chance() * Math.min(3.6, 0.8 + force * 0.17), dir.z * push)
  v.x += (p.x - thing.x) * 1.3 + (chance() - 0.5) * 2.2
  v.z += (p.z - thing.z) * 1.3 + (chance() - 0.5) * 2.2
  const lie = new T.Quaternion().setFromUnitVectors(
    new T.Vector3(thin === 0 ? 1 : 0, thin === 1 ? 1 : 0, thin === 2 ? 1 : 0), up)
  lie.premultiply(new T.Quaternion().setFromAxisAngle(up, chance() * Math.PI * 2))
  return {
    p, q, s, v, lie, half: size[thin] / 2, still: false, landed: 0,
    spin: new T.Vector3(chance() - 0.5, chance() - 0.5, chance() - 0.5).normalize(), rate: 4 + chance() * 9,
  }
}
export function fly(o, dt, floorAt) {
  if (o.still) return
  o.v.y -= 9.8 * dt
  o.p.addScaledVector(o.v, dt)
  const floor = floorAt(o.p.x, o.p.z) + o.half + 0.012
  if (o.p.y <= floor) {
    o.p.y = floor
    o.v.y = o.v.y < -2 ? -o.v.y * 0.24 : 0
    o.v.x *= Math.exp(-dt * 9)
    o.v.z *= Math.exp(-dt * 9)
    o.landed += dt
    o.q.slerp(o.lie, Math.min(1, dt * 11))
  } else if (!o.landed) o.q.premultiply(turn.setFromAxisAngle(o.spin, o.rate * dt))
  if (o.landed > 0.9) {
    o.q.copy(o.lie)
    o.still = true
  }
}
export const matrixOf = (o, out) => out.compose(o.p, o.q, o.s)

const nothing = new T.Matrix4().makeScale(0, 0, 0)
const inverse = new T.Matrix4(), world = new T.Matrix4()
// What the car asks. The city puts its own in here.
export const furniture = { current: null }

// where: { size, tile(i, j) → pieces or nothing, floor(x, z), wall(x, z, r), changed(thing, down) }
export function breakables(where) {
  const known = new Map(), down = new Set()
  let clock = 0, version = 0
  const own = {
    get size() { return down.size },
    // Changes whenever something falls or stands again.
    get version() { return version },
    // Whether the post that stood here is down.
    gone(x, z) {
      for (const q of down) if (Math.hypot(q.x - x, q.z - z) < 0.5) return true
      return false
    },
    // Finds the things of one tile the first time a car comes near.
    look(i, j) {
      const key = i * 2000 + j, source = where.tile(i, j)
      if (!source) return known.delete(key) && undefined
      const was = known.get(key)
      if (was?.source === source.key) return was
      const grid = new Map()
      const things = gather(source.pieces()).filter((q) =>
        // Anything against a wall is part of the house, and the wall already stops the car.
        !where.skip?.(q) && !where.wall(q.x, q.z, 0.3) && !q.pieces.some((p) => p.low < 1.4 && where.wall(p.x, p.z, 0.12)))
      for (const q of things) {
        // Something that can't be moved stands on it, like a bust on its plinth.
        if (q.kind !== 'heavy' && source.fixed?.(q)) q.kind = 'heavy'
        q.need = strength(q)
        q.own = where.own?.(q) ?? []
        const r = q.reach
        for (let u = Math.floor((q.x - r) / cell); u <= Math.floor((q.x + r) / cell); u++)
          for (let v = Math.floor((q.z - r) / cell); v <= Math.floor((q.z + r) / cell); v++) {
            const k = u * 65536 + v
            if (!grid.has(k)) grid.set(k, [])
            grid.get(k).push(q)
          }
      }
      const made = { source: source.key, things, grid }
      known.set(key, made)
      return made
    },
    // The thing that a small box in the walls of the streets stands for.
    owner(site, x, z) {
      if (!where.small?.(site)) return
      own.near(x, z, 1.2)
      const s = where.size
      const tile = known.get(Math.floor(x / s) * 2000 + Math.floor(z / s))
      return tile?.things.find((q) => !q.down && q.own.includes(site))
    },
    near(x, z, r) {
      let found, best = r
      const s = where.size
      const tiles = new Set([[-r, -r], [r, -r], [-r, r], [r, r]].map(([a, b]) => Math.floor((x + a) / s) * 2000 + Math.floor((z + b) / s)))
      for (const key of tiles) {
        const j = ((key % 2000) + 2000) % 2000, jj = j > 1000 ? j - 2000 : j, i = (key - jj) / 2000
        const tile = own.look(i, jj)
        if (!tile) continue
        for (const [a, b] of [[0, 0], [-r, 0], [r, 0], [0, -r], [0, r]])
          for (const q of tile.grid.get(Math.floor((x + a) / cell) * 65536 + Math.floor((z + b) / cell)) ?? []) {
            if (q.down) continue
            for (const p of q.pieces) {
              // Between the bumper and the bonnet. A car passes below a lamp's arm.
              if (p.low > 1.25 || p.high < 0.22) continue
              const hit = toPiece(p, x, z)
              if (hit.d < best) (best = hit.d), (found = { thing: q, ...hit })
            }
          }
      }
      return found
    },
    // Whether something that lay in this place is broken.
    downAt(x, z) {
      for (const q of down) if (Math.hypot(q.x - x, q.z - z) < q.reach + 0.5 && q.pieces.some((p) => toPiece(p, x, z).d < 0.35)) return true
      return false
    },
    hit(q, dir, force) {
      const floor = where.floor(q.x, q.z), l = Math.hypot(dir.x, dir.z) || 1
      q.down = { since: clock, t: 0, dir: { x: dir.x / l, z: dir.z / l }, floor, moving: true, parts: null }
      const from = q.pieces.map((p) => {
        const m = new T.Matrix4()
        p.ref.mesh.getMatrixAt(p.ref.i, m)
        return m
      })
      q.from ??= from
      if (q.kind === 'light') q.down.parts = q.pieces.map((p, k) => {
        p.ref.mesh.updateWorldMatrix(true, false)
        return flying(world.multiplyMatrices(p.ref.mesh.matrixWorld, q.from[k]), q, q.down.dir, force, Math.random)
      })
      for (const s of q.own ?? []) s.gone = true
      down.add(q)
      version++
      where.changed?.(q, true)
    },
    restore(q) {
      q.pieces.forEach((p, k) => write(p.ref, q.from[k]))
      q.down = null
      for (const s of q.own ?? []) s.gone = false
      down.delete(q)
      version++
      where.changed?.(q, false)
    },
    tick(dt, p) {
      clock += dt
      for (const q of down) {
        const h = q.down
        if (h.moving) {
          h.t += dt
          if (h.parts) {
            for (const o of h.parts) fly(o, dt, where.floor)
            h.moving = h.parts.some((o) => !o.still) && h.t < 6
          } else h.moving = h.t < 1.3
          const lean = h.parts ? null : toppled(new T.Matrix4(), q, h.floor, h.dir, h.t)
          q.pieces.forEach((piece, k) => {
            const { mesh } = piece.ref
            if (mesh.userData.glow) return write(piece.ref, nothing)
            const at = lean ? world.multiplyMatrices(lean, out.multiplyMatrices(mesh.matrixWorld, q.from[k])) : matrixOf(h.parts[k], world)
            write(piece.ref, out.multiplyMatrices(inverse.copy(mesh.matrixWorld).invert(), at))
          })
        } else if (clock - h.since > back && !(p && Math.hypot(p.x - q.x, p.z - q.z) < unseen)) own.restore(q)
      }
    },
    // A tile that is let go takes its broken things with it.
    forget(i, j) {
      const tile = known.get(i * 2000 + j)
      if (!tile) return
      for (const q of tile.things) if (q.down) own.restore(q)
      known.delete(i * 2000 + j)
    },
  }
  const out = new T.Matrix4()
  function write({ mesh, i }, matrix) {
    mesh.setMatrixAt(i, matrix)
    mesh.instanceMatrix.needsUpdate = true
  }
  return own
}

// The pieces of a batch of boxes or cylinders, optionally only those in one tile.
const at = new T.Matrix4(), place = new T.Vector3(), round = new T.Quaternion(), scale = new T.Vector3(), bounds = new T.Vector3(), mid = new T.Vector3()
export function* piecesOf(mesh, floor, wanted = null) {
  const { geometry } = mesh
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  geometry.boundingBox.getSize(bounds)
  geometry.boundingBox.getCenter(mid)
  mesh.updateWorldMatrix(true, false)
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, at)
    at.premultiply(mesh.matrixWorld)
    const e = at.elements
    if (wanted && !wanted(e[12], e[14])) continue
    at.decompose(place, round, scale)
    if (!(scale.x && scale.y && scale.z)) continue
    // Axes of the piece with their half lengths, in the world.
    const ax = [e[0], e[1], e[2]].map((n) => (n * bounds.x) / 2), ay = [e[4], e[5], e[6]].map((n) => (n * bounds.y) / 2), az = [e[8], e[9], e[10]].map((n) => (n * bounds.z) / 2)
    const c = place.copy(mid).applyMatrix4(at), tall = Math.abs(ax[1]) + Math.abs(ay[1]) + Math.abs(az[1])
    // The longest level axis gives the turn. The others count by how far they reach across it.
    const long = [ax, ay, az].sort((p, q) => Math.hypot(q[0], q[2]) - Math.hypot(p[0], p[2]))[0], l = Math.hypot(long[0], long[2]) || 1
    const cos = long[0] / l, sin = long[2] / l
    const w = [ax, ay, az].reduce((n, a) => n + Math.abs(a[0] * cos + a[2] * sin), 0), d = [ax, ay, az].reduce((n, a) => n + Math.abs(-a[0] * sin + a[2] * cos), 0)
    const y = c.y - floor(c.x, c.z)
    yield {
      x: c.x, z: c.z, low: y - tall, high: y + tall, w, d, cos, sin,
      volume: Math.abs(scale.x * bounds.x * scale.y * bounds.y * scale.z * bounds.z), ref: { mesh, i },
    }
  }
}
