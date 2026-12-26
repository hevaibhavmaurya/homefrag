// Every drone and gun is built from code, so there are no model files to download.
import * as T from 'three'

const std = (color: number, rough = 0.45, metal = 0.15, extra = {}) =>
  new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra })

export const MAT = {
  red: std(0xe8391c, 0.35),
  teal: std(0x0f7f86, 0.35),
  ivory: std(0xf1e7d3, 0.4),
  dark: std(0x24262a, 0.5, 0.6),
  steel: std(0x9aa0a6, 0.3, 0.9),
  black: std(0x101113, 0.25, 0.5),
  yellow: std(0xffc61a, 0.4),
  plum: std(0x4a1220, 0.35, 0.3),
}
const glow = (color: number, k = 1) =>
  new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), toneMapped: false })

const mesh = (geo: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0) => {
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  return m
}

let glowTex: T.CanvasTexture
export function glowTexture() {
  if (glowTex) return glowTex
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!,
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.25, 'rgba(255,255,255,.55)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return (glowTex = new T.CanvasTexture(c))
}
export function glowSprite(color: number, size: number) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTexture(),
      color,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  s.scale.setScalar(size)
  return s
}

export { makeDrone } from './drone.ts'
export { makeGun } from './arsenal.ts'
export function ammoCrate() {
  const g = new T.Group()
  g.add(mesh(new T.BoxGeometry(0.32, 0.19, 0.21), MAT.dark))
  for (let i = -1; i <= 1; i++) g.add(mesh(new T.BoxGeometry(0.032, 0.2, 0.22), MAT.yellow, i * 0.074))
  return g
}

export function makePickup() {
  const g = new T.Group()
  g.add(
    mesh(new T.BoxGeometry(0.2, 0.2, 0.2), MAT.ivory),
    mesh(new T.BoxGeometry(0.13, 0.04, 0.21), MAT.red),
    mesh(new T.BoxGeometry(0.04, 0.13, 0.21), MAT.red),
    mesh(new T.BoxGeometry(0.21, 0.04, 0.13), MAT.red),
    mesh(new T.BoxGeometry(0.21, 0.13, 0.04), MAT.red),
    glowSprite(0xffffff, 0.7),
  )
  return g
}

import depot from './media/depot.webp'
export function makeRoom() {
  const g = new T.Group()
  const tex = new T.TextureLoader().load(depot)
  tex.colorSpace = T.SRGBColorSpace
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { pano: { value: tex } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D pano; varying vec2 vUv;
void main(){
vec3 c=texture2D(pano,vUv).rgb;
float l=dot(c,vec3(.2126,.7152,.0722));
c=mix(vec3(l),c,.46)*vec3(.59,.71,.84);
c+=vec3(.008,.015,.018);
gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`,
  })
  const sky = new T.Mesh(new T.SphereGeometry(30, 60, 36), material)
  sky.rotation.y = 1.06
  sky.renderOrder = -10
  g.add(sky)
  return g
}
