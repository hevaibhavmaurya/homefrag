import { cameraDuel } from './cameraDuel.ts'
import { RoomGear } from './roomGear.ts'
import { Patrol, FloorScan } from './flight.ts'
import { bindSights, meters, roomPause, hurt } from './controls.ts'
import { articulate } from './arsenal.ts'
import { alternative } from './alternative.ts'
import { Surfaces } from '../../../packages/roommap/surfaces.ts'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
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
  i: number
  now: number
}
const useDuel = create(() => ({ state: null as State | null, damage: 0 }))
const act = (event: Action) => socket.emit('action', event)
let dmgTimer = 0,
  weapon = 3

const el = (id: string) => document.getElementById(id)!
const panel = el('panel') as HTMLDialogElement
const useLab = create(() => ({ code: '', count: 0, step: 0, error: '', ar: false, busy: false }))
const update = useLab.setState
const socket = io({ autoConnect: false, reconnection: false, timeout: 5000 })
socket.on('duel', (state: State) => useDuel.setState({ state }))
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
socket.on('disconnect', () => useDuel.setState({ state: null }))
socket.on('state', ({ code, count, step }) => update({ code, count, step, busy: false, error: '' }))
socket.on('disconnect', () =>
  update({ code: '', count: 0, busy: false, error: 'Disconnected. Pair again.' }),
)
socket.on('connect_error', () =>
  update({ busy: false, error: 'Pairing server unavailable. Local preview only.' }),
)
socket.on('denied', () => update({ busy: false, error: 'Room missing or full. Check the code.' }))
function pair(code: string, format: Format = 'duel') {
  update({ busy: true, error: '' })
  if (socket.connected) socket.emit('pair', { code, format })
  else {
    socket.off('connect')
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
    () => (useLab.getState().count === 2 ? useDuel.getState().state : null),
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
  if (count !== 2) stopCamera?.()
})
socket.on('disconnect', () => stopCamera?.())
panel.onclose = () => {
  if (xrActive) return
  stopCamera?.()
  socket.disconnect()
  update({ code: '', count: 0, step: 0, busy: false, error: '' })
}
function Match({ state: m }: { state: State }) {
  const damage = useDuel((s) => s.damage)
  const me = m.players[m.i],
    other = m.players[1 - m.i],
    time = m.now - m.start,
    t = target(time)
  const live = m.phase === 'fight' && time >= 0
  const label =
    m.phase === 'over'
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
          sfx.chatter()
        }}
      >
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
  const [selected, select] = useState(weapon)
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
            : 'Group matches require WebXR and depth'}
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
              {i === m.i ? '· You ' : ''}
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
          {duel && (
            <>
              {(!friend?.ready || friend.ready === 'camera') && local?.ready !== 'range' && (
                <button id="cameraReady" disabled={busy} onClick={prepareCamera}>
                  {local?.ready === 'camera'
                    ? 'Ready ✓'
                    : busy
                      ? 'Starting camera…'
                      : 'Ready · Camera 1v1'}
                </button>
              )}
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
                  : 'Allow camera access on both phones. The countdown starts automatically. Centre your friend and tap Fire. Only play with one consenting friend in view.'}
              </p>
            </>
          )}
          {ar && (!duel || location.search.includes('test=arena')) && (
            <button onClick={() => launch('room')}>Enter depth match</button>
          )}
          {!duel && (
            <p>
              All players need WebXR and depth. Enter the match and mark the same floor points A and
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
    optionalFeatures: mode === 'room' ? ['anchors'] : ['anchors', 'depth-sensing'],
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
  const viewGun = window.homefrag.game.guns[selected].g.clone()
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
  const loseTracking = () => {
    if (!vision) return
    if (lastPose) act({ type: 'lost' })
    lastPose = 0
    frag.hidden = el('meters').hidden = true
    for (const mesh of bombs) mesh.visible = false
  }
  const reset = () => {
    loseTracking()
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
                if (mode !== 'drone' || worldPoint.y > a.y + 0.1) surfaces.observe(worldPoint, now)
              }
            }
        }
        const unsafe = gear?.unsafe(origin, now)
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
            ? 'Wave ' +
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
        if (vision && now >= safeAfter) {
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
          const active = m && me && me.hp > 0 && m.phase === 'fight' && m.now >= m.start
          frag.hidden = !active
          el('meters').hidden = !m || m.phase !== 'fight'
          if (m && me) {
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
            for (const blast of m.blasts) {
              if (blast.at <= seenBlasts || m.now - blast.at > 500) continue
              tmp.copy(a).addScaledVector(axis, blast.p.x).addScaledVector(perp, blast.p.z)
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
            : m.phase === 'over'
              ? side(m.format, m.winner) === side(m.format, m.i)
                ? 'Victory'
                : 'Defeat'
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
                queued = !!vision.sample(renderer, view, now, ndc, dist, fire ? submit : undefined)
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
          // Only matches request camera-access, so elsewhere it would always read unavailable.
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
