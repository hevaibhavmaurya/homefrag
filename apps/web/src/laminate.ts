import * as T from 'three'
import { Parts, iron, carbon, steel, rubber } from './fabrication.ts'

// Cross sections of a laminated furniture mesh, running along the viewer's Z axis.
export function laminate(root: T.Group, p: Parts, mag: Parts) {
  const data = new Uint8Array(512 * 128 * 4)
  let seed = 49
  for (let j = 0; j < 128; j++)
    for (let i = 0; i < 512; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const a = (i / 512) * Math.PI * 2
      const t =
        j + 0.95 * Math.sin(3 * a + j * 0.04) + 2.6 * Math.cos(a - j * 0.06) + Math.sin(j * 0.2 + a)
      const shade =
        1 +
        0.11 * Math.sin(t * 1.4) +
        0.082 * Math.sin(t * 3.2) +
        0.07 * Math.cos(0.28 * t) +
        0.12 * (seed / 4294967296 - 0.5)
      data.set([160 * shade, 77 * shade, 33 * shade, 255], (j * 512 + i) * 4)
    }
  const map = new T.DataTexture(data, 512, 128)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = T.LinearFilter
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.needsUpdate = true
  const wood = new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.00042,
    roughness: 0.46,
    side: T.DoubleSide,
  })
  function shell(rows: number[][]) {
    const geo = new T.PlaneGeometry(1, 1, 24, rows.length - 1)
    rows.forEach(([z, y, w, h], row) => {
      for (let i = 0; i <= 24; i++) {
        const a = (i * Math.PI) / 12,
          s = (x: number) => Math.sign(x) * Math.abs(x) ** 0.66
        geo.attributes.position.setXYZ(row * 25 + i, s(Math.cos(a)) * w, y + s(Math.sin(a)) * h, z)
        geo.attributes.uv.setXY(row * 25 + i, z * 3, i / 24)
      }
    })
    geo.computeVertexNormals()
    root.add(new T.Mesh(geo, wood))
  }
  shell([
    [0.066, 0, 0.019, 0.021],
    [0.084, 0, 0.022, 0.022],
    [0.116, -0.008, 0.018, 0.017],
    [0.135, -0.014, 0.017, 0.017],
    [0.151, -0.012, 0.019, 0.023],
    [0.17, -0.01, 0.022, 0.03],
    [0.22, -0.024, 0.023, 0.041],
    [0.274, -0.035, 0.024, 0.053],
    [0.286, -0.038, 0.023, 0.053],
  ])
  p.box(0.049, 0.109, 0.011, rubber, 0, -0.038, 0.29, 0.004)
  p.box(0.047, 0.048, 0.016, iron, 0, 0, 0.078, 0.004)
  shell([
    [-0.351, -0.006, 0.021, 0.017],
    [-0.334, -0.006, 0.024, 0.021],
    [-0.273, -0.008, 0.028, 0.023],
    [-0.233, -0.01, 0.029, 0.025],
    [-0.207, -0.009, 0.028, 0.024],
    [-0.17, -0.006, 0.024, 0.023],
  ])
  shell([
    [-0.347, 0.025, 0.016, 0.012],
    [-0.323, 0.028, 0.018, 0.014],
    [-0.214, 0.028, 0.018, 0.014],
    [-0.195, 0.025, 0.016, 0.012],
  ])
  for (const z of [-0.35, -0.18]) p.box(0.05, 0.067, 0.012, carbon, 0, 0.005, z, 0.005)
  p.tube(0.012, 0.09, iron, 0, 0.029, -0.388)
  p.link([0, 0.029, -0.419], [0, 0.009, -0.449], 0.012, carbon)
  for (let i = 0; i < 5; i++) p.tube(0.013, 0.004, steel, 0, 0.029, -0.366 - i * 0.009)
  p.box(0.023, 0.037, 0.024, iron, 0, 0.026, -0.514, 0.003)
  p.add(new T.TorusGeometry(0.013, 0.0028, 8, 24), carbon, 0, 0.049, -0.514)
  p.box(0.003, 0.019, 0.004, iron, 0, 0.043, -0.514)
  p.box(0.033, 0.018, 0.063, iron, 0, 0.038, -0.148, 0.003)
  for (const s of [-1, 1]) {
    p.box(0.013, 0.012, 0.016, carbon, s * 0.011, 0.049, -0.117, 0.002)
    p.box(0.003, 0.006, 0.081, steel, s * 0.026, -0.004, -0.063, 0.001)
    for (let i = 0; i < 3; i++)
      p.box(0.003, 0.006, 0.021, rubber, s * 0.022, 0.015, -0.231 - i * 0.033, 0.002)
  }
  // Curved pressed-steel magazine and continuous raised ribs.
  for (let i = 0; i < 17; i++) {
    const a = i * 0.043
    const z = -0.109 - 0.244 * (1 - Math.cos(a)),
      y = -0.047 - 0.244 * Math.sin(a)
    mag.box(0.036, 0.015, 0.07, carbon, 0, y, z, 0.002).rotation.x = a
    if (i === 16) mag.box(0.042, 0.013, 0.076, iron, 0, y, z, 0.002).rotation.x = a
  }
  for (const s of [-1, 1])
    for (const d of [-0.028, -0.014, 0, 0.014, 0.028]) {
      const points = Array.from({ length: 9 }, (_, i) => {
        const a = i * 0.083
        return [s * 0.018, -0.047 - (0.244 + d) * Math.sin(a), -0.353 + (0.244 + d) * Math.cos(a)]
      })
      mag.cable(points, 0.0022, iron)
    }
}
