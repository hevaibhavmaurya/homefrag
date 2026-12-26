// WebXR getDepthInMeters already converts normalized view coordinates to depth UVs.
export function depthAt(info: XRCPUDepthInformation | undefined | null, u: number, v: number) {
  if (!info || !(u >= 0 && u < 1 && v >= 0 && v < 1)) return 0
  const d = info.getDepthInMeters(u, v)
  return Number.isFinite(d) && d > 0 ? d : 0
}
export function rayDistance(depth: number, cosine: number) {
  return depth > 0 && cosine > 0.01 ? depth / cosine : 0
}
