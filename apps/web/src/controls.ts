import { closeSession, showSession, sessionOpen } from './sessionPanel.ts'

// Phones start text selection, the magnifier or a menu when a finger rests on the screen, then
// cancel the touch. Stop that on [data-hold] buttons, which act on pointer events, not clicks.
export function guardTouches() {
  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.cancelable && (e.target as Element).closest?.('[data-hold]')) e.preventDefault()
    },
    { passive: false },
  )
  document.addEventListener('selectstart', (e) => {
    const node = e.target as Node
    const from = node instanceof Element ? node : node.parentElement
    if (!from?.closest('input, textarea, #leaders')) e.preventDefault()
  })
}

const TAP = 300
// A tap keeps the sights up until the next tap. A longer press shows them only while held.
// The 'lit' class is the state, so code that lowers the sights only has to remove it.
export function bindSights(button: HTMLElement, apply: (on: boolean) => void) {
  let since = 0,
    wasOn = false
  const set = (on: boolean) => {
    apply(on)
    button.classList.toggle('lit', on)
  }
  button.classList.remove('lit')
  button.onpointerdown = (e) => {
    button.setPointerCapture(e.pointerId)
    since = e.timeStamp
    wasOn = button.classList.contains('lit')
    set(true)
  }
  // No pointercancel handler: a touch taken away by the phone must not lower the sights.
  button.onpointerup = (e) => set(e.timeStamp - since < TAP && !wasOn)
}

export function meters(hp: number, ammo: number, capacity: number, reload: number, maximum = 100) {
  const root = document.getElementById('meters')!
  const health = root.children[0] as HTMLElement,
    rounds = root.children[1] as HTMLElement
  const label = reload ? '…' : ammo + '/' + capacity
  if (health.textContent !== String(hp)) {
    health.textContent = String(hp)
    health.style.setProperty('--fill', String(hp / maximum))
  }
  if (rounds.textContent !== label) {
    rounds.textContent = label
    rounds.style.setProperty('--fill', String(ammo / capacity))
    rounds.style.setProperty('--count', String(capacity))
  }
}

const PAUSE =
  '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>'
export function roomPause(active: boolean, release: () => void) {
  const button = document.getElementById('pauseAR')!
  button.hidden = !active
  button.innerHTML = PAUSE
  button.removeAttribute('disabled')
  button.title = 'Pause'
  const resume = () => {
    closeSession()
    release()
  }
  button.onclick = () => {
    if (sessionOpen()) return resume()
    release()
    showSession({
      mode: 'Solo  /  Room tracking',
      title: 'Paused',
      detail: 'Your run is on hold.',
      maps: true,
      tool: 'Room layout',
      onPrimary: resume,
      onLeave: () => document.getElementById('exit')!.click(),
    })
  }
  return () => active && sessionOpen()
}

export function hurt() {
  document
    .getElementById('overlay')!
    .animate(
      [{ boxShadow: 'inset 0 0 10vh #ff351ec4' }, { boxShadow: 'inset 0 0 0 transparent' }],
      450,
    )
}
