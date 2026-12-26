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
