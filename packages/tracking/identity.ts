import type { Zone } from '../sim/duel.ts'
type Point = { x: number; y: number; visibility?: number }
export function identify(
  poses: Point[][],
  phone: { x: number; y: number },
  width: number,
  height: number,
): Zone {
  const valid = (p?: Point): p is Point => !!p && (p.visibility ?? 0) > 0.65
  const dist = (a: Point, b: Point) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const matches = poses.filter(
    (body) =>
      valid(body[11]) &&
      valid(body[12]) &&
      [0, 13, 14, 23, 24].some((i) => valid(body[i])) &&
      dist(mid(body[11], body[12]), phone) < 0.6,
  )
  if (matches.length !== 1) return 'miss'
  const body = matches[0],
    centre = { x: 0.5, y: 0.5 }
  // A crossing arm or partially visible person may lack both shoulders.
  // Decline ambiguous hits, while allowing spectators away from the reticle.
  if (
    poses.some((other) => other !== body && other.some((p) => valid(p) && dist(centre, p) < 0.16))
  )
    return 'miss'
  if (valid(body[0]) && dist(centre, body[0]) < 0.12) return 'head'
  const shoulders = mid(body[11], body[12])
  if (valid(body[23]) && valid(body[24])) {
    const hips = mid(body[23], body[24])
    if (
      centre.y >= shoulders.y - 0.06 / height &&
      centre.y <= hips.y &&
      Math.abs(centre.x - mid(shoulders, hips).x) * width <
        Math.min(0.25, dist(body[11], body[12]) * 0.53)
    )
      return 'chest'
  }
  return [13, 14, 15, 16, 25, 26, 27, 28].some(
    (i) => valid(body[i]) && dist(centre, body[i]) < 0.09,
  )
    ? 'limb'
    : 'miss'
}

// A private camera duel has exactly one rival. Reject crossing bodies and
// estimate the apparent scale from the span of the two shoulders.
export function cameraZone(poses: Point[][], aspect: number): Zone {
  if (poses.length !== 1) return 'miss'
  const a = poses[0][11],
    b = poses[0][12]
  if (!a || !b || Math.min(a.visibility ?? 0, b.visibility ?? 0) < 0.65) return 'miss'
  const span = Math.hypot((a.x - b.x) * aspect, a.y - b.y)
  if (span < 0.07) return 'miss'
  const h = 0.44 / span
  return identify(poses, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, h * aspect, h)
}
