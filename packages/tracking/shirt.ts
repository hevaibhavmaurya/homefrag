// Coarse clothing labels stay local to the detector. No frames or body landmarks leave the phone.
export const shirts = [
  'Black',
  'White',
  'Red',
  'Blue',
  'Green',
  'Yellow',
  'Purple',
  'Grey',
] as const
export type Shirt = (typeof shirts)[number]
type Landmark = { x: number; y: number; visibility?: number }
export function shirt(
  body: Landmark[],
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
): Shirt | null {
  const [a, b, c, d] = [11, 12, 23, 24].map((i) => body[i])
  if ([a, b, c, d].some((p) => !p || (p.visibility ?? 0) < 0.65)) return null
  if (Math.hypot((a.x - b.x) * w, (a.y - b.y) * h) < 12) return null
  const votes = new Map<Shirt, number>()
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 7; j++) {
      const u = 0.18 + i * 0.106,
        v = 0.24 + j * 0.085
      const at = (k: 'x' | 'y') =>
        (1 - v) * (a[k] * (1 - u) + b[k] * u) + v * (c[k] * (1 - u) + d[k] * u)
      const x = Math.floor(at('x') * w),
        y = Math.floor(at('y') * h)
      if (x < 0 || x >= w || y < 0 || y >= h) continue
      const k = (y * w + x) * 4,
        r = pixels[k],
        g = pixels[k + 1],
        b0 = pixels[k + 2]
      const high = Math.max(r, g, b0),
        low = Math.min(r, g, b0)
      const label: Shirt =
        high < 36
          ? 'Black'
          : high - low < Math.max(17, high * 0.22)
            ? high < 80
              ? 'Black'
              : low > 158
                ? 'White'
                : 'Grey'
            : Math.min(r, b0) > high * 0.68
              ? 'Purple'
              : Math.min(r, g) > high * 0.7
                ? 'Yellow'
                : high === r
                  ? 'Red'
                  : high === g
                    ? 'Green'
                    : 'Blue'
      votes.set(label, (votes.get(label) || 0) + 1)
    }
  for (const [label, n] of votes) if (n >= 33) return label
  return null
}
