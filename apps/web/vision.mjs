// Optional on-device vision assets. Keep the model out of Git.
import { mkdirSync, copyFileSync, readFileSync, renameSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
const dir = 'public/vision/'
mkdirSync(dir, { recursive: true })
const verified = (path) => {
  try {
    return (
      createHash('sha256').update(readFileSync(path)).digest('hex') ===
      '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'
    )
  } catch {
    return false
  }
}
if (!verified(dir + 'pose.task')) {
  execFileSync('curl', [
    '--fail',
    '--location',
    '--retry',
    '2',
    '-o',
    dir + 'model.tmp',
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  ])
  if (!verified(dir + 'model.tmp')) throw Error('Unexpected pose model checksum')
  renameSync(dir + 'model.tmp', dir + 'pose.task')
}
for (const ext of ['js', 'wasm']) {
  const file = 'vision_wasm_module_internal.' + ext
  copyFileSync('node_modules/@mediapipe/tasks-vision/wasm/' + file, dir + file)
}

// Optional for solo WebXR. Pose matches and manual mapping remain available
// when this model cannot be provisioned.
const furniture = dir + 'furniture.tflite'
const validFurniture = () => {
  try {
    return (
      createHash('sha256').update(readFileSync(furniture)).digest('hex') ===
      '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb'
    )
  } catch {
    return false
  }
}
if (!validFurniture()) {
  try {
    execFileSync('curl', [
      '--fail',
      '--location',
      '--max-time',
      '45',
      '-o',
      dir + 'object.tmp',
      'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
    ])
    renameSync(dir + 'object.tmp', furniture)
    if (!validFurniture()) throw Error('Furniture model checksum mismatch')
  } catch {
    const { rmSync } = await import('node:fs')
    rmSync(furniture, { force: true })
    rmSync(dir + 'object.tmp', { force: true })
    console.warn('Furniture recognition unavailable')
  }
}
