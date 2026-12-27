import { laminate } from './laminate.ts'
import * as T from 'three'
import { Parts, stencil, steel, rubber, carbon, iron, brass } from './fabrication.ts'
type Model = (typeof import('../../../packages/content/index.ts').GUNS)[number]['model']
import { clone } from 'three/addons/utils/SkeletonUtils.js'

export function equipped(source: T.Group) {
  const model = clone(source) as T.Group
  model.visible = true
  model.position.setScalar(0)
  model.rotation.set(0, 0, 0)
  model.scale.setScalar(1)
  return model
}

// Weight each padded finger along its curved centreline. Keep the joint
// transforms local so left and right hands can grip independently.
function bendable(group: T.Group, curve: T.CatmullRomCurve3) {
  const mesh = group.children[0] as T.Mesh
  const geo = mesh.geometry,
    pos = geo.attributes.position
  const joints = [0, 0.41, 0.73].map((t) => curve.getPoint(t))
  const bones = joints.map((p, i) => {
    const bone = new T.Bone()
    bone.position.copy(p)
    if (i) bone.position.sub(joints[i - 1])
    return bone
  })
  bones[0].add(bones[1])
  bones[1].add(bones[2])
  const indices = new Uint16Array(pos.count * 4),
    weights = new Float32Array(pos.count * 4)
  const samples = curve.getPoints(24),
    v = new T.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    let nearest = 0
    for (let j = 1; j < samples.length; j++)
      if (v.distanceToSquared(samples[j]) < v.distanceToSquared(samples[nearest])) nearest = j
    const t = nearest / 24
    const k = t < 0.57 ? 0 : 1,
      center = k ? 0.73 : 0.41
    const f = T.MathUtils.smoothstep(t, center - 0.14, center + 0.14)
    indices.set([k, k + 1], 4 * i)
    weights.set([1 - f, f], 4 * i)
  }
  geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
  geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  const skin = new T.SkinnedMesh(geo, mesh.material)
  skin.add(bones[0])
  skin.bind(new T.Skeleton(bones))
  skin.position.copy(group.position).negate()
  skin.frustumCulled = false
  group.clear().add(skin)
}
function flex(digit: T.Object3D, angle: number) {
  const bones = (digit.children[0] as T.SkinnedMesh).skeleton.bones
  bones[1].rotation.y = angle
  bones[2].rotation.y = angle * 0.68
}
const khaki = 0x504f49,
  nylon = 0x353d45,
  black = 0x101316
const gloves = new Map<boolean, T.Group>()
function hand(support: boolean) {
  const cached = gloves.get(support)
  if (cached) return clone(cached) as T.Group
  const hand = new T.Group(),
    soft = new Parts(),
    hard = new Parts()
  let pathCurve: T.CatmullRomCurve3
  const s = support ? -1 : 1
  // Swept padded fingers. Each joint is defined on the grip's curved surface.
  function pad(path: number[][], radius: number, col: number) {
    const curve = new T.CatmullRomCurve3(path.map((p) => new T.Vector3(...p)))
    pathCurve = curve
    const geo = new T.TubeGeometry(curve, 20, radius, 12)
    const coords = geo.attributes.position,
      v = new T.Vector3()
    for (let i = 0; i < coords.count; i++) {
      const t = geo.attributes.uv.getX(i)
      const taper =
        1 -
        0.14 * t -
        0.08 * Math.exp(-(((t - 0.41) / 0.04) ** 2)) -
        0.06 * Math.exp(-(((t - 0.73) / 0.035) ** 2))
      v.fromBufferAttribute(coords, i).lerp(curve.getPointAt(t), 1 - taper)
      coords.setXYZ(i, v.x, v.y, v.z)
    }
    geo.computeVertexNormals()
    soft.add(geo, col)
    // The leather piping follows the same skin weights as the finger.
    const seam = curve
      .getSpacedPoints(12)
      .map((p) => [p.x, p.y + radius * 0.55, p.z + radius * 0.78])
    soft.cable(seam, 0.00072, 0x161a1d)
    for (let j = 1; j < 11; j += 2) soft.link(seam[j], seam[j + 1], 0.0004, 0x756d5e)
    for (const t of [0, 1]) {
      const q = curve.getPoint(t)
      soft.add(new T.SphereGeometry(radius, 10, 6), col, q.x, q.y, q.z)
    }
  }
  const palm = soft.add(new T.SphereGeometry(1, 18, 12), nylon, 0.03 * s, -0.043, 0.012)
  palm.scale.set(0.027, 0.055, 0.05)
  palm.rotation.x = 0.28
  const cuff = new T.CylinderGeometry(0.037, 0.046, 0.115, 32, 24)
  const points = cuff.attributes.position
  for (let i = 0; i < points.count; i++) {
    const y = points.getY(i),
      x = points.getX(i),
      z = points.getZ(i)
    const wrinkle = 1 + 0.032 * Math.sin(260 * y + 80 * x) + 0.021 * Math.sin(410 * y + 58 * z)
    points.setXYZ(i, x * wrinkle, y, z * wrinkle * 0.95)
  }
  cuff.computeVertexNormals()
  const bridge = soft.add(cuff, 0x333435, 0.048 * s, -0.081, 0.065)
  bridge.quaternion.setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    new T.Vector3(-s * 0.035, 0.057, -0.086).normalize(),
  )
  for (const edge of [-1, 1]) {
    const stitch = soft.cable(
      [
        [0.032 * s + edge * 0.016, -0.028, 0.044],
        [0.041 * s + edge * 0.022, -0.049, 0.078],
        [0.055 * s + edge * 0.026, -0.078, 0.104],
      ],
      0.0009,
      0x838078,
    )
    stitch.name = 'seam'
  }
  // A tapered cloth sleeve with asymmetric folds and a stitched seam.
  const wrist = new T.Vector3(s * 0.065, -0.112, 0.108)
  const elbow = new T.Vector3(s * (support ? 0.38 : 0.19), support ? -0.54 : -0.32, 0.44)
  const along = elbow.clone().sub(wrist).normalize()
  const right = new T.Vector3(0, 1, 0).cross(along).normalize()
  const up = along.clone().cross(right)
  const sleeve = new T.PlaneGeometry(1, 1, 32, 38)
  const position = sleeve.attributes.position,
    uv = sleeve.attributes.uv
  const seam: number[][] = []
  for (let i = 0; i < position.count; i++) {
    const v = 1 - uv.getY(i),
      theta = uv.getX(i) * Math.PI * 2
    const fold = Math.sin(v * 56 + Math.sin(theta * 3 + v * 7) * 1.35)
    const radius =
      0.052 + 0.028 * v + (0.006 * fold + 0.003 * Math.sin(theta * 5 + v * 9)) * (1 - v)
    const point = wrist
      .clone()
      .lerp(elbow, v)
      .addScaledVector(right, radius * Math.cos(theta))
      .addScaledVector(up, radius * 0.96 * Math.sin(theta))
    position.setXYZ(i, point.x, point.y, point.z)
    if (i % 33 === 8) seam.push(point.toArray())
    uv.setXY(i, uv.getX(i) * 2, v * 3)
  }
  sleeve.setIndex(Array.from(sleeve.index!.array).reverse())
  sleeve.computeVertexNormals()
  soft.add(sleeve, 0x252f38)
  soft.cable(seam, 0.0017, 0x777563)
  soft.finish(hand, true)
  for (let i = 0; i < 4; i++) {
    const y = -0.018 - i * 0.019,
      z = 0.006 + i * 0.004
    pad(
      !support && i === 0
        ? [
            [0.038, y, z],
            [0.029, y + 0.01, -0.024],
            [0.019, y + 0.016, -0.047],
            [0.009, y + 0.015, -0.053],
            [0, y + 0.014, -0.046],
          ]
        : [
            [0.038 * s, y, z],
            [0.029 * s, y - 0.001, -0.022 + z],
            [0.009 * s, y - 0.002, -0.03 + z],
            [-0.018 * s, y - 0.002, -0.028 + z],
            [-0.026 * s, y, -0.015 + z],
          ],
      i === 3 ? 0.009 : 0.0104,
      i === 0 ? 0x4c4939 : nylon,
    )
    const finger = new T.Group()
    finger.name = 'digit' + i
    finger.position.set(0.038 * s, y, z)
    soft.finish(finger, true)
    bendable(finger, pathCurve!)
    hand.add(finger)
    hard.box(0.013, 0.014, 0.023, carbon, 0.047 * s, y, -0.004 + z, 0.005).rotation.z = 0.14 * s
    hard.box(0.007, 0.007, 0.015, iron, 0.053 * s, y, -0.004 + z, 0.002)
  }
  pad(
    [
      [0.035 * s, -0.049, 0.037],
      [0.014 * s, -0.016, 0.042],
      [-0.013 * s, 0.001, 0.037],
      [-0.022 * s, 0.006, 0.01],
    ],
    0.014,
    nylon,
  )
  const reinforcement = soft.add(
    new T.SphereGeometry(1, 18, 12),
    0x1b1e20,
    0.006 * s,
    -0.012,
    0.053,
  )
  reinforcement.scale.set(0.021, 0.011, 0.005)
  reinforcement.rotation.z = -s * 0.55
  const thumb = new T.Group()
  thumb.name = 'thumb'
  thumb.position.set(0.035 * s, -0.049, 0.037)
  soft.finish(thumb, true)
  bendable(thumb, pathCurve!)
  hand.add(thumb)
  const padMesh = hard.box(0.017, 0.064, 0.051, carbon, 0.045 * s, -0.049, 0.033, 0.007)
  padMesh.rotation.x = 0.26
  for (let i = 0; i < 5; i++)
    hard.box(0.005, 0.003, 0.037, iron, 0.055 * s, -0.035 - i * 0.008, 0.036, 0.001).rotation.y =
      0.08
  hard.link([s * 0.05, -0.091, 0.076], [s * 0.061, -0.107, 0.098], 0.049, rubber, 0.052)
  hard.link([s * 0.055, -0.099, 0.088], [s * 0.058, -0.103, 0.094], 0.053, 0x747464)
  for (const t of [0.015, 0.039]) {
    const a = wrist.clone().lerp(elbow, t),
      b = a.clone().addScaledVector(along, 0.014)
    hard.link(a.toArray(), b.toArray(), 0.064, rubber, 0.064)
  }
  hard.box(0.029, 0.009, 0.036, carbon, s * 0.072, -0.074, 0.121, 0.003).rotation.x = 0.45
  soft.finish(hand, true)
  hard.finish(hand)
  gloves.set(support, clone(hand) as T.Group)
  return hand
}
function optic(p: Parts, scope: boolean) {
  const y = 0.083
  if (scope) {
    const bore = (radius: number, length: number, color: number, z: number) => {
      const shell = p.add(
        new T.CylinderGeometry(radius, radius, length, 36, 1, true),
        color,
        0,
        y,
        z,
      )
      shell.rotation.x = Math.PI / 2
      for (const side of [-1, 1])
        p.add(
          new T.RingGeometry(0.019, radius, 36),
          color,
          0,
          y,
          z + (side * length) / 2,
        ).rotation.y = side < 0 ? Math.PI : 0
    }
    bore(0.023, 0.28, carbon, -0.02)
    for (const end of [-0.16, 0.106]) {
      bore(0.034, 0.072, rubber, end)
      for (let i = 0; i < 8; i++) bore(0.035, 0.002, iron, end - 0.026 + i * 0.006)
    }
    for (const z of [-0.095, 0.043]) {
      p.box(0.052, 0.021, 0.027, iron, 0, 0.048, z, 0.005)
      bore(0.028, 0.026, iron, z)
    }
    p.cyl(0.016, 0.027, rubber, 0, y + 0.031, 0, 24)
    bore(0.029, 0.002, 0x122534, 0.143)
    return
  }
  p.box(0.057, 0.014, 0.087, rubber, 0, 0.049, -0.033, 0.003)
  for (const s of [-1, 1]) {
    p.box(0.009, 0.046, 0.036, iron, 0.026 * s, 0.077, -0.052, 0.003)
    p.box(0.01, 0.024, 0.037, iron, 0.021 * s, 0.103, -0.052, 0.003).rotation.z = s * 0.58
    p.box(0.009, 0.047, 0.009, carbon, 0.027 * s, 0.078, -0.033, 0.002)
    p.tube(0.004, 0.009, steel, 0.021 * s, 0.057, 0.009, 8)
    p.tube(0.0023, 0.01, black, 0.021 * s, 0.057, 0.009, 6)
  }
  p.box(0.041, 0.009, 0.037, iron, 0, 0.111, -0.052, 0.003)
  p.box(0.054, 0.01, 0.045, carbon, 0, 0.058, -0.011, 0.003)
  p.cyl(0.009, 0.009, steel, 0, 0.065, -0.014)
}
export function makeGun(id: Model) {
  const pistol = id === 'sidekick',
    ak = id === 'rifle',
    sniper = id === 'scope',
    pump = id === 'haymaker',
    smg = id === 'chatter'
  const g = new T.Group(),
    slide = new T.Group(),
    magazine = new T.Group()
  const p = new Parts(),
    bolt = new Parts(),
    mag = new Parts()
  const length = pistol ? 0.19 : smg ? 0.345 : sniper ? 0.715 : pump ? 0.615 : ak ? 0.577 : 0.535
  const finish = sniper ? 0x73775b : ak ? 0x7d4c30 : smg ? carbon : pump ? 0x77543a : khaki
  const grip = hand(false),
    support = hand(true)
  grip.name = 'triggerHand'
  grip.position.set(0, -0.026, 0.029)
  support.position.set(0, pistol ? -0.045 : -0.022, pistol ? 0.002 : smg ? -0.177 : -0.246)
  if (!pistol) {
    support.rotation.x = -0.18
    support.rotation.z = -0.12
  }
  const muzzle = new T.Vector3(0, 0.009, -length)
  p.box(0.033, 0.119, 0.052, carbon, 0, -0.079, 0.024, 0.009).rotation.x = -0.28
  p.box(0.036, 0.011, 0.058, rubber, 0, -0.135, 0.04, 0.003)
  for (let i = 0; i < 10; i++)
    p.box(0.034, 0.003, 0.039, iron, 0, -0.047 - i * 0.007, 0.016 + i * 0.002, 0.001)
  p.box(0.015, 0.007, 0.057, carbon, 0, -0.055, -0.027, 0.003)
  p.box(0.015, 0.041, 0.007, carbon, 0, -0.037, -0.054, 0.002)
  p.cable(
    [
      [0, -0.011, -0.025],
      [0, -0.034, -0.02],
      [0, -0.043, -0.026],
    ],
    0.004,
    black,
  )
  if (pistol) {
    bolt.box(0.036, 0.038, 0.207, iron, 0, 0.013, -0.071, 0.005)
    stencil(slide, 'HF   17   /   9', 0.058, -0.0182, 0.014, -0.082).rotation.y = -Math.PI / 2
    bolt.box(0.017, 0.003, 0.043, steel, 0.004, 0.031, -0.048, 0.001)
    bolt.box(0.012, 0.002, 0.034, carbon, 0.004, 0.032, -0.048, 0.001)
    bolt.box(0.024, 0.018, 0.003, iron, 0, 0.011, 0.035, 0.002)
    bolt.tube(0.003, 0.002, steel, 0, 0.014, 0.037, 16)
    for (const s of [-1, 1]) {
      bolt.box(0.002, 0.003, 0.139, steel, 0.0175 * s, 0.027, -0.075, 0.0008)
      for (let i = 0; i < 5; i++)
        bolt.box(0.037, 0.021, 0.002, carbon, 0, 0.011, -0.13 - i * 0.005).rotation.x = -0.18
    }
    bolt.box(0.033, 0.03, 0.004, rubber, 0, 0.012, 0.033, 0.004)
    for (let i = 0; i < 6; i++)
      bolt.box(0.037, 0.025, 0.0025, carbon, 0, 0.013, 0.022 - i * 0.005).rotation.x = -0.18
    p.box(0.033, 0.027, 0.185, carbon, 0, -0.015, -0.066, 0.005)
    p.tube(0.009, 0.05, rubber, 0, 0.014, -0.165)
    p.box(0.003, 0.008, 0.01, steel, 0, 0.034, -0.16)
    for (const s of [-1, 1]) {
      bolt.box(0.011, 0.011, 0.012, rubber, s * 0.011, 0.037, 0.02)
      bolt.tube(0.002, 0.002, 0xedefde, s * 0.01, 0.038, 0.026)
    }
    mag.box(0.031, 0.121, 0.044, rubber, 0, -0.084, 0.024, 0.003).rotation.x = -0.28
  } else {
    const end = smg ? 0.255 : sniper ? 0.466 : pump ? 0.364 : 0.432
    p.box(0.051, 0.057, 0.236, ak ? carbon : iron, 0, 0.001, -0.044, 0.007)
    p.tube(0.024, 0.245, carbon, 0, 0.013, -0.044)
    p.box(0.046, 0.036, 0.108, iron, 0, -0.031, -0.101, 0.004)
    p.box(0.052, 0.012, 0.113, carbon, 0, -0.047, -0.104, 0.002)
    if (ak) laminate(g, p, mag)
    else {
      p.tube(0.019, 0.21, iron, 0, 0.003, 0.152)
      for (let i = 0; i < 7; i++) p.tube(0.02, 0.004, carbon, 0, 0.003, 0.086 + i * 0.008)
      p.box(0.056, 0.056, 0.132, finish, 0, -0.002, 0.19, 0.01)
      for (let j = 0; j < 9; j++)
        p.box(0.057, 0.003, 0.0025, carbon, 0, 0.022, 0.146 + j * 0.011, 0.001)
      p.box(0.037, 0.004, 0.109, carbon, 0, 0.026, 0.197, 0.002)
      p.box(0.052, 0.068, 0.041, finish, 0, -0.036, 0.241, 0.007).rotation.x = 0.17
      p.box(0.059, 0.119, 0.017, rubber, 0, -0.033, 0.264, 0.005)
      p.link([0, -0.074, 0.236], [0, -0.024, 0.13], 0.013, finish)
      for (let i = 0; i < 12; i++) p.box(0.058, 0.003, 0.004, iron, 0, 0.016 - i * 0.009, 0.272)
    }
    p.tube(0.014, length - 0.14, steel, 0, 0.009, -(length + 0.14) / 2)
    p.tube(0.019, 0.056, carbon, 0, 0.009, -length + 0.028)
    for (let j = 0; j < 4; j++) p.tube(0.0198, 0.005, iron, 0, 0.009, -length + 0.006 + j * 0.009)
    if (!pump) {
      if (!ak) {
        p.box(0.05, 0.055, end - 0.14, finish, 0, 0.005, -(end + 0.14) / 2, 0.009)
        p.box(0.04, 0.007, end + 0.054, rubber, 0, 0.033, -(end - 0.054) / 2, 0.002)
        for (let i = 0; i < (end + 0.04) / 0.013; i++)
          p.box(0.033, 0.008, 0.008, iron, 0, 0.04, 0.047 - i * 0.013, 0.001)
        for (let s of [-1, 1]) {
          for (let i = 0; i < (end - 0.175) / 0.025; i++) {
            p.box(0.004, 0.009, 0.017, black, 0.024 * s, 0.013, -0.167 - i * 0.025, 0.002)
            p.box(0.004, 0.006, 0.017, carbon, 0.024 * s, -0.003, -0.167 - i * 0.025, 0.001)
          }
          p.box(0.006, 0.025, 0.021, iron, s * 0.024, 0.045, -end + 0.014, 0.002).rotation.z =
            s * 0.33
        }
        p.box(0.004, 0.028, 0.006, rubber, 0, 0.048, -end + 0.014)
        mag.box(0.036, 0.147, 0.077, ak ? iron : carbon, 0, -0.103, -0.104, 0.006).rotation.x = ak
          ? 0.19
          : 0.095
        for (let i = 0; i < 5; i++)
          mag.box(0.039, 0.006, 0.076, iron, 0, -0.082 - i * 0.017, -0.11, 0.001)
        mag.box(0.041, 0.013, 0.078, rubber, 0, -0.171, -0.117, 0.003)
      }
      bolt.box(0.023, 0.019, 0.097, steel, 0.021, 0.009, -0.042, 0.004)
      p.box(0.008, 0.025, 0.109, black, 0.023, 0.009, -0.042)
      if (!ak) optic(p, sniper)
      else {
        p.box(0.048, 0.008, 0.048, rubber, 0, 0.043, -0.131)
        for (const s of [-1, 1]) p.box(0.008, 0.009, 0.018, steel, 0.013 * s, 0.048, -0.124)
      }
    } else {
      p.tube(0.016, 0.379, iron, 0, -0.024, -0.307)
      mag.tube(0.009, 0.066, 0xa53124, 0, -0.054, -0.083)
      mag.tube(0.0095, 0.013, brass, 0, -0.054, -0.055)
      bolt.tube(0.03, 0.157, finish, 0, -0.02, -0.251)
      for (let i = 0; i < 12; i++) bolt.tube(0.031, 0.004, carbon, 0, -0.02, -0.19 - i * 0.011)
      p.tube(0.013, 0.21, black, 0, 0.01, -0.147)
      p.box(0.006, 0.016, 0.013, brass, 0, 0.031, -0.553)
    }
    for (const s of [-1, 1]) {
      for (const z of [0.056, 0.02, -0.073, -0.137]) {
        p.link([s * 0.022, -0.009, z], [s * 0.03, -0.009, z], 0.005, steel)
        p.link([s * 0.029, -0.009, z], [s * 0.031, -0.009, z], 0.0023, black)
      }
      p.box(0.008, 0.014, 0.038, carbon, s * 0.028, -0.011, 0.008, 0.003).rotation.x = 0.38
    }
    p.box(0.072, 0.012, 0.023, carbon, 0, 0.024, 0.07, 0.003)
    stencil(
      g,
      'HF   /   ' + (ak ? '47' : smg ? '05' : sniper ? '08' : pump ? '12' : '04'),
      0.081,
      -0.0265,
      0.008,
      -0.083,
    ).rotation.y = -Math.PI / 2
  }
  // Separate moving and removable parts so equipment changes also appear in the viewer.
  const device = new T.Group(),
    brake = new Parts()
  device.name = 'compensator'
  brake.tube(0.022, 0.055, carbon, 0, 0.009, -length - 0.019, 32)
  for (let i = 0; i < 3; i++) brake.tube(0.023, 0.004, steel, 0, 0.009, -length - 0.006 - i * 0.014)
  for (const sign of [-1, 1])
    for (let j = 0; j < 3; j++)
      brake.box(0.003, 0.01, 0.008, black, sign * 0.0215, 0.009, -length - 0.013 - j * 0.014, 0.001)
  brake.tube(0.013, 0.001, black, 0, 0.009, -length - 0.047)
  brake.finish(device)
  device.visible = false
  g.add(device)
  if (sniper) {
    bolt.link([0.022, 0.01, 0.024], [0.068, -0.015, 0.025], 0.005, iron)
    bolt.add(new T.SphereGeometry(0.012, 14, 9), carbon, 0.068, -0.015, 0.025)
  }
  if (!pistol) {
    for (const sign of [-1, 1]) {
      p.box(0.007, 0.019, 0.035, carbon, sign * 0.026, 0.012, 0.032, 0.003)
      p.tube(0.004, 0.012, steel, sign * 0.029, 0.018, 0.049, 10)
      for (let j = 0; j < 5; j++)
        p.box(0.003, 0.013, 0.002, steel, sign * 0.029, 0.01, 0.022 + j * 0.005)
      p.link([0.022 * sign, -0.02, 0.07], [0.029 * sign, -0.024, 0.142], 0.003, steel)
    }
  }
  p.finish(g)
  g.children.forEach((child) => {
    if (child instanceof T.Mesh && child.material.vertexColors) {
      child.name = 'receiver'
      child.material = child.material.clone()
    }
  })
  bolt.finish(slide)
  mag.finish(magazine)
  magazine.visible = !pump
  slide.name = 'action'
  magazine.name = 'magazine'
  support.name = 'support'
  g.add(slide, magazine, grip, support)
  return {
    g,
    slide,
    muzzle,
    device,
    support,
    grip,
    magazine,
    sight: pistol ? 0.044 : pump ? 0.048 : ak ? 0.056 : 0.083,
  }
}

type Rig = {
  model: Model
  ammo: number
  slide: T.Object3D
  magazine: T.Object3D
  grip: T.Object3D
  support: T.Object3D
}
export function articulate(g: Rig, elapsed: number, fraction: number) {
  const smooth = T.MathUtils.smoothstep
  const pump = g.model === 'haymaker',
    bolt = g.model === 'scope',
    pistol = g.model === 'sidekick'
  const trigger = g.grip.getObjectByName('digit0')
  if (trigger) {
    const press = Math.max(0, 1 - elapsed / 0.135)
    trigger.rotation.y = -0.35 + press * 0.31 - 0.43 * Math.sin(Math.PI * fraction)
    trigger.rotation.x = 0.16
    flex(trigger, press * 0.22 - 0.17 * Math.sin(Math.PI * fraction))
  }
  const empty = g.ammo === 0
  const reach = smooth(fraction, 0.01, 0.2) * (1 - smooth(fraction, 0.76, 0.97))
  const release = smooth(fraction, 0.02, 0.1) * (1 - smooth(fraction, 0.14, 0.21))
  const returnGrip = smooth(fraction, 0.74, 0.81) * (1 - smooth(fraction, 0.88, 0.98))
  const open = release + returnGrip
  for (const digit of g.support.children) {
    if (digit.name.startsWith('digit')) {
      const i = Number(digit.name[5])
      flex(digit, open * 0.46)
      digit.rotation.y = open * (0.52 - i * 0.07) + reach * 0.09
      digit.rotation.x = open * (i - 1.5) * 0.09
    } else if (digit.name === 'thumb') {
      digit.rotation.y = -open * 0.48
      flex(digit, -open * 0.31)
    }
  }
  // A retained magazine follows the palm. An empty one falls clear before
  // the support hand brings the replacement up from below the frame.
  const seat = smooth(fraction, 0.49, 0.73)
  const pull = smooth(fraction, 0.21, 0.46)
  const drop = empty && fraction < 0.48
  const out = drop
    ? Math.min(1, Math.pow(Math.max(0, fraction - 0.1) / 0.29, 2))
    : pull * (1 - seat)
  const handOut = empty ? smooth(fraction, 0.13, 0.43) * (1 - seat) : out
  const tap = Math.sin(Math.PI * smooth(fraction, 0.71, 0.79)) * 0.006
  const mag = g.magazine,
    hand = g.support
  mag.visible = !pump && !(drop && out >= 1)
  mag.position.set(-0.065 * out * out, -0.31 * out + tap, (pistol ? 0.09 : 0.038) * out)
  mag.rotation.set(out * (g.model === 'rifle' ? -0.32 : 0.12), 0, out * (drop ? 0.55 : 0.15))
  const cycle =
    pump || bolt
      ? bolt
        ? smooth(elapsed, 0.26, 0.46) * (1 - smooth(elapsed, 0.57, 0.78))
        : smooth(elapsed, 0.15, 0.29) * (1 - smooth(elapsed, 0.32, 0.48))
      : Math.sin(
          Math.PI *
            Math.min(
              1,
              elapsed /
                (pistol
                  ? 0.09
                  : g.model === 'chatter'
                    ? 0.064
                    : g.model === 'carbine'
                      ? 0.072
                      : 0.093),
            ),
        )
  const base = pistol ? 0.002 : g.model === 'chatter' ? -0.177 : -0.246
  hand.position.set(
    -0.065 * handOut * handOut - 0.013 * reach - 0.046 * open,
    T.MathUtils.lerp(pistol ? -0.045 : -0.022, pistol ? -0.108 : -0.09, reach) -
      handOut * 0.31 +
      tap,
    T.MathUtils.lerp(base, pistol ? 0.036 : -0.105, reach) + handOut * (pistol ? 0.09 : 0.038),
  )
  hand.rotation.set(-0.18 + reach * 0.28, open * 0.3, -0.12 + reach * 0.18 + handOut * 0.15)
  if (pump) {
    const insert = smooth(fraction, 0.18, 0.82)
    mag.visible = fraction > 0.1 && fraction < 0.84
    mag.rotation.set(0, 0, 0)
    mag.position.set(-0.042 * (1 - insert), -0.1 * (1 - insert), 0.06 - 0.085 * insert)
    hand.position.set(
      mag.position.x * reach,
      T.MathUtils.lerp(-0.022, mag.position.y - 0.026, reach),
      T.MathUtils.lerp(base, mag.position.z - 0.082, reach) + cycle * 0.075,
    )
  }
  if (bolt)
    g.slide.rotation.z = -0.68 * smooth(elapsed, 0.16, 0.26) * (1 - smooth(elapsed, 0.77, 0.89))
  const rack =
    empty && !pump && !pistol ? 0.033 * Math.sin(Math.PI * smooth(fraction, 0.76, 0.95)) : 0
  g.slide.position.z =
    pistol && empty
      ? 0.033 * (1 - smooth(fraction, 0.78, 0.84))
      : cycle * (bolt ? 0.078 : pump ? 0.075 : g.model === 'rifle' ? 0.055 : 0.03) + rack
}
