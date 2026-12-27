import { size, insidePolygon } from './streets.js'

// Grass between the kerb and the walk, with the street trees inside it.
// The game paves 2.3 m beside every road, 7 m around the houses and every mapped
// path. Where those don't meet, ribbons of lawn are left between them, with the
// trees just outside. This moves the grass to the kerb and closes the ribbons.
const kerb = 0.6, walk = 2.3, forecourt = 7, grass = 3.2
// More lawn than this is a real garden, and the walk by the kerb is the only one.
const ribbon = 5
// Lawn this narrow, with paving on both sides, is only a gap.
const gap = 1.6
const reach = 11, fine = 0.3
const step = 1.5, shortest = 8

const away = (p, a, b) => {
  const u = b.x - a.x, v = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * u + (p.z - a.z) * v) / (u * u + v * v || 1)))
  return Math.hypot(p.x - a.x - u * t, p.z - a.z - v * t)
}
// nx, nz point from the kerb to the houses. x, z is on the kerb.
const at = (x, z, nx, nz, d) => ({ x: x + nx * d, z: z + nz * d })
const parallel = (a, b, nx, nz) => Math.abs((b.x - a.x) * nx + (b.z - a.z) * nz) < 0.35 * Math.hypot(b.x - a.x, b.z - a.z)
// What lies beside the kerb, going out: [from, to, kind] with kind path, stone or lawn.
function layers(streets, x, z, nx, nz) {
  const out = []
  const features = streets.features(Math.floor((x + nx * 4) / size), Math.floor((z + nz * 4) / size))
  const paths = [], areas = [], parks = []
  for (const f of features) {
    if (f.type === 'surface') areas.push(f)
    else if (f.type === 'park') parks.push(f)
    else if (f.type === 'path')
      for (let k = 1; k < f.pts.length; k++) {
        const p = f.pts[k - 1], q = f.pts[k]
        if (parallel(p, q, nx, nz) && away({ x: x + nx * 6, z: z + nz * 6 }, p, q) < 9) paths.push([p, q, f.w / 2])
      }
  }
  // One wide look saves most of the narrow ones.
  const far = at(x, z, nx, nz, (walk + reach) / 2)
  const houses = streets.contact(far.x, far.z, forecourt + (reach - walk) / 2 + 0.1)
  if (!houses && !paths.length && !areas.length) return [[walk, reach, 'lawn']]
  for (let d = walk + 0.1; d < reach; d += fine) {
    const p = at(x, z, nx, nz, d)
    let kind = 'lawn'
    if (paths.some(([a, b, w]) => away(p, a, b) < w)) kind = 'path'
    else if (areas.some((f) => insidePolygon(f.pts, p.x, p.z))) kind = 'area'
    else if (houses && !parks.some((f) => insidePolygon(f.pts, p.x, p.z)) && streets.contact(p.x, p.z, forecourt)) kind = 'stone'
    if (out.at(-1)?.[2] === kind) out.at(-1)[1] = d + fine
    else out.push([d, d + fine, kind])
  }
  return out
}
// Where the grass by the kerb ends, if there is room for it, and the ribbons to pave.
function plan(streets, x, z, nx, nz) {
  const list = layers(streets, x, z, nx, nz), pave = []
  let edge = 0, lawn = 0
  const [first, next] = list
  if (first[2] === 'lawn' && next && first[1] - walk < ribbon + 0.2) {
    lawn = first[1]
    // A mapped walk stays where it is and the grass goes up to it. In front of
    // houses there is stone to spare, and the grass keeps its usual width.
    if (next[2] === 'stone') edge = grass
    else if (next[2] === 'path' && next[1] - next[0] > 1.2) edge = first[1] + 0.2
  }
  for (let k = 1; k < list.length - 1; k++)
    if (list[k][2] === 'lawn' && list[k][1] - list[k][0] < (list[k + 1][2] === 'stone' && list[k - 1][2] === 'path' ? ribbon : gap)) pave.push([list[k][0] - 0.4, list[k][1] + 0.4])
  // A crack thinner than the steps out from the kerb.
  for (let k = 1; k < list.length; k++) {
    const kinds = list[k - 1][2] + list[k][2]
    if (kinds === 'pathstone' || kinds === 'stonepath') pave.push([list[k][0] - 0.45, list[k][0] + 0.3])
  }
  return { edge, lawn, pave, green: first[2] === 'lawn' }
}
function isOpen(streets, road, x, z, nx, nz, depth) {
  const middle = at(x, z, nx, nz, depth)
  if (streets.contact(middle.x, middle.z, 2.6)) return false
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
      for (let k = 1; k < f.pts.length; k++)
        if (away(middle, f.pts[k - 1], f.pts[k]) < f.w / 2 + 1.2 &&
          !(f.type === 'path' && parallel(f.pts[k - 1], f.pts[k], nx, nz))) return false
  return true
}

const known = new WeakMap()
// Pieces with four corners beside a road, the kerb first. Lawns are the same
// grass in one outline each, for painting without seams.
export function verges(streets, road) {
  if (known.has(road)) return known.get(road)
  const out = { grass: [], paving: [], lawns: [] }
  known.set(road, out)
  if (road.w < 6.6 || !road.en || road.en === 'Republic Square') return out
  for (let k = 1; k < road.pts.length; k++) {
    const a = road.pts[k - 1], b = road.pts[k], l = Math.hypot(b.x - a.x, b.z - a.z)
    if (l < shortest) continue
    const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l
    for (const side of [-1, 1]) {
      const nx = -dz * side, nz = dx * side, half = road.w / 2
      const point = (s, d) => at(a.x + dx * s + nx * half, a.z + dz * s + nz * half, nx, nz, d)
      const n = Math.max(1, Math.floor(l / step))
      const row = []
      for (let i = 0; i <= n; i++) {
        const s = (i * l) / n, p = point(s, 0), here = plan(streets, p.x, p.z, nx, nz)
        const open = here.edge && [1.4, (1.1 + here.edge) / 2, here.edge - 0.3].every((d) => isOpen(streets, road, p.x, p.z, nx, nz, d))
        row.push({ s, ...here, open })
      }
      // An even outer edge: never further out than the neighbours, then rounded off.
      const even = (key, pick) => {
        const old = row.map((q) => q[key])
        row.forEach((q, i) => {
          const list = old.slice(Math.max(0, i - 2), i + 3).filter(Boolean)
          if (q[key]) q[key] = pick(list)
        })
      }
      even('edge', (list) => Math.min(...list))
      even('edge', (list) => list.reduce((a, b) => a + b) / list.length)
      for (let i = 0; i <= n; i++) {
        if (!row[i].open) continue
        // The outer edge follows a slanting walk, but doesn't jump.
        let to = i
        while (to < n && row[to + 1].open && Math.abs(row[to + 1].edge - row[to].edge) < 1.3) to++
        const enough = row[to].s - row[i].s >= shortest
        for (let q = i; q <= to; q++) row[q].open = enough
        if (enough) {
          const run = row.slice(i, to + 1)
          out.lawns.push([point(run[0].s, kerb), point(run.at(-1).s, kerb), ...run.reverse().map((q) => point(q.s, q.edge))])
        }
        // Straight pieces as long as possible.
        for (let q = i; enough && q < to;) {
          const from = q++
          while (q < to && Math.abs(row[q + 1].edge - row[from].edge) < 0.05) q++
          const u = row[from], v = row[q]
          out.grass.push([point(u.s, kerb), point(v.s, kerb), point(v.s, v.edge), point(u.s, u.edge)])
        }
        i = to
      }
      for (let i = 0; i < n; i++) {
        const u = row[i], v = row[i + 1]
        // The whole ribbon is paved, and the grass lies on top of that.
        if (u.lawn || v.lawn) {
          const near = u.lawn || (u.green ? 0 : v.lawn), far = v.lawn || (v.green ? 0 : u.lawn)
          if (near && far) out.paving.push([point(u.s, walk - 0.3), point(v.s + 0.05, walk - 0.3), point(v.s + 0.05, far + 0.6), point(u.s, near + 0.6)])
        }
        for (const [from, to] of v.pave) {
          const was = u.pave.find((q) => q[0] < to && q[1] > from) ?? [from, to]
          out.paving.push([point(u.s, was[0]), point(v.s + 0.05, from), point(v.s + 0.05, to), point(u.s, was[1])])
        }
      }
    }
  }
  return out
}

// A tree beside such a strip, out on the paving, belongs in the grass.
export function intoGrass(streets, x, z) {
  for (const road of new Set(streets.near(x, z).map((e) => e.street)))
    for (const [a, b, c, e] of verges(streets, road).grass) {
      const l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l
      const s = (x - a.x) * dx + (z - a.z) * dz
      if (s < 0 || s > l) continue
      const wide = Math.min(Math.hypot(c.x - b.x, c.z - b.z), Math.hypot(e.x - a.x, e.z - a.z))
      const side = Math.hypot(c.x - b.x, c.z - b.z), nx = (c.x - b.x) / side, nz = (c.z - b.z) / side
      const d = (x - a.x) * nx + (z - a.z) * nz
      if (d < -kerb || d > walk + ribbon + 1) continue
      if (wide < 1.6) continue
      const to = Math.max(0.75, Math.min(wide - 0.75, d))
      return [a.x + dx * s + nx * to, a.z + dz * s + nz * to]
    }
}
