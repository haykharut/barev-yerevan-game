// The ground of a street tile starts as grass, and everything else is painted
// over it. Where the paving of two houses doesn't quite meet, odd patches and
// threads of that first green are left. This finds them, so they can be paved.
const scale = 2 // pixels per metre
const base = [0x70, 0x99, 0x47]
// Smaller than a few parking spaces isn't a lawn anybody planted.
const smallest = 60 * scale * scale

// data is RGBA, n pixels wide. Returns [u, v, length] rows of pixels to pave.
export function findScraps(data, n) {
  const kind = new Uint8Array(n * n) // 1 any grass, 2 the first green
  for (let k = 0; k < kind.length; k++) {
    const r = data[k * 4], g = data[k * 4 + 1], b = data[k * 4 + 2]
    if (g < r * 1.02 || g < b * 1.02) continue
    kind[k] = Math.abs(r - base[0]) + Math.abs(g - base[1]) + Math.abs(b - base[2]) < 40 ? 2 : 1
  }
  // Grass is wide enough where a square of 1.5 m fits into it.
  const wide = new Uint8Array(n * n)
  for (let v = 1; v < n - 1; v++) for (let u = 1; u < n - 1; u++) {
    const k = v * n + u
    if (kind[k] && kind[k - 1] && kind[k + 1] && kind[k - n] && kind[k + n] &&
      kind[k - n - 1] && kind[k - n + 1] && kind[k + n - 1] && kind[k + n + 1])
      for (let q = -1; q <= 1; q++) wide[k + q * n - 1] = wide[k + q * n] = wide[k + q * n + 1] = 1
  }
  const pave = new Uint8Array(n * n), seen = new Uint8Array(n * n), stack = []
  for (let k = 0; k < kind.length; k++) {
    if (!kind[k]) continue
    const u = k % n, v = (k / n) | 0
    // At the rim nobody knows how the patch goes on.
    if (!wide[k]) {
      if (kind[k] === 2 && u > 1 && v > 1 && u < n - 2 && v < n - 2) pave[k] = 1
      continue
    }
    if (seen[k]) continue
    const patch = []
    let rim = false, first = 0
    seen[k] = 1
    stack.push(k)
    while (stack.length) {
      const q = stack.pop(), x = q % n, y = (q / n) | 0
      if (patch.length <= smallest) patch.push(q)
      if (kind[q] === 2) first++
      if (x < 1 || y < 1 || x > n - 2 || y > n - 2) {
        rim = true
        continue
      }
      for (const o of [q - 1, q + 1, q - n, q + n]) if (wide[o] && !seen[o]) (seen[o] = 1), stack.push(o)
    }
    if (!rim && patch.length <= smallest && first > patch.length * 0.8) for (const q of patch) pave[q] = 1
  }
  const rows = []
  for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) if (pave[v * n + u]) {
    const from = u
    while (u < n && pave[v * n + u]) u++
    rows.push([from, v, u - from])
  }
  return rows
}

let reader
// c is the drawing of the tile in metres of the world, with its corner at x, z.
export function paveScraps(c, x, z, width, color) {
  const n = Math.round(width * scale)
  reader ??= Object.assign(document.createElement('canvas'), { width: n, height: n })
    .getContext('2d', { willReadFrequently: true })
  reader.drawImage(c.canvas, 0, 0, n, n)
  c.fillStyle = color
  const p = 1 / scale
  // A little over the rim, where the green is blended with its surroundings.
  for (const [u, v, l] of findScraps(reader.getImageData(0, 0, n, n).data, n))
    c.fillRect(x + u * p - 0.4, z + v * p - 0.4, l * p + 0.8, p + 0.8)
}
