import { GUNS, MATCH } from '../content/index.ts'
export type Vec = [number, number, number]
export type Zone = 'head' | 'chest' | 'limb' | 'miss'
export interface Pose {
  p: Vec
  dir: Vec
  at: number
}
export type Mode = 'range' | 'room'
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
  pose?: Pose
}
function fresh(): Fighter {
  return {
    hp: MATCH.health,
    wins: 0,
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
  return { x: 0.5 + 0.34 * Math.sin(ms * 0.0017), y: 0.5 + 0.26 * Math.cos(ms * 0.0023) }
}
export function nearRay(from: Vec, dir: Vec, to: Vec, r: number) {
  const delta = to.map((v, i) => v - from[i]),
    along = delta.reduce((s, x, i) => s + x * dir[i], 0)
  return along > 0 && Math.hypot(...delta.map((x, i) => x - along * dir[i])) <= r
}
export class Duel {
  players = [fresh(), fresh()]
  phase: 'lobby' | 'fight' | 'break' | 'over' = 'lobby'
  start = 0
  round = 1
  winner = -1
  ready(i: number, mode: Mode, weapon: number, now: number) {
    if (this.phase !== 'lobby' || !GUNS[weapon]) return
    const p = this.players[i]
    p.ready = mode
    p.weapon = weapon
    if (this.players.every((p) => p.ready === mode)) this.begin(now)
  }
  begin(now: number) {
    this.phase = 'fight'
    this.start = now + 2000
    for (const p of this.players) {
      const mag = GUNS[p.weapon].mag
      Object.assign(p, { ammo: mag, spare: mag * 2, cool: 0, reload: 0, rescue: 0, hp: MATCH.health })
    }
  }
  tick(now: number) {
    if (this.phase === 'break' && now >= this.start) {
      this.round++
      this.begin(now)
    }
    if (this.phase !== 'fight') return
    for (const p of this.players) {
      const mag = GUNS[p.weapon].mag
      if (p.reload && p.reload <= now) {
        const n = Math.min(p.spare, mag - p.ammo)
        p.ammo += n
        p.spare -= n
        p.reload = 0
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
      p.reload = now + g.reload * 1000
  }
  fire(
    i: number,
    now: number,
    shot: { x: number; y: number; zone: Zone; age: number; depth: number; seen?: number },
  ) {
    const p = this.players[i],
      other = this.players[1 - i],
      gun = GUNS[p.weapon]
    if (this.phase !== 'fight' || now < this.start || p.cool > now || !p.ammo || p.reload) return 0
    let zone: Zone = 'miss'
    if (p.ready === 'range') {
      const t = target(Math.max(now - 200, Math.min(shot.seen ?? now, now)) - this.start),
        d = Math.hypot(t.x - shot.x, t.y - shot.y)
      zone = d <= 0.042 ? 'head' : d <= 0.102 ? 'chest' : 'miss'
    } else {
      const a = p.pose,
        b = other.pose
      if (!a || !b || now - a.at > 250 || now - b.at > 250) return 0
      const dist = Math.hypot(...a.p.map((v, i) => v - b.p[i]))
      if (
        dist >= 1.2 &&
        dist < 10 &&
        shot.age <= 400 &&
        Math.abs(shot.depth - dist) < 0.6 &&
        nearRay(a.p, a.dir, b.p, 0.6)
      )
        zone = shot.zone
    }
    p.ammo--
    p.cool = now + 60000 / gun.rpm
    if (!p.ammo) this.reload(i, now)
    const dmg = Math.min(
      other.hp,
      Math.round(gun.damage * gun.pellets * { miss: 0, head: 1.5, chest: 1, limb: 0.7 }[zone]),
    )
    other.hp -= dmg
    p.score += dmg
    if (!other.hp) {
      p.wins++
      p.score += 250
      this.winner = i
      this.phase = p.wins >= MATCH.roundsToWin ? 'over' : 'break'
      this.start = now + 2400
    }
    return dmg
  }
}
