import { closeSession, showSession, sessionOpen } from './sessionPanel.ts'
export function bindSights(button: HTMLElement, apply: (on: boolean) => void) {
  button.onpointerdown = (e) => {
    button.setPointerCapture(e.pointerId)
    apply(true)
    button.classList.add('lit')
  }
  button.onlostpointercapture =
    button.onpointercancel =
    button.onpointerup =
      () => {
        apply(false)
        button.classList.remove('lit')
      }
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
