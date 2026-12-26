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
      assert.ok(Math.abs(yaw.x + sign * 0.5) < 0.001 && Math.abs(yaw.y) < 0.001, JSON.stringify(yaw))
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
