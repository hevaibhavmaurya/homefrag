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
  const label = reload ? '↻' : ammo + '/' + capacity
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

export function roomPause(active: boolean, release: () => void) {
  const button = document.getElementById('pauseAR')!
  const overlay = document.getElementById('overlay')!
  let paused = false
  button.hidden = !active
  button.textContent = 'Ⅱ'
  overlay.classList.remove('resting')
  button.onclick = () => {
    paused = !paused
    release()
    button.textContent = paused ? 'Resume' : 'Ⅱ'
    overlay.classList.toggle('resting', paused)
  }
  return () => paused
}

export function hurt() {
  document
    .getElementById('overlay')!
    .animate(
      [{ boxShadow: 'inset 0 0 10vh #ff351ec4' }, { boxShadow: 'inset 0 0 0 transparent' }],
      450,
    )
}
