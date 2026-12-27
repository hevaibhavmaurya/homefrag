import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision'
async function start() {
  const files = await FilesetResolver.forVisionTasks(self.location.origin + '/v1/vision', true)
  const detector = await ObjectDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: self.location.origin + '/v1/vision/furniture.tflite' },
    maxResults: 5,
    scoreThreshold: 0.56,
    categoryAllowlist: ['chair', 'couch', 'bed', 'dining table', 'tv'],
  })
  self.onmessage = ({ data: { pixels, w, h, at } }) => {
    const objects = detector.detect(new ImageData(pixels, w, h)).detections.flatMap((d) => {
      const b = d.boundingBox
      if (!b) return []
      return [
        {
          name: d.categories[0].categoryName,
          x: b.originX / w,
          y: b.originY / h,
          width: b.width / w,
          height: b.height / h,
        },
      ]
    })
    self.postMessage({ at, objects })
  }
  self.postMessage({ ready: true })
}
start().catch(() => self.postMessage({ ready: false }))
