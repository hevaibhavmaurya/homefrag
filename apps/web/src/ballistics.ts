import * as T from 'three'

// Reflect the local weapon rig before transforming its muzzle into world space.
// The central sight ray stays fixed in both hands. Pose is rebuilt every frame.
export function handPose(rig: T.Object3D, left: boolean) {
  const sign = left ? -1 : 1
  rig.scale.x = sign * Math.abs(rig.scale.x)
  rig.position.x *= sign
  rig.rotation.y *= sign
  rig.rotation.z *= sign
}
const core = new T.CylinderGeometry(0.012, 0.021, 0.14, 8).rotateX(Math.PI / 2)
const trail = new T.ConeGeometry(0.029, 0.38, 8).rotateX(-Math.PI / 2)
const hot = new T.MeshBasicMaterial({ color: 0xfff3ba })
const exhaust = new T.MeshBasicMaterial({
  color: 0xff6a18,
  transparent: true,
  opacity: 0.66,
  blending: T.AdditiveBlending,
  depthWrite: false,
})
export function round() {
  const g = new T.Group()
  const body = new T.Mesh(core, hot),
    tail = new T.Mesh(trail, exhaust)
  body.position.z = -0.07
  tail.position.z = -0.25
  g.add(body, tail)
  return g
}
