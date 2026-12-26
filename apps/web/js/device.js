// Camera, motion sensor, screen lock and vibration, with fallbacks for each.
import { Quaternion, Euler, Vector3, MathUtils } from 'three';

const FLAT = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // phone upright means looking ahead
const UP = new Vector3(0, 1, 0), VIEW = new Vector3(0, 0, 1);

export class Aim {
  constructor() {
    this.q = new Quaternion(); this.raw = new Quaternion(); this.seen = false; this.first = true;
    this.offset = 0; this.yaw = 0; this.pitch = 0;
    this.e = new Euler(); this.t = new Quaternion(); this.f = new Vector3();
    this.onEvent = (ev) => {
      if (ev.alpha == null || ev.beta == null) return;
      this.seen = true;
      const r = MathUtils.degToRad, turn = screen.orientation?.angle ?? window.orientation ?? 0;
      this.e.set(r(ev.beta), r(ev.alpha), -r(ev.gamma), 'YXZ');
      this.raw.setFromEuler(this.e).multiply(FLAT).multiply(this.t.setFromAxisAngle(VIEW, -r(turn)));
    };
  }
  // Must be called straight from a tap: iPhones refuse to ask otherwise.
  async start() {
    const D = window.DeviceOrientationEvent;
    if (!D) return false;
    try { if (D.requestPermission && (await D.requestPermission()) === 'denied') return false; } catch { return false; }
    window.removeEventListener('deviceorientation', this.onEvent);
    window.addEventListener('deviceorientation', this.onEvent);
    for (let i = 0; i < 12 && !this.seen; i++) await new Promise((ok) => setTimeout(ok, 100));
    return this.seen;
  }
  recentre() {
    this.yaw = this.pitch = 0; this.first = true;
    this.f.set(0, 0, -1).applyQuaternion(this.raw);
    this.offset = Math.atan2(this.f.x, -this.f.z);
  }
  drag(dx, dy, zoom = 1) {
    this.yaw -= dx * 0.0042 * zoom;
    if (!this.seen) this.pitch = MathUtils.clamp(this.pitch - dy * 0.0042 * zoom, -1.2, 1.2);
  }
  update(dt, target) {
    if (this.seen) {
      this.q.setFromAxisAngle(UP, this.offset + this.yaw).multiply(this.raw);
      // light smoothing takes out hand shake without feeling laggy
      if (this.first) { target.copy(this.q); this.first = false; } else target.slerp(this.q, 1 - Math.exp(-dt * 32));
    } else target.setFromEuler(this.e.set(this.pitch, this.yaw, 0, 'YXZ'));
  }
}

export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) return false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
    video.srcObject = stream; await video.play();
    return true;
  } catch (err) { console.info('Camera not available:', err.name); return false; }
}
export function stopCamera(video) { video.srcObject?.getTracks().forEach((t) => t.stop()); video.srcObject = null; }

let lock;
export async function keepAwake(on) {
  try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch { /* not supported */ }
}
export const buzz = (p) => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };

const KEY = 'homefrag.v1';
export const save = {
  read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } },
  write(o) { try { localStorage.setItem(KEY, JSON.stringify({ ...this.read(), ...o })); } catch { /* private mode */ } },
};
