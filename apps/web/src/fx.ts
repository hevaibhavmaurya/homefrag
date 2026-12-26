// Explosions, tracers and flashes. Everything is pooled so nothing is created mid-fight.
import type { Surfaces } from '../../../packages/roommap/surfaces.ts'
import * as T from 'three'
import { glowSprite, MAT } from './models.ts'

import blastUrl from './media/explosion-6x6.webp'
const atlas = new T.TextureLoader().load(blastUrl)
atlas.colorSpace = T.SRGBColorSpace
atlas.generateMipmaps = false
atlas.minFilter = T.LinearFilter
const SHARDS = 90,
  SPARKS = 26,
  TRACERS = 14,
  BLASTS = 6
const m4 = new T.Matrix4(),
  q = new T.Quaternion(),
  e = new T.Euler(),
  s3 = new T.Vector3(),
  v = new T.Vector3()
const HIDE = new T.Matrix4().makeScale(0, 0, 0)

export class Fx {
  shards: { life: number; p: T.Vector3; v: T.Vector3; r: T.Vector3; w: T.Vector3; s: number }[]
  next
  mesh
  glows
  tracers
  blasts
  constructor(scene: T.Scene) {
    this.shards = []
    this.next = 0
    this.mesh = new T.InstancedMesh(
      new T.BoxGeometry(1, 0.5, 0.25),
      new T.MeshStandardMaterial({ roughness: 0.4, metalness: 0.4 }),
      SHARDS,
    )
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    for (let i = 0; i < SHARDS; i++) {
      this.shards.push({
        life: 0,
        p: new T.Vector3(),
        v: new T.Vector3(),
        r: new T.Vector3(),
        w: new T.Vector3(),
        s: 1,
      })
      this.mesh.setMatrixAt(i, HIDE)
      this.mesh.setColorAt(i, new T.Color(1, 1, 1))
    }
    scene.add(this.mesh)

    this.glows = Array.from({ length: SPARKS }, () => {
      const o = glowSprite(0xffffff, 1)
      o.visible = false
      scene.add(o)
      return { o, life: 0, max: 1, size: 1, grow: 0 }
    })
    const tg = new T.CylinderGeometry(1, 1, 1, 6, 1, true)
    tg.rotateX(Math.PI / 2)
    this.tracers = Array.from({ length: TRACERS }, () => {
      const o = new T.Mesh(
        tg,
        new T.MeshBasicMaterial({
          color: 0xffd866,
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      o.visible = false
      scene.add(o)
      return { o, life: 0 }
    })
    this.blasts = Array.from({ length: BLASTS }, () => {
      const map = atlas.clone()
      map.repeat.set(1 / 6, 1 / 6)
      const o = new T.Sprite(new T.SpriteMaterial({ map, depthWrite: false, toneMapped: false }))
      o.visible = false
      scene.add(o)
      return { o, map, life: 0, size: 1 }
    })
  }

  clear() {
    for (const list of [this.glows, this.blasts, this.tracers])
      for (const item of list) {
        item.life = 0
        item.o.visible = false
      }
    this.shards.forEach((item, i) => {
      item.life = 0
      this.mesh.setMatrixAt(i, HIDE)
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }

  flash(pos: T.Vector3, color: number, size: number, life = 0.12, grow = 0) {
    const g = this.glows.find((x) => x.life <= 0)
    if (!g) return
    g.o.position.copy(pos)
    g.o.material.color.set(color)
    g.life = g.max = life
    g.size = size
    g.grow = grow
    g.o.visible = true
    g.o.scale.setScalar(size)
    g.o.material.opacity = 1
  }
  tracer(from: T.Vector3, to: T.Vector3, width = 0.006) {
    const t = this.tracers.find((x) => x.life <= 0)
    if (!t) return
    t.o.position.copy(from).add(to).multiplyScalar(0.5)
    t.o.lookAt(to)
    t.o.scale.set(width, width, from.distanceTo(to))
    t.life = 0.09
    t.o.visible = true
  }
  burst(pos: T.Vector3, color: number, count: number, speed: number, size: number) {
    const c = new T.Color(color),
      dark = MAT.dark.color
    for (let i = 0; i < count; i++) {
      const k = this.next
      this.next = (this.next + 1) % SHARDS
      const p = this.shards[k]
      p.p.copy(pos)
      p.v
        .set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(speed * (0.4 + Math.random()))
      p.r.set(Math.random() * 6, Math.random() * 6, 0)
      p.w.set(Math.random() * 14 - 7, Math.random() * 14 - 7, 0)
      p.s = size * (0.5 + Math.random())
      p.life = 0.6 + Math.random() * 0.6
      this.mesh.setColorAt(k, i % 3 ? c : dark)
    }
    this.mesh.instanceColor!.needsUpdate = true
  }
  explode(pos: T.Vector3, color: number, scale = 1) {
    this.burst(
      pos,
      color,
      Math.round(14 * Math.min(scale, 2.4)),
      2.1 * Math.sqrt(scale),
      0.055 * scale,
    )
    this.flash(pos, 0xffe2a8, 0.95 * scale, 0.18, 1)
    this.flash(pos, 0xff6a20, 1.0 * scale, 0.4, 0.8)
    const r = this.blasts.find((x) => x.life <= 0)
    if (r) {
      r.life = 1.6
      r.size = 1.08 * scale
      r.o.position.copy(pos)
      r.o.material.rotation = Math.random() * 0.45 - 0.225
      r.map.offset.set(0, 5 / 6)
      r.o.material.opacity = 1
      r.o.scale.setScalar(0.16 * r.size)
      r.o.visible = true
    }
  }

  update(dt: number, floor = -1.42, map?: Surfaces, now = 0) {
    let dirty = false
    this.shards.forEach((p, i) => {
      if (p.life <= 0) return
      dirty = true
      p.life -= dt
      if (p.life <= 0) {
        this.mesh.setMatrixAt(i, HIDE)
        return
      }
      p.v.y -= 9.81 * dt
      if (map) {
        const steps = Math.min(8, Math.max(1, Math.ceil((p.v.length() * dt) / 0.06)))
        for (let j = 0; j < steps; j++) {
          v.copy(p.p).addScaledVector(p.v, dt / steps)
          if (map.occupied(v, 0.014, now)) {
            p.v.multiplyScalar(-0.32)
            break
          }
          p.p.copy(v)
        }
      } else p.p.addScaledVector(p.v, dt)
      if (p.p.y < floor) {
        p.p.y = floor
        p.v.y *= -0.35
        p.v.x *= 0.6
        p.v.z *= 0.6
      }
      p.r.addScaledVector(p.w, dt)
      e.set(p.r.x, p.r.y, 0)
      const k = p.s * Math.min(1, p.life * 4)
      this.mesh.setMatrixAt(i, m4.compose(p.p, q.setFromEuler(e), s3.set(k, k, k)))
    })
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true
    for (const g of this.glows)
      if (g.life > 0) {
        g.life -= dt
        const k = Math.max(0, g.life / g.max)
        g.o.material.opacity = k
        g.o.scale.setScalar(g.size * (1 + g.grow * (1 - k)))
        g.o.visible = g.life > 0
      }
    for (const t of this.tracers)
      if (t.life > 0) {
        t.life -= dt
        t.o.material.opacity = Math.max(0, t.life / 0.09)
        t.o.visible = t.life > 0
      }
    for (const r of this.blasts)
      if (r.life > 0) {
        r.life -= dt
        const age = 1.6 - r.life
        const frame = Math.min(35, Math.floor(age < 0.42 ? age * 40 : 16.8 + (age - 0.42) * 16))
        r.map.offset.set((frame % 6) / 6, (5 - Math.floor(frame / 6)) / 6)
        r.o.scale.setScalar(r.size * (0.23 + 0.7 * (1 - Math.exp(-age * 12)) + age * 0.28))
        r.o.position.y += dt * 0.31 * r.size
        r.o.material.opacity = Math.max(0, Math.min(1, r.life * 1.7))
        r.o.visible = r.life > 0
      }
  }
}
