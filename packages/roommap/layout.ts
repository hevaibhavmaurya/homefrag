import type { Point, Surfaces } from './surfaces.ts'
type Segment = [number, number, number, number, number]
export function layout(map: Surfaces, origin: Point, axis: Point): Segment[] {
  const local = (p: Point): [number, number] => [
    (p.x - origin.x) * axis.x + (p.z - origin.z) * axis.z,
    (p.z - origin.z) * axis.x - (p.x - origin.x) * axis.z,
  ]
  return map.walls.map((w) => [...local(w.a), ...local(w.b), w.height])
}
export function restore(map: Surfaces, data: unknown, origin: Point, axis: Point) {
  if (!Array.isArray(data) || !data.length || data.length > 16) return false
  const at = (x: number, z: number) => ({
    x: origin.x + x * axis.x - z * axis.z,
    y: origin.y,
    z: origin.z + x * axis.z + z * axis.x,
  })
  if (
    !data.every(
      (s) =>
        Array.isArray(s) &&
        s.length === 5 &&
        s.every((n) => Number.isFinite(n) && Math.abs(n) <= 40) &&
        s[4] > 0 &&
        s[4] <= 4 &&
        Math.hypot(s[0] - s[2], s[1] - s[3]) >= 0.249,
    )
  )
    return false
  map.walls.length = 0
  for (const [x, z, u, v, h] of data) map.addWall(at(x, z), at(u, v), h)
  return true
}
