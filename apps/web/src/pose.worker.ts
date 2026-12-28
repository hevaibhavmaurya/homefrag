import { outfit } from '../../../packages/tracking/outfit.ts'

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
async function start() {
  const files = await FilesetResolver.forVisionTasks(self.location.origin + '/v1/vision', true)
  const responses = await Promise.all(
    [files.wasmLoaderPath, files.wasmBinaryPath, '/v1/vision/pose.task'].map((url) => fetch(url)),
  )
  const total = responses.reduce((n, r) => n + Number(r.headers.get('X-Original-Size')), 0)
  let loaded = 0,
    progress = -1
  const buffers = await Promise.all(
    responses.map(async (response) => {
      if (!response.ok || !response.body) throw Error('Download failed')
      const reader = response.body.getReader()
      const chunks: BlobPart[] = []
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        loaded += value.length
        const next = Math.floor((100 * loaded) / total)
        if (total && progress !== next) self.postMessage({ progress: (progress = next) })
      }
      return new Blob(chunks, { type: response.headers.get('Content-Type')! })
    }),
  )
  files.wasmLoaderPath = URL.createObjectURL(buffers[0])
  files.wasmBinaryPath = URL.createObjectURL(buffers[1])
  const vision = await PoseLandmarker.createFromOptions(files, {
    baseOptions: {
      modelAssetBuffer: new Uint8Array(await buffers[2].arrayBuffer()),
    },
    runningMode: 'VIDEO',
    numPoses: 6,
    outputSegmentationMasks: self.name === 'silhouette',
    minPoseDetectionConfidence: 0.6,
  })
  URL.revokeObjectURL(files.wasmLoaderPath)
  URL.revokeObjectURL(files.wasmBinaryPath)
  self.onmessage = ({
    data,
  }: {
    data: {
      pixels: Uint8ClampedArray<ArrayBuffer>
      at: number
      w: number
      h: number
    }
  }) => {
    const { pixels, at, w, h } = data
    // Callback masks belong to MediaPipe and expire on return. Send only
    // the strongest probability in a small patch at the sight, never pixels.
    vision.detectForVideo(new ImageData(pixels, w, h), at, (result) => {
      const foreground = result.segmentationMasks?.map((mask) => {
        const values = mask.getAsFloat32Array()
        const x = Math.floor(mask.width / 2),
          y = Math.floor(mask.height / 2)
        let peak = 0
        for (let row = y - 1; row <= y + 1; row++)
          for (let col = x - 1; col <= x + 1; col++)
            peak = Math.max(peak, values[row * mask.width + col])
        return peak
      })
      self.postMessage({
        at,
        foreground,
        poses: result.landmarks,
        outfits: result.landmarks.map((body) => outfit(body, pixels, w, h)),
      })
    })
  }
  self.postMessage({ ready: true })
}
start().catch(() => self.postMessage({ error: true }))
