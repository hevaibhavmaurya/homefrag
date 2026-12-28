import { viewWidth, viewHeight } from './sideways.ts'
import { closeSession, showSession } from './sessionPanel.ts'
import { layout, restore } from '../../../packages/roommap/layout.ts'
import type { Surfaces } from '../../../packages/roommap/surfaces.ts'
import * as T from 'three'
import { MATCH, reloadSeconds } from '../../../packages/content/index.ts'
import type { AnchoredWaves } from '../../../packages/sim/anchored.ts'
import { Fx } from './fx.ts'
import { sfx, rotors } from './audio.ts'
import { MAT } from './models.ts'
import { save, buzz } from './device.ts'

const wall = document.getElementById('wallAR')!
const undo = document.getElementById('undoAR')!
const guide = document.getElementById('guideAR')!
const bearing = document.getElementById('bearing')!
import { Brass } from './brass.ts'
import { makeDrone } from './models.ts'
import { DRONES } from '../../../packages/content/index.ts'
import { Patrol } from './flight.ts'
const marker = document.getElementById('magLabel')!
const notice = document.getElementById('noticeAR')!

import { Incoming } from './incoming.ts'
import { barrelStop, exposure } from '../../../packages/roommap/sight.ts'
export class RoomGear {
  private port = new T.Vector3()
  private incoming: Incoming
  // Smallest visible share worth drawing. Set near zero where depth trims the edge.
  edge = 0.3
  tick(w: AnchoredWaves, dt: number, visible: boolean, from: T.Vector3, eye: T.Vector3) {
    const shot = w.tick(dt, visible)
    if (shot) {
      this.port.copy(from)
      this.port.y -= shot.radius * 0.46
      if (!this.calm) this.fx.flash(this.port, 0xff872a, 0.22, 0.065)
      this.incoming.launch(
        this.port,
        eye,
        shot.boltSpeed * Math.sqrt(w.rules.tempo),
        Math.round(shot.damage * Math.sqrt(w.rules.tempo)),
      )
      sfx.bolt(0)
    }
  }
  private wing = makeDrone('gnat')
  private flank = new Patrol()
  private base = new T.Vector3()
  private wingHp = 0
  private wingWave = 0
  private drop = new T.Vector3()
  private lastKills = 0
  private dropped = false
  private wingAttack = 0
  private wingHidden = 0
  private wallPoint = new T.Vector3()
  private anchorPoint = new T.Vector3()
  private anchorAxis = new T.Vector3()
  private map: Surfaces
  private corner = new T.Vector3()
  private floorPoint = new T.Vector3()
  private marking = false
  private guideUntil = 0
  private outline = new T.Line(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0xafff78, depthTest: false }),
  )
  private points = new T.BufferAttribute(new Float32Array(15), 3)
  private draw(a: T.Vector3Like, b: T.Vector3Like) {
    this.outline.visible = true
    this.points.setXYZ(0, a.x, a.y + 0.02, a.z)
    this.points.setXYZ(1, b.x, b.y + 0.02, b.z)
    this.points.setXYZ(2, b.x, b.y + 2.4, b.z)
    this.points.setXYZ(3, a.x, a.y + 2.4, a.z)
    this.points.setXYZ(4, a.x, a.y + 0.02, a.z)
    this.points.needsUpdate = true
  }
  private prompt(text: string) {
    guide.textContent = text
    guide.hidden = false
    this.guideUntil = performance.now() + 1450
  }
  private calibrated = false
  private high = 0
  private lastEye = new T.Vector3()
  private stamp = 0
  private wait = 0
  private clearance = 5
  private pull = 0
  unsafe(eye: T.Vector3, now: number) {
    if (!this.calibrated) {
      this.high = eye.y
      this.calibrated = true
      this.stamp = 0
    }
    const dt = now - this.stamp
    if (this.stamp && dt > 0 && dt < 220 && this.lastEye.distanceTo(eye) > 0.11 + 0.0027 * dt)
      this.wait = now + 950
    if (this.stamp && dt > 0 && dt < 150) {
      const d = Math.hypot(eye.x - this.lastEye.x, eye.z - this.lastEye.z)
      this.walking += Math.min(0.08, d) * 8
      this.bob += (Math.min(1, (d * 1000) / dt) - this.bob) * 0.2
    }
    this.lastEye.copy(eye)
    this.stamp = now
    if (Math.abs(eye.y - this.high) > 0.68)
      return 'Height changed · return to a level area or reset'
    return now < this.wait ? 'Position jumped · hold steady to resume' : ''
  }
  private fx: Fx
  private mag = new T.Group()
  private brass: Brass
  private walking = 0
  private bob = 0
  private patrol: Patrol
  private screen = new T.Vector3()
  private hold = 0
  private respawn = 0
  private message = 0
  private calm = save.read().reduced
  private lastClick = 0
  private shots = 0
  private hits = 0
  private finished = false
  private muzzle = new T.Vector3()
  private aimEnd = new T.Vector3()
  private previous = new T.Quaternion()
  private delta = new T.Quaternion()
  private lag = new T.Vector2()
  private first = true
  private flick = !!save.read().flick
  private pitch = 0
  private lastFlick = 0
  pose(gun: T.Object3D, q: T.Quaternion, dt: number, ads: number) {
    this.pull +=
      (T.MathUtils.clamp((0.77 - this.clearance) * 2, 0, 1) - this.pull) * (1 - Math.exp(-16 * dt))
    gun.position.z += this.pull * 0.09
    gun.rotation.x -= this.pull * 0.7
    gun.rotation.z += this.pull * 0.25
    if (this.calm) return
    if (this.first) {
      this.previous.copy(q)
      this.first = false
    }
    this.delta.copy(this.previous).invert().multiply(q)
    this.previous.copy(q)
    const follow = 1 - Math.exp(-dt * 10)
    this.lag.x += (T.MathUtils.clamp(-this.delta.x * 5, -0.125, 0.125) - this.lag.x) * follow
    this.lag.y += (T.MathUtils.clamp(-this.delta.y * 5, -0.14, 0.14) - this.lag.y) * follow
    const weight = 1 - ads * 0.93
    gun.position.y += Math.sin(this.walking * 2) * this.bob * weight * 0.009
    gun.position.x += Math.cos(this.walking) * this.bob * weight * 0.012
    gun.rotation.x += this.lag.x * weight
    gun.rotation.y += this.lag.y * weight
    gun.rotation.z += this.lag.y * weight * 0.45
  }
  private ray = new T.Ray()
  private up = new T.Vector3()
  private right = new T.Vector3()
  private lastReload = 0
  private shotVector = new T.Vector3()
  fire(
    w: AnchoredWaves,
    gun: T.Object3D,
    local: T.Vector3,
    origin: T.Vector3,
    look: T.Vector3,
    q: T.Quaternion,
    target: T.Vector3,
    visible: boolean,
    ads: number,
    kick: number,
    blocked = (p: T.Vector3) => this.map.blocked(origin, p, performance.now()),
  ) {
    if (this.clearance < 0.65) {
      this.prompt('Too close to cover')
      return null
    }
    if (!w.shoot(false)) return null
    const scout = this.wing.g
    this.ray.set(origin, look)
    const flankHit =
      scout.visible &&
      this.wingHp > 0 &&
      this.ray.distanceToPoint(scout.position) <= DRONES.gnat.radius &&
      (!visible ||
        !w.health ||
        this.ray.distanceToPoint(target) > w.enemy.radius ||
        origin.distanceToSquared(scout.position) < origin.distanceToSquared(target))
    if (flankHit) {
      target = scout.position
      visible = true
    }
    const { spread, pellets, damage } = w.gun
    this.right.set(1, 0, 0).applyQuaternion(q)
    this.up.set(0, 1, 0).applyQuaternion(q)
    let strikes = 0
    const now = performance.now()
    // Sights and barrel meet at the target. Cover beside the gun can still stop it.
    gun.localToWorld(this.muzzle.copy(local))
    this.aimEnd.copy(origin).addScaledVector(look, visible ? origin.distanceTo(target) : 5)
    const stop = barrelStop(this.map, origin, this.muzzle, this.aimEnd, now)
    const snagged = Number.isFinite(stop)
    if (snagged) {
      this.wallPoint
        .subVectors(this.aimEnd, this.muzzle)
        .normalize()
        .multiplyScalar(stop)
        .add(this.muzzle)
      this.prompt('Barrel blocked · lean out')
    } else if (guide.textContent!.startsWith('Barrel')) this.guideUntil = 0
    const cone = Math.tan((spread * Math.PI) / 180) * (1 - ads * (pellets > 1 ? 0.12 : 0.72))
    this.ray.origin.copy(origin)
    this.shotVector.copy(look)
    for (let i = 0; i < pellets; i++) {
      const theta = 2.4 * (i + this.shots)
      const r = cone * (pellets > 1 ? Math.sqrt(i / pellets) : Math.sqrt(Math.random()))
      const direction = this.ray.direction
        .copy(look)
        .addScaledVector(this.right, Math.cos(theta) * r)
        .addScaledVector(this.up, Math.sin(theta) * r + kick * 0.045)
        .normalize()
      if (i === 0) this.shotVector.copy(direction)
      if (
        snagged ||
        !visible ||
        !(flankHit ? this.wingHp : w.health) ||
        this.ray.distanceToPoint(target) > (flankHit ? DRONES.gnat.radius : w.enemy.radius)
      )
        continue
      this.ray.closestPointToPoint(target, this.aimEnd)
      if (blocked(this.aimEnd)) continue
      if (!strikes) this.shotVector.copy(direction)
      strikes++
    }
    if (strikes && flankHit) {
      this.flank.impact(origin, look, DRONES.gnat.radius)
      this.hurtScout(w, damage * strikes)
    } else if (strikes) w.damage(damage * strikes)
    this.shot(
      gun,
      local,
      origin,
      this.shotVector,
      target,
      strikes > 0,
      flankHit ? !this.wingHp : !w.health,
      snagged,
    )
    if (flankHit && strikes) sfx.hit()
    return strikes > 0 && !flankHit
  }
  private hurtScout(w: AnchoredWaves, damage: number) {
    if (!this.wingHp) return
    this.wingHp = Math.max(0, this.wingHp - damage)
    if (!this.wingHp) {
      w.kills++
      this.recordDrop(w, this.wing.g.position)
      w.score += DRONES.gnat.score
      this.wing.g.visible = false
      sfx.boom(0)
    }
  }
  private shot(
    gun: T.Object3D,
    local: T.Vector3,
    origin: T.Vector3,
    dir: T.Vector3,
    target: T.Vector3,
    hit: boolean,
    dead: boolean,
    snagged: boolean,
  ) {
    this.shots++
    if (hit) {
      this.hits++
      const mark = document.getElementById('hitAR')!
      mark.animate(
        [
          { opacity: 1, scale: 1.3 },
          { opacity: 0, scale: 0.8 },
        ],
        { duration: 190 },
      )
    }
    buzz(12)
    gun.localToWorld(this.muzzle.copy(local))
    const end = this.aimEnd.copy(origin).addScaledVector(dir, hit ? origin.distanceTo(target) : 6)
    let struck = snagged
    if (snagged) end.copy(this.wallPoint)
    else if (!hit) {
      const reach = this.map.trace(origin, end, performance.now())
      struck = Number.isFinite(reach)
      if (struck) end.copy(origin).addScaledVector(dir, reach)
    }
    if (struck) sfx.clank(0)
    if (!this.calm) {
      this.brass.eject(gun)
      this.fx.flash(this.muzzle, 0xffbb66, 0.18, 0.05)
      this.fx.tracer(this.muzzle, end)
      if (hit) this.fx.burst(end, 0xffce74, 5, 1.2, 0.018)
      if (struck) this.fx.burst(end, 0xc9c2b4, 7, 0.9, 0.014)
      if (hit && dead) this.fx.explode(target, 0xff6c32, 0.85)
    }
  }
  finish(w: AnchoredWaves) {
    if (this.finished) return
    this.finished = true
    rotors(0, 0)
    const old = save.read()
    const record = [
      ...(old.record || []),
      { score: w.score, wave: w.wave, hits: this.hits, shots: this.shots },
    ]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
    const xp = Math.floor(w.score / 10)
    save.write({
      record,
      best: Math.max(w.score, old.best || 0),
      bestWave: Math.max(w.wave, old.bestWave || 0),
      xp: (old.xp || 0) + xp,
    })
    window.dispatchEvent(new Event('roomscore'))
    showSession({
      mode: 'Solo  /  Wave ' + w.wave,
      title: w.score > (old.best || 0) ? 'New best score' : 'Run complete',
      detail: '+' + xp + ' XP',
      stats: [
        ['Score', w.score],
        ['Wave', w.wave],
        ['Drones', w.kills],
        ['Accuracy', Math.round((100 * this.hits) / Math.max(1, this.shots)) + '%'],
      ],
      onPrimary: () => {
        closeSession()
        document.getElementById('mark')!.click()
      },
      onLeave: () => document.getElementById('exit')!.click(),
    })
    sfx.over()
  }
  constructor(scene: T.Scene, map: Surfaces, patrol: Patrol) {
    this.incoming = new Incoming(scene)
    const slot = document.getElementById('slot')!
    let layoutIndex = 0
    slot.textContent = 'Room 1'
    const status = document.getElementById('mapStatus')!
    const key = () => 'homefrag.layout.' + layoutIndex
    document.getElementById('resetRoom')!.onclick = () => {
      document.getElementById('pauseAR')!.click()
      if (this.anchorAxis.lengthSq()) document.getElementById('mark')!.click()
    }
    slot.onclick = () => {
      layoutIndex = (layoutIndex + 1) % 3
      slot.textContent = 'Room ' + (layoutIndex + 1)
      status.textContent = ''
    }
    document.getElementById('saveWalls')!.onclick = () => {
      if (!map.walls.length) {
        status.textContent = 'Mark cover first'
        return
      }
      try {
        localStorage.setItem(key(), JSON.stringify(layout(map, this.anchorPoint, this.anchorAxis)))
        status.textContent = 'Saved ' + map.walls.length + ' walls'
      } catch {
        status.textContent = 'Cannot save'
      }
    }
    document.getElementById('loadWalls')!.onclick = () => {
      try {
        if (
          !this.anchorAxis.lengthSq() ||
          !restore(
            map,
            JSON.parse(localStorage.getItem(key()) || 'null'),
            this.anchorPoint,
            this.anchorAxis,
          )
        )
          throw Error()
        this.marking = false
        wall.textContent = 'Mark cover'
        status.textContent = 'Loaded ' + map.walls.length + ' walls'
      } catch {
        status.textContent = 'Wait for tracking, then choose a room'
      }
    }
    scene.add(this.wing.g)
    this.brass = new Brass(scene)
    this.patrol = patrol
    this.map = map
    this.outline.geometry.setAttribute('position', this.points)
    this.outline.frustumCulled = false
    scene.add(this.outline)
    undo.onclick = () => {
      if (!this.marking) map.walls.pop()
      this.marking = false
      this.outline.visible = false
      wall.textContent = 'Mark cover'
      this.prompt(map.walls.length + ' cover segments')
    }
    wall.onclick = () => {
      if (map.walls.length >= 16) {
        this.prompt('Undo a segment to add more')
        return
      }
      if (!Number.isFinite(this.floorPoint.x)) {
        this.prompt('Aim at the base of a wall')
        return
      }
      if (!this.marking) {
        this.corner.copy(this.floorPoint)
        this.marking = true
        this.guideUntil = 0
        wall.textContent = 'Set other end'
      } else if (map.addWall(this.corner, this.floorPoint)) {
        this.marking = false
        wall.textContent = 'Mark cover'
        this.draw(this.corner, this.floorPoint)
        this.prompt('Cover marked · ' + map.walls.length)
      } else this.prompt('Move at least 25 cm along the wall')
    }
    this.fx = new Fx(scene)
    const body = new T.Mesh(new T.BoxGeometry(0.063, 0.21, 0.09), MAT.dark)
    const cap = new T.Mesh(new T.BoxGeometry(0.07, 0.027, 0.098), MAT.yellow)
    cap.position.y = 0.1
    const ring = new T.Mesh(
      new T.RingGeometry(0.17, 0.18, 36),
      new T.MeshBasicMaterial({ color: 0x9effde, side: T.DoubleSide }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = -0.115
    this.mag.add(body, cap, ring)
    scene.add(this.mag)
    this.reset()
  }
  hide() {
    this.incoming.clear()
    this.wing.g.visible = false
    undo.hidden = wall.hidden = guide.hidden = bearing.hidden = true
    this.outline.visible = false
    this.hold = 0
    marker.hidden = notice.hidden = true
    this.mag.visible = false
  }
  reset() {
    this.hide()
    this.calibrated = this.marking = false
    this.guideUntil = this.wait = this.lastReload = 0
    wall.textContent = 'Mark cover'
    this.anchorAxis.setScalar(0)
    document.getElementById('mapStatus')!.textContent = ''
    this.dropped = false
    this.lastKills = 0
    this.wingWave = this.wingHp = 0
    this.brass.clear()
    this.first = true
    this.lag.set(0, 0)
    this.shots = this.hits = this.lastFlick = 0
    this.finished = false
    document.getElementById('roomResult')!.hidden = true
    this.respawn = this.message = 0
    this.fx.clear()
  }
  private recordDrop(w: AnchoredWaves, p: T.Vector3) {
    if (w.kills === this.lastKills) return
    this.lastKills = w.kills
    if (w.kills % 3 === 0) {
      this.drop.copy(p).sub(this.anchorPoint).setY(0)
      this.dropped = true
      this.respawn = w.elapsed + 0.65
      this.hold = 0
    }
  }
  update(
    w: AnchoredWaves,
    dt: number,
    a: T.Vector3,
    axis: T.Vector3,
    eye: T.Vector3,
    look: T.Vector3,
    projection: T.Matrix4,
    target: T.Vector3,
    firing: boolean,
    blocked?: (p: T.Vector3) => boolean,
  ) {
    this.anchorPoint.copy(a)
    this.anchorAxis.copy(axis)
    this.recordDrop(w, target)
    this.fx.update(dt, a.y + 0.03, this.map, performance.now())
    this.brass.tick(dt, a.y, this.map, eye, axis)
    if (!w.hp) {
      this.hide()
      this.finish(w)
      return
    }
    w.hp = Math.max(0, w.hp - this.incoming.step(dt, eye, this.map, performance.now(), blocked))
    const scout = this.wing.g,
      stats = DRONES.gnat
    if (w.wave > 1 && this.wingWave !== w.wave) {
      this.wingWave = w.wave
      this.wingHp = Math.ceil(stats.health * w.rules.toughness)
      this.wingAttack = 4.6
      this.flank.reset()
    }
    if (this.wingHp) {
      this.base.copy(a).addScaledVector(axis, w.wave % 2 ? 1.12 : -1.12)
      this.flank.update(
        scout,
        dt,
        this.base,
        axis,
        eye,
        stats.radius,
        stats.drift,
        true,
        this.map,
        performance.now(),
      )
      for (const rotor of this.wing.rotors) rotor.rotation.y += dt * 32
      const screen = this.screen.copy(scout.position).applyMatrix4(projection)
      scout.visible =
        Math.abs(screen.x) < 1 &&
        Math.abs(screen.y) < 1 &&
        Math.abs(screen.z) < 1 &&
        exposure(eye, scout.position, stats.radius, (p) =>
          blocked ? blocked(this.wallPoint.copy(p)) : this.map.blocked(eye, p, performance.now()),
        ) >= this.edge &&
        scout.position.distanceToSquared(target) > 0.25
      if (!scout.visible || blocked?.(scout.position)) this.wingHidden += dt
      else {
        if (this.wingHidden > 0.4) this.wingAttack = Math.max(this.wingAttack, 0.9)
        this.wingHidden = 0
        this.wingAttack -= dt
        if (this.wingAttack <= 0) {
          this.incoming.launch(scout.position, eye, stats.boltSpeed, stats.damage)
          this.wingAttack = stats.fireEvery[0] / w.rules.tempo
          sfx.bolt(0)
        }
      }
    }
    const left = w.reload,
      duration = reloadSeconds(w.gun)
    const seat = duration * (w.gun.model === 'haymaker' ? 0.18 : 0.27)
    if (this.lastReload > seat && left <= seat && left > 0) sfx.reloadIn()
    if (
      !w.ammo &&
      w.gun.model !== 'haymaker' &&
      this.lastReload > duration * 0.13 &&
      left <= duration * 0.13 &&
      left > 0
    )
      sfx.rack()
    this.lastReload = left
    wall.hidden = false
    const floorDist = (a.y - eye.y) / look.y
    if (look.y < -0.09 && floorDist > 0.2 && floorDist < 7)
      this.floorPoint.copy(eye).addScaledVector(look, floorDist)
    else this.floorPoint.x = NaN
    const now = performance.now()
    undo.hidden = !this.marking && !this.map.walls.length
    if (this.marking && Number.isFinite(this.floorPoint.x)) this.draw(this.corner, this.floorPoint)
    else if (this.marking || now > this.guideUntil) this.outline.visible = false
    guide.hidden = !this.marking && now > this.guideUntil
    if (this.marking && now > this.guideUntil)
      guide.textContent = 'Aim at the other end on the floor'
    const screen = this.screen.copy(target).applyMatrix4(projection)
    const behind = screen.z > 1
    bearing.hidden =
      !w.health || (!behind && Math.abs(screen.x) < 0.95 && Math.abs(screen.y) < 0.95)
    if (!bearing.hidden) {
      const theta = Math.atan2((behind ? -1 : 1) * screen.x * viewWidth(), screen.y * viewHeight())
      bearing.style.transform =
        'rotate(' + theta + 'rad) translateY(-' + 0.32 * viewHeight() + 'px)'
    }
    this.clearance = 5
    for (let d = 0.15; d < 1; d += 0.05) {
      if (this.map.occupied(this.screen.copy(eye).addScaledVector(look, d), 0.04, now)) {
        this.clearance = d
        break
      }
    }
    if (this.clearance < 0.58 && !this.marking && guide.hidden) {
      guide.hidden = false
      guide.textContent = 'Wall close · lower your phone'
    }
    const pitch = Math.asin(T.MathUtils.clamp(look.y, -1, 1))
    if (
      this.flick &&
      pitch < -0.19 &&
      dt > 0 &&
      this.pitch - pitch > dt * 2.7 &&
      w.elapsed - this.lastFlick > 1 &&
      w.load()
    ) {
      this.lastFlick = w.elapsed
      sfx.reloadOut()
    }
    this.pitch = pitch
    const mag = this.mag
    if (this.dropped) mag.position.copy(a).add(this.drop)
    else mag.position.copy(a).addScaledVector(axis, 0.56)
    mag.position.y += 0.14
    mag.rotation.y = w.elapsed * 1.6
    const p = this.screen.copy(mag.position).applyMatrix4(projection)
    const visible = Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.98 && Math.abs(p.z) < 1
    const near = Math.hypot(eye.x - mag.position.x, eye.z - mag.position.z) < 0.75
    const available = w.elapsed >= this.respawn && (visible || near) && !blocked?.(mag.position)
    mag.visible = available && visible
    marker.hidden = !mag.visible
    if (available) {
      const distance = eye.distanceTo(mag.position)
      marker.style.left = 50 * (1 + p.x) + '%'
      marker.style.top = 50 * (1 - p.y) + '%'
      marker.textContent = distance.toFixed(1) + ' m'
      this.hold =
        visible && Math.hypot((p.x * viewWidth()) / viewHeight(), p.y) < 0.145 ? this.hold + dt : 0
      if ((near || this.hold > 0.38) && w.collect()) {
        this.dropped = false
        this.respawn = w.elapsed + 9
        this.hold = 0
        mag.visible = false
        marker.hidden = true
        this.message = w.elapsed + 1.25
        sfx.pickup()
        if (!w.ammo && w.load()) sfx.reloadOut()
      }
    } else this.hold = 0
    if (firing && !w.ammo && !w.reserve && w.elapsed - this.lastClick > 0.28) {
      sfx.empty()
      this.lastClick = w.elapsed
    }
    const text =
      w.elapsed < this.message
        ? '+1 MAGAZINE'
        : !w.ammo && !w.reserve
          ? 'Move near or aim at a magazine · ' + Math.ceil(MATCH.rescueSeconds - w.dry) + 's'
          : !w.reload && w.ammo <= w.gun.mag * 0.22
            ? 'LOW AMMO'
            : ''
    notice.hidden = !text
    if (text !== notice.textContent) notice.textContent = text
  }
}
