import { outfit } from '../../../packages/tracking/outfit.ts'

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
async function start() {
  const files = await FilesetResolver.forVisionTasks(self.location.origin + '/vision', true)
  const vision = await PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: self.location.origin + '/vision/pose.task' },
    runningMode: 'VIDEO',
    numPoses: 6,
    minPoseDetectionConfidence: 0.6,
  })
  self.onmessage = ({
    data,
  }: {
    data: { pixels: Uint8ClampedArray<ArrayBuffer>; at: number; w: number; h: number }
  }) => {
    const { pixels, at, w, h } = data
    const result = vision.detectForVideo(new ImageData(pixels, w, h), at)
    self.postMessage({
      at,
      poses: result.landmarks,
      outfits: result.landmarks.map((body) => outfit(body, pixels, w, h)),
    })
  }
  self.postMessage({ ready: true })
}
start().catch(() => self.postMessage({ error: true }))
