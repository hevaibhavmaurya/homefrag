import type { Vector3 } from 'three'

import { Vector3 as V, MathUtils } from 'three'
import { MATCH } from '../../../packages/content/index.ts'
import type { Surfaces } from '../../../packages/roommap/surfaces.ts'

// Keep a breadcrumb only after a real displacement. Looking around never
// changes the patrol centre. The drone can retrace bends when the player leaves.
import { FlightPath } from './route.ts'
export class Patrol {
  private path = new FlightPath()
  private evade = false
  private retry = 0
  private route = Array.from({ length: 96 }, () => new V())
  private count = 0
  private cursor = 0
  private p = new V()
  private home = new V()
  private velocity = new V()
  private acceleration = new V()
  private goal = new V()
  private next = new V()
  private offset = new V()
  private clock = 0
  private accumulator = 0
  private yaw = 0
  private spin = 0
  private pitch = 0
  private bank = 0
  private approach = 0
  private waypoint = 0
  private change = 0
  private falling = false
  private impactTime = 0
  private anchor = new V()
  reset() {
    this.approach = 0
    this.path.reset()
    this.evade = false
    this.retry = 0
    this.count = 0
    this.cursor = 0
    this.clock =
      this.accumulator =
      this.spin =
      this.bank =
      this.pitch =
      this.waypoint =
      this.change =
        0
    this.falling = false
    this.velocity.setScalar(0)
  }
  push(direction: V, force: number) {
    this.velocity.addScaledVector(direction, force)
    this.spin += force
  }
  impact(eye: Vector3, forward: Vector3, radius: number) {
    this.offset.subVectors(this.p, eye)
    const side = (this.offset.x * forward.z - this.offset.z * forward.x) / radius
    this.spin += MathUtils.clamp(side * 6, -5, 5)
    this.velocity.addScaledVector(forward, 0.26 / radius)
    this.velocity.y += 0.3
    this.evade = true
    this.change = this.clock
  }
  update(
    body: import('three').Object3D,
    dt: number,
    base: Vector3,
    right: Vector3,
    eye: Vector3,
    radius: number,
    drift: number,
    alive: boolean,
    map?: Surfaces,
    now = 0,
    facing?: Vector3,
  ) {
    if (!this.count) {
      this.anchor.copy(base)
      this.home.copy(base)
      this.route[this.count++].copy(eye)
      this.yaw = Math.atan2(eye.x - base.x, eye.z - base.z)
      this.p.copy(base)
      this.p.y += MathUtils.clamp(eye.y - base.y - 0.12, radius + 0.24, 1.35)
      if (map && (map.occupied(this.p, radius, now) || map.blocked(eye, this.p, now))) {
        for (let k = 1; k <= 28; k++) {
          const angle = k * 2.4,
            r = 0.36 * Math.sqrt(k)
          this.next.copy(this.p)
          this.next.x += Math.cos(angle) * r
          this.next.z += Math.sin(angle) * r
          if (!map.occupied(this.next, radius + 0.05, now) && !map.blocked(eye, this.next, now)) {
            this.p.copy(this.next)
            this.home.copy(this.next).setY(base.y)
            break
          }
        }
      }
    }
    // Only the tracking system's anchor correction can move the whole world.
    this.offset.subVectors(base, this.anchor)
    this.p.add(this.offset)
    this.home.add(this.offset)
    this.goal.add(this.offset)
    this.anchor.copy(base)
    if (eye.distanceToSquared(this.route[this.count - 1]) > 0.36) {
      if (this.count === this.route.length) {
        const old = this.route.shift()!
        this.route.push(old)
        this.count--
        this.cursor = Math.max(0, this.cursor - 1)
      }
      this.route[this.count++].copy(eye)
    }
    if (!alive && !this.falling) {
      this.falling = true
      this.impactTime = this.clock
      this.spin = 6
    }
    if (alive && this.falling) {
      this.evade = false
      this.falling = false
      this.velocity.setScalar(0)
      this.spin = this.bank = this.pitch = this.change = 0
      // Choose a free entry lane once per life. Keep its world position
      // fixed when the player turns, and try alternate lanes around cover.
      if (facing) {
        const forward = Math.atan2(facing.x, facing.z)
        const entry = ++this.approach
        for (let n = 0; n < 12; n++) {
          const angle =
            forward + (entry * Math.PI) / 2 + ((n % 2 ? 1 : -1) * Math.ceil(n / 2) * Math.PI) / 6
          const r = 2.15 + radius + 0.28 * Math.sin(entry * 1.7)
          this.next.set(
            eye.x + r * Math.sin(angle),
            base.y + 1.14 + 0.22 * Math.cos(entry * 2),
            eye.z + r * Math.cos(angle),
          )
          if (
            map &&
            (map.occupied(this.next, radius + 0.08, now) || map.blocked(eye, this.next, now))
          )
            continue
          this.home.copy(this.next).setY(base.y)
          this.cursor = this.count - 1
          break
        }
      }
      this.p.copy(this.home)
      this.p.y = base.y + 1.14 + 0.22 * Math.cos(this.approach * 2)
      this.yaw = Math.atan2(eye.x - this.p.x, eye.z - this.p.z)
      this.goal.copy(this.p)
      this.path.reset()
      this.retry = 0
    }
    const h = MATCH.step
    this.accumulator += dt
    while (this.accumulator + 1e-10 >= h) {
      this.accumulator -= h
      this.clock += h
      if (this.falling) {
        this.velocity.y -= 9.81 * h
        this.bank += h * this.spin
        this.pitch += h * 3
      } else {
        if (
          this.count - this.cursor >= 5 &&
          this.home.distanceTo(eye) > 3.6 &&
          this.clock > 4 &&
          this.p.distanceTo(this.home) < 2
        ) {
          const trail = this.route[this.cursor++]
          this.home.set(trail.x, base.y, trail.z)
          this.change = 0
        }
        if (this.change <= this.clock) {
          const phase = this.waypoint++ * 2.39996
          const span = this.waypoint === 1 ? 0 : Math.min(1.35, 0.52 + drift * 0.68)
          this.goal.copy(this.home).addScaledVector(right, Math.sin(phase) * span)
          this.goal.x -= right.z * Math.cos(phase) * span * 0.7
          this.goal.z += right.x * Math.cos(phase) * span * 0.7
          this.goal.y =
            this.waypoint === 1 ? this.p.y : base.y + 1.14 + 0.33 * Math.sin(phase * 1.7)
          this.change = this.clock + (this.waypoint === 1 ? 4 : 1.55 + 0.6 / drift)
          if (this.evade) {
            this.evade = false
            // After a hit, seek a nearby screened point before rejoining the patrol.
            for (let k = 0; k < 12; k++) {
              const theta = phase + (k * Math.PI) / 6
              this.next.copy(this.p)
              this.next.x += Math.cos(theta) * 1.15
              this.next.z += Math.sin(theta) * 1.15
              if (map?.blocked(eye, this.next, now) && !map.occupied(this.next, radius, now)) {
                this.goal.copy(this.next)
                break
              }
            }
          } else if (map && this.waypoint > 1 && map.blocked(eye, this.p, now)) {
            // The player is behind cover. Fly to a real opening to see them.
            for (let k = 0; k < 16; k++) {
              const theta = phase + k * 2.39996,
                r = 0.5 + 0.09 * k
              this.next.set(
                this.home.x + Math.cos(theta) * r,
                this.goal.y,
                this.home.z + Math.sin(theta) * r,
              )
              if (
                !map.occupied(this.next, radius + 0.05, now) &&
                !map.blocked(eye, this.next, now)
              ) {
                this.goal.copy(this.next)
                break
              }
            }
          }
          this.path.plan(this.p, this.goal, map, radius, now)
          this.retry = this.clock + 0.45
        }
        this.acceleration
          .subVectors(this.path.next(this.p, this.goal), this.p)
          .multiplyScalar(5)
          .addScaledVector(this.velocity, -3.1)
          .clampLength(0, 2 + drift * 2)
        this.velocity.addScaledVector(this.acceleration, h).clampLength(0, 0.68 + drift)
        const targetYaw = Math.atan2(eye.x - this.p.x, eye.z - this.p.z)
        const turn = targetYaw - this.yaw
        this.yaw += MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -h * 1.8, h * 1.8)
        this.bank += (-this.acceleration.dot(right) * 0.089 - this.bank) * 0.12
        this.pitch +=
          ((this.acceleration.z * right.x - this.acceleration.x * right.z) * 0.06 - this.pitch) *
          0.12
        this.spin *= 0.94
      }
      this.yaw += this.spin * h
      this.next.copy(this.p).addScaledVector(this.velocity, h)
      if (map?.occupied(this.next, radius, now)) {
        this.velocity.multiplyScalar(-0.32)
        if (!this.falling && this.clock >= this.retry) {
          this.path.plan(this.p, this.goal, map, radius, now)
          this.retry = this.clock + 0.45
        }
      } else this.p.copy(this.next)
      const floor = base.y + (this.falling ? 0.065 : radius + 0.11)
      if (this.p.y < floor) {
        this.p.y = floor
        this.velocity.setScalar(0)
        if (this.falling) this.spin = 0
      }
    }
    body.position.copy(this.p)
    body.rotation.set(this.pitch, this.yaw, this.bank, 'YXZ')
    return !this.falling || this.clock - this.impactTime < 0.85
  }
}

// Accept a sequence of horizontal hits, rejecting walls and isolated depth spikes.
export class FloorScan {
  private start = 0
  private last = 0
  private level = 0
  reset() {
    this.last = 0
    this.start = 0
  }
  accept(now: number, height: number, up: number) {
    if (up < 0.94 || height < 0.55 || height > 2.35) {
      this.reset()
      return false
    }
    if (!this.last || now - this.last > 350 || Math.abs(height - this.level) > 0.12) {
      this.start = now
      this.level = height
    }
    this.last = now
    return now - this.start >= 750
  }
}
