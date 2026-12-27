import { pointAcross, pointAlong } from './sideways.ts'
import { available, season, buy, finishes, costs } from '../../../packages/sim/rewards.ts'
import * as T from 'three'
import { DRONES, GUNS } from '../../../packages/content/index.ts'
import { makeDrone } from './models.ts'
import { save } from './device.ts'
import type { Game } from './game.ts'

export function armoury(game: Game) {
  const el = (id: string) => document.getElementById(id)!
  const pivot = new T.Group()
  const kits = save.read().kits || {}
  const chosen = save.read().chosen
  if (chosen != null && GUNS[chosen]) game.gunIx = chosen
  game.guns.forEach((_, i) => {
    const k = kits[i]
    game.guns[i].single = !!k?.single
    if (k) game.fit(i, k.brake, k.paint)
  })
  const root = el('armoury'),
    pad = el('spin'),
    zoom = el('magnify') as HTMLInputElement
  const drones = Object.keys(DRONES) as (keyof typeof DRONES)[]
  let index = game.gunIx,
    air = false,
    extent = 1,
    height = 1,
    first = 0
  let spin: T.Object3D[] = []
  const objects = new Map<string, T.Group>()
  game.scene.add(pivot)
  pivot.visible = false
  function kit() {
    return (kits[index] ??= { brake: false, paint: 0 })
  }
  function change() {
    const k = kit()
    game.fit(index, k.brake, k.paint)
    save.write({ kits })
    objects.delete(GUNS[index].id)
    update()
  }
  el('fireMode').onclick = () => {
    if (!GUNS[index].auto) return
    game.guns[index].single = kit().single = !kit().single
    save.write({ kits })
    update()
  }
  el('brake').onclick = () => {
    kit().brake = !kit().brake
    change()
  }
  el('paint').onclick = () => {
    const paints = available(save.read())
    kit().paint = paints[(paints.indexOf(kit().paint) + 1) % paints.length]
    change()
  }
  el('unlock').onclick = () => {
    const wallet = save.read(),
      next = [4, 5].find((i) => !available(wallet).includes(i))
    if (next === undefined) return
    const purchased = buy(wallet, next)
    if (!purchased) return
    save.write(purchased)
    kit().paint = next
    change()
  }
  function update() {
    el('mods').hidden = air
    if (!air) {
      const selector = el('fireMode') as HTMLButtonElement
      const gun = GUNS[index]
      selector.disabled = !gun.auto
      selector.textContent = gun.auto
        ? kit().single
          ? 'Semi   /   Tap for auto'
          : 'Auto   /   Tap for semi'
        : gun.model === 'scope'
          ? 'Bolt action'
          : gun.model === 'haymaker'
            ? 'Pump action'
            : 'Semi-auto'
      el('brake').textContent = kit().brake ? 'Brake · −20% kick / +35 ms' : 'Fit muzzle brake'
      el('paint').textContent = finishes[kit().paint] + ' ›'
      const wallet = save.read(),
        next = [4, 5].find((i) => !available(wallet).includes(i))
      const unlock = el('unlock') as HTMLButtonElement
      unlock.hidden = next === undefined
      if (next !== undefined) {
        unlock.disabled = season(wallet).coins < costs[next]
        unlock.textContent =
          'Buy ' +
          finishes[next] +
          ' · ' +
          costs[next] +
          ' coins (' +
          season(wallet).coins +
          ' held)'
      }
    }
    const spec = GUNS[index],
      kind = drones[index],
      d = DRONES[kind]
    let object: T.Group
    if (!air) {
      const gun = game.guns[index]
      if (!objects.has(spec.id)) {
        const copy = new T.Group()
        for (const part of gun.g.children)
          if (part !== gun.support && part !== gun.grip) {
            const item = part.clone()
            if (part === gun.magazine) {
              item.visible = spec.model !== 'haymaker'
              item.position.set(0, 0, 0)
              item.rotation.set(0, 0, 0)
            }
            if (part === gun.slide) item.position.z = 0
            copy.add(item)
          }
        objects.set(spec.id, copy)
      }
      object = objects.get(spec.id)!
      spin = []
    } else {
      const item = makeDrone(kind)
      spin = item.rotors
      object = item.g
      item.pods?.forEach((pod, i) =>
        pod.position.set(0.86 * Math.cos(i * 2.094), 0.62 * Math.sin(i * 2.094), 0.18),
      )
    }
    pivot.clear()
    pivot.rotation.set(0, 0, 0)
    pivot.scale.setScalar(1)
    object.position.set(0, 0, 0)
    object.updateMatrixWorld()
    const bounds = new T.Box3().setFromObject(object),
      dimensions = bounds.getSize(new T.Vector3())
    extent = Math.max(dimensions.x, dimensions.z)
    height = dimensions.y
    object.position.sub(bounds.getCenter(new T.Vector3()))
    pivot.add(object)
    pivot.rotation.set(air ? 0.26 : 0.18, air ? -0.43 : 1.29, air ? -0.06 : -0.1, 'YXZ')
    zoom.value = '1'
    el('category').textContent =
      (air ? 'AIRFRAME' : 'WEAPON') + '   /   0' + (index + 1) + '   OF   0' + (air ? 4 : 6)
    el('designation').textContent = air ? d.name : spec.name
    const data = air
      ? [
          [d.health, 'HEALTH'],
          [d.damage, 'DAMAGE'],
          [d.burst, 'BURST'],
          [d.charge + 's', 'CHARGE'],
        ]
      : [
          [spec.pellets * spec.damage, 'DAMAGE'],
          [spec.rpm, 'RPM'],
          [spec.mag, 'MAG'],
          [spec.reload + 's', 'RELOAD'],
        ]
    el('specs').replaceChildren(
      ...data.map(([v, label]) => {
        const cell = document.createElement('div'),
          n = document.createElement('b')
        n.textContent = String(v)
        cell.append(n, String(label))
        return cell
      }),
    )
    el('selectGun').hidden = air
    el('switchTab').textContent = air ? 'Weapons' : 'Drones'
  }
  function close() {
    root.hidden = true
    pivot.visible = false
    pivot.clear()
    game.stage.visible = true
    document.body.classList.remove('viewing')
  }
  el('loadout').onclick = () => el('browse').click()
  let preview = -1
  el('browse').onclick = () => {
    index = game.gunIx
    air = false
    root.hidden = false
    pivot.visible = true
    game.stage.visible = false
    document.body.classList.add('viewing')
    update()
  }
  el('backToMenu').onclick = close
  el('selectGun').onclick = () => {
    save.write({ chosen: index })
    game.gunIx = index
    close()
  }
  el('switchTab').onclick = () => {
    air = !air
    index = air ? 0 : game.gunIx
    update()
  }
  function cycle(n: number) {
    const len = air ? drones.length : GUNS.length
    index = (index + len + n) % len
    update()
  }
  el('prevModel').onclick = () => cycle(-1)
  el('nextModel').onclick = () => cycle(1)
  pad.onpointerdown = (e) => {
    pad.setPointerCapture(e.pointerId)
    first = pointAlong(e)
  }
  pad.onpointermove = (e) => {
    if (!pad.hasPointerCapture(e.pointerId)) return
    pivot.rotation.y += (pointAlong(e) - first) * 0.013
    pivot.rotation.x = T.MathUtils.clamp(pivot.rotation.x + pointAcross(e) * 0.009, -1.32, 1.32)
    first = pointAlong(e)
  }
  window.addEventListener('keydown', (e) => {
    if (root.hidden) return
    if (e.key === 'Escape') close()
    if (e.key === 'ArrowRight') cycle(1)
    if (e.key === 'ArrowLeft') cycle(-1)
  })
  return (dt: number) => {
    const home = root.hidden
    if (home) {
      if (game.state !== 'menu') {
        pivot.visible = false
        preview = -1
        return false
      }
      if (preview !== game.gunIx || !pivot.visible) {
        preview = index = game.gunIx
        air = false
        update()
        const spec = GUNS[index]
        el('type').textContent = '0' + (index + 1) + '   /   ' + spec.kind
        el('weaponName').textContent = spec.name
        el('weaponInfo').textContent =
          spec.mag +
          ' RDS    /    ' +
          (spec.auto
            ? game.guns[index].single
              ? 'SEMI'
              : 'AUTO'
            : spec.model === 'scope'
              ? 'BOLT'
              : spec.model === 'haymaker'
                ? 'PUMP'
                : 'SEMI')
        pivot.visible = true
        game.stage.visible = false
      }
      game.time += dt
      pivot.rotation.set(0.11, -1.32 + 0.12 * Math.sin(game.time * 0.64), 0.06, 'YXZ')
      pivot.position.set(-0.045 * game.camera.aspect, 0.008 * Math.sin(game.time * 1.6), -2)
      pivot.scale.setScalar(Math.min((0.72 * game.camera.aspect) / extent, 0.58 / height))
    }
    game.camera.quaternion.identity()
    game.setFov(36)
    const h = 2 * Math.tan(Math.PI / 10) * 2
    if (home) return true
    pivot.position.set(air ? 0 : -0.085 * h * game.camera.aspect, h * 0.028, -2)
    pivot.scale.setScalar(
      Math.min((h * game.camera.aspect * (air ? 0.75 : 0.56)) / extent, (h * 0.46) / height) *
        Number(zoom.value),
    )
    spin.forEach((r, i) => (r.rotation.y += dt * (i % 2 ? 15 : -15)))
    return true
  }
}
