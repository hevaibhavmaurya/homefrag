import * as T from 'three'
import { cameraZone } from '../../../packages/tracking/identity.ts'
import type { Action } from '../../../packages/protocol/index.ts'
import type { Duel, Zone } from '../../../packages/sim/duel.ts'
import { reloadSeconds } from '../../../packages/content/index.ts'
import { articulate } from './arsenal.ts'
import { reportShot, sfx } from './audio.ts'
import { bindSights, meters, hurt } from './controls.ts'

type Snapshot = Pick<Duel, 'players' | 'phase' | 'round' | 'winner' | 'start'> & {
  i: number
  now: number
}
const el = (id: string) => document.getElementById(id)!
export function cameraDuel(
  weapon: number,
  state: () => Snapshot | null,
  send: (event: Action) => void,
  exit: (reason: string) => void,
  enter: () => void,
) {
  const overlay = el('overlay'),
    hint = el('hint'),
    fire = el('shift'),
    aim = el('aimAR'),
    reload = el('reloadAR'),
    mark = el('mark')
  const video = document.createElement('video')
  video.playsInline = video.muted = true
  video.style.cssText = 'position:fixed;inset:0;object-fit:cover;width:100%;height:100%;z-index:3'
  overlay.before(video)
  overlay.classList.remove('resting')
  overlay.hidden = true
  overlay.dataset.mode = 'camera'
  overlay.style.zIndex = '5'
  for (const id of [
    'pauseAR',
    'mark',
    'roomResult',
    'meters',
    'aimAR',
    'reloadAR',
    'shift',
    'reticle',
  ])
    el(id).hidden = true
  hint.textContent = 'Allow camera access · Loading player detection…'
  let stream: MediaStream | undefined,
    renderer: T.WebGLRenderer | undefined,
    worker: Worker | undefined
  let ended = false,
    started = false,
    ready = false,
    submitted = false,
    frame = 0
  const timeout = window.setTimeout(
    () => end('Camera or detection timed out. Retry or choose Target duel.'),
    45000,
  )
  function end(reason = '') {
    if (ended) return
    ended = true
    clearTimeout(timeout)
    cancelAnimationFrame(frame)
    worker?.terminate()
    stream?.getTracks().forEach((t) => t.stop())
    video.srcObject = null
    video.remove()
    renderer?.domElement.remove()
    renderer?.dispose()
    renderer?.forceContextLoss()
    fire.onpointerdown =
      fire.onlostpointercapture =
      fire.onpointercancel =
      aim.onpointerdown =
      aim.onpointerup =
      aim.onlostpointercapture =
      aim.onpointercancel =
        null
    reload.onclick = mark.onclick = null
    aim.classList.remove('lit')
    mark.hidden = fire.hidden = false
    aim.hidden = reload.hidden = el('meters').hidden = overlay.hidden = true
    el('reticle').style.borderColor = ''
    if (submitted && state()?.players[state()!.i].ready === 'camera') send({ type: 'leave' })
    exit(reason)
  }
  el('exit').onclick = () => end()
  async function start() {
    const gun = window.homefrag.game.guns[weapon],
      model = gun.g.clone()
    const rig = {
      model: gun.model,
      ammo: Number(gun.mag),
      grip: model.getObjectByName('triggerHand')!,
      support: model.getObjectByName('support')!,
      slide: model.getObjectByName('action')!,
      magazine: model.getObjectByName('magazine')!,
    }
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(48, innerWidth / innerHeight, 0.01, 10)
    const light = new T.DirectionalLight(0xfff3da, 2.7)
    light.position.set(-1, 3, 2)
    scene.add(model, light, new T.HemisphereLight(0xfffaff, 0xb6cada, 2.4))
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
    renderer.domElement.style.cssText = 'position:fixed;inset:0;z-index:4;pointer-events:none'
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    renderer.setSize(innerWidth, innerHeight)
    overlay.before(renderer.domElement)
    const sample = document.createElement('canvas'),
      ctx = sample.getContext('2d', { willReadFrequently: true })!
    let zone: Zone = 'miss',
      at = -Infinity,
      pending = false,
      last = -Infinity,
      seen = 0
    worker = new Worker(new URL('./pose.worker.ts', import.meta.url), { type: 'module' })
    worker.onerror = () => end('Player detection failed. Try Target duel.')
    worker.onmessage = ({ data }) => {
      if (data.error) return end('Player detection unavailable. Try Target duel.')
      if (data.ready) {
        ready = true
        return
      }
      pending = false
      at = data.at
      seen = data.poses.length
      zone = cameraZone(data.poses, sample.width / sample.height)
    }
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
      audio: false,
    })
    if (ended) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    video.srcObject = stream
    await video.play()
    if (ended) return
    stream.getVideoTracks()[0].onended = () => end('Camera stopped.')
    let held = false,
      tap = false,
      ads = false,
      zoom = 0,
      kick = 0,
      next = 0,
      prev = performance.now(),
      elapsed = 2,
      hp = 500,
      loading = false
    fire.textContent = 'Fire'
    fire.onpointerdown = (e) => {
      fire.setPointerCapture(e.pointerId)
      tap = true
      held = gun.auto
    }
    fire.onlostpointercapture = fire.onpointercancel = () => (held = false)
    bindSights(aim, (on) => (ads = on))
    reload.onclick = () => send({ type: 'reload' })
    mark.onclick = () => end()
    mark.textContent = 'Rematch lobby'
    function tick(now: number) {
      if (ended) return
      const m = state()
      if (!m || innerWidth <= innerHeight)
        return end(m ? 'Rotate to landscape and join again.' : 'Disconnected. Pair again.')
      const me = m.players[m.i],
        other = m.players[1 - m.i]
      if ((other.ready && other.ready !== 'camera') || (started && m.phase === 'lobby'))
        return end('Match ended. Choose the same mode on both phones.')
      if (cam.aspect !== innerWidth / innerHeight) {
        cam.aspect = innerWidth / innerHeight
        cam.updateProjectionMatrix()
        renderer!.setSize(innerWidth, innerHeight)
      }
      if (ready && !pending && now - last > 75 && video.readyState >= 2) {
        const w = 384,
          h = Math.round(w / cam.aspect),
          scale = Math.max(w / video.videoWidth, h / video.videoHeight)
        if (sample.width !== w || sample.height !== h) {
          sample.width = w
          sample.height = h
        }
        ctx.drawImage(
          video,
          (w - video.videoWidth * scale) / 2,
          (h - video.videoHeight * scale) / 2,
          video.videoWidth * scale,
          video.videoHeight * scale,
        )
        const pixels = ctx.getImageData(0, 0, w, h).data
        worker!.postMessage({ pixels, w, h, at: now }, [pixels.buffer])
        pending = true
        last = now
      }
      if (!submitted && Number.isFinite(at)) {
        clearTimeout(timeout)
        submitted = true
        send({ type: 'ready', mode: 'camera', weapon })
      }
      if (submitted && now - at > 6000)
        return end('Detection stalled. Retry or choose Target duel.')
      if (m.phase !== 'lobby' && !started) {
        if (me.ready !== 'camera') return end('Choose the same mode on both phones.')
        started = true
        overlay.hidden = false
        enter()
      }
      const dt = Math.min(0.1, (now - prev) / 1000)
      prev = now
      const live = m.phase === 'fight' && m.now >= m.start
      const age = Math.max(0, now - at),
        locked = age <= 300 && zone !== 'miss'
      const label =
        age > 300
          ? 'Scanning…'
          : seen > 1
            ? 'Multiple people · hold fire'
            : locked
              ? 'On target'
              : 'Centre your friend'
      hint.textContent = !submitted
        ? 'Loading player detection…'
        : m.phase === 'lobby'
          ? 'Waiting for friend · both choose Camera 1v1'
          : m.phase === 'over'
            ? (m.winner === m.i ? 'Victory' : 'Defeat') + ' · ' + me.wins + ' – ' + other.wins
            : m.phase === 'break'
              ? m.winner === m.i
                ? 'Round won'
                : 'Round lost'
              : !live
                ? 'Round ' + m.round + ' · ' + Math.ceil((m.start - m.now) / 1000)
                : 'Rival ' + other.hp + ' HP  ·  ' + me.wins + ' – ' + other.wins + '  ·  ' + label
      mark.hidden = m.phase !== 'over'
      fire.hidden = aim.hidden = reload.hidden = !live
      el('reticle').hidden = !submitted
      el('reticle').style.borderColor = locked ? '#bdff57' : ''
      el('meters').hidden = !live
      meters(me.hp, me.ammo, gun.mag, me.reload, 500)
      if (me.hp < hp) {
        hurt()
        sfx.zap(0)
      }
      hp = me.hp
      if (!live) held = ads = false
      if (
        live &&
        (held || tap) &&
        now >= next &&
        m.now >= me.cool &&
        me.ammo &&
        (!me.reload || gun.model === 'haymaker')
      ) {
        send({
          type: 'fire',
          zone: locked ? zone : 'miss',
          age: Math.min(10000, age),
          x: 0.5,
          y: 0.5,
          depth: 0,
        })
        next = now + 60000 / gun.rpm
        elapsed = 0
        kick = gun.kick
        reportShot(gun.model)
      }
      tap = false
      if (me.reload && !loading) sfx.reloadOut()
      if (me.ammo > rig.ammo && live) sfx.reloadIn()
      loading = !!me.reload
      rig.ammo = me.ammo
      elapsed += dt
      kick *= Math.exp(-13 * dt)
      const fraction = loading
        ? T.MathUtils.clamp(1 - (me.reload - m.now) / (1000 * reloadSeconds(gun)), 0, 1)
        : 0
      const lift = Math.sin(fraction * Math.PI) * (gun.model === 'haymaker' ? 0.21 : 1)
      zoom = T.MathUtils.clamp(zoom + ((ads && !loading ? 1 : -1) * dt * 1000) / gun.ads, 0, 1)
      model.position.set(
        (1 - zoom) * 0.105,
        T.MathUtils.lerp(-0.116, -gun.sight, zoom) + lift * 0.15,
        -0.42 + kick * 0.025 - lift * 0.134,
      )
      model.rotation.set(
        kick * 0.075 + lift * 0.15,
        0.16 * (1 - zoom) + lift * 0.48,
        -0.06 * (1 - zoom) - 1.12 * lift,
      )
      articulate(rig, elapsed, fraction)
      if (started) renderer!.render(scene, cam)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }
  void start().catch(() => end('Allow camera access and retry, or choose Target duel.'))
  return () => end()
}
