// All the numbers that decide how the game feels. Change these first.

export const PLAYER = { health: 100, fov: 62 };

// damage per pellet, rpm, magazine size, reload seconds, spread in degrees
export const GUNS = [
  { id: 'sidekick',  name: 'Sidekick',  kind: 'Pistol',  damage: 27, rpm: 320, mag: 14, reload: 1.0,  spread: 0.25, pellets: 1, auto: false, kick: 1.0, assist: 0.016 },
  { id: 'chatter',   name: 'Chatter',   kind: 'SMG',     damage: 12, rpm: 740, mag: 36, reload: 1.5,  spread: 1.1,  pellets: 1, auto: true,  kick: 0.5, assist: 0.014 },
  { id: 'haymaker',  name: 'Haymaker',  kind: 'Shotgun', damage: 15, rpm: 95,  mag: 6,  reload: 1.8,  spread: 3.4,  pellets: 8, auto: false, kick: 2.2, assist: 0.010 },
];

// distance is how far away the drone likes to hover, in metres
export const DRONES = {
  gnat:      { name: 'Gnat',      health: 40,  radius: 0.21, score: 50,  damage: 6,  fireEvery: [3.4, 5.4], charge: 0.7, burst: 1, boltSpeed: 3.0, distance: [2.6, 4.2], drift: 1.2 },
  lancer:    { name: 'Lancer',    health: 85,  radius: 0.27, score: 120, damage: 8,  fireEvery: [3.2, 4.8], charge: 0.8, burst: 3, boltSpeed: 3.6, distance: [3.2, 5.0], drift: 0.8 },
  shellback: { name: 'Shellback', health: 190, radius: 0.36, score: 220, damage: 16, fireEvery: [3.8, 5.2], charge: 1.5, burst: 1, boltSpeed: 2.6, distance: [3.0, 4.2], drift: 0.35, armour: 0.25 },
  overseer:  { name: 'Overseer',  health: 1100, radius: 0.56, score: 2000, damage: 9, fireEvery: [3.0, 4.2], charge: 1.0, burst: 5, boltSpeed: 3.2, distance: [4.0, 4.6], drift: 0.25 },
};

export const BOSS_EVERY = 5;

export function buildWave(n) {
  const list = [];
  const add = (type, count) => { for (let i = 0; i < count; i++) list.push(type); };
  if (n % BOSS_EVERY === 0) {
    add('overseer', 1);
    return list;
  }
  add('gnat', 3 + Math.floor(n * 0.8));
  if (n >= 2) add('lancer', Math.floor(n / 2));
  if (n >= 3) add('shellback', Math.floor((n - 1) / 2));
  // shuffle, but always open with something easy
  for (let i = list.length - 1; i > 1; i--) {
    const j = 1 + Math.floor(Math.random() * i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export const waveRules = (n) => ({
  maxAlive: Math.min(3 + Math.floor(n / 2), 7),
  // how far round the player drones may appear, in degrees either side
  arc: Math.min(32 + n * 14, 165),
  toughness: 1 + Math.max(0, n - 5) * 0.09,
});

export const UPGRADES = [
  { id: 'damage', name: 'Hot rounds',    text: 'All guns hit 25% harder',      apply: (m) => { m.damage *= 1.25; } },
  { id: 'reload', name: 'Quick hands',   text: 'Reload 35% faster',            apply: (m) => { m.reload *= 0.65; } },
  { id: 'health', name: 'Thick skin',    text: '30 more health, fully healed', apply: (m) => { m.maxHealth += 30; m.heal = true; } },
  { id: 'mag',    name: 'Deep pockets',  text: 'Magazines hold 40% more',      apply: (m) => { m.mag *= 1.4; } },
  { id: 'shock',  name: 'Static',        text: 'Every 6th hit stuns the drone', apply: (m) => { m.shock = Math.max(3, (m.shock || 7) - 1); } },
  { id: 'blast',  name: 'Chain blast',   text: 'Drones hurt each other when they explode', apply: (m) => { m.blast += 45; } },
];
