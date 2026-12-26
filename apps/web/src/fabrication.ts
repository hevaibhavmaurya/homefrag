import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import steelUrl from './media/steel.webp'
import leatherUrl from './media/leather.webp'

function surface(url: string) {
  const texture = new T.TextureLoader().load(url)
  texture.wrapS = texture.wrapT = T.MirroredRepeatWrapping
  texture.anisotropy = 4
  return texture
}
const grain = surface(steelUrl),
  fabric = surface(leatherUrl)
const brushed = new T.MeshStandardMaterial({
  vertexColors: true,
  map: grain,
  roughnessMap: grain,
  roughness: 0.87,
  metalness: 0.68,
  bumpMap: grain,
  bumpScale: 0.00025,
})
const cloth = new T.MeshStandardMaterial({
  vertexColors: true,
  map: fabric,
  roughness: 0.68,
  metalness: 0.07,
  bumpMap: fabric,
  bumpScale: 0.00145,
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
    return this.add(
      r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d),
      c,
      x,
      y,
      z,
    )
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
        if (textile) {
          const uv = geo.attributes.uv
          uv.setXY(i, uv.getX(i) * 0.24, uv.getY(i) * 0.37)
        }
        const ao = (textile ? 1.48 : 1.32) + geo.attributes.normal.getY(i) * 0.32
        // Preserve real grain scale on the long flat faces of receivers and rails.
        if (!textile && m.geometry.type.includes('Box')) {
          const pos = geo.attributes.position,
            normal = geo.attributes.normal
          const side = Math.abs(normal.getX(i)) > 0.65,
            top = Math.abs(normal.getY(i)) > 0.65
          geo.attributes.uv.setXY(
            i,
            (side || top ? pos.getZ(i) : pos.getX(i)) * 3.5,
            (top ? pos.getX(i) : pos.getY(i)) * 7,
          )
        }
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
export function stencil(
  parent: T.Group,
  label: string,
  w: number,
  x: number,
  y: number,
  z: number,
) {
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
