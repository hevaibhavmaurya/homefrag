import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// A shared grain and abrasion field keeps the same surface finish at every level of detail.
function finish(weave = false) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const g = canvas.getContext('2d')!,
    data = g.createImageData(512, 512)
  let seed = 11303
  const sample = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < 512 * 512; i++) {
    const x = i % 512,
      y = i >> 9,
      thread = ((x + y) & 15) < 8 ? x : y
    const l = weave ? 156 + Math.sin((thread * Math.PI) / 4) * 40 + sample() * 32 : 176 + sample() * 58
    data.data.set([l, l, l, 255], 4 * i)
  }
  g.putImageData(data, 0, 0)
  if (!weave)
    for (let i = 0; i < 1900; i++) {
      g.strokeStyle = sample() > 0.47 ? 'rgba(255,255,255,.49)' : 'rgba(22,19,14,.24)'
      const x = sample() * 512,
        y = sample() * 512
      g.lineWidth = sample() * 0.9
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + sample() ** 6 * 90, y + sample() * 17 - 8)
      g.stroke()
    }
  const texture = new T.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 4
  return texture
}
const grain = finish(),
  fabric = finish(true)
const brushed = new T.MeshStandardMaterial({
  vertexColors: true,
  map: grain,
  roughnessMap: grain,
  roughness: 0.55,
  metalness: 0.58,
  bumpMap: grain,
  bumpScale: 0.00025,
})
const cloth = new T.MeshStandardMaterial({
  vertexColors: true,
  map: fabric,
  roughness: 0.89,
  metalness: 0.07,
  bumpMap: fabric,
  bumpScale: 0.00045,
})
export const rubber = 0x16191c,
  steel = 0x788188,
  iron = 0x383f43,
  carbon = 0x292e30,
  brass = 0xc5813f,
  signal = 0xe8a034
export class Parts {
  pieces: T.Mesh[] = []
  add(geo: T.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    const o = new T.Mesh(geo, brushed)
    o.position.set(x, y, z)
    o.userData.tint = color
    this.pieces.push(o)
    return o
  }
  box(w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, r = 0) {
    return this.add(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d), c, x, y, z)
  }
  cyl(r: number, h: number, c: number, x = 0, y = 0, z = 0, n = 16, top = r) {
    return this.add(new T.CylinderGeometry(top, r, h, n), c, x, y, z)
  }
  tube(r: number, d: number, c: number, x = 0, y = 0, z = 0, n = 20) {
    const o = this.cyl(r, d, c, x, y, z, n)
    o.rotation.x = Math.PI / 2
    return o
  }
  cable(nodes: number[][], r: number, c: number) {
    return this.add(
      new T.TubeGeometry(new T.CatmullRomCurve3(nodes.map((p) => new T.Vector3(...p))), 10, r, 6),
      c,
    )
  }
  link(a: number[], b: number[], r: number, c: number, r2 = r) {
    const v = new T.Vector3(...a),
      w = new T.Vector3(...b),
      mid = v.clone().lerp(w, 0.5)
    const o = this.cyl(r, w.distanceTo(v), c, mid.x, mid.y, mid.z, 10, r2)
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), w.sub(v).normalize())
    return o
  }
  finish(group: T.Group, textile = false) {
    if (!this.pieces.length) return
    const geometries = this.pieces.map((m) => {
      m.updateMatrix()
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry
      geo.applyMatrix4(m.matrix)
      const n = geo.attributes.position.count,
        values = new Float32Array(n * 3),
        color = new T.Color(m.userData.tint)
      for (let i = 0; i < n; i++) {
        const ao = 0.82 + geo.attributes.normal.getY(i) * 0.16
        values[i * 3] = color.r * ao
        values[i * 3 + 1] = color.g * ao
        values[i * 3 + 2] = color.b * ao
      }
      geo.setAttribute('color', new T.BufferAttribute(values, 3))
      return geo
    })
    const geometry = mergeGeometries(geometries)
    group.add(new T.Mesh(geometry, textile ? cloth : brushed))
    this.pieces = []
  }
}
const decals = new Map<string, T.MeshBasicMaterial>()
export function stencil(parent: T.Group, label: string, w: number, x: number, y: number, z: number) {
  let mat = decals.get(label)
  if (!mat) {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 96
    const ctx = c.getContext('2d')!
    ctx.font = 'bold 72px monospace'
    ctx.fillStyle = '#ede6d2'
    ctx.fillText(label, 5, 72, 500)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    mat = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.82 })
    decals.set(label, mat)
  }
  const o = new T.Mesh(new T.PlaneGeometry(w, (w * 96) / 512), mat)
  o.position.set(x, y, z)
  parent.add(o)
  return o
}
