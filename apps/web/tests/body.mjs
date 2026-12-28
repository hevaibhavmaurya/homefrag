import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cameraZone } from '../../../packages/tracking/identity.ts'
import { outfit } from '../../../packages/tracking/outfit.ts'

// Metres from the collar, projected into a 16:9 camera.
const joints = {
  0: [0, -0.19],
  2: [-0.032, -0.22],
  5: [0.032, -0.22],
  7: [-0.078, -0.19],
  8: [0.078, -0.19],
  11: [-0.22, 0],
  12: [0.22, 0],
  13: [-0.33, 0.29],
  14: [0.33, 0.29],
  15: [-0.37, 0.55],
  16: [0.37, 0.55],
  23: [-0.15, 0.54],
  24: [0.15, 0.54],
  25: [-0.16, 0.98],
  26: [0.16, 0.98],
  27: [-0.17, 1.41],
  28: [0.17, 1.41],
  31: [-0.25, 1.45],
  32: [0.25, 1.45],
}
function pose(x, y, d, source = joints) {
  const body = []
  for (const [i, [a, b]] of Object.entries(source)) {
    const u = 0.5 + (a - x) / ((d * 0.89 * 16) / 9),
      v = 0.5 + (b - y) / (d * 0.89)
    body[i] = { x: u, y: v, visibility: u >= 0 && u <= 1 && v >= 0 && v <= 1 ? 1 : 0 }
  }
  return body
}
const shot = (...args) => cameraZone([pose(...args)], 16 / 9)
for (const d of [1.5, 2, 3, 5])
  test('Body coverage at ' + d + 'm', () => {
    const rows = []
    for (const [name, zone, x, y, rx, ry] of [
      ['head', 'head', 0, -0.19, 0.09, 0.118],
      ['body', 'chest', 0, 0.27, 0.15, 0.25],
      ['arm', 'limb', 0.275, 0.145, 0.058, 0.14],
      ['forearm', 'limb', 0.35, 0.42, 0.046, 0.127],
      ['thigh', 'limb', 0.155, 0.76, 0.079, 0.213],
      ['shin', 'limb', 0.165, 1.195, 0.057, 0.211],
      ['foot', 'limb', 0.21, 1.43, 0.061, 0.036],
    ]) {
      let n = 0,
        hits = 0
      for (let i = -10; i <= 10; i++)
        for (let j = -10; j <= 10; j++) {
          if (name === 'head' && i * i + j * j > 100) continue
          const slope = name === 'arm' ? 0.38 : name === 'forearm' ? 0.154 : 0
          const px = x + (i * rx) / 10 + (slope * j * ry) / 10
          if (shot(px, y + (j * ry) / 10, d) === zone) hits++
          n++
        }
      rows.push([name, Math.floor((hits * 1000) / n) / 10])
    }
    let falseHits = 0
    // Probe both flanks, the space between shins and above the head.
    for (let i = 0; i < 200; i++) {
      const y = i * 0.009 - 0.3
      const edge = y < -0.15 ? 0.2 : y < 0 ? 0.39 : y < 0.7 ? 0.52 : y < 1.3 ? 0.34 : 0.4
      for (const sign of [-1, 1]) if (shot(edge * sign, y, d) !== 'miss') falseHits++
      if (shot(0, 1.06 + i * 0.0017, d) !== 'miss') falseHits++
      if (shot(i * 0.003 - 0.3, -0.41, d) !== 'miss') falseHits++
    }
    console.log(d, JSON.stringify(rows), 'outside', falseHits / 8)
    assert.ok(rows.every(([, v]) => v >= 90) && falseHits < 24)
  })
test('Side, back, crouch, phone occlusion, partial views and crossing', () => {
  const side = Object.fromEntries(Object.entries(joints).map(([i, [x, y]]) => [i, [x * 0.2, y]]))
  assert.equal(shot(0, 0.24, 3, side), 'chest')
  const back = { ...joints }
  delete back[0]
  delete back[2]
  delete back[5]
  assert.equal(shot(0, -0.21, 3, back), 'head')
  const phone = { ...joints }
  delete phone[0]
  assert.equal(shot(0, -0.22, 3, phone), 'head')
  assert.equal(shot(0.35, 0.59, 3, { ...joints, 26: [0.57, 0.64], 28: [0.58, 1.07] }), 'limb')
  const legs = Object.fromEntries(Object.entries(joints).filter(([i]) => i >= 23))
  assert.equal(shot(0.16, 0.77, 2, legs), 'limb')
  assert.ok(outfit(pose(0.16, 0.77, 2, legs), new Uint8ClampedArray(40000), 100, 100)?.lower)
  const head = Object.fromEntries(Object.entries(joints).filter(([i]) => i < 11))
  assert.equal(shot(0, -0.2, 2, head), 'head')
  const body = pose(0, 0.2, 3)
  assert.equal(cameraZone([body, body], 16 / 9), 'miss')
  assert.equal(shot(0.16, 0.77, 2, { 23: [-0.15, 0.54], 24: [0.15, 0.54] }), 'miss')
})
import { Tracks } from '../../../packages/tracking/tracks.ts'
test('Leg continuity expires and ambiguous crossings clear identity', () => {
  const t = new Tracks(),
    shirt = { upper: [220, 0, 0], lower: [10, 20, 30] },
    pants = { lower: shirt.lower }
  const refs = new Map([[1, shirt]]),
    body = pose(0, 0.5, 3)
  const seat = (at, look) => t.update([body], [look], refs, 16 / 9, at)[0].seat
  assert.equal(seat(0, pants), -1)
  assert.equal(seat(50, shirt), 1)
  for (const at of [350, 650, 950]) assert.equal(seat(at, pants), 1)
  assert.equal(seat(1060, pants), -1)
  assert.equal(seat(1100, shirt), 1)
  assert.deepEqual(
    t.update([body, body], [pants, pants], refs, 16 / 9, 1200).map((x) => x.seat),
    [-1, -1],
  )
  assert.equal(seat(1300, pants), -1)
})

test('Three torso landmarks support a hit only inside their visible triangle', () => {
  const partial = { ...joints }
  delete partial[24]
  assert.equal(shot(-0.085, 0.22, 3, partial), 'chest')
  assert.equal(shot(0.14, 0.39, 3, partial), 'miss')
  const pixels = new Uint8ClampedArray(40000).fill(144)
  assert.deepEqual(outfit(pose(0, 0, 3, partial), pixels, 100, 100)?.upper, [144, 144, 144])
})
test('Partial shirt can still identify a player with one hidden shoulder', () => {
  const partial = { ...joints }
  delete partial[11]
  const pixels = new Uint8ClampedArray(40000).fill(144)
  assert.deepEqual(outfit(pose(0, 0, 3, partial), pixels, 100, 100)?.upper, [144, 144, 144])
  delete partial[24]
  assert.equal(outfit(pose(0, 0, 3, partial), pixels, 100, 100)?.upper, undefined)
})
test('Only a visibly nearer hand crossing the face takes priority over a headshot', () => {
  const body = pose(0, -0.19, 3, { ...joints, 15: [-0.07, -0.19], 19: [0.04, -0.19] })
  for (const p of body) if (p) p.z = 0
  body[19].z = body[15].z = -0.04
  assert.equal(cameraZone([body], 16 / 9), 'limb')
  body[19].z = body[15].z = 0.04
  assert.equal(cameraZone([body], 16 / 9), 'head')
})
test('A confident background mask vetoes a geometric hit and never creates a hit', () => {
  const body = pose(0, 0.23, 3)
  assert.equal(cameraZone([body], 16 / 9, undefined, 0.01), 'miss')
  assert.equal(cameraZone([body], 16 / 9, undefined, 0.8), 'chest')
  assert.equal(cameraZone([pose(0.7, 0.23, 3)], 16 / 9, undefined, 1), 'miss')
})

test('An extended hand reaches along the fingers without expanding sideways or through a fist', () => {
  const hand = {
    ...joints,
    13: [0.3, 0.1],
    15: [0.56, 0.1],
    17: [0.637, 0.112],
    19: [0.646, 0.09],
    21: [0.609, 0.097],
  }
  assert.equal(shot(0.716, 0.09, 3, hand), 'limb')
  assert.equal(shot(0.716, 0.17, 3, hand), 'miss')
  assert.equal(shot(0.8, 0.1, 3, hand), 'miss')
  assert.equal(shot(0.716, 0.09, 3, { ...hand, 17: [0.58, 0.1], 19: [0.59, 0.1] }), 'miss')
})
