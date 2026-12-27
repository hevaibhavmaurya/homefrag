// Android opens the installed game in landscape. iOS ignores the manifest orientation and has no
// orientation lock, so an upright iPhone draws the menus sideways instead. Turning the phone
// brings real landscape, and the page goes back to normal. AR and camera play still need that:
// the camera picture must match how the phone is held.
const iphone =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const upright = matchMedia('(orientation: portrait)')

export const sideways = () => iphone && upright.matches
export const viewWidth = () => (sideways() ? innerHeight : innerWidth)
export const viewHeight = () => (sideways() ? innerWidth : innerHeight)
// Pointer travel along and across the drawn screen.
export const pointAlong = (e: PointerEvent) => (sideways() ? e.clientY : e.clientX)
export const pointAcross = (e: PointerEvent) => (sideways() ? -e.movementX : e.movementY)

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
      (_, side) => 'safe-area-inset-' + other[side],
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
frame.textContent = `
body{position:fixed!important;top:0;left:100vw;width:100dvh!important;height:100vw!important;transform-origin:0 0;transform:rotate(90deg)}
:where(dialog:modal){max-width:calc(100dvh - 24px);max-height:calc(100vw - 24px)}
dialog:modal{inset:auto!important;left:50vw!important;top:50dvh!important;margin:0!important;translate:-50% -50%;rotate:90deg}
#panel:modal:has(.matchHall){width:100dvh!important;height:100vw!important}`
const originals = new Map<HTMLStyleElement, string>()
function apply() {
  const on = sideways()
  if (on === frame.isConnected) return
  if (on) {
    for (const style of document.querySelectorAll('style')) {
      originals.set(style, style.textContent)
      style.textContent = turnCss(style.textContent)
    }
    document.head.append(frame)
  } else {
    frame.remove()
    for (const [style, css] of originals) style.textContent = css
    originals.clear()
  }
}
export function followRotation() {
  upright.addEventListener('change', apply)
  apply()
}
