import type { Point, Surfaces } from './surfaces.ts'

// Share of a round target that shows past cover, from 0 to 1. Samples face the eye.
export function exposure(
  eye: Point,
  target: Point,
  radius: number,
  blocked: (p: Point) => boolean,
) {
  const x = target.x - eye.x,
    y = target.y - eye.y,
    z = target.z - eye.z,
    flat = Math.hypot(x, z) || 1e-6,
    d = Math.hypot(x, y, z) || 1e-6
  const side = { x: z / flat, z: -x / flat }
  const up = {
    x: (-x * y) / (flat * d),
    y: flat / d,
    z: (-z * y) / (flat * d),
  }
  let open = blocked(target) ? 0 : 1
  for (let i = 0; i < 8; i++) {
    const s = Math.cos((i * Math.PI) / 4) * radius * 0.8,
      u = Math.sin((i * Math.PI) / 4) * radius * 0.8
    const p = {
      x: target.x + side.x * s + up.x * u,
      y: target.y + up.y * u,
      z: target.z + side.z * s + up.z * u,
    }
    if (!blocked(p)) open++
  }
  return open / 9
}

// Distance from the muzzle to cover right in front of it. The eye can clear a
// corner before the barrel does. Observed cells are coarse, so need real depth.
export function barrelStop(map: Surfaces, eye: Point, muzzle: Point, end: Point, now: number) {
  if (Number.isFinite(map.wallTrace(eye, muzzle))) return 0
  const wall = map.wallTrace(muzzle, end)
  if (Number.isFinite(wall)) return wall
  const x = end.x - muzzle.x,
    y = end.y - muzzle.y,
    z = end.z - muzzle.z,
    d = Math.hypot(x, y, z)
  let first = Infinity,
    run = 0
  for (let i = 0; i < Math.min(1, d); i += 0.05) {
    const t = i / d
    if (map.solid({ x: muzzle.x + t * x, y: muzzle.y + t * y, z: muzzle.z + t * z }, now)) {
      first = Math.min(first, i)
      if (++run >= 3) return first
    } else {
      run = 0
      first = Infinity
    }
  }
  return Infinity
}
