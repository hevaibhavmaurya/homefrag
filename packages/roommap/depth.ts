// CPU WebXR depth data is valid for this animation frame only.
export function depthAt(info: XRCPUDepthInformation | undefined | null, u: number, v: number) {
  if (!info || u < 0 || u > 1 || v < 0 || v > 1) return 0
  const m = info.normDepthBufferFromNormView.matrix
  const x = m[0] * u + m[4] * v + m[12],
    y = m[1] * u + m[5] * v + m[13]
  if (x < 0 || x >= 1 || y < 0 || y >= 1) return 0
  const d = info.getDepthInMeters(x, y)
  return Number.isFinite(d) && d > 0 ? d : 0
}
