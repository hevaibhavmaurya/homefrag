let worker: Worker | undefined
let ready = false
let report = (_text: string) => {}
export function releaseDetection() {
  worker?.terminate()
  worker = undefined
  ready = false
  report('')
}
export function warmDetection(update?: (text: string) => void) {
  if (update) report = update
  if (worker) return worker
  report('Downloading player detection 0%')
  const current = new Worker(new URL('./pose.worker.ts', import.meta.url), {
    type: 'module',
    name: new URLSearchParams(location.search).get('silhouette') === '1' ? 'silhouette' : 'pose',
  })
  worker = current
  function fail() {
    if (worker !== current) return
    releaseDetection()
    report('Detection failed. Tap Retry.')
  }
  current.addEventListener('error', fail)
  current.addEventListener('message', ({ data }) => {
    if (worker !== current) return
    if (data.error) fail()
    else if (data.ready) {
      ready = true
      report('')
    } else if (data.progress !== undefined)
      report(
        data.progress < 100
          ? 'Downloading player detection ' + data.progress + '%'
          : 'Starting player detection…',
      )
  })
  return current
}
export const detectionReady = () => ready
