import { showThrow } from './kit.ts'
import { throwable } from './throwables.ts'
import * as T from 'three'
import { MATCH, ORDNANCE } from '../../../packages/content/index.ts'
import { Throw, blastDamage } from '../../../packages/sim/throw.ts'
import type { Surfaces } from '../../../packages/roommap/surfaces.ts'
import type { AnchoredWaves } from '../../../packages/sim/anchored.ts'
import type { Fx } from './fx.ts'
import type { Patrol } from './flight.ts'
import { sfx } from './audio.ts'

import { smokeVolume } from './volume.ts'
import { save } from './device.ts'
import smokeUrl from './media/smoke-4x1.webp'

const smoke = new T.TextureLoader().load(smokeUrl)
smoke.repeat.set(0.25, 1)
const button = document.getElementById('fragAR') as HTMLButtonElement
const cycle = document.getElementById('cycleAR') as HTMLButtonElement
export class Ordnance {
  private stock = [2, 1, 1]
  private index = 0
  private aiming = false
  private release = false
  private sim = new Throw()
  private preview = new Throw()
  private trajectory = new T.Line(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0xbaff57, transparent: true, opacity: 0.82 }),
  )
  private points = new T.BufferAttribute(new Float32Array(3 * 120), 3)
  private ball = new T.Group()
  private accumulator = 0
  private volume = (save.read().quality ?? 0) >= 3 ? smokeVolume() : null
  private cloud = new T.Group()
  private mist = new T.SpriteMaterial({
    map: smoke,
    transparent: true,
    depthWrite: false,
    color: 0xb2bdc2,
  })
  private haze = 0
  private tip = new T.Vector3()
  private impulse = new T.Vector3()
  private light = new T.PointLight(0xff8b34, 0, 4)
  constructor(scene: T.Scene) {
    this.trajectory.geometry.setAttribute('position', this.points)
    this.trajectory.frustumCulled = false
    this.ball.add(throwable(0), throwable(1), throwable(2))
    for (let i = 0; i < 16; i++) this.cloud.add(new T.Sprite(this.mist))
    if (this.volume) scene.add(this.volume)
    scene.add(this.cloud, this.trajectory, this.ball, this.light)
    this.reset()
    cycle.onclick = () => {
      if (!this.sim.steps && !this.aiming && !this.release) {
        this.index = (this.index + 1) % 3
        showThrow(button, this.index, this.stock[this.index])
      }
    }
    button.dataset.hold = ''
    button.onpointerdown = (e) => {
      button.setPointerCapture(e.pointerId)
      this.aiming = true
      sfx.pin()
    }
    button.onpointerup = () => {
      this.release = this.aiming
      this.aiming = false
    }
    button.onpointercancel = button.onlostpointercapture = () => {
      this.aiming = false
    }
  }
  hide() {
    button.hidden = cycle.hidden = true
    this.aiming =
      this.release =
      this.ball.visible =
      this.cloud.visible =
      this.trajectory.visible =
        false
    if (this.volume) this.volume.visible = false
    this.light.intensity = 0
  }
  reset() {
    this.hide()
    this.stock = [2, 1, 1]
    this.index = this.haze = this.accumulator = this.sim.steps = 0
  }
  update(
    w: AnchoredWaves,
    dt: number,
    floor: number,
    eye: T.Vector3,
    look: T.Vector3,
    axis: T.Vector3,
    target: T.Vector3,
    map: Surfaces,
    now: number,
    fx: Fx,
    patrol: Patrol,
    calm: boolean,
    blast: (p: T.Vector3, kind: string) => void,
  ) {
    const kind = ORDNANCE[this.index],
      sim = this.sim
    this.light.intensity *= Math.exp(-dt * 12)
    button.hidden = cycle.hidden = false
    cycle.disabled = !!sim.steps
    button.disabled = !!sim.steps || !this.stock[this.index]
    if (button.dataset.kind !== kind) button.dataset.kind = kind
    const label = kind + ' ×' + this.stock[this.index]
    if (button.textContent !== label) button.textContent = label
    this.trajectory.visible = this.aiming
    if (this.aiming) {
      const preview = this.preview
      preview.launch(eye, look, floor)
      let n = 0
      while (preview.steps) {
        const p = preview.p
        this.points.setXYZ(n++, p.x, p.y, p.z)
        if (preview.step(map, now) > 0.6) break
      }
      this.trajectory.geometry.setDrawRange(0, n)
      this.points.needsUpdate = true
    }
    const thrown = this.release
    if (this.release) {
      this.release = false
      this.ball.children.forEach((child, i) => (child.visible = i === this.index))
      sim.launch(eye, look, floor)
      this.stock[this.index]--
      this.accumulator = 0
      sfx.toss()
    }
    if (sim.steps) {
      this.accumulator += dt
      while (this.accumulator >= MATCH.step && sim.steps) {
        this.accumulator -= MATCH.step
        if (sim.step(map, now) > 0.7)
          sfx.bounce(this.tip.copy(sim.p).sub(eye).normalize().dot(axis))
      }
      const p = this.ball.position.copy(sim.p)
      this.ball.rotation.x += dt * 12
      this.ball.visible = !!sim.steps && !map.blocked(eye, p, now)
      if (!sim.steps) {
        const d = target.distanceTo(p)
        if (kind === 'Smoke') {
          this.cloud.position.copy(p)
          this.haze = 6
          sfx.hiss()
        } else {
          blast(p, kind)
          sfx.boom(this.tip.copy(p).sub(eye).normalize().dot(axis))
          if (!calm && !map.blocked(eye, p, now)) {
            this.light.position.copy(p)
            this.light.intensity = 5
            if (kind === 'Flash') fx.flash(p, 0xfff9cf, 2, 0.23)
            else {
              fx.explode(p, 0xff9823, 1.7)
              fx.burst(p, 0x756857, 18, 3.8, 0.03)
            }
          }
          if (!map.blocked(p, target, now)) {
            if (kind === 'Flash' && d < 3.5) w.attack += 3
            if (kind === 'Frag') {
              w.damage(blastDamage(d))
              patrol.push(this.impulse.subVectors(target, p).normalize(), Math.max(0, 4 - d * 1.6))
            }
          }
        }
      }
    }
    if (this.haze > 0) {
      this.haze = Math.max(0, this.haze - dt)
      this.cloud.visible = this.haze > 0 && !this.volume
      this.mist.opacity = 0.43 * Math.min(1, this.haze)
      const r = Math.min(1.15, (6 - this.haze) * 0.8)
      if (this.volume) {
        const v = this.volume
        v.position.copy(this.cloud.position)
        v.position.y += 0.68 * r
        v.scale.set(r, 0.76 * r, r)
        v.visible = this.haze > 0 && r > 0.01 && !map.blocked(eye, v.position, now)
        v.material.uniforms.time.value = 6 - this.haze
        v.material.uniforms.fade.value = Math.min(1, this.haze)
      }
      if (!this.volume)
        this.cloud.children.forEach((p, i) => {
          const angle = i * 2.4 + 0.13 * w.elapsed
          p.position.set(
            Math.cos(angle) * (0.29 + 0.08 * (i % 6)) * r,
            (i % 5) * 0.32 * r + 0.1,
            Math.sin(angle) * (0.29 + 0.08 * (i % 6)) * r,
          )
          this.tip.copy(this.cloud.position).add(p.position)
          p.visible =
            !map.blocked(this.cloud.position, this.tip, now) && !map.blocked(eye, this.tip, now)
          p.scale.setScalar((0.94 + 0.22 * Math.sin(i * 2.3 + w.elapsed)) * r)
        })
      this.tip.subVectors(this.cloud.position, eye).y += 0.6
      this.impulse.subVectors(target, eye)
      const t = T.MathUtils.clamp(
        this.tip.dot(this.impulse) / Math.max(0.001, this.impulse.lengthSq()),
        0,
        1,
      )
      if (this.tip.addScaledVector(this.impulse, -t).length() < r) w.attack += dt
    }
    return thrown
  }
}
