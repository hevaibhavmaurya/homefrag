// Camera-only rooms have no shared origin. Distances are estimates along the
// thrower's ray. Never infer a victim from a seat number alone.
export type Cast = {
  kind: 'frag' | 'smoke'
  owner: number
  target: number
  range: number
  travel: number
  // Distances to the landing point for other seats. Missing entries are untracked.
  distances?: (number | null)[]
  resolved?: boolean
  at: number
}
export const flightMs = 1100
export const cloudMs = 7500
export function separation(c: Cast, viewer: number) {
  return viewer === c.owner
    ? c.travel
    : viewer === c.target
      ? Math.abs(c.range - c.travel)
      : (c.distances?.[viewer] ?? 3.5)
}
export function density(c: Cast, now: number, distance: number) {
  const age = now - c.at - flightMs
  if (c.kind !== 'smoke' || age <= 0 || age >= cloudMs) return 0
  const envelope = Math.min(1, age / 650, (cloudMs - age) / 1850)
  return envelope * Math.max(0, 1 - distance / 6) ** 1.4
}
export function screened(casts: Cast[], now: number, from: number, to: number) {
  return casts.some(
    (c) =>
      density(c, now, Math.min(separation(c, from), separation(c, to))) > 0.48 ||
      (c.range >= c.travel &&
        ((c.owner === from && c.target === to) || (c.owner === to && c.target === from)) &&
        density(c, now, 0) > 0.48),
  )
}

// Signed horizontal offset and forward distance in one phone's camera frame.
// Keep only consecutive, unambiguous samples. This is independent of hit locking.
export type Sighting = { seat: number; x: number; z: number }
export function stableSightings(samples: Sighting[], previous: Sighting[]) {
  return samples.filter(
    (s) =>
      samples.filter((a) => a.seat === s.seat).length === 1 &&
      previous.filter((a) => a.seat === s.seat).length === 1 &&
      previous.some((a) => a.seat === s.seat && Math.hypot(s.x - a.x, s.z - a.z) < 1.25),
  )
}

// Estimate the landing in the viewer's frame when they see both endpoints.
// Otherwise use the thrower's direct observation of the viewer, or the
// distance to a tracked player when the grenade lands at that player's feet.
export function landingDistance(
  c: Cast,
  viewer: number,
  fromThrower: Sighting[],
  fromViewer: Sighting[],
) {
  const seen = fromThrower.find((s) => s.seat === viewer)
  if (seen) return Math.hypot(seen.x, seen.z - c.travel)
  const start = fromViewer.find((s) => s.seat === c.owner)
  const end = fromViewer.find((s) => s.seat === c.target)
  if (!end) return null
  if (start) {
    const dx = end.x - start.x,
      dz = end.z - start.z,
      length = Math.hypot(dx, dz)
    if (length > 0.5)
      return Math.hypot(start.x + (c.travel * dx) / length, start.z + (c.travel * dz) / length)
  }
  return Math.abs(c.range - c.travel) < 0.5 ? Math.hypot(end.x, end.z) : null
}
