export async function capabilities() {
  const xr = !!(await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false))
  return {
    xr,
    secure: isSecureContext,
    video: !!navigator.mediaDevices?.getUserMedia,
    motion: 'DeviceOrientationEvent' in window,
    offline: 'serviceWorker' in navigator,
  }
}
export class FrameMonitor {
  seconds = 0
  frames = 0
  slow = 0
  baseline = 0
  recent = 0
  private elapsed = 0
  private sample = 0
  reset() {
    this.seconds =
      this.frames =
      this.slow =
      this.baseline =
      this.recent =
      this.elapsed =
      this.sample =
        0
  }
  record(dt: number) {
    if (dt <= 0 || dt > 1) return
    this.frames++
    this.sample++
    this.seconds += dt
    this.elapsed += dt
    if (dt > 1 / 30) this.slow++
    if (this.elapsed >= 2) {
      this.recent = this.sample / this.elapsed
      if (!this.baseline) this.baseline = this.recent
      this.sample = this.elapsed = 0
    }
  }
  summary() {
    return this.frames
      ? Math.floor(this.seconds / 60) +
          'm ' +
          Math.floor(this.seconds % 60) +
          's played · ' +
          Math.round(this.frames / this.seconds) +
          ' FPS avg · ' +
          Math.round(this.recent) +
          ' recent · ' +
          Math.round((this.slow * 100) / this.frames) +
          '% over 33 ms'
      : 'Start solo to measure frame time'
  }
}
