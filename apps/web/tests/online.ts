// With the built server running, run node apps/web/tests/online.ts
import { io } from 'socket.io-client'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { capacity } from '../../../packages/sim/duel.ts'
const url = process.env.HOMEFRAG_URL || 'http://localhost:3000'
for (const [format, n] of Object.entries(capacity)) {
  const clients = Array.from({ length: n + 1 }, () => io(url, { transports: ['websocket'] }))
  const wait = (i, event) => once(clients[i], event, { signal: AbortSignal.timeout(4500) })
  try {
    let code = ''
    for (let i = 0; i < n; i++) {
      const state = wait(i, 'state')
      clients[i].emit('pair', { format, code })
      const [joined] = await state
      assert.equal(joined.count, i + 1)
      code = joined.code
    }
    const denied = wait(n, 'denied')
    clients[n].emit('pair', { format, code })
    await denied
    for (const c of clients.slice(0, n))
      c.emit('action', { type: 'ready', mode: 'room', weapon: 0 })
    // Use the authoritative clock and publish at the client cadence. A fixed
    // sleep can finish before the countdown on a busy CI host.
    const publish = () => {
      for (let i = 0; i < n; i++)
        clients[i].emit('action', {
          type: 'pose',
          p: i === 1 ? [0, 0, -2] : [i, 0, 0],
          dir: [0, 0, -1],
        })
    }
    const timer = setInterval(publish, 50)
    const deadline = AbortSignal.timeout(10000)
    try {
      for (;;) {
        const [m] = await once(clients[0], 'duel', { signal: deadline })
        if (
          m.phase === 'fight' &&
          m.now >= m.start &&
          m.players.every((p) => p.pose && m.now - p.pose.at < 150)
        )
          break
      }
    } finally {
      clearInterval(timer)
    }
    const shot = wait(0, 'damage')
    clients[0].emit('action', {
      type: 'fire',
      zone: 'chest',
      depth: 2,
      age: 20,
      targetIndex: 1,
      x: 0.5,
      y: 0.5,
    })
    assert.equal((await shot)[0], 40)
    console.log(format, 'room full, refused overflow, accepted valid pose hit')
  } finally {
    clients.forEach((c) => c.disconnect())
  }
}

// An interrupted transport must not change player order or allow seat theft.
{
  const a = io(url, { reconnection: false }),
    b = io(url),
    c = io(url)
  const wait = (s, event) => once(s, event, { signal: AbortSignal.timeout(8000) })
  try {
    const key = wait(a, 'seat'),
      room = wait(a, 'state')
    a.emit('pair', '')
    const [token] = await key,
      [{ code }] = await room
    const joined = wait(b, 'state')
    b.emit('pair', code)
    await joined
    for (const s of [a, b]) s.emit('action', { type: 'ready', mode: 'range', weapon: 1 })
    await sleep(300)
    const pause = wait(b, 'duel')
    a.io.engine.close()
    let [state] = await pause
    while (!state.paused) [state] = await wait(b, 'duel')
    const denied = wait(c, 'denied')
    c.emit('pair', code)
    await denied
    const resumed = wait(c, 'duel')
    c.emit('resume', token)
    const [m] = await resumed
    assert.equal(m.i, 0)
    assert.equal(m.paused, false)
    assert.equal(m.phase, 'fight')
    assert.equal(m.players[0].weapon, 1)
    console.log('Transport drop, reserved seat and resumed countdown passed')
  } finally {
    a.disconnect()
    b.disconnect()
    c.disconnect()
  }
}

{
  const post = (cookie = '', transfer = '') =>
    fetch(url + '/career', {
      method: 'POST',
      headers: { cookie, 'x-homefrag': 'career', 'x-transfer': transfer },
    })
  const initial = await post()
  const cookie = initial.headers.get('set-cookie')!.split(';')[0]
  const { me } = await initial.json()
  const { code } = await (await post(cookie, 'issue')).json()
  const moved = await (await post('', code)).json()
  assert.equal(moved.me.id, me.id)
  assert.equal((await post('', code)).status, 403)
  assert.equal((await (await fetch(url + '/career', { headers: { cookie } })).json()).me, undefined)
  console.log('Profile transfer, old session invalidation and replay rejection passed')
}
