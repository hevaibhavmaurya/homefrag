import { MATCH, waveRules, reloadSeconds, DRONES, GUNS, buildWave } from '../content/index.ts'

// Time advances only on tracked frames. The room renderer also coordinates a flanking scout.
export class AnchoredWaves {
  gun: (typeof GUNS)[number]
  ammo: number
  hp = 100
  score = 0
  kills = 0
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
  private hidden = 0
  constructor(weapon: number, limited = false) {
    this.gun = GUNS[weapon]
    this.ammo = this.gun.mag
    this.reserve = limited ? this.gun.mag * 2 : Infinity
  }
  rules = waveRules(1)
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
    this.cooldown = this.cooldown > 1e-6 ? Math.max(-1 / 30, this.cooldown - dt) : 0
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
          this.rules = waveRules(this.wave)
          this.hp = Math.min(100, this.hp + 15)
        }
        this.kind = this.queue.shift()!
        this.health = Math.ceil(this.enemy.health * this.rules.toughness)
        this.attack = this.enemy.fireEvery[1] / this.rules.tempo
      }
    } else if (!visible) this.hidden += dt
    else {
      // Leaning out costs the drone a fresh aim. Sensor flicker does not.
      if (this.hidden > 0.4) this.attack = Math.max(this.attack, this.enemy.charge + 0.25)
      this.hidden = 0
      this.attack -= dt
      if (this.attack <= 0) {
        this.attack = this.enemy.fireEvery[0] / this.rules.tempo
        return this.enemy
      }
    }
  }
  shoot(hit: boolean) {
    if (
      !this.hp ||
      !this.ammo ||
      (this.reload && this.gun.model !== 'haymaker') ||
      this.cooldown > 1e-6
    )
      return false
    this.reload = 0
    this.cooldown = 60 / this.gun.rpm + (this.gun.auto ? Math.min(0, this.cooldown) : 0)
    this.ammo--
    if (hit) this.damage(this.gun.damage * this.gun.pellets)
    return true
  }
  damage(amount: number) {
    if (this.hp && this.health) {
      const armour = 'armour' in this.enemy ? this.enemy.armour : 0
      this.health = Math.max(0, this.health - Math.round(amount * (1 - armour)))
      if (!this.health) {
        this.kills++
        this.score += this.enemy.score
        this.respawn = 1.25
      }
    }
    return true
  }
}
