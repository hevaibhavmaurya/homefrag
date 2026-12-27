import * as T from 'three'
import type { Surfaces } from '../../../packages/roommap/surfaces.ts'

// Each bolt keeps its launch direction. Sweep relative to the moving camera
// so a delayed frame can't skip a crossing or turn a near miss into a hit.
export class Incoming {
  private pool = Array.from({ length: 8 }, () => {
    const mesh = new T.Mesh(
      new T.SphereGeometry(0.044, 10, 8),
      new T.MeshBasicMaterial({ color: 0xffed91 }),
    )
    const halo = new T.Mesh(
      new T.SphereGeometry(0.072, 10, 8),
      new T.MeshBasicMaterial({
        color: 0xff4d12,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    )
    halo.scale.z = 2.4
    mesh.add(halo)
    mesh.visible = false
    return {
      mesh,
      velocity: new T.Vector3(),
      previous: new T.Vector3(),
      damage: 0,
      life: 0,
    }
  })
  private end = new T.Vector3()
  private delta = new T.Vector3()
  private rel = new T.Vector3()
  constructor(scene: T.Scene) {
    for (const b of this.pool) scene.add(b.mesh)
  }
  clear() {
    for (const b of this.pool) {
      b.life = 0
      b.mesh.visible = false
    }
  }
  launch(from: T.Vector3, eye: T.Vector3, speed: number, damage: number) {
    const b = this.pool.find((s) => s.life <= 0)
    if (!b) return
    b.mesh.position.copy(from)
    b.mesh.lookAt(eye)
    b.mesh.visible = true
    b.previous.copy(eye)
    b.velocity.subVectors(eye, from).normalize().multiplyScalar(speed)
    b.damage = damage
    b.life = from.distanceTo(eye) / speed + 1
  }
  step(
    dt: number,
    eye: T.Vector3,
    map: Surfaces,
    now: number,
    blocked?: (p: T.Vector3) => boolean,
  ) {
    let damage = 0
    for (const b of this.pool) {
      if (b.life <= 0) continue
      const start = b.mesh.position
      this.end.copy(start).addScaledVector(b.velocity, dt)
      this.rel.subVectors(start, b.previous)
      this.delta.subVectors(this.end, eye).sub(this.rel)
      const t = T.MathUtils.clamp(-this.rel.dot(this.delta) / (this.delta.lengthSq() || 1), 0, 1)
      const hit = this.rel.addScaledVector(this.delta, t).lengthSq() <= 0.21 ** 2
      if (hit) this.end.lerp(start, 1 - t)
      const impact =
        map.blocked(start, this.end, now) ||
        map.occupied(this.end, 0.045, now) ||
        !!blocked?.(this.end)
      if (!impact && hit) damage += b.damage
      b.life = impact || hit ? 0 : b.life - dt
      b.mesh.visible = b.life > 0
      start.copy(this.end)
      b.previous.copy(eye)
    }
    return damage
  }
}
