import { closeSession, showSession, sessionOpen } from './sessionPanel.ts'
import { bindSights, guardTouches } from './controls.ts'
import { showThrow } from './kit.ts'
import { season } from '../../../packages/sim/rewards.ts'
import field from './field.css?inline'
const theme = document.createElement('style')
theme.textContent = field
document.body.append(theme)
import { followRotation, sideways } from './sideways.ts'
// First, so every other rotation listener sees the final layout.
followRotation()
import { armoury } from './viewer.ts'
import { capabilities, FrameMonitor } from '../../../packages/device-check/index.ts'
const monitor = new FrameMonitor()
import './lab.tsx'
// Joins the game to the page: screens, buttons, heads-up display and the main loop.
import * as T from 'three'
import { ORDNANCE, GUNS, PLAYER } from '../../../packages/content/index.ts'
import { Game } from './game.ts'
import { cameraFov, Aim, startCamera, stopCamera, keepAwake, buzz, save } from './device.ts'
import { initAudio, setMuted, sfx, rotors } from './audio.ts'

declare global {
  interface Window {
    homefrag: {
      game: Game
      aim: Aim
      tick: (dt: number) => void
      manual: boolean
    }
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
    const earned = game.kills * 15 + Math.max(0, game.wave - 1) * 40
    const record = [
      ...(old.record || []),
      {
        score: game.score,
        wave: game.wave,
        hits: game.hits,
        shots: game.shots,
      },
    ]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
    save.write({
      best,
      bestWave: Math.max(old.bestWave || 0, game.wave),
      xp: (old.xp || 0) + earned,
      record,
    })
    const stats: [string, number | string][] = [
      ['Score', game.score],
      ['Wave', game.wave],
      ['Drones', game.kills],
      ['Accuracy', Math.round((100 * game.hits) / Math.max(1, game.shots)) + '%'],
    ]
    showBest()
    setTimeout(() => {
      if (game.state === 'over') {
        wipe()
        show('over')
        video.pause()
        showSession({
          mode: 'Solo  /  Wave ' + game.wave,
          title: game.score > (old.best || 0) ? 'New best score' : 'Run complete',
          detail:
            '+' +
            earned +
            ' XP   ·   ' +
            (season(save.read()).coins - season(old).coins) +
            ' coins',
          stats,
          onPrimary: () => {
            closeSession()
            if (usingCamera && (aim.stale || !video.srcObject)) {
              void begin(true, game.range)
              return
            }
            if (usingCamera) void video.play().catch(() => leaveRun())
            startRun(game.range)
          },
          onLeave: leaveRun,
        })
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
$('rankCard').onclick = () => $('career').click()
window.addEventListener('roomscore', showBest)
function showBest() {
  const s = save.read()
  const xp = s.xp || 0
  $('rankText').textContent = 'Level ' + (1 + Math.floor(xp / 500))
  ;($('progress') as HTMLProgressElement).value = xp % 500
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
function startRun(range: boolean) {
  body.classList.toggle('live', usingCamera)
  $('cameraError').hidden = true
  monitor.reset()
  wipe()
  aim.recentre()
  game.range = range
  game.start(usingCamera)
  $('aim').classList.remove('lit')
  keepAwake(true)
  show('play')
  motionUI()
}
async function begin(wantCamera: boolean, range = false) {
  if (busy) return
  busy = true
  body.classList.add('busy')
  initAudio()
  try {
    // motion has to be asked first, while the tap still counts
    const message = $('cameraError')
    message.hidden = true
    if (wantCamera) {
      message.textContent = 'Allow motion and gently turn your phone to check aiming.'
      message.hidden = false
      const received = await aim.start()
      if (received || aim.status === 'No signal') {
        for (let i = 0; i < 60 && !aim.moved; i++)
          await new Promise((resolve) => setTimeout(resolve, 100))
      }
      aim.lastCheck = aim.moved
        ? 'Motion verified · ' + aim.status
        : aim.seen
          ? 'Sensor connected · waiting for rotation'
          : aim.status
      if (!aim.moved) {
        const attachment = location.protocol === 'content:' || location.protocol === 'file:'
        message.textContent = aim.seen
          ? 'Motion connected. Tap again and gently rotate the phone.'
          : attachment
            ? 'This downloaded file could not access motion. Open the HTTPS game link directly in Chrome.'
            : aim.status === 'Blocked'
              ? 'Motion permission blocked for this page. Check the site permission and retry.'
              : aim.status === 'Needs HTTPS'
                ? 'Open the game over HTTPS for motion access.'
                : aim.status === 'Unavailable'
                  ? 'Motion APIs unavailable. Open the link directly in your phone browser.'
                  : aim.status.startsWith('Permission error')
                    ? aim.status + ' · Open in a separate browser tab and retry.'
                    : 'No usable motion readings. Try again while gently rotating your phone.'
        aim.stop()
        if (game.state !== 'menu') leaveRun()
        return
      }
      message.textContent = 'Motion ready. Allow the rear camera to play.'
      if (!(video.srcObject as MediaStream | null)?.active) usingCamera = await startCamera(video)
      else usingCamera = true
      if (!usingCamera) {
        aim.stop()
        $('cameraError').textContent =
          'Camera unavailable. Allow camera access and retry in a phone browser over HTTPS.'
        $('cameraError').hidden = false
        if (game.state !== 'menu') leaveRun()
        return
      }
    }
    if (!wantCamera) {
      stopCamera(video)
      usingCamera = false
    }
    startRun(range)
  } finally {
    busy = false
    body.classList.remove('busy')
  }
}
const profile = $('profile') as HTMLDialogElement
$('career').onclick = () => {
  const { xp = 0, record = [] } = save.read()
  const pass = season(save.read())
  $('pass').textContent =
    'Season 01 · ' +
    pass.tier +
    '/10 · ' +
    pass.coins +
    ' coins · ' +
    (pass.remaining ? pass.remaining + ' XP to next tier' : 'Frost unlocked')
  $('level').textContent =
    'Level ' +
    (1 + Math.floor(xp / 500)) +
    ' · ' +
    xp +
    ' XP · ' +
    (500 - (xp % 500)) +
    ' to next level\nEvery 10 XP earns a coin. Each tier adds 10 coins.\nTier 2 · Slate    Tier 4 · Copper    Tier 10 · Frost'
  $('history').textContent =
    'Best solo runs on this device\n' +
    (record
      .map(
        (r, i) =>
          i +
          1 +
          '.  ' +
          r.score +
          ' pts · Wave ' +
          r.wave +
          ' · ' +
          Math.round((100 * r.hits) / Math.max(1, r.shots)) +
          '% accuracy',
      )
      .join('\n') || 'Finish a solo run to record a score.')
  profile.showModal()
}
$('closeProfile').onclick = () => profile.close()
$('ranks').hidden = $('enrol').hidden = location.protocol === 'file:'
async function standings(join: boolean, transfer = '') {
  try {
    const response = await fetch('/career', {
      method: join ? 'POST' : 'GET',
      headers: {
        'X-Homefrag': 'career',
        ...(transfer ? { 'X-Transfer': transfer } : {}),
      },
    })
    if (!response.ok) throw Error()
    if (transfer === 'issue') {
      const data = await response.json()
      $('leaders').textContent =
        'Private one-time code · expires in five minutes. Enter on a new device to move online standings and sign this browser out. Local unlocks stay here.\n' +
        data.code
      return
    }
    type Profile = { id: number; wins: number; points: number; games: number }
    const data: { me?: Profile; leaders: Profile[] } = await response.json()
    const line = (p: Profile) =>
      'Pilot ' + p.id + ' · ' + p.wins + ' wins / ' + p.games + ' · ' + p.points + ' pts'
    $('transfer').hidden = !data.me
    $('redeem').hidden = !!data.me
    $('enrol').hidden = !!data.me
    $('leaders').textContent =
      (data.me ? 'You · ' + line(data.me) : 'Join to record finished AR matches on this browser.') +
      '\n' +
      (data.leaders.map((p, i) => i + 1 + '. ' + line(p)).join('\n') || 'No ranked matches yet.')
  } catch {
    $('leaders').textContent = transfer
      ? 'Transfer failed. Check the code and account.'
      : 'Standings require the Homefrag server.'
  }
}
$('transfer').onclick = () => void standings(true, 'issue')
$('redeem').onclick = () => {
  const code = window.prompt('Enter your private profile code from the other device')?.trim()
  if (code && /^[a-f0-9]{32}$/.test(code)) void standings(true, code)
  else if (code) $('leaders').textContent = 'Expected a 32-character code.'
}
$('ranks').onclick = () => void standings(false)
$('enrol').onclick = () => void standings(true)
const check = $('check') as HTMLDialogElement
$('inspect').onclick = async () => {
  check.showModal()
  const c = await capabilities()
  $('compat').textContent = [
    location.protocol === 'content:'
      ? 'Shared attachment'
      : location.protocol === 'file:'
        ? 'Downloaded file'
        : location.protocol === 'https:'
          ? 'HTTPS page'
          : 'Local page',
    aim.lastCheck,
    c.secure ? 'Secure context' : 'HTTPS required for sensors',
    c.xr ? 'WebXR available · test depth in AR' : 'Room play will try visual tracking · no depth',
    c.video ? 'Camera API available' : 'Camera unavailable',
    c.motion ? 'Motion API available' : 'Motion required for play',
    c.offline ? 'Offline caching supported' : 'Online only',
    monitor.summary(),
  ].join('\n')
}
$('done').onclick = () => check.close()
// Isolate sensor-free regression scenes from player modes.
const diagnostics =
  import.meta.env.MODE !== 'standalone' &&
  new URLSearchParams(location.search).get('test') === 'arena'
$('range').hidden = $('practice').hidden = !diagnostics
$('range').onclick = () => diagnostics && begin(false, true)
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
$('cameraRange').hidden = !diagnostics
const standalone = import.meta.env.MODE === 'standalone'
$('start').hidden = !standalone && !diagnostics
if (!standalone) $('start').textContent = 'Stationary solo'
$('start').onclick = () => void begin(true)
$('practice').onclick = () => diagnostics && begin(false)
function leaveRun() {
  closeSession()
  wipe()
  aim.stop()
  game.clear()
  game.state = 'menu'
  game.guns.forEach((g) => (g.g.visible = false))
  if (game.room) game.room.visible = false
  stopCamera(video)
  usingCamera = false
  body.classList.remove('live')
  keepAwake(false)
  show('menu')
}

function motionUI() {
  put('gyro', aim.seen ? 'Motion · Center' : 'Test scene')
  $('gyro').dataset.ready = String(aim.seen)
}
$('gyro').onclick = () => {
  aim.recentre()
  toast('Aim centered')
}
function pause() {
  if (game.state === 'play') {
    rotors(0, 0)
    game.grenades.release(true)
    game.state = 'pause'
    game.release()
    show('paused')
    video.pause()
    showSession({
      mode: 'Solo  /  Wave ' + game.wave,
      title: 'Paused',
      detail:
        usingCamera && aim.stale
          ? 'Motion interrupted · move your phone gently before resuming'
          : game.score + ' points   ·   ' + game.kills + ' drones',
      tool: usingCamera ? 'Recenter' : undefined,
      onTool: () => aim.recentre(),
      onPrimary: resumeRun,
      onLeave: leaveRun,
    })
  }
}
$('pause').onclick = pause
const tabs = document.getElementById('settingsTabs')!
const prefs = $('paused')
const groups = [
  ['hand', 'height', 'flick'],
  ['quality', 'reticleSetting', 'reduced'],
  ['sound', 'haptic'],
  ['supportLinks'],
]
$('shareGame').onclick = async () => {
  // Never include a room invitation or diagnostic parameters.
  const url = 'https://homefrag.885870.xyz/'
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Homefrag', url })
      return
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    toast('Game link copied')
  } catch {
    window.prompt('Copy the game link', url)
  }
}
function tabSettings(n: number) {
  Array.from(tabs.children).forEach((b, i) => b.classList.toggle('chosen', i === n))
  groups.forEach((ids, i) =>
    ids.forEach((id) => {
      const node = document.getElementById(id)!
      ;(node.closest('label') ?? node).classList.toggle('offTab', i !== n)
    }),
  )
  prefs.dataset.page = String(n)
}
tabs.querySelectorAll('button').forEach((b, i) => (b.onclick = () => tabSettings(i)))
$('options').onclick = () => {
  tabSettings(0)
  $('pauseTitle').textContent = 'Settings'
  $('closeOptions').hidden = false
  body.classList.add('options')
  show('pause')
  $('paused').scrollTop = 0
}
$('closeOptions').onclick = () => {
  $('pauseTitle').textContent = 'Paused'
  $('closeOptions').hidden = true
  body.classList.remove('options')
  show('menu')
}
video.addEventListener('playing', () => {
  const track = (video.srcObject as MediaStream | null)?.getVideoTracks()[0]
  if (track)
    track.onended = () => {
      if (video.srcObject && usingCamera) {
        leaveRun()
        $('cameraError').textContent = 'Camera disconnected. Tap your mode to reconnect.'
        $('cameraError').hidden = false
      }
    }
})
function resumeRun() {
  if (usingCamera && aim.stale) {
    const note = document.querySelector('#liveBreak p')
    if (note) note.textContent = 'Move your phone gently to restore motion, then resume.'
    return
  }
  closeSession()
  initAudio()
  video.srcObject && video.play().catch(() => {})
  game.state = 'play'
  keepAwake(true)
  show('play')
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
let muted = !!save.read().muted
const sound = () => {
  $('sound').textContent = muted ? 'Sound is off' : 'Sound is on'
  $('sound').setAttribute('aria-pressed', String(!muted))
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
    b.dataset.hold = ''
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
bindSights($('aim'), (on) => {
  game.aiming = on
})
guardTouches()
holdBtn($('reload'), () => game.reload())

addEventListener('keydown', (e) => {
  if (e.repeat || body.dataset.screen !== 'play') return
  const k = e.key.toLowerCase()
  if (game.range && k === 'g') ord.hold()
  if (game.range && k === 'q') $('cycle').click()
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
  if (!ord.aim) {
    ord.index = (ord.index + 1) % 3
    showThrow($('cycle'), ord.index, game.range ? Infinity : ord.stock[ord.index])
  }
}
$('throw').onpointerdown = (e) => {
  e.preventDefault()
  $('throw').setPointerCapture(e.pointerId)
  ord.hold()
}
$('throw').onpointerup = () => ord.release()
$('throw').onpointercancel = () => ord.release(true)
addEventListener('blur', () => {
  game.release()
  ord.release(true)
})
$('reticleSetting').onclick = () => {
  save.write({ hideReticle: !save.read().hideReticle })
  settings()
}
let flick = !!save.read().flick
$('flick').onclick = () => {
  flick = !flick
  save.write({ flick })
  settings()
}
let lastFlick = 0
const sightLine = new T.Vector3()
let previousPitch = 0
function flickReload(dt: number) {
  sightLine.set(0, 0, -1).applyQuaternion(game.camera.quaternion)
  const pitch = Math.asin(T.MathUtils.clamp(sightLine.y, -1, 1))
  const now = performance.now()
  if (
    flick &&
    game.state === 'play' &&
    dt > 0 &&
    pitch < -0.19 &&
    previousPitch - pitch > dt * 2.7 &&
    now - lastFlick > 1000
  ) {
    game.reload()
    lastFlick = now
  }
  previousPitch = pitch
}
$('haptic').onclick = () => {
  save.write({ quietHaptics: !save.read().quietHaptics })
  settings()
  buzz(20)
}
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
  const { hideReticle, quietHaptics } = save.read()
  $('reticleSetting').textContent = hideReticle ? 'Show center mark' : 'Hide center mark'
  body.classList.toggle('cleanSight', !!hideReticle)
  $('flick').textContent = 'Flick down to reload · ' + (flick ? 'On' : 'Off')
  $('haptic').textContent = 'Haptics · ' + (quietHaptics ? 'Off' : 'On')
  $('flick').setAttribute('aria-pressed', String(!!flick))
  $('haptic').setAttribute('aria-pressed', String(!quietHaptics))
  $('reduced').setAttribute('aria-pressed', String(!!reduced))
  $('reticleSetting').setAttribute('aria-pressed', String(!hideReticle))
  game.calm = reduced
  game.quality = Math.min(devicePixelRatio, [2, 1, 1.25, 1.6, 2][quality])
  game.resize()
  $('quality').textContent = 'Resolution · ' + ['Auto', 'Low', 'Medium', 'High', 'Ultra'][quality]
  $('reduced').textContent = 'Reduce effects · ' + (reduced ? 'On' : 'Off')
}
settings()
function hud() {
  if ($('cycle').dataset.kind !== ORDNANCE[ord.index]) $('cycle').dataset.kind = ORDNANCE[ord.index]
  put('cycle', ORDNANCE[ord.index] + '  ›')
  $('belt').hidden = !game.range
  put('throw', game.range ? 'Throw ∞' : 'Throw ' + ord.stock[ord.index])

  put('score', game.score.toLocaleString())
  put('health', Math.ceil(game.health))
  put('wave', (usingCamera ? 'CAM · ' : '') + (game.range ? 'Range' : `Wave ${game.wave}`))
  put('left', game.range ? game.kills + ' down' : `${game.drones.length + game.queue.length} left`)
  $('hbar').style.transform = `scaleY(${game.health / game.mods.maxHealth})`
  $('hp').classList.toggle('low', game.health < 30)
  const g = game.gun
  $('rounds').style.setProperty('--fill', String(g.ammo / game.magOf(g)))
  $('rounds').style.setProperty('--count', String(game.magOf(g)))
  $('rounds').classList.toggle('low', g.ammo <= game.magOf(g) * 0.2)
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
const portrait = matchMedia('(orientation: portrait)')
const rotate = $('rotatePhone') as HTMLDialogElement
rotate.oncancel = (e) => e.preventDefault()
$('rotateLater').onclick = () => rotate.close()
// Menus work on an upright iPhone, but playing needs the phone itself turned.
function askToTurn() {
  if (sideways())
    $('rotateHelp').textContent =
      'Turn your phone sideways to play. If the screen stays upright, turn off Portrait Orientation Lock in Control Center.'
  $('rotateLater').hidden = !sideways()
  if (!rotate.open) rotate.showModal()
}
addEventListener('needlandscape', askToTurn)
function checkRotation() {
  if (!portrait.matches && rotate.open) rotate.close()
  aim.recentre()
  game.resize()
}
portrait.addEventListener('change', checkRotation)
checkRotation()
function tick(dt: number) {
  if (game.state === 'play' && game.drones.length) {
    const nearest = game.drones.reduce((a, b) => (a.dist < b.dist ? a : b))
    rotors(Math.min(0.18, 0.28 / Math.max(nearest.dist, 1)), game.panOf(nearest.pos))
  } else rotors(0, 0)
  if (displayModel(dt)) {
    game.render()
    return
  }
  if (game.state === 'menu') game.drawMenu(dt)
  else {
    if (game.state !== 'pause') {
      if (usingCamera && aim.stale) {
        pause()
        return
      }
      aim.update(dt, game.camera.quaternion)
      if (usingCamera) flickReload(dt)
      game.baseFov =
        usingCamera && video.videoWidth
          ? cameraFov(
              sideways()
                ? video.videoHeight / video.videoWidth
                : video.videoWidth / video.videoHeight,
              game.camera.aspect,
            )
          : PLAYER.fov
      accumulator = Math.min(accumulator + dt, 4 / 60)
      while (accumulator >= 1 / 60) {
        game.step(1 / 60)
        accumulator -= 1 / 60
      }
      if (!usingCamera) game.jolt()
    }
    if (usingCamera)
      video.style.transform = `scale(${Math.tan((game.baseFov * Math.PI) / 360) / Math.tan((game.camera.fov * Math.PI) / 360)})`
    hud()
  }
  game.render()
}
function loop(now: number) {
  requestAnimationFrame(loop)
  const raw = (now - prev) / 1000
  if (game.state === 'menu' && raw < 1 / 32) return
  prev = now
  if (
    document.hidden ||
    sessionOpen() ||
    body.classList.contains('options') ||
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

import { uiTap, lobbyMusic } from './audio.ts'
document.addEventListener(
  'click',
  (e) => {
    if (!(e.target instanceof Element)) return
    const button = e.target.closest('button')
    if (button && !button.disabled && !button.closest('#hud,#overlay,#liveBreak')) uiTap()
  },
  true,
)
const panelMusic = () => lobbyMusic($('panel').open && !document.hidden)
new MutationObserver(panelMusic).observe($('panel'), {
  attributes: true,
  attributeFilter: ['open'],
})
document.addEventListener('visibilitychange', panelMusic)
