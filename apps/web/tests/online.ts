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
    for (const c of clients.slice(0, n)) c.emit('action', { type: 'ready', mode: 'room', weapon: 0 })
    await sleep(2150)
    for (let i = 0; i < n; i++)
      clients[i].emit('action', { type: 'pose', p: i === 1 ? [0, 0, -2] : [i, 0, 0], dir: [0, 0, -1] })
    await sleep(45)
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
