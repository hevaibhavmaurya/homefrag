import { career, finish, player } from './career.ts'
import { Duel } from '../../packages/sim/duel.ts'
import { action } from '../../packages/protocol/index.ts'
import { createServer } from 'node:http'
import { randomInt } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { Server } from 'socket.io'
import { z } from 'zod'

const types: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.tflite': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.task': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
}
const server = createServer(async (req, res) => {
  const path = new URL(req.url || '/', 'http://localhost').pathname
  if (path === '/career') return career(req, res)
  const name = path === '/' ? 'index.html' : path.slice(1)
  const type = name === 'xr/LICENSE' ? 'text/plain' : types[extname(name)]
  if (!type || !/^([\w-]+\/){0,2}[\w.-]+$/.test(name)) {
    res.writeHead(404).end()
    return
  }
  try {
    const bytes = await readFile(
      new URL(
        name.startsWith('xr/')
          ? '../web/node_modules/@8thwall/engine-binary/dist/' + name.slice(3)
          : '../web/dist/' + name,
        import.meta.url,
      ),
    )
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(bytes)
  } catch {
    res.writeHead(404).end()
  }
})
const io = new Server(server, { maxHttpBufferSize: 1024 })
const matches = new Map<string, Duel>()
function send(code: string, now: number) {
  const match = matches.get(code)
  if (!match) return
  const ids = io.sockets.adapter.rooms.get(code)
  if (ids) Array.from(ids).forEach((id, i) => io.to(id).emit('duel', { ...match, i, now }))
}
function recordWin(code: string, match: Duel) {
  if (match.phase === 'over')
    finish(
      match,
      Array.from(
        io.sockets.adapter.rooms.get(code)!,
        (id) => io.sockets.sockets.get(id)?.data.player,
      ),
    )
}
setInterval(() => {
  const now = Date.now()
  for (const [code, m] of matches) {
    if (m.phase === 'fight' || m.phase === 'break') {
      m.tick(now)
      recordWin(code, m)
      send(code, now)
    }
  }
}, 50)
const rooms = new Map<string, number>()
const codeSchema = z.string().regex(/^(?:[A-Z]{4})?$/)
function generate() {
  let code = ''
  do {
    code = Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXYZ'[randomInt(21)]).join('')
  } while (rooms.has(code))
  return code
}
io.on('connection', (socket) => {
  socket.data.player = player(socket.request)?.id
  let code = '',
    last = 0,
    packets = 0,
    epoch = Date.now()
  const idle = setTimeout(() => {
    if (!code || size(code) < 2) socket.disconnect(true)
  }, 600000)
  socket.use((_, next) => {
    const now = Date.now()
    if (now - epoch > 1000) {
      epoch = now
      packets = 0
    }
    if (++packets > 70) socket.disconnect(true)
    else next()
  })
  const size = (id: string) => io.sockets.adapter.rooms.get(id)?.size || 0
  function sync() {
    io.to(code).emit('state', { code, count: size(code), step: rooms.get(code) })
  }
  socket.on('pair', (input: unknown) => {
    const request = z
      .object({ code: codeSchema, format: z.enum(['duel', 'ffa3', 'ffa4', 'teams4', 'teams6']) })
      .safeParse(input)
    const parsed = codeSchema.safeParse(request.success ? request.data.code : input)
    if (
      code ||
      !parsed.success ||
      rooms.size >= 5000 ||
      (parsed.data &&
        (!rooms.has(parsed.data) ||
          size(parsed.data) >= (matches.get(parsed.data)?.players.length ?? 0)))
    ) {
      socket.emit('denied')
      return
    }
    code = parsed.data || generate()
    if (!parsed.data) rooms.set(code, 0)
    socket.join(code)
    if (!matches.has(code))
      matches.set(code, new Duel(request.success ? request.data.format : 'duel'))
    send(code, Date.now())
    sync()
  })
  socket.on('move', () => {
    if (!code || Date.now() - last < 100) return
    last = Date.now()
    rooms.set(code, ((rooms.get(code) ?? 0) + 1) % 5)
    sync()
  })
  socket.on('action', (input: unknown) => {
    const parsed = action.safeParse(input)
    if (!code || !parsed.success || size(code) !== matches.get(code)?.players.length) return
    const event = parsed.data,
      match = matches.get(code)!,
      now = Date.now()
    const i = Array.from(io.sockets.adapter.rooms.get(code)!).indexOf(socket.id)
    if (i < 0 || i >= match.players.length) return
    if (event.type === 'ready') match.ready(i, event.mode, event.weapon, now, event.baseline)
    if (event.type === 'lost') delete match.players[i].pose
    if (event.type === 'frag') match.frag(i, now)
    if (event.type === 'leave') matches.set(code, new Duel(matches.get(code)?.format))
    if (event.type === 'pose') {
      if (match.players[i].ready === 'room')
        match.players[i].pose = { p: event.p, dir: event.dir, at: now }
      return
    }
    if (event.type === 'reload') match.reload(i, now)
    if (event.type === 'fire') {
      const damage = match.fire(i, now, event)
      if (damage) {
        socket.emit('damage', damage)
        recordWin(code, match)
      }
    }
    send(code, now)
  })
  socket.on('disconnect', () => {
    clearTimeout(idle)
    if (!code) return
    if (!size(code)) {
      rooms.delete(code)
      matches.delete(code)
    } else {
      matches.set(code, new Duel(matches.get(code)?.format))
      sync()
      send(code, Date.now())
    }
  })
})
server.listen(Number(process.env.PORT || 3000))
