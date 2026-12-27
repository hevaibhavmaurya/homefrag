// Camera, motion sensor, screen lock and vibration, with fallbacks for each.
import { Quaternion, Euler, Vector3, MathUtils } from 'three'

// Convert the device frame to the rear-facing camera before screen rotation.
const cameraBasis = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)
const VIEW = new Vector3(0, 0, 1)
const screenTurn = () =>
  (screen.orientation?.angle ?? window.orientation ?? 0) +
  Number(globalThis.document?.body.dataset.turn || 0) * 90
const rad = MathUtils.degToRad
type PermissionAPI = { requestPermission?: () => Promise<string> }

export class Aim {
  q = new Quaternion()
  raw = new Quaternion()
  centre = new Quaternion()
  seen = false
  first = true
  moved = false
  e = new Euler()
  t = new Quaternion()
  f = new Vector3()
  source: 'orientation' | 'rate' | null = null
  status = 'Idle'
  lastCheck = 'Motion not tested yet'
  private sampledAt = 0
  get stale() {
    return this.seen && performance.now() - this.sampledAt > 1800
  }
  private last = 0

  private epoch = 0
  private readyAt = 0
  private integrated = new Quaternion()

  private angle = 0
  private sample(source: 'orientation' | 'rate') {
    this.sampledAt = performance.now()
    const angle = screenTurn()
    this.raw.multiply(this.t.setFromAxisAngle(VIEW, -rad(angle)))
    const reset = !this.source || angle !== this.angle
    this.angle = angle

    this.seen = true
    this.source = source
    this.status = source === 'orientation' ? 'Gyro on' : 'Gyro rate'
    if (reset) this.recentre()
    else if (!this.moved && this.centre.angleTo(this.t.copy(this.raw).invert()) > rad(1.5))
      this.moved = true
  }
  onEvent = (ev: DeviceOrientationEvent) => {
    if (this.source === 'rate' && this.moved) return
    if (!Number.isFinite(ev.alpha) || !Number.isFinite(ev.beta)) return
    this.e.set(rad(ev.beta!), rad(ev.alpha!), -rad(ev.gamma ?? 0), 'YXZ')
    this.raw.setFromEuler(this.e).multiply(cameraBasis)
    this.sample('orientation')
  }
  // Some browsers report angular velocity without a usable orientation.
  private onRate = (ev: DeviceMotionEvent) => {
    const rate = ev.rotationRate
    if (this.source === 'orientation' || !rate || performance.now() < this.readyAt) return
    if (
      ![rate.alpha, rate.beta, rate.gamma].some((v) => Number.isFinite(v) && v !== 0) &&
      this.source !== 'rate'
    )
      return
    const dt = this.last ? MathUtils.clamp((ev.timeStamp - this.last) / 1000, 0, 0.08) : 0
    this.last = ev.timeStamp
    const step = (v: number | null) => (Number.isFinite(v) ? rad(v!) * dt : 0)
    this.e.set(step(rate.beta), step(rate.gamma), step(rate.alpha), 'XYZ')
    this.integrated.multiply(this.t.setFromEuler(this.e)).normalize()
    this.raw.copy(this.integrated)
    this.sample('rate')
  }
  stop() {
    this.epoch++
    window.removeEventListener('deviceorientation', this.onEvent)
    window.removeEventListener('devicemotion', this.onRate)
    this.integrated.identity()
    this.raw.identity()
    this.last = 0
    this.source = null
    this.moved = false
    this.seen = false
    this.status = 'Idle'
  }
  async start() {
    this.stop()
    const id = this.epoch
    const D = window.DeviceOrientationEvent as PermissionAPI | undefined
    const M = window.DeviceMotionEvent as PermissionAPI | undefined
    if (!window.isSecureContext) {
      this.status = 'Needs HTTPS'
      return false
    }
    if (!D && !M) {
      this.status = 'Unavailable'
      return false
    }
    this.status = 'Checking'
    try {
      const api = D?.requestPermission ? D : M
      if (api?.requestPermission && (await api.requestPermission()) !== 'granted') {
        if (id === this.epoch) this.status = 'Blocked'
        return false
      }
    } catch (error) {
      if (id === this.epoch)
        this.status = 'Permission error · ' + (error instanceof Error ? error.name : 'Unknown')
      return false
    }
    if (id !== this.epoch) return false
    this.readyAt = performance.now() + 350
    window.addEventListener('deviceorientation', this.onEvent)
    window.addEventListener('devicemotion', this.onRate)
    for (let i = 0; i < 12 && !this.seen && id === this.epoch; i++)
      await new Promise((ok) => setTimeout(ok, 100))
    if (id !== this.epoch) return false
    if (!this.seen) this.status = 'No signal'
    return this.seen
  }
  recentre() {
    this.first = true
    this.centre.copy(this.raw).invert()
  }
  update(dt: number, target: Quaternion) {
    this.q.identity()
    if (this.seen) {
      this.q.multiply(this.centre).multiply(this.raw)
      if (this.first) {
        target.copy(this.q)
        this.first = false
      } else target.slerp(this.q, 1 - Math.exp(-dt * 68))
    } else target.copy(this.q)
  }
}

export async function startCamera(video: HTMLVideoElement) {
  if (!navigator.mediaDevices?.getUserMedia) return false
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
    })
    video.srcObject = stream
    await video.play()
    return true
  } catch (err) {
    stopCamera(video)
    console.info('Camera not available:', err instanceof Error ? err.name : 'Denied')
    return false
  }
}
export function stopCamera(video: HTMLVideoElement) {
  ;(video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop())
  video.srcObject = null
}

let lock: WakeLockSentinel | null
export async function keepAwake(on: boolean) {
  try {
    if (on) lock = await navigator.wakeLock?.request('screen')
    else {
      await lock?.release()
      lock = null
    }
  } catch {
    /* not supported */
  }
}
export const buzz = (p: number | number[]) => {
  try {
    if (!save.read().quietHaptics) navigator.vibrate?.(p)
  } catch {
    /* not supported */
  }
}

const KEY = 'homefrag.v1'
type Preferences = {
  xp?: number
  owned?: number[]
  spent?: number
  chosen?: number
  kits?: Record<number, { brake: boolean; paint: number; single?: boolean }>
  record?: { score: number; wave: number; hits: number; shots: number }[]

  best?: number
  bestWave?: number
  leftHand?: boolean
  lift?: number
  flick?: boolean
  muted?: boolean
  quality?: number
  reduced?: boolean
  hideReticle?: boolean
  quietHaptics?: boolean
}
export const save = {
  read(): Preferences {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '{}') || {}
    } catch {
      return {}
    }
  },
  write(o: Preferences) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...this.read(), ...o }))
    } catch {
      /* private mode */
    }
  },
}

// Match a centred object-fit:cover crop. The stream does not expose intrinsics.
export function cameraFov(streamAspect: number, viewportAspect: number, horizontal = 70) {
  return MathUtils.radToDeg(
    2 * Math.atan(Math.tan(rad(horizontal) / 2) / Math.max(streamAspect, viewportAspect)),
  )
}
