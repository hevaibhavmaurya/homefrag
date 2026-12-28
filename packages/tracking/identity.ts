import type { Zone } from '../sim/duel.ts'
type Point = { x: number; y: number; z?: number; visibility?: number }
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

export const visible = (p?: Point): p is Point =>
  !!p && (p.visibility ?? 0) >= 0.65 && Number.isFinite(p.x + p.y)
export function bodyScale(body: Point[], aspect: number) {
  const lengths: number[] = []
  for (const [i, j, m] of [
    [11, 12, 0.44],
    [11, 13, 0.31],
    [12, 14, 0.31],
    [13, 15, 0.26],
    [14, 16, 0.26],
    [11, 23, 0.55],
    [12, 24, 0.55],
    [23, 25, 0.44],
    [24, 26, 0.44],
    [25, 27, 0.43],
    [26, 28, 0.43],
    [7, 8, 0.156],
    [2, 5, 0.064],
  ]) {
    const a = body[i],
      b = body[j]
    if (!visible(a) || !visible(b)) continue
    const scale = Math.hypot((a.x - b.x) * aspect, a.y - b.y) / m
    if (scale > 0.07 && scale < 4) lengths.push(scale)
  }
  // A foreshortened segment underestimates scale. Prefer the upper median.
  return lengths.sort((a, b) => a - b)[Math.floor(lengths.length * 0.6)] || 0
}
type XY = { x: number; y: number }
function closest(a: XY, b: XY) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  return Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / (dx * dx + dy * dy || 1)))
}
function segment(a: XY, b: XY) {
  const t = closest(a, b)
  return Math.hypot(a.x + t * (b.x - a.x), a.y + t * (b.y - a.y))
}
export function cameraZone(
  poses: Point[][],
  aspect: number,
  estimate?: number,
  foreground?: number,
): Zone {
  // A silhouette can veto empty space. It never creates a target.
  if (poses.length !== 1 || (foreground !== undefined && foreground < 0.15)) return 'miss'
  const body = poses[0],
    scale = estimate ?? bodyScale(body, aspect)
  if (!scale) return 'miss'
  const p = body.map((v) =>
    visible(v) ? { x: ((v.x - 0.5) * aspect) / scale, y: (v.y - 0.5) / scale } : null,
  )
  function mean(...ids: number[]) {
    const list = ids.map((i) => p[i]).filter((v): v is XY => !!v)
    if (!list.length) return
    return {
      x: list.reduce((s, v) => s + v.x, 0) / list.length,
      y: list.reduce((s, v) => s + v.y, 0) / list.length,
    }
  }
  const ears = mean(7, 8),
    eyes = mean(2, 5),
    shoulders = mean(11, 12)
  const head =
    (p[7] && p[8] ? ears : null) ?? (eyes ? { x: eyes.x, y: eyes.y + 0.03 } : (p[0] ?? ears))
  const onHead = head && (head.x / 0.105) ** 2 + (head.y / 0.135) ** 2 <= 1
  const neck = head && shoulders && p[11] && p[12] && segment(head, shoulders) < 0.066
  const torso = [p[11], p[12], p[24], p[23]].filter((point): point is XY => !!point)
  let inside = false
  if (torso.length >= 3) {
    for (let i = 0; i < torso.length; i++) {
      const a = torso[i],
        b = torso[(i + 1) % torso.length]
      if (a.y > 0 !== b.y > 0 && a.x - (a.y * (b.x - a.x)) / (b.y - a.y) > 0) inside = !inside
    }
  }
  if (shoulders && p[11] && p[12] && p[23] && p[24] && segment(shoulders, mean(23, 24)!) < 0.105)
    inside = true
  // Depth is in image-width units. Compare at the point of impact, not
  // the middle of the arm, so a raised wrist can shield the face.
  const surface = (onHead ? [0, 2, 5, 7, 8] : [11, 12, 23, 24]).filter(
    (i) => p[i] && Number.isFinite(body[i].z),
  )
  const depth = surface.length
    ? surface.reduce((sum, i) => sum + body[i].z!, 0) / surface.length
    : undefined
  for (const side of [0, 1]) {
    for (const [a, b, r] of [
      [11, 13, 0.068],
      [13, 15, 0.055],
      [15, 17, 0.035],
      [15, 19, 0.039],
      [15, 21, 0.031],
      [17, 19, 0.03],
      [23, 25, 0.088],
      [25, 27, 0.064],
      [27, 29, 0.052],
      [27, 31, 0.052],
      [29, 31, 0.052],
    ]) {
      const u = p[a + side],
        v = p[b + side]
      if (!u || !v) continue
      const distance = segment(u, v)
      // The pose model often places both finger points near the knuckles.
      // Extend only along a coherent open hand, tapering at the fingertips.
      if (distance > r && a === 15 && b === 19 && !inside && !onHead && !neck) {
        const pinky = p[17 + side]
        if (pinky && p[21 + side]) {
          const dx = v.x - u.x,
            dy = v.y - u.y
          const length = Math.hypot(dx, dy)
          const along = (pinky.x - u.x) * dx + (pinky.y - u.y) * dy
          if (
            length >= 0.075 &&
            length < 0.16 &&
            along >= 0.06 * length &&
            Math.hypot(pinky.x - v.x, pinky.y - v.y) < 0.09
          ) {
            const reach = Math.min(0.16, length * 2) / length
            if (segment(v, { x: u.x + dx * reach, y: u.y + dy * reach }) <= 0.03) return 'limb'
          }
        }
      }
      if (distance > r) continue
      if (
        !onHead &&
        !neck &&
        (!inside || (a === 11 && distance < 0.042 && Math.abs(u.x - v.x) > 0.06))
      )
        return 'limb'
      const start = body[a + side].z,
        end = body[b + side].z
      if (depth === undefined || start === undefined || end === undefined) continue
      const t = closest(u, v)
      if (start + t * (end - start) < depth - (0.04 * scale) / aspect) return 'limb'
    }
  }
  return onHead ? 'head' : inside || neck ? 'chest' : 'miss'
}
