import test from 'node:test'
import assert from 'node:assert/strict'
import { findScraps } from '../src/scraps.js'

const n = 80
function draw(...rects) {
  const data = new Uint8ClampedArray(n * n * 4)
  for (let k = 0; k < n * n; k++) data.set([190, 183, 173, 255], k * 4)
  for (const [x, y, w, h, color = [112, 153, 71]] of rects)
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) data.set(color, (v * n + u) * 4)
  return data
}
const area = (data) => findScraps(data, n).reduce((sum, r) => sum + r[2], 0)
test('small patches and threads of leftover grass are paved', () => {
  assert.equal(area(draw([20, 20, 8, 8])), 64)
  assert.equal(area(draw([5, 40, 60, 2])), 120)
})
test('lawns, parks and flower beds stay', () => {
  assert.equal(area(draw([10, 10, 30, 30])), 0)
  assert.equal(area(draw([20, 20, 8, 8, [106, 152, 123]])), 0)
  // A strip of the first green along a park belongs to the park.
  assert.equal(area(draw([10, 10, 30, 30, [106, 152, 123]], [40, 10, 2, 30])), 0)
  assert.equal(area(draw([0, 20, 8, 8])), 0, 'it may go on in the next tile')
})
