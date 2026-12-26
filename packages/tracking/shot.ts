// Reject out-of-order or old inference, including work from a previous calibration.
export class ShotGate {
  generation = 0
  reset() {
    this.generation++
  }
  valid(generation: number, captured: number, now: number, depth: number, dist: number) {
    return (
      this.generation === generation &&
      now >= captured &&
      now - captured <= 250 &&
      depth > 0 &&
      Math.abs(dist - depth) < 0.5
    )
  }
}
