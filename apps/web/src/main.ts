import { armoury } from './viewer.ts'
import { capabilities, FrameMonitor } from '../../../packages/device-check/index.ts'
const monitor = new FrameMonitor()
import './lab.tsx'
// Joins the game to the page: screens, buttons, heads-up display and the main loop.
import * as T from 'three'
import { ORDNANCE, GUNS, PLAYER } from '../../../packages/content/index.ts'
import { Game } from './game.ts'
import { Aim, startCamera, stopCamera, keepAwake, buzz, save } from './device.ts'
import { initAudio, setMuted, sfx } from './audio.ts'

declare global {
  interface Window {
    homefrag: { game: Game; aim: Aim; tick: (dt: number) => void; manual: boolean }
  }
}
function $(id: 'video'): HTMLVideoElement
function $(id: 'view'): HTMLCanvasElement
function $(id: 'height'): HTMLInputElement
function $(id: 'panel'): HTMLDialogElement
function $(id: string): HTMLElement
function $(id: string) {
  return document.getElementById(id)!
}
const body = document.body,
  video = $('video'),
  aim = new Aim()
const show = (name: string) => {
  body.dataset.screen = name
}
const v = new T.Vector3()
let toastTimer: number,
  bannerTimer: number,
  usingCamera = false

const numbers = Array.from({ length: 16 }, () => {
  const n = document.createElement('strong')
  n.className = 'damage'
  $('hud').append(n)
  return n
})
let nextNumber = 0
const game: Game = new Game($('view'), {
  damage(p, n, crit) {
    const item = numbers[nextNumber++ % numbers.length]
    v.copy(p).project(game.camera)
    item.textContent = String(Math.round(n))
    item.style.color = crit ? '#ffc61a' : '#fff3dc'
    item.style.left = 50 + v.x * 50 + '%'
    item.style.top = 50 - v.y * 50 + '%'
    item.getAnimations().forEach((a) => a.cancel())
    item.animate(
      [
        { opacity: 1, transform: 'translate(8px,-16px)' },
        { opacity: 0, transform: 'translate(8px,-66px)' },
      ],
      900,
    )
  },
  wave(n, boss) {
    if (game.range) return banner('Shooting range', 'No incoming fire · Pause to leave')
    banner(
      boss ? 'Boss incoming' : `Wave ${n}`,
      boss
        ? 'Break its three pods, then shoot the eye'
        : n === 1
          ? 'Shoot the drones. You can shoot their bolts too'
          : '',
    )
  },
  toast,
  hit(kind) {
    const x = $('cross')
    x.dataset.hit = ''
    void x.offsetWidth
    x.dataset.hit = kind
  },
  kill(c, combo) {
    if (combo > 1) {
      $('combo').textContent = `${combo} in a row`
      $('combo').classList.remove('pop')
      void $('combo').offsetWidth
      $('combo').classList.add('pop')
    }
  },
  hurt(pan) {
    const h = $('hurt')
    h.style.setProperty('--side', `${50 + pan * 50}%`)
    h.classList.remove('on')
    void h.offsetWidth
    h.classList.add('on')
  },
  upgrade(list) {
    $('upgrades').replaceChildren(
      ...list.map((u) => {
        const b = document.createElement('button'),
          n = document.createElement('b'),
          t = document.createElement('span')
        n.textContent = u.name
        t.textContent = u.text
        b.append(n, t)
        b.onclick = () => {
          game.takeUpgrade(u)
          show('play')
        }
        return b
      }),
    )
    wipe()
    show('upgrade')
  },
  over() {
    keepAwake(false)
    game.release()
    const old = save.read(),
      best = Math.max(old.best || 0, game.score)
    save.write({ best, bestWave: Math.max(old.bestWave || 0, game.wave) })
    $('o-score').textContent = game.score.toLocaleString()
    $('o-wave').textContent = String(game.wave)
    $('o-kills').textContent = String(game.kills)
    $('o-acc').textContent = `${game.shots ? Math.round((game.hits / game.shots) * 100) : 0}%`
    $('o-title').textContent = game.score > (old.best || 0) ? 'New best score' : 'You went down'
    showBest()
    setTimeout(() => {
      if (game.state === 'over') {
        wipe()
        show('over')
      }
    }, 900)
  },
})

function toast(t: string) {
  $('toast').textContent = t
  $('toast').classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 1800)
}
function banner(t: string, sub: string) {
  $('b-title').textContent = t
  $('b-sub').textContent = sub
  $('banner').classList.add('on')
  clearTimeout(bannerTimer)
  bannerTimer = setTimeout(() => $('banner').classList.remove('on'), sub ? 2600 : 1500)
}
function showBest() {
  const s = save.read()
  $('best').textContent = s.best ? `Best score ${s.best.toLocaleString()}, wave ${s.bestWave}` : ''
}

// a finished flash must not replay the next time the screen opens
for (const [id, c] of [
  ['hurt', 'on'],
  ['combo', 'pop'],
])
  $(id).addEventListener('animationend', () => $(id).classList.remove(c))
function wipe() {
  $('hurt').classList.remove('on')
  $('combo').classList.remove('pop')
  $('cross').dataset.hit = ''
  $('toast').classList.remove('on')
  $('banner').classList.remove('on')
}

// ---------- starting ----------
let busy = false
async function begin(wantCamera: boolean, range = false) {
  if (busy) return
  busy = true
  body.classList.add('busy')
  initAudio()
  try {
    // motion has to be asked first, while the tap still counts
    const motion = await aim.start()
    $('cameraError').hidden = true
    if (wantCamera) {
      if (!(video.srcObject as MediaStream | null)?.active) usingCamera = await startCamera(video)
      else usingCamera = true
      if (!usingCamera) {
        aim.stop()
        $('cameraError').textContent =
          'Camera unavailable. Allow camera access and retry in an HTTPS browser, or choose Solo arena.'
        $('cameraError').hidden = false
        if (game.state !== 'menu') $('home').click()
        return
      }
    }
    if (!wantCamera) {
      stopCamera(video)
      usingCamera = false
    }
    body.classList.toggle('live', usingCamera)
    body.classList.toggle('drag', !motion)
    monitor.reset()
    wipe()
    aim.recentre()
    game.range = range
    game.start(usingCamera)
    $('aim').classList.remove('lit')
    keepAwake(true)
    show('play')
    motionUI()
    if (!motion) toast('Drag to aim or tap Gyro to retry')
  } finally {
    busy = false
    body.classList.remove('busy')
  }
}
const check = $('check') as HTMLDialogElement
$('inspect').onclick = async () => {
  check.showModal()
  const c = await capabilities()
  $('compat').textContent = [
    c.secure ? 'Secure context' : 'HTTPS required for sensors',
    c.xr ? 'WebXR available · test depth in AR' : 'Stationary mode · drag to aim',
    c.video ? 'Camera API available' : 'Camera unavailable',
    c.motion ? 'Motion API available' : 'Touch aiming only',
    c.offline ? 'Offline caching supported' : 'Online only',
    monitor.summary(),
  ].join('\n')
}
$('done').onclick = () => check.close()
$('range').onclick = () => begin(false, true)
function layout() {
  const { leftHand, lift = 0 } = save.read()
  body.classList.toggle('mirror', !!leftHand)
  $('hand').textContent = leftHand ? 'Controls · Left hand' : 'Controls · Right hand'
  $('height').value = String(lift)
  body.style.setProperty('--lift', lift + 'vh')
}
$('hand').onclick = () => {
  save.write({ leftHand: !save.read().leftHand })
  layout()
}
$('height').oninput = () => {
  save.write({ lift: Number($('height').value) })
  layout()
}
layout()
$('cameraRange').onclick = () => begin(true, true)
$('start').onclick = () => begin(true)
$('practice').onclick = () => begin(false)
$('again').onclick = () => begin(usingCamera, game.range)
$('home').onclick = $('quit').onclick = () => {
  wipe()
  aim.stop()
  game.clear()
  game.state = 'menu'
  game.guns.forEach((g) => (g.g.visible = false))
  if (game.room) game.room.visible = false
  stopCamera(video)
  body.classList.remove('live')
  keepAwake(false)
  show('menu')
}

let previousMotion = ''
function motionUI() {
  if (previousMotion === aim.status) return
  previousMotion = aim.status
  body.classList.toggle('drag', !aim.seen)
  $('gyro').textContent = aim.seen ? aim.status + ' · Center' : 'Gyro · ' + aim.status
  $('gyro').dataset.ready = String(aim.seen)
  $('gyroMode').textContent = aim.seen ? 'Use touch only' : 'Enable gyro'
  $('motionHelp').textContent = aim.seen
    ? 'Turn or tilt to aim. Tap the gyro indicator to recenter.'
    : aim.status === 'Blocked'
      ? 'Motion access blocked. Allow motion in browser settings, then retry.'
      : aim.status === 'Checking'
        ? 'Turn your phone slightly…'
        : aim.status === 'Touch'
          ? 'Drag to aim.'
          : 'No motion data. Try a phone browser over HTTPS and allow motion access. Drag to aim meanwhile.'
}
async function retryMotion() {
  if (aim.status === 'Checking') return
  const pending = aim.start()
  motionUI()
  const ready = await pending
  if (game.state === 'menu') return
  motionUI()
  if (game.state === 'play') toast(ready ? 'Gyro active · Turn to aim' : $('motionHelp').textContent!)
}
$('gyro').onclick = () => {
  if (!aim.seen) {
    void retryMotion()
    return
  }
  aim.recentre()
  toast('Aim centered')
}
$('gyroMode').onclick = () => {
  if (!aim.seen) {
    void retryMotion()
    return
  }
  aim.stop()
  aim.recentre()
  motionUI()
}
function pause() {
  if (game.state === 'play') {
    $('session').textContent = monitor.summary()
    game.grenades.release(true)
    keys.clear()
    game.state = 'pause'
    game.release()
    show('pause')
  }
}
$('pause').onclick = pause
$('resume').onclick = () => {
  initAudio()
  video.srcObject && video.play().catch(() => {})
  game.state = 'play'
  keepAwake(true)
  show('play')
}
$('centre').onclick = () => {
  aim.recentre()
  $('resume').click()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
let muted = !!save.read().muted
const sound = () => {
  $('sound').textContent = muted ? 'Sound is off' : 'Sound is on'
  setMuted(muted)
}
$('sound').onclick = () => {
  muted = !muted
  save.write({ muted })
  sound()
}
sound()

// ---------- controls ----------
$('guns').replaceChildren(
  ...GUNS.map((g, i) => {
    const b = document.createElement('button')
    b.textContent = g.name.replace('Remington ', 'R')
    b.setAttribute('aria-label', `${g.name}, ${g.kind}`)
    b.onpointerdown = (e) => {
      e.preventDefault()
      game.switchGun(i)
    }
    return b
  }),
)
const holdBtn = (el: HTMLElement, down: () => void, up?: () => void) => {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    el.setPointerCapture?.(e.pointerId)
    el.classList.add('down')
    down()
  })
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'])
    el.addEventListener(t, () => {
      el.classList.remove('down')
      up?.()
    })
}
holdBtn(
  $('fire'),
  () => game.press(),
  () => game.release(),
)
holdBtn($('aim'), () => {
  game.aiming = !game.aiming
  $('aim').classList.toggle('lit', game.aiming)
})
holdBtn($('reload'), () => game.reload())

const drags = new Map<number, [number, number]>(),
  pad = $('pad')
pad.addEventListener('pointerdown', (e) => {
  drags.set(e.pointerId, [e.clientX, e.clientY])
  pad.setPointerCapture?.(e.pointerId)
})
pad.addEventListener('pointermove', (e) => {
  const p = drags.get(e.pointerId)
  if (!p) return
  aim.drag(-(e.clientX - p[0]), -(e.clientY - p[1]), 1 - 0.34 * game.zoom)
  p[0] = e.clientX
  p[1] = e.clientY
})
for (const t of ['pointerup', 'pointercancel'])
  pad.addEventListener(t, (e) => drags.delete((e as PointerEvent).pointerId))
const keys = new Set<string>()
addEventListener('keydown', (e) => {
  if (e.repeat || body.dataset.screen !== 'play') return
  const k = e.key.toLowerCase()
  keys.add(k)
  if (k === 'g') ord.hold()
  if (k === 'q') $('cycle').click()
  if (k === ' ') {
    e.preventDefault()
    game.press()
  }
  if (k === 'r') game.reload()
  if (k === 'e') {
    game.aiming = !game.aiming
    $('aim').classList.toggle('lit', game.aiming)
  }
  if ('123456'.includes(k)) game.switchGun(+k - 1)
  if (k === 'escape' || k === 'p') pause()
})
addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase()
  keys.delete(k)
  if (k === 'g') ord.release()
  if (k === ' ') game.release()
})
addEventListener('contextmenu', (e) => e.preventDefault())

// ---------- heads-up display ----------
const arrows = Array.from({ length: 8 }, () => {
  const d = document.createElement('i')
  $('arrows').append(d)
  return d
})
const last: Record<string, string | number> = {}
const put = (id: string, val: string | number) => {
  if (last[id] !== val) {
    last[id] = val
    $(id).textContent = String(val)
  }
}
const ord = game.grenades
$('cycle').onclick = () => {
  if (!ord.aim) ord.index = (ord.index + 1) % 3
}
$('throw').onpointerdown = (e) => {
  e.preventDefault()
  $('throw').setPointerCapture(e.pointerId)
  ord.hold()
}
$('throw').onpointerup = () => ord.release()
$('throw').onpointercancel = () => ord.release(true)
addEventListener('blur', () => {
  keys.clear()
  game.release()
  ord.release(true)
})
$('reduced').onclick = () => {
  game.calm = !game.calm
  save.write({ reduced: game.calm })
  settings()
}
$('quality').onclick = () => {
  save.write({ quality: ((save.read().quality || 0) + 1) % 5 })
  settings()
}
function settings() {
  const { quality = 0, reduced = game.calm } = save.read()
  game.calm = reduced
  game.quality = Math.min(devicePixelRatio, [2, 1, 1.25, 1.6, 2][quality])
  game.resize()
  $('quality').textContent = 'Resolution · ' + ['Auto', 'Low', 'Medium', 'High', 'Ultra'][quality]
  $('reduced').textContent = 'Reduce effects · ' + (reduced ? 'On' : 'Off')
}
settings()
function hud() {
  put('cycle', ORDNANCE[ord.index] + '  ›')
  put('throw', game.range ? 'Throw ∞' : 'Throw ' + ord.stock[ord.index])

  put('score', game.score.toLocaleString())
  put('health', Math.ceil(game.health))
  put('wave', (usingCamera ? 'CAM · ' : '') + (game.range ? 'Range' : `Wave ${game.wave}`))
  put('left', game.range ? game.kills + ' down' : `${game.drones.length + game.queue.length} left`)
  $('hbar').style.transform = `scaleX(${game.health / game.mods.maxHealth})`
  $('hp').classList.toggle('low', game.health < 30)
  const g = game.gun
  put('ammo', game.reloading > 0 ? 'Reloading' : `${g.ammo}/${g.reserve}`)
  $('fire').style.setProperty(
    '--load',
    String(game.reloading > 0 ? 1 - game.reloading / game.reloadMax : g.ammo / game.magOf(g)),
  )
  ;[...$('guns').children].forEach((b, i) => b.classList.toggle('lit', i === game.gunIx))
  const b = game.bossDrone
  $('boss').hidden = !b
  if (b) {
    $('bossbar').style.transform = `scaleX(${Math.max(0, b.hp / b.max)})`
    put(
      'bossname',
      b.exposed
        ? 'Overseer, shield down'
        : `Overseer, ${b.pods.filter((p) => p.hp > 0).length} pods left`,
    )
  }

  // arrows round the crosshair point to anything you cannot see
  const spots: [T.Vector3, boolean][] = [
    ...game.drones.map<[T.Vector3, boolean]>((d) => [d.pos, d.charge > 0 || d.burst > 0]),
    ...game.pickups.map<[T.Vector3, boolean]>((p) => [p.g.position, false]),
  ]
  const R = Math.min(innerWidth, innerHeight) * 0.36,
    inv = game.camera.quaternion.clone().invert(),
    ty = Math.tan((game.camera.fov * Math.PI) / 360),
    tx = ty * game.camera.aspect
  arrows.forEach((el, i) => {
    const s = spots[i]
    let on = false
    if (s) {
      v.copy(s[0]).applyQuaternion(inv)
      on = v.z > -0.1 || Math.abs(v.x / v.z) > tx || Math.abs(v.y / v.z) > ty
    }
    el.style.opacity = on ? '1' : '0'
    if (!on) return
    const ang = Math.atan2(v.x, v.z > 0 ? v.y * 0.2 : v.y)
    el.className = s[1] ? 'hot' : ''
    el.style.transform = `rotate(${ang}rad) translateY(${-R}px)`
  })
}

// ---------- main loop ----------
let accumulator = 0
let prev = performance.now(),
  slow = 0,
  frames = 0
const displayModel = armoury(game)
function tick(dt: number) {
  motionUI()
  if (displayModel(dt)) {
    game.render()
    return
  }
  if (game.state === 'menu') game.drawMenu(dt)
  else {
    if (keys.size) {
      const s = 900 * dt
      aim.drag(
        (Number(keys.has('arrowleft') || keys.has('a')) -
          Number(keys.has('arrowright') || keys.has('d'))) *
          -s *
          0.5,
        (Number(keys.has('arrowup') || keys.has('w')) -
          Number(keys.has('arrowdown') || keys.has('s'))) *
          -s *
          0.4,
      )
    }
    if (game.state !== 'pause') {
      aim.update(dt, game.camera.quaternion)
      accumulator = Math.min(accumulator + dt, 4 / 60)
      while (accumulator >= 1 / 60) {
        game.step(1 / 60)
        accumulator -= 1 / 60
      }
      if (!usingCamera) game.jolt()
    }
    if (usingCamera)
      video.style.transform = `scale(${Math.tan((PLAYER.fov * Math.PI) / 360) / Math.tan((game.camera.fov * Math.PI) / 360)})`
    hud()
  }
  game.render()
}
function loop(now: number) {
  requestAnimationFrame(loop)
  const raw = (now - prev) / 1000
  prev = now
  if (
    ($('check') as HTMLDialogElement).open ||
    $('panel').open ||
    !$('overlay').hidden ||
    window.homefrag.manual
  )
    return
  // slow phone? draw fewer pixels before the game starts to stutter
  if (game.state === 'play') monitor.record(raw)
  if (game.state === 'play' && raw < 0.2) {
    slow += raw
    if (++frames === 60) {
      const fps = 60 / slow
      slow = frames = 0
      put('fps', Math.round(fps) + ' FPS')
      if (!save.read().quality && fps < 42 && game.quality > 1) {
        game.quality = Math.max(1, game.quality - 0.35)
        game.resize()
      }
    }
  }
  tick(Math.min(raw, 0.05))
}
addEventListener('resize', () => game.resize())
window.homefrag = { game, aim, tick, manual: false }
showBest()
show('menu')
requestAnimationFrame(loop)

// ---------- install to home screen ----------
if (
  import.meta.env.PROD &&
  window.top === window &&
  'serviceWorker' in navigator &&
  location.protocol !== 'file:'
) {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
  const inst = $('install'),
    standalone =
      matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator && navigator.standalone)
  let ask: (Event & { prompt(): void }) | undefined
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    ask = e as Event & { prompt(): void }
    inst.hidden = false
  })
  addEventListener('appinstalled', () => {
    inst.hidden = true
  })
  if (/iphone|ipad/i.test(navigator.userAgent) && !standalone) inst.hidden = false
  inst.onclick = () => {
    if (ask) {
      ask.prompt()
      ask = undefined
      inst.hidden = true
    } else toast('Tap Share, then Add to Home Screen')
  }
}
