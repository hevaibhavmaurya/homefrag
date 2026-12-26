import { Fx } from './fx.ts'
import { StepScan } from '../../../packages/roommap/scan.ts'
import { save } from './device.ts'
import { shirts, type Shirt } from '../../../packages/tracking/shirt.ts'
import { cameraDuel } from './cameraDuel.ts'
import { RoomGear } from './roomGear.ts'
import { Patrol, FloorScan } from './flight.ts'
import { bindSights, meters, roomPause, hurt } from './controls.ts'
import { equipped, articulate } from './arsenal.ts'
import { alternative } from './alternative.ts'
import { Surfaces } from '../../../packages/roommap/surfaces.ts'
import { createRoot } from 'react-dom/client'
import { useState, useRef } from 'react'
import { create } from 'zustand'
import { io } from 'socket.io-client'
import './menu.css'
import { target, opponent, side, type Format, type Duel } from '../../../packages/sim/duel.ts'
import { reloadSeconds, GUNS } from '../../../packages/content/index.ts'
import type { Action } from '../../../packages/protocol/index.ts'
import { AnchoredWaves } from '../../../packages/sim/anchored.ts'
import { rotors, initAudio, sfx, reportShot } from './audio.ts'
import { useEffect } from 'react'
type State = Pick<
  Duel,
  'projectiles' | 'blasts' | 'format' | 'players' | 'phase' | 'round' | 'start' | 'winner'
> & {
  walls: Surfaces['walls']
  supplyAt: number
  paused: boolean
  swaps: number[]
  i: number
  now: number
}
const useDuel = create(() => ({ state: null as State | null, damage: 0 }))
let tokenKey = '',
  colour: Shirt | undefined
const jersey = () => colour ?? shirts[useDuel.getState().state?.i ?? 0]
const act = (event: Action) => {
  if (socket.connected && !useDuel.getState().state?.paused)
    socket.emit(
      'action',
      event.type === 'ready' ? { ...event, shirt: event.shirt ?? jersey() } : event,
    )
}
let dmgTimer = 0,
  weapon = 3

const el = (id: string) => document.getElementById(id)!
const panel = el('panel') as HTMLDialogElement
const useLab = create(() => ({ code: '', count: 0, step: 0, error: '', ar: false, busy: false }))
const update = useLab.setState
const socket = io({
  autoConnect: false,
  reconnectionAttempts: 12,
  reconnectionDelayMax: 2000,
  timeout: 5000,
})
socket.on('duel', (state: State) => {
  const prior = useDuel.getState().state
  if (state.phase === 'over' && prior && prior.phase !== 'over') {
    const player = state.players[state.i]
    const earned = Math.floor(player.score / 10)
    save.write({ xp: (save.read().xp || 0) + earned })
    window.dispatchEvent(new Event('roomscore'))
  }
  useDuel.setState({ state })
})
socket.on('damage', (damage: number) => {
  sfx.hit()
  if (!el('overlay').hidden)
    el('hitAR').animate(
      [
        { opacity: 1, scale: 1.3 },
        { opacity: 0, scale: 0.8 },
      ],
      190,
    )
  useDuel.setState({ damage })
  clearTimeout(dmgTimer)
  dmgTimer = window.setTimeout(() => useDuel.setState({ damage: 0 }), 550)
})
function dropped(error: string) {
  tokenKey = ''
  useDuel.setState({ state: null })
  update({ code: '', count: 0, busy: false, error })
  stopCamera?.()
}
socket.on('seat', (key) => (tokenKey = key))
function reconnect() {
  if (tokenKey && socket.connected) socket.emit('resume', tokenKey)
}
socket.on('connect', reconnect)
socket.on('retry', () => setTimeout(reconnect, 800))
socket.on('disconnect', () => {
  const state = useDuel.getState().state
  if (!socket.active || !tokenKey || !state) return dropped('')
  useDuel.setState({ state: { ...state, paused: true } })
  update({ error: 'Connection lost · reconnecting…' })
})
socket.io.on('reconnect_failed', () => dropped('Room expired. Pair again.'))
socket.on('state', ({ code, count, step }) =>
  update({ code, count, step, busy: !!stopCamera, error: '' }),
)
socket.on('connect_error', () => {
  if (!tokenKey) update({ busy: false, error: 'Pairing server unavailable. Local preview only.' })
})
socket.on('denied', () => dropped('Room missing or full. Check the code.'))
function pair(code: string, format: Format = 'duel') {
  update({ busy: true, error: '' })
  if (socket.connected) socket.emit('pair', { code, format })
  else {
    socket.off('connect')
    socket.on('connect', reconnect)
    socket.once('connect', () => socket.emit('pair', { code, format }))
    socket.connect()
  }
}
function move() {
  const { code, step } = useLab.getState()
  if (code) socket.emit('move')
  else update({ step: (step + 1) % 5 })
}
useLab.subscribe(({ step }) => (el('box').style.translate = (step - 2) * 18 + 'px'))
const supported = navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)
const roomPlay = el('roomPlay')
roomPlay.hidden = false
roomPlay.onclick = async () => {
  if (xrActive || document.body.classList.contains('busy')) return
  document.body.classList.add('busy')
  el('cameraError').hidden = true
  try {
    update({ ar: !!(await supported) })
    launch('drone')
  } finally {
    document.body.classList.remove('busy')
  }
}
el('lab').onclick = async () => {
  weapon = window.homefrag.game.gunIx
  panel.showModal()
  update({ ar: !!(await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) })
}
let stopCamera: (() => void) | undefined
function prepareCamera() {
  if (stopCamera || xrActive) return
  initAudio()
  update({ busy: true, error: '' })
  stopCamera = cameraDuel(
    weapon,
    jersey(),
    () =>
      useLab.getState().count === useDuel.getState().state?.players.length
        ? useDuel.getState().state
        : null,
    act,
    (reason) => {
      const wasPlaying = xrActive
      xrActive = false
      stopCamera = undefined
      update({ busy: false, error: reason })
      if (wasPlaying && !panel.open) panel.showModal()
    },
    () => {
      xrActive = true
      panel.close()
    },
  )
}
socket.on('state', ({ count }) => {
  if (count !== useDuel.getState().state?.players.length) stopCamera?.()
})

panel.onclose = () => {
  if (xrActive) return
  stopCamera?.()
  socket.disconnect()
  dropped('')
  update({ code: '', count: 0, step: 0, busy: false, error: '' })
}
function RangeGun({ weapon }: { weapon: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const node = canvas.current!,
      renderer = new T.WebGLRenderer({ canvas: node, alpha: true, antialias: true })
    const gun = window.homefrag.game.guns[weapon],
      model = equipped(gun.g)
    const rig = {
      model: gun.model,
      ammo: Number(gun.mag),
      slide: model.getObjectByName('action')!,
      magazine: model.getObjectByName('magazine')!,
      grip: model.getObjectByName('triggerHand')!,
      support: model.getObjectByName('support')!,
    }
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(55, 1, 0.01, 5),
      sun = new T.DirectionalLight(0xffecd5, 3)
    sun.position.set(-2, 3, 2)
    scene.add(model, sun, new T.HemisphereLight(0xffffff, 0x9bbfec, 2.8))
    renderer.setSize(440, 440, false)
    let fired = -1000,
      frame = 0
    function tick(now: number) {
      const m = useDuel.getState().state
      if (!m) return
      const p = m.players[m.i]
      if (p.ammo < rig.ammo) fired = now
      rig.ammo = p.ammo
      const elapsed = (now - fired) / 1000,
        kick = Math.exp(-elapsed * 13) * gun.kick
      const r = p.reload
        ? T.MathUtils.clamp(1 - (p.reload - m.now) / (reloadSeconds(gun) * 1000), 0, 1)
        : 0
      const lift = Math.sin(Math.PI * r)
      articulate(rig, elapsed, r)
      model.position.set(0.105, -0.148 + 0.09 * lift, -0.42 + 0.025 * kick)
      model.rotation.set(0.08 * kick, 0.19 + 0.35 * lift, -0.07 - lift)
      renderer.render(scene, cam)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }, [weapon])
  return (
    <canvas
      aria-hidden
      ref={canvas}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  )
}

function Match({ state: m }: { state: State }) {
  const damage = useDuel((s) => s.damage)
  const me = m.players[m.i],
    other = m.players[1 - m.i],
    time = m.now - m.start,
    t = target(time)
  const live = !m.paused && m.phase === 'fight' && time >= 0
  const label = m.paused
    ? 'Reconnecting…'
    : m.phase === 'over'
      ? m.winner === m.i
        ? 'Match won'
        : 'Match lost'
      : m.phase === 'break'
        ? m.winner === m.i
          ? 'Round won'
          : 'Round lost'
        : time < 0
          ? 'Ready · ' + Math.ceil(-time / 1000)
          : 'Round ' + m.round
  return (
    <>
      <div className="scores">
        <b>You · {me.hp} HP</b>
        <span>
          {me.wins} – {other.wins}
        </span>
        <b>Rival · {other.hp} HP</b>
      </div>
      <div
        className="field"
        onPointerDown={(e) => {
          if (innerHeight >= innerWidth || !live || !me.ammo || me.reload) return
          const box = e.currentTarget.getBoundingClientRect()
          act({
            type: 'fire',
            x: (e.clientX - box.left) / box.width,
            y: (e.clientY - box.top) / box.height,
            seen: m.now,
            age: 0,
            depth: 0,
            zone: 'miss',
          })
          reportShot(GUNS[me.weapon].model)
        }}
      >
        <RangeGun weapon={me.weapon} />
        {live && <div className="bull" style={{ left: t.x * 100 + '%', top: t.y * 100 + '%' }} />}
        <strong>{label}</strong>
        <em>{damage ? '+' + damage : ''}</em>
      </div>
      <div>
        {GUNS[me.weapon].name} · {me.ammo} / {me.spare} · {me.score} pts
      </div>
      <button onClick={() => act({ type: 'reload' })}>
        {me.reload
          ? 'Reloading…'
          : me.rescue
            ? 'Resupply in ' + Math.ceil((me.rescue - m.now) / 1000)
            : 'Reload'}
      </button>{' '}
      {m.phase === 'over' && (
        <button disabled={me.again} onClick={() => act({ type: 'again' })}>
          {me.again ? 'Waiting…' : 'Play again'}
        </button>
      )}
      <button onClick={() => act({ type: 'leave' })}>
        {m.phase === 'over' ? 'Rematch lobby' : 'Leave match'}
      </button>
    </>
  )
}
function launch(mode: 'cube' | 'drone' | 'room') {
  if (innerHeight >= innerWidth) return
  initAudio()
  el('roomResult').hidden = true
  el('overlay').dataset.mode = mode
  el('meters').hidden = true
  if (!useLab.getState().ar && mode !== 'room') {
    xrActive = true
    panel.close()
    void alternative(
      mode,
      () => useLab.getState().step,
      move,
      (error) => {
        xrActive = false
        update({ error })
        if (error && mode === 'drone') {
          el('cameraError').hidden = false
          el('cameraError').textContent = error + ' · Retry or choose Stationary waves.'
        }
        if (innerWidth > innerHeight && (mode !== 'drone' || useLab.getState().code))
          panel.showModal()
        else socket.disconnect()
      },
    )
    return
  }
  xrActive = true
  startXR(mode).catch(() => {
    xrActive = false
    const error =
      'Room tracking needs camera permission and surface detection. Retry or choose Stationary waves.'
    update({ error })
    if (!panel.open) {
      el('cameraError').textContent = error
      el('cameraError').hidden = false
    }
  })
}
const invite = new URLSearchParams(location.search).get('join')?.match(/^[A-Z]{4}$/)?.[0] ?? ''
if (invite) el('lab').textContent = 'Join ' + invite
function Controls() {
  const [, refresh] = useState(0)
  const [selected, select] = useState(weapon)
  useEffect(() => {
    const sync = () => select(window.homefrag.game.gunIx)
    el('lab').addEventListener('click', sync)
    return () => el('lab').removeEventListener('click', sync)
  }, [])
  const m = useDuel((s) => s.state)
  useEffect(() => {
    el('preview').hidden = !location.search.includes('test=arena')
    el('title').textContent = m && m.phase !== 'lobby' ? 'Duel' : 'Squads / AR'
  }, [m?.phase])

  const [input, set] = useState(invite)
  const [format, setFormat] = useState<Format>('duel')
  const seats = m?.players.length ?? 2
  const { code, count, step, error, ar, busy } = useLab()
  const duel = !!code && seats === 2
  const local = m?.players[m.i],
    friend = m?.players[1 - m.i]
  if (m && m.phase !== 'lobby' && m.players[m.i].ready === 'range') return <Match state={m} />
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {duel || (!code && format === 'duel')
          ? 'Camera 1v1 · Same room · Two phones'
          : ar
            ? 'WebXR available'
            : 'Camera teams · Wear distinct solid colours'}
      </div>
      <p id="status">
        {error ||
          (code
            ? code +
              '  ·  ' +
              count +
              '/' +
              seats +
              ' connected' +
              (count < seats
                ? ' · Share the code with your friend'
                : duel
                  ? local?.ready
                    ? ' · Waiting for your friend'
                    : busy
                      ? ' · Allow camera access. Loading detection…'
                      : friend?.ready
                        ? ' · Your friend is ready. Tap Ready below.'
                        : ' · Both players tap Ready'
                  : '')
            : 'Create a room or join with four letters.')}
      </p>
      {!code && (
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Room format"
            value={format}
            onChange={(e) => setFormat(e.target.value as Format)}
          >
            <option value="duel">1 vs 1</option>
            <option value="ffa3">FFA · 3</option>
            <option value="ffa4">FFA · 4</option>
            <option value="teams4">2 vs 2</option>
            <option value="teams6">3 vs 3</option>
          </select>
          <button disabled={busy} onClick={() => pair('', format)}>
            Host
          </button>
          <input
            aria-label="Room code"
            value={input}
            maxLength={4}
            placeholder="CODE"
            onChange={(e) => set(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
          />
          <button disabled={busy || input.length !== 4} onClick={() => pair(input)}>
            Join
          </button>
        </div>
      )}
      {code && m && (
        <div className="seats">
          <button
            onClick={() => {
              if (navigator.share)
                void navigator
                  .share({
                    text: 'Join my Homefrag room ' + code,
                    url: location.origin + '/?join=' + code,
                  })
                  .catch(() => {})
              else
                void navigator.clipboard
                  .writeText(location.origin + '/?join=' + code)
                  .then(() => update({ error: 'Invite copied · ' + code }))
                  .catch(() => update({ error: 'Share code ' + code }))
            }}
          >
            Invite · {code}
          </button>
          {m.players.map((p, i) => (
            <div key={i}>
              {m.format.startsWith('teams') ? (i % 2 ? 'Gold' : 'Blue') : 'P' + (i + 1)}{' '}
              {i === m.i ? '· You ' : ''} {p.shirt}
              {m.format.startsWith('teams') &&
                count === seats &&
                i % 2 !== m.i % 2 &&
                !m.players.some((x) => x.ready) && (
                  <button onClick={() => act({ type: 'swap', seat: i })}>
                    {m.swaps[i] === m.i ? 'Accept swap' : m.swaps[m.i] === i ? 'Requested' : 'Swap'}
                  </button>
                )}
              {i < count
                ? p.ready
                  ? '✓ Ready · ' + GUNS[p.weapon].name
                  : i === m.i && busy
                    ? '· Starting camera…'
                    : '· Connected'
                : '· Open'}
            </div>
          ))}
        </div>
      )}
      {count === seats && (
        <>
          <label>
            Loadout{' '}
            <select
              disabled={busy || !!local?.ready}
              value={selected}
              onChange={(e) => {
                weapon = Number(e.target.value)
                select(weapon)
              }}
            >
              {GUNS.map((g, i) => (
                <option key={g.id} value={i}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            My shirt{' '}
            <select
              aria-label="Shirt colour"
              disabled={busy || !!local?.ready}
              value={jersey()}
              onChange={(e) => {
                colour = e.target.value as Shirt
                refresh((n) => n + 1)
              }}
            >
              {shirts.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <p>
            Wear a different solid colour each. Select your shirt before joining. Keep bystanders
            out of view. Similar colours can confuse detection.
          </p>
          {m && !m.players.some((p) => p.ready && p.ready !== 'camera') && (
            <>
              <button
                id="cameraReady"
                disabled={busy || m.players.some((p, i) => i !== m.i && p.shirt === jersey())}
                onClick={prepareCamera}
              >
                {busy ? 'Starting…' : duel ? 'Ready · Camera 1v1' : 'Ready · Camera match'}
              </button>
              {busy && !duel && <button onClick={() => stopCamera?.()}>Cancel</button>}
            </>
          )}
          {duel && (
            <>
              {busy ? (
                <button onClick={() => stopCamera?.()}>Cancel</button>
              ) : local?.ready === 'range' ? (
                <button onClick={() => act({ type: 'leave' })}>Cancel ready</button>
              ) : (
                (!friend?.ready || friend.ready === 'range') && (
                  <button
                    id="duel"
                    onClick={() => {
                      initAudio()
                      act({ type: 'ready', mode: 'range', weapon })
                    }}
                  >
                    {friend?.ready === 'range' ? 'Ready · Target duel' : 'Target duel'}
                  </button>
                )
              )}
              <p>
                {local?.ready === 'range' || friend?.ready === 'range'
                  ? 'Tap the moving target to score. First to two rounds wins.'
                  : 'Both players choose the same mode. Centre your rival and tap Fire.'}
              </p>
            </>
          )}
          {ar && !busy && !m?.players.some((p) => p.ready && p.ready !== 'room') && (
            <button onClick={() => launch('room')}>Enter depth match</button>
          )}
          {ar && (
            <p>
              For depth mode only, all phones need WebXR and depth. Mark the same floor points A and
              B in order.
            </p>
          )}
        </>
      )}
      {location.search.includes('test=arena') && (
        <>
          <button onClick={move}>{step === 4 ? 'Reset cube' : 'Move cube +10 cm'}</button>
          <button onClick={() => launch('cube')}>AR cube</button>
          <button onClick={() => launch('drone')}>AR drone</button>
        </>
      )}
      <button onClick={() => panel.close()}>{code ? 'Leave room' : 'Back'}</button>
    </>
  )
}
createRoot(el('controls')).render(<Controls />)

import * as T from 'three'
import { Vision, cameraFor } from './vision.ts'
import { ShotGate } from '../../../packages/tracking/shot.ts'
import { depthAt, rayDistance } from '../../../packages/roommap/depth.ts'
import { makeDrone } from './models.ts'
let xrActive = false

async function startXR(mode: 'cube' | 'drone' | 'room') {
  const overlay = el('overlay'),
    hint = el('hint'),
    mark = el('mark')
  const session = await navigator.xr!.requestSession('immersive-ar', {
    requiredFeatures: [
      'hit-test',
      'dom-overlay',
      ...(mode === 'room' ? ['camera-access', 'depth-sensing'] : []),
    ],
    optionalFeatures: mode === 'room' ? ['anchors'] : ['anchors', 'depth-sensing', 'camera-access'],
    depthSensing: {
      usagePreference: ['cpu-optimized'],
      dataFormatPreference: ['luminance-alpha', 'float32'],
    },
    domOverlay: { root: overlay },
  })
  xrActive = true
  el('exit').onclick = () => session.end()
  panel.close()
  const renderer = new T.WebGLRenderer({ alpha: true })
  const vision = mode === 'room' ? new Vision() : undefined
  let furniture: Vision | undefined,
    spotted = '',
    lastSeen = 0
  const gate = new ShotGate()
  let anchor: XRAnchor | undefined,
    place = false,
    token = 0
  const discard = () => {
    gate.reset()
    anchor?.delete()
    anchor = undefined
    token++
    place = false
  }
  const stairs = new StepScan()
  const surfaces = new Surfaces(),
    inverse = new T.Matrix4(),
    worldPoint = new T.Vector3(),
    lastPosition = new T.Vector3()
  let scanTime = 0,
    safeAfter = 0,
    lastFrame = 0
  let firing = false,
    report = '',
    lastPose = 0
  const selected = mode === 'drone' ? window.homefrag.game.gunIx : weapon
  let waves = new AnchoredWaves(selected, true)
  const patrol = new Patrol(),
    scan = new FloorScan()
  const fleet = new Map([[waves.kind, makeDrone(waves.kind)]])
  let drone = fleet.get(waves.kind)!
  const light = new T.HemisphereLight(0xfff8dd, 0xb1c7eb, 2.6)
  el('shift').textContent = mode === 'cube' ? 'Move' : 'Fire'
  el('reloadAR').hidden = mode === 'cube'
  el('reloadAR').onclick = () => {
    if (mode === 'room') act({ type: 'reload' })
    else if (waves.load()) sfx.reloadOut()
  }
  el('reticle').hidden = false
  const origin = new T.Vector3(),
    look = new T.Vector3(),
    perp = new T.Vector3(),
    tmp = new T.Vector3(),
    ndc = new T.Vector3(),
    viewMatrix = new T.Matrix4(),
    proj = new T.Matrix4()
  const dot = (v: T.Vector3): [number, number, number] => [v.dot(axis!), v.y, v.dot(perp)]

  const spec = GUNS[selected]
  const viewGun = equipped(window.homefrag.game.guns[selected].g)
  const rig = {
    grip: viewGun.getObjectByName('triggerHand')!,
    model: spec.model,
    ammo: Number(spec.mag),
    slide: viewGun.getObjectByName('action')!,
    magazine: viewGun.getObjectByName('magazine')!,
    support: viewGun.getObjectByName('support')!,
  }
  let elapsed = 2
  const hold = new T.Group()
  viewGun.visible = true
  hold.add(viewGun)
  hold.scale.setScalar(0.78)
  const trigger = el('shift')
  const brake = window.homefrag.game.guns[selected].device.visible
  let held = false,
    nextShot = 0,
    ads = 0,
    loading = false
  const release = () => {
    held = false
  }
  const paused = roomPause(mode === 'drone', () => {
    release()
    firing = false
    rotors(0, 0)
  })
  const press = (e: PointerEvent) => {
    if (paused() || !axis || mode === 'cube' || e.button !== 0) return
    trigger.setPointerCapture(e.pointerId)
    held = spec.auto
    firing = true
  }
  trigger.addEventListener('pointerdown', press)
  trigger.addEventListener('lostpointercapture', release)
  session.addEventListener('visibilitychange', () => {
    if (session.visibilityState !== 'visible') {
      release()
      firing = false
      gate.reset()
      rotors(0, 0)
    }
  })
  let kick = 0,
    aiming = false,
    previousFrame = 0
  el('aimAR').hidden = mode === 'cube'
  bindSights(el('aimAR'), (value) => {
    aiming = value
  })
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera()
  const cube = new T.Mesh(new T.BoxGeometry(0.12, 0.12, 0.12), new T.MeshNormalMaterial())
  const ring = new T.Mesh(
    new T.RingGeometry(0.025, 0.034, 32),
    new T.MeshBasicMaterial({ color: 0xffcc22, side: T.DoubleSide }),
  )
  ring.rotation.x = -Math.PI / 2
  const key = new T.DirectionalLight(0xfff2de, 2.4)
  key.position.set(2, 5, 2)
  const rim = new T.DirectionalLight(0xc0dfff, 1.65)
  rim.position.set(-2, 1, -3)
  const gear = mode === 'drone' ? new RoomGear(scene, surfaces, patrol) : null
  scene.add(cube, ring, drone.g, light, hold, key, rim)
  drone.g.visible = false
  let a: T.Vector3 | undefined,
    axis: T.Vector3 | undefined,
    ready = false
  const frag = el('fragAR') as HTMLButtonElement
  const effects = vision && !save.read().reduced ? new Fx(scene) : null
  const bombs = vision
    ? Array.from({ length: 6 }, () => {
        const mesh = new T.Mesh(
          new T.SphereGeometry(0.055, 12, 8),
          new T.MeshStandardMaterial({ color: 0x536042, emissive: 0x702600 }),
        )
        mesh.visible = false
        scene.add(mesh)
        return mesh
      })
    : []
  let previousHp = 0,
    seenBlasts = 0
  if (vision) {
    frag.onpointerdown = frag.onpointerup = frag.onpointercancel = frag.onlostpointercapture = null
    frag.onclick = () => {
      if (lastPose) {
        act({ type: 'frag' })
        sfx.toss()
      }
    }
  }
  const supply = el('magLabel')
  let collecting = 0,
    corner: [number, number, number] | undefined
  if (vision) {
    el('wallAR').onclick = () => {
      const m = useDuel.getState().state
      if (!a || !axis || !m || m.i !== 0 || m.phase !== 'lobby' || look.y > -0.12) return
      const d = (a.y - origin.y) / look.y
      if (d <= 0 || d > 7) return
      const next = dot(tmp.copy(origin).addScaledVector(look, d).sub(a))
      if (!corner) {
        corner = next
        el('wallAR').textContent = 'End cover'
        return
      }
      const walls: [typeof next, typeof next][] = m.walls.map(({ a, b }) => [
        [a.x, 0, a.z],
        [b.x, 0, b.z],
      ])
      if (walls.length < 16) act({ type: 'cover', walls: [...walls, [corner, next]] })
      corner = undefined
      el('wallAR').textContent = 'Mark cover'
    }
    el('undoAR').onclick = () => {
      corner = undefined
      el('wallAR').textContent = 'Mark cover'
      act({ type: 'cover', walls: [] })
    }
  }
  const loseTracking = () => {
    if (!vision) return
    supply.hidden = el('wallAR').hidden = el('undoAR').hidden = true
    if (lastPose) act({ type: 'lost' })
    lastPose = 0
    frag.hidden = el('meters').hidden = true
    for (const mesh of bombs) mesh.visible = false
  }
  const reset = () => {
    loseTracking()
    effects?.clear()
    corner = undefined
    el('wallAR').textContent = 'Mark cover'
    gear?.reset()
    el('meters').hidden = true
    discard()
    if (axis && vision && !useDuel.getState().state?.players[useDuel.getState().state!.i].mismatch)
      act({ type: 'leave' })
    drone.g.visible = false
    firing = false
    release()
    waves = new AnchoredWaves(selected, true)
    patrol.reset()
    scan.reset()
    rotors(0, 0)
    surfaces.clear()
    a = axis = undefined
    ready = false
    cube.visible = false
    mark.textContent = mode === 'drone' ? 'Place drone' : 'Mark A'
  }
  reset()
  overlay.hidden = false
  session.addEventListener('end', () => {
    discard()
    gear?.hide()
    trigger.removeEventListener('pointerdown', press)
    trigger.removeEventListener('lostpointercapture', release)
    el('aimAR').hidden = true
    el('aimAR').textContent = 'Aim'
    if (vision) {
      el('wallAR').onclick = el('undoAR').onclick = null
      supply.hidden = el('wallAR').hidden = el('undoAR').hidden = true
      frag.onclick = null
      frag.hidden = true
      frag.disabled = false
    }
    el('meters').hidden = true
    for (const mesh of bombs) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    vision?.dispose()
    furniture?.dispose()
    if (vision) act({ type: 'leave' })
    rotors(0, 0)
    overlay.hidden = true
    xrActive = false
    if (innerWidth > innerHeight && (mode !== 'drone' || useLab.getState().code)) panel.showModal()
    else socket.disconnect()
    renderer.setAnimationLoop(null)
    for (const obj of [cube, ring]) {
      obj.geometry.dispose()
      obj.material.dispose()
    }
    renderer.dispose()
    renderer.forceContextLoss()
  })
  try {
    renderer.xr.enabled = true
    renderer.xr.setReferenceSpaceType('local')
    await renderer.xr.setSession(session)
    const space = renderer.xr.getReferenceSpace()!
    space.addEventListener('reset', reset)
    const viewer = await session.requestReferenceSpace('viewer')
    const source = await session.requestHitTestSource!({ space: viewer })
    if (!source) throw Error('No surface detection')

    el('shift').onclick = (e) => {
      if (mode === 'cube') move()
      else if (axis && e.detail === 0) firing = true
    }
    mark.onclick = () => {
      if (vision && useDuel.getState().state?.phase === 'over') {
        act({ type: 'again' })
        return
      }
      if (axis) {
        reset()
        return
      }
      if (!ready || (vision && !vision.ready)) return
      if (!a) {
        place = true
        a = ring.position.clone()
        if (mode === 'drone') {
          axis = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion).setY(0)
          if (axis.lengthSq() < 0.01) axis.set(1, 0, 0)
          axis.normalize()
          mark.textContent = 'Reset'
          return
        }
        mark.textContent = 'Mark B'
        return
      }
      const delta = ring.position.clone().sub(a)
      if (Math.abs(delta.y) > 0.08 || delta.setY(0).length() < 0.4) return
      const baseline = delta.length()
      axis = delta.normalize()
      mark.textContent = 'Reset'
      perp.crossVectors(axis, new T.Vector3(0, 1, 0))
      if (vision) act({ type: 'ready', mode: 'room', weapon, baseline })
    }
    let previous = 0,
      frames = 0,
      fps = 0
    renderer.setAnimationLoop((now, frame) => {
      if (!frame) return
      if (paused()) {
        previousFrame = now
        return
      }
      if (innerHeight >= innerWidth) {
        void session.end()
        return
      }
      if (place) {
        place = false
        const id = token
        if (a && frame.createAnchor)
          void frame
            .createAnchor(new XRRigidTransform({ x: a.x, y: a.y, z: a.z }), space)
            .then((value) => {
              if (id === token) anchor = value
              else value.delete()
            })
            .catch(() => {})
      }
      const anchored = anchor ? frame.getPose(anchor.anchorSpace, space) : null
      if (anchored && a) a.setFromMatrixPosition(viewMatrix.fromArray(anchored.transform.matrix))
      const current = frame.getViewerPose(space)
      const pose =
        (!anchor || anchored) && !current?.emulatedPosition && session.visibilityState === 'visible'
          ? current
          : null
      const hit = pose && !axis ? frame.getHitTestResults(source)[0]?.getPose(space) : null
      ready = ring.visible = !!hit
      if (hit) {
        ring.position.setFromMatrixPosition(ring.matrix.fromArray(hit.transform.matrix))
        if (mode !== 'cube' && pose) {
          const height = pose.transform.position.y - ring.position.y
          const up = hit.transform.matrix[5]
          ready = ring.visible = up > 0.94 && height > 0.55 && height < 2.35
          if (mode === 'drone' && scan.accept(now, height, up)) mark.click()
        }
      } else scan.reset()
      cube.visible = mode === 'cube' && !!(pose && a && axis)
      const { step, count } = useLab.getState()
      if (axis && a) {
        cube.position.copy(a).addScaledVector(axis, step * 0.1)
        cube.position.y += 0.06
      }
      const view = pose?.views[0]
      hold.visible = !!(view && a && axis && mode !== 'cube' && now >= safeAfter)
      const dt = Math.min(0.1, (now - previousFrame) / 1000)
      if (!hold.visible) {
        release()
        firing = false
      }
      firing = (firing || held) && now >= nextShot
      if (view && hold.visible) {
        const step = (dt * 1000) / (spec.ads + (brake ? 35 : 0))
        ads = T.MathUtils.clamp(ads + (aiming && !waves.reload ? step : -step), 0, 1)
        kick *= Math.exp(-dt * 13)
        hold.position.copy(view.transform.position as unknown as T.Vector3)
        const q = view.transform.orientation
        hold.quaternion.set(q.x, q.y, q.z, q.w)
        viewGun.position.set(
          (1 - ads) * 0.09,
          T.MathUtils.lerp(-0.108, -window.homefrag.game.guns[selected].sight, ads),
          -0.42 + 0.025 * kick,
        )
        const match = useDuel.getState().state
        const left =
          mode === 'drone'
            ? waves.reload
            : match
              ? Math.max(0, (match.players[match.i].reload - match.now) / 1000)
              : 0
        if (mode === 'room' && loading !== left > 0) {
          loading = left > 0
          if (loading) sfx.reloadOut()
          else sfx.reloadIn()
        }
        if (
          mode === 'room' &&
          match &&
          loading &&
          spec.model === 'haymaker' &&
          match.players[match.i].ammo > rig.ammo
        )
          sfx.reloadIn()
        elapsed += dt
        rig.ammo = mode === 'drone' ? waves.ammo : (match?.players[match.i].ammo ?? spec.mag)
        articulate(rig, elapsed, left ? 1 - Math.min(1, left / reloadSeconds(spec)) : 0)
        const dip =
          (spec.model === 'haymaker' ? 0.21 : 1) *
          Math.sin(Math.PI * Math.min(1, left / reloadSeconds(spec)))
        viewGun.position.y += 0.15 * dip
        viewGun.position.z -= 0.134 * dip
        viewGun.rotation.set(
          kick * 0.075 + 0.15 * dip,
          (1 - ads) * 0.16 + dip * 0.48,
          (1 - ads) * -0.06 - 1.12 * dip,
        )
        gear?.pose(viewGun, hold.quaternion, dt, ads)
      }
      previousFrame = now
      if (!hold.visible) rotors(0, 0)
      if (!pose) {
        loseTracking()
        gear?.hide()
        gate.reset()
        firing = false
        drone.g.visible = false
      }
      if (view && a && axis) {
        origin.setFromMatrixPosition(viewMatrix.fromArray(view.transform.matrix))
        look.set(0, 0, -1).transformDirection(viewMatrix)
        proj.fromArray(view.projectionMatrix).multiply(viewMatrix.invert())
        let depth: XRCPUDepthInformation | null | undefined
        try {
          if (session.depthUsage === 'cpu-optimized') depth = frame.getDepthInformation(view)
        } catch {
          depth = undefined
        }
        if (
          lastFrame &&
          now - lastFrame < 200 &&
          origin.distanceTo(lastPosition) > 0.04 + (now - lastFrame) * 0.0025
        )
          safeAfter = now + 1200
        lastPosition.copy(origin)
        lastFrame = now
        if (depth && now - scanTime > 120) {
          scanTime = now
          surfaces.trim(now)
          inverse.copy(proj).invert()
          const samples: { u: number; v: number; point: T.Vector3 }[] = []
          if (mode === 'drone' && cameraFor(view) && !furniture) furniture = new Vision(true)
          const collect = furniture?.ready && !furniture.result && now - furniture.last >= 480
          for (let x = 1; x < 26; x++)
            for (let y = 1; y < 20; y++) {
              const u = x / 26,
                v = y / 20,
                d = depthAt(depth, u, v)
              if (d > 0.2 && d < 6) {
                worldPoint
                  .set(2 * u - 1, 1 - 2 * v, 0.5)
                  .applyMatrix4(inverse)
                  .sub(origin)
                  .normalize()
                  .multiplyScalar(rayDistance(d, worldPoint.dot(look)))
                  .add(origin)
                if (collect && worldPoint.y > a.y + 0.2 && worldPoint.y < a.y + 1.6)
                  samples.push({ u, v, point: worldPoint.clone() })
                stairs.sample(worldPoint, origin, a.y, look)
                if (mode !== 'drone' || worldPoint.y > a.y + 0.1) surfaces.observe(worldPoint, now)
              }
            }
          if (collect && samples.length) {
            const generation = token,
              floor = a.y
            furniture!.detect(renderer, view, now, (objects) => {
              if (token !== generation || performance.now() - now > 850) return
              for (const box of objects) {
                const inside = samples.filter(
                  (s) =>
                    Math.abs(s.u - box.x - box.width / 2) < 0.32 * box.width &&
                    Math.abs(s.v - box.y - box.height / 2) < 0.32 * box.height,
                )
                if (inside.length < 4) continue
                spotted = box.name
                lastSeen = now
                // Fill only under observed furniture surfaces. No geometry is
                // inferred for a wall-mounted display or outside the box.
                if (box.name === 'tv') continue
                for (const { point } of inside) {
                  if (point.y - floor > 1.25) continue
                  for (let y = floor + 0.12; y < point.y - 0.1; y += 0.1)
                    surfaces.observe({ x: point.x, y, z: point.z }, now)
                }
              }
            })
          }
          stairs.finish(now)
        }
        const unsafe = stairs.warning(now) || gear?.unsafe(origin, now)
        if (now < safeAfter || unsafe) {
          loseTracking()
          hold.visible = false
          release()
          gate.reset()
          firing = false
          drone.g.visible = false
          gear?.hide()
          report = unsafe
            ? 'Watch your step · return to a level area or reset'
            : 'Slow down · tracking paused'
        } else if (mode === 'drone') {
          const model = fleet.get(waves.kind) ?? makeDrone(waves.kind)
          if (model !== drone) {
            drone.g.visible = false
            drone = model
            fleet.set(waves.kind, model)
            scene.add(drone.g)
          }
          const enemy = waves.enemy
          const pos = drone.g.position
          const active = patrol.update(
            drone.g,
            dt,
            a,
            axis,
            origin,
            enemy.radius,
            enemy.drift,
            waves.health > 0,
            surfaces,
            now,
          )
          for (const r of drone.rotors) r.rotation.y += dt * 28
          ndc.copy(pos).applyMatrix4(proj)
          const distance = origin.distanceTo(pos),
            forward = tmp.copy(pos).sub(origin).dot(look)
          const inView = forward > 0 && Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1
          const surface = inView ? depthAt(depth, 0.5 + 0.5 * ndc.x, 0.5 - 0.5 * ndc.y) : 0
          drone.g.visible =
            waves.hp > 0 &&
            active &&
            inView &&
            (!surface || forward < surface + 0.07) &&
            !surfaces.blocked(origin, pos, now)
          const before = waves.hp,
            attack = waves.attack
          gear?.update(waves, dt, a, axis, origin, look, proj, pos, firing, (p) =>
            surfaces.blocked(origin, p, now),
          )
          waves.tick(dt, drone.g.visible)
          el('meters').hidden = false
          if (before > waves.hp) {
            sfx.zap(0)
            hurt()
          }
          if (attack > enemy.charge && waves.attack <= enemy.charge) sfx.charge(0)
          rotors(
            waves.hp && waves.health ? (drone.g.visible ? 0.25 : 0.09) / Math.max(1, distance) : 0,
            tmp
              .copy(pos)
              .sub(origin)
              .normalize()
              .dot(worldPoint.set(1, 0, 0).applyQuaternion(hold.quaternion)),
          )
          const hit = firing
            ? gear?.fire(
                waves,
                viewGun,
                window.homefrag.game.guns[selected].muzzle,
                origin,
                look,
                hold.quaternion,
                pos,
                drone.g.visible,
                ads,
                kick,
              )
            : null
          if (hit != null) {
            reportShot(spec.model, mode === 'drone')
            kick = spec.kick * (brake ? 0.8 : 1)
            elapsed = 0
            nextShot = now + 60000 / spec.rpm
            if (hit) {
              patrol.impact(origin, look, enemy.radius)
              sfx.hit()
              if (!waves.health) {
                sfx.boom(Math.max(-1, Math.min(1, ndc.x)))
              }
            }
            if (!waves.ammo && waves.load()) sfx.reloadOut()
          }
          meters(waves.hp, waves.ammo, spec.mag, waves.reload)
          if (!waves.hp) hold.visible = false
          report = waves.hp
            ? (spotted && now - lastSeen < 1600 ? spotted + ' · ' : '') +
              'Wave ' +
              waves.wave +
              ' · ' +
              (waves.reload ? 'Reloading' : waves.reserve + ' spare') +
              ' · ' +
              waves.enemy.name +
              ' ' +
              distance.toFixed(1) +
              ' m' +
              (depth ? ' · Depth' : ' · No depth') +
              ' · ' +
              waves.score +
              ' pts' +
              (drone.g.visible && waves.attack < enemy.charge ? ' · Incoming!' : '')
            : 'Run over · ' + waves.score + ' pts'
        }
        if (vision && !unsafe && now >= safeAfter) {
          const { state: m, damage } = useDuel.getState()
          const me = m?.players[m.i]
          const index = m
            ? opponent(m.players, m.format, m.i, m.now, dot(tmp.copy(origin).sub(a)), dot(look))
            : -1
          const other = m?.players[index]
          if (now - lastPose >= 50) {
            act({ type: 'pose', p: dot(tmp.copy(origin).sub(a)), dir: dot(look) })
            lastPose = now
          }
          const enemy = other?.pose
          const active =
            m && !m.paused && me && me.hp > 0 && m.phase === 'fight' && m.now >= m.start
          frag.hidden = !active
          el('meters').hidden = !m || m.phase !== 'fight'
          if (m && me) {
            mark.textContent = m.phase === 'over' ? (me.again ? 'Waiting…' : 'Play again') : 'Reset'
            el('wallAR').hidden = el('undoAR').hidden =
              m.i !== 0 || m.phase !== 'lobby' || !me.ready
            surfaces.walls = m.walls.map((w) => {
              const toWorld = (p: typeof w.a) =>
                a!.clone().addScaledVector(axis!, p.x).addScaledVector(perp, p.z)
              return { a: toWorld(w.a), b: toWorld(w.b), height: w.height }
            })
            tmp.copy(a).addScaledVector(axis, 0.56)
            tmp.y += 0.14
            ndc.copy(tmp).applyMatrix4(proj)
            supply.hidden =
              !active ||
              m.now < m.supplyAt ||
              Math.abs(ndc.z) > 1 ||
              Math.abs(ndc.x) > 0.92 ||
              Math.abs(ndc.y) > 0.9 ||
              surfaces.blocked(origin, tmp, now)
            supply.style.left = 50 + ndc.x * 50 + '%'
            supply.style.top = 50 - ndc.y * 50 + '%'
            supply.textContent = '▥ ' + me.spare + ' spare'
            collecting =
              !supply.hidden && Math.hypot((ndc.x * innerWidth) / innerHeight, ndc.y) < 0.12
                ? collecting + dt
                : 0
            if (collecting > 0.38) {
              act({ type: 'pickup' })
              collecting = 0
            }
            meters(me.hp, me.ammo, spec.mag, me.reload, 500)
            if (me.hp < previousHp) {
              sfx.zap(0)
              hurt()
            }
            previousHp = me.hp
            frag.textContent = 'Frag ×' + me.frags
            frag.disabled = !me.frags || !!me.reload
            for (const [j, mesh] of bombs.entries()) {
              const shot = m.projectiles.find((s) => s.owner === j)
              mesh.visible = !!shot
              if (shot) {
                const { x, y, z } = shot.sim.p
                mesh.position.copy(a).addScaledVector(axis, x).addScaledVector(perp, z)
                mesh.position.y += y
                mesh.visible = !surfaces.blocked(origin, mesh.position, now)
              }
            }
            effects?.update(dt, a.y + 0.02, surfaces, now)
            for (const blast of m.blasts) {
              if (blast.at <= seenBlasts || m.now - blast.at > 500) continue
              tmp.copy(a).addScaledVector(axis, blast.p.x).addScaledVector(perp, blast.p.z)
              tmp.y += blast.p.y
              if (!surfaces.blocked(origin, tmp, now)) effects?.explode(tmp, 0xff9148, 1.55)
              sfx.boom(
                tmp
                  .sub(origin)
                  .normalize()
                  .dot(worldPoint.set(1, 0, 0).applyQuaternion(hold.quaternion)),
              )
            }
            seenBlasts = m.now
          }
          if (
            active &&
            !enemy &&
            firing &&
            me.ammo &&
            (!me.reload || spec.model === 'haymaker') &&
            m.now >= me.cool
          ) {
            reportShot(spec.model, mode === 'drone')
            kick = spec.kick * (brake ? 0.8 : 1)
            elapsed = 0
            nextShot = now + 60000 / spec.rpm
            act({ type: 'fire', zone: 'miss', depth: 0, x: 0.5, y: 0.5, age: 0 })
          }
          const live = active && enemy && m.now - enemy.at < 250
          report = !m
            ? 'Disconnected'
            : m.paused
              ? 'Reconnecting…'
              : m.phase === 'over'
                ? side(m.format, m.winner) === side(m.format, m.i)
                  ? 'Victory · ' + me?.score + ' pts'
                  : 'Defeat · ' + me?.score + ' pts'
                : !live
                  ? m.phase === 'lobby'
                    ? me?.mismatch
                      ? 'Marks differ · Reset and match the same A and B'
                      : 'Waiting for calibration'
                    : !me?.hp
                      ? 'Eliminated · waiting for next round'
                      : m.phase === 'break'
                        ? 'Round complete'
                        : 'Scan for a clear opponent · ' + me.hp + ' HP'
                  : me.hp +
                    ' HP · ' +
                    me.ammo +
                    ' rounds · ' +
                    me.wins +
                    '–' +
                    other!.wins +
                    (damage ? ' · +' + damage : '')
          if (live && view) {
            const [x, y, z] = enemy.p
            tmp.copy(a).addScaledVector(axis, x).addScaledVector(perp, z)
            tmp.y += y
            const dist = tmp.distanceTo(origin)
            const front = look.dot(ndc.copy(tmp).sub(origin)) > 0
            ndc.copy(tmp).applyMatrix4(proj)
            const visible = front && Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1
            const fire =
              firing && me.ammo > 0 && (!me.reload || spec.model === 'haymaker') && m.now >= me.cool
            const surface = depthAt(depth, 0.5, 0.5),
              generation = gate.generation,
              round = m.round,
              targetIndex = index
            const submit = (zone: import('../../../packages/sim/duel.ts').Zone) => {
              const state = useDuel.getState().state,
                clock = performance.now()
              if (
                generation !== gate.generation ||
                state?.round !== round ||
                state.i !== m.i ||
                targetIndex < 0 ||
                state.phase !== 'fight' ||
                session.visibilityState !== 'visible'
              )
                return
              act({
                type: 'fire',
                targetIndex,
                shirt: other?.shirt,
                x: 0.5,
                y: 0.5,
                zone: gate.valid(generation, now, clock, surface, dist) ? zone : 'miss',
                age: Math.min(10000, Math.max(0, clock - now)),
                depth: surface,
              })
            }
            let queued = false
            if (visible && cameraFor(view)) {
              try {
                queued = !!vision.sample(
                  renderer,
                  view,
                  now,
                  ndc,
                  dist,
                  other?.shirt,
                  fire ? submit : undefined,
                )
              } catch {
                vision.ready = false
                vision.status = 'Vision unavailable'
              }
            }
            if (fire) {
              reportShot(spec.model)
              kick = spec.kick * (brake ? 0.8 : 1)
              elapsed = 0
              nextShot = now + 60000 / spec.rpm
              if (!queued) submit('miss')
            }
            report +=
              ' · ' +
              (!cameraFor(view)
                ? 'Camera unavailable'
                : !depth
                  ? 'Depth unavailable'
                  : vision.status)
          }
        }
      }
      firing = false
      frames++
      if (now - previous > 500) {
        fps = Math.round((frames * 1000) / (now - previous))
        frames = 0
        previous = now
        const camera = pose?.views[0] as (XRView & { camera?: unknown }) | undefined
        hint.textContent =
          (!pose
            ? 'Tracking lost'
            : vision && !vision.ready
              ? vision.status
              : axis
                ? mode === 'cube'
                  ? step * 10 + ' cm · ' + count + ' linked'
                  : report
                : !ready
                  ? 'Scan a clear floor slowly'
                  : a
                    ? 'B ≥ 40 cm away, same height'
                    : mode === 'drone'
                      ? 'Hold over the floor for 3s or tap Place drone'
                      : 'Aim ring at A') +
          (axis ? (anchor ? ' · Anchor' : ' · Local') : '') +
          ' · ' +
          fps +
          ' FPS' +
          (mode === 'room' ? ' · camera ' + (camera?.camera ? 'available' : 'unavailable') : '') +
          ' '
      }
      renderer.render(scene, cam)
    })
  } catch (err) {
    await session.end()
    throw err
  }
}
