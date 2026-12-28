import { handPose } from './ballistics.ts'
import { quarterTurn, viewWidth, viewHeight } from './sideways.ts'
import { warmDetection, detectionReady, releaseDetection } from './detection.ts'
import * as T from 'three'
import { difference, type Outfit } from '../../../packages/tracking/outfit.ts'
import { side } from '../../../packages/sim/duel.ts'
import { Tracks } from '../../../packages/tracking/tracks.ts'
import { cameraZone } from '../../../packages/tracking/identity.ts'
import type { Action } from '../../../packages/protocol/index.ts'
import type { Zone } from '../../../packages/sim/duel.ts'
import { reloadSeconds } from '../../../packages/content/index.ts'
import { equipped, articulate } from './arsenal.ts'
import { reportShot, sfx } from './audio.ts'
import { save } from './device.ts'
import { bindSights, meters } from './controls.ts'

import { liveField, type Snapshot } from './liveField.ts'
import { screened, stableSightings, type Sighting } from '../../../packages/sim/cameraItems.ts'
const el = (id: string) => document.getElementById(id)!
export function cameraDuel(
  weapon: number,

  state: () => Snapshot | null,
  send: (event: Action) => void,
  exit: (reason: string) => void,
  enter: () => void,
) {
  const events = new AbortController()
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
  const roster = document.createElement('div')
  roster.id = 'scanRoster'
  overlay.append(roster)
  const tracks = new Tracks()
  const badge = document.createElement('span')
  badge.style.cssText =
    'position:absolute;top:14px;left:50%;transform:translateX(-50%);color:#bdff57;font:bold 11px system-ui;text-shadow:0 1px 3px black;pointer-events:none'
  el('reticle').append(badge)
  const refs = new Map<number, Outfit>()
  let stable: Outfit | null = null,
    lastSample: Outfit | null = null,
    run = 0,
    scanNote = ''
  let stream: MediaStream | undefined,
    renderer: T.WebGLRenderer | undefined,
    worker: Worker | undefined
  let ended = false,
    started = false,
    ready = false,
    submitted = false,
    frame = 0
  const field = liveField(send, () => end(), !!save.read().reduced)
  const timeout = window.setTimeout(
    () => end('Camera or detection timed out. Tap Play to retry.'),
    90000,
  )
  function end(reason = '') {
    if (ended) return
    ended = true
    clearTimeout(timeout)
    cancelAnimationFrame(frame)
    if (worker) {
      worker.onmessage = null
      worker.onerror = null
    }
    if (reason.includes('Detection stalled') || reason.includes('timed out')) releaseDetection()
    stream?.getTracks().forEach((t) => t.stop())
    video.srcObject = null
    video.remove()
    events.abort()
    field.dispose()
    roster.remove()
    badge.remove()
    refs.clear()
    renderer?.domElement.remove()
    renderer?.dispose()
    renderer?.forceContextLoss()
    fire.onpointerdown =
      fire.onpointerup =
      fire.onlostpointercapture =
      fire.onpointercancel =
      aim.onpointerdown =
      aim.onpointerup =
        null
    reload.onclick = mark.onclick = null
    aim.classList.remove('lit')
    mark.hidden = fire.hidden = false
    aim.hidden = reload.hidden = el('meters').hidden = overlay.hidden = true
    el('roomResult').hidden = true
    el('reticle').style.borderColor = ''
    const match = state()
    if (submitted && match && (match.players[match.i]?.ready === 'camera' || !started))
      send({ type: 'leave' })
    exit(reason)
  }
  el('exit').onclick = () => end()
  async function start() {
    const reduced = save.read().reduced
    const gun = window.homefrag.game.guns[weapon],
      model = equipped(gun.g)
    const rig = {
      model: gun.model,
      ammo: Number(gun.mag),
      grip: model.getObjectByName('triggerHand')!,
      support: model.getObjectByName('support')!,
      slide: model.getObjectByName('action')!,
      magazine: model.getObjectByName('magazine')!,
    }
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(48, viewWidth() / viewHeight(), 0.01, 10)
    const trace = new T.Mesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshBasicMaterial({ color: 0xffdb93, transparent: true, depthWrite: false }),
    )
    const startPoint = new T.Vector3(),
      endPoint = new T.Vector3()
    trace.visible = false
    scene.add(trace)
    const light = new T.DirectionalLight(0xfff3da, 2.7)
    light.position.set(-1, 3, 2)
    scene.add(model, light, new T.HemisphereLight(0xfffaff, 0xb6cada, 2.4))
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
    scene.environment = window.homefrag.game.makeLight(renderer)
    scene.environmentIntensity = 0.78
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.13
    renderer.domElement.dataset.weapon = gun.model
    renderer.domElement.style.cssText = 'position:fixed;inset:0;z-index:4;pointer-events:none'
    const quality = save.read().quality ?? 0
    let ratio = Math.min(devicePixelRatio, [1.5, 1, 1.25, 1.5, 2][quality] ?? 1.5)
    let sampleStart = 0,
      frames = 0
    renderer.setPixelRatio(ratio)
    renderer.setSize(viewWidth(), viewHeight())
    overlay.before(renderer.domElement)
    const rim = new T.DirectionalLight(0xc9dfff, 2.2)
    rim.position.set(2, 1, -3)
    const flash = new T.PointLight(0xffac58, 0, 1.4)
    flash.position.copy(gun.muzzle)
    model.add(flash)
    scene.add(rim)
    const pistol = gun.model === 'sidekick'
    model.position.set(0.1, -0.11, -0.42)
    void renderer.compileAsync(scene, cam).catch(() => {})
    const sample = document.createElement('canvas'),
      ctx = sample.getContext('2d', { willReadFrequently: true })!
    let range = 3,
      candidate = -1,
      confirmed = -1
    let zone: Zone = 'miss',
      at = -Infinity,
      pending = false,
      crop = 1,
      frameNumber = 0,
      tapAt = -Infinity,
      last = -Infinity,
      seen = 0
    worker = warmDetection()
    ready = detectionReady()
    const since = performance.now()
    worker.onerror = () => end('Player detection failed. Tap Play to retry.')
    let prior: Sighting[] = [],
      reported = -Infinity
    worker.onmessage = ({ data }) => {
      if (data.error) return end('Player detection unavailable. Tap Play to retry.')
      if (data.ready) {
        ready = true
        return
      }
      if (data.progress !== undefined || data.at < since) return
      pending = false
      const m = state()
      if (!m) return
      const targets: { zone: Zone; look: Outfit; range: number; seat: number }[] = []
      if (crop !== 1)
        for (const body of data.poses)
          for (const point of body) {
            point.x = 0.5 + (point.x - 0.5) / crop
            point.y = 0.5 + (point.y - 0.5) / crop
            point.z /= crop
          }
      const matches = tracks.update(
        data.poses,
        data.outfits,
        refs,
        cam.aspect,
        data.at,
        m.format === 'duel',
      )
      const samples: Sighting[] = []
      for (const [i, pose] of data.poses.entries()) {
        const { seat, scale } = matches[i]
        const z = T.MathUtils.clamp(1 / (0.89 * scale), 0.5, 12)
        const look = data.outfits[i]
        const j = look?.upper ? 11 : 23
        if (seat >= 0 && look && pose[j]?.visibility >= 0.65 && pose[j + 1]?.visibility >= 0.65) {
          const x = ((pose[j].x + pose[j + 1].x) / 2 - 0.5) * cam.aspect * z * 0.89
          samples.push({
            seat,
            x: Math.round(T.MathUtils.clamp(x, -24, 24) * 10) / 10,
            z: Math.round(z * 10) / 10,
          })
        }
        const part = cameraZone([pose], cam.aspect, scale, data.foreground?.[i])
        if (part !== 'miss') targets.push({ zone: part, look, range: z, seat })
      }
      const stableViews = stableSightings(samples, prior)
      for (const sample of stableViews) field.observe(sample.seat, sample.x / sample.z, data.at)
      if (
        m.players.length > 2 &&
        m.phase === 'fight' &&
        !m.paused &&
        !m.timeout &&
        data.at - at < 450 &&
        data.at - reported >= 200 &&
        performance.now() - data.at < 300
      ) {
        if (stableViews.length || prior.length) send({ type: 'sightings', players: stableViews })
        reported = data.at
      }
      prior = samples
      const current = targets.length === 1 ? targets[0] : undefined
      const look = current?.look
      seen = targets.length
      const fresh = data.at - at < 450
      run = look && lastSample && fresh && difference(lastSample, look) < 35 ? run + 1 : 1
      stable = look?.upper && run >= 3 ? look : null
      lastSample = look || null
      if (started && stable && !refs.size && m.format === 'duel') refs.set(1 - m.i, stable)
      const index = current?.seat ?? -1
      const enemy =
        index >= 0 && m.players[index].hp && side(m.format, index) !== side(m.format, m.i)
      confirmed = enemy && fresh && candidate === index ? index : -1
      if (current) range = confirmed < 0 ? current.range : range * 0.6 + current.range * 0.4
      candidate = enemy ? index : -1
      at = data.at
      zone = confirmed < 0 ? 'miss' : (current?.zone ?? 'miss')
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
    fire.dataset.hold = ''
    const stopInput = () => {
      held = ads = tap = false
      field.suspend()
      aim.classList.remove('lit')
    }
    window.addEventListener('blur', stopInput, { signal: events.signal })
    fire.onpointerdown = (e) => {
      fire.setPointerCapture(e.pointerId)
      tapAt = performance.now()
      tap = true
      held = gun.auto && !gun.single
    }
    fire.onpointerup = fire.onlostpointercapture = fire.onpointercancel = () => (held = false)
    bindSights(aim, (on) => (ads = on))
    reload.onclick = () => {
      if (!field.blocking()) send({ type: 'reload' })
    }
    let lastPanelState: Snapshot | null = null
    let rotation = quarterTurn(),
      lastVideo = -1
    function tick(now: number) {
      if (ended) return
      const m = state()
      if (!m) return end('Disconnected. Pair again.')
      if (rotation !== quarterTurn()) {
        rotation = quarterTurn()
        stopInput()
        lastVideo = -1
        zone = 'miss'
        candidate = confirmed = -1
        field.recentre()
        prev = now
      }
      const me = m.players[m.i],
        won = side(m.format, m.winner) === side(m.format, m.i)
      if (
        m.players.some((p) => p.ready && p.ready !== 'camera') ||
        (started && m.phase === 'lobby')
      )
        return end('Match ended. Return to the lobby to play again.')
      const covered = !!m.timeout || m.phase === 'over'
      if (covered && lastPanelState === m) {
        frame = requestAnimationFrame(tick)
        return
      }
      if (covered && !lastPanelState) video.pause()
      if (!covered && lastPanelState) void video.play().catch(() => {})
      lastPanelState = covered ? m : null
      if (cam.aspect !== viewWidth() / viewHeight()) {
        cam.aspect = viewWidth() / viewHeight()
        cam.updateProjectionMatrix()
        renderer!.setSize(viewWidth(), viewHeight())
      }
      if (
        !covered &&
        !m.paused &&
        ready &&
        !pending &&
        now - last >= (ads || held || tap ? 33 : 50) &&
        video.readyState >= 2 &&
        video.currentTime !== lastVideo
      ) {
        const sampledAt = performance.now()
        lastVideo = video.currentTime
        frameNumber++
        crop =
          (ads || range > 4) && range > 2 && frameNumber % 3 !== 0
            ? 1.45
            : !seen && frameNumber % 5 === 0
              ? 1.65
              : 1
        const w = (ads || range > 4) && !reduced ? 512 : 384,
          h = Math.round(w / cam.aspect),
          dw = rotation ? h : w,
          dh = rotation ? w : h,
          scale = crop * Math.max(dw / video.videoWidth, dh / video.videoHeight)
        if (sample.width !== w || sample.height !== h) {
          sample.width = w
          sample.height = h
        }
        ctx.save()
        ctx.translate(w / 2, h / 2)
        ctx.rotate((-rotation * Math.PI) / 2)
        ctx.drawImage(
          video,
          (-video.videoWidth * scale) / 2,
          (-video.videoHeight * scale) / 2,
          video.videoWidth * scale,
          video.videoHeight * scale,
        )
        ctx.restore()
        const pixels = ctx.getImageData(0, 0, w, h).data
        let luma = 0
        for (let i = 0; i < pixels.length; i += 256) luma += pixels[i + 1]
        light.intensity +=
          0.18 * (1.4 + Math.min(2.6, (luma * 256) / pixels.length / 80) - light.intensity)
        worker!.postMessage({ pixels, w, h, at: sampledAt }, [pixels.buffer])
        pending = true
        last = sampledAt
      }
      if (!submitted && !m.paused && Number.isFinite(at)) {
        clearTimeout(timeout)
        submitted = true
        send({ type: 'ready', mode: 'camera', weapon, automatic: true })
      }
      if (submitted && !covered && !m.paused && pending && now - last > 12000)
        return end('Detection stalled. Tap Play to retry.')
      if (m.phase !== 'lobby' && !started) {
        if (me.ready !== 'camera') return end('Return to the lobby to play again.')
        started = true
        m.players.forEach((_, i) => {
          if (i === m.i) return
          const chip = document.createElement('button')
          chip.textContent = m.format === 'duel' ? 'Rescan' : 'P' + (i + 1)
          chip.dataset.ally = String(side(m.format, i) === side(m.format, m.i))
          chip.onclick = () => {
            confirmed = candidate = -1
            if (refs.has(i)) {
              refs.delete(i)
              chip.classList.remove('paired')
              run = 0
              stable = null
              scanNote = ''
              return
            }
            if (!stable || performance.now() - at > 300) {
              scanNote = 'Centre one torso and hold still'
              return
            }
            if ([...refs.values()].some((x) => difference(x, stable!) < 48)) {
              scanNote = 'Similar outfits · include trousers'
              return
            }
            refs.set(i, stable)
            chip.classList.add('paired')
            scanNote = ''
          }
          roster.append(chip)
        })
        overlay.hidden = false
        enter()
      }
      const dt = m.timeout || m.paused ? 0 : Math.max(0, Math.min(0.1, (now - prev) / 1000))
      prev = now
      const live = !m.timeout && !m.paused && me.hp > 0 && m.phase === 'fight' && m.now >= m.start
      const age = Math.max(0, performance.now() - at),
        locked =
          age <= 300 &&
          !!m.players[confirmed]?.hp &&
          zone !== 'miss' &&
          !screened(m.casts, m.now, m.i, confirmed)
      field.update(m, live, age <= 300 ? confirmed : -1, range, at, dt, now, scene)
      if (covered) {
        held = ads = tap = false
        frame = requestAnimationFrame(tick)
        return
      }
      if (!seen) scanNote = ''
      roster.hidden = !started || (m.format === 'duel' && !refs.size)
      const label =
        m.format === 'duel'
          ? refs.size
            ? ''
            : 'Centre your friend to scan'
          : scanNote ||
            (refs.size < m.players.length - 1 ? 'Centre a player and tap their number' : '')
      const labelPart = locked ? (zone === 'chest' ? 'BODY' : zone.toUpperCase()) : ''
      if (badge.textContent !== labelPart) badge.textContent = labelPart
      hint.dataset.locked = String(locked)
      const message = m.paused
        ? 'Reconnecting…'
        : !submitted
          ? 'Loading player detection…'
          : m.phase === 'lobby'
            ? 'Waiting for players · tap Play'
            : m.phase === 'break'
              ? won
                ? 'Round won'
                : 'Round lost'
              : !me.hp
                ? 'Eliminated · spectating'
                : m.timeout
                  ? ''
                  : !live
                    ? 'Round ' + m.round + ' · ' + Math.ceil((m.start - m.now) / 1000)
                    : label
      if (hint.textContent !== message) hint.textContent = message
      fire.hidden = aim.hidden = reload.hidden = !live
      el('reticle').hidden = !submitted
      el('reticle').style.borderColor = locked ? '#bdff57' : ''
      el('meters').hidden = !live
      meters(me.hp, me.ammo, gun.mag, me.reload, 500)
      if (me.hp < hp) {
        sfx.zap(0)
      }
      hp = me.hp
      if (!live || field.blocking()) held = ads = tap = false
      // Give a frame already in flight at trigger time one chance to replace
      // a stale result. Never extend the server's 300 ms freshness window.
      const waitForSample =
        tap && age > 300 && pending && last <= tapAt && performance.now() - tapAt < 100
      if (
        live &&
        !waitForSample &&
        (held || tap) &&
        now >= next &&
        (held || m.now >= me.cool) &&
        me.ammo &&
        (!me.reload || gun.model === 'haymaker')
      ) {
        send({
          type: 'fire',
          targetIndex: locked ? confirmed : undefined,

          zone: locked ? zone : 'miss',
          age: Math.min(10000, age),
          x: 0.5,
          y: 0.5,
          depth: 0,
        })
        next = (held && now - next <= 24 ? next : now) + 60000 / gun.rpm
        elapsed = 0
        kick = Math.min(kick * 0.78 + gun.kick, 3) * (gun.device.visible ? 0.8 : 1)
        reportShot(gun.model, true)
      }
      if (!waitForSample) tap = false
      if (me.reload && !loading) sfx.reloadOut()
      if (me.ammo > rig.ammo && live) sfx.reloadIn()
      loading = !!me.reload
      rig.ammo = me.ammo
      flash.intensity = !reduced && elapsed < 0.04 ? 0.16 : 0
      elapsed += dt
      if (elapsed > dt) kick *= Math.exp(-gun.recovery * dt)
      const fraction = loading
        ? T.MathUtils.clamp(
            1 - (me.reload - (m.timeout?.at ?? m.now)) / (1000 * reloadSeconds(gun)),
            0,
            1,
          )
        : 0
      const lift = Math.sin(fraction * Math.PI) * (gun.model === 'haymaker' ? 0.21 : 1)
      zoom = T.MathUtils.clamp(zoom + ((ads && !loading ? 1 : -1) * dt * 1000) / gun.ads, 0, 1)
      // A brief counter-movement as the wrist settles after the initial kick.
      const settle =
        gun.kick *
        Math.sin(Math.PI * T.MathUtils.clamp((elapsed - 0.075) / 0.18, 0, 1)) *
        (reduced ? 0 : 1)
      model.position.set(
        (1 - zoom) * (pistol ? 0.079 : 0.105),
        T.MathUtils.lerp(pistol ? -0.076 : -0.116, -gun.sight, zoom) + lift * 0.15,
        (pistol ? -0.345 : -0.42) + kick * 0.025 - settle * 0.003 - lift * 0.134,
      )
      model.rotation.set(
        (kick * 0.075 - settle * 0.009) * (1 - zoom * 0.52) + lift * 0.15,
        0.16 * (1 - zoom) + lift * 0.48,
        -0.06 * (1 - zoom) - 1.12 * lift,
      )
      field.pose(model, zoom, kick)
      handPose(model, document.body.classList.contains('mirror'))
      trace.visible = !reduced && elapsed < 0.065
      if (trace.visible) {
        if (elapsed === dt) {
          model.localToWorld(startPoint.copy(gun.muzzle))
          endPoint.set(0, 0, -Math.max(1, locked ? range : 6))
          trace.position.lerpVectors(startPoint, endPoint, 0.5)
          trace.lookAt(endPoint)
          trace.scale.set(0.003, 0.003, startPoint.distanceTo(endPoint))
        }
        trace.material.opacity = Math.max(0, 0.75 - elapsed * 9)
      }
      articulate(rig, elapsed, fraction)
      if (started) {
        if (!quality && ratio > 0.75 && !m.timeout) {
          if (!sampleStart) sampleStart = now
          if (++frames >= 24) {
            if (now - sampleStart > 740) {
              ratio = Math.max(0.75, ratio - 0.25)
              renderer!.setPixelRatio(ratio)
            }
            frames = sampleStart = 0
          }
        }
        renderer!.render(scene, cam)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }
  void start().catch(() => end('Allow camera access and tap Play.'))
  return () => end()
}
