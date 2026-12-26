// Short-lived world-space observations. Require repeated samples to suppress depth spikes.
export interface Point {
  x: number
  y: number
  z: number
}
export class Surfaces {
  cells = new Map<number, { time: number; hits: number }>()
  private key(x: number, y: number, z: number) {
    return (
      (Math.floor(x * 10) + 1024) * 4194304 +
      (Math.floor(y * 10) + 1024) * 2048 +
      Math.floor(z * 10) +
      1024
    )
  }
  observe(p: Point, time: number) {
    const key = this.key(p.x, p.y, p.z),
      cell = this.cells.get(key)
    if (cell) {
      cell.hits = time - cell.time > 600 ? 1 : cell.hits + 1
      cell.time = time
    } else if (this.cells.size < 30000) this.cells.set(key, { time, hits: 1 })
  }
  trim(now: number) {
    for (const [key, c] of this.cells) if (now - c.time > 8000) this.cells.delete(key)
  }
  blocked(start: Point, end: Point, now: number) {
    const x = end.x - start.x,
      y = end.y - start.y,
      z = end.z - start.z,
      d = Math.hypot(x, y, z)
    for (let i = 0.25; i < d - 0.22; i += 0.05) {
      const cell = this.cells.get(
        this.key(start.x + (i * x) / d, start.y + (i * y) / d, start.z + (i * z) / d),
      )
      if (cell && cell.hits >= 2 && now - cell.time < 3000) return true
    }
    return false
  }
}
