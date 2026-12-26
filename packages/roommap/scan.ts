import type { Point } from './surfaces.ts'

// Look for repeated, roughly horizontal treads directly ahead. Depth points
// are discarded after the scan. Never interpret a missing return as clear floor.
export class StepScan {
  private bands = new Map<number, number[]>()
  private hits = 0
  private until = 0
  sample(p: Point, eye: Point, floor: number, forward: Point) {
    const norm = Math.hypot(forward.x, forward.z)
    if (norm < 0.25) return
    const dx = p.x - eye.x,
      dz = p.z - eye.z,
      y = p.y - floor
    const along = (dx * forward.x + dz * forward.z) / norm
    if (
      Math.abs(dx * forward.z - dz * forward.x) / norm > 0.55 ||
      along < 0.25 ||
      along > 3 ||
      Math.abs(y) > 1
    )
      return
    const bin = Math.floor(along / 0.15)
    let rows = this.bands.get(bin)
    if (!rows) this.bands.set(bin, (rows = []))
    rows.push(y)
  }
  finish(now: number) {
    const levels: number[][] = []
    for (const [i, samples] of [...this.bands].sort(([a], [b]) => a - b)) {
      if (samples.length < 3 || Math.max(...samples) - Math.min(...samples) > 0.075) continue
      const h = samples.reduce((a, b) => a + b) / samples.length
      const prev = levels.at(-1)
      if (prev && Math.abs(h - prev[1]) < 0.065) continue
      levels.push([i, h])
    }
    this.bands.clear()
    const stairs = levels.some(([i, y], k) => {
      if (k < 2) return false
      const [j, z] = levels[k - 1],
        [l, v] = levels[k - 2]
      const a = y - z,
        b = z - v
      return (
        i - j <= 4 &&
        j - l <= 4 &&
        a * b > 0 &&
        Math.min(Math.abs(a), Math.abs(b)) > 0.105 &&
        Math.max(Math.abs(a), Math.abs(b)) < 0.245
      )
    })
    this.hits = stairs ? this.hits + 1 : 0
    if (this.hits >= 2) this.until = now + 1200
  }
  warning(now: number) {
    return now < this.until
  }
}
