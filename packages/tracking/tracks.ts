import { bodyScale, visible } from './identity.ts'
import { matchOutfit, type Outfit } from './outfit.ts'
type Body = Parameters<typeof bodyScale>[0]
type Track = { body: Body; scale: number; shirtAt: number; at: number }
export class Tracks {
  private tracks = new Map<number, Track>()
  update(
    poses: Body[],
    looks: (Outfit | null)[],
    refs: Map<number, Outfit>,
    aspect: number,
    at: number,
  ) {
    const ids = looks.map((look) => (look ? matchOutfit(refs, look) : -1))
    for (const [id, t] of this.tracks) if (at - t.at > 450 || !refs.has(id)) this.tracks.delete(id)
    return poses.map((body, i) => {
      const measured = bodyScale(body, aspect)
      const id = ids[i],
        look = looks[i]
      const miss = { seat: -1, scale: measured }
      if (!look || id < 0 || ids.indexOf(id) !== ids.lastIndexOf(id)) {
        if (id >= 0) this.tracks.delete(id)
        return miss
      }
      const prev = this.tracks.get(id)
      const close = (other: Body) => {
        if (!prev) return false
        let matched = 0
        for (const j of [23, 24, 25, 26, 27, 28]) {
          const a = prev.body[j],
            b = other[j]
          if (
            visible(a) &&
            visible(b) &&
            Math.hypot((a.x - b.x) * aspect, a.y - b.y) < prev.scale * 0.27
          )
            matched++
        }
        return matched >= 2
      }
      const continuous = prev && close(body) && !poses.some((other, j) => i !== j && close(other))
      if (!look.upper && (!continuous || at - prev.shirtAt > 1000)) {
        this.tracks.delete(id)
        return miss
      }
      const scale = continuous && measured ? prev.scale * 0.65 + measured * 0.35 : measured
      if (scale) this.tracks.set(id, { body, scale, at, shirtAt: look.upper ? at : prev!.shirtAt })
      return { seat: id, scale }
    })
  }
}
