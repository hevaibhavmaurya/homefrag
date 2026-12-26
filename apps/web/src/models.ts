// Every drone and gun is built from code, so there are no model files to download.
import * as T from 'three'

const std = (color: number, rough = 0.45, metal = 0.15, extra = {}) =>
  new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra })

export const MAT = {
  red: std(0xe8391c, 0.35),
  teal: std(0x0f7f86, 0.35),
  ivory: std(0xf1e7d3, 0.4),
  dark: std(0x24262a, 0.5, 0.6),
  steel: std(0x9aa0a6, 0.3, 0.9),
  black: std(0x101113, 0.25, 0.5),
  yellow: std(0xffc61a, 0.4),
  plum: std(0x4a1220, 0.35, 0.3),
}
const glow = (color: number, k = 1) =>
  new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), toneMapped: false })

const mesh = (geo: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0) => {
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  return m
}

let glowTex: T.CanvasTexture
export function glowTexture() {
  if (glowTex) return glowTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!,
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.25, 'rgba(255,255,255,.55)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return (glowTex = new T.CanvasTexture(c))
}
export function glowSprite(color: number, size: number) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTexture(),
      color,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  s.scale.setScalar(size)
  return s
}

// A lens that faces the player. The iris brightens while the drone charges a shot.
function eye(r: number, color: number) {
  const g = new T.Group()
  const ring = mesh(new T.TorusGeometry(r, r * 0.22, 10, 28), MAT.steel)
  const well = mesh(new T.CylinderGeometry(r, r * 1.1, r * 0.6, 28), MAT.black, 0, 0, -r * 0.2)
  well.rotation.x = Math.PI / 2
  const iris = mesh(new T.SphereGeometry(r * 0.62, 18, 12), glow(color, 1.1), 0, 0, 0.0)
  const halo = glowSprite(color, r * 4)
  halo.position.z = r * 0.7
  g.add(ring, well, iris, halo)
  g.userData = { iris, halo, base: r * 4 }
  return g
}

function rotor(r: number, mat: T.Material) {
  const g = new T.Group()
  g.add(mesh(new T.TorusGeometry(r, r * 0.11, 8, 28), mat))
  g.children[0].rotation.x = Math.PI / 2
  const blades = new T.Group()
  for (let i = 0; i < 3; i++) {
    const b = mesh(new T.BoxGeometry(r * 0.9, r * 0.05, r * 0.2), MAT.dark, r * 0.45, 0, 0)
    b.rotation.x = 0.35
    const h = new T.Group()
    h.add(b)
    h.rotation.y = (i * Math.PI * 2) / 3
    blades.add(h)
  }
  g.add(blades, mesh(new T.CylinderGeometry(r * 0.17, r * 0.17, r * 0.25, 12), MAT.steel))
  g.userData.spin = blades
  return g
}

function gnat() {
  const g = new T.Group(),
    rotors: T.Object3D[] = []
  const body = mesh(new T.SphereGeometry(0.125, 24, 16), MAT.red)
  body.scale.set(1, 0.86, 1.1)
  const belt = mesh(new T.TorusGeometry(0.122, 0.014, 8, 32), MAT.dark)
  belt.rotation.x = Math.PI / 2
  belt.scale.z = 1
  belt.scale.y = 1.1
  g.add(body, belt)
  for (const s of [-1, 1]) {
    const arm = mesh(new T.BoxGeometry(0.1, 0.024, 0.04), MAT.dark, s * 0.15, 0.035, 0)
    arm.rotation.z = s * 0.35
    const r = rotor(0.085, MAT.red)
    r.position.set(s * 0.225, 0.075, 0)
    rotors.push(r.userData.spin)
    const foot = mesh(new T.CylinderGeometry(0.008, 0.004, 0.09, 6), MAT.steel, s * 0.06, -0.13, 0.02)
    foot.rotation.z = s * 0.4
    g.add(arm, r, foot)
  }
  const e = eye(0.058, 0xffd98a)
  e.position.set(0, 0.0, 0.125)
  g.add(e)
  return { g, eye: e, rotors }
}

function lancer() {
  const g = new T.Group(),
    rotors: T.Object3D[] = []
  const body = mesh(new T.CylinderGeometry(0.09, 0.05, 0.44, 8), MAT.teal)
  body.rotation.x = Math.PI / 2
  body.scale.x = 1.25
  const nose = mesh(new T.CylinderGeometry(0.07, 0.092, 0.07, 8), MAT.ivory, 0, 0, 0.25)
  nose.rotation.x = Math.PI / 2
  nose.scale.x = 1.25
  g.add(body, nose)
  for (const s of [-1, 1]) {
    const sh = new T.Shape()
    sh.moveTo(0, 0.1)
    sh.lineTo(0.3, -0.06)
    sh.lineTo(0.3, -0.14)
    sh.lineTo(0, -0.12)
    const w = new T.Mesh(
      new T.ExtrudeGeometry(sh, {
        depth: 0.018,
        bevelEnabled: true,
        bevelSize: 0.006,
        bevelThickness: 0.006,
        bevelSegments: 1,
      }),
      MAT.teal,
    )
    w.rotation.x = Math.PI / 2
    w.scale.x = s
    w.position.set(s * 0.07, 0.02, 0)
    g.add(w)
    const r = rotor(0.09, MAT.ivory)
    r.position.set(s * 0.32, 0.03, -0.09)
    rotors.push(r.userData.spin)
    g.add(r)
    const gun = mesh(new T.CylinderGeometry(0.016, 0.02, 0.26, 10), MAT.dark, s * 0.13, -0.05, 0.14)
    gun.rotation.x = Math.PI / 2
    g.add(gun)
  }
  const fin = mesh(new T.BoxGeometry(0.016, 0.13, 0.1), MAT.yellow, 0, 0.12, -0.15)
  fin.rotation.x = -0.4
  g.add(fin)
  const e = eye(0.055, 0x9ffcff)
  e.position.set(0, 0, 0.29)
  g.add(e)
  return { g, eye: e, rotors }
}

function shellback() {
  const g = new T.Group(),
    rotors: T.Object3D[] = [],
    shells = []
  g.add(mesh(new T.IcosahedronGeometry(0.19, 1), MAT.dark))
  for (const s of [-1, 1]) {
    // each half of the shell swings open when it is about to shoot
    const hinge = new T.Group()
    hinge.position.set(s * 0.08, 0, -0.17)
    const half = new T.Mesh(
      new T.SphereGeometry(
        0.29,
        24,
        18,
        s > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
        Math.PI,
        0.25,
        Math.PI - 0.5,
      ),
      MAT.ivory,
    )
    half.material.side = T.DoubleSide
    half.position.set(-s * 0.08, 0, 0.17)
    const strip = new T.Mesh(new T.TorusGeometry(0.292, 0.016, 8, 24, Math.PI), MAT.red)
    strip.rotation.set(Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2)
    strip.position.copy(half.position)
    hinge.add(half, strip)
    hinge.userData.s = s
    shells.push(hinge)
    g.add(hinge)
    const r = rotor(0.1, MAT.dark)
    r.position.set(s * 0.39, 0.09, -0.08)
    rotors.push(r.userData.spin)
    g.add(r)
    const arm = mesh(new T.BoxGeometry(0.14, 0.035, 0.05), MAT.dark, s * 0.31, 0.06, -0.08)
    g.add(arm)
  }
  const e = eye(0.09, 0xff7a3c)
  e.position.z = 0.18
  g.add(e)
  return { g, eye: e, rotors, shells }
}

function overseer() {
  const g = new T.Group(),
    pods = []
  const core = mesh(new T.IcosahedronGeometry(0.36, 2), MAT.plum)
  const cage = new T.Group()
  for (let i = 0; i < 3; i++) {
    const r = mesh(new T.TorusGeometry(0.45, 0.022, 10, 48), MAT.steel)
    r.rotation.y = (i * Math.PI) / 3
    cage.add(r)
  }
  const crown = new T.Group()
  for (let i = 0; i < 7; i++) {
    const a = (i / 6 - 0.5) * 2.1,
      c = mesh(
        new T.ConeGeometry(0.045, 0.26 - Math.abs(a) * 0.05, 5),
        MAT.yellow,
        Math.sin(a) * 0.47,
        Math.cos(a) * 0.47,
        -0.05,
      )
    c.rotation.z = -a
    crown.add(c)
  }
  g.add(core, cage, crown)
  const shield = new T.Mesh(
    new T.SphereGeometry(0.52, 28, 20),
    new T.MeshBasicMaterial({
      color: 0xffb04a,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  g.add(shield)
  for (let i = 0; i < 3; i++) {
    const p = new T.Group()
    p.add(mesh(new T.IcosahedronGeometry(0.1, 0), MAT.red))
    const h = mesh(new T.TorusGeometry(0.13, 0.016, 8, 24), MAT.steel)
    p.add(h)
    const gl = glowSprite(0xffa040, 0.5)
    p.add(gl)
    pods.push(p)
    g.add(p)
  }
  const e = eye(0.17, 0xffe08a)
  e.position.z = 0.34
  g.add(e)
  return { g, eye: e, rotors: [], pods, shield, cage }
}

export const makeDrone = (
  type: keyof typeof import('../../../packages/content/index.ts').DRONES,
): {
  g: T.Group
  eye: T.Group
  rotors: T.Object3D[]
  shells?: T.Group[]
  pods?: T.Group[]
  shield?: T.Mesh
  cage?: T.Group
} => ({ gnat, lancer, shellback, overseer })[type]()

// Gun outlines are drawn side-on as [forward, up] points, then given thickness.
function plate(pts: number[][], width: number, mat: T.Material, bevel = 0.004) {
  const s = new T.Shape()
  pts.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)))
  s.closePath()
  const geo = new T.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  })
  geo.translate(0, 0, -width / 2)
  geo.rotateY(Math.PI / 2)
  return new T.Mesh(geo, mat)
}
const tube = (r: number, len: number, mat: T.Material, fwd: number, up: number, r2 = r) => {
  const m = mesh(new T.CylinderGeometry(r2, r, len, 18), mat, 0, up, -fwd)
  m.rotation.x = -Math.PI / 2
  return m
}
const sights = (g: T.Group, back: number, front: number, y: number) => {
  g.add(mesh(new T.BoxGeometry(0.006, 0.014, 0.006), MAT.yellow, 0, y, -front))
  for (const s of [-1, 1])
    g.add(mesh(new T.BoxGeometry(0.007, 0.014, 0.008), MAT.black, s * 0.01, y, -back))
}

function sidekick() {
  const g = new T.Group()
  const slide = plate(
    [
      [-0.03, 0.0],
      [0.17, 0.0],
      [0.185, 0.012],
      [0.185, 0.042],
      [0.0, 0.046],
      [-0.035, 0.036],
    ],
    0.03,
    MAT.ivory,
  )
  g.add(
    slide,
    plate(
      [
        [-0.03, -0.004],
        [0.15, -0.004],
        [0.15, -0.02],
        [0.06, -0.024],
        [0.02, -0.03],
        [-0.02, -0.13],
        [-0.065, -0.125],
        [-0.035, -0.03],
      ],
      0.026,
      MAT.dark,
    ),
    plate(
      [
        [0.02, -0.03],
        [0.065, -0.026],
        [0.06, -0.055],
        [0.015, -0.055],
      ],
      0.007,
      MAT.dark,
      0.002,
    ),
    tube(0.009, 0.03, MAT.black, 0.195, 0.024),
  )
  for (let i = 0; i < 4; i++)
    g.add(mesh(new T.BoxGeometry(0.041, 0.028, 0.004), MAT.steel, 0, 0.022, 0.018 - i * 0.01))
  g.add(mesh(new T.BoxGeometry(0.041, 0.006, 0.09), MAT.yellow, 0, 0.012, -0.12))
  sights(g, -0.02, 0.17, 0.057)
  return { g, slide, muzzle: new T.Vector3(0, 0.024, -0.22) }
}
function chatter() {
  const g = new T.Group()
  const slide = mesh(new T.BoxGeometry(0.05, 0.012, 0.03), MAT.steel, 0, 0.03, -0.05)
  g.add(
    plate(
      [
        [-0.08, -0.012],
        [0.16, -0.012],
        [0.2, 0.004],
        [0.2, 0.036],
        [0.15, 0.05],
        [-0.06, 0.05],
        [-0.085, 0.035],
      ],
      0.036,
      MAT.teal,
    ),
    slide,
    plate(
      [
        [-0.03, -0.015],
        [0.01, -0.015],
        [-0.005, -0.12],
        [-0.048, -0.115],
      ],
      0.024,
      MAT.dark,
    ),
    plate(
      [
        [0.06, -0.015],
        [0.1, -0.015],
        [0.115, -0.17],
        [0.078, -0.172],
      ],
      0.02,
      MAT.ivory,
    ),
    plate(
      [
        [-0.085, 0.035],
        [-0.085, 0.015],
        [-0.2, 0.0],
        [-0.2, -0.06],
        [-0.215, -0.06],
        [-0.215, 0.035],
      ],
      0.014,
      MAT.dark,
    ),
    plate(
      [
        [0.13, -0.014],
        [0.165, -0.014],
        [0.16, -0.07],
        [0.135, -0.07],
      ],
      0.018,
      MAT.dark,
    ),
    tube(0.016, 0.1, MAT.dark, 0.25, 0.02),
    tube(0.02, 0.035, MAT.yellow, 0.3, 0.02),
    mesh(new T.BoxGeometry(0.018, 0.008, 0.15), MAT.dark, 0, 0.056, -0.05),
  )
  sights(g, 0.0, 0.12, 0.066)
  return { g, slide, muzzle: new T.Vector3(0, 0.02, -0.33) }
}
function haymaker() {
  const g = new T.Group()
  const slide = tube(0.027, 0.11, MAT.dark, 0.2, -0.014)
  g.add(
    plate(
      [
        [-0.08, -0.025],
        [0.1, -0.025],
        [0.11, 0.0],
        [0.1, 0.045],
        [-0.05, 0.05],
        [-0.09, 0.03],
      ],
      0.04,
      MAT.red,
    ),
    plate(
      [
        [-0.085, 0.03],
        [-0.07, -0.02],
        [-0.14, -0.09],
        [-0.23, -0.1],
        [-0.235, -0.01],
      ],
      0.03,
      MAT.ivory,
    ),
    tube(0.019, 0.34, MAT.steel, 0.26, 0.026),
    tube(0.015, 0.28, MAT.dark, 0.23, -0.014),
    slide,
    tube(0.026, 0.03, MAT.black, 0.43, 0.026),
  )
  for (let i = 0; i < 4; i++)
    g.add(
      mesh(
        new T.CylinderGeometry(0.0095, 0.0095, 0.036, 10),
        MAT.yellow,
        0.03,
        0.012,
        0.05 - i * 0.026,
      ),
    )
  sights(g, -0.02, 0.42, 0.058)
  return { g, slide, muzzle: new T.Vector3(0, 0.026, -0.46) }
}
export function makeGun(
  id: (typeof import('../../../packages/content/index.ts').GUNS)[number]['model'],
) {
  const model = id === 'sidekick' ? sidekick() : id === 'haymaker' ? haymaker() : chatter()
  const { g, muzzle } = model
  const long = id === 'scope' || id === 'rifle' || id === 'carbine'
  if (long) {
    const length = id === 'scope' ? 0.44 : id === 'rifle' ? 0.28 : 0.2
    g.add(tube(0.014, length, MAT.steel, 0.31 + length / 2, 0.02))
    muzzle.z = -0.31 - length
    for (let i = 0; i < 9; i++)
      g.add(tube(0.027, 0.014, id === 'rifle' ? MAT.red : MAT.dark, 0.2 + i * 0.018, 0.02))
    if (id === 'scope')
      g.add(tube(0.033, 0.23, MAT.black, 0.04, 0.09), tube(0.029, 0.01, MAT.teal, -0.08, 0.09))
  }
  const glove = new T.Group()
  for (let i = 0; i < 4; i++)
    glove.add(
      mesh(
        new T.CapsuleGeometry(0.011, 0.04, 3, 7).rotateZ(Math.PI / 2),
        i === 0 ? MAT.steel : MAT.dark,
        0,
        -0.025 - i * 0.019,
        0.02,
      ),
    )
  glove.add(mesh(new T.SphereGeometry(0.042, 12, 8), MAT.black, 0.036, -0.064, 0.045))
  g.add(glove)
  const support = glove.clone()
  support.position.set(-0.034, -0.01, id === 'sidekick' ? -0.04 : -0.17)
  support.rotation.z = -0.62
  g.add(support)
  return { ...model, support }
}
export function ammoCrate() {
  const g = new T.Group()
  g.add(mesh(new T.BoxGeometry(0.32, 0.19, 0.21), MAT.dark))
  for (let i = -1; i <= 1; i++) g.add(mesh(new T.BoxGeometry(0.032, 0.2, 0.22), MAT.yellow, i * 0.074))
  return g
}

export function makePickup() {
  const g = new T.Group()
  g.add(
    mesh(new T.BoxGeometry(0.2, 0.2, 0.2), MAT.ivory),
    mesh(new T.BoxGeometry(0.13, 0.04, 0.21), MAT.red),
    mesh(new T.BoxGeometry(0.04, 0.13, 0.21), MAT.red),
    mesh(new T.BoxGeometry(0.21, 0.04, 0.13), MAT.red),
    mesh(new T.BoxGeometry(0.21, 0.13, 0.04), MAT.red),
    glowSprite(0xffffff, 0.7),
  )
  return g
}

// Stand-in room for when there is no camera.
export function makeRoom() {
  const g = new T.Group()
  const wall = std(0xd9c9ad, 0.9, 0),
    wood = std(0x9a6b43, 0.7, 0),
    white = std(0xf5efe2, 0.7, 0)
  const add = (w: number, h: number, d: number, m: T.Material, x: number, y: number, z: number) =>
    g.add(mesh(new T.BoxGeometry(w, h, d), m, x, y, z))
  const box = new T.Mesh(
    new T.BoxGeometry(11, 3.2, 11),
    [wall, wall, white, wood, wall, wall].map((m) => {
      const c = m.clone()
      c.side = T.BackSide
      return c
    }),
  )
  box.position.y = 0.1
  g.add(box)
  for (const [x, z, r] of [
    [0, -5.45, 0],
    [5.45, 0, 1],
    [-5.45, 0, 1],
    [0, 5.45, 0],
  ])
    add(r ? 0.06 : 11, 0.14, r ? 11 : 0.06, white, x, -1.42, z)
  add(2.4, 1.5, 0.08, white, -2.4, 0.35, -5.45)
  g.add(
    mesh(
      new T.BoxGeometry(2.2, 1.3, 0.1),
      new T.MeshBasicMaterial({ color: 0xbfe0ea }),
      -2.4,
      0.35,
      -5.44,
    ),
  )
  add(0.06, 1.3, 0.12, white, -2.4, 0.35, -5.42)
  add(2.6, 0.45, 1.0, std(0x3e6d73, 0.95, 0), 2.2, -1.2, -4.8)
  add(2.6, 0.7, 0.3, std(0x35626a, 0.95, 0), 2.2, -0.85, -5.2)
  add(1.1, 1.9, 0.4, wood, 5.2, -0.5, -3)
  add(1.0, 2.1, 0.08, wood, -5.4, -0.45, 2)
  for (let i = 0; i < 9; i++)
    add(0.09, 0.32, 0.22, [MAT.red, MAT.teal, MAT.ivory, MAT.yellow][i % 4], 4.9, 0.6, -3.4 + i * 0.1)
  const rug = mesh(new T.CircleGeometry(1.9, 48), std(0xc4523a, 1, 0), 0.4, -1.485, -3)
  rug.rotation.x = -Math.PI / 2
  g.add(rug)
  const lamp = mesh(
    new T.CylinderGeometry(0.16, 0.26, 0.28, 24, 1, true),
    new T.MeshBasicMaterial({ color: 0xffe9b8, side: T.DoubleSide }),
    0.1,
    0.35,
    -5.0,
  )
  g.add(lamp)
  add(0.03, 1.6, 0.03, MAT.dark, 0.1, -0.6, -5.0)
  return g
}
