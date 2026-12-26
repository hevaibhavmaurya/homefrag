// The rules: drones, shooting, damage, waves and upgrades. No page code in here.
import * as T from 'three';
import { PLAYER, GUNS, DRONES, BOSS_EVERY, buildWave, waveRules, UPGRADES } from './config.js';
import { makeDrone, makeGun, makePickup, makeRoom, glowSprite, glowTexture } from './models.js';
import { Fx } from './fx.js';
import { sfx } from './audio.js';
import { buzz } from './device.js';

const V = () => new T.Vector3();
const a = V(), b = V(), dir = V(), right = V();
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pick = (r) => rand(r[0], r[1]);
const polar = (out, az, el, d) => out.set(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, -Math.cos(az) * Math.cos(el) * d);
const COLOURS = { gnat: 0xe8391c, lancer: 0x0f7f86, shellback: 0xf1e7d3, overseer: 0xffc61a };

export class Game {
  constructor(canvas, events) {
    this.on = events; this.state = 'menu'; this.time = 0;
    const r = (this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }));
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.15; r.setClearColor(0, 0);
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(PLAYER.fov, 1, 0.02, 40); this.scene.add(this.camera);
    this.scene.environment = this.makeLight(); this.scene.environmentIntensity = 0.85;
    const sun = new T.DirectionalLight(0xfff1dc, 2.2); sun.position.set(2, 5, 3); this.scene.add(sun);
    this.muzzleLight = new T.PointLight(0xffc870, 0, 5); this.camera.add(this.muzzleLight);
    this.fx = new Fx(this.scene);
    this.drones = []; this.bolts = []; this.pickups = []; this.queue = [];
    this.hold = new T.Group(); this.hold.scale.setScalar(0.74); this.camera.add(this.hold);
    this.guns = GUNS.map((c) => { const m = makeGun(c.id); m.g.visible = false; this.hold.add(m.g); return { ...c, ...m, ammo: c.mag, slideZ: m.slide.position.z }; });
    this.gunIx = 0; this.aiming = false; this.zoom = 0; this.recoil = 0; this.shake = 0; this.quality = Math.min(devicePixelRatio || 1, 2);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.shadowMat = new T.MeshBasicMaterial({ map: glowTexture(), color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false });
    this.shadowGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.showcase(); this.resize();
  }

  makeLight() {
    const s = new T.Scene(), g = new T.PMREMGenerator(this.renderer);
    const m = (c, k, w, h, x, y, z) => { const o = new T.Mesh(new T.BoxGeometry(w, h, 0.1), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); o.position.set(x, y, z); o.lookAt(0, 0, 0); s.add(o); };
    s.add(new T.Mesh(new T.SphereGeometry(10, 16, 12), new T.MeshBasicMaterial({ color: 0x6f6a62, side: T.BackSide })));
    m(0xffffff, 7, 5, 3, 0, 7, 1); m(0xfff0d8, 4, 2, 4, 6, 2, 4); m(0xcfe4ff, 3, 2, 4, -6, 2, 3); m(0x5a4636, 1, 8, 8, 0, -7, 0);
    const t = g.fromScene(s, 0.03).texture; g.dispose(); return t;
  }

  resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return;
    this.renderer.setPixelRatio(this.quality); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.tall = w < h; this.camera.updateProjectionMatrix();
  }

  // ---------- menu picture ----------
  showcase() {
    this.stage = new T.Group(); this.actors = ['shellback', 'gnat', 'lancer'].map((t) => { const d = makeDrone(t); this.stage.add(d.g); return d; });
    this.scene.add(this.stage);
  }
  drawMenu(dt) {
    const t = (this.time += dt), tall = this.tall;
    this.stage.visible = true; this.camera.quaternion.identity(); this.setFov(PLAYER.fov * (tall ? 1 : 0.8)); const small = tall && innerHeight < 720; this.stage.position.set(0, small ? 0.36 : 0, small ? -0.45 : 0);
    const [s, g, l] = this.actors, spots = tall ? [[0.0, 0.2, -1.55], [-0.22, 0.74, -1.85], [0.26, 0.92, -2.4]] : [[0.55, 0.0, -1.35], [0.2, 0.42, -1.7], [1.12, 0.42, -2.0]];
    [s, g, l].forEach((d, i) => {
      d.g.position.set(spots[i][0], spots[i][1] + Math.sin(t * 1.4 + i * 2) * 0.025, spots[i][2]);
      d.g.rotation.set(0.08, Math.sin(t * 0.6 + i) * 0.35 + (i === 1 ? 0.35 : i === 2 ? -0.5 : -0.12), Math.sin(t + i) * 0.05);
      d.rotors.forEach((r) => (r.rotation.y += dt * 26));
    });
    s.shells.forEach((h) => (h.rotation.y = h.userData.s * (0.35 + Math.sin(t * 0.9) * 0.25)));
  }

  // ---------- run ----------
  start(realCamera) {
    this.aiming=false; this.release(); this.clear(); this.stage.visible = false;
    if (!realCamera && !this.room) { this.room = makeRoom(); this.scene.add(this.room); }
    if (this.room) this.room.visible = !realCamera;
    this.mods = { damage: 1, reload: 1, mag: 1, maxHealth: PLAYER.health, shock: 0, blast: 0 };
    this.health = PLAYER.health; this.score = 0; this.kills = 0; this.shots = 0; this.hits = 0; this.combo = 0; this.comboT = 0; this.wave = 0; this.taken = [];
    this.guns.forEach((g) => (g.ammo = g.mag)); this.reloading = 0; this.cool = 0; this.switchGun(this.gunIx, true);
    this.state = 'play'; this.nextWave();
  }
  clear() {
    for (const list of [this.drones, this.bolts, this.pickups]) { list.forEach((d) => { this.scene.remove(d.g); if (d.shadow) this.scene.remove(d.shadow); }); list.length = 0; }
    this.queue = []; this.bossDrone = null;
  }
  nextWave() {
    if(this.range) this.wave=0; this.wave++; this.queue = this.range?Array(6).fill("gnat"):buildWave(this.wave); this.rules = waveRules(this.wave); this.spawnT = 1.6; this.clearT = 0;
    const boss = this.wave % BOSS_EVERY === 0; boss ? sfx.alarm() : sfx.wave();
    this.on.wave(this.wave, boss);
  }
  spawn(type, near) {
    const c = DRONES[type], m = makeDrone(type), arc = T.MathUtils.degToRad(type === 'overseer' ? 12 : this.rules.arc);
    const d = { type, c, ...m, az: near ? near.az + rand(-0.5, 0.5) : rand(-arc, arc), el: rand(-0.12, 0.3), dist: near ? near.dist : 9, hp: c.health * this.rules.toughness, max: c.health * this.rules.toughness, fireT: pick(c.fireEvery) + 0.6, charge: 0, burst: 0, burstT: 0, moveT: 0, stun: 0, hitT: 0, hitsTaken: 0, open: 0, wob: rand(0, 9), pos: V(), born: 0 };
    if (type === 'overseer') { d.pods = m.pods.map((g) => ({ g, hp: 130 * this.rules.toughness, max: 130 * this.rules.toughness })); d.az = rand(-0.2, 0.2); d.el = 0.08; d.shieldT = 0; d.spawnT = 7; this.bossDrone = d; }
    if(this.range){ d.az=d.el=0; d.dist=3; } this.retarget(d); d.shadow = new T.Mesh(this.shadowGeo, this.shadowMat); d.shadow.scale.setScalar(c.radius * 4); this.scene.add(d.g, d.shadow); this.drones.push(d);
  }
  retarget(d) {
    if(this.range){ d.tAz=d.az; d.tEl=d.el; d.tDist=d.dist; d.moveT=Infinity; return; }
    const arc = T.MathUtils.degToRad(d.type === 'overseer' ? 30 : this.rules.arc);
    d.tAz = T.MathUtils.clamp(d.az + rand(-0.6, 0.6) * d.c.drift, -arc, arc); d.tEl = d.type === 'overseer' ? rand(0, 0.16) : rand(-0.14, 0.36); d.tDist = pick(d.c.distance); d.moveT = rand(1.4, 3.2);
  }

  step(dt) {
    this.time += dt; this.fx.update(dt);
    if (this.state !== 'play') { this.pose(dt); return; }
    if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.combo = 0;

    // bring in the wave a few at a time
    this.spawnT -= dt;
    if (this.queue.length && this.spawnT <= 0 && this.drones.length < (this.range?1:this.rules.maxAlive)) { this.spawn(this.queue.shift()); this.spawnT = rand(0.7, 1.5); }
    if (!this.queue.length && !this.drones.length) {
      this.clearT += dt;
      if (this.clearT > 1.5) { if (this.wave % BOSS_EVERY === 0) this.offerUpgrades(); else this.nextWave(); }
    }
    for (const d of [...this.drones]) if (!d.dead) this.driveDrone(d, dt);
    this.driveBolts(dt); this.drivePickups(dt); this.gunStep(dt); this.pose(dt);
  }

  driveDrone(d, dt) {
    d.born += dt; d.stun -= dt; d.hitT -= dt;
    const live = d.stun <= 0;
    if (live) {
      if ((d.moveT -= dt) <= 0) this.retarget(d);
      const k = 1 - Math.exp(-dt * d.c.drift * 1.5);
      d.az += (d.tAz - d.az) * k; d.el += (d.tEl - d.el) * k; d.dist += (d.tDist - d.dist) * (1 - Math.exp(-dt * 1.7));
    }
    d.wob += dt; polar(d.pos, d.az, d.el, d.dist); d.pos.y += Math.sin(d.wob * 2.1) * 0.05; d.pos.y = Math.max(d.pos.y, -1.0);
    d.g.position.copy(d.pos); d.g.lookAt(0, 0, 0); d.g.rotateZ(T.MathUtils.clamp((d.tAz - d.az) * -0.7, -0.4, 0.4));
    if (d.hp<d.max) d.g.rotateZ((1-d.hp/d.max)*Math.sin(d.wob*8)*0.35);
    if (!live) d.g.rotateZ(Math.sin(d.wob * 40) * 0.12);
    if (d.hitT > 0) d.g.translateZ(-d.hitT * 0.5);
    d.shadow.position.set(d.pos.x, -1.46, d.pos.z); d.rotors.forEach((r) => (r.rotation.y += dt * (live ? 32 : 8)));

    // charge, then shoot. Hitting it hard while it charges is the way to stay healthy.
    if (!this.range && live && d.born > 1) {
      if (d.burst > 0) { if ((d.burstT -= dt) <= 0) { this.fireBolt(d); d.burst--; d.burstT = 0.22; } }
      else if (d.charge > 0) { if ((d.charge -= dt) <= 0) { d.burst = d.c.burst; d.burstT = 0; d.fireT = pick(d.c.fireEvery); } }
      else if ((d.fireT -= dt) <= 0) { d.charge = d.c.charge; sfx.charge(this.panOf(d.pos)); }
    }
    const heat = d.charge > 0 ? 1 - d.charge / d.c.charge : 0, u = d.eye.userData;
    u.halo.scale.setScalar(u.base * (1 + heat * 2.6)); u.iris.scale.setScalar(1 + heat * 0.35);
    if (d.shells) { const want = d.charge > 0 || d.burst > 0 || !live ? 1 : 0; d.open += (want - d.open) * (1 - Math.exp(-dt * 9)); d.shells.forEach((h) => (h.rotation.y = h.userData.s * d.open * 0.95)); }

    if (d.type === 'overseer') {
      d.cage.rotation.y += dt * 0.8; const up = d.pods.filter((p) => p.hp > 0).length;
      d.pods.forEach((p, i) => { p.g.visible = p.hp > 0; const t = d.wob * 0.9 + i * 2.094; p.g.position.set(Math.cos(t) * 0.86, Math.sin(t) * 0.62, 0.18); p.g.rotation.y += dt * 2; });
      d.shield.visible = up > 0; d.exposed = !up;
      if (!up && (d.shieldT += dt) > 13) { d.shieldT = 0; d.pods.forEach((p) => (p.hp = p.max * 0.7)); this.on.toast('Shield is back. Break the pods'); }
      if ((d.spawnT -= dt) <= 0) { d.spawnT = 9; if (this.drones.length < 4) for (let i = 0; i < 2; i++) this.spawn('gnat', d); }
    }
  }
  panOf(p) { return a.copy(p).normalize().dot(right.set(1, 0, 0).applyQuaternion(this.camera.quaternion)); }

  fireBolt(d) {
    const g = new T.Group(), big = d.type === 'shellback' ? 1.7 : 1;
    g.add(new T.Mesh(this.boltGeo ||= new T.SphereGeometry(0.045, 12, 8), this.boltMat ||= new T.MeshBasicMaterial({ color: 0xfff0c0 })), glowSprite(0xff4a16, 0.5)); g.scale.setScalar(big);
    d.eye.getWorldPosition(g.position); this.scene.add(g);
    this.bolts.push({ g, v: a.copy(g.position).negate().normalize().multiplyScalar(d.c.boltSpeed).clone(), damage: d.c.damage, r: 0.13 * big, from: d.pos.clone() });
    sfx.bolt(this.panOf(d.pos));
  }
  driveBolts(dt) {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const o = this.bolts[i]; o.g.position.addScaledVector(o.v, dt);
      if (o.g.position.length() < 0.35) { this.dropBolt(i); this.hurt(o.damage, o.from); if (this.state !== 'play') return; }
    }
  }
  dropBolt(i) { this.scene.remove(this.bolts[i].g); this.bolts.splice(i, 1); }
  hurt(n, from) {
    this.health -= n; this.shake = 1; this.combo = 0; sfx.hurt(); buzz(70); this.on.hurt(this.panOf(from));
    if (this.health <= 0) { this.health = 0; this.state = 'over'; sfx.over(); this.on.over(); }
  }
  drivePickups(dt) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i]; p.life -= dt; p.g.rotation.y += dt * 1.8; p.g.position.y += Math.sin(this.time * 2) * dt * 0.05;
      p.g.visible = p.life > 2.5 || Math.sin(p.life * 18) > 0;
      if (p.life <= 0) { this.scene.remove(p.g); this.pickups.splice(i, 1); }
    }
  }

  // ---------- guns ----------
  get gun() { return this.guns[this.gunIx]; }
  magOf(g) { return Math.round(g.mag * (this.mods?.mag || 1)); }
  switchGun(i, quiet) {
    if (i === this.gunIx && !quiet) return;
    this.gunIx = i; this.reloading = 0; this.draw = 1; this.cool = 0.15; this.guns.forEach((g, k) => (g.g.visible = k === i)); if (!quiet) sfx.reloadIn();
  }
  reload() {
    if (this.reloading > 0 || this.state !== 'play' || this.gun.ammo >= this.magOf(this.gun)) return;
    this.reloadMax = this.reloading = this.gun.reload * this.mods.reload; sfx.reloadOut();
  }
  gunStep(dt) {
    this.cool -= dt; const g = this.gun;
    if (this.reloading > 0) { if ((this.reloading -= dt) <= 0) { g.ammo = this.magOf(g); sfx.reloadIn(); } this.fresh = false; return; }
    if ((this.trigger && g.auto) || this.fresh) { if (this.cool <= 0) { this.fresh = false; this.shoot(); } }
  }
  press() { this.trigger = true; this.fresh = true; }
  release() { this.trigger = false; }

  shoot() {
    const g = this.gun; if (this.state !== 'play') return;
    if (g.ammo <= 0) { sfx.empty(); this.reload(); return; }
    g.ammo--; this.cool = 60 / g.rpm; this.recoil = Math.min(this.recoil + g.kick, 2.6); this.shots++; sfx[g.id](); buzz(g.kick > 2 ? 28 : 10);
    this.muzzleLight.intensity = 5; this.scene.updateMatrixWorld();
    const muzzle = g.g.localToWorld(b.copy(g.muzzle)).clone(); this.fx.flash(muzzle, 0xffc65a, g.kick > 2 ? 0.34 : 0.2, 0.06);
    const spread = T.MathUtils.degToRad(g.spread) * (this.aiming ? 0.55 : 1); let landed = false;
    for (let i = 0; i < g.pellets; i++) {
      dir.set(0, 0, -1); const ang = Math.random() * 6.283, r = Math.tan(spread) * Math.sqrt(Math.random()); dir.x = Math.cos(ang) * r; dir.y = Math.sin(ang) * r;
      dir.normalize().applyQuaternion(this.camera.quaternion);
      const h = this.trace(dir, g.assist); const end = h ? h.point : a.copy(dir).multiplyScalar(6.5).clone();
      this.fx.tracer(muzzle, end); if (h) { landed = true; this.strike(h, g.damage * this.mods.damage); }
    }
    if (landed) this.hits++;
    if (g.ammo <= 0) this.reload();
  }

  // Which thing is under the crosshair? Nearest one along the line wins.
  trace(d, assist) {
    let best = null; const test = (centre, r, info) => {
      const t = centre.dot(d); if (t < 0.2) return; const miss = Math.sqrt(Math.max(0, centre.lengthSq() - t * t));
      if (miss < r + t * assist && (!best || t < best.t)) best = { t, miss, ...info };
    };
    this.bolts.forEach((o) => test(o.g.position, o.r, { bolt: o }));
    this.pickups.forEach((p) => test(p.g.position, 0.18, { pickup: p }));
    for (const x of this.drones) {
      if (x.dead) continue; test(x.pos, x.c.radius, { drone: x });
      if (x.pods) for (const p of x.pods) if (p.hp > 0) { p.g.getWorldPosition(a); a.multiplyScalar(0.97); test(a, 0.15, { drone: x, pod: p }); }
    }
    if (best) best.point = V().copy(d).multiplyScalar(Math.max(0.3, best.t - 0.12));
    return best;
  }

  strike(h, dmg) {
    const pan = this.panOf(h.point);
    if (h.bolt) { const i = this.bolts.indexOf(h.bolt); if (i >= 0) { this.fx.flash(h.bolt.g.position, 0xffa050, 0.7, 0.18, 1); this.dropBolt(i); this.addScore(10); sfx.zap(pan); this.on.hit('bolt'); } return; }
    if (h.pickup) { const i = this.pickups.indexOf(h.pickup); if (i < 0) return; this.scene.remove(h.pickup.g); this.pickups.splice(i, 1); this.health = Math.min(this.mods.maxHealth, this.health + 25); this.fx.explode(h.point, 0xf1e7d3, 0.5); sfx.heal(); this.on.toast('+25 health'); return; }
    const d = h.drone; if (d.dead) return; this.fx.flash(h.point, 0xffd070, 0.26, 0.09); this.fx.burst(h.point, COLOURS[d.type], 2, 1.4, 0.022);
    if (h.pod) {
      h.pod.hp -= dmg; this.on.hit('hit'); sfx.hit();
      if (h.pod.hp <= 0) { this.fx.explode(h.point, 0xe8391c, 1); sfx.boom(pan); this.addScore(150); if (d.pods.every((p) => p.hp <= 0)) { d.shieldT = 0; this.on.toast('Shield down. Shoot the eye'); } }
      return;
    }
    if (d.type === 'overseer' && !d.exposed) { sfx.clank(pan); this.on.hit('block'); return; }
    const crit = h.miss < d.c.radius * 0.36; let n = dmg * (crit ? 1.6 : 1);
    const blocked = d.shells && d.open < 0.4; if (blocked) n *= d.c.armour;
    d.hp -= n; d.hitT = 0.09; d.hitsTaken++; blocked ? sfx.clank(pan) : crit ? sfx.crit() : sfx.hit(); this.on.hit(blocked ? 'block' : crit ? 'crit' : 'hit');
    if (this.mods.shock && d.hitsTaken % this.mods.shock === 0 && d.type !== 'overseer') { d.stun = 1.2; d.charge = 0; }
    if (d.hp <= 0) this.kill(d);
  }
  kill(d) {
    if (d.dead) return; d.dead = true; const boss = d.type === 'overseer'; this.scene.remove(d.g, d.shadow); this.drones.splice(this.drones.indexOf(d), 1); this.kills++;
    this.combo++; this.comboT = 4; this.addScore(d.c.score * Math.min(1 + (this.combo - 1) * 0.25, 3)); this.on.kill(d.c, this.combo);
    this.fx.explode(d.pos, COLOURS[d.type], boss ? 3 : d.c.radius / 0.21); boss ? sfx.bigBoom() : sfx.boom(this.panOf(d.pos)); buzz(boss ? [80, 50, 160] : 30);
    if (boss) { this.bossDrone = null; this.shake = 1.4; [...this.drones].forEach((x) => this.kill(x)); this.bolts.slice().forEach(() => this.dropBolt(0)); }
    else if (this.mods.blast) [...this.drones].forEach((x) => { if (!x.dead && x.type !== 'overseer' && x.pos.distanceTo(d.pos) < 1.5) { x.hp -= this.mods.blast; if (x.hp <= 0) this.kill(x); } });
    if (!boss && this.pickups.length < 2 && Math.random() < (this.health < 45 ? 0.3 : 0.12)) { const g = makePickup(); g.position.copy(d.pos); this.scene.add(g); this.pickups.push({ g, life: 9 }); }
  }
  addScore(n) { this.score += Math.round(n); }

  offerUpgrades() { this.state = 'upgrade'; this.release(); this.on.upgrade([...UPGRADES].sort(() => Math.random() - 0.5).slice(0, 3)); }
  takeUpgrade(u) { u.apply(this.mods); this.taken.push(u.name); this.health = Math.min(this.mods.maxHealth, this.health + 35); if (this.mods.heal) { this.health = this.mods.maxHealth; this.mods.heal = false; } sfx.heal(); this.state = 'play'; this.nextWave(); }

  // ---------- how the gun sits in your hand ----------
  setFov(f) { if (Math.abs(this.camera.fov - f) > 0.01) { this.camera.fov = f; this.camera.updateProjectionMatrix(); } }
  pose(dt) {
    const g = this.gun, aim = this.aiming && this.reloading <= 0 ? 1 : 0; this.zoom += (aim - this.zoom) * (1 - Math.exp(-dt * 14)); this.setFov(PLAYER.fov * (1 - 0.34 * this.zoom));
    this.recoil *= Math.exp(-dt * 13); this.draw = Math.max(0, (this.draw || 0) - dt * 4); this.shake = Math.max(0, this.shake - dt * 3); this.muzzleLight.intensity *= Math.exp(-dt * 30);
    const rl = this.reloading > 0 ? Math.sin(Math.PI * (1 - this.reloading / this.reloadMax)) : 0, z = this.zoom, bob = this.calm ? 0 : Math.sin(this.time * 1.7) * 0.0025, k = this.tall ? 1 : 1.05;
    const sx = (this.tall ? 0.068 : 0.15) * k, sy = this.tall ? -0.115 : -0.1, sight = (g.id === 'sidekick' ? 0.064 : g.id === 'chatter' ? 0.073 : 0.065) * 0.74 + 0.006;
    this.hold.position.set(sx * (1 - z), sy + z * (-sight - sy) + bob - rl * 0.07 - this.draw * 0.16, -0.34 + this.recoil * 0.02 + z * 0.02);
    this.hold.rotation.set(this.recoil * 0.075 * (1 - z * 0.6) + rl * 0.5 - this.draw * 0.6, (1 - z) * 0.09 + rl * 0.2, rl * 0.5);
    g.slide.position.z = g.slideZ + Math.min(this.recoil, 1) * 0.03; this.muzzleLight.position.set(sx, sy, -0.7);
  }
  jolt() { // screen shake is added after aiming so it never moves your real aim
    if (this.shake > 0 && !this.calm) { const s = this.shake * 0.012; this.camera.rotateX((Math.random() - 0.5) * s); this.camera.rotateY((Math.random() - 0.5) * s); }
  }
  render() { this.renderer.render(this.scene, this.camera); }
}
