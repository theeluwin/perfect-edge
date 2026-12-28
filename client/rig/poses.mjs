// Compile one local pose from the authored joint parameters. The animation
// controller reuses the resulting quaternions across playback and export.
import * as T from 'three'
import { poses as poseInfo, paths, swings } from '../generated/poses.mjs'
import { bladeProfile } from './ice-contact.mjs'
import { radians as r, X, Y, Z } from './axes.mjs'

export { poseInfo }
const v = (...p) => new T.Vector3(...p),
  Q = () => new T.Quaternion()
export function grip(bones, side, t) {
  const s = side === 'L' ? 1 : -1
  for (const f of ['Index', 'Middle', 'Ring', 'Little', 'Thumb'])
    for (let i = 1; i <= 3; i++) {
      const b = bones[f + i + '.' + side]
      if (!b) continue
      if (f === 'Thumb') b.rotation.set(0.86 * t, -0.24 * s * t, -0.08 * s * t)
      else b.rotation.set(0, 0, -s * t * [0, 0.93, 1.29, 0.84][i])
    }
}
const down = v(0, -1, 0)
const az = 0.177 / r
const side = (s) => (s === 1 ? '.L' : '.R')
const both = (f) => {
  f(1)
  f(-1)
}
const att = (x, y = 0, z = 0) => Y(y).multiply(Z(z)).multiply(X(x))
const clamp = T.MathUtils.clamp

// Work in the athlete's body frame. Each long bone has a rest offset
// from vertical. Remove it once when mapping a measured joint frame.
export function applyPose(b, mode = 'rest') {
  for (const k in b) if (!k.startsWith('Tail')) b[k].quaternion.identity()
  const unit = b.Head.position.length() / 45
  const parentFrame = b.Root.getWorldQuaternion(Q()),
    inv = parentFrame.clone().invert()
  const pos = (name) =>
    b[name]
      .getWorldPosition(v())
      .sub(b.Root.getWorldPosition(v()))
      .applyQuaternion(inv)
      .multiplyScalar(1 / (unit * b.Root.getWorldScale(v()).x))
  const world = (name, q) =>
    b[name].quaternion.copy(b[name].parent.getWorldQuaternion(Q()).invert().multiply(parentFrame).multiply(q))
  function segment(name, child, frame) {
    const correction = Q().setFromUnitVectors(b[child].position.clone().normalize(), down)
    world(name, frame.clone().multiply(correction))
  }
  // Upper spine angles and absolute gaze are decoupled from pelvic tilt.
  function body(x = 0, y = 0, z = 0, hx = x * 0.48, hy = y * 0.36, hz = z * 0.53) {
    const start = att(hx, hy, hz),
      end = att(x, y, z)
    world('Hips', start)
    for (const [joint, t] of [
      ['Spine', 0.36],
      ['Chest', 0.73],
      ['UpperChest', 1],
    ])
      world(joint, start.clone().slerp(end, t))
  }
  function gaze(x = 0, y = 0, z = 0) {
    const face = att(x, y, z)
    world('Neck', b.UpperChest.getWorldQuaternion(Q()).premultiply(inv).slerp(face, 0.47))
    world('Head', face)
  }
  function clavicle(s, lift, retract) {
    b['Shoulder' + side(s)].quaternion.copy(Y(-s * retract).multiply(Z(s * lift)))
  }
  function fingers(s, t) {
    grip(b, side(s).slice(1), t)
    for (const [name, f, k] of [
      ['Index', 0.8, -4],
      ['Middle', 1, -1],
      ['Ring', 1.15, 1],
      ['Little', 1.25, 5],
    ]) {
      const m = b[name + '1' + side(s)]
      m.rotation.x = k * r * (1 - t)
      m.rotation.z *= f
    }
  }
  // Arm aperture, horizontal sweep and bend locate the elbow plane.
  // Forearm pronation and carpal drape are independent of elbow flexion.
  function arm(s, lift = 78, sweep = 0, bend = 11, twist = 0, roll = 0, drape = 5, curl = 0.068) {
    const t = side(s),
      h = 'Hand' + t
    clavicle(s, clamp((lift - 32) * 0.18, 0, 23), clamp(0.15 * sweep, -10, 13))
    const upper = Y(-s * sweep)
      .multiply(Z(s * lift))
      .multiply(Y(s * twist))
    const lower = upper
      .clone()
      .multiply(X(-bend))
      .multiply(Y(s * roll))
    segment('UpperArm' + t, 'Forearm' + t, upper)
    segment('Forearm' + t, h, lower)
    world(h, lower.clone().multiply(Z(-s * drape)))
    fingers(s, curl)
  }
  // Sagittal knee hinge with a shared heading. A free skate receives
  // the full shin frame plus plantar flexion, including hip turnout.
  function leg(s, pitch, knee, bank = 0, heading = 0, plantar = null, edge = 0, turn = 0) {
    const t = side(s)
    const femur = att(pitch, heading, bank).multiply(Y(turn))
    const tibia = femur.clone().multiply(X(knee))
    segment('Thigh' + t, 'Shin' + t, femur)
    segment('Shin' + t, 'Foot' + t, tibia)
    const boot = plantar === null ? att(0, heading, edge) : tibia.multiply(X(plantar))
    world('Foot' + t, boot.multiply(Y(-s * az)))
  }
  function blade(s, d = 12.8, y = -72, dx = 0) {
    const foot = b['Foot' + side(s)]
    return pos(foot.name).add(
      v(dx, y, d)
        .applyQuaternion(Y(s * az))
        .applyQuaternion(foot.getWorldQuaternion(Q()).premultiply(inv)),
    )
  }
  function bottom(s) {
    const foot = b['Foot' + side(s)]
    const origin = pos(foot.name)
    const heading = Y(s * az)
    const frame = foot.getWorldQuaternion(Q()).premultiply(inv)
    const point = v()
    let height = Infinity
    for (const [z, y] of bladeProfile) {
      point.set(0, y - 72, z).applyQuaternion(heading).applyQuaternion(frame)
      height = Math.min(height, origin.y + point.y)
    }
    return height
  }
  // A second contact may be a toe pick, a trailing toe or an open blade.
  // Solve pitch by bisection; never resize either leg to make contact.
  function contact(s, set, a, b) {
    const ice = bottom(-s)
    for (let j = 0; j < 17; j++) {
      let m = (a + b) * 0.5
      set(m)
      if (bottom(s) < ice) a = m
      else b = m
    }
  }
  // Two-link reach to a chosen blade landmark. Include the hand in
  // distal reach; offsets along the blade separate paired catches.
  function hold(s, spot, pole, lift = 12, retract = -10) {
    const t = side(s),
      start = 'UpperArm' + t,
      el = 'Forearm' + t,
      w = 'Hand' + t
    clavicle(s, lift, retract)
    const A = b[el].position.length() / unit,
      B = b[w].position.length() / unit + 46
    const u = spot.clone().sub(pos(start)),
      d = clamp(u.length(), B - A + 0.01, A + B - 0.01)
    u.normalize()
    const p = v(...pole)
      .addScaledVector(u, -v(...pole).dot(u))
      .normalize()
    const m = (A * A + d * d - B * B) / (2 * d),
      h = Math.sqrt(Math.max(0, A * A - m * m))
    const axis = u.clone().multiplyScalar(m).addScaledVector(p, h).normalize()
    const distal = u
      .clone()
      .multiplyScalar(d - m)
      .addScaledVector(p, -h)
      .normalize()
    const out = u.clone().cross(p).normalize()
    const frame = (a) =>
      Q().setFromRotationMatrix(
        new T.Matrix4().makeBasis(out, a.clone().negate(), out.clone().cross(a).negate()),
      )
    segment(start, el, frame(axis))
    segment(el, w, frame(distal))
    world(
      w,
      frame(distal)
        .multiply(Y(-s * 36))
        .multiply(Z(-s * 11)),
    )
    fingers(s, 0.56)
  }

  // During a camel roll the shoulders and arms follow the rotating chest.
  // The pelvis opens first and the neck extends beyond the chest.
  function axialRoll(roll, chest, neck, head) {
    const torso = (pitch, amount) => X(pitch).multiply(Y(roll * amount))
    world('Hips', torso(72, 0.41))
    world('Spine', torso(81, 0.61))
    world('Chest', torso(90, 0.81))
    world('UpperChest', torso(chest, 1))
    world('Neck', torso(neck, 1))
    world('Head', torso(head, 1))
    both((s) => {
      const t = side(s),
        frame = torso(90, 1).multiply(Z(s * (s > 0 ? 83 : 73)))
      const lower = frame.clone().multiply(X(-13))
      segment('UpperArm' + t, 'Forearm' + t, frame)
      segment('Forearm' + t, 'Hand' + t, lower)
      world('Hand' + t, lower.multiply(Z(-s * 5)))
      fingers(s, 0.07)
    })
  }
  const pose = poseInfo[mode]
  if (!pose) throw Error('Unknown skating pose ' + mode)
  if (pose.body) body(...pose.body)
  if (pose.gaze) gaze(...pose.gaze)
  if (pose.roll) axialRoll(...pose.roll)
  const [foot, angle, lo, hi] = pose.contact ?? []
  if (pose.legL && foot !== 'L') leg(1, ...pose.legL)
  if (pose.legR && foot !== 'R') leg(-1, ...pose.legR)
  if (foot) {
    const s = foot === 'L' ? 1 : -1
    const trial = pose['leg' + foot].slice()
    const index = angle === 'bank' ? 2 : 0
    contact(s, (value) => {
      trial[index] = value
      leg(s, ...trial)
    }, lo, hi)
  }
  // Blade and shin targets must resolve after both legs have been planted.
  for (const id of ['L', 'R']) {
    const s = id === 'L' ? 1 : -1
    if (pose['arm' + id]) arm(s, ...pose['arm' + id])
    const grip = pose['grip' + id]
    if (!grip) continue
    const [[target, x, y, z], pole, lift, retract] = grip
    const spot = target.startsWith('blade')
      ? blade(target === 'bladeL' ? 1 : -1, x, y, z)
      : pos(target).add(v(x, y, z))
    hold(s, spot, pole, lift, retract)
  }
  b.Root.updateWorldMatrix(true, true)
}
// Advance the free knee before the toe swings forward. The reach is
// shared by all forward lines, so changing one extended leg to another
// never adds a second knee lift. The sitting entry has its own arc.
export function applyGlideSwing(b, free, share) {
  const toe = share('tenduGlide'), knee = share('riseGlide'), high = share('developpeGlide')
  const ankle = share('ankleGlide'), cross = share('crossGlide')
  const crouch = share('diveGlide') * share('shootduck')
  if (!(toe || knee || high || ankle || crouch || cross)) return
  const remaining = Math.max(0, 1 - toe - knee - high - ankle - share('passeGlide') - share('shootduck'))
  const fold = 4 * remaining * (toe + 0.56 * knee + 1.3 * high + 0.22 * ankle + 0.6 * cross * (1 - cross))
    + 2 * ankle * (toe + high) + 1.35 * crouch
  const outward = (free === 'L' ? 1 : -1) * (0.16 * fold + 1.2 * cross * (toe + knee + high + ankle) + 0.55 * ankle * knee)
  b['Thigh.' + free].rotateX(-0.53 * fold).rotateZ(outward)
  b['Shin.' + free].rotateX(fold)
  b['Foot.' + free].rotateX(-0.47 * fold)
}

export function quats(bones) {
  const saved = {}
  for (const name in bones) {
    if (!name.startsWith('Tail')) saved[name] = bones[name].quaternion.clone()
  }
  return saved
}
export function setQuats(bones, q) {
  for (const k in q) bones[k].quaternion.copy(q[k])
}

function windowAt(t, shape) {
  const k = 4 * t * (1 - t)
  if (shape === 'late') return k * 1.6875 * t
  if (shape === 'early') return k * 1.6875 * (1 - t)
  if (shape === 'broad') return k * (2 - k)
  return k
}
export function applyClearance(b, { a, b: c, mix: t }) {
  if (!(t > 0 && t < 1)) return
  const mirror = a.endsWith('~')
  const incoming = /^(sstep|cstep)/.test(c),
    outgoing = /^(sstep|cstep)/.test(a)
  if (incoming || outgoing) {
    const k = incoming ? c : a
    const lead = (k.startsWith('cstep') ? -1 : 1) * (k.endsWith('~') ? -1 : 1)
    const limb = side(incoming ? -lead : lead)
    // A jump sequence opens out of a deeper landing and into a lower Axel.
    const lift =
      (incoming ? (a.startsWith('land') ? 22 : 12) : c.startsWith('axel') ? 20 : 16) * 4 * t * (1 - t)
    b['Shin' + limb].quaternion.multiply(X(lift))
    b['Foot' + limb].quaternion.premultiply(X(-lift))
    return
  }
  const key = (k) => k.replace(/~$/, '').replace(/^(tano|rippon)$/, 'jump')
  // A hand reaching across the back to the free skate must travel around
  // the ribcage first. Preserve the paired grip and the exact exit pose.
  const across = k => k.startsWith('catchcross') || k.startsWith('catchboth')
  if (across(a) !== across(c)) {
    const catchKey = across(a) ? a : c
    const other = key(across(a) ? c : a)
    const s = catchKey.endsWith('~') ? -1 : 1
    const u = windowAt(t), shoulder = b['UpperArm' + side(s)].quaternion
    shoulder.premultiply(Z(s * (other === 'camel' ? 40 : 12) * u))
    if (other === 'camel') shoulder.premultiply(X(-36 * u))
  }
  if (mirror !== c.endsWith('~')) {
    // The lower arm opens first while switching the supporting foot.
    if (key(a) === 'spin' && key(c) === 'spin') {
      both((s) => {
        const amount = windowAt(t, (mirror ? -s : s) > 0 ? 'late' : 'early')
        b['UpperArm' + side(s)].quaternion.premultiply(Z(s * amount * 18))
        b['Forearm' + side(s)].quaternion.slerp(Q(), amount * 0.72)
      })
    }
    return
  }
  const segment = key(a) + ':' + key(c)
  // Guide the releasing elbow past the fixed arch of the twin tail.
  // Both authored hand positions remain exact at the ends of the sweep.
  if (segment === 'donut:donutHold' || segment === 'donutHold:donut')
    b[mirror ? 'UpperArm.R' : 'UpperArm.L'].quaternion.premultiply(X(-4 * windowAt(t)))
  // Keep the trailing skate clear through the deeply banked hydro entry and exit.
  const pitch = segment === 'lowArch:hydro' ? 21 : segment === 'hydro:glide' ? 12 : 0
  if (pitch) b[mirror ? 'Thigh.L' : 'Thigh.R'].quaternion.multiply(X(pitch * windowAt(t)))
  if (swings[segment]) {
    const [foot, bank, bend, pitch = 0] = swings[segment],
      dir = foot === 'L' ? 1 : -1,
      s = mirror ? -dir : dir,
      tSide = side(s)
    const u = windowAt(t, 'broad')
    b['Thigh' + tSide].quaternion
      .premultiply(Z(s * bank * u))
      .multiply(X((-bend / 2 + pitch) * u))
    b['Shin' + tSide].quaternion.multiply(X(bend * u))
  }
  const row = paths[segment]
  if (!row) return
  const [dx, dz, shape, ax, az, armShape] = row
  const adjust = (bone, x, z, envelope) => {
    const a = windowAt(t, envelope)
    both((s) => b[bone + side(s)].quaternion.premultiply(X((mirror ? -s : s) * x * a).multiply(Z(s * z * a))))
  }
  adjust('Thigh', dx, dz, shape)
  if (ax || az) adjust('UpperArm', ax, az, armShape)
}
