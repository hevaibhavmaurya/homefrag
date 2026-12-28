import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Object3D, Vector3 } from 'three'
import { waveRules } from '../../../packages/content/index.ts'
import { AnchoredWaves } from '../../../packages/sim/anchored.ts'
import { Patrol } from '../src/flight.ts'
import { Incoming } from '../src/incoming.ts'
import { cameraZone } from '../../../packages/tracking/identity.ts'
import { Tracks } from '../../../packages/tracking/tracks.ts'
test('Later waves raise durability and attack tempo without removing charge time', () => {
  const w = new AnchoredWaves(0)
  const first = w.health
  w.queue = []
  w.damage(999)
  w.tick(2, false)
  assert.ok(w.health > first)
  w.attack = 0
  w.tick(0.01, true)
  assert.ok(w.attack < w.enemy.fireEvery[0] && w.attack > w.enemy.charge)
  assert.ok(waveRules(10).tempo > waveRules(2).tempo)
})
test('Respawns cover four bearings around the player', () => {
  const patrol = new Patrol(),
    drone = new Object3D(),
    floor = new Vector3(0, -1.4, -3)
  const step = (alive) =>
    patrol.update(
      drone,
      0.016,
      floor,
      new Vector3(1, 0, 0),
      new Vector3(),
      0.2,
      1,
      alive,
      undefined,
      0,
      new Vector3(0, 0, -1),
    )
  step(true)
  const seen = new Set()
  for (let i = 0; i < 4; i++) {
    step(false)
    step(true)
    const { x, z } = drone.position
    seen.add(Math.abs(x) > Math.abs(z) ? (x > 0 ? 'right' : 'left') : z > 0 ? 'rear' : 'front')
  }
  assert.equal(seen.size, 4)
})
test('Incoming rounds have directional exhaust behind the nose', () => {
  const scene = new Scene(),
    pool = new Incoming(scene)
  pool.launch(new Vector3(0, 0, -3), new Vector3(), 3, 10)
  const body = scene.children.find((c) => c.visible)
  assert.ok(body.children.some((c) => c.position.z < -0.09))
})
function arm() {
  const p = []
  for (const [i, x, y] of [
    [11, 0.22, 0.5],
    [13, 0.33, 0.5],
    [15, 0.445, 0.5],
    [17, 0.509, 0.52],
    [19, 0.53, 0.49],
    [21, 0.49, 0.46],
  ])
    p[i] = { x, y, visibility: 1 }
  return p
}
test('Visible hand, fingertips and adjacent background', () => {
  const p = arm()
  assert.equal(cameraZone([p], 1), 'limb')
  for (const i of [17, 19, 21]) p[i].visibility = 0
  assert.equal(cameraZone([p], 1), 'miss')
})
test('A recently matched arm can retain identity briefly, never across two bodies', () => {
  const p = arm(),
    t = new Tracks(),
    shirt = { upper: [150, 10, 10] },
    refs = new Map([[1, shirt]])
  t.update([p], [shirt], refs, 1, 10, true)
  assert.equal(t.update([p], [null], refs, 1, 90, true)[0].seat, 1)
  assert.equal(t.update([p, p], [null, null], refs, 1, 140, true)[0].seat, -1)
  assert.equal(t.update([p], [null], refs, 1, 600, true)[0].seat, -1)
})
import { handPose } from '../src/ballistics.ts'
test('Both muzzle transforms converge on the same sight line', () => {
  const muzzle = (left) => {
    const rig = new Object3D()
    rig.position.set(0.105, -0.115, -0.42)
    rig.rotation.set(0.02, 0.16, -0.06)
    handPose(rig, left)
    return rig.localToWorld(new Vector3(0.02, 0.04, -0.32))
  }
  const l = muzzle(true),
    r = muzzle(false)
  assert.ok(l.x < 0 && r.x > 0)
  assert.equal(l.x, -r.x)
  assert.equal(l.z, r.z)
})

test('Pairing only one team member cannot turn an unidentified hand into their hit', () => {
  const t = new Tracks(),
    p = arm(),
    shirt = { upper: [150, 10, 10] },
    refs = new Map([[1, shirt]])
  t.update([p], [shirt], refs, 1, 10, false)
  assert.equal(t.update([p], [null], refs, 1, 80, false)[0].seat, -1)
})

test('A conflicting shirt or interrupted view cancels recent hand identity in duels', () => {
  const p = arm(),
    shirt = { upper: [150, 10, 10] },
    refs = new Map([[1, shirt]])
  for (const [poses, looks] of [
    [[p], [{ upper: [0, 20, 240] }]],
    [[], []],
    [
      [p, p],
      [shirt, null],
    ],
  ]) {
    const t = new Tracks()
    t.update([p], [shirt], refs, 1, 10, true)
    t.update(poses, looks, refs, 1, 60, true)
    assert.equal(t.update([p], [null], refs, 1, 110, true)[0].seat, -1)
  }
})
