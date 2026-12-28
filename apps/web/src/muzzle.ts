import * as T from 'three'

let texture: T.CanvasTexture | undefined

// One shared, soft amber halo with short asymmetric jets around a hot core.
function spark() {
  if (texture) return texture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d')!
  ctx.translate(48, 48)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 48)
  glow.addColorStop(0, '#ffffef')
  glow.addColorStop(0.19, '#ffbb52ee')
  glow.addColorStop(0.5, '#ff731538')
  glow.addColorStop(1, '#ff520000')
  ctx.fillStyle = glow
  ctx.fillRect(-48, -48, 96, 96)
  ctx.globalCompositeOperation = 'lighter'
  for (const length of [44, 22, 36, 26, 40, 17, 30]) {
    ctx.rotate((Math.PI * 2) / 7)
    const flame = ctx.createLinearGradient(0, 0, length, 0)
    flame.addColorStop(0, '#fffbd8')
    flame.addColorStop(0.45, '#ffb132b0')
    flame.addColorStop(1, '#ff620000')
    ctx.fillStyle = flame
    ctx.beginPath()
    ctx.moveTo(0, -6)
    ctx.lineTo(length, 1)
    ctx.lineTo(0, 6)
    ctx.fill()
  }
  texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

// A single flash per discharge, independent of pellet count and hit distance.
export function muzzleFlash(parent: T.Object3D) {
  const flash = new T.Sprite(
    new T.SpriteMaterial({
      map: spark(),
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  flash.name = 'muzzleFlash'
  flash.visible = false
  parent.add(flash)
  return (tip: T.Vector3, age: number, zoom: number, reduced: boolean) => {
    flash.visible = !reduced && age >= 0 && age < 0.055
    if (!flash.visible) return
    flash.position.copy(tip)
    const fade = 1 - age / 0.055
    flash.material.opacity = fade * (1 - 0.45 * zoom)
    flash.scale.setScalar((0.14 + 0.09 * fade) * (1 - 0.35 * zoom))
  }
}
