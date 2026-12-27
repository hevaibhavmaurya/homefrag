// Camera-only rooms have no shared origin. Distances are estimates along the
// thrower's ray. Never infer a victim from a seat number alone.
export type Cast = {
  kind: 'frag' | 'smoke'
  owner: number
  target: number
  range: number
  travel: number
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
      : Infinity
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
