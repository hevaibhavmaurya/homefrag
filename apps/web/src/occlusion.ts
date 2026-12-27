import * as T from 'three'
import { depthAt } from '../../../packages/roommap/depth.ts'
import type { Surfaces } from '../../../packages/roommap/surfaces.ts'

// Real surfaces are drawn into the depth buffer only, so anything virtual is
// cut off along the true edge of a wall and the camera picture stays untouched.
const ORDER = -1000
const W = 80,
  H = 45,
  UNKNOWN = 100

// Draw the held weapon first. A nearby wall must never cut into it.
export function drawFirst(root: T.Object3D) {
  root.traverse((o) => {
    o.renderOrder = ORDER - 1
  })
}

export class DepthMask {
  private data = new Uint16Array(W * H)
  private map = new T.DataTexture(this.data, W, H, T.RedFormat, T.HalfFloatType)
  mesh: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  constructor(scene: T.Scene) {
    this.map.minFilter = this.map.magFilter = T.LinearFilter
    this.mesh = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { map: { value: this.map } },
        colorWrite: false,
        vertexShader: `
          varying vec2 at;
          varying vec2 lens;
          void main(){
            at=vec2(.5+.5*position.x,.5-.5*position.y);
            lens=vec2(projectionMatrix[2][2],projectionMatrix[3][2]);
            gl_Position=vec4(position.xy,0.,1.);
          }`,
        fragmentShader: `
          uniform sampler2D map;
          varying vec2 at;
          varying vec2 lens;
          void main(){
            float d=texture2D(map,at).r;
            if(d>20.) discard;
            // Allow for sensor noise, which grows with range.
            d=d*1.03+.04;
            gl_FragDepth=clamp(.5+.5*(lens.y-lens.x*d)/d,0.,1.);
            gl_FragColor=vec4(0.);
          }`,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = ORDER
    this.mesh.visible = false
    scene.add(this.mesh)
  }
  update(info: XRCPUDepthInformation | null | undefined) {
    this.mesh.visible = !!info
    if (!info) return
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        this.data[y * W + x] = T.DataUtils.toHalfFloat(
          depthAt(info, (x + 0.5) / W, (y + 0.5) / H) || UNKNOWN,
        )
    this.map.needsUpdate = true
  }
  dispose() {
    this.map.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

// Marked walls work on every phone, including ones without a depth sensor.
export class WallMask {
  private points = new T.BufferAttribute(new Float32Array(16 * 18), 3)
  mesh = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide }),
  )
  constructor(scene: T.Scene) {
    this.mesh.geometry.setAttribute('position', this.points)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = ORDER
    scene.add(this.mesh)
  }
  update({ walls }: Surfaces) {
    this.mesh.visible = walls.length > 0
    let i = 0
    for (const { a, b, height } of walls.slice(0, 16))
      for (const [p, up] of [
        [a, 0],
        [b, 0],
        [b, height],
        [a, 0],
        [b, height],
        [a, height],
      ] as const)
        this.points.setXYZ(i++, p.x, p.y + up, p.z)
    this.mesh.geometry.setDrawRange(0, i)
    this.points.needsUpdate = true
  }
  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
