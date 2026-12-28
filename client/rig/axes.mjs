// Anatomical axes in the bind frame. All authored rotations use degrees.
import { Quaternion, Vector3 } from 'three'
const left = new Vector3(1, 0, 0)
const up = new Vector3(0, 1, 0)
const forward = new Vector3(0, 0, 1)
export const radians = Math.PI / 180
export const X = (a) => new Quaternion().setFromAxisAngle(left, a * radians)
export const Y = (a) => new Quaternion().setFromAxisAngle(up, a * radians)
export const Z = (a) => new Quaternion().setFromAxisAngle(forward, a * radians)
