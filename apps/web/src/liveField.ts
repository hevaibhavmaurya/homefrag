import { closeSession, showSession, sessionOpen } from './sessionPanel.ts'
import * as T from 'three'
import { density, flightMs, separation } from '../../../packages/sim/cameraItems.ts'
import { side, type Duel } from '../../../packages/sim/duel.ts'
import type { Action } from '../../../packages/protocol/index.ts'
import { Aim } from './device.ts'
import { throwable } from './throwables.ts'
import { GUNS } from '../../../packages/content/index.ts'
import { detonate, distantShot, sfx, uiTap } from './audio.ts'
import mist from './media/smoke-4x1.webp'

export type Snapshot = Pick<
  Duel,
  'players' | 'format' | 'phase' | 'start' | 'winner' | 'round' | 'casts' | 'timeout'
> & { now: number; i: number; paused: boolean }
const el = (id: string) => document.getElementById(id)!
const clamp = T.MathUtils.clamp
const texture = new Image()
texture.src = mist

export function liveField(send: (a: Action) => void, leave: () => void, reduced: boolean) {
  const overlay = el('overlay'),
    pause = el('pauseAR') as HTMLButtonElement
  const motion = new Aim()
  void motion.start()
  const q = new T.Quaternion(),
    angles = new T.Euler(0, 0, 0, 'YXZ'),
    last = new T.Quaternion(),
    delta = new T.Quaternion()
  let lean = 0,
    sway = 0,
    dip = 0,
    pulse = 0,
    previous = 500,
    lastRound = '',
    throwAge = 9
  const resume = () => send({ type: 'timeout', active: false })
  const recenter = () => {
    uiTap()
    if (!motion.seen || motion.stale) void motion.start()
    else motion.recentre()
  }
  pause.onclick = () => {
    uiTap()
    send({ type: 'timeout', active: true })
  }
  const blood = document.createElement('div')
  blood.id = 'liveDamage'
  const belt = document.createElement('div')
  belt.id = 'liveBelt'
  belt.innerHTML =
    '<button data-hold data-kind="frag"><svg viewBox="0 0 32 32"><path d="M12 10V5h9l6 7M8 16h16M8 22h16M13 11v17m6-17v17"/><rect x="7" y="10" width="18" height="19" rx="8"/></svg><span>Frag</span></button><button data-hold data-kind="smoke"><svg viewBox="0 0 32 32"><path d="M12 9V6h7v3M9 14h14M9 24h14M17 4c1-5 9 2 11-3"/><rect x="9" y="9" width="14" height="20" rx="3"/></svg><span>Smoke</span></button><output></output>'
  const buttons = Array.from(belt.querySelectorAll('button')),
    readout = belt.querySelector('output')!
  const layer = document.createElement('canvas')
  layer.id = 'liveMist'
  layer.width = 576
  layer.height = 288
  const ctx = layer.getContext('2d')!
  overlay.before(layer)
  overlay.prepend(blood)
  const feed = document.createElement('div')
  feed.id = 'throwFeed'
  feed.setAttribute('role', 'status')
  overlay.append(belt, feed)
  let hold: HTMLButtonElement | null = null,
    down = 0,
    lock = -1,
    range = 3,
    sampled = -Infinity,
    wasLive = false
  function release() {
    hold = null
    readout.textContent = ''
  }
  for (const b of buttons) {
    b.onpointerdown = (e) => {
      if (!wasLive || hold || b.disabled) return
      b.setPointerCapture(e.pointerId)
      down = performance.now()
      hold = b
      sfx.pin()
    }
    b.onpointercancel = b.onlostpointercapture = () => {
      if (b === hold) release()
    }
    b.onpointerup = () => {
      if (!wasLive || hold !== b) return
      const age = performance.now() - sampled
      send({
        type: 'cast',
        kind: b === buttons[0] ? 'frag' : 'smoke',
        target: lock,
        age: clamp(age, 0, 10000),
        range,
        travel: travel(performance.now()),
      })
      release()
    }
  }
  // A tap follows the estimated range of a centred rival. Hold to choose a distance.
  function travel(now: number) {
    return now - down < 200
      ? clamp(lock >= 0 ? range : 3, 1, 7)
      : clamp(1 + (now - down - 200) * 0.005, 1, 7)
  }
  const moving = new Map<
    string,
    { ball: T.Group; impact: boolean; angle: number; origin: number; notice: HTMLElement }
  >()
  const bearings = new Map<number, { angle: number; at: number }>()
  const ammo: number[] = []
  let dirty = false,
    serverAt = 0,
    frameAt = 0

  function effects(m: Snapshot, time: number, scene: T.Scene) {
    if (dirty) {
      ctx.clearRect(0, 0, 576, 288)
      dirty = false
    }
    const keys = new Set<string>()
    for (const c of m.casts) {
      const key = c.owner + c.kind
      keys.add(key)
      const own = c.owner === m.i,
        incoming = c.target === m.i,
        smoke = c.kind === 'smoke'
      const observer = !own && !incoming
      const d = separation(c, m.i)
      const age = time - c.at
      let fx = moving.get(key)
      if (!fx) {
        const ally = side(m.format, m.i) === side(m.format, c.owner)
        const notice = document.createElement('span')
        notice.dataset.team = own ? 'self' : ally ? 'ally' : 'rival'
        notice.dataset.item = c.kind
        const who = own ? 'You' : (ally ? 'Ally P' : 'P') + (c.owner + 1)
        notice.textContent = who + ' · ' + (smoke ? 'Smoke' : incoming ? 'Incoming frag' : 'Frag')
        feed.append(notice)
        const bearing = (seat: number, fallback: number) => {
          const seen = bearings.get(seat)
          return seen && performance.now() - seen.at < 650 ? seen.angle : fallback
        }
        // With no camera alignment show a representative crossing arc. Only
        // measured bearings determine which way a tracked player appears.
        const start = own
          ? document.body.classList.contains('mirror')
            ? 0.3
            : -0.3
          : bearing(c.owner, observer ? (ally ? -0.53 : 0.53) : 0)
        const end = observer ? bearing(c.target, -start * 0.26) : 0
        fx = {
          ball: throwable(smoke ? 1 : 0),
          impact: false,
          angle: end - angles.y,
          origin: start - angles.y,
          notice,
        }
        moving.set(key, fx)
        if (age < flightMs) {
          if (own) {
            sfx.toss()
            throwAge = 0
          } else sfx.flyby(clamp(start * 1.5, -1, 1), d)
        }
        scene.add(fx.ball)
      }
      const { ball, notice } = fx
      ball.visible = age < flightMs
      notice.hidden = age > flightMs + 550
      if (!notice.hidden)
        notice.style.setProperty('--remaining', String(clamp(1 - age / flightMs, 0, 1)))
      const yaw = fx.angle + angles.y
      if (ball.visible) {
        const t = clamp(age / flightMs, 0, 1)
        const z = own
          ? 0.33 + c.travel * t
          : incoming
            ? Math.max(0.42, c.range - c.travel * t)
            : clamp(d, 1.2, 4.8)
        const angle = T.MathUtils.lerp(fx.origin, fx.angle, t) + angles.y
        const y = observer
          ? z * (0.16 * 4 * t * (1 - t) - 0.18 * t * t)
          : -0.1 + 0.48 * 4 * t * (1 - t) - 1.05 * t * t
        ball.position.set(Math.sin(angle) * z, y, -Math.cos(angle) * z)
        ball.rotation.set(8 * t, 4 * t, 3 * t)
      }
      if (age < flightMs) continue
      if (!fx.impact) {
        fx.impact = true
        if (age - flightMs < 650) detonate(c.kind, d)
      }
      const t = (age - flightMs) / 1000
      const x = 288 + Math.sin(yaw) * 334 * Math.min(1, d / 2)
      const y = 158 + Math.min(65, 105 / (d + 0.4))
      if (!smoke) {
        if (t > 0.94 || reduced) continue
        // Expanding dust remains local to distant impacts. A near blast washes over the lens.
        const dust = Math.sin((Math.PI * t) / 0.95) / (1 + d * 0.55)
        const radius = (95 + 380 * t) / (1 + 0.4 * d)
        const cloud = ctx.createRadialGradient(x, y - t * 80, 0, x, y - t * 80, radius)
        cloud.addColorStop(0, '#85796e')
        cloud.addColorStop(1, '#4b423800')
        ctx.globalAlpha = dust * 0.72
        ctx.fillStyle = cloud
        ctx.fillRect(0, 0, 576, 288)
        ctx.globalAlpha = 1
        dirty = true
        const r = (50 + 215 * t) / (1 + d * 0.35)
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
        glow.addColorStop(0, '#fff7cb')
        glow.addColorStop(0.42, '#ff7922')
        glow.addColorStop(1, '#a9300000')
        ctx.globalAlpha = Math.exp(-5 * t)
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, 576, 288)
        ctx.fillStyle = '#ffbd69'
        for (let k = 0; k < 18; k++)
          ctx.fillRect(
            x + Math.cos(k * 4) * r * 1.4,
            y - Math.abs(Math.sin(k * 9)) * r * 2 + 170 * t * t,
            3,
            2,
          )
        ctx.globalAlpha = 1
        continue
      }
      const amount = density(c, time, d),
        size = (130 + 290 * Math.min(1, t * 0.85)) / (0.7 + d * 0.29)
      // Outside the cloud the player can still see the plume, without
      // the full-screen haze or any reduction in shot visibility.
      const plume = Math.max(amount, density(c, time, 0) * Math.min(0.28, 1.5 / Math.max(1, d)))
      if (!plume) continue
      dirty = true
      ctx.globalAlpha = amount * 0.78
      ctx.fillStyle = '#abb2b6'
      ctx.fillRect(0, 0, 576, 288)
      const w = texture.naturalWidth / 4
      if (w)
        for (let k = 0; k < 13; k++) {
          const a = k * 2.4 + (reduced ? 0 : t * 0.16)
          ctx.globalAlpha = Math.min(0.86, plume * 1.7)
          ctx.drawImage(
            texture,
            (k % 4) * w,
            0,
            w,
            texture.naturalHeight,
            x + size * (Math.sin(a) * 0.43 - 0.5),
            y + size * (Math.cos(a) * 0.25 - 0.56) - Math.min(87, t * 17),
            size,
            size,
          )
        }
      ctx.globalAlpha = 1
    }
    for (const [key, fx] of moving)
      if (!keys.has(key)) {
        fx.notice.remove()
        fx.ball.removeFromParent()
        moving.delete(key)
      }
  }
  return {
    observe(seat: number, horizontal: number, at: number) {
      bearings.set(seat, { angle: Math.atan(horizontal), at })
    },
    suspend() {
      release()
      wasLive = false
    },
    recentre() {
      motion.recentre()
      last.identity()
      q.identity()
      lean = sway = dip = 0
    },
    blocking: () => !!hold || throwAge < 0.46,
    update(
      m: Snapshot,
      live: boolean,
      target: number,
      metres: number,
      at: number,
      dt: number,
      now: number,
      scene: T.Scene,
    ) {
      const me = m.players[m.i],
        timeout = m.timeout
      const round = String(m.round)
      if (serverAt !== m.now) {
        m.players.forEach((p, i) => {
          if (i !== m.i && ammo[i] > p.ammo && !m.paused && m.now - serverAt < 550)
            distantShot(GUNS[p.weapon].model)
          ammo[i] = p.ammo
        })
        serverAt = m.now
        frameAt = now
      }
      if (lastRound !== round) {
        previous = 500
        pulse = 0
        lastRound = round
        throwAge = 9
      }
      if (previous > me.hp) {
        pulse = Math.min(1, pulse + 0.5 + (previous - me.hp) / 240)
        sfx.hurt()
      }
      previous = me.hp
      const frozen = !!timeout || m.paused
      if (!frozen) {
        pulse *= Math.exp(-3.5 * dt)
        throwAge += dt
      }
      const injury = clamp((400 - me.hp) / 400, 0, 1)
      blood.style.opacity = String(Math.min(0.96, injury * 0.73 + pulse * (reduced ? 0.16 : 0.76)))
      blood.classList.toggle('down', !me.hp)
      pause.hidden = m.phase !== 'fight' || !!timeout || !me.hp
      pause.disabled = !live || me.timeoutUsed
      pause.title = me.timeoutUsed ? 'One pause per round' : 'Pause match'
      if (timeout) {
        const mine = timeout.by === m.i
        showSession({
          mode: 'Multiplayer  /  Round ' + m.round,
          title: 'Paused',
          detail: m.paused
            ? 'Reconnecting…'
            : 'P' +
              (timeout.by + 1) +
              ' paused the match   ·   ' +
              Math.max(0, Math.ceil((timeout.at + 20000 - m.now) / 1000)) +
              's left',
          tool:
            motion.seen && !motion.stale
              ? 'Recenter'
              : motion.status === 'Checking'
                ? 'Checking…'
                : 'Enable tilt',
          onTool: recenter,
          primary: mine ? 'Resume' : 'Waiting for P' + (timeout.by + 1),
          disabled: !mine || m.paused,
          onPrimary: resume,
          onLeave: leave,
        })
      } else if (m.phase === 'over') {
        const ranks = m.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.score - a.p.score)
        const votes = m.players.filter((p) => p.again).length
        showSession({
          mode: 'Multiplayer  /  Match complete',
          title: side(m.format, m.winner) === side(m.format, m.i) ? 'Victory' : 'Defeat',
          detail: m.paused
            ? 'Reconnecting…'
            : votes + ' / ' + m.players.length + ' ready for a rematch',
          stats: [
            ['Score', me.score],
            ['Wins', me.wins],
            ['Rank', '#' + (1 + ranks.findIndex((row) => row.i === m.i))],
            ['XP', '+' + Math.floor(me.score / 10)],
          ],
          board: ranks
            .map(({ p, i }) => (i === m.i ? 'You' : 'P' + (i + 1)) + '  ' + p.score)
            .join('    /    '),
          primary: me.again ? 'Waiting…' : 'Play again',
          disabled: me.again || m.paused,
          onPrimary: () => send({ type: 'again' }),
          onLeave: leave,
        })
      } else if (sessionOpen()) closeSession()
      if (!live && hold) release()
      wasLive = live
      lock = target
      range = metres
      sampled = at
      belt.hidden = !live
      buttons.forEach((b, i) => {
        const count = i ? me.smokes : me.frags
        b.disabled = !count || !!me.reload || m.now < me.cool
        const text = (i ? 'Smoke ' : 'Frag ') + count
        if (b.lastElementChild!.textContent !== text) b.lastElementChild!.textContent = text
      })
      if (timeout || m.phase === 'over') return
      if (hold) readout.textContent = travel(now).toFixed(1) + ' m'
      if (!motion.stale && !frozen) motion.update(dt, q)
      angles.setFromQuaternion(q, 'YXZ')
      delta.copy(last).invert().multiply(q)
      if (delta.w < 0) delta.set(-delta.x, -delta.y, -delta.z, -delta.w)
      last.copy(q)
      const follow = 1 - Math.exp(-26 * dt)
      lean += (clamp(angles.z, -0.85, 0.85) - lean) * follow
      sway += (clamp(delta.y / Math.max(dt, 0.008), -2, 2) - sway) * follow
      dip += (clamp(delta.x / Math.max(dt, 0.008), -2, 2) - dip) * follow
      if (!m.paused) effects(m, m.now + clamp(now - frameAt, 0, 50), scene)
    },
    pose(model: T.Group, zoom: number, kick: number) {
      const scale = (reduced ? 0.25 : 1) * (1 - 0.93 * zoom)
      const lower = Math.sin(Math.PI * Math.min(1, throwAge / 0.52))
      model.position.x += scale * (lean * 0.041 + sway * 0.009)
      model.position.y -= scale * (Math.abs(lean) * 0.021 + dip * 0.008) + lower * 0.12
      model.rotation.z += scale * (-lean * 0.48 + sway * 0.042 - kick * 0.027) - lower * 0.25
      model.rotation.y += scale * (sway * 0.033 - kick * 0.012)
      model.rotation.x -= scale * dip * 0.029 + lower * 0.31
    },
    dispose() {
      closeSession()
      motion.stop()
      pause.onclick = null
      pause.hidden = true
      pause.disabled = false
      for (const fx of moving.values()) fx.ball.removeFromParent()
      for (const node of [layer, belt, blood, feed]) node.remove()
    },
  }
}
