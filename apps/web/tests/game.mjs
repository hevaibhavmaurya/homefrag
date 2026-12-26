import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildWave, DRONES, BOSS_EVERY } from '../../../packages/content/index.ts'
test('waves contain known opponents and isolate boss fights', () => {
  for (let i = 1; i <= 50; i++) {
    const wave = buildWave(i)
    assert.ok(wave.length && wave.every((k) => DRONES[k]))
    if (i % BOSS_EVERY === 0) assert.deepEqual(wave, ['overseer'])
    else assert.ok(!wave.includes('overseer'))
  }
})
import { Duel, nearRay, target } from '../../../packages/sim/duel.ts'
import { action } from '../../../packages/protocol/index.ts'
import { identify } from '../../../packages/tracking/identity.ts'
import { depthAt } from '../../../packages/roommap/depth.ts'
function duel(mode = 'range', gun = 5) {
  const m = new Duel()
  m.ready(0, mode, gun, 0)
  m.ready(1, mode, gun, 0)
  return m
}
const hit = { zone: 'chest', depth: 3, age: 50, x: 0.5, y: 0.5 }
test('server owns countdown, timing, zone, damage and best of three', () => {
  const m = duel()
  assert.equal(m.fire(0, 1, hit), 0)
  for (let round = 1; round <= 2; round++) {
    const start = m.start
    for (let i = 0; i < 3; i++) {
      const at = start + i * 1500
      assert.equal(m.fire(0, at, { ...hit, ...target(at - start) }), i === 2 ? 50 : 225)
      assert.equal(m.fire(0, at + 5, hit), 0)
    }
    assert.equal(m.players[0].wins, round)
    m.tick(m.start)
  }
  assert.equal(m.phase, 'over')
  assert.equal(m.players[0].score, 1500)
})
test('reload consumes only missing ammo and blocks early shots', () => {
  const m = duel()
  m.fire(0, 2000, hit)
  m.reload(0, 2010)
  assert.equal(m.fire(0, 4500, hit), 0)
  m.tick(4900)
  assert.equal(m.players[0].ammo, 5)
  assert.equal(m.players[0].spare, 9)
})
test('AR rejects stale, obstructed and off-axis claims', () => {
  for (const scenario of ['behind', 'stale', 'old pose', 'wall', 'side', 'valid']) {
    const m = duel('room', 0)
    m.players[0].pose = { at: 2000, p: [0, 0, 0], dir: [0, 0, -1] }
    m.players[1].pose = {
      at: scenario === 'old pose' ? 1200 : 2000,
      p: [scenario === 'side' ? 2 : 0, 0, scenario === 'behind' ? 3 : -3],
      dir: [0, 0, 1],
    }
    const damage = m.fire(0, 2000, {
      ...hit,
      age: scenario === 'stale' ? 401 : 40,
      depth: scenario === 'wall' ? 1 : 3,
    })
    assert.equal(damage, scenario === 'valid' ? 40 : 0)
  }
  assert.equal(nearRay([0, 0, 0], [0, 0, 1], [0, 0, -3], 0.6), false)
})
test('pose filter rejects ambiguous and unpaired bodies', () => {
  const phone = { x: 0.5, y: 0.5 },
    person = Array.from({ length: 33 }, () => ({ ...phone, visibility: 1 }))
  assert.equal(identify([person], phone, 3, 4), 'head')
  assert.equal(identify([person, person], phone, 3, 4), 'miss')
  assert.equal(identify([person], { x: 0.95, y: 0.5 }, 3, 4), 'miss')
})
test('project into depth UVs before sampling', () => {
  const depth = {
    normDepthBufferFromNormView: { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.25, 0, 0, 1] },
    getDepthInMeters: (x) => x * 4,
  }
  assert.equal(depthAt(depth, 0.25, 0.5), 2)
  assert.equal(depthAt(depth, 0.95, 0.5), 0)
})
test('reject malformed pose directions and invalid weapon IDs', () => {
  assert.equal(action.safeParse({ type: 'pose', p: [0, 0, 0], dir: [1, 1, 1] }).success, false)
  assert.equal(action.safeParse({ type: 'ready', mode: 'room', weapon: 15 }).success, false)
})
import { Surfaces } from '../../../packages/roommap/surfaces.ts'
import { FrameMonitor } from '../../../packages/device-check/index.ts'
test('obstruction needs two observations and ages out', () => {
  const map = new Surfaces(),
    a = { x: 0, y: 0, z: 0 },
    b = { ...a, z: -3 },
    wall = { ...a, z: -1 }
  map.observe(wall, 0)
  assert.equal(map.blocked(a, b, 0), false)
  map.observe(wall, 125)
  assert.equal(map.blocked(a, b, 150), true)
  assert.equal(map.blocked(a, { ...b, x: 2 }, 155), false)
  assert.equal(map.blocked(a, b, 4000), false)
  map.trim(9000)
  assert.equal(map.cells.size, 0)
})
test('frame monitoring measures sustained change without counting suspended time', () => {
  const monitor = new FrameMonitor()
  for (let i = 0; i < 125; i++) monitor.record(1 / 60)
  monitor.record(20)
  for (let i = 0; i < 45; i++) monitor.record(1 / 20)
  assert.ok(monitor.baseline > 59 && monitor.recent < 25 && monitor.seconds < 5)
})
