import { alternative } from './alternative.ts'
import { Surfaces } from '../../../packages/roommap/surfaces.ts'
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { create } from 'zustand'
import { io } from 'socket.io-client'
import './menu.css'
import { target, type Duel } from '../../../packages/sim/duel.ts'
import { GUNS } from '../../../packages/content/index.ts'
import type { Action } from '../../../packages/protocol/index.ts'
import { initAudio, sfx } from './audio.ts'
import { useEffect } from 'react'
type State = Pick<Duel, 'players' | 'phase' | 'round' | 'start' | 'winner'> & { i: number; now: number }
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
function pair(code: string) {
  update({ busy: true, error: '' })
  if (socket.connected) socket.emit('pair', code)
  else {
    socket.off('connect')
    socket.once('connect', () => socket.emit('pair', code))
    socket.connect()
  }
}
function move() {
  const { code, step } = useLab.getState()
  if (code) socket.emit('move')
  else update({ step: (step + 1) % 5 })
}
useLab.subscribe(({ step }) => (el('box').style.translate = (step - 2) * 18 + 'px'))
el('lab').onclick = async () => {
  panel.showModal()
  update({ ar: !!(await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) })
}
panel.onclose = () => {
  if (xrActive) return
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
          if (!live || !me.ammo || me.reload) return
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
  initAudio()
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
        panel.showModal()
      },
    )
    return
  }
  startXR(mode).catch(() =>
    update({ error: 'AR needs hit testing, screen overlay and permission. Check this device.' }),
  )
}
function Controls() {
  const [selected, select] = useState(weapon)
  const m = useDuel((s) => s.state)
  useEffect(() => {
    el('preview').hidden = !!m && m.phase !== 'lobby'
    el('title').textContent = m && m.phase !== 'lobby' ? 'Duel' : 'Duo / AR'
  }, [m?.phase])

  const [input, set] = useState('')
  const { code, count, step, error, ar, busy } = useLab()
  if (m && m.phase !== 'lobby' && m.players[m.i].ready === 'range') return <Match state={m} />
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {ar ? 'WebXR available' : 'Screen preview · WebXR unavailable'} · {step * 10} cm
      </div>
      <p id="status">
        {error ||
          (code ? code + '  ·  ' + count + '/2 connected' : 'Create a room or join with four letters.')}
      </p>
      {!code && (
        <div className="flex gap-2">
          <button disabled={busy} onClick={() => pair('')}>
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
      {count === 2 && (
        <>
          <label>
            Loadout{' '}
            <select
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
          <button
            id="duel"
            onClick={() => {
              initAudio()
              act({ type: 'ready', mode: 'range', weapon })
            }}
          >
            {m?.players[m.i].ready === 'range' ? 'Waiting for rival…' : 'Target duel'}
          </button>
          <div>Tap the moving target to drain rival HP. First to two rounds wins.</div>
        </>
      )}
      <button onClick={move}>{step === 4 ? 'Reset cube' : 'Move cube +10 cm'}</button>{' '}
      {ar && (
        <>
          <button onClick={() => launch('cube')}>AR cube</button>{' '}
          <button onClick={() => launch('drone')}>AR drone</button>{' '}
          {count === 2 && <button onClick={() => launch('room')}>AR duel · test</button>}
        </>
      )}
      {!ar && navigator.maxTouchPoints > 0 && isSecureContext && (
        <div>
          <button onClick={() => launch('cube')}>Try AR cube</button>{' '}
          <button onClick={() => launch('drone')}>Try AR drone</button>
          <small style={{ display: 'block' }}>
            8th Wall © Niantic Spatial ·{' '}
            <a style={{ color: '#ffce37' }} target="_blank" rel="noreferrer" href="/xr/LICENSE">
              License and warranty disclaimer
            </a>
          </small>
        </div>
      )}
      <p>
        {ar
          ? 'Drone mode uses one mark. For cube or duel, mark the same two points at least 40 cm apart in order. Use a clear, level room. AR duel requires camera and depth on both devices.'
          : 'Move the cube on both screens to check pairing. Target duel works without a camera.'}
      </p>
      <button onClick={() => panel.close()}>Back</button>
    </>
  )
}
createRoot(el('controls')).render(<Controls />)

import * as T from 'three'
import { Vision, cameraFor } from './vision.ts'
import { depthAt } from '../../../packages/roommap/depth.ts'
import { makeDrone } from './models.ts'
let xrActive = false

async function startXR(mode: 'cube' | 'drone' | 'room') {
  const overlay = el('overlay'),
    hint = el('hint'),
    mark = el('mark')
  const session = await navigator.xr!.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test', 'dom-overlay'],
    optionalFeatures: mode === 'room' ? ['camera-access', 'depth-sensing'] : ['depth-sensing'],
    depthSensing: {
      usagePreference: ['cpu-optimized'],
      dataFormatPreference: ['luminance-alpha', 'float32'],
    },
    domOverlay: { root: overlay },
  })
  xrActive = true
  panel.close()
  const renderer = new T.WebGLRenderer({ alpha: true })
  const vision = mode === 'room' ? new Vision() : undefined
  const surfaces = new Surfaces(),
    inverse = new T.Matrix4(),
    worldPoint = new T.Vector3(),
    lastPosition = new T.Vector3()
  let scanTime = 0,
    safeAfter = 0,
    lastFrame = 0
  let firing = false,
    points = 0,
    report = '',
    lastPose = 0,
    health = 80,
    respawn = 0
  const drone = makeDrone('gnat'),
    light = new T.HemisphereLight(0xfff8dd, 0xb1c7eb, 2.6)
  el('shift').textContent = mode === 'cube' ? 'Move' : 'Fire'
  el('reloadAR').hidden = mode !== 'room'
  el('reloadAR').onclick = () => act({ type: 'reload' })
  el('reticle').hidden = false
  const origin = new T.Vector3(),
    look = new T.Vector3(),
    perp = new T.Vector3(),
    tmp = new T.Vector3(),
    ndc = new T.Vector3(),
    viewMatrix = new T.Matrix4(),
    proj = new T.Matrix4()
  const dot = (v: T.Vector3): [number, number, number] => [v.dot(axis!), v.y, v.dot(perp)]

  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera()
  const cube = new T.Mesh(new T.BoxGeometry(0.12, 0.12, 0.12), new T.MeshNormalMaterial())
  const ring = new T.Mesh(
    new T.RingGeometry(0.025, 0.034, 32),
    new T.MeshBasicMaterial({ color: 0xffcc22, side: T.DoubleSide }),
  )
  ring.rotation.x = -Math.PI / 2
  scene.add(cube, ring, drone.g, light)
  drone.g.visible = false
  let a: T.Vector3 | undefined,
    axis: T.Vector3 | undefined,
    ready = false
  const reset = () => {
    if (axis && vision) act({ type: 'leave' })
    drone.g.visible = false
    firing = false
    surfaces.cells.clear()
    a = axis = undefined
    ready = false
    cube.visible = false
    mark.textContent = 'Mark A'
  }
  reset()
  overlay.hidden = false
  session.addEventListener('end', () => {
    vision?.dispose()
    if (vision) act({ type: 'leave' })
    drone.g.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.dispose()
    })
    overlay.hidden = true
    xrActive = false
    panel.showModal()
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
    el('exit').onclick = () => session.end()
    el('shift').onclick = () => {
      if (mode === 'cube') move()
      else if (axis) firing = true
    }
    mark.onclick = () => {
      if (axis) {
        reset()
        return
      }
      if (!ready) return
      if (!a) {
        a = ring.position.clone()
        if (mode === 'drone') {
          axis = new T.Vector3(1, 0, 0)
          mark.textContent = 'Reset'
          return
        }
        mark.textContent = 'Mark B'
        return
      }
      const delta = ring.position.clone().sub(a)
      if (Math.abs(delta.y) > 0.08 || delta.setY(0).length() < 0.4) return
      axis = delta.normalize()
      mark.textContent = 'Reset'
      perp.crossVectors(axis, new T.Vector3(0, 1, 0))
      if (vision) act({ type: 'ready', mode: 'room', weapon })
    }
    let previous = 0,
      frames = 0,
      fps = 0
    renderer.setAnimationLoop((now, frame) => {
      if (!frame) return
      const pose = frame.getViewerPose(space)
      const hit = pose && !axis ? frame.getHitTestResults(source)[0]?.getPose(space) : null
      ready = ring.visible = !!hit
      if (hit) ring.position.setFromMatrixPosition(ring.matrix.fromArray(hit.transform.matrix))
      cube.visible = mode === 'cube' && !!(pose && a && axis)
      const { step, count } = useLab.getState()
      if (axis && a) {
        cube.position.copy(a).addScaledVector(axis, step * 0.1)
        cube.position.y += 0.06
      }
      const view = pose?.views[0]
      if (!pose) {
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
                  .multiplyScalar(d)
                  .add(origin)
                surfaces.observe(worldPoint, now)
              }
            }
        }
        if (now < safeAfter) {
          firing = false
          drone.g.visible = false
          report = 'Slow down · tracking paused'
        } else if (mode === 'drone') {
          if (now >= respawn && health <= 0) health = 80
          const pos = drone.g.position
            .copy(a)
            .addScaledVector(axis, points ? 0.18 * Math.sin(now * 0.0016) : 0)
          pos.y += 0.32 + (points ? 0.06 * Math.sin(now * 0.003) : 0)
          if (points) drone.g.lookAt(origin)
          for (const r of drone.rotors) r.rotation.y += 0.44
          ndc.copy(pos).applyMatrix4(proj)
          const distance = origin.distanceTo(pos),
            surface = depthAt(depth, 0.5 + 0.5 * ndc.x, 0.5 - 0.5 * ndc.y)
          drone.g.visible =
            health > 0 && (surface ? distance < surface + 0.07 : !surfaces.blocked(origin, pos, now))
          if (firing) {
            sfx.sidekick()
            if (
              drone.g.visible &&
              tmp.copy(pos).sub(origin).dot(look) > 0 &&
              tmp.cross(look).length() < 0.21
            ) {
              health -= 40
              sfx.hit()
              if (health <= 0) {
                respawn = now + 1250
                points += 100
                sfx.boom(0)
              }
            }
          }
          report =
            points +
            ' pts · ' +
            health +
            ' HP · ' +
            distance.toFixed(1) +
            ' m · ' +
            (depth ? 'Depth' : 'No depth')
        }
        if (vision && now >= safeAfter) {
          const { state: m, damage } = useDuel.getState()
          const me = m?.players[m.i],
            other = m?.players[1 - m.i]
          if (now - lastPose >= 50) {
            act({ type: 'pose', p: dot(tmp.copy(origin).sub(a)), dir: dot(look) })
            lastPose = now
          }
          const enemy = other?.pose
          const live =
            m && me && m.phase === 'fight' && m.now >= m.start && enemy && m.now - enemy.at < 250
          report = !m
            ? 'Disconnected'
            : m.phase === 'over'
              ? m.winner === m.i
                ? 'Victory'
                : 'Defeat'
              : !live
                ? 'Waiting for both AR players'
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
            if (visible && cameraFor(view)) {
              try {
                vision.sample(renderer, view, now, ndc, dist, firing)
              } catch {
                vision.ready = false
                vision.status = 'Vision unavailable'
              }
            }
            const surface = depthAt(depth, 0.5, 0.5)
            if (firing && me.ammo > 0 && !me.reload) {
              const age = now - vision.at
              const valid =
                visible &&
                vision.ready &&
                cameraFor(view) &&
                surface > 0 &&
                Math.abs(surface - dist) < 0.6 &&
                age >= 0 &&
                age <= 400
              sfx.chatter()
              act({
                type: 'fire',
                x: 0.5,
                y: 0.5,
                zone: valid ? vision.zone : 'miss',
                age: Math.min(10000, Math.max(0, age)),
                depth: surface,
              })
            }
            report +=
              ' · ' +
              (!cameraFor(view) ? 'Camera unavailable' : !depth ? 'Depth unavailable' : vision.status)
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
            : axis
              ? mode === 'cube'
                ? step * 10 + ' cm · ' + count + ' linked'
                : report
              : !hit
                ? 'Scan a flat surface'
                : a
                  ? 'B ≥ 40 cm away, same height'
                  : 'Aim ring at A') +
          ' · ' +
          fps +
          ' FPS · camera ' +
          (camera?.camera ? 'available' : 'unavailable') +
          ' '
      }
      renderer.render(scene, cam)
    })
  } catch (err) {
    await session.end()
    throw err
  }
}
