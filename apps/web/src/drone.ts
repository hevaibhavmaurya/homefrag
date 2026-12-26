import * as T from 'three'
import { Parts, stencil, steel, iron, rubber, brass, signal, carbon } from './fabrication.ts'
import { glowSprite } from './models.ts'
type Kind = keyof typeof import('../../../packages/content/index.ts').DRONES
const lens = new T.MeshPhysicalMaterial({
  color: 0x06111e,
  metalness: 0.52,
  roughness: 0.085,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
})
const blur = new T.MeshBasicMaterial({
  color: 0x758083,
  opacity: 0.14,
  transparent: true,
  side: T.DoubleSide,
  depthWrite: false,
})
const lamps = new Map<number, T.MeshBasicMaterial>()
function light(g: T.Group, color: number, x: number, y: number, z: number, w: number, h: number) {
  let m = lamps.get(color)
  if (!m) {
    m = new T.MeshBasicMaterial({ color, toneMapped: false })
    lamps.set(color, m)
  }
  const o = new T.Mesh(new T.BoxGeometry(w, h, 0.003), m)
  o.position.set(x, y, z)
  g.add(o)
  const aura = glowSprite(color, w * 2.8)
  aura.position.set(x, y, z + 0.003)
  aura.material.opacity = 0.48
  g.add(aura)
  return o
}
function optics() {
  const eye = new T.Group(),
    p = new Parts()
  p.box(0.131, 0.097, 0.101, iron, 0, 0, 0, 0.019)
  for (const s of [-1, 1]) {
    p.box(0.011, 0.083, 0.063, rubber, s * 0.074, 0.027, -0.008, 0.005)
    p.cyl(0.024, 0.027, steel, s * 0.067, 0, 0).rotation.z = 1.571
    for (let i = 0; i < 4; i++) p.box(0.003, 0.007, 0.044, rubber, s * 0.065, 0.012 - i * 0.012, 0)
  }
  for (const [z, r, material] of [
    [0.042, 0.053, rubber],
    [0.055, 0.048, steel],
    [0.06, 0.046, rubber],
    [0.072, 0.045, iron],
    [0.078, 0.042, rubber],
    [0.081, 0.038, brass],
    [0.083, 0.036, rubber],
  ])
    p.tube(r, 0.009, material, 0, 0, z, 40)
  for (let i = 0; i < 32; i++)
    p.box(
      0.002,
      0.004,
      0.012,
      steel,
      0.046 * Math.cos(i * 0.19635),
      0.046 * Math.sin(i * 0.19635),
      0.065,
    ).rotation.z = i * 0.19635
  p.finish(eye)
  const glass = new T.Mesh(new T.SphereGeometry(0.033, 24, 12), lens)
  glass.scale.z = 0.26
  glass.position.z = 0.084
  eye.add(glass)
  const iris = light(eye, 0xff3820, 0, 0, 0.094, 0.009, 0.006)
  const halo = glowSprite(0xff3112, 0.1)
  halo.position.z = 0.097
  eye.add(halo)
  eye.userData = { iris, halo, base: 0.1 }
  return eye
}
function build(kind: Kind) {
  const g = new T.Group(),
    frame = new Parts(),
    eye = optics(),
    rotors: T.Group[] = [],
    shells: T.Group[] = [],
    pods: T.Group[] = []
  const heavy = kind === 'shellback',
    boss = kind === 'overseer',
    fast = kind === 'lancer'
  const armor = heavy ? 0xa89a7e : fast ? 0x59645c : boss ? 0x5d6165 : 0xa8ada7
  const span = heavy ? 0.32 : fast ? 0.314 : 0.275
  const length = fast ? 0.46 : 0.344
  frame.box(0.189, 0.104, length, carbon, 0, 0.012, 0, 0.018)
  frame.box(0.17, 0.019, length + 0.01, rubber, 0, -0.04, 0, 0.008)
  frame.box(0.154, 0.046, length * 0.79, armor, 0, 0.075, -0.011, 0.011)
  frame.box(0.105, 0.017, length * 0.58, iron, 0, 0.102, -0.02, 0.004)
  frame.box(0.094, 0.003, 0.073, carbon, 0, 0.112, -0.046)
  for (let i = 0; i < 7; i++) frame.box(0.07, 0.005, 0.005, rubber, 0, 0.112, 0.008 + i * 0.011)
  for (const s of [-1, 1]) {
    frame.box(0.041, 0.08, length * 0.88, armor, s * 0.086, 0.038, -0.011, 0.011).rotation.z = -s * 0.19
    frame.box(0.056, 0.057, 0.095, iron, s * 0.065, 0.026, length / 2 - 0.016, 0.009)
    frame.box(0.04, 0.025, 0.02, rubber, s * 0.064, 0.025, length / 2 + 0.026, 0.006)
    frame.tube(0.013, 0.013, steel, s * 0.064, 0.025, length / 2 + 0.036)
    frame.tube(0.01, 0.014, 0x080d14, s * 0.064, 0.025, length / 2 + 0.037)
    frame.box(0.023, 0.071, 0.016, steel, s * 0.06, -0.054, 0.108, 0.003)
    frame.box(0.008, 0.014, 0.143, signal, s * 0.108, 0.046, 0.06)
    for (let i = 0; i < 10; i++)
      frame.box(0.006, 0.029, 0.006, rubber, s * 0.106, 0.04, -0.136 + i * 0.012).rotation.x = 0.31
    for (let i = 0; i < 4; i++) frame.cyl(0.004, 0.004, steel, s * 0.066, 0.098, -0.116 + i * 0.07, 6)
    frame.link([s * 0.052, 0.078, -0.124], [s * 0.105, 0.196, -0.197], 0.004, rubber, 0.002)
    frame.link([s * 0.052, 0.078, -0.124], [s * 0.065, 0.109, -0.143], 0.008, steel)
    frame.link([s * 0.076, -0.038, 0.035], [s * 0.124, -0.17, 0.018], 0.008, carbon)
    frame.link([s * 0.073, -0.034, -0.11], [s * 0.124, -0.17, -0.103], 0.007, iron)
    frame.tube(0.009, 0.194, rubber, s * 0.124, -0.17, -0.043)
    frame.tube(0.0095, 0.018, signal, s * 0.124, -0.17, 0.032)
    for (const end of [-1, 1]) {
      const x = s * span,
        z = end * 0.187,
        h = end > 0 ? 0.022 : 0.054
      const start = [s * 0.064, 0.012, end * 0.082]
      frame.link(start, [x, h, z], 0.024, carbon, 0.014)
      frame.link([s * 0.075, -0.024, end * 0.034], [x, h - 0.014, z], 0.009, iron)
      frame.link([x * 0.8, h - 0.003, z * 0.91], [x, h, z], 0.019, armor)
      frame.cable(
        [start, [s * 0.142, 0.044, end * 0.13], [s * 0.192, 0.053, end * 0.14], [x, h + 0.009, z]],
        0.0035,
        end > 0 ? 0xa63515 : rubber,
      )
      for (const [y, r, d, c] of [
        [-0.016, 0.037, 0.025, iron],
        [0.002, 0.034, 0.015, rubber],
        [0.013, 0.029, 0.017, brass],
        [0.023, 0.033, 0.006, steel],
        [0.033, 0.032, 0.016, carbon],
        [0.042, 0.023, 0.005, armor],
        [0.049, 0.009, 0.014, steel],
      ])
        frame.cyl(r, d, c, x, h + y, z, 20)
      for (let i = 0; i < 12; i++) {
        const t = (i * Math.PI) / 6
        frame.cyl(
          0.003,
          0.016,
          0x562d18,
          x + 0.028 * Math.cos(t),
          h + 0.014,
          z + 0.028 * Math.sin(t),
          5,
        )
      }
      light(g, end > 0 ? 0xff4926 : 0x78f9eb, x, h - 0.012, z + 0.036, 0.031, 0.006)
      const spinner = new T.Group(),
        b = new Parts()
      for (const sign of [-1, 1]) {
        const paddle = b.box(0.131, 0.003, 0.019, carbon, sign * 0.074, 0, 0, 0.001)
        paddle.rotation.x = sign * 0.18
        b.box(0.012, 0.0035, 0.019, signal, sign * 0.128, 0, 0).rotation.x = sign * 0.18
      }
      b.cyl(0.013, 0.012, rubber)
      b.cyl(0.006, 0.008, steel, 0, 0.007, 0, 6)
      b.finish(spinner)
      const disk = new T.Mesh(new T.RingGeometry(0.035, 0.139, 40), blur)
      disk.rotation.x = Math.PI / 2
      spinner.add(disk)
      spinner.position.set(x, h + 0.056, z)
      spinner.rotation.y = end * s
      rotors.push(spinner)
      g.add(spinner)
    }
    if (heavy || boss) {
      const panel = new T.Group(),
        p = new Parts()
      p.box(0.07, 0.13, 0.24, armor, s * 0.11, 0, 0.04, 0.017)
      p.box(0.07, 0.019, 0.123, iron, s * 0.11, -0.028, 0.104)
      for (let i = 0; i < 4; i++)
        p.box(0.043, 0.006, 0.004, rubber, s * 0.109, -0.042 + i * 0.017, 0.162)
      p.box(0.054, 0.008, 0.006, signal, s * 0.109, 0.04, 0.162)
      p.finish(panel)
      panel.userData.s = s
      panel.position.set(0, 0.004, 0.04)
      g.add(panel)
      if (heavy) shells.push(panel)
    }
  }
  frame.box(0.09, 0.032, 0.018, carbon, 0, 0.039, length / 2 + 0.016, 0.004)
  frame.cyl(0.05, 0.024, steel, 0, -0.055, 0.106)
  frame.finish(g)
  stencil(
    g,
    heavy ? 'B / 03' : fast ? 'S / 02' : boss ? 'HQ-09' : 'SC-01',
    0.075,
    0,
    0.038,
    length / 2 + 0.026,
  )
  eye.position.set(0, -0.094, 0.122)
  g.add(eye)
  const cage = new T.Group(),
    shield = new T.Mesh(
      new T.SphereGeometry(0.53, 24, 12),
      new T.MeshBasicMaterial({
        color: 0xff8a39,
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
        wireframe: true,
      }),
    )
  if (boss) {
    const hull = new T.Group()
    hull.add(...[...g.children])
    hull.scale.setScalar(2.28)
    g.add(hull, shield, cage)
    for (const y of [-0.22, 0.22]) {
      const ring = new T.Mesh(
        new T.TorusGeometry(0.49, 0.013, 6, 48),
        new T.MeshStandardMaterial({ color: iron, metalness: 0.7 }),
      )
      ring.rotation.x = Math.PI / 2
      ring.position.y = y
      cage.add(ring)
    }
    for (let i = 0; i < 3; i++) {
      const pod = new T.Group(),
        p = new Parts()
      p.cyl(0.114, 0.19, iron)
      p.cyl(0.12, 0.04, signal)
      p.cyl(0.081, 0.22, carbon)
      p.finish(pod)
      light(pod, 0xff4926, 0, 0, 0.116, 0.08, 0.017)
      pods.push(pod)
      g.add(pod)
    }
  } else g.scale.setScalar(heavy ? 1.46 : fast ? 1.17 : 0.86)
  return {
    g,
    eye,
    rotors,
    shells: heavy ? shells : undefined,
    pods: boss ? pods : undefined,
    cage: boss ? cage : undefined,
    shield: boss ? shield : undefined,
  }
}
// Clone a single geometry set for each airframe, reconnecting moving parts by index.
const stock = new Map<Kind, ReturnType<typeof build>>()
export function makeDrone(kind: Kind) {
  let base = stock.get(kind)
  if (!base) {
    base = build(kind)
    stock.set(kind, base)
  }
  const source = new Map<T.Object3D, number>(),
    parts: T.Object3D[] = []
  base.g.traverse((o) => source.set(o, source.size))
  const info = base.eye.userData
  base.eye.userData = {}
  const g = base.g.clone()
  base.eye.userData = info
  g.traverse((o) => parts.push(o))
  const clone = <A extends T.Object3D>(o: A) => parts[source.get(o)!] as A
  const eye = clone(base.eye)
  eye.userData = { iris: clone(info.iris), halo: clone(info.halo), base: info.base }
  return {
    g,
    eye,
    rotors: base.rotors.map(clone),
    shells: base.shells?.map(clone),
    pods: base.pods?.map(clone),
    cage: base.cage && clone(base.cage),
    shield: base.shield && clone(base.shield),
  }
}
