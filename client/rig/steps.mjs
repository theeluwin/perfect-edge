import {steps as stepBalance} from '../generated/balance.mjs';
// The travelled curve is the path of the axis, not the path the blade cuts.
// For mean velocity v along Z and a blade turned by a relative angle φ,
// the velocity tangent to the runner is 2v cos(φ) (sin(φ), cos(φ)).
// Subtract the mean and integrate for constant spin rate ω: the displacement
// is v/(2ω) (-cos(2φ), sin(2φ)). Apply most of it via the skating hip,
// keeping the shoulders travelling steadily. Fade over entry and exit.
import { Quaternion, Vector3 } from 'three'
import { METRES } from './model.mjs'
const up = new Vector3(0, 1, 0)
const clamp = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}
export function twizzleRocker(b, g, angle, unit) {
  const { sign, start } = g.twizzle
  const side = g.foot
  const w = smooth((g.now - start) / 15)
  if (!w || !side) return
  // The direction is selected by the turn command, independent of the
  // supporting leg. Match the configured rotation period and path speed (m/s)
  // rather than a nominal speed from the animation preview.
  const omega = sign * 2 * Math.PI * 60 / stepBalance.twizzle.ticksPerTurn
  const speed = g.speed * 0.06
  const radius = w * sign * Math.min(0.143, speed / (2 * Math.abs(omega))) * unit / METRES
  const leg = b['Thigh.' + side],
    boot = b['Foot.' + side]
  const hip = new Vector3().setFromMatrixPosition(leg.matrixWorld)
  const toward = new Vector3().setFromMatrixPosition(boot.matrixWorld).sub(hip)
  const desired = toward.clone()
  desired.x -= radius * Math.cos(angle)
  desired.z += radius * Math.sin(angle)
  desired.y = -Math.sqrt(Math.max(0, toward.lengthSq() - desired.x ** 2 - desired.z ** 2))
  const delta = new Quaternion().setFromUnitVectors(toward.normalize(), desired.normalize())
  const parent = new Quaternion().setFromRotationMatrix(leg.parent.matrixWorld)
  const face = new Quaternion().setFromRotationMatrix(boot.matrixWorld)
  leg.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent))
  leg.updateWorldMatrix(false, true)
  // Edge roll changes sign on each forward/backward half turn. Preserve the
  // toe heading through the hip correction and pivot along the steel itself.
  const yaw = new Quaternion().setFromAxisAngle(up, side === 'L' ? 0.177 : -0.177)
  const roll = new Quaternion().setFromAxisAngle(
    new Vector3(0, 0, 1),
    -Math.sign(omega) * 0.14 * w * Math.cos(angle),
  )
  face.multiply(yaw).multiply(roll).multiply(yaw.invert())
  boot.quaternion.copy(
    new Quaternion().setFromRotationMatrix(boot.parent.matrixWorld).invert().multiply(face),
  )
  boot.updateWorldMatrix(false, true)
}
