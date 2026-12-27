// Short-lived world-space observations. Require repeated samples to suppress depth spikes.
export interface Point {
  x: number
  y: number
  z: number
}
export class Surfaces {
  walls: { a: Point; b: Point; height: number }[] = []
  clear() {
    this.cells.clear()
    this.walls.length = 0
  }
  addWall(a: Point, b: Point, height = 2.4) {
    if (this.walls.length >= 16 || Math.hypot(a.x - b.x, a.z - b.z) < 0.25) return false
    this.walls.push({
      a: { x: a.x, y: a.y, z: a.z },
      b: { x: b.x, y: b.y, z: b.z },
      height,
    })
    return true
  }
  touchesWall(p: Point, r: number) {
    for (const { a, b, height } of this.walls) {
      if (p.y + r < a.y || p.y - r > a.y + height) continue
      const dx = b.x - a.x,
        dz = b.z - a.z
      const t = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)),
      )
      if ((a.x + t * dx - p.x) ** 2 + (a.z + t * dz - p.z) ** 2 <= (r + 0.025) ** 2) return true
    }
    return false
  }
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
  // Sample a sphere against confirmed 10 cm cells, including the centre.
  occupied(p: Point, radius: number, now: number) {
    if (this.touchesWall(p, radius)) return true
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const scale = radius / Math.sqrt(i * i + j * j + k * k || 1)
          const cell = this.cells.get(this.key(p.x + i * scale, p.y + j * scale, p.z + k * scale))
          if (cell && cell.hits >= 2 && now - cell.time < 8000) return true
        }
    return false
  }
  // A confirmed cell seen recently enough to stop a shot.
  solid(p: Point, now: number) {
    const cell = this.cells.get(this.key(p.x, p.y, p.z))
    return !!cell && cell.hits >= 2 && now - cell.time < 3000
  }
  wallTrace(start: Point, end: Point) {
    const x = end.x - start.x,
      y = end.y - start.y,
      z = end.z - start.z
    let nearest = Infinity
    for (const wall of this.walls) {
      const dx = wall.b.x - wall.a.x,
        dz = wall.b.z - wall.a.z
      const det = x * dz - z * dx
      if (Math.abs(det) < 1e-7) continue
      const sx = wall.a.x - start.x,
        sz = wall.a.z - start.z
      const t = (sx * dz - sz * dx) / det,
        u = (sx * z - sz * x) / det
      if (
        t >= 0 &&
        t <= 1 &&
        u >= 0 &&
        u <= 1 &&
        start.y + t * y >= wall.a.y &&
        start.y + t * y <= wall.a.y + wall.height
      )
        nearest = Math.min(nearest, t)
    }
    return nearest === Infinity ? Infinity : nearest * Math.hypot(x, y, z)
  }
  // Distance to the first cover along the line, or Infinity.
  trace(start: Point, end: Point, now: number) {
    const x = end.x - start.x,
      y = end.y - start.y,
      z = end.z - start.z,
      d = Math.hypot(x, y, z),
      wall = this.wallTrace(start, end)
    for (let i = 0.025; i < Math.min(d - 0.01, wall); i += 0.05)
      if (
        this.solid(
          {
            x: start.x + (i * x) / d,
            y: start.y + (i * y) / d,
            z: start.z + (i * z) / d,
          },
          now,
        )
      )
        return i
    return wall
  }
  blocked(start: Point, end: Point, now: number) {
    return this.trace(start, end, now) < Infinity
  }
}
