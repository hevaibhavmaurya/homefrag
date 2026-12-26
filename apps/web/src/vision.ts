import * as T from 'three'
import { identify } from '../../../packages/tracking/identity.ts'
import type { Zone } from '../../../packages/sim/duel.ts'
type Camera = { width: number; height: number }
export function cameraFor(view: XRView) {
  return (view as XRView & { camera?: Camera }).camera
}
export class Vision {
  worker = new Worker(new URL('./pose.worker.ts', import.meta.url), { type: 'module' })
  status = 'Loading vision'
  ready = false
  busy = false
  last = -1000
  at = -1000
  zone: Zone = 'miss'
  private target = new T.WebGLRenderTarget(256, 256)
  private scene = new T.Scene()
  private cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ depthTest: false }))
  constructor() {
    this.quad.scale.y = -1
    this.quad.position.z = -1
    this.scene.add(this.quad)
    this.worker.onerror = () => {
      this.status = 'Vision unavailable'
      this.ready = false
    }
    this.worker.onmessage = (e) => {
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
    urgent: boolean,
  ) {
    const camera = cameraFor(view)
    if (!this.ready || this.busy || !camera || now - this.last < (urgent ? 90 : 250)) return
    const texture = renderer.xr.getCameraTexture(
      camera as unknown as Parameters<typeof renderer.xr.getCameraTexture>[0],
    )
    if (!texture) return
    this.busy = true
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
    const projection = view.projectionMatrix
    const expected = { x: 0.5 + 0.5 * phone.x, y: 0.5 - 0.5 * phone.y }
    this.worker.onmessage = (e) => {
      this.busy = false
      this.at = e.data.at
      this.zone = identify(
        e.data.poses,
        expected,
        (2 * dist) / projection[0],
        (2 * dist) / projection[5],
      )
      this.status =
        e.data.poses.length + ' detected · ' + Math.round(performance.now() - this.at) + ' ms'
    }
    this.worker.postMessage({ pixels, w, h, at: now }, [pixels.buffer])
  }
  dispose() {
    this.worker.terminate()
    this.target.dispose()
    this.quad.material.dispose()
    this.quad.geometry.dispose()
  }
}
