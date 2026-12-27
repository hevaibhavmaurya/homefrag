import { difference, type Outfit } from '../../../packages/tracking/outfit.ts'
import * as T from 'three'
import { identify } from '../../../packages/tracking/identity.ts'
import type { Zone } from '../../../packages/sim/duel.ts'
type Camera = { width: number; height: number }
export function cameraFor(view: XRView) {
  return (view as XRView & { camera?: Camera }).camera
}
export type Detection = { name: string; x: number; y: number; width: number; height: number }
export class Vision {
  worker: Worker
  result?: (objects: Detection[]) => void
  status = 'Loading vision'
  ready = false
  private profiles = new Map<number, { look: Outfit; at: number }>()
  pending = new Map<
    number,
    (poses: Parameters<typeof identify>[0], outfits: (Outfit | null)[]) => void
  >()
  last = -1000

  private target = new T.WebGLRenderTarget(256, 256)
  private scene = new T.Scene()
  private cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  private quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({ depthTest: false }),
  )
  constructor(objects = false) {
    this.worker = objects
      ? new Worker(new URL('./furniture.worker.ts', import.meta.url), { type: 'module' })
      : new Worker(new URL('./pose.worker.ts', import.meta.url), { type: 'module' })
    this.quad.scale.y = -1
    this.quad.material.side = T.DoubleSide
    this.quad.position.z = -1
    this.scene.add(this.quad)
    this.worker.onerror = () => {
      this.status = 'Vision unavailable'
      this.ready = false
    }
    this.worker.onmessage = (e) => {
      if (e.data.objects) {
        this.result?.(e.data.objects)
        this.result = undefined
        return
      }
      if (typeof e.data.at === 'number') {
        const done = this.pending.get(e.data.at)
        this.pending.delete(e.data.at)
        done?.(e.data.poses, e.data.outfits)
        return
      }
      this.ready = !!e.data.ready
      this.status = this.ready ? 'Vision ready' : 'Install vision assets'
    }
  }
  sample(
    renderer: T.WebGLRenderer,
    view: XRView,
    now: number,
    phone: T.Vector3,
    dist: number,
    seat: number,
    onShot?: (zone: Zone) => void,
  ) {
    const camera = cameraFor(view)
    if (
      !this.ready ||
      !camera ||
      this.pending.size >= 2 ||
      (!onShot && (this.pending.size > 0 || now - this.last < 250))
    )
      return false
    const frame = this.read(renderer, camera, now)
    if (!frame) return false
    const { pixels, w, h } = frame
    const width = (2 * dist) / view.projectionMatrix[0],
      height = (2 * dist) / view.projectionMatrix[5]
    const expected = { x: 0.5 + 0.5 * phone.x, y: 0.5 - 0.5 * phone.y }
    this.pending.set(now, (poses, outfits) => {
      const zone = identify(poses, expected, width, height)
      const index =
        zone === 'miss'
          ? -1
          : poses.findIndex((p) => identify([p], expected, width, height) === zone)
      const sample = outfits[index]
      const previous = this.profiles.get(seat)
      const paired = !!(
        sample &&
        previous &&
        now > previous.at &&
        now - previous.at < 4000 &&
        difference(previous.look, sample) < 48
      )
      if (
        sample &&
        (!previous || now > previous.at) &&
        (paired || !previous || now - previous.at >= 4000)
      )
        this.profiles.set(seat, { look: sample, at: now })
      this.status = paired ? 'On target' : 'Centre opponent to scan'
      onShot?.(paired ? zone : 'miss')
    })
    this.worker.postMessage({ pixels, w, h, at: now }, [pixels.buffer])
    return true
  }
  detect(
    renderer: T.WebGLRenderer,
    view: XRView,
    now: number,
    done: (objects: Detection[]) => void,
  ) {
    const camera = cameraFor(view)
    if (!this.ready || !camera || this.result || now - this.last < 480) return
    try {
      const frame = this.read(renderer, camera, now)
      if (!frame) return
      this.result = done
      this.worker.postMessage({ ...frame, at: now }, [frame.pixels.buffer])
    } catch {
      this.ready = false
    }
  }
  private read(renderer: T.WebGLRenderer, camera: Camera, now: number) {
    const texture = renderer.xr.getCameraTexture(
      camera as unknown as Parameters<typeof renderer.xr.getCameraTexture>[0],
    )
    if (!texture) return

    this.last = now
    const w = Math.round((320 * camera.width) / Math.max(camera.width, camera.height)),
      h = Math.round((320 * camera.height) / Math.max(camera.width, camera.height))
    this.target.setSize(w, h)
    const pixels = new Uint8ClampedArray(w * h * 4),
      previous = renderer.getRenderTarget()
    try {
      renderer.xr.enabled = false
      this.quad.material.map = texture
      renderer.setRenderTarget(this.target)
      renderer.render(this.scene, this.cam)
      renderer.readRenderTargetPixels(this.target, 0, 0, w, h, new Uint8Array(pixels.buffer))
    } finally {
      renderer.setRenderTarget(previous)
      renderer.xr.enabled = true
    }
    return { pixels, w, h }
  }
  dispose() {
    this.pending.clear()
    this.worker.terminate()
    this.target.dispose()
    this.quad.material.dispose()
    this.quad.geometry.dispose()
  }
}
