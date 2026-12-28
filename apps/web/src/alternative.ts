import { quarterTurn } from './sideways.ts'
import { muzzleFlash } from './muzzle.ts'
import { handPose } from './ballistics.ts'
import { closeSession } from './sessionPanel.ts'
import { Surfaces } from '../../../packages/roommap/surfaces.ts'
import { RoomGear } from './roomGear.ts'
import { Patrol, FloorScan } from './flight.ts'
import { bindSights, meters, roomPause, hurt } from './controls.ts'
import * as THREE from 'three'
import { WallMask, drawFirst } from './occlusion.ts'
import { exposure } from '../../../packages/roommap/sight.ts'
import { makeDrone } from './models.ts'
import { AnchoredWaves } from '../../../packages/sim/anchored.ts'
import { reloadSeconds } from '../../../packages/content/index.ts'
import { equipped, articulate } from './arsenal.ts'
import { sfx, reportShot, rotors } from './audio.ts'
type Pipeline = { pipelineModule(): object }
interface Engine {
  GlTextureRenderer: Pipeline
  Threejs: Pipeline & {
    xrScene(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera }
  }
  XrController: Pipeline & {
    configure(config: { scale: 'absolute'; disableWorldTracking: boolean }): void
    hitTest(x: number, y: number, types: string[]): { position: THREE.Vector3Like }[]
  }
  addCameraPipelineModules(modules: object[]): void
  clearCameraPipelineModules(): void
  run(options: { canvas: HTMLCanvasElement }): Promise<void> | void
  stop(): void
}
const runtime = window as Window & { XR8?: Engine; THREE?: typeof THREE }
const get = (id: string) => document.getElementById(id)!
async function loadEngine() {
  if (runtime.XR8) return runtime.XR8
  runtime.THREE = THREE
  await new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = '/v1/xr/xr.js'
    tag.dataset.preloadChunks = 'slam'
    const timer = setTimeout(() => reject(new Error('Engine timed out')), 20000)
    const done = () => {
      clearTimeout(timer)
      resolve()
    }
    window.addEventListener('xrloaded', done, { once: true })
    tag.onload = () => {
      if (runtime.XR8) done()
    }
    tag.onerror = () => {
      clearTimeout(timer)
      reject(new Error('No tracking engine'))
    }
    document.head.append(tag)
  })
  if (!runtime.XR8) throw Error('No tracking engine')
  return runtime.XR8
}
export async function alternative(
  mode: 'cube' | 'drone',
  step: () => number,
  move: () => void,
  exit: (reason: string) => void,
) {
  const overlay = get('overlay'),
    hint = get('hint'),
    mark = get('mark'),
    shift = get('shift')
  const canvas = document.createElement('canvas')
  canvas.id = 'roomView'
  overlay.style.zIndex = '5'
  overlay.hidden = false
  overlay.before(canvas)
  // The engine draws at the canvas's own size, 300 by 150 unless it is set here. It also writes
  // that size back as a pixel style, which #roomView in field.css overrides.
  const fit = () => {
    const ratio = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(canvas.clientWidth * ratio)
    canvas.height = Math.round(canvas.clientHeight * ratio)
  }
  fit()
  window.addEventListener('resize', fit)
  const reload = get('reloadAR'),
    aim = get('aimAR')
  reload.hidden = aim.hidden = mode === 'cube'
  aim.textContent = 'Aim'
  let held = false,
    firing = false,
    ads = false
  let gear: RoomGear | undefined
  const projection = new THREE.Matrix4()
  const release = () => {
    held = firing = ads = false
    aim.classList.remove('lit')
    rotors(0, 0)
  }
  const paused = roomPause(mode === 'drone', release)
  document.addEventListener('visibilitychange', release)
  hint.textContent = 'Starting camera…'
  mark.hidden = mode === 'drone'
  mark.textContent = mode === 'drone' ? 'Scanning' : 'Mark A'
  shift.textContent = mode === 'cube' ? 'Move' : 'Fire'
  shift.toggleAttribute('data-hold', mode !== 'cube')
  let engine: Engine | undefined,
    closed = false
  const quit = (reason = '') => {
    if (closed) return
    closed = true
    closeSession()
    gear?.hide()
    release()
    shift.onpointerdown =
      shift.onlostpointercapture =
      shift.onclick =
      aim.onclick =
      reload.onclick =
        null
    aim.hidden = reload.hidden = true
    document.removeEventListener('visibilitychange', release)
    try {
      engine?.stop()
      engine?.clearCameraPipelineModules()
    } finally {
      window.removeEventListener('resize', fit)
      canvas.remove()
      overlay.hidden = true
      exit(reason)
    }
  }
  get('exit').onclick = () => quit()
  try {
    engine = await loadEngine()
    if (closed) return
    const xr = engine
    const cube = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.12),
      new THREE.MeshNormalMaterial(),
    )
    const selected = window.homefrag.game.gunIx,
      gun = window.homefrag.game.guns[selected]
    let waves = new AnchoredWaves(selected, true),
      drone = makeDrone(waves.kind),
      last = 0,
      kick = 0,
      elapsed = 2,
      zoom = 0
    const surfaces = new Surfaces()
    const patrol = new Patrol(),
      scan = new FloorScan()
    const fleet = new Map([[waves.kind, drone]])
    // Keep the video and tracked world in the engine's native coordinates.
    // Rotate only the camera-mounted weapon and the projection used by the HUD.
    const mount = new THREE.Group()
    mount.name = 'landscapeWeapon'
    const aimRotation = new THREE.Quaternion()
    const toHud = new THREE.Matrix4()
    const weapon = equipped(gun.g)
    mount.add(weapon)
    const flare = muzzleFlash(weapon)
    const rig = {
      grip: weapon.getObjectByName('triggerHand')!,
      model: gun.model,
      ammo: gun.ammo,
      slide: weapon.getObjectByName('action')!,
      magazine: weapon.getObjectByName('magazine')!,
      support: weapon.getObjectByName('support')!,
    }
    weapon.visible = false
    weapon.scale.setScalar(0.78)
    drawFirst(weapon)
    let wallMask: WallMask | undefined
    let obj: THREE.Object3D = mode === 'cube' ? cube : drone.g
    reload.onclick = () => {
      if (waves.load()) sfx.reloadOut()
    }
    bindSights(aim, (value) => {
      ads = value
    })
    const dir = new THREE.Vector3()
    let limitedSince = 0
    let tracking = true,
      scanAt = 0
    const prior = new THREE.Vector3()
    let a: THREE.Vector3 | undefined,
      axis: THREE.Vector3 | undefined,
      sceneReady = false
    obj.visible = false
    let trackingSince = 0,
      sampleIndex = 0,
      lastSample = 0
    mark.onclick = () => {
      if (!sceneReady || (!tracking && !axis)) return
      if (axis) {
        release()
        gear?.reset()
        get('meters').hidden = true
        weapon.visible = false
        waves = new AnchoredWaves(selected, true)
        patrol.reset()
        scan.reset()
        surfaces.clear()
        trackingSince = 0
        axis = a = undefined
        obj.visible = false
        mark.hidden = mode === 'drone'
        mark.textContent = mode === 'drone' ? 'Scanning' : 'Mark A'
        return
      }
      const hit = xr.XrController.hitTest(0.5, 0.5, ['FEATURE_POINT'])[0]
      if (!hit) {
        hint.textContent = 'Pan slowly over a textured surface'
        return
      }
      const pos = new THREE.Vector3().copy(hit.position)
      if (!a) {
        a = pos
        mark.textContent = 'Mark B'
        if (mode === 'cube') return
        axis = new THREE.Vector3(1, 0, 0).applyQuaternion(aimRotation).setY(0).normalize()
      } else {
        pos.sub(a)
        if (Math.abs(pos.y) > 0.1 || pos.setY(0).length() < 0.4) {
          hint.textContent = 'Use a second point ≥40 cm away at the same height'
          return
        }
        axis = pos.normalize()
      }
      obj.visible = true
      mark.textContent = 'Reset'
    }
    shift.onpointerdown = (e) => {
      if (mode !== 'drone' || !axis) return
      shift.setPointerCapture(e.pointerId)
      held = gun.auto && !gun.single
      firing = true
    }
    shift.onlostpointercapture = () => {
      held = false
    }
    shift.onclick = (e) => {
      if (mode === 'cube') move()
      else if (!e.detail && axis) firing = true
    }
    xr.XrController.configure({
      scale: 'absolute',
      disableWorldTracking: false,
    })
    xr.addCameraPipelineModules([
      xr.GlTextureRenderer.pipelineModule(),
      xr.Threejs.pipelineModule(),
      xr.XrController.pipelineModule(),
      {
        name: 'homefrag-room',
        onStart: () => {
          const { scene } = xr.Threejs.xrScene()
          const key = new THREE.DirectionalLight(0xffeed7, 2.7)
          key.position.set(1, 4, 3)
          scene.add(obj, key, new THREE.HemisphereLight(0xffffff, 0xc7e0ed, 2))
          if (mode === 'drone') {
            const { camera } = xr.Threejs.xrScene()
            if (!camera.parent) scene.add(camera)
            camera.add(mount)
          }
          if (mode === 'drone') {
            gear = new RoomGear(scene, surfaces, patrol)
            wallMask = new WallMask(scene)
          }
          sceneReady = true
          hint.textContent =
            mode === 'drone' ? 'Scanning room · pan slowly' : 'Aim at a textured surface and mark A'
        },
        onUpdate: (frame: { processCpuResult?: { reality?: { trackingStatus?: string } } }) => {
          if (paused() || !sceneReady || closed) return
          const angle = (quarterTurn() * Math.PI) / 2
          mount.rotation.z = -angle
          aimRotation.copy(xr.Threejs.xrScene().camera.quaternion).multiply(mount.quaternion)
          const status = frame?.processCpuResult?.reality?.trackingStatus
          if (typeof status === 'string')
            tracking = !['LIMITED', 'LOST', 'NOT_AVAILABLE'].includes(status.toUpperCase())
          if (!tracking) {
            obj.visible = weapon.visible = false
            // Keep the sights: tracking often drops for a moment.
            held = firing = false
            rotors(0, 0)
            gear?.hide()
            trackingSince = 0
            scan.reset()
            limitedSince ||= performance.now()
            last = performance.now()
            hint.textContent =
              performance.now() - limitedSince > 5000
                ? 'Tracking paused · try brighter light or restart in stationary solo'
                : status === 'LIMITED'
                  ? 'Tracking paused · hold steady over a lit, textured floor'
                  : 'Tracking paused · slowly return to the last tracked area'
            return
          }
          limitedSince = 0
          if (
            !axis &&
            mode === 'drone' &&
            sceneReady &&
            !document.hidden &&
            !paused() &&
            performance.now() > scanAt
          ) {
            const now = performance.now()
            trackingSince ||= now
            scanAt = now + 150
            const sample = xr.XrController.hitTest(0.5, 0.5, ['FEATURE_POINT'])[0]
            if (sample) {
              const { camera } = xr.Threejs.xrScene()
              if (prior.distanceToSquared(sample.position) > 0.09) scan.reset()
              prior.copy(sample.position)
              if (scan.accept(now, camera.position.y - prior.y, 1)) mark.click()
            } else scan.reset()
            if (!axis && now - trackingSince > 1400) {
              const { camera } = xr.Threejs.xrScene()
              axis = new THREE.Vector3(1, 0, 0).applyQuaternion(aimRotation).setY(0).normalize()
              a = camera.position
                .clone()
                .add(new THREE.Vector3(axis.z, -0.58, -axis.x).multiplyScalar(2.5))
              mark.textContent = 'Reset'
            }
          }
          if (paused() || !axis || !a || !sceneReady || document.hidden || closed) return
          const { camera, scene } = xr.Threejs.xrScene()
          if (mode === 'cube') {
            cube.position.copy(a).addScaledVector(axis, step() * 0.1)
            cube.position.y += 0.06
            hint.textContent =
              step() * 10 +
              ' cm · ' +
              camera.position.distanceTo(cube.position).toFixed(2) +
              ' m · No depth'
            return
          }
          const now = performance.now(),
            dt = Math.min(0.1, (now - last) / 1000)
          last = now
          const warning = gear?.unsafe(camera.position, now)
          if (warning) {
            obj.visible = weapon.visible = false
            release()
            gear?.hide()
            hint.textContent = warning
            return
          }
          // Sparse visual features are only evidence of cover where observed.
          if (now - lastSample > 85) {
            lastSample = now
            surfaces.trim(now)
            const k = Math.floor(sampleIndex++ / 2) % 9
            const sample = xr.XrController.hitTest(
              0.5 + ((k % 3) - 1) * 0.18,
              0.5 + (Math.floor(k / 3) - 1) * 0.16,
              ['FEATURE_POINT'],
            )[0]
            if (
              sample &&
              sample.position.y > a.y + 0.18 &&
              camera.position.distanceTo(sample.position) > 0.3
            )
              surfaces.observe(sample.position, now)
          }
          const active = fleet.get(waves.kind) ?? makeDrone(waves.kind)
          if (active !== drone) {
            obj.visible = false
            drone = active
            obj = active.g
            fleet.set(waves.kind, active)
            scene.add(obj)
          }
          const enemy = waves.enemy
          const activeBody = patrol.update(
            obj,
            dt,
            a,
            axis,
            camera.position,
            enemy.radius,
            enemy.drift * waves.rules.tempo,
            waves.health > 0,
            surfaces,
            now,
            camera.getWorldDirection(dir),
          )
          const distance = camera.position.distanceTo(obj.position)
          camera.updateMatrixWorld()
          for (const r of drone.rotors) r.rotation.y += dt * 28
          const screen = dir.copy(obj.position).project(camera)
          const visible = Math.abs(screen.x) < 1 && Math.abs(screen.y) < 1 && Math.abs(screen.z) < 1
          obj.visible =
            waves.hp > 0 &&
            activeBody &&
            visible &&
            exposure(camera.position, obj.position, enemy.radius, (p) =>
              surfaces.blocked(camera.position, p, now),
            ) >= 0.3
          const spottedYou = obj.visible && !surfaces.blocked(camera.position, obj.position, now)
          wallMask?.update(surfaces)
          rotors(
            waves.hp && waves.health ? (obj.visible ? 0.25 : 0.09) / Math.max(1, distance) : 0,
            (screen.z > 1 ? -1 : 1) * (angle ? -quarterTurn() * screen.y : screen.x),
          )
          const hp = waves.hp,
            charge = waves.attack
          projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
          if (angle) projection.premultiply(toHud.makeRotationZ(angle))
          gear?.update(
            waves,
            dt,
            a,
            axis,
            camera.position,
            camera.getWorldDirection(dir),
            projection,
            obj.position,
            held || firing,
            (p) => surfaces.blocked(camera.position, p, now),
          )
          gear?.tick(waves, dt, spottedYou, obj.position, camera.position)
          get('meters').hidden = false
          if (hp > waves.hp) {
            sfx.zap(0)
            hurt()
          }
          if (charge > enemy.charge && waves.attack <= enemy.charge) sfx.charge(0)
          const hit =
            held || firing
              ? gear?.fire(
                  waves,
                  weapon,
                  gun.muzzle,
                  camera.position,
                  dir,
                  aimRotation,
                  obj.position,
                  obj.visible,
                  zoom,
                  kick,
                )
              : null
          if (hit != null) {
            reportShot(gun.model, true)
            kick = Math.min(kick * 0.78 + gun.kick, 3) * (gun.device.visible ? 0.8 : 1)
            elapsed = 0
            if (hit) {
              patrol.impact(camera.position, dir, enemy.radius)
              sfx.hit()
              if (!waves.health) {
                sfx.boom(0)
              }
            }
            if (!waves.ammo && waves.load()) sfx.reloadOut()
          }
          meters(waves.hp, waves.ammo, gun.mag, waves.reload)
          firing = false
          weapon.visible = waves.hp > 0
          rig.ammo = waves.ammo
          const fraction = waves.reload ? 1 - waves.reload / reloadSeconds(gun) : 0
          const lift = Math.sin(fraction * Math.PI) * (gun.model === 'haymaker' ? 0.21 : 1)
          zoom = THREE.MathUtils.clamp(
            zoom +
              ((ads && !waves.reload ? 1 : -1) * dt * 1000) /
                (gun.ads + (gun.device.visible ? 35 : 0)),
            0,
            1,
          )
          weapon.position.set(
            (1 - zoom) * 0.105,
            THREE.MathUtils.lerp(-0.11, -gun.sight * 0.78, zoom) + lift * 0.121,
            -0.33 + 0.019 * kick - lift * 0.107,
          )
          weapon.rotation.set(
            kick * 0.075 * (1 - zoom * 0.52) + 0.15 * lift,
            0.16 * (1 - zoom) + 0.48 * lift,
            -0.06 * (1 - zoom) - 1.12 * lift,
          )
          flare(gun.muzzle, elapsed, zoom, window.homefrag.game.calm)
          articulate(rig, elapsed, fraction)
          handPose(weapon, document.body.classList.contains('mirror'))
          gear?.pose(weapon, aimRotation, dt, zoom)
          elapsed += dt
          kick *= Math.exp(-gun.recovery * dt)
          hint.textContent = waves.hp
            ? 'Wave ' + waves.wave + (waves.reload ? ' · Reloading' : '')
            : 'Run over · ' + waves.score + ' pts'
        },
        onException: () => quit('Tracking unavailable. Try stationary solo.'),
      },
    ])
    await xr.run({ canvas })
  } catch {
    quit('Camera tracking unavailable. Try stationary solo.')
  }
}

if (
  /iPhone|iPad|iPod/.test(navigator.userAgent) &&
  !(navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData
) {
  const preload = () => {
    for (const file of ['xr.js', 'xr-slam.js']) {
      void fetch('/v1/xr/' + file, { priority: 'low' })
        .then((r) => r.arrayBuffer())
        .catch(() => {})
    }
  }
  if (window.requestIdleCallback) window.requestIdleCallback(preload)
  else setTimeout(preload, 2500)
}
