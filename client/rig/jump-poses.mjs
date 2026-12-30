// Short pose vocabulary used by the continuous jump sampler. Poses are
// expressed in joint-local coordinates, and built once at each rig scale.
import { Quaternion, Vector3, MathUtils } from 'three'
import { radians, X, Y, Z } from './axes.mjs'
import { updateLegs } from './ice-contact.mjs'
const V = (...p) => new Vector3(...p)
export const sideOf = (s) => (s === 1 ? 'L' : 'R')
// Distinct wind-up, push-off, first contact and deceleration silhouettes.
// Build once in the same local bind frames as the editor. Lengths never scale.
const att = (x = 0, y = 0, z = 0) => Y(y).multiply(Z(z)).multiply(X(x))
export function shape(b, bank, key, kind, floorContact) {
  const euler = key === 'euler'
  const k = euler ? 'loop' : key
  const q = { ...bank[k] },
    world = { Root: new Quaternion() }
  const unit = b.Head.position.length() / 45
  function frame(key, rotation) {
    const parent = b[key].parent.name
    q[key] = world[parent].clone().invert().multiply(rotation)
    world[key] = rotation
  }
  function limb(key, end, rot) {
    const correction = new Quaternion().setFromUnitVectors(b[end].position.clone().normalize(), V(0, -1, 0))
    frame(key, rot.clone().multiply(correction))
  }
  function torso(pitch, yaw, lean, gaze, turn, hips) {
    const low = att(hips ?? pitch * 0.46, yaw * 0.28, lean * 0.55),
      high = att(pitch, yaw, lean)
    frame('Hips', low)
    frame('Spine', low.clone().slerp(high, 0.35))
    frame('Chest', low.clone().slerp(high, 0.72))
    frame('UpperChest', high)
    frame('Neck', high.clone().slerp(att(gaze, turn, lean * 0.35), 0.48))
    frame('Head', att(gaze, turn, lean * 0.35))
  }
  function leg(s, thigh, knee, bank, boot = 0, edge = 0, heading = 0) {
    const side = '.' + sideOf(s),
      sh = att(thigh, heading, bank)
    limb('Thigh' + side, 'Shin' + side, sh)
    limb('Shin' + side, 'Foot' + side, sh.clone().multiply(X(knee)))
    frame('Foot' + side, att(boot, heading, edge).multiply(Y((-s * 0.177) / radians)))
  }
  function arm(s, lift, sweep, bend, turn = 0, roll = -13, hand = 5) {
    const side = '.' + sideOf(s)
    const upper = Y(-s * sweep)
      .multiply(Z(s * lift))
      .multiply(Y(s * turn))
    const fore = upper
      .clone()
      .multiply(X(-bend))
      .multiply(Y(s * roll))
    frame(
      'Shoulder' + side,
      world.UpperChest.clone()
        .multiply(Y(-s * MathUtils.clamp(0.15 * sweep, -10, 13)))
        .multiply(Z(s * MathUtils.clamp((lift - 32) * 0.18, 0, 23))),
    )
    limb('UpperArm' + side, 'Forearm' + side, upper)
    limb('Forearm' + side, 'Hand' + side, fore)
    frame('Hand' + side, fore.clone().multiply(Z(-s * hand)))
  }
  // Each flying spin has a left skating leg here. The pose bank mirrors
  // the whole entry for a right pivot. In particular, the upright must
  // never use either the camel scissors or a jump's right-foot check.
  if (k === 'spin') {
    if (kind === 'load') {
      torso(24, 8, -6, 3, 4)
      leg(1, -37, 65, -6, 0, -5)
      leg(-1, 16, 60, -17, 79, -4)
      arm(1, 77, 12, 14)
      arm(-1, 69, -29, 17)
    } else if (kind === 'launch') {
      torso(11, 5, -3, 0, 6)
      leg(1, -17, 29, -5, 17, -3)
      leg(-1, -13, 60, -12, 63, -3)
      arm(1, 78, 32, 24)
      arm(-1, 73, 8, 22)
    } else if (kind === 'flight') {
      torso(4, -3, 0, -4, -3)
      leg(1, -22, 51, -5, 35)
      leg(-1, -60, 92, -9, 51)
      arm(1, 60, 50, 51, 19)
      arm(-1, 58, 44, 50, 18)
    } else if (kind === 'touch') {
      torso(9, -3, -3, 0, -6)
      leg(1, -18, 30, -5, 14, -3)
      leg(-1, -42, 83, -7, 46, -3)
      arm(1, 74, 26, 24)
      arm(-1, 72, 4, 28)
    } else {
      torso(17, -2, -4, 2, -6)
      leg(1, -33, 59, -5, 0, -4)
      leg(-1, -38, 86, -8, 58, -2)
      arm(1, 84, 11, 12)
      arm(-1, 78, -11, 15)
    }
  } else if (k === 'camel') {
    if (kind === 'load') {
      torso(62, 12, -6, 10, -7, 40)
      leg(1, -34, 60, -6, 0, -5)
      leg(-1, 82, 12, -12, 104, -4)
      arm(1, 86, -14, 12)
      arm(-1, 80, -42, 12)
    } else if (kind === 'launch') {
      torso(60, 9, -4, 11, -6, 38)
      leg(1, -18, 30, -6, 18, -4)
      leg(-1, 77, 9, -17, 106, -4, -7)
      arm(1, 91, 5, 9)
      arm(-1, 83, -42, 10)
    } else if (kind === 'flight') {
      // The lead skate opens out before reaching down to the rocker.
      torso(73, -7, 1, 14, -12, 51)
      leg(1, 14, 40, 22, 82, -6, -12)
      leg(-1, 75, 7, -26, 97, -3, 9)
      arm(1, 89, -7, 9)
      arm(-1, 82, -33, 12)
    } else if (kind === 'touch') {
      torso(71, 6, -4, 12, -11, 48)
      leg(1, -18, 29, -6, 18, -4)
      leg(-1, 84, 7, -10, 116, 0, -2)
      arm(1, 81, -13, 11, 5)
      arm(-1, 83, -13, 11, 3)
    } else {
      torso(75, 5, -4, 17, -15, 56)
      leg(1, -32, 57, -5, 0, -4)
      leg(-1, 89, 6, -10, 120, -2, -8)
      arm(1, 82, -27, 12)
      arm(-1, 84, -24, 13)
    }
  } else if (k === 'sit') {
    if (kind === 'launch') {
      torso(19, 6, -4, -5, 2)
      leg(1, -17, 26, -4, 18, -4)
      leg(-1, -39, 66, -15, 42, -2, -5)
      arm(1, 83, 26, 17, 12)
      arm(-1, 81, 20, 20, 13)
    } else if (kind === 'flight') {
      // Draw the take-off heel under the pelvis and extend the free leg.
      torso(39, -4, -2, 4, 0, 20)
      leg(1, -82, 123, 1, 60, -8)
      leg(-1, -92, 9, -11, -47, 1, -16)
      arm(1, 82, 53, 13, 1)
      arm(-1, 82, 49, 12, 1)
    } else {
      torso(35, 0, -2, 2, -2)
      leg(1, -31, 46, -4, 16, -3)
      leg(-1, -86, 7, -8, -45, -3, -4)
      arm(1, 75, 63, 11, 5)
      arm(-1, 75, 65, 12, 4)
    }
  } else if (kind === 'wind') {
    const s = k === 'toeloop' ? -1 : 1,
      f = k === 'lutz'
    torso(f ? 35 : 30, f ? -39 : -22, f ? -8 : 7, 3, f ? -42 : -15)
    // The inside edge of a flip starts nearer the hip than the
    // outside edge of a Lutz. Keep that shorter reach into compression.
    leg(s, k === 'flip' ? -34 : f ? -35 : -37, 57, f ? -11 : k === 'flip' ? 3 : 9, 0, f ? -11 : 8)
    // Kick up and back before the pick descends to the ice.
    leg(-s, 47, 24, -s * 7, 85, -s * 2)
    arm(1, 85, 34, 12, 6)
    arm(-1, 82, -43, 13, -5)
  } else if (kind === 'load') {
    if (k === 'axel') {
      torso(28, 10, -7, 3, 5)
      leg(1, -49, 75, -8, 0, -7)
      leg(-1, 30, 32, -11, 80, -7, 4)
      arm(1, 56, -48, 12, -12)
      arm(-1, 52, -63, 16, -8)
    } else if (k === 'salchow') {
      torso(27, -31, 8, 4, -39)
      leg(1, -47, 73, 5, 0, 9)
      leg(-1, 22, 32, -30, 73, -8, -16)
      arm(1, 81, 43, 16, 14)
      arm(-1, 67, -59, 10, -8)
    } else if (k === 'loop') {
      torso(22, -26, 9, 3, -6)
      leg(-1, -47, 73, 10, 0, 10)
      // Control point for the loop's continuous heel fold through compression.
      if (euler) leg(1, 24, 47, 9, 80, 2, -4)
      else leg(1, -46, 138, 28, 42, 4, -2)
      arm(1, 78, 43, 19, 2)
      arm(-1, 73, -48, 15, 5)
    } else {
      const s = k === 'toeloop' ? -1 : 1,
        f = k === 'lutz'
      torso(f ? 32 : 28, f ? -36 : -19, f ? -9 : 7, 5, f ? -35 : -6)
      leg(s, k === 'toeloop' ? -47 : -46, 72, f ? -10 : k === 'flip' ? -4 : 10, 0, f ? -10 : 8)
      arm(1, f ? 89 : 78, f ? 24 : 52, f ? 15 : 25, 6)
      arm(-1, 66, -62, 9, -4)
      // The extended free leg plants its toe pick beside the weighted edge.
      let lo = 10,
        hi = 69
      for (let i = 0; i < 31; i++) {
        const pitch = (lo + hi) * 0.5
        leg(-s, pitch, 47, -s * 2.5, pitch + 48, 0)
        for (const key of legKeys) b[key].quaternion.copy(q[key])
        updateLegs(b)
        if (floorContact(b, unit, sideOf(-s)) < floorContact(b, unit, sideOf(s))) lo = pitch
        else hi = pitch
      }
    }
  } else if (kind === 'launch') {
    if (k === 'axel') {
      torso(5, -12, -4, -8, 4)
      leg(1, -19, 29, -6, 23, -5)
      leg(-1, -83, 81, -8, 10, -1, 2)
      arm(1, 76, 53, 36, 48)
      arm(-1, 69, 70, 56, 64)
    } else if (k === 'salchow') {
      torso(9, -3, 4, -6, 11)
      leg(1, -20, 30, -3, 23, 4)
      leg(-1, -71, 74, -12, 23, -5)
      arm(1, 72, 49, 39, 21)
      arm(-1, 54, 38, 64, 39)
    } else if (k === 'loop') {
      torso(7, 6, 3, -4, 0)
      // Stack the loop's bent free leg in front of the skating leg.
      // The Euler collects the previous landing extension from behind.
      leg(-1, euler ? -18 : -15, 29, 6, 23, 6)
      if (euler) leg(1, -9, 60, 8, 63, 2, -3)
      else leg(1, -48, 63, -1, 19, 2, 6)
      arm(1, 52, 22, 58, 22)
      arm(-1, 61, 63, 55, 33)
    } else {
      const s = k === 'toeloop' ? -1 : 1,
        f = k === 'lutz'
      torso(9, s * (f ? -7 : 8), s * (f ? -5 : 6), -5, s * (f ? 1 : 6))
      leg(-s, -12, 25, s * 5, 40, 0)
      if (k === 'toeloop') leg(s, -43, 96, -14, 52, -6, -4)
      else leg(s, -56, 65, -s * 5, 21, s * 4)
      arm(s, f ? 108 : 84, 54, 40, 34)
      arm(-s, f ? 96 : 46, 28, 54, 26)
    }
  } else if (k === 'inside') {
    // An Euler lands on a left back INSIDE edge. Simply mirroring
    // the ordinary RBO check would keep the weight over the outside.
    const low = kind === 'absorb'
    torso(low ? 36 : 10, low ? -19 : -9, low ? 9 : 5, low ? 6 : -2, low ? -16 : -9)
    leg(1, low ? -57 : -19, low ? 84 : 30, low ? 3 : -5, low ? 0 : 23, low ? 10 : 4, low ? 1 : 0)
    leg(-1, low ? 49 : 14, low ? 19 : 23, low ? -12 : -10, low ? 92 : 55, -4, low ? 3 : -2)
    arm(1, low ? 85 : 66, low ? 20 : 43, low ? 14 : 37, low ? -8 : 9)
    arm(-1, low ? 89 : 68, low ? -16 : 19, low ? 10 : 27, low ? -10 : 15)
  } else if (kind === 'touch') {
    torso(10, -9, 5, -2, -9)
    leg(-1, -19, 30, 5, 23, 4)
    leg(1, 14, 23, 10, 55, 5, 2)
    arm(1, 66, 43, 37, 9)
    arm(-1, 68, 19, 27, 15)
  } else {
    torso(36, -17, 9, 6, -15)
    leg(-1, -57, 84, 13, 0, 10, -4)
    leg(1, 51, 19, 5, 92, 4, -6)
    arm(1, 85, 20, 14, -8)
    arm(-1, 89, -16, 10, -10)
  }
  return q
}
export const legKeys = ['Root', 'Hips', 'Thigh.L', 'Shin.L', 'Foot.L', 'Thigh.R', 'Shin.R', 'Foot.R']
