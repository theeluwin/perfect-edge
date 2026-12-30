// The live rig sampler. The game's 60 Hz simulation
// supplies elapsed time, angular momentum, travel and jump heights.
import { METRES as metre } from './model.mjs'
import { bladeProfile, updateLegs } from './ice-contact.mjs'
import { Vector3, MathUtils, Quaternion } from 'three'
import { applyPose, poseInfo, quats } from './poses.mjs'
import { radians, X, Y, Z } from './axes.mjs'
import { sideOf, legKeys, shape } from './jump-poses.mjs'
const V = (...a) => new Vector3(...a)
const smooth = (x) => {
  x = MathUtils.clamp(x, 0, 1)
  return x * x * (3 - 2 * x)
}
const rev = (k) => k.endsWith('~')
export const flip = (k) => (rev(k) ? base(k) : k + '~')
export const base = (k) => (rev(k) ? k.slice(0, -1) : k)
export function info(k) {
  const a = poseInfo[base(k)]
  if (!rev(k)) return a
  return { support: { L: 'R', R: 'L' }[a.support] ?? a.support }
}
const opposite = (s) => (s === 'L' ? 'R' : 'L')
const assisted = (k) => ['flip', 'lutz', 'toeloop'].includes(k)
// The Euler's named pose is airborne. On entry it shares the loop's RBO edge.
const entrySide = (k) => (k === 'euler' ? info('loop').support : info(k).support)
export const groundSide = (k) => (assisted(k) ? opposite(entrySide(k)) : entrySide(k))
function invertPose(qs) {
  const res = {}
  for (const [k, r] of Object.entries(qs)) {
    const name = k.replace(/\.([LR])$/, (_, s) => (s === 'L' ? '.R' : '.L'))
    res[name] = r.clone().set(r.x, -r.y, -r.z, r.w)
  }
  return res
}
const profiles = new WeakMap()
const saturate = (x) => MathUtils.clamp(x, 0, 1)
function buildProfiles(b, bank) {
  const unit = b.Head.position.length() / 45
  const lib = {}
  const liftKeys = {
    load: ['spin', 'camel'],
    launch: ['spin', 'camel', 'sit'],
    touch: ['spin', 'camel', 'sit'],
    absorb: ['spin', 'camel'],
  }
  for (const kind in liftKeys) {
    const jumpKeys =
      kind === 'load' || kind === 'launch'
        ? ['axel', 'salchow', 'loop', 'euler', 'toeloop', 'lutz', 'flip']
        : ['land', 'inside']
    for (const k of [...jumpKeys, ...liftKeys[kind]]) {
      const q = shape(b, bank, k, kind, floorContact)
      for (const key of legKeys) b[key].quaternion.copy(q[key])
      updateLegs(b)
      const y = -floorContact(b, unit) / unit
      const side = kind === 'launch' ? groundSide(k) : entrySide(k)
      const axis = axisOf(b, side, unit).multiplyScalar(1 / unit)
      const gap = floorContact(b, unit, opposite(side)) / unit + y
      const pick = assisted(k) ? pickPoint(b, groundSide(k), unit).divideScalar(unit) : null
      lib[kind + k] = { q, y, axis, gap, pick }
      // Only the flying spin profiles are performed in both directions.
      if (!liftKeys[kind].includes(k)) continue
      lib[kind + k + '~'] = {
        q: invertPose(q),
        y,
        gap,
        axis: V(-axis.x, 0, axis.z),
      }
    }
  }
  // A toe pick sweeps back before the drive. The loop has a different
  // knee draw and comes directly from the sampled entry pose.
  for (const key of ['lutz', 'flip', 'toeloop']) {
    const q = shape(b, bank, key, 'wind', floorContact)
    for (const id of legKeys) b[id].quaternion.copy(q[id])
    updateLegs(b)
    lib['wind' + key] = { q, y: -floorContact(b, unit) / unit }
  }
  for (const id of liftKeys.launch) {
    const q = shape(b, bank, id, 'flight', floorContact)
    lib['vault' + id] = q
    lib['vault' + id + '~'] = invertPose(q)
  }
  profiles.set(bank, lib)
}
export function cacheKeys(b) {
  const saved = quats(b),
    bank = {}
  for (const key in poseInfo) {
    applyPose(b, key)
    bank[key] = quats(b)
    bank[key + '~'] = invertPose(bank[key])
  }
  const position = b.Root.position.clone()
  b.Root.position.set(0, 0, 0)
  buildProfiles(b, bank)
  b.Root.position.copy(position)
  for (const k in saved) b[k].quaternion.copy(saved[k])
  b.Root.updateWorldMatrix(true, true)
  return bank
}
export function jumpFrame(b, bank, state) {
  const {
    a,
    b: c,
    jump: { source, dest, event, u },
    mix,
  } = state
  const lib = profiles.get(bank)
  const A = source ? lib[source + a].q : bank[a]
  const B = dest ? lib[dest + c].q : bank[c]
  const freeSuffix = '.' + opposite(entrySide(event.take))
  const axel = event.take === 'axel'
  const scoop = event.take === 'salchow'
  const strike = assisted(event.take)
  const sweep = axel || scoop
  // Rotate the thigh late and quickly, let the flexed heel follow.
  // Edge entries and toe strikes need distinct attack and recovery times.
  const kneeLead = smooth(u - (axel ? 0.41 : 0.31) * u * (1 - u))
  const strikeArm = u + u * (1 - u) * (0.92 * u - 0.46)
  const armLead = smooth(u * (1.19 - 0.19 * u))
  const legPhase = source === 'launch' ? smooth(Math.pow(u, 0.82))
    : dest === 'touch' ? u * u * (1.9 - 0.9 * u)
    : dest === 'absorb' ? 1 - (1 - u) ** state.jump.legResponse : mix
  const bodyPhase = dest === 'absorb' ? 1 - (1 - u) ** 1.65 : mix
  for (const k in A) {
    const leg = /^(Thigh|Shin|Foot)/.test(k)
    let amount = leg ? legPhase : bodyPhase
    if (dest === 'launch') {
      const free = k.endsWith(freeSuffix)
      const arm = /Arm|Forearm|Hand/.test(k)
      if (arm)
        amount = sweep ? smooth(u - (free ? 0.08 : 0.22) * u * (1 - u)) : strike ? strikeArm : armLead
      if (strike && !arm && !leg) amount = smooth(u + 0.18 * u * (1 - u))
      if (free && leg && sweep) amount = kneeLead
      if (strike && leg && !free) amount = smooth(u - 0.24 * u * (1 - u))
    }
    b[k].quaternion.slerpQuaternions(A[k], B[k], amount)
  }
  // Bend to pass the free skate without shortening the supporting leg.
  const swing = (s, side, knee, w) => {
    const id = '.' + sideOf(s)
    b['Thigh' + id].quaternion.premultiply(Z(s * side * w)).multiply(X(-knee * 0.5 * w))
    b['Shin' + id].quaternion.multiply(X(knee * w))
  }
  const bell = (x) => 4 * x * (1 - x),
    wide = (x) => bell(x) * (2 - bell(x))
  if (dest === 'launch') {
    const v = kneeLead
    if (event.take === 'axel') swing(-1, 7, 39, bell(v))
    if (event.take === 'salchow') swing(-1, 9, 32, bell(v))
  }
  if (source === 'launch' || dest === 'touch') {
    const wave = wide(mix)
    const t = source === 'launch' ? event.take : null
    for (const s of [1, -1]) {
      const side = '.' + sideOf(s)
      // A loop already leaves the ice with one boot leading the other.
      // Draw straight into the axis without reopening the skates first.
      if (t !== 'loop') b['Thigh' + side].quaternion.premultiply(
        X(s * (source === 'launch' ? -4 : -5) * wave).multiply(Z(s * 6.5 * wave)),
      )
      const pitch = t === 'axel' ? -5 : t === 'salchow' || t === 'toeloop' ? -4 : t === 'loop' || t === 'euler' ? -2.5 : 0
      b['UpperArm' + side].quaternion.premultiply(X(s * wave * pitch).multiply(Z(s * 4 * wave)))
    }
  }
  // In the Rippon position, keep the palms adjacent, with room for both cuffs.
  if (event.air === 'rippon' && (base(a) === 'rippon' || base(c) === 'rippon')) {
    const q = base(a) === 'rippon' ? (base(c) === 'rippon' ? 1 : 1 - mix) : mix
    for (const s of [1, -1]) b['UpperArm.' + sideOf(s)].quaternion.premultiply(Z(-s * 1.6 * q))
  }
}
// Match a specified rise of the pelvis without stretching the two rigid
// segments, keeping the interpolated boot orientation and knee plane.
// Only the support leg and, during the toe-assisted push, its partner
// require the analytical correction. Work in Root coordinates before yaw.
export function plant(b, id, unit, target, pick = null, flare = 0) {
  const thigh = b['Thigh.' + id],
    shin = b['Shin.' + id],
    boot = b['Foot.' + id]
  const position = (joint) => V().setFromMatrixPosition(joint.matrixWorld)
  const from = position(thigh),
    knee = position(shin),
    foot = position(boot)
  const lo = knee.clone().sub(from),
    hi = foot.clone().sub(knee)
  const a = lo.length(),
    c = hi.length()
  const old = foot.sub(from)
  const incoming = old.clone().normalize()
  const bend = lo.clone().addScaledVector(incoming, -lo.dot(incoming)).normalize()
  const height = old.y - (target * unit + floorContact(b, unit, id))
  const guess = old.clone().setY(height)
  if (pick) guess.add(pick.clone().sub(pickPoint(b, id, unit)))
  const length = Math.min(a + c - 1e-7 * unit, guess.length())
  const projection = Math.sqrt(Math.max(0, length * length - height * height))
  guess.setY(0).setLength(projection).setY(height).normalize()
  // A close toe plant needs room for the supporting shin. Rotate the
  // knee plane before solving the two bones, leaving the boot fixed.
  bend.x += (id === 'L' ? 1 : -1) * flare
  bend.addScaledVector(guess, -bend.dot(guess)).normalize()
  const along = (a * a - c * c + length * length) / (2 * length)
  const perp = Math.sqrt(Math.max(0, a * a - along * along))
  const fore = guess.clone().multiplyScalar(along).addScaledVector(bend, perp)
  const rear = guess.clone().multiplyScalar(length).sub(fore)
  function align(v, w, joint) {
    const q = new Quaternion().setFromUnitVectors(v.normalize(), w.normalize())
    return q.multiply(new Quaternion().setFromRotationMatrix(joint.matrixWorld))
  }
  const upper = align(lo, fore, thigh),
    lower = align(hi, rear, shin)
  const end = new Quaternion().setFromRotationMatrix(boot.matrixWorld)
  thigh.quaternion.copy(
    new Quaternion().setFromRotationMatrix(thigh.parent.matrixWorld).invert().multiply(upper),
  )
  shin.quaternion.copy(upper.invert().multiply(lower))
  boot.quaternion.copy(lower.invert().multiply(end))
}
export function impulse(b, bank, state, unit) {
  const {
      a,
      b: c,
      jump: { source, dest, u, event, seconds },
    } = state,
    lib = profiles.get(bank)
  const s = state.support
  const h0 = lib[source + a].y,
    h1 = lib[dest + c].y
  const duration = event.end - event.start
  const launch = lib['launch' + event.take].y
  const touch = lib['touch' + event.exit].y
  const v0 = (touch - launch) / duration,
    speed = (4.905 * duration) / metre
  const drive = dest === 'launch'
  const r = (seconds * (drive ? speed + v0 : v0 - speed)) / (h1 - h0)
  // Both curves join the low point with zero slope, and the flight with
  // its ballistic slope. Use a power curve if a cubic would dip first.
  const x = drive ? u : 1 - u
  const t = r > 2 ? x ** r : x * x * (3 - r + (r - 2) * x)
  let y = drive ? MathUtils.lerp(h0, h1, t) : MathUtils.lerp(h1, h0, t)
  const singleReach = dest === 'load' && assisted(event.take)
  const toeDrive = drive && assisted(event.take)
  if (singleReach || toeDrive) {
    // Begin to rise *before* contact. Build a single compression curve
    // through both sides of the pick, matching the launch velocity.
    const lead = event.pickTime - event.compression
    const rise = 0.011 / metre
    if (toeDrive) {
      const slope = (seconds * 2 * rise) / lead
      y += slope * u * (1 - u) ** 2
    } else {
      const low = h1 - rise
      const w = (seconds * (u - 1) + lead) / lead
      const v = Math.min(1, (u * seconds) / (seconds - lead))
      const q = 1 - v
      y =
        w >= 0 ? low + rise * w * w : MathUtils.lerp(low, h0, q * q * (3 - 2 * q))
    }
  }
  // A rockered edge rolls onto the toe late in the push and back off
  // immediately on contact. This shares the impulse with the ankle.
  const boot = b['Foot.' + s]
  const roll = drive ? state.mix : x ** 1.9
  const ankle = Y(((s === 'L' ? 1 : -1) * 0.177) / radians)
  if (!singleReach)
    boot.quaternion.multiply(
      ankle
        .clone()
        .multiply(X((toeDrive ? 9 : 18) * (x ** (drive ? 3.4 : 4.1) - roll)))
        .multiply(ankle.invert()),
    )
  boot.updateWorldMatrix(true, false)
  plant(b, s, unit, y, state.jump.pickTarget, state.jump.flare)
  if (toeDrive) {
    const free = opposite(s)
    const clearance = lib[dest + c].gap
    const loop = event.take === 'toeloop'
    const release = loop ? 0.34 : 0.22
    const lift = clearance * Math.pow(saturate((u - release) / (1 - release)), loop ? 1.52 : 1.75)
    plant(b, free, unit, y - lift)
  }
}
export function axisOf(b, side, unit) {
  if (!['L', 'R'].includes(side)) return V()
  return b['Foot.' + side]
    .localToWorld(V(side === 'L' ? 2.28 : -2.28, -72, 12.8).multiplyScalar(unit))
    .setY(0)
}
export function bladeHeight(matrix, side, unit = 1) {
  const e = matrix.elements
  const s = side === 'L' ? 1 : -1
  const depth = e[1] * s * Math.sin(0.177) + e[9] * Math.cos(0.177)
  const width = Math.abs(e[1] * Math.cos(0.177) - e[9] * s * Math.sin(0.177))
  let y = Infinity
  for (const [z, h] of bladeProfile) y = Math.min(y, e[13] + unit * ((h - 72) * e[5] + z * depth - width * 1.7))
  return y
}
export function floorContact(b, unit = 1, only = null) {
  return Math.min(
    !only || only === 'L' ? bladeHeight(b['Foot.L'].matrixWorld, 'L', unit) : Infinity,
    !only || only === 'R' ? bladeHeight(b['Foot.R'].matrixWorld, 'R', unit) : Infinity,
  )
}
// The front tooth, in local rig units. At the measured plant angles
// this is the working end of the blade, well ahead of the rocker.
export function pickPoint(b, side, unit) {
  return b['Foot.' + side]
    .localToWorld(
      V((side === 'L' ? 1 : -1) * 94 * Math.sin(0.177), -64, 94 * Math.cos(0.177)).multiplyScalar(unit),
    )
    .setY(0)
}
export const launchProfiles = bank => profiles.get(bank)
