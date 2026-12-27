import * as T from 'three'
import { size } from './streets.js'

// Street trees that a car can knock over. The taller the tree the thicker its
// trunk, and the faster the car has to be. The old ones don't give way at all.
const rest = 9 // seconds on the ground
export const absence = 75 // seconds until it grows back
const growth = 4
const most = 10

// The speed in m/s that breaks a tree of this height.
export function breakingSpeed(h) {
  if (h < 7) return 2.2
  return h < 13.5 ? 2.2 + (h - 7) * 3 : Infinity
}
export const trunkRadius = (h) => Math.min(0.42, Math.max(0.09, h * 0.022))

const ease = (a) => {
  const u = Math.max(0, Math.min(1, a))
  return u * u * (3 - 2 * u)
}
// How it stands t seconds after the hit: the lean from 0 to a bit over a right
// angle, and its share of the full size. Nothing means there is no tree.
export function pose(t, back = null) {
  if (back !== null) return { lean: 0, scale: 0.08 + 0.92 * ease(back / growth) }
  const fall = Math.min(1, t / 1.05)
  // Slow at first, like anything that topples, and a small bounce on its branches.
  const bounce = t > 1.05 ? Math.sin(Math.min(1, (t - 1.05) / 0.4) * Math.PI) * 0.05 : 0
  const lean = fall ** 2.3 * 1.5 - bounce
  const gone = ease((t - rest) / 1.6)
  return gone < 1 ? { lean, scale: 1 - gone } : null
}

const key = (t) => Math.round(t[0] * 10) + ',' + Math.round(t[1] * 10)

export function treeFelling() {
  const down = new Map()
  let tiles = null, showCard = () => {}, clock = 0, changed = false
  const own = {
    get size() { return down.size },
    // True once after a tree fell or came back, so that the city draws again.
    get changed() {
      const was = changed
      changed = false
      return was
    },
    // show(card, visible) draws or hides the far picture of a tree.
    watch(map, show) {
      tiles = map
      if (show) showCard = show
    },
    // A street that was let go and built again still misses its tree.
    adopt(wood) {
      if (!down.size) return
      for (const tree of wood) {
        const entry = down.get(key(tree))
        if (entry) (entry.tree = tree), (tree.felled = true)
      }
    },
    near(x, z, r) {
      if (!tiles) return
      let found, best = Infinity
      const reach = r + 0.5
      for (let i = Math.floor((x - reach) / size); i <= Math.floor((x + reach) / size); i++)
        for (let j = Math.floor((z - reach) / size); j <= Math.floor((z + reach) / size); j++)
          for (const tree of tiles.get(i * 2000 + j)?.wood ?? []) {
            if (tree.felled || Math.abs(tree[0] - x) > reach || Math.abs(tree[1] - z) > reach) continue
            const d = Math.hypot(tree[0] - x, tree[1] - z) - trunkRadius(tree[2])
            if (d < r && d < best) (best = d), (found = tree)
          }
      return found
    },
    downAt(x, z) {
      for (const { tree } of down.values()) if (Math.hypot(tree[0] - x, tree[1] - z) < 0.7) return true
      return false
    },
    // dx, dz is the way it was pushed.
    fell(tree, dx, dz) {
      const l = Math.hypot(dx, dz) || 1
      // The one that has been down longest makes room.
      if (down.size >= most) own.restore(down.keys().next().value)
      tree.felled = true
      down.set(key(tree), { tree, x: dx / l, z: dz / l, since: clock, back: null })
      changed = true
    },
    restore(id) {
      const entry = down.get(id)
      down.delete(id)
      entry.tree.felled = false
      if (entry.tree.card) showCard(entry.tree.card, true)
      changed = true
    },
    hide() {
      for (const { tree } of down.values()) if (tree.card) showCard(tree.card, false)
    },
    tick(dt, p) {
      clock += dt
      for (const [id, q] of down) {
        if (q.back === null) {
          const [x, z] = q.tree
          // Never into somebody who stands in its place.
          if (clock - q.since > absence && !(p && Math.hypot(p.x - x, p.z - z) < 9)) q.back = clock
        } else if (clock - q.back > growth) own.restore(id)
      }
    },
    // [tree, pose, entry] of everything that is falling, lying or growing.
    *shown() {
      for (const q of down.values()) {
        const now = pose(clock - q.since, q.back === null ? null : clock - q.back)
        if (now) yield [q.tree, now, q]
      }
    },
  }
  return own
}
export const felling = treeFelling()

// Draws them with the same models and the same programs as the standing trees.
export function felledStage(scene, species, elevation, random) {
  const stages = new Map()
  const t = new T.Object3D(), turn = new T.Quaternion(), upright = new T.Quaternion(), m = new T.Matrix4()
  const axis = new T.Vector3(), up = new T.Vector3(0, 1, 0)
  function stage(kind) {
    if (!stages.has(kind)) stages.set(kind, species(kind).parts.map(({ geometry, material, local }) => {
      const batch = new T.InstancedMesh(geometry, material, most)
      batch.name = 'felled trees'
      batch.castShadow = batch.receiveShadow = true
      batch.frustumCulled = false
      batch.count = 0
      scene.add(batch)
      return { batch, local }
    }))
    return stages.get(kind)
  }
  return () => {
    for (const parts of stages.values()) for (const { batch } of parts) batch.count = 0
    if (felling.size) for (const [[x, z, h, kind, , ], { lean, scale }, q] of felling.shown()) {
      const parts = stage(kind), card = q.tree.card
      t.position.set(x, elevation(x, z) + 0.12 * Math.min(1, lean), z)
      upright.setFromAxisAngle(up, card?.yaw ?? random(x) * Math.PI * 2)
      turn.setFromAxisAngle(axis.set(q.z, 0, -q.x), lean)
      t.quaternion.multiplyQuaternions(turn, upright)
      const tall = (h / species(kind).height) * scale, wide = tall * (card?.width ?? 1)
      t.scale.set(wide, tall, wide)
      t.updateMatrix()
      for (const { batch, local } of parts) {
        batch.setMatrixAt(batch.count++, m.multiplyMatrices(t.matrix, local))
        batch.instanceMatrix.needsUpdate = true
      }
    }
    for (const parts of stages.values()) for (const { batch } of parts) batch.visible = batch.count > 0
  }
}
