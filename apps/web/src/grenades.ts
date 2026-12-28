import { throwable } from './throwables.ts'
import * as T from 'three'
import type { Game } from './game.ts'
import type { RigidBody, World } from '@dimforge/rapier3d-deterministic-compat'
import { MATCH, ORDNANCE } from '../../../packages/content/index.ts'
import { sfx } from './audio.ts'
type Engine = typeof import('@dimforge/rapier3d-deterministic-compat').default
let loading: Promise<Engine> | undefined

export class Grenades {
  index = 0
  stock = [2, 1, 1]
  aim = false
  private engine?: Engine
  private world?: World
  private live: {
    body: RigidBody
    mesh: T.Group
    age: number
    kind: number
  }[] = []
  private haze = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      color: 0xa7adb1,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
    }),
  )
  private dust = 0
  private clouds: { group: T.Group; age: number; material: T.SpriteMaterial }[] = []
  private path = new T.Line(
    new T.BufferGeometry(),
    new T.LineDashedMaterial({ color: 0xffcb35, dashSize: 0.09, gapSize: 0.04 }),
  )
  private points = Array.from({ length: 33 }, () => new T.Vector3())
  private speed = new T.Vector3()
  private start = new T.Vector3()
  readonly game: Game
  constructor(game: Game) {
    this.game = game
    game.scene.add(this.path)
    this.haze.position.z = -0.2
    this.haze.visible = false
    this.haze.renderOrder = 1000
    game.camera.add(this.haze)
    this.path.visible = false
  }
  async load() {
    // The offline build only runs waves, which never use throwable physics.
    if (import.meta.env.MODE === 'standalone' || this.world) return
    const R = (this.engine = await (loading ??=
      import('@dimforge/rapier3d-deterministic-compat').then(async ({ default: r }) => {
        await r.init()
        return r
      })))
    if (this.world) return
    const w = (this.world = new R.World({ x: 0, y: -9.81, z: 0 }))
    w.timestep = MATCH.step
    for (const [x, y, z, a, b, c] of [
      [0, -1.56, 0, 6, 0.1, 6],
      [0, 1.84, 0, 6, 0.1, 6],
      ...[-1, 1].flatMap((i) => [
        [5.6 * i, 0, 0, 0.1, 3, 6],
        [0, 0, 5.6 * i, 6, 3, 0.1],
      ]),
    ]) {
      w.createCollider(
        R.ColliderDesc.cuboid(a, b, c)
          .setTranslation(x, y, z)
          .setRestitution(0.35)
          .setFriction(0.55),
      )
    }
  }
  clear() {
    this.haze.visible = false
    this.dust = 0
    this.stock = [2, 1, 1]
    this.aim = this.path.visible = false
    for (const l of this.live) {
      this.world?.removeRigidBody(l.body)
      this.game.scene.remove(l.mesh)
    }
    for (const c of this.clouds) {
      this.game.scene.remove(c.group)
      c.material.dispose()
    }
    this.live = []
    this.clouds = []
  }
  hold() {
    if (!this.game.range) return
    if (!this.world) {
      this.game.on.toast('Loading physics…')
      this.load().catch(() => this.game.on.toast('Physics unavailable'))
      return
    }
    if (!this.stock[this.index] && !this.game.range) {
      this.game.on.toast('Empty · choose another grenade')
      return
    }
    sfx.pin()
    this.aim = true
    this.preview()
  }
  preview() {
    const d = this.game.camera.getWorldDirection(this.speed)
    this.start.copy(d).multiplyScalar(0.22)
    this.start.y -= 0.08
    d.multiplyScalar(T.MathUtils.clamp(5 + d.y * 4, 2, 8))
    d.y += 1.45
    for (let i = 0; i < this.points.length; i++) {
      const t = i * 0.04,
        p = this.points[i].copy(this.start).addScaledVector(d, t)
      p.y -= 4.905 * t * t
      if (i && this.points[i - 1].y <= -1.43) p.copy(this.points[i - 1])
      p.y = Math.max(-1.43, p.y)
    }
    this.path.geometry.setFromPoints(this.points)
    this.path.geometry.computeBoundingSphere()
    this.path.computeLineDistances()
    this.path.visible = true
  }
  release(cancel = false) {
    if (!this.aim) return
    this.aim = this.path.visible = false
    if (cancel || this.game.state !== 'play' || !this.world || !this.engine) return
    sfx.toss()
    const R = this.engine,
      v = this.speed,
      p = this.start
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setLinvel(v.x, v.y, v.z)
        .setCcdEnabled(true),
    )
    this.world.createCollider(
      R.ColliderDesc.ball(0.03).setMass(0.4).setRestitution(0.46).setFriction(0.5),
      body,
    )
    const mesh = throwable(this.index)
    mesh.position.copy(p)
    this.game.scene.add(mesh)
    this.live.push({ body, mesh, age: 0, kind: this.index })
    if (!this.game.range) this.stock[this.index]--
  }
  step(dt: number) {
    if (this.aim) this.preview()
    if (this.live.length) this.world!.step()
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i]
      const next = l.body.translation()
      if (l.mesh.position.y > next.y && l.body.linvel().y > 0.55)
        sfx.bounce(this.game.panOf(l.mesh.position))
      l.mesh.position.copy(next)
      l.mesh.rotation.x += dt * 11
      if ((l.age += dt) < MATCH.grenadeFuse) continue
      this.world!.removeRigidBody(l.body)
      this.game.scene.remove(l.mesh)
      this.live.splice(i, 1)
      this.blast(l.kind, l.mesh.position)
    }
    this.dust *= Math.exp(-dt * 3.8)
    let opacity = this.dust
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i]
      c.age += dt
      const distance = c.group.position.distanceTo(this.game.camera.position)
      opacity = Math.max(
        opacity,
        0.77 * Math.max(0, 1 - distance / 5) ** 1.4 * Math.min(1, c.age * 2, 6 - c.age),
      )
      c.group.scale.setScalar(Math.min(1, c.age * 1.7))
      c.group.rotation.y += dt * 0.14
      c.material.opacity = 0.52 * Math.min(1, 6 - c.age)
      if (c.age >= 6) {
        this.game.scene.remove(c.group)
        c.material.dispose()
        this.clouds.splice(i, 1)
      }
    }
    this.haze.visible = opacity > 0.005
    this.haze.material.opacity = opacity
  }
  blast(kind: number, p: T.Vector3) {
    const g = this.game
    sfx.boom(g.panOf(p))
    if (ORDNANCE[kind] === 'Smoke') {
      const group = new T.Group(),
        material = new T.SpriteMaterial({
          map: smoke,
          color: 0x858686,
          transparent: true,
          depthWrite: false,
        })
      for (let i = 0; i < 45; i++) {
        const puff = new T.Sprite(material),
          r = 0.83 * Math.random()
        puff.position.set(Math.cos(i * 2.4) * r, Math.random() * (1.15 - r), Math.sin(i * 2.4) * r)
        puff.scale.setScalar(1.4)
        group.add(puff)
      }
      group.position.copy(p)
      g.scene.add(group)
      this.clouds.push({ age: 0, group, material })
      return
    }
    if (kind === 2) {
      for (const d of g.drones)
        if (d.pos.distanceTo(p) < 3.5) {
          d.stun = 3
          d.charge = 0
          d.burst = 0
        }
      g.fx.flash(p, g.calm ? 0x808080 : 0xffeeae, g.calm ? 1 : 4, 0.6)
      if (p.length() < 3.5) g.on.toast('Flash nearby')
      return
    }
    if (!g.calm) this.dust = 0.65 * Math.max(0, 1 - p.length() / 5) ** 2
    g.fx.explode(p, 0xff9823, 2.3)
    for (const d of [...g.drones]) {
      if (d.dead || (d.type === 'overseer' && !d.exposed)) continue
      const n = Math.max(0, 300 * (1 - d.pos.distanceTo(p) / 2.5))
      if (!n) continue
      g.addScore(Math.min(d.hp, n))
      d.hp -= n
      g.on.damage(d.pos, n, false)
      if (d.hp <= 0) g.kill(d)
    }
    if (!g.range && p.length() < 2.5) g.hurt(300 * (1 - p.length() / 2.5), p)
  }
}

import smokeUrl from './media/smoke-4x1.webp'
const smoke = new T.TextureLoader().load(smokeUrl)
smoke.colorSpace = T.SRGBColorSpace
smoke.repeat.set(0.25, 1)
