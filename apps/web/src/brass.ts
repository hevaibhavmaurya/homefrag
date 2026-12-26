import * as T from 'three'
import { sfx } from './audio.ts'
import type { Surfaces } from '../../../packages/roommap/surfaces.ts'

// Reuse the same small pool across waves. Bounce sound comes from the
// impact, so firing above a low table sounds different from standing up.
export class Brass {
  private geometry = new T.CylinderGeometry(0.005, 0.0055, 0.026, 9)
  private metal = new T.MeshStandardMaterial({ color: 0xe4b05b, metalness: 0.68, roughness: 0.31 })
  private pool = Array.from({ length: 20 }, () => ({
    mesh: new T.Mesh(this.geometry, this.metal),
    velocity: new T.Vector3(),
    life: 0,
    spin: 0,
  }))
  private cursor = 0
  private q = new T.Quaternion()
  private tmp = new T.Vector3()
  constructor(scene: T.Scene) {
    for (const c of this.pool) {
      c.mesh.visible = false
      scene.add(c.mesh)
    }
  }
  clear() {
    for (const c of this.pool) {
      c.life = 0
      c.mesh.visible = false
    }
  }
  eject(gun: T.Object3D) {
    const c = this.pool[this.cursor++ % this.pool.length]
    gun.localToWorld(c.mesh.position.set(0.035, 0.024, -0.045))
    c.velocity
      .set(0.94 + Math.random() * 0.3, 0.75 + Math.random() * 0.42, 0.16)
      .applyQuaternion(gun.getWorldQuaternion(this.q))
    c.mesh.visible = true
    c.mesh.scale.setScalar(1)
    c.life = 2.6
    c.spin = 14 + Math.random() * 13
  }
  tick(dt: number, floor: number, map: Surfaces, eye: T.Vector3, axis: T.Vector3) {
    for (const c of this.pool) {
      if (c.life <= 0) continue
      const p = c.mesh.position,
        v = c.velocity
      c.life -= dt
      c.mesh.visible = c.life > 0 && !map.blocked(eye, p, performance.now())
      c.mesh.scale.setScalar(Math.max(0, Math.min(1, c.life * 3)))
      if (!c.spin) continue
      const last = p.y
      v.y -= 9.81 * dt
      p.addScaledVector(v, dt)
      c.mesh.rotation.x += c.spin * dt
      c.mesh.rotation.z += c.spin * 0.4 * dt
      if (p.y < floor + 0.006 || map.occupied(p, 0.008, performance.now())) {
        p.y = Math.max(last, floor + 0.006)
        if (v.y < -0.7) sfx.brass(this.tmp.subVectors(p, eye).normalize().dot(axis))
        v.multiplyScalar(0.44)
        v.y = Math.abs(v.y) * 0.7
        if (v.y < 0.38) {
          c.spin = 0
          c.mesh.rotation.x = Math.PI / 2
          c.mesh.rotation.z = 0
          p.y = Math.max(floor + 0.006, p.y - 0.005)
        }
      }
    }
  }
}
