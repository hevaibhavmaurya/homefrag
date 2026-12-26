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
  for (let t = 200; t < 3200; t += 100) assert.equal(floor.accept(t, 1.3, 1), false)
  assert.ok(floor.accept(3200, 1.3, 1))
  assert.equal(floor.accept(3300, 1.65, 1), false)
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
