import { career, finish, player } from './career.ts'
import { Duel } from '../../packages/sim/duel.ts'
import { action } from '../../packages/protocol/index.ts'
import { createServer } from 'node:http'
import { randomUUID, randomInt } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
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
  if (path === '/version') {
    res.writeHead(200, {
      'Content-Type': 'text/plain',
      'Cache-Control': 'no-store',
    })
    res.end(process.env.HOMEFRAG_COMMIT || 'local')
    return
  }
  if (path === '/career') return career(req, res)
  const versioned = /^\/v1\/(vision|xr)\//.test(path)
  const name = path === '/' ? 'index.html' : path.slice(versioned ? 4 : 1)
  const type = name === 'xr/LICENSE' ? 'text/plain' : types[extname(name)]
  if (!type || !/^([\w-]+\/){0,2}[\w.-]+$/.test(name)) {
    res.writeHead(404).end()
    return
  }
  try {
    const file = new URL(
      name.startsWith('xr/')
        ? '../web/node_modules/@8thwall/engine-binary/dist/' + name.slice(3)
        : '../web/dist/' + name,
      import.meta.url,
    )
    let source = file
    let encoding = ''
    const compressible = /^(vision|xr)\/.*\.(wasm|task|js|tflite)$/.test(name)
    if (compressible) {
      const accepts = (req.headers['accept-encoding'] || '')
        .toLowerCase()
        .split(',')
        .map((x) => x.trim())
      for (const method of ['br', 'gzip']) {
        if (!accepts.some((x) => x.split(';')[0].trim() === method && !/;\s*q=0(?:\.0*)?$/.test(x)))
          continue
        const candidate = new URL(
          '../web/dist/encoded/' + name + (method === 'br' ? '.br' : '.gz'),
          import.meta.url,
        )
        if (await stat(candidate).catch(() => null)) {
          source = candidate
          encoding = method
          break
        }
      }
    }
    const { size, mtimeMs } = await stat(source)
    const headers = {
      'Content-Type': type,
      ...(compressible
        ? {
            Vary: 'Accept-Encoding',
            'X-Original-Size': String((await stat(file)).size),
          }
        : {}),
      ...(encoding ? { 'Content-Encoding': encoding } : {}),
      ETag: `W/"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`,
      // Built assets carry a hash in their name. The AR engine is a pinned, multi-megabyte package.
      'Cache-Control':
        versioned || name.startsWith('assets/')
          ? 'public, max-age=31536000, immutable'
          : name.startsWith('xr/')
            ? 'public, max-age=604800'
            : 'no-cache',
    }
    if (req.headers['if-none-match'] === headers.ETag) {
      res.writeHead(304, headers).end()
      return
    }
    res.writeHead(200, headers).end(await readFile(source))
  } catch {
    res.writeHead(404).end()
  }
})
const io = new Server(server, { maxHttpBufferSize: 1024 })
const matches = new Map<string, Duel>()
type Seat = {
  id: string
  token: string
  player?: number
  expiry?: NodeJS.Timeout
  swap?: number
}
const seats = new Map<string, Seat[]>()
const pauses = new Map<string, number>()
function sync(code: string) {
  io.to(code).emit('state', {
    code,
    count: seats.get(code)?.length || 0,
    step: rooms.get(code),
  })
}
function send(code: string, now: number) {
  const match = matches.get(code)
  if (!match) return
  const { cover, ...state } = match
  seats.get(code)?.forEach(({ id }, i) => {
    if (id)
      io.to(id).emit('duel', {
        ...state,
        walls: cover.walls,
        i,
        now,
        paused: pauses.has(code),
        swaps: seats.get(code)?.map((s) => s.swap ?? -1),
      })
  })
}
function recordWin(code: string, match: Duel) {
  if (match.phase === 'over')
    finish(
      match,
      seats.get(code)!.map((s) => s.player),
    )
}
function resume(code: string) {
  if (seats.get(code)?.some((s) => !s.id)) return
  const since = pauses.get(code)
  pauses.delete(code)
  if (!since) return
  const delta = Date.now() - since
  const m = matches.get(code)!
  m.shiftTimers(delta)
}
function remove(code: string, seat: Seat) {
  const list = seats.get(code)
  if (!list || !list.includes(seat)) return
  list.splice(list.indexOf(seat), 1)
  list.forEach((s) => delete s.swap)
  if (!list.length) {
    rooms.delete(code)
    matches.delete(code)
    seats.delete(code)
    pauses.delete(code)
  } else {
    matches.set(code, new Duel(matches.get(code)?.format))
    resume(code)
    sync(code)
    send(code, Date.now())
  }
}
setInterval(() => {
  const now = Date.now()
  for (const [code, m] of matches) {
    if (pauses.has(code)) continue
    if (m.phase === 'fight' || m.phase === 'break') {
      m.tick(now, (owner, damage) => {
        const id = seats.get(code)?.[owner]?.id
        if (id) io.to(id).emit('damage', damage, 'frag')
      })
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
  const size = (key: string) => seats.get(key)?.length || 0
  socket.on('resume', (token: unknown) => {
    if (code || typeof token !== 'string') return
    for (const [key, list] of seats) {
      const seat = list.find((s) => s.token === token)
      if (!seat) continue
      if (seat.id) {
        socket.emit('retry')
        return
      }
      clearTimeout(seat.expiry)
      seat.id = socket.id
      code = key
      socket.join(code)
      resume(code)
      send(code, Date.now())
      sync(code)
      return
    }
    socket.emit('denied')
  })
  socket.on('pair', (input: unknown) => {
    const request = z
      .object({
        code: codeSchema,
        format: z.enum(['duel', 'ffa3', 'ffa4', 'teams4', 'teams6']),
      })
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
    if (!seats.has(code)) seats.set(code, [])
    const token = randomUUID()
    seats.get(code)!.push({ id: socket.id, token, player: socket.data.player })
    socket.emit('seat', token)
    if (!matches.has(code))
      matches.set(code, new Duel(request.success ? request.data.format : 'duel'))
    send(code, Date.now())
    sync(code)
  })
  socket.on('move', () => {
    if (!code || Date.now() - last < 100) return
    last = Date.now()
    rooms.set(code, ((rooms.get(code) ?? 0) + 1) % 5)
    sync(code)
  })
  socket.on('action', (input: unknown) => {
    const parsed = action.safeParse(input)
    if (
      !code ||
      !parsed.success ||
      (parsed.data.type !== 'loadout' && size(code) !== matches.get(code)?.players.length)
    )
      return
    const event = parsed.data,
      match = matches.get(code)!,
      now = Date.now()
    if (pauses.has(code)) return
    const list = seats.get(code)!
    const i = list.findIndex((s) => s.id === socket.id)
    if (i < 0 || i >= match.players.length) return
    if (event.type === 'timeout') match.setTimeoutState(i, now, event.active)
    if (match.timeout && event.type !== 'leave') return
    if (event.type === 'sightings') {
      match.observe(i, now, event.players)
      return
    }
    if (event.type === 'cast') match.cast(i, now, event)
    if (event.type === 'loadout') {
      if (match.phase !== 'lobby' || match.players[i].ready) return
      match.players[i].weapon = event.weapon
    }
    if (
      event.type === 'swap' &&
      match.format.startsWith('teams') &&
      match.phase === 'lobby' &&
      !match.players.some((p) => p.ready)
    ) {
      const j = event.seat
      if (!list[j] || j % 2 === i % 2) return
      list[i].swap = j
      if (list[j].swap === i) {
        ;[match.players[i], match.players[j]] = [match.players[j], match.players[i]]
        ;[list[i], list[j]] = [list[j], list[i]]
        list.forEach((s) => delete s.swap)
      }
    }
    if (event.type === 'again') match.again(i, now)
    if (event.type === 'pickup') match.pickup(i, now)
    if (
      event.type === 'cover' &&
      i === 0 &&
      match.players[i].ready === 'room' &&
      match.phase === 'lobby'
    ) {
      match.cover.clear()
      for (const [[x, , z], [u, , v]] of event.walls)
        match.cover.addWall({ x, y: 0, z }, { x: u, y: 0, z: v })
    }
    if (event.type === 'ready')
      match.ready(i, event.mode, event.weapon, now, event.baseline, event.shirt, event.automatic)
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
        socket.emit('damage', damage, match.players[i].ready === 'range' ? undefined : event.zone)
        recordWin(code, match)
      }
    }
    send(code, now)
  })
  socket.on('disconnect', (reason) => {
    clearTimeout(idle)
    if (!code) return
    const seat = seats.get(code)?.find((s) => s.id === socket.id)
    if (!seat) return
    if (
      socket.disconnected &&
      reason !== 'client namespace disconnect' &&
      reason !== 'server namespace disconnect'
    ) {
      seat.id = ''
      if (!pauses.has(code)) pauses.set(code, Date.now())
      seat.expiry = setTimeout(() => remove(code, seat), 25000)
      send(code, Date.now())
    } else remove(code, seat)
  })
})
server.listen(Number(process.env.PORT || 3000))
