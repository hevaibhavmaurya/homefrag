// Sounds are made on the fly, so there are no audio files to download.
let ctx: AudioContext,
  out: GainNode,
  noiseBuf: AudioBuffer,
  muted = false

export function initAudio() {
  if (!ctx) {
    const AC = window.AudioContext
    if (!AC) return
    ctx = new AC()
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
  sidekick() {
    noise(5200, 0.7, 0.13, 0.7, { to: 500 })
    tone('square', 420, 70, 0.1, 0.22)
  },
  chatter() {
    noise(6500, 0.7, 0.07, 0.42, { to: 900 })
    tone('square', 520, 130, 0.055, 0.14)
  },
  haymaker() {
    noise(3200, 0.6, 0.34, 1.0, { to: 160 })
    tone('sine', 150, 38, 0.28, 0.7)
  },
  empty() {
    noise(3000, 4, 0.03, 0.25, { type: 'bandpass' })
  },
  reloadOut() {
    noise(1800, 3, 0.06, 0.4, { type: 'bandpass' })
    tone('triangle', 240, 150, 0.06, 0.2)
  },
  reloadIn() {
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
    noise(1600, 0.5, 0.5, 0.8, { to: 70, pan })
    tone('sine', 120, 32, 0.4, 0.5, { pan })
  },
  bigBoom() {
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
    ;[440, 330, 247, 165].forEach((f, i) => tone('triangle', f, f * 0.97, 0.35, 0.25, { at: i * 0.2 }))
  },
}
