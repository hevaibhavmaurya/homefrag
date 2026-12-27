import * as T from 'three'
import { Parts, carbon, steel, iron, rubber } from './fabrication.ts'
const cache: T.Group[] = []
export function throwable(kind: number) {
  if (cache[kind]) return cache[kind].clone()
  const group = new T.Group(),
    p = new Parts()
  const tint = [0xffae35, 0x48edf9, 0xfff2ae][kind]
  if (kind === 0) {
    p.add(new T.SphereGeometry(0.039, 16, 12), rubber).scale.y = 1.14
    for (let row = -2; row <= 2; row++)
      for (let k = 0; k < 10; k++) {
        const theta = (k * Math.PI) / 5,
          r = 0.038 - row * row * 0.0027
        const pad = p.box(
          r * 0.57,
          0.014,
          0.009,
          0x67714a,
          Math.sin(theta) * r,
          row * 0.015,
          Math.cos(theta) * r,
          0.002,
        )
        pad.rotation.set(-row * 0.265, theta, 0, 'YXZ')
      }
  } else {
    p.cyl(0.033, 0.112, kind === 1 ? 0x3e7479 : iron, 0, 0, 0, 20)
    for (const sign of [-1, 1]) {
      p.cyl(0.036, 0.009, carbon, 0, 0.051 * sign, 0, 20)
      p.cyl(0.035, 0.004, steel, 0, 0.044 * sign, 0, 20)
      p.cyl(0.034, 0.008, tint, 0, 0.036 * sign, 0, 20)
    }
    if (kind === 2)
      for (let k = 0; k < 10; k++)
        for (let j = -1; j <= 1; j++) {
          const a = (k * Math.PI) / 5
          p.link(
            [0.031 * Math.sin(a), j * 0.021, 0.031 * Math.cos(a)],
            [0.034 * Math.sin(a), j * 0.021, 0.034 * Math.cos(a)],
            0.006,
            rubber,
          )
        }
    else for (let i = -1; i <= 1; i++) p.cyl(0.0335, 0.005, tint, 0, i * 0.012, 0, 20)
  }
  const y = kind ? 0.058 : 0.041
  p.cyl(0.024, 0.009, tint, 0, y, 0)
  p.cyl(0.017, 0.019, carbon, 0, y + 0.011, 0)
  p.box(0.022, 0.009, 0.052, steel, 0, y + 0.023, 0.008, 0.002)
  p.link([0, y + 0.022, 0.031], [0, -0.013, 0.052], 0.006, iron)
  p.add(new T.TorusGeometry(0.016, 0.002, 6, 18), steel, 0, y + 0.014, -0.033).rotation.y =
    Math.PI / 2
  p.finish(group)
  cache[kind] = group
  return group.clone()
}
