import { MATCH, reloadSeconds, DRONES, GUNS, buildWave } from '../content/index.ts'

// Time advances only on tracked frames. One drone at a time keeps the
// playable area near the surface selected by the player.
export class AnchoredWaves {
  gun: (typeof GUNS)[number]
  ammo: number
  hp = 100
  score = 0
  wave = 1
  queue = buildWave(1)
  kind = this.queue.shift()!
  health: number = DRONES[this.kind].health
  reload = 0
  cooldown = 0
  respawn = 0
  attack = 5
  elapsed = 0
  reserve: number
  dry = 0
  constructor(weapon: number, limited = false) {
    this.gun = GUNS[weapon]
    this.ammo = this.gun.mag
    this.reserve = limited ? this.gun.mag * 2 : Infinity
  }
  get enemy() {
    return DRONES[this.kind]
  }
  collect() {
    if (!this.hp || this.reserve >= this.gun.mag * MATCH.ammoCap) return false
    this.reserve = Math.min(this.gun.mag * MATCH.ammoCap, this.reserve + this.gun.mag)
    this.dry = 0
    return true
  }
  load() {
    if (!this.reserve) return false
    if (!this.hp || this.reload || this.ammo === this.gun.mag) return false
    this.reload = reloadSeconds(this.gun)
    return true
  }
  tick(dt: number, visible: boolean) {
    if (!this.hp) return
    this.elapsed += dt
    if (!this.ammo && !this.reserve) {
      this.dry += dt
      if (this.dry >= MATCH.rescueSeconds) {
        this.collect()
        this.load()
      }
    } else this.dry = 0
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (this.reload) {
      this.reload = Math.max(0, this.reload - dt)
      if (!this.reload) {
        if (this.gun.model === 'haymaker') {
          this.ammo++
          this.reserve--
          if (this.ammo < this.gun.mag) this.load()
        } else {
          const count = Math.min(this.reserve, this.gun.mag - this.ammo)
          this.ammo += count
          this.reserve -= count
        }
      }
    }
    if (!this.health) {
      this.respawn -= dt
      if (this.respawn <= 0) {
        if (!this.queue.length) {
          this.queue = buildWave(++this.wave)
          this.hp = Math.min(100, this.hp + 15)
        }
        this.kind = this.queue.shift()!
        this.health = this.enemy.health
        this.attack = this.enemy.fireEvery[1]
      }
    } else if (visible) {
      this.attack -= dt
      if (this.attack <= 0) {
        this.hp = Math.max(0, this.hp - this.enemy.damage)
        this.attack = this.enemy.fireEvery[0]
      }
    }
  }
  shoot(hit: boolean) {
    if (!this.hp || !this.ammo || (this.reload && this.gun.model !== 'haymaker') || this.cooldown)
      return false
    this.reload = 0
    this.cooldown = 60 / this.gun.rpm
    this.ammo--
    if (hit) this.damage(this.gun.damage * this.gun.pellets)
    return true
  }
  damage(amount: number) {
    if (this.hp && this.health) {
      const armour = 'armour' in this.enemy ? this.enemy.armour : 0
      this.health = Math.max(0, this.health - Math.round(amount * (1 - armour)))
      if (!this.health) {
        this.score += this.enemy.score
        this.respawn = 1.25
      }
    }
    return true
  }
}
