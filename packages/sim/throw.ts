import type { Point, Surfaces } from '../roommap/surfaces.ts'
import { MATCH } from '../content/index.ts'

export const blastDamage = (distance: number) => Math.max(0, Math.round(300 * (1 - distance / 2.5)))
// Shared by the trajectory preview, live throw and server. Positions are metres.
export class Throw {
  p = { x: 0, y: 0, z: 0 }
  v = { x: 0, y: 0, z: 0 }
  floor = 0
  steps = 0
  launch(origin: Point, dir: Point, floor: number) {
    const speed = Math.max(2, Math.min(7, 4.3 + dir.y * 3.5))
    this.steps = Math.round(MATCH.grenadeFuse / MATCH.step)
    this.floor = floor + 0.055
    this.p.x = origin.x + 0.14 * dir.x
    this.p.y = origin.y + 0.14 * dir.y - 0.085
    this.p.z = origin.z + 0.14 * dir.z
    this.v.x = speed * dir.x
    this.v.y = speed * dir.y + 1.35
    this.v.z = speed * dir.z
  }
  step(map?: Surfaces, now = 0) {
    if (!this.steps) return 0
    this.steps--
    const { p, v } = this,
      h = MATCH.step
    let impact = 0
    v.y -= 9.81 * h
    for (const axis of axes) {
      const old = p[axis]
      p[axis] += v[axis] * h
      if (axis === 'y' && p.y < this.floor) {
        p.y = this.floor
        impact = Math.max(impact, -v.y)
        v.y = v.y < -0.5 ? -v.y * 0.4 : 0
        v.x *= 0.82
        v.z *= 0.82
      } else if (map?.occupied(p, 0.055, now)) {
        p[axis] = old
        impact = Math.max(impact, Math.abs(v[axis]))
        v[axis] *= -0.38
      }
    }
    return impact
  }
}
const axes = ['x', 'y', 'z'] as const
