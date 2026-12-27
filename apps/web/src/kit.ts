import * as T from 'three'
import { throwable } from './throwables.ts'
import { ORDNANCE } from '../../../packages/content/index.ts'

// Render once per loadout, using the existing WebGL context even in a full lobby.
const images = new Map<string, string>()
export function previewKit(index: number, bomb = false) {
  const game = window.homefrag.game,
    gun = game.guns[index]
  const key = bomb
    ? 'throw' + index
    : 'gun' + index + '-' + gun.device.visible + '-' + gun.g.getObjectByName('receiver')?.uuid
  if (images.has(key)) return images.get(key)!
  const w = bomb ? 144 : 384,
    h = 144
  const scene = new T.Scene(),
    model = new T.Group()
  if (bomb) model.add(throwable(index))
  else
    for (const part of gun.g.children) {
      if (part === gun.grip || part === gun.support) continue
      const item = part.clone()
      if (part === gun.magazine || part === gun.slide) {
        item.visible = part !== gun.magazine || gun.model !== 'haymaker'
        item.position.setScalar(0)
        item.rotation.set(0, 0, 0)
      }
      model.add(item)
    }
  if (bomb) model.rotation.set(0.28, 0.56, -0.28)
  else model.rotation.set(0.12, -1.34, 0.09, 'YXZ')
  const box = new T.Box3().setFromObject(model),
    size = box.getSize(new T.Vector3())
  model.position.sub(box.getCenter(new T.Vector3()))
  const sy = Math.max(size.y, (size.x * h) / w) * 0.55,
    sx = (sy * w) / h
  const cam = new T.OrthographicCamera(-sx, sx, sy, -sy, 0.01, 6)
  cam.position.z = 2
  const keyLight = new T.DirectionalLight(0xfff2d5, 3.9)
  keyLight.position.set(-2, 4, 2)
  scene.add(model, keyLight, new T.HemisphereLight(0xeeffff, 0x99aacc, 2))
  scene.environment = game.scene.environment
  const target = new T.WebGLRenderTarget(w, h, { samples: 2 })
  target.texture.colorSpace = T.SRGBColorSpace
  const r = game.renderer,
    prior = r.getRenderTarget(),
    pixels = new Uint8Array(w * h * 4)
  try {
    r.setRenderTarget(target)
    r.render(scene, cam)
    r.readRenderTargetPixels(target, 0, 0, w, h, pixels)
  } finally {
    r.setRenderTarget(prior)
    target.dispose()
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!,
    frame = ctx.createImageData(w, h)
  for (let y = 0; y < h; y++)
    frame.data.set(pixels.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4)
  ctx.putImageData(frame, 0, 0)
  const url = canvas.toDataURL()
  images.set(key, url)
  return url
}
export function showThrow(slot: HTMLElement, index: number, left: number) {
  const root = slot.parentElement!
  let popup = root.querySelector<HTMLElement>('.throwCard')
  if (!popup) {
    popup = document.createElement('div')
    popup.className = 'throwCard'
    popup.innerHTML = '<img alt=""><div><b></b><small></small></div>'
    root.append(popup)
  }
  popup.dataset.kind = ORDNANCE[index]
  popup.querySelector('img')!.src = previewKit(index, true)
  popup.querySelector('b')!.textContent = ORDNANCE[index] + '  ×' + left
  popup.querySelector('small')!.textContent = ['Blast damage', 'Smoke screen', 'Stun drones'][index]
  popup.getAnimations().forEach((a) => a.cancel())
  popup.animate(
    [
      { opacity: 0, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'translateY(0)', offset: 0.1 },
      { opacity: 1, offset: 0.8 },
      { opacity: 0 },
    ],
    1400,
  )
}
