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
  const spectator = person.map((p) => ({ ...p, x: 0.9 }))
  assert.equal(identify([person, spectator], phone, 3, 4), 'head')
  spectator[15].x = 0.5
  assert.equal(identify([person, spectator], phone, 3, 4), 'miss')
  assert.equal(identify([person, person], phone, 3, 4), 'miss')
  assert.equal(identify([person], { x: 0.95, y: 0.5 }, 3, 4), 'miss')
})
import { rayDistance } from '../../../packages/roommap/depth.ts'
import { ShotGate } from '../../../packages/tracking/shot.ts'
test('sample view coordinates exactly once and reconstruct off-axis range', () => {
  const depth = { getDepthInMeters: (u, v) => u * 4 + v }
  assert.equal(depthAt(depth, 0.25, 0.5), 1.5)
  assert.equal(rayDistance(1.5, 0.6), 2.5)
  assert.equal(depthAt(depth, 1, 0.5), 0)
  assert.equal(depthAt(depth, NaN, 0.5), 0)
})
test('shot detection is discarded on tracking loss, latency or foreground cover', () => {
  const g = new ShotGate()
  assert.ok(g.valid(0, 200, 280, 2, 2.1))
  assert.ok(!g.valid(0, 200, 480, 2, 2.1))
  assert.ok(!g.valid(0, 200, 280, 0.7, 2.1))
  g.reset()
  assert.ok(!g.valid(0, 200, 280, 2, 2.1))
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
test('teams protect friends, reject ambiguous targets, and award both surviving and eliminated teammates', () => {
  const m = new Duel('teams4')
  m.players.forEach((_, i) => m.ready(i, 'room', 0, 0))
  const pose = (x) => ({ p: [x, 0, -3], dir: [0, 0, 1], at: 2000 })
  m.players[0].pose = { p: [0, 0, 0], dir: [0, 0, -1], at: 2000 }
  m.players[2].pose = pose(0)
  assert.equal(m.fire(0, 2000, { ...hit, targetIndex: 2 }), 0)
  m.players[0].cool = 0
  m.players[1].pose = pose(0.1)
  assert.equal(m.fire(0, 2000, { ...hit, targetIndex: 1 }), 0)
  m.players[0].cool = 0
  m.players[2].pose = pose(2)
  m.players[1].hp = 10
  assert.equal(m.fire(0, 2000, { ...hit, targetIndex: 1 }), 10)
  assert.equal(m.phase, 'fight')
  m.players[0].cool = 0
  m.players[1].pose = pose(-2)
  m.players[3].pose = pose(0)
  m.players[3].hp = 10
  m.players[2].hp = 0
  assert.equal(m.fire(0, 2000, { ...hit, targetIndex: 3 }), 10)
  assert.equal(m.phase, 'break')
  assert.deepEqual(
    m.players.map((p) => p.wins),
    [1, 0, 1, 0],
  )
})
test('free for all requires all participants and never transfers a delayed hit to a different player', () => {
  const m = new Duel('ffa3')
  m.ready(0, 'room', 0, 0)
  m.ready(1, 'room', 0, 0)
  assert.equal(m.phase, 'lobby')
  m.ready(2, 'room', 0, 0)
  m.players[0].pose = { p: [0, 0, 0], dir: [0, 0, -1], at: 2000 }
  m.players[2].pose = { p: [0, 0, -3], dir: [0, 0, 1], at: 2000 }
  assert.equal(m.fire(0, 2000, { ...hit, targetIndex: 1 }), 0)
  assert.equal(m.players[2].hp, 500)
})
import { AnchoredWaves } from '../../../packages/sim/anchored.ts'
test('anchored waves respect cover, reload, fire rate, boss and defeat', () => {
  const w = new AnchoredWaves(0)
  w.tick(10, false)
  assert.equal(w.hp, 100)
  assert.ok(w.shoot(true))
  assert.equal(w.score, 50)
  assert.ok(!w.shoot(true))
  assert.ok(w.load())
  assert.ok(!w.shoot(true))
  w.tick(2, true)
  assert.equal(w.ammo, 17)
  while (w.wave < 5) {
    w.shoot(true)
    if (!w.ammo) w.load()
    w.tick(1.3, false)
  }
  assert.equal(w.kind, 'overseer')
  const fired = w.tick(6, true)
  assert.equal(fired, w.enemy)
  assert.equal(w.hp, 100)
  w.hp = 0
  assert.equal(w.hp, 0)
  assert.ok(!w.shoot(true))
})
test('shotgun reloads one shell at a time and can interrupt without gaining ammo', () => {
  const w = new AnchoredWaves(4)
  w.ammo = 2
  assert.ok(w.load())
  w.tick(0.44, false)
  assert.equal(w.ammo, 3)
  assert.ok(w.reload)
  assert.ok(w.shoot(false))
  assert.equal(w.ammo, 2)
  assert.equal(w.reload, 0)
  const d = new Duel()
  d.ready(0, 'range', 4, 0)
  d.ready(1, 'range', 4, 0)
  const p = d.players[0]
  p.ammo = 2
  d.reload(0, 2100)
  d.tick(2540)
  assert.deepEqual([p.ammo, p.spare], [3, 11])
  d.fire(0, 2600, { zone: 'miss', depth: 0, x: 0, y: 0, age: 0 })
  d.tick(3500)
  assert.deepEqual([p.ammo, p.spare, p.reload], [2, 11, 0])
})

test('Room magazines conserve ammunition and rescue only a completely empty weapon', () => {
  const w = new AnchoredWaves(0, true)
  const capacity = w.gun.mag
  w.shoot(false)
  w.load()
  w.tick(3, false)
  assert.equal(w.ammo + w.reserve, 3 * capacity - 1)
  assert.ok(w.collect())
  assert.equal(w.reserve, 3 * capacity - 1)
  w.reserve = w.ammo = 0
  assert.equal(w.load(), false)
  w.tick(9, false)
  assert.equal(w.ammo, 0)
  w.tick(1, false)
  w.tick(3, false)
  assert.equal(w.ammo, capacity)
  assert.equal(w.reserve, 0)
})

import { Throw, blastDamage } from '../../../packages/sim/throw.ts'
test('cover stops shots and rebounds live and preview throws identically', () => {
  const map = new Surfaces(),
    eye = { x: 0, y: 1.5, z: 0 },
    dir = { x: 0, y: 0, z: -1 }
  assert.equal(map.addWall({ x: -1, y: 0, z: -1 }, { x: 1, y: 0, z: -1 }), true)
  assert.ok(map.blocked(eye, { x: 0, y: 1, z: -3 }, 0))
  assert.ok(!map.blocked(eye, { x: 4, y: 1, z: -3 }, 0))
  const sim = new Throw(),
    preview = new Throw()
  for (const t of [sim, preview]) t.launch(eye, dir, 0)
  assert.equal(sim.steps, 114)
  let bounce = false
  while (sim.steps) {
    sim.step(map)
    preview.step(map)
    assert.deepEqual(sim.p, preview.p)
    assert.ok(sim.p.z > -1)
    if (sim.v.z > 0) bounce = true
  }
  assert.ok(bounce)
  assert.ok(sim.p.y >= 0.055)
  assert.equal(blastDamage(2.5), 0)
  assert.equal(blastDamage(0), 300)
  map.clear()
  assert.ok(!map.blocked(eye, { x: 0, y: 1, z: -3 }, 0))
})
test('mismatched floor marks require a new calibration', () => {
  const m = new Duel()
  m.ready(0, 'room', 0, 0, 1.5)
  m.ready(1, 'room', 0, 0, 0.8)
  assert.ok(m.players[1].mismatch)
  assert.equal(m.phase, 'lobby')
  m.ready(1, 'room', 0, 0, 1.54)
  assert.equal(m.phase, 'fight')
})
test('server limits frags, checks fresh poses, scores once and restocks next round', () => {
  const m = duel('room')
  const [a, b] = m.players
  a.pose = { p: [0, 1.5, 0], dir: [0, 0, -1], at: 100 }
  m.frag(0, 2100)
  assert.equal(a.frags, 1)
  a.pose.at = 2100
  m.frag(0, 2100)
  m.frag(0, 2150)
  assert.equal(m.projectiles.length, 1)
  const path = new Throw()
  path.launch({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, 0)
  while (path.steps) path.step()
  b.pose = { p: [0, 1.5, path.p.z], dir: [0, 0, 1], at: 3900 }
  b.hp = 250
  m.tick(3999)
  assert.equal(b.hp, 250)
  m.tick(4000)
  assert.equal(b.hp, 0)
  assert.equal(a.wins, 1)
  assert.equal(m.phase, 'break')
  m.tick(6500)
  assert.equal(a.frags, 1)
  assert.equal(a.wins, 1)
  assert.equal(m.projectiles.length, 0)
})
import { cameraZone } from '../../../packages/tracking/identity.ts'
test('camera duel scores one clear rival only and rejects late detections', () => {
  const body = []
  for (const [i, x, y] of [
    [11, 0.43, 0.4],
    [12, 0.57, 0.4],
    [23, 0.45, 0.68],
    [24, 0.55, 0.68],
  ])
    body[i] = { x, y, visibility: 0.95 }
  assert.equal(cameraZone([body], 2), 'chest')
  assert.equal(cameraZone([body, body], 2), 'miss')
  assert.equal(cameraZone([], 2), 'miss')
  const m = new Duel()
  m.ready(0, 'camera', 0, 0)
  assert.equal(m.players[0].ready, null)
  m.ready(0, 'camera', 0, 0, undefined, 'White')
  m.ready(1, 'camera', 0, 0, undefined, 'Blue')
  assert.equal(m.fire(0, 2100, { ...hit, shirt: 'Blue', age: 450 }), 0)
  assert.equal(m.fire(0, 2500, { ...hit, shirt: 'Blue' }), 40)
  assert.equal(m.players[1].hp, 460)
  const teams = new Duel('teams4')
  teams.ready(0, 'camera', 1, 0)
  assert.equal(teams.players[0].ready, null)
})

import { shirt } from '../../../packages/tracking/shirt.ts'
import { layout, restore } from '../../../packages/roommap/layout.ts'
import { season, buy, available } from '../../../packages/sim/rewards.ts'
test('camera teams require a unique jersey and reject friendly or mismatched hits', () => {
  const m = new Duel('teams4')
  m.ready(0, 'camera', 0, 0, undefined, 'Red')
  m.ready(1, 'camera', 0, 0, undefined, 'Red')
  assert.equal(m.players[1].ready, null)
  for (const [i, c] of ['Red', 'Blue', 'Yellow', 'Green'].entries())
    m.ready(i, 'camera', 0, 0, undefined, c)
  assert.equal(m.phase, 'fight')
  assert.equal(m.fire(0, 2100, { ...hit, targetIndex: 2, shirt: 'Yellow' }), 0)
  assert.equal(m.fire(0, 2500, { ...hit, targetIndex: 3, shirt: 'Blue' }), 0)
  assert.equal(m.fire(0, 2900, { ...hit, targetIndex: 3, shirt: 'Green' }), 40)
  assert.equal(m.players[3].hp, 460)
})
test('torso vote needs visible landmarks and a dominant colour', () => {
  const body = [],
    pixel = new Uint8ClampedArray(40000)
  for (const [i, x, y] of [
    [11, 0.2, 0.2],
    [12, 0.8, 0.2],
    [23, 0.2, 0.8],
    [24, 0.8, 0.8],
  ])
    body[i] = { x, y, visibility: 1 }
  for (let i = 0; i < 10000; i++) pixel[i * 4 + 2] = 210
  assert.equal(shirt(body, pixel, 100, 100), 'Blue')
  for (let i = 0; i < 5000; i++) pixel[i * 4] = 240
  assert.equal(shirt(body, pixel, 100, 100), null)
  body[23].visibility = 0.2
  assert.equal(shirt(body, pixel, 100, 100), null)
})
test('unanimous replay preserves teams and loadouts but resets score and inventory', () => {
  const m = duel('room', 0)
  m.phase = 'over'
  m.players[1].score = 900
  m.players[1].frags = 0
  m.again(1, 4500)
  assert.equal(m.phase, 'over')
  m.again(0, 5000)
  assert.equal(m.phase, 'fight')
  assert.equal(m.start, 7000)
  assert.equal(m.players[1].score, 0)
  assert.equal(m.players[1].ammo, 17)
  assert.equal(m.players[1].frags, 1)
})
test('a shared magazine is granted only once and only on a fresh aim ray', () => {
  const m = duel('room', 0)
  for (const p of m.players) p.pose = { p: [0.56, 1.5, 0], dir: [0, -1, 0], at: 2000 }
  m.pickup(1, 2050)
  m.pickup(0, 2050)
  assert.deepEqual(
    m.players.map((p) => p.spare),
    [34, 51],
  )
  m.pickup(0, 12000)
  assert.equal(m.players[0].spare, 34)
})
test('saved cover follows the new origin and orientation and blocks server shots', () => {
  const m = duel('room', 0),
    map = new Surfaces()
  map.addWall({ x: 2, y: 1, z: 0 }, { x: 2, y: 1, z: 2 })
  const data = layout(map, { x: 1, y: 1, z: 1 }, { x: 1, y: 0, z: 0 })
  assert.ok(restore(m.cover, data, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }))
  assert.equal(restore(m.cover, [[null]], {}, {}), false)
  m.players[0].pose = { p: [0, 1, 0], dir: [0, 0, -1], at: 2100 }
  m.players[1].pose = { p: [0, 1, -3], dir: [0, 0, 1], at: 2100 }
  assert.equal(m.fire(0, 2100, hit), 0)
  assert.equal(m.players[1].hp, 500)
})
test('season tiers, purchases and final finish persist without duplicate charges', () => {
  const w = { xp: 500 }
  assert.equal(season(w).coins, 70)
  assert.equal(buy(w, 5), null)
  Object.assign(w, buy(w, 4))
  assert.equal(season(w).coins, 30)
  assert.equal(buy(w, 4), null)
  assert.ok(available(w).includes(4))
  assert.ok(available({ xp: 2500 }).includes(6))
})
import { StepScan } from '../../../packages/roommap/scan.ts'
test('step warning needs two scans and clears after leaving the stairs', () => {
  const scan = new StepScan()
  const pass = (now) => {
    for (let i = 0; i < 3; i++)
      for (const x of [-0.2, 0, 0.2])
        scan.sample({ x, y: 0.17 * i, z: -1 - 0.3 * i }, { x: 0, y: 1.5, z: 0 }, 0, {
          x: 0,
          y: 0,
          z: -1,
        })
    scan.finish(now)
  }
  pass(50)
  assert.equal(scan.warning(50), false)
  pass(250)
  assert.equal(scan.warning(250), true)
  scan.finish(450)
  assert.equal(scan.warning(1500), false)
})

test('room kills count lethal hits once for the three-kill magazine drop', () => {
  const w = new AnchoredWaves(0, true)
  for (let i = 1; i <= 3; i++) {
    w.damage(10000)
    w.damage(10000)
    assert.equal(w.kills, i)
    w.tick(1.3, false)
  }
})

import { outfit, matchOutfit } from '../../../packages/tracking/outfit.ts'
test('automatic outfit sampling separates similar tops and rejects ambiguous partial views', () => {
  const pose = []
  for (const [i, x, y] of [
    [11, 0.37, 0.1],
    [12, 0.63, 0.1],
    [23, 0.39, 0.52],
    [24, 0.61, 0.52],
    [25, 0.4, 0.91],
    [26, 0.6, 0.91],
  ])
    pose[i] = { x, y, visibility: 0.95 }
  const pixels = new Uint8ClampedArray(40000)
  for (let i = 0; i < 10000; i++)
    pixels.set(i < 5200 ? [40, 60, 115, 255] : [180, 100, 55, 255], 4 * i)
  const sample = outfit(pose, pixels, 100, 100)
  assert.deepEqual(sample, { upper: [40, 60, 115], lower: [180, 100, 55] })
  const refs = new Map([
    [1, sample],
    [2, { upper: [42, 59, 119], lower: [40, 90, 182] }],
  ])
  assert.equal(matchOutfit(refs, { upper: [53, 70, 124], lower: [176, 111, 66] }), 1)
  assert.equal(matchOutfit(refs, { upper: [40, 60, 115] }), -1)
  assert.equal(matchOutfit(refs, { upper: [210, 240, 200] }), -1)
  assert.equal(outfit([], pixels, 100, 100), null)
})
test('automatic camera matches use target seats without a shirt selector', () => {
  const match = new Duel('teams4')
  for (let i = 0; i < 4; i++) match.ready(i, 'camera', 0, 0, undefined, undefined, true)
  assert.equal(match.phase, 'fight')
  assert.equal(match.fire(0, 2100, { ...hit, targetIndex: 2 }), 0)
  assert.equal(match.fire(0, 2500, { ...hit, targetIndex: 3 }), 40)
  assert.equal(match.players[3].hp, 460)
  assert.equal(match.fire(0, 3000, { ...hit, targetIndex: 1, age: 450 }), 0)
})

test('held automatic fire stays on cadence at different display rates', () => {
  for (const [index, rpm] of [
    [1, 800],
    [2, 600],
    [3, 750],
  ]) {
    for (const hz of [30, 60, 120]) {
      const w = new AnchoredWaves(index)
      for (let i = 0; i <= hz; i++) {
        w.tick(1 / hz, false)
        w.shoot(false)
      }
      assert.equal(30 - w.ammo, 1 + Math.floor(rpm / 60), index + ' at ' + hz)
    }
  }
})
test('network jitter tolerance never compounds into an accelerated burst', () => {
  const m = duel('range', 2)
  const shot = { ...hit, x: 0, y: 0 }
  for (let ms = 0; ms < 975; ms++) m.fire(0, m.start + ms, shot)
  assert.equal(m.players[0].ammo, 20)
  assert.equal(m.players[0].cool, m.start + 1000)
})

test('a rival leaning out is hittable only on the part that shows', () => {
  const shoot = (wall, zone) => {
    const m = duel('room', 0)
    if (wall) m.cover.addWall(...wall)
    m.players[0].pose = { at: 2000, p: [0, 1.4, 0], dir: [0, 0, -1] }
    m.players[1].pose = { at: 2000, p: [0, 1.4, -3], dir: [0, 0, 1] }
    return m.fire(0, 2000, { ...hit, zone })
  }
  const across = (height) => [{ x: -1, y: 0, z: -2.5 }, { x: 1, y: 0, z: -2.5 }, height]
  // Behind a low sofa back the head shows and the chest does not.
  assert.ok(shoot(across(1.42), 'head') > 0)
  assert.equal(shoot(across(1.42), 'chest'), 0)
  assert.equal(shoot(across(2.4), 'head'), 0)
  assert.ok(shoot(null, 'chest') > 0)
})

import { density, screened } from '../../../packages/sim/cameraItems.ts'
function cameraRoom() {
  const m = new Duel('teams4')
  for (let i = 0; i < 4; i++) m.ready(i, 'camera', 0, 0, undefined, undefined, true)
  return m
}
const cast = { type: 'cast', kind: 'frag', target: 1, age: 15, range: 3, travel: 3 }
test('camera throws validate inputs, spend one item and resolve once after flight', () => {
  assert(action.safeParse(cast).success)
  for (const invalid of [
    { travel: 10 },
    { range: -1 },
    { target: 9 },
    { age: -1 },
    { kind: 'other' },
  ])
    assert(!action.safeParse({ ...cast, ...invalid }).success)
  const m = cameraRoom()
  m.cast(0, 1500, cast)
  assert.equal(m.casts.length, 0)
  m.cast(0, 2100, cast)
  m.cast(0, 2700, cast)
  assert.equal(m.casts.length, 1)
  m.tick(3199)
  assert.equal(m.players[1].hp, 500)
  const hits = []
  const confirm = (...args) => hits.push(args)
  m.tick(3200, confirm)
  m.tick(3510, confirm)
  assert.deepEqual(hits, [[0, 225]])
  assert.equal(m.players[1].hp, 275)
  assert.equal(m.players[0].score, 225)
  m.begin(4900)
  assert.equal(m.players[0].frags, 1)
  assert.equal(m.casts.length, 0)
})
test('unconfirmed, stale, out of range and friendly throws cannot damage anyone', () => {
  for (const change of [{ target: -1 }, { target: 2 }, { age: 301 }, { travel: 7 }]) {
    const m = cameraRoom()
    m.cast(0, 2100, { ...cast, ...change })
    m.tick(3300)
    assert(m.players.every((p) => p.hp === 500))
  }
})
test('smoke builds, screens confirmed hits, falls off with range and dissipates', () => {
  const m = cameraRoom()
  m.cast(0, 2100, { ...cast, kind: 'smoke' })
  const cloud = m.casts[0]
  assert.equal(density(cloud, 3000, 0), 0)
  assert(density(cloud, 4200, 0) > density(cloud, 4200, 3))
  assert.equal(density(cloud, 4200, 7), 0)
  assert(screened(m.casts, 4200, 1, 0))
  assert(!screened(m.casts, 4200, 2, 3))
  assert.equal(m.fire(1, 4200, { ...hit, targetIndex: 0 }), 0)
  m.tick(10800)
  assert.equal(m.casts.length, 0)
  assert.equal(m.fire(1, 10800, { ...hit, targetIndex: 0 }), 40)
})
test('shared pause freezes the fuse, survives reconnect and expires automatically', () => {
  const m = cameraRoom()
  m.cast(0, 2100, cast)
  m.setTimeoutState(1, 2300, true)
  m.setTimeoutState(2, 3500, false)
  m.shiftTimers(2000)
  m.tick(24299)
  assert(m.timeout)
  assert.equal(m.players[1].hp, 500)
  m.tick(24300)
  assert(!m.timeout)
  m.setTimeoutState(1, 24400, true)
  assert(!m.timeout)
  m.tick(25199)
  assert.equal(m.players[1].hp, 500)
  m.tick(25200)
  assert.equal(m.players[1].hp, 275)
})

import { separation, stableSightings } from '../../../packages/sim/cameraItems.ts'
test('only unique repeated sightings contribute to group range estimates', () => {
  const sample = { seat: 2, x: 0.3, z: 3 }
  assert.deepEqual(stableSightings([sample], [sample]), [sample])
  assert.deepEqual(stableSightings([sample], []), [])
  assert.deepEqual(stableSightings([sample, sample], [sample]), [])
  assert.deepEqual(stableSightings([sample], [{ ...sample, z: 8 }]), [])
  const event = { type: 'sightings', players: [sample] }
  assert(action.safeParse(event).success)
  for (const bad of [{ seat: 6 }, { seat: -1 }, { z: 13 }, { x: Infinity }]) {
    assert(!action.safeParse({ ...event, players: [{ ...sample, ...bad }] }).success)
  }
  assert(!action.safeParse({ ...event, players: Array(6).fill(sample) }).success)
})
test('nearby teammates share smoke and screening even when targeting a different rival', () => {
  const m = cameraRoom()
  m.observe(0, 2040, [
    { seat: 2, x: 0.3, z: 3 },
    { seat: 3, x: 4, z: 6 },
  ])
  m.cast(0, 2100, { ...cast, kind: 'smoke' })
  const c = m.casts[0]
  assert.equal(separation(c, 2), 0.3)
  assert.equal(separation(c, 3), 5)
  assert(screened(m.casts, 4200, 2, 3))
  assert.equal(m.fire(2, 4200, { ...hit, targetIndex: 3 }), 0)
  assert.equal(m.fire(3, 4200, { ...hit, targetIndex: 2 }), 0)
  assert(!JSON.stringify(m).includes('"seat":2'))
  m.tick(11000)
  assert.equal(m.fire(2, 11000, { ...hit, targetIndex: 3 }), 40)
})
test('observer can locate a landing from both endpoints, stale observations use light haze', () => {
  const m = cameraRoom()
  m.observe(0, 2200, [{ seat: 3, x: 0.2, z: 3 }])
  m.observe(2, 2900, [
    { seat: 0, x: -3, z: 1 },
    { seat: 1, x: 0, z: 1 },
  ])
  m.cast(0, 3000, { ...cast, kind: 'smoke' })
  const c = m.casts[0]
  assert.equal(separation(c, 2), 1)
  assert.equal(c.distances[3], null)
  assert(density(c, 5000, separation(c, 3)) > 0)
  assert(!screened(m.casts, 5000, 3, 0))
  m.shiftTimers(2300)
  assert.equal(separation(c, 2), 1)
  m.begin(6000)
  assert.equal(m.casts.length, 0)
})
test('free throws reach every seat visually without inferring a frag victim', () => {
  const m = cameraRoom()
  m.observe(0, 2050, [{ seat: 2, x: 0, z: 3 }])
  m.cast(0, 2100, { ...cast, target: -1 })
  assert(m.players.every((_, i) => Number.isFinite(separation(m.casts[0], i))))
  m.tick(3600)
  assert(m.players.every((p) => p.hp === 500))
})
