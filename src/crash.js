// What happens between a car and whatever it touches: a wall, a post, another car or
// a person. Metres, seconds and kilograms. Nothing here draws or knows the city.
//
// A car is three circles in a row. It is not a stone: the metal gives way for up to
// half a metre and slows the car down on the way, like a stiff spring that hardly
// springs back. Only what goes straight into the wall is lost. The rest goes on along
// it, a little slower from scraping, and the push at the nose or the tail turns the car.
export const girth = 0.93, reach = 1.32
// How far the metal gives before the solid part behind it.
export const crumple = 0.5
// Half a second at full stop would be a pillow. This stops 40 km/h in 45 cm.
const stiff = 26 ** 2
// Square metres. How hard a car is to turn, for its weight.
const spread = 1.75
const scrape = 0.2, bounce = 1.3
const cross = (rx, rz, x, z) => rx * z - rz * x

// velocity: { x, z }. body.yawRate turns to the right when positive. The circle stands at
// (rx, rz) from the middle of the car. (nx, nz) points out of the wall, depth is how far
// the circle is in it. Changes velocity and yawRate. Returns the speed taken away.
export function meetWall(body, velocity, rx, rz, nx, nz, depth, h) {
  const px = rx - nx * girth, pz = rz - nz * girth
  const lever = cross(px, pz, nx, nz)
  const ease = 1 / (1 + (lever * lever) / spread)
  const out = (velocity.x - body.yawRate * pz) * nx + (velocity.z + body.yawRate * px) * nz
  const give = stiff * depth * h
  let change
  if (out < 0) change = depth >= crumple ? -out : Math.min(-out, give)
  // Out again, but a car is no ball.
  else change = Math.max(0, Math.min(give, Math.min(bounce, depth * 7) - out))
  if (!change) return 0
  const push = change * ease
  velocity.x += nx * push
  velocity.z += nz * push
  body.yawRate += (push * lever) / spread
  rub(body, velocity, px, pz, -nz, nx, scrape * push)
  return out < 0 ? change : 0
}
// Friction along the surface, never more than what stops the sliding.
function rub(body, velocity, px, pz, tx, tz, most) {
  const slide = (velocity.x - body.yawRate * pz) * tx + (velocity.z + body.yawRate * px) * tz
  const lever = cross(px, pz, tx, tz)
  const need = -slide / (1 + (lever * lever) / spread)
  const push = Math.max(-most, Math.min(most, need))
  velocity.x += tx * push
  velocity.z += tz * push
  body.yawRate += (push * lever) / spread
  return push
}

// Two cars. The second is { velocity, yawRate, mass } and is changed too. (nx, nz) points
// from the second to the first, (px, pz) and (qx, qz) are where they touch, each from the
// middle of its own car. An endless mass stays where it is.
export function meetCar(body, velocity, mass, other, px, pz, qx, qz, nx, nz, depth, h) {
  const share = other.mass === Infinity ? 0 : mass / other.mass
  const at = (tx, tz) =>
    (velocity.x - body.yawRate * pz - other.velocity.x + other.yawRate * qz) * tx +
    (velocity.z + body.yawRate * px - other.velocity.z - other.yawRate * qx) * tz
  const apply = (tx, tz, push) => {
    velocity.x += tx * push
    velocity.z += tz * push
    body.yawRate += (push * cross(px, pz, tx, tz)) / spread
    other.velocity.x -= tx * push * share
    other.velocity.z -= tz * push * share
    other.yawRate -= (push * share * cross(qx, qz, tx, tz)) / spread
  }
  const ease = (tx, tz) => 1 / (1 + share + (cross(px, pz, tx, tz) ** 2 + share * cross(qx, qz, tx, tz) ** 2) / spread)
  const out = at(nx, nz), give = stiff * depth * h
  const change = out < 0
    ? depth >= crumple ? -out : Math.min(-out, give)
    : Math.max(0, Math.min(give, Math.min(bounce, depth * 7) - out))
  if (!change) return 0
  const push = change * ease(nx, nz)
  apply(nx, nz, push)
  const tx = -nz, tz = nx, most = 0.3 * push
  apply(tx, tz, Math.max(-most, Math.min(most, -at(tx, tz) * ease(tx, tz))))
  return out < 0 ? change : 0
}

// Somebody hit by a car takes some of its speed. The true share of 80 kg would be
// three or four percent, which nobody feels at the wheel, so it is more here.
export const weight = (speed) => Math.min(speed * 0.4, 0.45 + speed * 0.075)
