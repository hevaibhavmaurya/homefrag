import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { side, type Duel } from '../../packages/sim/duel.ts'

const db = new DatabaseSync(process.env.HOMEFRAG_DB || ':memory:')
db.exec(
  'CREATE TABLE IF NOT EXISTS players (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, points INTEGER DEFAULT 0, games INTEGER DEFAULT 0, wins INTEGER DEFAULT 0)',
)
const account = db.prepare('SELECT id,points,wins,games FROM players WHERE key=?')
const insert = db.prepare('INSERT INTO players(key) VALUES(?)')
const standings = db.prepare(
  'SELECT id,points,games,wins FROM players WHERE games>0 ORDER BY wins DESC,points DESC,id LIMIT 20',
)
const record = db.prepare('UPDATE players SET points=points+?, games=games+1,wins=wins+? WHERE id=?')
export function player(req: IncomingMessage) {
  const key = req.headers.cookie?.match(/(?:^|; *)hf=([0-9a-f]{64})(?:;|$)/)?.[1]
  return key ? account.get(key) : undefined
}
export function career(req: IncomingMessage, res: ServerResponse) {
  let me = player(req)
  if (req.method === 'POST') {
    if (
      req.headers['x-homefrag'] !== 'career' ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
    ) {
      res.writeHead(403).end()
      return
    }
    if (!me) {
      const key = randomBytes(32).toString('hex')
      insert.run(key)
      const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')
      res.setHeader(
        'Set-Cookie',
        'hf=' +
          key +
          '; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000' +
          (local ? '' : '; Secure'),
      )
      me = account.get(key)
    }
  }
  res
    .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    .end(JSON.stringify({ me, leaders: standings.all() }))
}
export function finish(match: Duel, ids: (number | undefined)[]) {
  if (match.phase !== 'over' || match.players.some((p) => p.ready !== 'room')) return
  ids.forEach((id, i) => {
    if (id && ids.indexOf(id) === ids.lastIndexOf(id))
      record.run(
        match.players[i].score,
        Number(side(match.format, i) === side(match.format, match.winner)),
        id,
      )
  })
}
