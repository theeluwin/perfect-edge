// Blade contacts in metres. The rig's ground clamp uses the same profile.
import { METRES } from './model.mjs'
const { cos, sin, abs, min } = Math
const c = cos(0.177),
  s = sin(0.177)
const sides = ['L', 'R']
export const bladeProfile = [
  [-46, 2],
  [-44, 1],
  [-18, 0.35],
  [13, 0],
  [36, 0.16],
  [54, 0.55],
  [67, 2],
  [76, 4],
  [85.4, 3.5],
  [90.4, 5.6],
  [94, 8],
  [95, 12],
]
// A contact solve depends on the hips and the two blade chains alone.
// Delay updating the upper body until the final yaw and height are known.
export function updateLegs(b) {
  b.Hips.updateWorldMatrix(true, false)
  b['Thigh.L'].updateWorldMatrix(false, true)
  b['Thigh.R'].updateWorldMatrix(false, true)
}
export function trackSample(bones, path, unit = 1) {
  const { yaw, x, z, speed, vx, vz } = path
  const cy = cos(yaw),
    sy = sin(yaw)
  const root = (bones.Root ?? bones.Hips).matrixWorld.elements
  const row = { x, z, speed, vx, vz, angle: Math.atan2(root[8], root[10]) + yaw, h: Infinity }
  for (const side of sides) {
    const e = bones['Foot.' + side].matrixWorld.elements
    const a = side === 'L' ? s : -s
    const tx = a * e[0] + c * e[8],
      ty = a * e[1] + c * e[9],
      tz = a * e[2] + c * e[10]
    const rail = c * e[1] - a * e[9]
    let lo = Infinity,
      dist = 0,
      up = 0
    for (let i = 0; i < bladeProfile.length; i++) {
      const [l, r] = bladeProfile[i]
      const y = e[13] + unit * ((r - 72) * e[5] + l * ty - 1.7 * abs(rail))
      if (y < lo) {
        lo = y
        dist = l
        up = r - 72
      }
    }
    row.h = min(row.h, lo * METRES)
    if (lo * METRES > 0.0025) continue
    const X = (e[12] + unit * (dist * tx + up * e[4])) * METRES
    const Z = (e[14] + unit * (dist * tz + up * e[6])) * METRES
    // [X, Z, edge inclination, blade heading, lengthwise contact]
    row[side] = [x + cy * X + sy * Z, z + cy * Z - sy * X, rail, Math.atan2(tx, tz) + yaw, dist]
  }
  return row
}
