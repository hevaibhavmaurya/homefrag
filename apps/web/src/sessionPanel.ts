import { save } from './device.ts'
import { uiTap } from './audio.ts'

type Panel = {
  mode: string
  title: string
  detail: string
  stats?: [string, string | number][]
  board?: string
  primary?: string
  disabled?: boolean
  onPrimary: () => void
  onLeave: () => void
  tool?: string
  onTool?: () => void
  maps?: boolean
}
const el = (id: string) => document.getElementById(id)!
const panel = document.createElement('section')
panel.id = 'liveBreak'
panel.setAttribute('role', 'dialog')
panel.setAttribute('aria-modal', 'true')
panel.setAttribute('aria-labelledby', 'sessionTitle')
panel.innerHTML = `<article>
<header><small></small><h2 id="sessionTitle"></h2><p></p></header>
<div class="sessionBody">
<div class="quick"><button data-sound></button><button data-hand></button><button data-feel></button><button data-tool></button></div>
<dl></dl><div class="standing"></div>
</div>
<footer><button data-quit>Leave</button><button data-resume>Resume</button></footer>
</article>`
const find = (selector: string) => panel.querySelector<HTMLElement>(selector)!
const primary = find('[data-resume]') as HTMLButtonElement
const quick = find('.quick')
const tool = find('[data-tool]')
let current: Panel | undefined
let mapOpen = false
let previousFocus: HTMLElement | null = null
let cachedStats = ''
function label(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value
}
function refresh() {
  const prefs = save.read()
  for (const [selector, title, enabled] of [
    ['[data-sound]', 'Sound', !prefs.muted],
    ['[data-hand]', 'Left hand', !!prefs.leftHand],
    ['[data-feel]', 'Haptics', !prefs.quietHaptics],
  ] as const) {
    const b = find(selector)
    label(b, title)
    b.setAttribute('aria-pressed', String(enabled))
  }
}
for (const [selector, id] of [
  ['[data-sound]', 'sound'],
  ['[data-hand]', 'hand'],
  ['[data-feel]', 'haptic'],
]) {
  find(selector).onclick = () => {
    el(id).click()
    refresh()
  }
}
function toggleMap(open: boolean) {
  mapOpen = open
  const maps = el('maps')
  if (open) find('.sessionBody').append(maps)
  else if (panel.contains(maps)) el('overlay').append(maps)
  quick.hidden = open || !!current?.stats
  label(find('[data-quit]'), open ? 'Back' : current?.stats ? 'Lobby' : 'Leave')
}
tool.onclick = () => {
  if (current?.maps) toggleMap(true)
  else current?.onTool?.()
}
primary.onclick = () => {
  uiTap()
  current?.onPrimary()
}
find('[data-quit]').onclick = () => {
  if (mapOpen) toggleMap(false)
  else current?.onLeave()
}
panel.onkeydown = (e) => {
  if (e.key === 'Escape') {
    e.stopPropagation()
    e.preventDefault()
    if (mapOpen) toggleMap(false)
    else if (!current?.stats && !primary.disabled) primary.click()
  }
  if (e.key === 'Tab') {
    const buttons = Array.from(panel.querySelectorAll('button')).filter(
      (b) => !b.disabled && b.offsetWidth,
    )
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    e.preventDefault()
    buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus()
  }
}
export function closeSession() {
  if (!current) return
  toggleMap(false)
  panel.remove()
  current = undefined
  previousFocus?.focus({ preventScroll: true })
  previousFocus = null
}
export function sessionOpen() {
  return !!current
}
export function showSession(cfg: Panel) {
  const opening = !current
  const changed = opening || !!current?.stats !== !!cfg.stats
  current = cfg
  if (opening) {
    previousFocus = document.activeElement as HTMLElement
    const parent = el('overlay').hidden ? document.body : el('overlay')
    parent.append(panel)
  }
  if (changed) {
    toggleMap(false)
    refresh()
    panel.scrollTop = 0
  }
  label(find('small'), cfg.mode)
  label(find('h2'), cfg.title)
  label(find('p'), cfg.detail)
  label(tool, cfg.tool ?? '')
  tool.hidden = !cfg.tool
  const stats = find('dl')
  stats.hidden = !cfg.stats
  const key = JSON.stringify(cfg.stats)
  if (cfg.stats && cachedStats !== key) {
    cachedStats = key
    stats.replaceChildren(
      ...cfg.stats.map(([name, value]) => {
        const group = document.createElement('div')
        const dt = document.createElement('dt'),
          dd = document.createElement('dd')
        dt.textContent = name
        dd.textContent = String(value)
        group.append(dt, dd)
        return group
      }),
    )
  }
  label(find('.standing'), cfg.board ?? '')
  label(primary, cfg.primary ?? (cfg.stats ? 'Play again' : 'Resume'))
  primary.disabled = !!cfg.disabled
  if (changed) (primary.disabled ? find('[data-quit]') : primary).focus({ preventScroll: true })
}
