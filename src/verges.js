import { size, insidePolygon } from './streets.js'

// Grass between the kerb and the walk, with the street trees inside it.
// The paving in front of the houses is 7 m deep and the walk by the kerb 2.3 m.
// On a wide pavement a ribbon of lawn is left between the two, with the trees
// just outside. There the grass goes to the kerb and the ribbon is paved.
const kerb = 0.6, walk = 2.3, forecourt = 7, grass = 3.2
// More lawn than this is a real garden, and the walk by the kerb is the only one.
const ribbon = 5
const step = 1, shortest = 5

const away = (p, a, b) => {
  const u = b.x - a.x, v = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * u + (p.z - a.z) * v) / (u * u + v * v || 1)))
  return Math.hypot(p.x - a.x - u * t, p.z - a.z - v * t)
}
// nx, nz point from the kerb to the houses. x, z is on the kerb.
const at = (x, z, nx, nz, d) => ({ x: x + nx * d, z: z + nz * d })
function isWide(streets, x, z, nx, nz) {
  const lawn = at(x, z, nx, nz, walk + 0.2), far = at(x, z, nx, nz, walk + ribbon)
  if (streets.contact(lawn.x, lawn.z, forecourt) || !streets.contact(far.x, far.z, forecourt)) return false
  // Parks and squares have their own lawns and walks.
  return [walk + 0.2, 4, 5.7, walk + ribbon + 0.4].every((d) => {
    const p = at(x, z, nx, nz, d)
    return !streets.features(Math.floor(p.x / size), Math.floor(p.z / size))
      .some((f) => (f.type === 'surface' || f.type === 'park') && insidePolygon(f.pts, p.x, p.z))
  })
}
function isOpen(streets, road, x, z, nx, nz) {
  const middle = at(x, z, nx, nz, 1.4)
  for (const e of streets.near(middle.x, middle.z)) {
    // The next piece of the same street carries on in the same line.
    const same = e.street.en === road.en && Math.abs(e.nx * nx + e.nz * nz) < 0.3
    if (away(middle, e.a, e.b) < e.street.w / 2 + (same ? 1.2 : 3.2)) return false
  }
  const i = Math.floor(middle.x / size), j = Math.floor(middle.z / size)
  for (const c of streets.fixtures(i, j))
    if (c.kind === 'crossing' && Math.hypot(c.x - middle.x, c.z - middle.z) < c.value * 0.05 + 4 &&
      Math.abs((middle.x - c.x) * Math.cos(c.angle) + (middle.z - c.z) * Math.sin(c.angle)) < 2.6) return false
  for (const f of streets.features(i, j))
    if (f.type === 'path' || f.type === 'driveway')
      for (let k = 1; k < f.pts.length; k++) if (away(middle, f.pts[k - 1], f.pts[k]) < f.w / 2 + 1.2) return false
  return true
}

const known = new WeakMap()
// Pieces with four corners beside a road, both at the kerb first.
export function verges(streets, road) {
  if (known.has(road)) return known.get(road)
  const out = { grass: [], paving: [] }
  known.set(road, out)
  if (road.w < 6.6 || !road.en || road.en === 'Republic Square') return out
  for (let k = 1; k < road.pts.length; k++) {
    const a = road.pts[k - 1], b = road.pts[k], l = Math.hypot(b.x - a.x, b.z - a.z)
    if (l < shortest) continue
    const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l
    for (const side of [-1, 1]) {
      const nx = -dz * side, nz = dx * side, half = road.w / 2
      const point = (s, d) => at(a.x + dx * s + nx * half, a.z + dz * s + nz * half, nx, nz, d)
      const run = (list, from, to, least) => {
        let start = null, last = 0
        const close = () => {
          if (start !== null && last - start >= least)
            list.push([point(start, from), point(last, from), point(last, to), point(start, to)])
          start = null
        }
        return (s, yes) => {
          if (yes) (start ??= s), (last = s)
          else close()
          if (s === l) close()
        }
      }
      const green = run(out.grass, kerb, grass, shortest), stone = run(out.paving, walk - 0.1, walk + ribbon + 0.4, 1)
      const n = Math.floor(l / step)
      for (let i = 0; i <= n; i++) {
        const s = i === n ? l : (i * l) / n, p = point(s, 0)
        const wide = isWide(streets, p.x, p.z, nx, nz)
        stone(s, wide)
        green(s, wide && isOpen(streets, road, p.x, p.z, nx, nz))
      }
    }
  }
  return out
}

// A tree beside such a strip, out on the paving, belongs in the grass.
export function intoGrass(streets, x, z) {
  for (const road of new Set(streets.near(x, z).map((e) => e.street)))
    for (const [a, b, c] of verges(streets, road).grass) {
      const l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l
      const s = (x - a.x) * dx + (z - a.z) * dz
      if (s < 0.8 || s > l - 0.8) continue
      const wide = Math.hypot(c.x - b.x, c.z - b.z), nx = (c.x - b.x) / wide, nz = (c.z - b.z) / wide
      const d = (x - a.x) * nx + (z - a.z) * nz
      if (d < -kerb || d > walk + ribbon + 1) continue
      const to = Math.max(0.75, Math.min(wide - 0.75, d))
      return [a.x + dx * s + nx * to, a.z + dz * s + nz * to]
    }
}
