const iphone =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const upright = matchMedia('(orientation: portrait)')

let direction = 1
export const sideways = () => upright.matches
export const quarterTurn = () => (sideways() ? direction : 0)
export const viewWidth = () => (sideways() ? innerHeight : innerWidth)
export const viewHeight = () => (sideways() ? innerWidth : innerHeight)
// Pointer travel along and across the drawn screen.
export const pointAlong = (e: PointerEvent) => (sideways() ? direction * e.clientY : e.clientX)
export const pointAcross = (e: PointerEvent) =>
  sideways() ? -direction * e.movementX : e.movementY

const other: Record<string, string> = {
  w: 'h',
  h: 'w',
  width: 'height',
  height: 'width',
  portrait: 'landscape',
  landscape: 'portrait',
  top: 'right',
  left: 'top',
  right: 'bottom',
  bottom: 'left',
}
// Rewrite styles for a screen turned a quarter clockwise: its width is the phone's height.
export function turnCss(css: string) {
  return css
    .replace(/(\d)([dsl]?)v([wh])\b/g, (_, n, size, axis) => n + size + 'v' + other[axis])
    .replace(
      /safe-area-inset-(top|left|right|bottom)/g,
      (_, side) => 'safe-area-inset-' + (direction > 0 ? other[side] : other[other[other[side]]]),
    )
    .replace(/touch-action:\s*pan-y/g, 'touch-action:pan-x pan-y')
    .replace(/@media[^{]*/g, (query) =>
      query
        .replace(/\b(portrait|landscape)\b/g, (word) => other[word])
        .replace(/\b(width|height)\b/g, (word) => other[word])
        // Both the written form and the range form the build turns it into.
        .replace(
          /\b(min|max)-aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/g,
          (_, bound, w, h) => (bound === 'max' ? 'min' : 'max') + '-aspect-ratio:' + h + '/' + w,
        )
        .replace(
          /\baspect-ratio\s*([<>])=\s*(\d+)\s*\/\s*(\d+)/g,
          (_, sign, w, h) => 'aspect-ratio' + (sign === '<' ? '>' : '<') + '=' + h + '/' + w,
        ),
    )
}

const frame = document.createElement('style')
function css() {
  return `
body{position:fixed!important;top:${direction > 0 ? '0' : '100dvh'};left:${direction > 0 ? '100vw' : '0'};width:100dvh!important;height:100vw!important;transform-origin:0 0;transform:rotate(${direction * 90}deg)}
:where(dialog:modal){max-width:calc(100dvh - 24px);max-height:calc(100vw - 24px)}
dialog:modal{inset:auto!important;left:50vw!important;top:50dvh!important;margin:0!important;translate:-50% -50%;rotate:${direction * 90}deg}
#panel:modal:has(.matchHall){width:100dvh!important;height:100vw!important}
body video,body #roomView{position:fixed!important;inset:auto!important;left:50%!important;top:50%!important;width:100vw!important;height:100dvh!important;translate:-50% -50%;rotate:${-direction * 90}deg}`
}
const originals = new Map<HTMLStyleElement, string>()
function apply() {
  const on = sideways()
  if (on === frame.isConnected) return
  if (on) {
    for (const style of document.querySelectorAll('style')) {
      originals.set(style, style.textContent)
      style.textContent = turnCss(style.textContent)
    }
    document.body.dataset.turn = String(direction)
    frame.textContent = css()
    document.head.append(frame)
  } else {
    delete document.body.dataset.turn
    frame.remove()
    for (const [style, css] of originals) style.textContent = css
    originals.clear()
  }
}
export function followRotation() {
  let pending = 0,
    since = 0
  window.addEventListener('devicemotion', (e) => {
    const g = e.accelerationIncludingGravity
    const x = g?.x ?? 0
    if (!sideways() || Math.abs(x) < 5 || Math.abs(x) < Math.abs(g?.y ?? 0) + 1) {
      pending = 0
      return
    }
    const next = Math.sign(x) * (iphone ? -1 : 1)
    if (next !== pending) {
      pending = next
      since = performance.now()
      return
    }
    if (next === direction || performance.now() - since < 220) return
    direction = next
    document.body.dataset.turn = String(direction)
    frame.textContent = css()
    for (const [style, original] of originals) style.textContent = turnCss(original)
    window.dispatchEvent(new Event('resize'))
  })
  window.addEventListener(
    'click',
    () => {
      if (iphone) {
        const motion = window.DeviceMotionEvent as typeof DeviceMotionEvent & {
          requestPermission?: () => Promise<string>
        }
        void motion?.requestPermission?.().catch(() => {})
      } else if (/Android/.test(navigator.userAgent)) {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>
        }
        void (async () => {
          try {
            await document.documentElement.requestFullscreen()
          } catch {}
          try {
            await orientation?.lock?.('landscape')
          } catch {}
        })()
      }
    },
    { once: true, capture: true },
  )
  upright.addEventListener('change', apply)
  apply()
}
