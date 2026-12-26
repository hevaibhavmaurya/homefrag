import * as THREE from 'three'
import { makeDrone } from './models.ts'
import { sfx } from './audio.ts'
type Pipeline = { pipelineModule(): object }
interface Engine {
  GlTextureRenderer: Pipeline
  Threejs: Pipeline & { xrScene(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera } }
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
    tag.src = '/xr/xr.js'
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
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:4'
  overlay.style.zIndex = '5'
  overlay.hidden = false
  overlay.before(canvas)
  get('reloadAR').hidden = true
  hint.textContent = 'Starting camera…'
  mark.textContent = 'Mark A'
  shift.textContent = mode === 'cube' ? 'Move' : 'Fire'
  let engine: Engine | undefined,
    closed = false
  const orientation = matchMedia('(orientation: portrait)')
  const rotate = () => {
    if (orientation.matches) quit()
  }
  orientation.addEventListener('change', rotate)
  const quit = (reason = '') => {
    if (closed) return
    closed = true
    orientation.removeEventListener('change', rotate)
    try {
      engine?.stop()
      engine?.clearCameraPipelineModules()
    } finally {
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
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshNormalMaterial())
    const drone = makeDrone('gnat')
    const obj = mode === 'cube' ? cube : drone.g
    const dir = new THREE.Vector3(),
      ray = new THREE.Ray()
    let a: THREE.Vector3 | undefined,
      axis: THREE.Vector3 | undefined,
      sceneReady = false,
      points = 0
    obj.visible = false
    mark.onclick = () => {
      if (!sceneReady) return
      if (axis) {
        axis = a = undefined
        obj.visible = false
        mark.textContent = 'Mark A'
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
        axis = new THREE.Vector3(1, 0, 0)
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
    shift.onclick = () => {
      if (mode === 'cube') {
        move()
        return
      }
      if (!obj.visible) return
      sfx.sidekick()
      const { camera } = xr.Threejs.xrScene()
      ray.set(camera.position, camera.getWorldDirection(dir))
      if (ray.distanceToPoint(obj.position) < 0.21) {
        points += 100
        sfx.hit()
      }
    }
    xr.XrController.configure({ scale: 'absolute', disableWorldTracking: false })
    xr.addCameraPipelineModules([
      xr.GlTextureRenderer.pipelineModule(),
      xr.Threejs.pipelineModule(),
      xr.XrController.pipelineModule(),
      {
        name: 'homefrag-room',
        onStart: () => {
          const { scene } = xr.Threejs.xrScene()
          scene.add(obj, new THREE.HemisphereLight(0xffffff, 0xc7e0ed, 2))
          sceneReady = true
          hint.textContent = 'Aim at a textured surface and mark A'
        },
        onUpdate: () => {
          if (!axis || !a || !sceneReady) return
          const { camera } = xr.Threejs.xrScene()
          obj.position.copy(a).addScaledVector(axis, mode === 'cube' ? step() * 0.1 : 0)
          obj.position.y += mode === 'cube' ? 0.06 : 0.32
          for (const rotor of drone.rotors) rotor.rotation.y += 0.38
          hint.textContent =
            (mode === 'cube' ? step() * 10 + ' cm' : points + ' pts') +
            ' · ' +
            camera.position.distanceTo(obj.position).toFixed(2) +
            ' m · No depth'
        },
        onException: () => quit('Tracking unavailable. Try stationary solo.'),
      },
    ])
    await xr.run({ canvas })
  } catch {
    quit('Camera tracking unavailable. Try stationary solo.')
  }
}
