import { Grenades } from './grenades.ts'
// The rules: drones, shooting, damage, waves and upgrades. No page code in here.
import * as T from 'three'
import {
  PLAYER,
  GUNS,
  DRONES,
  BOSS_EVERY,
  buildWave,
  waveRules,
  UPGRADES,
} from '../../../packages/content/index.ts'
import {
  ammoCrate,
  makeDrone,
  makeGun,
  makePickup,
  makeRoom,
  glowSprite,
  glowTexture,
} from './models.ts'
import { Fx } from './fx.ts'
import { sfx, reportShot } from './audio.ts'
import { buzz } from './device.ts'

const V = () => new T.Vector3()
const a = V(),
  b = V(),
  dir = V(),
  right = V()
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo)
const pick = (r: number[]) => rand(r[0], r[1])
const polar = (out: T.Vector3, az: number, el: number, d: number) =>
  out.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, -Math.cos(az) * Math.cos(el) * d)
const COLOURS = { gnat: 0xe8391c, lancer: 0x0f7f86, shellback: 0xf1e7d3, overseer: 0xffc61a }

type Kind = keyof typeof DRONES
type Spec = (typeof DRONES)[Kind]
type Weapon = (typeof GUNS)[number] &
  ReturnType<typeof makeGun> & { ammo: number; slideZ: number; reserve: number }
type Pod = { g: T.Group; hp: number; max: number }
type Drone = Omit<ReturnType<typeof makeDrone>, 'pods'> & {
  type: Kind
  c: Spec
  pos: T.Vector3
  pods: Pod[]
  dead?: boolean
  exposed?: boolean
  shadow: T.Mesh
} & Record<
    | 'az'
    | 'el'
    | 'dist'
    | 'hp'
    | 'max'
    | 'fireT'
    | 'charge'
    | 'burst'
    | 'burstT'
    | 'moveT'
    | 'stun'
    | 'hitT'
    | 'hitsTaken'
    | 'open'
    | 'wob'
    | 'born'
    | 'tAz'
    | 'tEl'
    | 'tDist'
    | 'shieldT'
    | 'spawnT',
    number
  >
type Bolt = { g: T.Group; v: T.Vector3; damage: number; r: number; from: T.Vector3 }
type Pickup = { g: T.Group; life: number; ammo?: boolean }
type Target = { bolt?: Bolt; pickup?: Pickup; drone?: Drone; pod?: Pod }
type Hit = Target & { point: T.Vector3; t: number; miss: number }
type Upgrade = (typeof UPGRADES)[number]
interface Events {
  damage(p: T.Vector3, n: number, crit: boolean): void
  wave(n: number, boss: boolean): void
  toast(t: string): void
  hit(s: string): void
  kill(c: Spec, combo: number): void
  hurt(pan: number): void
  upgrade(list: Upgrade[]): void
  over(): void
}
export class Game {
  grenades: Grenades
  on
  time
  renderer
  scene
  camera
  muzzleLight
  fx
  hold
  gunIx
  aiming
  zoom
  recoil
  shake
  quality
  calm
  shadowMat
  shadowGeo
  state: 'menu' | 'play' | 'pause' | 'upgrade' | 'over' = 'menu'
  range = false
  tall = false
  trigger = false
  fresh = false
  room?: T.Group
  boltGeo?: T.SphereGeometry
  boltMat?: T.MeshBasicMaterial
  stage!: T.Group
  actors!: ReturnType<typeof makeDrone>[]
  drones: Drone[]
  bolts: Bolt[]
  pickups: Pickup[]
  queue: Kind[]
  guns: Weapon[]
  bossDrone: Drone | null = null
  health = 0
  score = 0
  kills = 0
  shots = 0
  hits = 0
  combo = 0
  comboT = 0
  wave = 0
  taken: string[] = []
  fit(index: number, brake: boolean, paint: number) {
    const gun = this.guns[index]
    gun.device.visible = brake
    gun.muzzle.z = -Math.abs(gun.muzzle.z) + (gun.g.userData.extended ? 0.047 : 0) - (brake ? 0.047 : 0)
    gun.g.userData.extended = brake
    const receiver = gun.g.getObjectByName('receiver') as T.Mesh<
      T.BufferGeometry,
      T.MeshStandardMaterial
    >
    receiver?.material.color.setHex([0xffffff, 0x92a18a, 0x96afc9, 0xd79863][paint] ?? 0xffffff)
  }
  cycleTime = 2
  reloading = 0
  cool = 0
  draw = 0
  reloadMax = 0
  spawnT = 0
  clearT = 0
  rules = waveRules(1)
  mods!: import('../../../packages/content/index.ts').Mods

  constructor(canvas: HTMLCanvasElement, events: Events) {
    this.on = events
    this.state = 'menu'
    this.time = 0
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    }))
    r.toneMapping = T.ACESFilmicToneMapping
    r.toneMappingExposure = 1.15
    r.setClearColor(0, 0)
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera(PLAYER.fov, 1, 0.02, 40)
    this.scene.add(this.camera)
    this.scene.environment = this.makeLight()
    this.scene.environmentIntensity = 1.25
    const edge = new T.DirectionalLight(0xabdaff, 3.3)
    edge.position.set(-2, 2, -3)
    this.scene.add(edge)
    const warm = new T.DirectionalLight(0xffb269, 1.15)
    warm.position.set(3, 0.2, -2)
    this.scene.add(warm)
    const sun = new T.DirectionalLight(0xfff1dc, 2.2)
    sun.position.set(2, 5, 3)
    this.scene.add(sun)
    this.muzzleLight = new T.PointLight(0xffc870, 0, 5)
    this.camera.add(this.muzzleLight)
    this.fx = new Fx(this.scene)
    this.grenades = new Grenades(this)
    this.drones = []
    this.bolts = []
    this.pickups = []
    this.queue = []
    this.hold = new T.Group()
    this.hold.scale.setScalar(0.83)
    this.camera.add(this.hold)
    this.guns = GUNS.map((c) => {
      const m = makeGun(c.model)
      m.g.visible = false
      this.hold.add(m.g)
      return { ...c, ...m, reserve: c.mag * 2, ammo: c.mag, slideZ: m.slide.position.z }
    })
    this.gunIx = 3
    this.aiming = false
    this.zoom = 0
    this.recoil = 0
    this.shake = 0
    this.quality = Math.min(devicePixelRatio || 1, 2)
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.shadowMat = new T.MeshBasicMaterial({
      map: glowTexture(),
      color: 0x000000,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
    this.shadowGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.showcase()
    this.resize()
  }

  makeLight() {
    const s = new T.Scene(),
      g = new T.PMREMGenerator(this.renderer)
    const m = (c: number, k: number, w: number, h: number, x: number, y: number, z: number) => {
      const o = new T.Mesh(
        new T.BoxGeometry(w, h, 0.1),
        new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }),
      )
      o.position.set(x, y, z)
      o.lookAt(0, 0, 0)
      s.add(o)
    }
    s.add(
      new T.Mesh(
        new T.SphereGeometry(10, 16, 12),
        new T.MeshBasicMaterial({ color: 0x6f6a62, side: T.BackSide }),
      ),
    )
    m(0xffffff, 7, 5, 3, 0, 7, 1)
    m(0xfff0d8, 4, 2, 4, 6, 2, 4)
    m(0xcfe4ff, 3, 2, 4, -6, 2, 3)
    m(0x5a4636, 1, 8, 8, 0, -7, 0)
    const t = g.fromScene(s, 0.03).texture
    g.dispose()
    return t
  }

  resize() {
    const w = innerWidth,
      h = innerHeight
    if (!w || !h) return
    this.renderer.setPixelRatio(this.quality)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.tall = w < h
    this.camera.updateProjectionMatrix()
  }

  // ---------- menu picture ----------
  showcase() {
    this.stage = new T.Group()
    this.actors = (['lancer'] as const).map((t) => {
      const d = makeDrone(t)
      this.stage.add(d.g)
      return d
    })
    this.scene.add(this.stage)
  }
  drawMenu(dt: number) {
    const t = (this.time += dt),
      tall = this.tall
    this.stage.visible = true
    this.camera.quaternion.identity()
    this.setFov(PLAYER.fov * (tall ? 1 : 0.8))
    const hero = this.actors[0]
    const viewHeight = 2 * Math.tan((this.camera.fov * Math.PI) / 360)
    const width = viewHeight * this.camera.aspect
    const size = Math.min(tall ? 0.49 : 0.54, width * (tall ? 0.82 : 0.51))
    const hover = this.calm ? 0 : Math.sin(t * 1.5) * 0.009
    hero.g.scale.setScalar(size / 0.84)
    hero.g.position.set(tall ? 0 : width * 0.206, viewHeight * (tall ? 0.216 : 0.045) + hover, -1)
    hero.g.rotation.set(
      0.29 + 0.025 * Math.sin(t),
      -0.46 + 0.125 * Math.sin(t * 0.58),
      -0.095 + 0.026 * Math.cos(t),
    )
    hero.rotors.forEach((r, i) => (r.rotation.y += dt * (i % 2 ? 33 : -33)))
  }
  // ---------- run ----------
  start(realCamera: boolean) {
    this.aiming = false
    this.release()
    this.clear()
    void this.grenades.load().catch(() => this.on.toast('Grenades unavailable'))
    this.empty = 0
    this.crateTimer = 0
    this.stage.visible = false
    if (!realCamera && !this.room) {
      this.room = makeRoom()
      this.scene.add(this.room)
    }
    if (this.room) this.room.visible = !realCamera
    this.mods = { damage: 1, reload: 1, mag: 1, maxHealth: PLAYER.health, shock: 0, blast: 0 }
    this.health = PLAYER.health
    this.score = 0
    this.kills = 0
    this.shots = 0
    this.hits = 0
    this.combo = 0
    this.comboT = 0
    this.wave = 0
    this.taken = []
    this.guns.forEach((g) => ((g.ammo = g.mag), (g.reserve = g.mag * 2)))
    this.reloading = 0
    this.cool = 0
    this.switchGun(this.gunIx, true)
    this.state = 'play'
    this.nextWave()
  }
  clear() {
    this.fx.clear()
    this.grenades.clear()
    for (const list of [this.drones, this.bolts, this.pickups]) {
      list.forEach((d) => {
        this.scene.remove(d.g)
        if ('shadow' in d) this.scene.remove(d.shadow)
      })
      list.length = 0
    }
    this.queue = []
    this.bossDrone = null
  }
  nextWave() {
    if (this.range) this.wave = 0
    this.wave++
    if (this.wave % 3 === 0) this.grenades.stock = [2, 1, 1]
    this.queue = this.range ? Array(6).fill('gnat') : buildWave(this.wave)
    this.rules = waveRules(this.wave)
    this.spawnT = 1.6
    this.clearT = 0
    const boss = this.wave % BOSS_EVERY === 0
    boss ? sfx.alarm() : sfx.wave()
    this.on.wave(this.wave, boss)
  }
  spawn(type: Kind, near?: Drone) {
    const c = DRONES[type],
      m = makeDrone(type),
      arc = T.MathUtils.degToRad(type === 'overseer' ? 12 : this.rules.arc)
    const d: Drone = {
      type,
      c,
      ...m,
      pods: [],
      shadow: new T.Mesh(this.shadowGeo, this.shadowMat),
      shieldT: 0,
      spawnT: 0,
      tAz: 0,
      tEl: 0,
      tDist: 0,
      az: near ? near.az + rand(-0.5, 0.5) : rand(-arc, arc),
      el: rand(-0.12, 0.3),
      dist: near ? near.dist : 9,
      hp: c.health * this.rules.toughness,
      max: c.health * this.rules.toughness,
      fireT: pick(c.fireEvery) + 0.6,
      charge: 0,
      burst: 0,
      burstT: 0,
      moveT: 0,
      stun: 0,
      hitT: 0,
      hitsTaken: 0,
      open: 0,
      wob: rand(0, 9),
      pos: V(),
      born: 0,
    }
    if (type === 'overseer') {
      d.pods = m.pods!.map((g) => ({
        g,
        hp: 130 * this.rules.toughness,
        max: 130 * this.rules.toughness,
      }))
      d.az = rand(-0.2, 0.2)
      d.el = 0.08
      d.shieldT = 0
      d.spawnT = 7
      this.bossDrone = d
    }
    if (this.range) {
      d.az = d.el = 0
      d.dist = 3
    }
    this.retarget(d)
    d.shadow.scale.setScalar(c.radius * 4)
    this.scene.add(d.g, d.shadow)
    this.drones.push(d)
  }
  retarget(d: Drone) {
    if (this.range) {
      d.tAz = d.az
      d.tEl = d.el
      d.tDist = d.dist
      d.moveT = Infinity
      return
    }
    const arc = T.MathUtils.degToRad(d.type === 'overseer' ? 30 : this.rules.arc)
    d.tAz = T.MathUtils.clamp(d.az + rand(-0.6, 0.6) * d.c.drift, -arc, arc)
    d.tEl = d.type === 'overseer' ? rand(0, 0.16) : rand(-0.14, 0.36)
    d.tDist = pick(d.c.distance)
    d.moveT = rand(1.4, 3.2)
  }

  step(dt: number) {
    this.time += dt
    this.fx.update(dt)
    if (this.state !== 'play') {
      this.pose(dt)
      return
    }
    if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.combo = 0

    // bring in the wave a few at a time
    this.spawnT -= dt
    if (
      this.queue.length &&
      this.spawnT <= 0 &&
      this.drones.length < (this.range ? 1 : this.rules.maxAlive)
    ) {
      this.spawn(this.queue.shift()!)
      this.spawnT = rand(0.7, 1.5)
    }
    if (!this.queue.length && !this.drones.length) {
      this.clearT += dt
      if (this.clearT > 1.5) {
        if (this.wave % BOSS_EVERY === 0) this.offerUpgrades()
        else this.nextWave()
      }
    }
    for (const d of [...this.drones]) if (!d.dead) this.driveDrone(d, dt)
    this.grenades.step(dt)
    this.driveBolts(dt)
    this.drivePickups(dt)
    this.gunStep(dt)
    this.pose(dt)
  }

  driveDrone(d: Drone, dt: number) {
    d.born += dt
    d.stun -= dt
    d.hitT -= dt
    const live = d.stun <= 0
    if (live) {
      if ((d.moveT -= dt) <= 0) this.retarget(d)
      const k = 1 - Math.exp(-dt * d.c.drift * 1.5)
      d.az += (d.tAz - d.az) * k
      d.el += (d.tEl - d.el) * k
      d.dist += (d.tDist - d.dist) * (1 - Math.exp(-dt * 1.7))
    }
    d.wob += dt
    polar(d.pos, d.az, d.el, d.dist)
    d.pos.y += Math.sin(d.wob * 2.1) * 0.05
    d.pos.y = Math.max(d.pos.y, -1.0)
    d.g.position.copy(d.pos)
    d.g.lookAt(0, 0, 0)
    d.g.rotateZ(T.MathUtils.clamp((d.tAz - d.az) * -0.7, -0.4, 0.4))
    if (d.hp < d.max) d.g.rotateZ((1 - d.hp / d.max) * Math.sin(d.wob * 8) * 0.35)
    if (!live) d.g.rotateZ(Math.sin(d.wob * 40) * 0.12)
    if (d.hitT > 0) d.g.translateZ(-d.hitT * 0.5)
    d.shadow.position.set(d.pos.x, -1.46, d.pos.z)
    d.rotors.forEach((r) => (r.rotation.y += dt * (live ? 32 : 8)))

    // charge, then shoot. Hitting it hard while it charges is the way to stay healthy.
    if (!this.range && live && d.born > 1) {
      if (d.burst > 0) {
        if ((d.burstT -= dt) <= 0) {
          this.fireBolt(d)
          d.burst--
          d.burstT = 0.22
        }
      } else if (d.charge > 0) {
        if ((d.charge -= dt) <= 0) {
          d.burst = d.c.burst
          d.burstT = 0
          d.fireT = pick(d.c.fireEvery)
        }
      } else if ((d.fireT -= dt) <= 0) {
        d.charge = d.c.charge
        sfx.charge(this.panOf(d.pos))
      }
    }
    const heat = d.charge > 0 ? 1 - d.charge / d.c.charge : 0,
      u = d.eye.userData
    u.halo.scale.setScalar(u.base * (1 + heat * 2.6))
    u.iris.scale.setScalar(1 + heat * 0.35)
    if (d.shells) {
      const want = d.charge > 0 || d.burst > 0 || !live ? 1 : 0
      d.open += (want - d.open) * (1 - Math.exp(-dt * 9))
      d.shells.forEach((h) => (h.rotation.y = h.userData.s * d.open * 0.95))
    }

    if (d.type === 'overseer') {
      d.cage!.rotation.y += dt * 0.8
      const up = d.pods.filter((p) => p.hp > 0).length
      d.pods.forEach((p, i) => {
        p.g.visible = p.hp > 0
        const t = d.wob * 0.9 + i * 2.094
        p.g.position.set(Math.cos(t) * 0.86, Math.sin(t) * 0.62, 0.18)
        p.g.rotation.y += dt * 2
      })
      d.shield!.visible = up > 0
      d.exposed = !up
      if (!up && (d.shieldT += dt) > 13) {
        d.shieldT = 0
        d.pods.forEach((p) => (p.hp = p.max * 0.7))
        this.on.toast('Shield is back. Break the pods')
      }
      if ((d.spawnT -= dt) <= 0) {
        d.spawnT = 9
        if (this.drones.length < 4) for (let i = 0; i < 2; i++) this.spawn('gnat', d)
      }
    }
  }
  panOf(p: T.Vector3) {
    return a
      .copy(p)
      .normalize()
      .dot(right.set(1, 0, 0).applyQuaternion(this.camera.quaternion))
  }

  fireBolt(d: Drone) {
    const g = new T.Group(),
      big = d.type === 'shellback' ? 1.7 : 1
    g.add(
      new T.Mesh(
        (this.boltGeo ||= new T.SphereGeometry(0.045, 12, 8)),
        (this.boltMat ||= new T.MeshBasicMaterial({ color: 0xfff0c0 })),
      ),
      glowSprite(0xff4a16, 0.5),
    )
    g.scale.setScalar(big)
    d.eye.getWorldPosition(g.position)
    this.scene.add(g)
    this.bolts.push({
      g,
      v: a.copy(g.position).negate().normalize().multiplyScalar(d.c.boltSpeed).clone(),
      damage: d.c.damage,
      r: 0.13 * big,
      from: d.pos.clone(),
    })
    sfx.bolt(this.panOf(d.pos))
  }
  driveBolts(dt: number) {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const o = this.bolts[i]
      o.g.position.addScaledVector(o.v, dt)
      if (o.g.position.length() < 0.35) {
        this.dropBolt(i)
        this.hurt(o.damage, o.from)
        if (this.state !== 'play') return
      }
    }
  }
  dropBolt(i: number) {
    this.scene.remove(this.bolts[i].g)
    this.bolts.splice(i, 1)
  }
  hurt(n: number, from: T.Vector3) {
    this.health -= n
    this.shake = 1
    this.combo = 0
    sfx.hurt()
    buzz(70)
    this.on.hurt(this.panOf(from))
    if (this.health <= 0) {
      this.health = 0
      this.state = 'over'
      sfx.over()
      this.on.over()
    }
  }
  empty = 0
  crateTimer = 0
  dropAmmo(pos: T.Vector3) {
    const old = this.pickups.find((p) => p.ammo)
    if (old) {
      old.g.position.copy(pos)
      return
    }
    const g = ammoCrate()
    g.position.copy(pos)
    this.scene.add(g)
    this.pickups.push({ g, life: Infinity, ammo: true })
  }
  collect(p: Pickup) {
    this.scene.remove(p.g)
    this.pickups.splice(this.pickups.indexOf(p), 1)
    this.crateTimer = 8
    for (const g of this.guns) g.reserve = Math.min(g.mag * 4, g.reserve + g.mag)
    this.addScore(10)
    sfx.heal()
    this.on.toast('Ammo collected · +10')
    if (!this.gun.ammo) this.reload()
  }
  drivePickups(dt: number) {
    if (!this.range && (this.crateTimer -= dt) <= 0 && !this.pickups.some((p) => p.ammo))
      this.dropAmmo(new T.Vector3(0.63, -0.51, -2.2))
    if (this.guns.every((g) => !g.reserve && !g.ammo)) {
      if ((this.empty += dt) >= 10) {
        this.gun.ammo = this.magOf(this.gun)
        this.on.toast('Emergency magazine')
        this.empty = 0
      }
    } else this.empty = 0
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i]
      p.life -= dt
      p.g.rotation.y += dt * 1.8
      p.g.position.y += Math.sin(this.time * 2) * dt * 0.05
      p.g.visible = p.life > 2.5 || Math.sin(p.life * 18) > 0
      if (p.life <= 0) {
        this.scene.remove(p.g)
        this.pickups.splice(i, 1)
      }
    }
  }

  // ---------- guns ----------
  get gun() {
    return this.guns[this.gunIx]
  }
  magOf(g: Weapon) {
    return Math.round(g.mag * (this.mods?.mag || 1))
  }
  switchGun(i: number, quiet = false) {
    if (i === this.gunIx && !quiet) return
    this.cycleTime = 2
    this.gunIx = i
    this.reloading = 0
    this.draw = 1
    this.cool = 0.15
    this.guns.forEach((g, k) => (g.g.visible = k === i))
    if (!quiet) sfx.reloadIn()
  }
  reload() {
    if (this.gun.reserve <= 0 && !this.range) {
      this.on.toast('Empty · switch weapons or shoot a crate')
      return
    }
    if (this.reloading > 0 || this.state !== 'play' || this.gun.ammo >= this.magOf(this.gun)) return
    this.reloadMax = this.reloading = this.gun.reload * this.mods.reload
    sfx.reloadOut()
  }
  gunStep(dt: number) {
    this.cool -= dt
    const g = this.gun
    if (this.reloading > 0) {
      if (this.reloading > this.reloadMax * 0.27 && this.reloading - dt <= this.reloadMax * 0.27)
        sfx.reloadIn()
      if ((this.reloading -= dt) <= 0) {
        const count = Math.min(this.magOf(g) - g.ammo, this.range ? Infinity : g.reserve)
        g.ammo += count
        if (!this.range) g.reserve -= count
        sfx.rack()
      }
      this.fresh = false
      return
    }
    if ((this.trigger && g.auto) || this.fresh) {
      if (this.cool <= 0) {
        this.fresh = false
        this.shoot()
      }
    }
  }
  press() {
    this.trigger = true
    this.fresh = true
  }
  release() {
    this.trigger = false
  }

  shoot() {
    const g = this.gun
    if (this.state !== 'play') return
    if (g.ammo <= 0) {
      sfx.empty()
      this.reload()
      return
    }
    g.ammo--
    this.cool = 60 / g.rpm
    this.recoil = Math.min(this.recoil + g.kick * (g.device.visible ? 0.8 : 1), 2.6)
    this.shots++
    reportShot(g.model)
    this.cycleTime = 0
    buzz(g.kick > 2 ? 28 : 10)
    this.muzzleLight.intensity = 5
    this.scene.updateMatrixWorld()
    const muzzle = g.g.localToWorld(b.copy(g.muzzle)).clone()
    this.fx.flash(muzzle, 0xffc65a, g.kick > 2 ? 0.34 : 0.2, 0.06)
    const spread = T.MathUtils.degToRad(g.spread) * (this.aiming ? 0.55 : 1)
    let landed = false
    for (let i = 0; i < g.pellets; i++) {
      dir.set(0, 0, -1)
      const ang = Math.random() * 6.283,
        r = Math.tan(spread) * Math.sqrt(Math.random())
      dir.x = Math.cos(ang) * r
      dir.y = Math.sin(ang) * r
      dir.normalize().applyQuaternion(this.camera.quaternion)
      const h = this.trace(dir, g.assist)
      const end = h ? h.point : a.copy(dir).multiplyScalar(6.5).clone()
      this.fx.tracer(muzzle, end)
      if (h) {
        landed = true
        this.strike(h, g.damage * this.mods.damage)
      }
    }
    if (landed) this.hits++
    if (g.ammo <= 0) this.reload()
  }

  // Which thing is under the crosshair? Nearest one along the line wins.
  trace(d: T.Vector3, assist: number) {
    let best: Hit | null = null
    const test = (centre: T.Vector3, r: number, info: Target) => {
      const t = centre.dot(d)
      if (t < 0.2) return
      const miss = Math.sqrt(Math.max(0, centre.lengthSq() - t * t))
      if (miss < r + t * assist && (!best || t < best.t))
        best = {
          t,
          miss,
          point: V()
            .copy(d)
            .multiplyScalar(Math.max(0.3, t - 0.12)),
          ...info,
        }
    }
    this.bolts.forEach((o) => test(o.g.position, o.r, { bolt: o }))
    this.pickups.forEach((p) => test(p.g.position, 0.18, { pickup: p }))
    for (const x of this.drones) {
      if (x.dead) continue
      test(x.pos, x.c.radius, { drone: x })
      if (x.pods)
        for (const p of x.pods)
          if (p.hp > 0) {
            p.g.getWorldPosition(a)
            a.multiplyScalar(0.97)
            test(a, 0.15, { drone: x, pod: p })
          }
    }

    return best as Hit | null
  }

  strike(h: Hit, dmg: number) {
    const pan = this.panOf(h.point)
    if (h.bolt) {
      const i = this.bolts.indexOf(h.bolt)
      if (i >= 0) {
        this.fx.flash(h.bolt.g.position, 0xffa050, 0.7, 0.18, 1)
        this.dropBolt(i)
        this.addScore(10)
        sfx.zap(pan)
        this.on.hit('bolt')
      }
      return
    }
    if (h.pickup?.ammo) {
      this.collect(h.pickup)
      return
    }
    if (h.pickup) {
      const i = this.pickups.indexOf(h.pickup)
      if (i < 0) return
      this.scene.remove(h.pickup.g)
      this.pickups.splice(i, 1)
      this.health = Math.min(this.mods.maxHealth, this.health + 25)
      this.fx.explode(h.point, 0xf1e7d3, 0.5)
      sfx.heal()
      this.on.toast('+25 health')
      return
    }
    const d = h.drone!
    if (d.dead) return
    this.fx.flash(h.point, 0xffd070, 0.26, 0.09)
    this.fx.burst(h.point, COLOURS[d.type], 2, 1.4, 0.022)
    if (h.pod) {
      h.pod.hp -= dmg
      this.on.hit('hit')
      sfx.hit()
      if (h.pod.hp <= 0) {
        this.fx.explode(h.point, 0xe8391c, 1)
        sfx.boom(pan)
        this.addScore(150)
        if (d.pods.every((p) => p.hp <= 0)) {
          d.shieldT = 0
          this.on.toast('Shield down. Shoot the eye')
        }
      }
      return
    }
    if (d.type === 'overseer' && !d.exposed) {
      sfx.clank(pan)
      this.on.hit('block')
      return
    }
    const crit = h.miss < d.c.radius * 0.36
    let n = dmg * (crit ? 1.6 : 1)
    const blocked = d.shells && d.open < 0.4
    if (blocked) n *= DRONES.shellback.armour
    if (crit && !blocked) this.gun.ammo = Math.min(this.magOf(this.gun), this.gun.ammo + 2)
    this.addScore(Math.min(n, d.hp))
    this.on.damage(h.point, n, crit && !blocked)
    d.hp -= n
    d.hitT = 0.09
    d.hitsTaken++
    blocked ? sfx.clank(pan) : crit ? sfx.crit() : sfx.hit()
    this.on.hit(blocked ? 'block' : crit ? 'crit' : 'hit')
    if (this.mods.shock && d.hitsTaken % this.mods.shock === 0 && d.type !== 'overseer') {
      d.stun = 1.2
      d.charge = 0
    }
    if (d.hp <= 0) this.kill(d)
  }
  kill(d: Drone) {
    if (d.dead) return
    d.dead = true
    const boss = d.type === 'overseer'
    this.scene.remove(d.g, d.shadow)
    this.drones.splice(this.drones.indexOf(d), 1)
    this.kills++
    this.combo++
    this.comboT = 4
    this.addScore(100)
    if (this.kills % 3 === 0 && !this.range) this.dropAmmo(d.pos)
    this.on.kill(d.c, this.combo)
    this.fx.explode(d.pos, COLOURS[d.type], boss ? 3 : d.c.radius / 0.21)
    boss ? sfx.bigBoom() : sfx.boom(this.panOf(d.pos))
    buzz(boss ? [80, 50, 160] : 30)
    if (boss) {
      this.bossDrone = null
      this.shake = 1.4
      ;[...this.drones].forEach((x) => this.kill(x))
      this.bolts.slice().forEach(() => this.dropBolt(0))
    } else if (this.mods.blast)
      [...this.drones].forEach((x) => {
        if (!x.dead && x.type !== 'overseer' && x.pos.distanceTo(d.pos) < 1.5) {
          x.hp -= this.mods.blast
          if (x.hp <= 0) this.kill(x)
        }
      })
    if (!boss && this.pickups.length < 2 && Math.random() < (this.health < 45 ? 0.3 : 0.12)) {
      const g = makePickup()
      g.position.copy(d.pos)
      this.scene.add(g)
      this.pickups.push({ g, life: 9 })
    }
  }
  addScore(n: number) {
    this.score += Math.round(n)
  }

  offerUpgrades() {
    this.state = 'upgrade'
    this.release()
    this.on.upgrade([...UPGRADES].sort(() => Math.random() - 0.5).slice(0, 3))
  }
  takeUpgrade(u: Upgrade) {
    u.apply(this.mods)
    this.taken.push(u.name)
    this.health = Math.min(this.mods.maxHealth, this.health + 35)
    if (this.mods.heal) {
      this.health = this.mods.maxHealth
      this.mods.heal = false
    }
    sfx.heal()
    this.state = 'play'
    this.nextWave()
  }

  // ---------- how the gun sits in your hand ----------
  setFov(f: number) {
    if (Math.abs(this.camera.fov - f) > 0.01) {
      this.camera.fov = f
      this.camera.updateProjectionMatrix()
    }
  }
  pose(dt: number) {
    const g = this.gun,
      aim = this.aiming && this.reloading <= 0 ? 1 : 0
    this.zoom +=
      (aim - this.zoom) * (1 - Math.exp((-dt * 3000) / (g.ads + (g.device.visible ? 35 : 0))))
    this.setFov(PLAYER.fov * (1 - (g.model === 'scope' ? 0.68 : 0.34) * this.zoom))
    this.recoil *= Math.exp(-dt * 13)
    this.draw = Math.max(0, (this.draw || 0) - dt * 4)
    this.shake = Math.max(0, this.shake - dt * 3)
    this.muzzleLight.intensity *= Math.exp(-dt * 30)
    const rl = this.reloading > 0 ? Math.sin(Math.PI * (1 - this.reloading / this.reloadMax)) : 0,
      z = this.zoom,
      bob = this.calm ? 0 : Math.sin(this.time * 1.7) * 0.0025,
      k = this.tall ? 1 : 1.05
    const sx = (this.tall ? 0.067 : 0.121) * k,
      sy = this.tall ? -0.125 : -0.132,
      sight = g.sight * 0.83
    const fraction = this.reloading > 0 ? 1 - this.reloading / this.reloadMax : 0
    const out =
      T.MathUtils.smoothstep(fraction, 0.13, 0.44) * (1 - T.MathUtils.smoothstep(fraction, 0.55, 0.77))
    const impulse = this.camera.quaternion
    this.delta.copy(this.lastAim).invert().multiply(impulse)
    this.lastAim.copy(impulse)
    const follow = 1 - Math.exp(-dt * (g.model === 'sidekick' ? 15 : g.model === 'rifle' ? 7.5 : 9))
    this.lag.x += (-T.MathUtils.clamp(this.delta.x * 6, -0.14, 0.14) - this.lag.x) * follow
    this.lag.y += (-T.MathUtils.clamp(this.delta.y * 6, -0.16, 0.16) - this.lag.y) * follow
    const weight = this.calm ? 0 : 1 - z * 0.8
    this.hold.position.set(
      sx * (1 - z) + this.lag.y * 0.05 * weight,
      sy + z * (-sight - sy) + bob - rl * 0.045 - this.draw * 0.16,
      -0.365 + this.recoil * 0.024 + z * 0.018,
    )
    this.hold.rotation.set(
      this.recoil * 0.084 * (1 - z * 0.6) +
        rl * 0.34 -
        this.draw * 0.6 +
        this.lag.x * weight +
        0.045 * (1 - z),
      0.152 * (1 - z) + rl * 0.23 + this.lag.y * weight,
      -0.06 * (1 - z) + rl * 0.69 + this.lag.y * 0.28 * weight,
    )
    g.magazine.position.set(-out * 0.052, -out * 0.205, out * 0.052)
    g.magazine.rotation.z = out * 0.15
    g.support.position.y = (g.model === 'sidekick' ? -0.045 : -0.022) - out * 0.18
    g.support.position.z = T.MathUtils.lerp(
      g.model === 'sidekick' ? 0.002 : g.model === 'chatter' ? -0.177 : -0.246,
      -0.086,
      rl,
    )
    g.support.rotation.x = -0.18 + rl * 0.75
    this.cycleTime += dt
    const pump = g.model === 'haymaker',
      bolt = g.model === 'scope'
    const cycle =
      pump || bolt
        ? Math.sin(Math.PI * T.MathUtils.clamp((this.cycleTime - 0.18) / (bolt ? 0.48 : 0.32), 0, 1))
        : Math.sin(Math.PI * Math.min(1, this.cycleTime / 0.1))
    if (pump) g.support.position.z += cycle * 0.075
    if (bolt) g.slide.rotation.z = cycle * -0.45
    const lock = g.model === 'sidekick' && g.ammo === 0 && fraction < 0.82
    g.slide.position.z = g.slideZ + (lock ? 0.033 : cycle * (bolt ? 0.078 : pump ? 0.075 : 0.03))
    if (this.reloading > 0 && fraction > 0.78)
      g.slide.position.z += 0.028 * Math.sin(((fraction - 0.78) / 0.22) * Math.PI)
    if (!pump) g.magazine.rotation.x = out * (g.model === 'rifle' ? -0.32 : 0.12)
    this.muzzleLight.position.set(sx, sy, -0.7)
  }
  lastAim = new T.Quaternion()
  delta = new T.Quaternion()
  lag = new T.Vector2()
  jolt() {
    // screen shake is added after aiming so it never moves your real aim
    if (this.shake > 0 && !this.calm) {
      const s = this.shake * 0.012
      this.camera.rotateX((Math.random() - 0.5) * s)
      this.camera.rotateY((Math.random() - 0.5) * s)
    }
  }
  render() {
    this.renderer.render(this.scene, this.camera)
  }
}
