// Temporary, on-device clothing samples. No face data or images are stored.
type Joint = { x: number; y: number; visibility?: number }
type Colour = [number, number, number]
export type Outfit = { upper?: Colour; lower?: Colour }
export function outfit(
  body: Joint[],
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
): Outfit | null {
  const ok = (i: number) => body[i] && (body[i].visibility ?? 0) > 0.57

  const sample = (pairs: number[][], from: number, to: number, width: number) => {
    const rgb: number[][] = [[], [], []]
    for (const [i, j] of pairs) {
      if (!ok(i) || !ok(j)) continue
      for (let k = 0; k < 6; k++)
        for (let l = -3; l <= 3; l++) {
          const t = from + ((to - from) * k) / 5
          const x = Math.floor(w * (body[i].x * (1 - t) + body[j].x * t + (width * l) / 3))
          const y = Math.floor(h * (body[i].y * (1 - t) + body[j].y * t))
          if (x < 0 || x >= w || y < 0 || y >= h) continue
          for (let c = 0; c < 3; c++) rgb[c].push(pixels[(y * w + x) * 4 + c])
        }
    }
    if (rgb[0].length < 15) return
    return rgb.map((channel) => channel.sort((a, b) => a - b)[channel.length >> 1]) as Colour
  }
  const shirt = ok(11) && ok(12) && ok(23) && ok(24)
  const span = shirt
    ? Math.abs(body[11].x - body[12].x)
    : ok(23) && ok(24)
      ? Math.abs(body[23].x - body[24].x)
      : 0.04
  const middle = (i: number, j: number) => ({
    x: (body[i].x + body[j].x) / 2,
    y: (body[i].y + body[j].y) / 2,
    visibility: 1,
  })
  let upper: Colour | undefined
  if (shirt) {
    body = [...body, middle(11, 12), middle(23, 24)]
    upper = sample([[body.length - 2, body.length - 1]], 0.23, 0.69, span * 0.31)
  }
  // Stay within the visible triangle. Sample between its centre and
  // shoulders, away from the background at the missing corner.
  else if ([11, 12, 23, 24].filter(ok).length === 3) {
    const shoulders = ok(11) && ok(12)
    const pair = shoulders ? [11, 12] : [23, 24]
    const tip = shoulders ? (ok(23) ? 23 : 24) : ok(11) ? 11 : 12
    const width = Math.abs(body[pair[0]].x - body[pair[1]].x)
    body = [...body, middle(pair[0], pair[1])]
    const mid = body.length - 1
    upper = sample([shoulders ? [mid, tip] : [tip, mid]], 0.32, 0.56, width * 0.12)
  }
  const lower = sample(
    [
      [23, 25],
      [24, 26],
    ],
    0.25,
    0.63,
    span * 0.085,
  )
  return upper || lower ? { upper, lower } : null
}
function distance(a: Colour, b: Colour) {
  const avg = (c: Colour) => (c[0] + c[1] + c[2]) / 3
  const diff = avg(a) - avg(b)
  return Math.hypot(...a.map((x, i) => x - b[i] - diff), diff * 0.7)
}
export function difference(a: Outfit, b: Outfit) {
  if (!a.upper || !b.upper) return a.lower && b.lower ? distance(a.lower, b.lower) : Infinity
  const upper = distance(a.upper, b.upper)
  return a.lower && b.lower ? Math.max(upper, distance(a.lower, b.lower) * 0.84) : upper
}
export function matchOutfit(refs: Map<number, Outfit>, sample: Outfit) {
  const choices = Array.from(refs, ([id, ref]) => ({
    id,
    d: difference(ref, sample),
  })).sort((a, b) => a.d - b.d)
  if (!choices.length || choices[0].d > 46 || (choices[1] && choices[1].d - choices[0].d < 16))
    return -1
  return choices[0].id
}
