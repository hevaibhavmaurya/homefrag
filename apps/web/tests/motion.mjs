import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { Aim } from '../src/device.ts'

for (const angle of [0, 90, 270]) {
  test('Phone yaw, pitch and roll at screen orientation ' + angle + ' degrees', (t) => {
    const old = globalThis.screen
    globalThis.screen = { orientation: { angle } }
    t.after(() => {
      if (old) globalThis.screen = old
      else delete globalThis.screen
    })
    const aim = new Aim(),
      q = new Quaternion()
    const forward = (alpha, beta, gamma) => {
      aim.onEvent({ alpha, beta, gamma })
      aim.update(1, q)
      return new Vector3(0, 0, -1).applyQuaternion(q)
    }
    const beta = angle === 0 ? 90 : 0,
      gamma = angle === 0 ? 0 : angle === 90 ? -90 : 90
    const centre = forward(0, beta, gamma)
    assert.ok(centre.z < -0.999)
    for (const sign of [-1, 1]) {
      const yaw = forward(sign * 30, beta, gamma)
      assert.ok(
        Math.abs(yaw.x + sign * 0.5) < 0.001 && Math.abs(yaw.y) < 0.001,
        JSON.stringify(yaw),
      )
      const pitch =
        angle === 0
          ? forward(0, beta + sign * 30, 0)
          : forward(0, 0, gamma + (angle === 90 ? -1 : 1) * sign * 30)
      assert.ok(
        Math.abs(pitch.y - sign * 0.5) < 0.001 && Math.abs(pitch.x) < 0.001,
        JSON.stringify(pitch),
      )
    }
    const roll = angle === 0 ? forward(90, 70, -90) : forward(0, 20, gamma)
    assert.ok(roll.z < -0.999, JSON.stringify(roll))
    aim.recentre()
    aim.update(0.016, q)
    assert.ok(q.angleTo(new Quaternion()) < 0.001)
  })
}

import { PerspectiveCamera, Object3D } from 'three'
import { Patrol, FloorScan } from '../src/flight.ts'
import { cameraFov } from '../src/device.ts'

test('Stable placement rejects walls and isolated hits', () => {
  const floor = new FloorScan()
  assert.equal(floor.accept(100, 1.3, 0.1), false)
  for (let t = 200; t < 1000; t += 100) assert.equal(floor.accept(t, 1.3, 1), false)
  assert.ok(floor.accept(1000, 1.3, 1))
  assert.equal(floor.accept(1100, 1.65, 1), false)
})
test('Room flight is independent of camera movement and projection', () => {
  const base = new Vector3(0, -1.3, -3),
    right = new Vector3(1, 0, 0),
    cam = new PerspectiveCamera(45, 2, 0.01, 50)
  const drone = new Object3D(),
    flight = new Patrol()
  function screen() {
    flight.update(drone, 1 / 60, base, right, cam.position, 0.21, 1, true)
    cam.updateMatrixWorld()
    return drone.position.clone().project(cam)
  }
  assert.equal(screen().x, 0)
  const original = drone.position.clone()
  cam.position.x = 1
  const x = screen().x
  assert.ok(x < 0)
  cam.position.z = 1
  assert.ok(screen().x > x)
  cam.position.setScalar(0)
  cam.rotation.y = 0.3
  assert.ok(screen().x > 0)
  assert.deepEqual(drone.position, original)
})
test('Identical 60 Hz flight at 30 and 120 fps, impact and fall to floor', () => {
  const base = new Vector3(0, -1.3, -3),
    right = new Vector3(1, 0, 0),
    eye = new Vector3()
  const run = (fps) => {
    const drone = new Object3D(),
      flight = new Patrol()
    const tick = (alive = true) => flight.update(drone, 1 / fps, base, right, eye, 0.21, 1, alive)
    for (let i = 0; i < fps * 6; i++) tick()
    const pos = drone.position.clone()
    assert.ok(Math.abs(pos.x) > 0.1)
    flight.impact(eye, new Vector3(0, 0, -1), 0.21)
    for (let i = 0; i < fps; i++) tick(false)
    assert.ok(Math.abs(drone.position.y - base.y - 0.065) < 0.001)
    return pos
  }
  assert.deepEqual(run(30), run(120))
})
test('Cover crop preserves horizontal bearing on a wide screen', () => {
  const aspect = 2.2
  const half = (cameraFov(16 / 9, aspect) * Math.PI) / 360
  assert.ok(Math.abs((Math.atan(Math.tan(half) * aspect) * 180) / Math.PI - 35) < 0.001)
})
import { FlightPath } from '../src/route.ts'
import { Surfaces } from '../../../packages/roommap/surfaces.ts'
test('flight path goes around an occluding wall and reaches open space', () => {
  const map = new Surfaces(),
    path = new FlightPath(),
    p = new Vector3(0, 1, 0),
    goal = new Vector3(0, 1, -2)
  map.addWall({ x: -0.6, y: 0, z: -1 }, { x: 0.6, y: 0, z: -1 })
  path.plan(p, goal, map, 0.18, 0)
  for (let i = 0; i < 200; i++) {
    p.add(path.next(p, goal).clone().sub(p).clampLength(0, 0.04))
    assert.ok(!map.occupied(p, 0.18, 0))
  }
  assert.ok(p.distanceTo(goal) < 0.12)
})

import { Incoming } from '../src/incoming.ts'
import { Scene } from 'three'
test('room fire keeps the launch trajectory and respects movement and cover', () => {
  const scene = new Scene(),
    bolts = new Incoming(scene),
    map = new Surfaces()
  const drone = new Vector3(0, 0, -3),
    eye = new Vector3()
  const shoot = () => bolts.launch(drone, eye, 3, 12)
  shoot()
  assert.equal(bolts.step(0.5, eye, map, 0), 0)
  assert.equal(bolts.step(0.7, eye, map, 700), 12)
  shoot()
  assert.equal(bolts.step(0.5, eye, map, 0), 0)
  assert.equal(bolts.step(0.6, new Vector3(0.68, 0, 0), map, 600), 0)
  assert.equal(bolts.step(1, eye, map, 1600), 0)
  shoot()
  map.addWall(new Vector3(-1, -1, -1.3), new Vector3(1, -1, -1.3))
  assert.equal(bolts.step(1, eye, map, 2000), 0)
  assert.ok(scene.children.every((o) => !o.visible))
  map.clear()
  shoot()
  bolts.clear()
  assert.equal(bolts.step(1, eye, map, 3000), 0)
})

import { exposure, barrelStop } from '../../../packages/roommap/sight.ts'
import { AnchoredWaves } from '../../../packages/sim/anchored.ts'
test('leaning past a wall edge reveals a target gradually', () => {
  const map = new Surfaces(),
    target = { x: 0, y: 1.2, z: -4 }
  map.addWall({ x: -3, y: 0, z: -1 }, { x: 0, y: 0, z: -1 })
  const share = (x) => {
    const eye = { x, y: 1.4, z: 0 }
    return exposure(eye, target, 0.3, (p) => map.blocked(eye, p, 0))
  }
  assert.equal(share(-0.6), 0)
  assert.equal(share(0.6), 1)
  assert.ok(share(0) > 0 && share(0) < 1)
  for (let x = -0.6; x < 0.6; x += 0.05) assert.ok(share(x + 0.05) >= share(x))
})
test('the barrel must clear a corner even when the eye already does', () => {
  const map = new Surfaces(),
    end = { x: 0.2, y: 1.4, z: -4 }
  // Cover on the right, the gun is held right of the eye.
  map.addWall({ x: 0.06, y: 0, z: -0.6 }, { x: 3, y: 0, z: -0.6 })
  const eye = { x: 0, y: 1.4, z: 0 },
    hip = { x: 0.09, y: 1.3, z: -0.4 },
    aimed = { x: 0, y: 1.36, z: -0.4 }
  assert.equal(map.blocked(eye, end, 0), false)
  assert.ok(Math.abs(barrelStop(map, eye, hip, end, 0) - 0.2) < 0.02)
  assert.equal(barrelStop(map, eye, aimed, end, 0), Infinity)
  // A muzzle poked through the wall does not shoot from the far side.
  assert.equal(barrelStop(map, { x: 0.3, y: 1.4, z: -0.3 }, { x: 0.3, y: 1.3, z: -0.8 }, end, 0), 0)
})
test('one noisy depth cell does not stop the barrel, solid furniture does', () => {
  const map = new Surfaces(),
    eye = { x: 0, y: 1, z: 0 },
    muzzle = { x: 0.05, y: 0.95, z: -0.3 },
    end = { x: 0.05, y: 0.95, z: -4 }
  const see = (z) => [0, 100].forEach((t) => map.observe({ x: 0.05, y: 0.95, z }, t))
  see(-0.75)
  assert.equal(barrelStop(map, eye, muzzle, end, 100), Infinity)
  see(-0.65)
  assert.ok(barrelStop(map, eye, muzzle, end, 100) < 0.5)
})
test('a drone needs fresh aim after losing you, but not after a flicker', () => {
  const run = (gap) => {
    const w = new AnchoredWaves(3)
    while (w.attack > 0.1) w.tick(0.05, true)
    for (let t = 0; t < gap; t += 0.05) w.tick(0.05, false)
    let wait = 0
    while (!w.tick(0.05, true)) wait += 0.05
    return wait
  }
  assert.ok(run(0.1) < 0.15)
  assert.ok(run(1) > new AnchoredWaves(3).enemy.charge)
})
test('drones fly to an opening when the player hides', () => {
  const map = new Surfaces(),
    patrol = new Patrol(),
    body = new Object3D(),
    base = new Vector3(0, 0, -2.5),
    right = new Vector3(1, 0, 0),
    eye = new Vector3(0, 1.4, 0)
  const step = (n) => {
    let seen = 0
    for (let i = 0; i < n; i++) {
      patrol.update(body, 1 / 60, base, right, eye, 0.2, 1, true, map, 0)
      if (!map.blocked(eye, body.position, 0)) seen++
      assert.ok(!map.touchesWall(body.position, 0.1))
    }
    return seen
  }
  step(300)
  map.addWall({ x: -0.7, y: 0, z: -1 }, { x: 0.35, y: 0, z: -1 })
  step(240)
  assert.ok(step(900) > 200)
})
