import { Vector3 } from 'three'
import type { Surfaces } from '../../../packages/roommap/surfaces.ts'

// A bounded horizontal search at flight height. Reuse the grid across replans.
const width = 31,
  centre = 15,
  start = centre * width + centre,
  spacing = 0.2
const directions = [1, -1, width, -width]
export class FlightPath {
  private queue = new Int16Array(width * width)
  private parent = new Int16Array(width * width)
  private sample = new Vector3()
  private nodes: Vector3[] = []
  private cursor = 0
  reset() {
    this.nodes.length = this.cursor = 0
  }
  plan(from: Vector3, to: Vector3, map: Surfaces | undefined, r: number, now: number) {
    this.reset()
    if (!map || (!map.cells.size && !map.walls.length)) return
    const count = Math.ceil(from.distanceTo(to) / 0.09)
    let clear = true
    for (let j = 1; j <= count; j++) {
      if (map.occupied(this.sample.lerpVectors(from, to, j / count), r + 0.04, now)) {
        clear = false
        break
      }
    }
    if (clear) return
    const { parent, queue, sample } = this
    const at = (id: number) =>
      sample.set(
        from.x + ((id % width) - centre) * spacing,
        from.y,
        from.z + (Math.floor(id / width) - centre) * spacing,
      )
    parent.fill(-1)
    parent[start] = start
    let head = 0,
      tail = 1,
      best = start,
      distance = from.distanceToSquared(to)
    queue[0] = start
    while (head < tail) {
      const id = queue[head++]
      const d = at(id).distanceToSquared(to)
      if (d < distance) {
        distance = d
        best = id
      }
      if (d - (from.y - to.y) ** 2 < 0.021) break
      for (const step of directions) {
        const next = id + step
        if (parent[next] !== -1 || Math.abs((next % width) - (id % width)) > 1) continue
        parent[next] = -2
        if (map.occupied(at(next), r + 0.06, now)) continue
        parent[next] = id
        queue[tail++] = next
      }
    }
    if (best === start) {
      this.nodes.push(from.clone())
      return
    }
    // Only turn at grid corners. Stop at the nearest reachable cell if the goal is solid.
    let prev = -1
    for (let id = best; id !== start; id = parent[id]) {
      if (prev === -1 || prev - id !== id - parent[id]) this.nodes.push(at(id).clone())
      prev = id
    }
    this.nodes.reverse()
    const last = this.nodes[this.nodes.length - 1]
    if (!map.occupied(this.sample.copy(last).setY(to.y), r + 0.04, now)) last.y = to.y
  }
  next(p: Vector3, goal: Vector3) {
    while (
      this.cursor + 1 < this.nodes.length &&
      p.distanceToSquared(this.nodes[this.cursor]) < 0.018
    )
      this.cursor++
    return this.nodes[this.cursor] ?? goal
  }
}
