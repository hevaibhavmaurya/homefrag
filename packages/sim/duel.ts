import { reloadSeconds, GUNS, MATCH } from '../content/index.ts'
import type { Shirt } from '../tracking/shirt.ts'
import { Surfaces } from '../roommap/surfaces.ts'
import {
  type Cast,
  type Sighting,
  landingDistance,
  flightMs,
  cloudMs,
  screened,
  separation,
} from './cameraItems.ts'
import { Throw, blastDamage } from './throw.ts'
const point = ([x, y, z]: Vec) => ({ x, y, z })
// A rival leaning out can be hit on the part that shows. The body stands
// behind the phone, so estimate the head and chest from where it points.
function showing(cover: Surfaces, from: Vec, rival: Pose, zone: Zone, now: number) {
  const [x, y, z] = rival.p,
    flat = Math.hypot(rival.dir[0], rival.dir[2]) || 1
  const bx = x - (rival.dir[0] / flat) * 0.28,
    bz = z - (rival.dir[2] / flat) * 0.28
  const head = { x: bx, y: y + 0.1, z: bz },
    chest = { x: bx, y: y - 0.3, z: bz }
  const parts = zone === 'head' ? [head] : zone === 'chest' ? [chest] : [head, chest]
  return [point(rival.p), ...parts].some((p) => !cover.blocked(point(from), p, now))
}
export type Vec = [number, number, number]
export type Zone = 'head' | 'chest' | 'limb' | 'miss'
export interface Pose {
  p: Vec
  dir: Vec
  at: number
}
export type Mode = 'range' | 'room' | 'camera'
export interface Fighter {
  hp: number
  wins: number
  score: number
  weapon: number
  ammo: number
  spare: number
  cool: number
  reload: number
  rescue: number
  ready: Mode | null
  smokes: number
  timeoutUsed: boolean
  frags: number
  baseline?: number
  mismatch?: boolean
  pose?: Pose
  shirt?: Shirt
  again?: boolean
}
function fresh(): Fighter {
  return {
    hp: MATCH.health,
    wins: 0,
    frags: 1,
    smokes: 1,
    timeoutUsed: false,
    score: 0,
    weapon: 3,
    ammo: 30,
    spare: 60,
    cool: 0,
    reload: 0,
    rescue: 0,
    ready: null,
  }
}
export function target(ms: number) {
  return {
    x: 0.5 + 0.34 * Math.sin(ms * 0.0017),
    y: 0.5 + 0.26 * Math.cos(ms * 0.0023),
  }
}
export function nearRay(from: Vec, dir: Vec, to: Vec, r: number) {
  const delta = to.map((v, i) => v - from[i]),
    along = delta.reduce((s, x, i) => s + x * dir[i], 0)
  return along > 0 && Math.hypot(...delta.map((x, i) => x - along * dir[i])) <= r
}
export type Format = 'duel' | 'ffa3' | 'ffa4' | 'teams4' | 'teams6'
export const capacity: Record<Format, number> = {
  duel: 2,
  ffa3: 3,
  ffa4: 4,
  teams4: 4,
  teams6: 6,
}
export function side(format: Format, index: number) {
  return format.startsWith('teams') ? index % 2 : index
}
// Only accept one unobstructed rival on the aim ray. Include friends as blockers.
export function opponent(
  players: Fighter[],
  format: Format,
  i: number,
  now: number,
  from: Vec,
  dir: Vec,
) {
  let pick = -1
  for (let j = 0; j < players.length; j++) {
    const p = players[j]
    if (j === i || !p.pose || now - p.pose.at > 250 || !nearRay(from, dir, p.pose.p, 0.6)) continue
    if (pick !== -1 || !p.hp || side(format, i) === side(format, j)) return -1
    pick = j
  }
  return pick
}
export class Duel {
  cover = new Surfaces()
  supplyAt = 0
  pickup(i: number, now: number) {
    const p = this.players[i],
      a = p.pose
    if (
      this.phase !== 'fight' ||
      now < this.start ||
      now < this.supplyAt ||
      p.ready !== 'room' ||
      !p.hp ||
      !a ||
      now - a.at > 250
    )
      return
    const box: Vec = [0.56, 0.14, 0]
    if (
      !nearRay(a.p, a.dir, box, 0.24) ||
      Math.hypot(a.p[0] - 0.56, a.p[1] - 0.14, a.p[2]) > 5 ||
      this.cover.blocked(point(a.p), point(box), now)
    )
      return
    const mag = GUNS[p.weapon].mag
    if (p.spare >= mag * MATCH.ammoCap) return
    p.spare = Math.min(mag * MATCH.ammoCap, p.spare + mag)
    p.rescue = 0
    if (!p.ammo) this.reload(i, now)
    this.supplyAt = now + 9000
  }
  again(i: number, now: number) {
    if (this.phase !== 'over') return
    this.players[i].again = true
    if (this.players.every((p) => p.again)) {
      for (const p of this.players) {
        p.again = false
        p.score = p.wins = 0
      }
      this.winner = -1
      this.round = 1
      this.begin(now)
    }
  }
  players: Fighter[]
  format: Format
  constructor(format: Format = 'duel') {
    this.format = format
    this.players = Array.from({ length: capacity[format] }, fresh)
  }
  phase: 'lobby' | 'fight' | 'break' | 'over' = 'lobby'
  start = 0
  round = 1
  winner = -1
  projectiles: { owner: number; sim: Throw; next: number }[] = []
  blasts: { owner: number; at: number; p: Throw['p'] }[] = []
  frag(i: number, now: number) {
    const player = this.players[i]
    if (
      this.phase !== 'fight' ||
      now < this.start ||
      !player.hp ||
      !player.frags ||
      player.ready !== 'room' ||
      !player.pose ||
      now - player.pose.at > 250 ||
      player.reload
    )
      return
    const sim = new Throw()
    sim.launch(point(player.pose.p), point(player.pose.dir), 0)
    this.projectiles.push({ owner: i, sim, next: now + MATCH.step * 1000 })
    player.frags--
  }
  ready(
    i: number,
    mode: Mode,
    weapon: number,
    now: number,
    baseline?: number,
    shirt?: Shirt,
    automatic = false,
  ) {
    if (
      (mode === 'camera' && !shirt && !automatic) ||
      (mode === 'range' && this.format !== 'duel') ||
      this.phase !== 'lobby' ||
      !GUNS[weapon]
    )
      return
    const p = this.players[i]
    if (this.players.some((x, j) => j !== i && x.ready && x.ready !== mode)) return
    const ref = this.players.find((x, j) => j !== i && x.ready === 'room' && x.baseline)?.baseline
    p.mismatch =
      mode === 'room' &&
      ref !== undefined &&
      (!baseline || Math.abs(ref - baseline) > Math.max(0.08, 0.1 * ref))
    if (p.mismatch) {
      p.ready = null
      return
    }
    p.baseline = mode === 'room' ? baseline : undefined
    if (
      mode === 'camera' &&
      shirt &&
      this.players.some((x, j) => i !== j && x.ready && x.shirt === shirt)
    )
      return
    p.shirt = shirt
    p.ready = mode
    p.weapon = weapon
    if (this.players.every((p) => p.ready === mode)) this.begin(now)
  }
  // Private fields are never included in the broadcast match snapshot.
  #views = new Map<number, { at: number; players: Sighting[] }>()
  observe(i: number, now: number, players: Sighting[]) {
    if (this.phase !== 'fight' || this.timeout || this.players[i]?.ready !== 'camera') return
    this.#views.set(i, {
      at: now,
      players: players.filter((s) => s.seat !== i && this.players[s.seat]),
    })
  }
  casts: Cast[] = []
  timeout: { by: number; at: number } | null = null
  setTimeoutState(i: number, now: number, active: boolean) {
    const p = this.players[i]
    if (this.phase !== 'fight' || p.ready !== 'camera') return
    if (active) {
      if (this.timeout || !p.hp || p.timeoutUsed || now < this.start) return
      p.timeoutUsed = true
      this.timeout = { by: i, at: now }
    } else if (this.timeout?.by === i) {
      this.shiftTimers(now - this.timeout.at)
      this.timeout = null
    }
  }
  shiftTimers(delta: number) {
    this.#views.clear()
    this.start += delta
    if (this.supplyAt) this.supplyAt += delta
    for (const p of this.players) {
      delete p.pose
      if (p.reload) p.reload += delta
      if (p.rescue) p.rescue += delta
      if (p.cool) p.cool += delta
    }
    for (const shot of this.projectiles) shot.next += delta
    for (const c of this.casts) c.at += delta
    if (this.timeout) this.timeout.at += delta
  }
  cast(
    i: number,
    now: number,
    item: Pick<Cast, 'kind' | 'target' | 'travel' | 'range'> & { age: number },
  ) {
    const p = this.players[i],
      other = this.players[item.target]
    const stock = item.kind === 'frag' ? 'frags' : 'smokes'
    if (
      this.timeout ||
      this.phase !== 'fight' ||
      now < this.start ||
      p.ready !== 'camera' ||
      !p.hp ||
      !p[stock] ||
      p.reload ||
      now < p.cool
    )
      return
    const target =
      other?.hp &&
      other.ready === 'camera' &&
      item.age <= 300 &&
      side(this.format, i) !== side(this.format, item.target) &&
      !screened(this.casts, now, i, item.target)
        ? item.target
        : -1
    p[stock]--
    p.cool = now + 550
    const cast: Cast = {
      owner: i,
      at: now,
      kind: item.kind,
      target,
      range: item.range,
      travel: item.travel,
    }
    const recent = (seat: number) => {
      const view = this.#views.get(seat)
      return view && now - view.at < 650 ? view.players : []
    }
    const observer = recent(i)
    cast.distances = this.players.map((_, seat) => {
      if (seat === i || seat === target) return null
      const d = landingDistance(cast, seat, observer, recent(seat))
      return d === null ? null : Math.round(d * 10) / 10
    })
    this.casts.push(cast)
  }
  begin(now: number) {
    this.#views.clear()
    this.casts = []
    this.timeout = null
    this.projectiles = []
    this.blasts = []
    this.supplyAt = 0
    this.phase = 'fight'
    this.start = now + 2000
    for (const p of this.players) {
      const mag = GUNS[p.weapon].mag
      delete p.pose
      Object.assign(p, {
        frags: 1,
        smokes: 1,
        timeoutUsed: false,
        ammo: mag,
        spare: mag * 2,
        cool: 0,
        reload: 0,
        rescue: 0,
        hp: MATCH.health,
      })
    }
  }
  tick(now: number, onBlastHit?: (owner: number, damage: number) => void) {
    if (this.timeout) {
      if (now - this.timeout.at < 20000) return
      this.setTimeoutState(this.timeout.by, now, false)
    }
    if (this.phase === 'break' && now >= this.start) {
      this.round++
      this.begin(now)
    }
    if (this.phase !== 'fight') return
    for (const c of this.casts) {
      if (c.resolved || c.kind !== 'frag' || now < c.at + flightMs || c.target < 0) continue
      const victim = this.players[c.target]
      const damage = Math.min(
        victim.hp,
        Math.round(225 * Math.max(0, 1 - separation(c, c.target) / 2.6)),
      )
      if (damage) {
        this.damage(c.owner, c.target, now, damage)
        onBlastHit?.(c.owner, damage)
      }
      // Mark a resolved frag without losing its recipient for the blast visual.
      c.resolved = true
      if (this.phase !== 'fight') break
    }
    this.casts = this.casts.filter(
      (c) => now - c.at < flightMs + (c.kind === 'frag' ? 950 : cloudMs),
    )
    if (this.phase !== 'fight') return
    for (const shot of this.projectiles) {
      const { owner, sim } = shot
      while (sim.steps && shot.next <= now + 0.001) {
        sim.step(this.cover, now)
        shot.next += 1000 * MATCH.step
      }
      if (sim.steps) continue
      this.blasts.push({ owner, at: now, p: sim.p })
      for (const [j, target] of this.players.entries()) {
        if (
          !target.hp ||
          side(this.format, j) === side(this.format, owner) ||
          !target.pose ||
          now - target.pose.at > 250
        )
          continue
        const [x, y, z] = target.pose.p
        if (this.cover.blocked(sim.p, point(target.pose.p), now)) continue
        const dmg = blastDamage(Math.hypot(x - sim.p.x, Math.max(0, sim.p.y - y), z - sim.p.z))
        if (dmg) {
          const applied = this.damage(owner, j, now, Math.min(target.hp, dmg))
          onBlastHit?.(owner, applied)
        }
        if (this.phase !== 'fight') {
          this.projectiles = []
          return
        }
      }
    }
    this.projectiles = this.projectiles.filter((s) => s.sim.steps)
    for (const p of this.players) {
      const mag = GUNS[p.weapon].mag
      if (p.reload && p.reload <= now) {
        const gun = GUNS[p.weapon],
          tube = gun.model === 'haymaker'
        const n = Math.min(p.spare, mag - p.ammo, tube ? 1 : mag)
        p.ammo += n
        p.spare -= n
        p.reload = tube && p.spare && p.ammo < mag ? now + reloadSeconds(gun) * 1000 : 0
      }
      if (!p.ammo && !p.spare) {
        if (!p.rescue) p.rescue = now + 10000
        else if (p.rescue <= now) {
          p.ammo = mag
          p.rescue = 0
        }
      }
    }
  }
  reload(i: number, now: number) {
    const p = this.players[i],
      g = GUNS[p.weapon]
    if (this.phase === 'fight' && p.spare && p.ammo < g.mag && !p.reload)
      p.reload = now + reloadSeconds(g) * 1000
  }
  fire(
    i: number,
    now: number,
    shot: {
      x: number
      y: number
      zone: Zone
      age: number
      depth: number
      seen?: number
      shirt?: Shirt
      targetIndex?: number
    },
  ) {
    const p = this.players[i],
      gun = GUNS[p.weapon]
    if (
      !p.hp ||
      this.phase !== 'fight' ||
      now < this.start ||
      // Absorb bounded arrival jitter without accumulating extra rounds.
      p.cool > now + (gun.auto ? 24 : 0) ||
      !p.ammo ||
      (p.reload && gun.model !== 'haymaker')
    )
      return 0
    const index =
      p.ready === 'room' && p.pose
        ? opponent(this.players, this.format, i, now, p.pose.p, p.pose.dir)
        : p.ready === 'camera'
          ? (shot.targetIndex ?? 1 - i)
          : 1 - i
    const other = this.players[index]
    let zone: Zone = 'miss'
    if (p.ready === 'range') {
      const t = target(Math.max(now - 200, Math.min(shot.seen ?? now, now)) - this.start),
        d = Math.hypot(t.x - shot.x, t.y - shot.y)
      zone = d <= 0.042 ? 'head' : d <= 0.102 ? 'chest' : 'miss'
    } else if (p.ready === 'camera') {
      if (
        shot.age <= 300 &&
        (p.shirt ? !!shot.shirt : shot.targetIndex !== undefined) &&
        other?.ready === 'camera' &&
        !screened(this.casts, now, i, index) &&
        other.hp &&
        side(this.format, i) !== side(this.format, index) &&
        other.shirt === shot.shirt
      )
        zone = shot.zone
    } else if (other) {
      const a = p.pose,
        b = other.pose
      if (!a || !b || now - a.at > 250 || now - b.at > 250) return 0
      const dist = Math.hypot(...a.p.map((v, i) => v - b.p[i]))
      if (
        (this.format === 'duel' || shot.targetIndex === index) &&
        showing(this.cover, a.p, b, shot.zone, now) &&
        other.shirt === shot.shirt &&
        dist >= 1.2 &&
        dist < 10 &&
        shot.age <= 250 &&
        Math.abs(shot.depth - dist) < 0.6 &&
        nearRay(a.p, a.dir, b.p, 0.6)
      )
        zone = shot.zone
    }
    p.reload = 0
    p.ammo--
    p.cool = Math.max(p.cool, now) + 60000 / gun.rpm
    if (!p.ammo) this.reload(i, now)
    if (!other || zone === 'miss') return 0
    const dmg = Math.min(
      other.hp,
      Math.round(gun.damage * gun.pellets * { miss: 0, head: 1.5, chest: 1, limb: 0.7 }[zone]),
    )
    return this.damage(i, index, now, dmg)
  }
  private damage(i: number, index: number, now: number, dmg: number) {
    const p = this.players[i],
      other = this.players[index]
    other.hp -= dmg
    p.score += dmg
    if (!other.hp) {
      p.score += 250
      const team = side(this.format, i)
      if (this.players.some((x, j) => x.hp && side(this.format, j) !== team)) return dmg
      this.players.forEach((x, j) => {
        if (side(this.format, j) === team) x.wins++
      })
      this.winner = i
      this.phase = p.wins >= MATCH.roundsToWin ? 'over' : 'break'
      this.start = now + 2400
    }
    return dmg
  }
}
