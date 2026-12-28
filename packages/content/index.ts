// All the numbers that decide how the game feels. Change these first.

export const PLAYER = { health: 100, fov: 62 }

// damage per pellet, rpm, magazine size, reload seconds, spread in degrees
export const GUNS = [
  {
    id: 'glock17',
    model: 'sidekick',
    name: 'Glock 17',
    kind: 'Pistol',
    recovery: 16,
    damage: 40,
    rpm: 300,
    mag: 17,
    reload: 1.2,
    ads: 150,
    spread: 0.25,
    pellets: 1,
    auto: false,
    kick: 1,
    assist: 0.016,
  },
  {
    id: 'mp5a3',
    model: 'chatter',
    name: 'MP5A3',
    kind: 'SMG',
    recovery: 19,
    damage: 18,
    rpm: 800,
    mag: 30,
    reload: 1.6,
    ads: 180,
    spread: 1.1,
    pellets: 1,
    auto: true,
    kick: 0.5,
    assist: 0.014,
  },
  {
    id: 'akm',
    model: 'rifle',
    name: 'AKM',
    recovery: 10,
    kind: 'Rifle',
    damage: 34,
    rpm: 600,
    mag: 30,
    reload: 2.1,
    ads: 240,
    spread: 0.7,
    pellets: 1,
    auto: true,
    kick: 1.5,
    assist: 0.012,
  },
  {
    id: 'm4a1',
    model: 'carbine',
    name: 'M4A1',
    recovery: 14,
    kind: 'Rifle',
    damage: 27,
    rpm: 750,
    mag: 30,
    reload: 1.8,
    ads: 210,
    spread: 0.5,
    pellets: 1,
    auto: true,
    kick: 0.95,
    assist: 0.012,
  },
  {
    id: 'r870',
    model: 'haymaker',
    name: 'Remington 870',
    kind: 'Shotgun',
    recovery: 9,
    damage: 12,
    rpm: 80,
    mag: 6,
    reload: 2.6,
    ads: 230,
    spread: 3.4,
    pellets: 8,
    auto: false,
    kick: 2.2,
    assist: 0.01,
  },
  {
    id: 'awm',
    model: 'scope',
    name: 'AWM',
    kind: 'Sniper',
    recovery: 8,
    damage: 150,
    rpm: 45,
    mag: 5,
    reload: 2.8,
    ads: 320,
    spread: 0.08,
    pellets: 1,
    auto: false,
    kick: 2.8,
    assist: 0.003,
  },
] as const
export const ORDNANCE = ['Frag', 'Smoke', 'Flash'] as const
export const MATCH = {
  health: 500,
  roundsToWin: 2,
  ammoCap: 4,
  rescueSeconds: 10,
  step: 1 / 60,
  grenadeFuse: 1.9,
}
// distance is how far away the drone likes to hover, in metres
export const DRONES = {
  gnat: {
    name: 'Scout',
    health: 40,
    radius: 0.21,
    score: 50,
    damage: 6,
    fireEvery: [3.4, 5.4],
    charge: 0.7,
    burst: 1,
    boltSpeed: 3.0,
    distance: [2.6, 4.2],
    drift: 1.2,
  },
  lancer: {
    name: 'Striker',
    health: 85,
    radius: 0.27,
    score: 120,
    damage: 8,
    fireEvery: [3.2, 4.8],
    charge: 0.8,
    burst: 3,
    boltSpeed: 3.6,
    distance: [3.2, 5.0],
    drift: 0.8,
  },
  shellback: {
    name: 'Bulwark',
    health: 190,
    radius: 0.36,
    score: 220,
    damage: 16,
    fireEvery: [3.8, 5.2],
    charge: 1.5,
    burst: 1,
    boltSpeed: 2.6,
    distance: [3.0, 4.2],
    drift: 0.35,
    armour: 0.25,
  },
  overseer: {
    name: 'Overseer',
    health: 1100,
    radius: 0.56,
    score: 2000,
    damage: 9,
    fireEvery: [3.0, 4.2],
    charge: 1.0,
    burst: 5,
    boltSpeed: 3.2,
    distance: [4.0, 4.6],
    drift: 0.25,
  },
}

export const BOSS_EVERY = 5

export function buildWave(n: number) {
  const list: (keyof typeof DRONES)[] = []
  const add = (type: keyof typeof DRONES, count: number) => {
    for (let i = 0; i < count; i++) list.push(type)
  }
  if (n % BOSS_EVERY === 0) {
    add('overseer', 1)
    return list
  }
  add('gnat', 4 + Math.floor(n * 0.8))
  if (n >= 2) add('lancer', Math.floor(n / 2))
  if (n >= 3) add('shellback', Math.floor((n - 1) / 2))
  // shuffle, but always open with something easy
  for (let i = list.length - 1; i > 1; i--) {
    const j = 1 + Math.floor(Math.random() * i)
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

export const waveRules = (n: number) => ({
  maxAlive: Math.min(3 + Math.floor(n / 2), 7),
  // how far round the player drones may appear, in degrees either side
  arc: 180,
  tempo: 1 + Math.min(0.65, (n - 1) * 0.08),
  toughness: 1 + Math.min(1.8, (n - 1) * 0.12),
})

export interface Mods {
  damage: number
  reload: number
  mag: number
  maxHealth: number
  shock: number
  blast: number
  heal?: boolean
}
export const UPGRADES = [
  {
    id: 'damage',
    name: 'Hot rounds',
    text: 'All guns hit 25% harder',
    apply: (m: Mods) => {
      m.damage *= 1.25
    },
  },
  {
    id: 'reload',
    name: 'Quick hands',
    text: 'Reload 35% faster',
    apply: (m: Mods) => {
      m.reload *= 0.65
    },
  },
  {
    id: 'health',
    name: 'Thick skin',
    text: '30 more health, fully healed',
    apply: (m: Mods) => {
      m.maxHealth += 30
      m.heal = true
    },
  },
  {
    id: 'mag',
    name: 'Deep pockets',
    text: 'Magazines hold 40% more',
    apply: (m: Mods) => {
      m.mag *= 1.4
    },
  },
  {
    id: 'shock',
    name: 'Static',
    text: 'Every 6th hit stuns the drone',
    apply: (m: Mods) => {
      m.shock = Math.max(3, (m.shock || 7) - 1)
    },
  },
  {
    id: 'blast',
    name: 'Chain blast',
    text: 'Drones hurt each other when they explode',
    apply: (m: Mods) => {
      m.blast += 45
    },
  },
]

// Tube-fed shotguns load one shell per cycle. Other weapons swap magazines.
export const reloadSeconds = (gun: (typeof GUNS)[number]) =>
  gun.model === 'haymaker' ? gun.reload / gun.mag : gun.reload
