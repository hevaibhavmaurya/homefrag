import pistol from './media/sounds/pistol.mp3'
import rifle from './media/sounds/rifle.mp3'
import pump from './media/sounds/pump.mp3'
import long from './media/sounds/long.mp3'
import release from './media/sounds/release.mp3'
import insert from './media/sounds/insert.mp3'
import rack from './media/sounds/rack.mp3'
import rotor from './media/sounds/rotor.mp3'
import blast from './media/sounds/blast.mp3'
const files = { blast, pistol, rifle, pump, long, release, insert, rack, rotor }
type Clip = keyof typeof files
const bank = new Map<Clip, AudioBuffer>()
let motor: GainNode | undefined, direction: StereoPannerNode | undefined
let currentLevel = 0
export function rotors(level: number, pan: number) {
  if (!ctx || !bank.has('rotor')) return
  if (!motor) {
    if (!level) return
    motor = ctx.createGain()
    motor.gain.value = 0
    direction = ctx.createStereoPanner()
    direction.connect(out)
    motor.connect(direction)
    const loop = ctx.createBufferSource()
    loop.buffer = bank.get('rotor')!
    loop.loop = true
    loop.connect(motor)
    loop.start()
  }
  if (Math.abs(currentLevel - level) > 0.003 || (!level && currentLevel)) {
    currentLevel = level
    motor.gain.setTargetAtTime(level, ctx.currentTime, 0.065)
  }
  if (direction && level)
    direction.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime, 0.05)
}
function sample(key: Clip, speed = 1, volume = 0.78, delay = 0, pan = 0) {
  const file = bank.get(key)
  if (!ctx || !file) return false
  const src = ctx.createBufferSource(),
    gain = ctx.createGain()
  src.buffer = file
  src.playbackRate.value = speed * (0.98 + Math.random() * 0.04)
  gain.gain.value = volume
  src.connect(gain)
  if (pan) {
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = Math.max(-1, Math.min(1, pan))
    gain.connect(stereo).connect(out)
  } else gain.connect(out)
  src.start(ctx.currentTime + delay)
  return true
}
// Keep the mechanical action, muzzle transient and reflections independent.
// Values shape the existing licensed clips for small phone speakers.
const reports = {
  sidekick: {
    clip: 'pistol',
    pitch: 1,
    level: 0.74,
    body: 225,
    tail: 0.105,
    snap: 5300,
    cycle: 0.064,
  },
  chatter: {
    clip: 'pistol',
    pitch: 1.17,
    level: 0.51,
    body: 202,
    tail: 0.077,
    snap: 3950,
    cycle: 0.051,
  },
  rifle: {
    clip: 'rifle',
    pitch: 0.88,
    level: 0.74,
    body: 137,
    tail: 0.19,
    snap: 3160,
    cycle: 0.082,
  },
  carbine: {
    clip: 'rifle',
    pitch: 1.08,
    level: 0.62,
    body: 179,
    tail: 0.127,
    snap: 6700,
    cycle: 0.062,
  },
  haymaker: {
    clip: 'pump',
    pitch: 0.97,
    level: 0.86,
    body: 111,
    tail: 0.31,
    snap: 2580,
    cycle: 0.15,
  },
  scope: { clip: 'long', pitch: 0.95, level: 0.83, body: 124, tail: 0.38, snap: 5900, cycle: 0.22 },
} as const
export function reportShot(model: keyof typeof reports, physical = false) {
  if (!ctx || muted) return
  const { clip, pitch, level, body, tail, snap, cycle } = reports[model]
  const loaded = sample(clip, pitch, level)
  const drift = 0.97 + Math.random() * 0.06
  tone('sine', body * drift, Math.max(38, body * 0.31), tail, 0.32 * level)
  noise(snap * drift, 0.7, 0.045, loaded ? 0.22 : 0.85, { to: body * 4 })
  noise(1550, 0.65, tail, loaded ? 0.14 : 0.62, { at: 0.008, to: 185 })
  // Stagger the short room returns and the softer far reflection.
  noise(snap * 0.49, 0.64, tail * 0.7, 0.106 * level, {
    at: physical ? 0.023 : 0.042,
    to: 490,
    pan: 0.54,
  })
  noise(1100, 0.65, tail + 0.09, 0.087 * level, {
    at: physical ? 0.056 : 0.091,
    to: 260,
    pan: -0.61,
  })
  if (model === 'scope' || model === 'haymaker') {
    const bolt = model === 'scope'
    sample('rack', bolt ? 0.68 : 0.94, 0.34, cycle)
    noise(2650, 2, 0.085, 0.18, { at: bolt ? 0.75 : 0.445, type: 'bandpass', to: 1050, pan: 0.25 })
    tone('triangle', 610, 145, 0.057, 0.073, { at: bolt ? 0.78 : 0.47 })
  } else {
    noise(model === 'rifle' ? 1450 : 3300, 2, 0.038, 0.14, {
      at: cycle,
      type: 'bandpass',
      pan: 0.24,
    })
    tone('triangle', body * 3, body, 0.036, 0.052, { at: cycle })
  }
  if (!physical) {
    // Spent casing taps a hard surface, then settles.
    const landing = (model === 'scope' || model === 'haymaker' ? 0.69 : 0.39) + Math.random() * 0.09
    tone('sine', 3820, 3680, 0.045, 0.018, { at: landing, pan: 0.74 })
    tone('sine', 2950, 2870, 0.035, 0.009, { at: landing + 0.082, pan: 0.83 })
  }
}
let ctx: AudioContext,
  out: GainNode,
  noiseBuf: AudioBuffer,
  muted = false

export function initAudio() {
  if (!ctx) {
    const AC = window.AudioContext
    if (!AC) return
    ctx = new AC()
    for (const key of Object.keys(files) as Clip[]) {
      void fetch(files[key])
        .then((r) => r.arrayBuffer())
        .then((buf) => ctx.decodeAudioData(buf))
        .then((clip) => bank.set(key, clip))
        .catch(() => {})
    }
    const comp = ctx.createDynamicsCompressor()
    out = ctx.createGain()
    out.gain.value = muted ? 0 : 0.55
    out.connect(comp)
    comp.connect(ctx.destination)
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  ctx.resume?.().catch(() => {})
}
export function setMuted(m: boolean) {
  muted = m
  if (out) out.gain.value = m ? 0 : 0.55
}

function dest(pan: number) {
  if (!pan || !ctx.createStereoPanner) return out
  const p = ctx.createStereoPanner()
  p.pan.value = Math.max(-1, Math.min(1, pan))
  p.connect(out)
  return p
}
function tone(
  type: OscillatorType,
  f0: number,
  f1: number,
  dur: number,
  vol: number,
  { at = 0, pan = 0 } = {},
) {
  if (!ctx) return
  const t = ctx.currentTime + at,
    o = ctx.createOscillator(),
    g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
  o.connect(g)
  g.connect(dest(pan))
  o.start(t)
  o.stop(t + dur + 0.02)
}
function noise(
  freq: number,
  q: number,
  dur: number,
  vol: number,
  { at = 0, pan = 0, type = 'lowpass' as BiquadFilterType, to = freq } = {},
) {
  if (!ctx) return
  const t = ctx.currentTime + at,
    s = ctx.createBufferSource(),
    f = ctx.createBiquadFilter(),
    g = ctx.createGain()
  s.buffer = noiseBuf
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(freq, t)
  f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur)
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
  s.connect(f)
  f.connect(g)
  g.connect(dest(pan))
  s.start(t, Math.random() * 0.4)
  s.stop(t + dur + 0.02)
}

export const sfx = {
  rack() {
    sample('rack', 1, 0.5)
  },
  sidekick() {
    if (sample('pistol')) return
    noise(5200, 0.7, 0.13, 0.7, { to: 500 })
    tone('square', 420, 70, 0.1, 0.22)
  },
  chatter() {
    if (sample('rifle')) return
    noise(6500, 0.7, 0.07, 0.42, { to: 900 })
    tone('square', 520, 130, 0.055, 0.14)
  },
  haymaker() {
    if (sample('pump')) return
    noise(3200, 0.6, 0.34, 1.0, { to: 160 })
    tone('sine', 150, 38, 0.28, 0.7)
  },
  pickup() {
    tone('sine', 640, 730, 0.105, 0.2)
    tone('sine', 1050, 1120, 0.14, 0.14, { at: 0.075 })
  },
  brass(pan: number) {
    tone('sine', 3650, 3500, 0.09, 0.052, { pan })
    noise(4700, 5, 0.056, 0.13, { pan, type: 'bandpass' })
  },
  hiss() {
    noise(3800, 0.65, 0.55, 0.2, { to: 850 })
    noise(2400, 0.9, 0.55, 0.1, { at: 0.32, to: 600 })
  },
  pin() {
    noise(4300, 4, 0.1, 0.28, { type: 'bandpass' })
    tone('sine', 2700, 2100, 0.12, 0.08, { at: 0.045 })
  },
  flyby(pan: number, distance: number) {
    const volume = 0.22 / (1 + distance * 0.22)
    noise(550, 0.8, 0.35, volume, { pan, to: 2700 })
    noise(2100, 1, 0.2, volume * 0.52, { pan: -pan * 0.3, at: 0.23, to: 520 })
  },
  toss() {
    noise(650, 0.65, 0.28, 0.38, { to: 2200 })
    noise(2400, 3, 0.09, 0.13, { at: 0.09, to: 700 })
  },
  bounce(pan: number) {
    tone('triangle', 275, 95, 0.098, 0.26, { pan })
    noise(1700, 2, 0.08, 0.26, { pan, to: 330 })
    tone('sine', 1800, 1700, 0.078, 0.045, { pan, at: 0.012 })
  },
  empty() {
    tone('triangle', 620, 156, 0.056, 0.22)
    noise(3000, 4, 0.03, 0.25, { type: 'bandpass' })
  },
  reloadOut() {
    if (sample('release')) return
    noise(1800, 3, 0.06, 0.4, { type: 'bandpass' })
    tone('triangle', 240, 150, 0.06, 0.2)
  },
  reloadIn() {
    if (sample('insert')) return
    noise(2600, 3, 0.05, 0.5, { type: 'bandpass' })
    tone('triangle', 320, 520, 0.06, 0.25, { at: 0.04 })
  },
  hit() {
    tone('triangle', 1500, 900, 0.05, 0.22)
  },
  crit() {
    tone('triangle', 2100, 1500, 0.08, 0.28)
  },
  clank(pan: number) {
    noise(3800, 9, 0.09, 0.4, { type: 'bandpass', pan })
    tone('square', 900, 700, 0.05, 0.08, { pan })
  },
  charge(pan: number) {
    tone('sawtooth', 180, 900, 0.65, 0.08, { pan })
  },
  bolt(pan: number) {
    tone('sawtooth', 900, 160, 0.22, 0.16, { pan })
  },
  zap(pan: number) {
    tone('square', 1700, 300, 0.09, 0.14, { pan })
  },
  boom(pan: number) {
    if (sample('blast', 1.08, 0.87, 0, pan)) return
    noise(1600, 0.5, 0.5, 0.8, { to: 70, pan })
    tone('sine', 120, 32, 0.4, 0.5, { pan })
  },
  bigBoom() {
    if (sample('blast', 0.77, 0.92)) {
      sample('blast', 1.16, 0.41, 0.18, -0.36)
      tone('sine', 92, 27, 0.69, 0.24)
      return
    }
    for (let i = 0; i < 5; i++) {
      noise(1500, 0.5, 0.7, 0.8, { to: 60, at: i * 0.14 })
      tone('sine', 110, 28, 0.6, 0.6, { at: i * 0.14 })
    }
  },
  hurt() {
    noise(700, 1, 0.25, 0.8, { to: 120 })
    tone('sawtooth', 160, 60, 0.25, 0.3)
  },
  heal() {
    ;[520, 660, 880].forEach((f, i) => tone('triangle', f, f, 0.16, 0.22, { at: i * 0.07 }))
  },
  wave() {
    ;[330, 440, 660].forEach((f, i) => tone('square', f, f, 0.14, 0.1, { at: i * 0.1 }))
  },
  alarm() {
    for (let i = 0; i < 4; i++) tone('sawtooth', 300, 190, 0.36, 0.16, { at: i * 0.42 })
  },
  over() {
    ;[440, 330, 247, 165].forEach((f, i) =>
      tone('triangle', f, f * 0.97, 0.35, 0.25, { at: i * 0.2 }),
    )
  },
}

// Schedule just one beat ahead, so closing the lobby leaves no looping sources.
let beat = 0,
  timer = 0
export function lobbyMusic(play: boolean) {
  clearInterval(timer)
  if (!play || !ctx) return
  const step = () => {
    if (muted || document.hidden || ctx.state !== 'running') return
    const root = [73.42, 58.27, 87.31, 65.41][Math.floor(beat / 8) % 4]
    if (beat % 4 === 0) {
      tone('sine', root, root, 0.92, 0.082)
      tone('triangle', root * 2, root * 2, 0.68, 0.022)
    }
    if (beat % 2 === 0) tone('sine', 112, 43, 0.128, 0.09)
    if (beat % 4 === 2) noise(2900, 0.6, 0.06, 0.024, { type: 'highpass' })
    const note = root * [4, 6, 8, 9, 6, 4, 8, 6][beat % 8]
    tone('sine', note, note, 0.28, 0.024, { pan: beat % 2 ? 0.35 : -0.35 })
    beat++
  }
  step()
  timer = window.setInterval(step, 354)
}
export function uiTap() {
  if (muted) return
  initAudio()
  tone('sine', 820, 480, 0.054, 0.09)
  noise(3800, 1, 0.035, 0.06)
}
export function detonate(kind: 'smoke' | 'frag', distance: number) {
  const gain = 1 / (1 + 0.36 * distance)
  if (kind === 'frag') {
    sample('blast', 0.86, gain)
    tone('sine', 140, 39, 0.48, 0.54 * gain)
    noise(1800, 0.8, 0.44, 0.45 * gain, { to: 110 })
    sample('blast', 1.12, gain * 0.19, 0.155, -0.48)
  } else {
    noise(2200, 0.6, 0.88, 0.24 * gain, { type: 'bandpass', to: 790 })
    noise(1300, 0.68, 0.9, 0.16 * gain, { at: 0.63 })
    tone('triangle', 260, 94, 0.095, 0.12 * gain)
  }
}

export function distantShot(model: keyof typeof reports) {
  if (muted || !ctx) return
  const { clip, pitch, level } = reports[model]
  sample(clip, pitch * 0.94, level * 0.36)
  noise(990, 0.72, 0.16, 0.09, { to: 170 })
}
