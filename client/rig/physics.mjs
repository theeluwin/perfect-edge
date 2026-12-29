/**
 * Secondary motion for one centre ponytail or two side locks.
 *
 * The simulation lives in the rotating head frame, in the same units as the
 * model. We integrate translation, angular acceleration, centrifugal force,
 * gravity, air drag and elastic recovery on the free links. The fixed arch
 * is part of the hairstyle, not a pendulum. Positions are projected against
 * capsules and neighbouring particles. The last pass always enforces exact
 * link length, then a transported orientation is applied to the actual rig.
 */
import { Vector3, Quaternion, Matrix4 } from 'three'

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const start = 3 // links 0-1 and 1-2 form a rigid arch
const substep = 1 / 180
const radius = [14, 23, 29, 32, 31, 29, 28, 30, 27, 22, 15, 1]
const ponyRadius = [17, 24, 35, 36, 35, 32, 31, 31, 29, 25, 16, 1]
const margin = 3.25
const vertical = V(0, 1, 0)
const cap = (v, max) => (v.lengthSq() > max * max ? v.setLength(max) : v)
const sizeFactor = (v) => (Number.isFinite(v) ? clamp(v, 0.05, 4) : 1)

class Strand {
  constructor(bones, side, unit) {
    this.sign = side === 'C' ? 0 : side === 'L' ? 1 : -1
    const sections = this.sign ? radius : ponyRadius
    this.nodes = []
    if (!this.sign) {
      this.arch = new Quaternion()
      this.first = V()
      this.offset = V()
    }
    let rest = V()
    for (let i = 0; bones['Tail' + i + '.' + side]; ++i) {
      let joint = bones['Tail' + i + '.' + side]
      rest = rest.clone().addScaledVector(joint.position, 1 / unit)
      const t = i === 0 ? 0 : (i - 2) / 9
      const limit = ((i === 3 ? 34 : i === 4 ? 39 : 44) * Math.PI) / 180
      this.nodes.push({
        joint,
        rest,
        p: rest.clone(),
        prev: rest.clone(),
        v: V(),
        dir: joint.position.clone().normalize(),
        length: joint.position.length() / unit,
        radius: sections[i] ?? 2,
        k: 1.43 * (100 + 425 * Math.pow(Math.max(0, 1 - t), 3)),
        // Radius for aerodynamic loads, measured from the spinning head.
        lever: V(rest.x, rest.y - 62, rest.z * 0.48),
        // Limit deformation at the arch, then allow broader bending.
        cos: Math.cos(limit),
        sin: Math.sin(limit),
      })
    }
    if (this.nodes.length <= start) throw Error('Missing hair chain ' + side)
    this.reset()
  }
  // A high catch brings the raised shin through the centre of the fixed
  // arch. Sweep the ponytail to the opposite side as the skate approaches,
  // keeping the tie attached and the rest of the lock free to swing.
  deflect(shins) {
    let yaw = 0
    for (const c of shins) {
      const delta = this.offset.subVectors(this.nodes[2].rest, c.a)
      delta.addScaledVector(c.d, -clamp(delta.dot(c.d) / (c.lenSq || 1), 0, 1))
      const t = clamp((165 - delta.length()) / 115, 0, 1)
      yaw += c.side * 0.76 * t * t * (3 - 2 * t)
    }
    this.arch.setFromAxisAngle(vertical, yaw)
    this.first.copy(this.nodes[start].dir).applyQuaternion(this.arch)
    for (let i = 0; i < start; i++) {
      const n = this.nodes[i]
      n.p.copy(n.rest).applyQuaternion(this.arch)
    }
  }
  reset() {
    this.arch?.identity()
    for (const n of this.nodes) {
      n.p.copy(n.rest)
      n.prev.copy(n.rest)
      n.v.set(0, 0, 0)
      n.joint.quaternion.identity()
    }
  }
}

// Capsule endpoints follow individual bones, including animated arm rotations.
// The major torso cross sections are covered by two overlapping capsule rows.
// Index head-local x/y intervals in 64-unit bands. Outlying positions share
// the two end bands, so clipping the index cannot drop a possible contact.
const cell = x => clamp((x + 512) >> 6, 0, 15)
class ColliderSet {
  constructor(bones, unit) {
    this.maxRadius = Math.max(...(bones['Tail0.C'] ? ponyRadius : radius))
    this.unit = unit
    this.ends = []
    this.segments = []
    this.shins = []
    this.xBands = new Int32Array(16)
    this.yBands = new Int32Array(16)
    this.mid = { p: V(), radius: 0 }
    this.correction = V()
    const end = (key, x = 0, y = 0, z = 0) => {
      const bone = bones[key]
      if (!bone) return null
      const e = { bone, bind: V(x, y, z).multiplyScalar(unit), last: V(), now: V(), p: V() }
      this.ends.push(e)
      return e
    }
    const add = (a, b, r) => {
      if (a && b)
        this.segments.push({ a: a.p, b: b.p, d: V(), r, lenSq: 0, x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0 })
    }
    let crown = end('Head', 0, 72, -4),
      jaw = end('Head', 0, 24, 11)
    add(crown, crown, 93)
    add(jaw, jaw, 70)
    add(end('Neck'), jaw, 29)
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1
      const hip = end('Hips', s * 26, 0, 0),
        low = end('Spine', s * 23),
        chest = end('Chest', s * 22),
        upper = end('UpperChest', s * 23)
      const arm = end('UpperArm.' + side),
        elbow = end('Forearm.' + side),
        wrist = end('Hand.' + side)
      const cuff = end('Forearm.' + side, s * 7, -29, 2)
      add(hip, low, 59)
      add(low, chest, 55)
      add(chest, upper, 56)
      const shoulder = end('Shoulder.' + side)
      add(upper, shoulder, 32)
      add(shoulder, arm, 30)
      add(arm, elbow, 29)
      add(elbow, cuff, 31)
      add(cuff, wrist, 22)
      add(wrist, end('Hand.' + side, s * 7, -76, 2), 19)
      const shin = end('Shin.' + side)
      add(end('Thigh.' + side), shin, 42)
      if (bones['Tail0.C'] && shin && bones['Foot.' + side]) {
        add(shin, end('Foot.' + side), 35)
        const raised = this.segments.at(-1)
        raised.side = s
        this.shins.push(raised)
        add(end('Foot.' + side, 0, -30, -27), end('Foot.' + side, 0, -50, 85), 37)
      }
    }
    if (this.segments.length > 32) throw Error('Hair collider mask overflow')
  }
  sample(inv, first) {
    for (const e of this.ends) {
      e.last.copy(e.now)
      e.now
        .copy(e.bind)
        .applyMatrix4(e.bone.matrixWorld)
        .applyMatrix4(inv)
        .multiplyScalar(1 / this.unit)
      if (first) e.last.copy(e.now)
    }
  }
  interpolate(t) {
    for (const e of this.ends) e.p.lerpVectors(e.last, e.now, t)
    // Bounds shared by all projection passes at this substep. Inflate by
    // the largest section so that even an intervening sample can be rejected
    // safely, without changing the narrow-phase contact solution.
    this.xBands.fill(0)
    this.yBands.fill(0)
    let bit = 1
    for (const c of this.segments) {
      const pad = c.r + margin + this.maxRadius
      c.lenSq = c.d.subVectors(c.b, c.a).lengthSq()
      c.x0 = Math.min(c.a.x, c.b.x) - pad
      c.x1 = Math.max(c.a.x, c.b.x) + pad
      c.y0 = Math.min(c.a.y, c.b.y) - pad
      c.y1 = Math.max(c.a.y, c.b.y) + pad
      c.z0 = Math.min(c.a.z, c.b.z) - pad
      c.z1 = Math.max(c.a.z, c.b.z) + pad
      for (let i = cell(c.x0); i <= cell(c.x1); i++) this.xBands[i] |= bit
      for (let i = cell(c.y0); i <= cell(c.y1); i++) this.yBands[i] |= bit
      bit <<= 1
    }
  }
  // A second contact sample between joints catches thin arms crossing a
  // long link. Project it on both endpoints unless one belongs to the arch.
  midpoint(left, right, side, pinned) {
    const n = this.mid,
      delta = this.correction
    n.p.lerpVectors(left.p, right.p, 0.5)
    n.radius = 0.5 * (left.radius + right.radius)
    delta.copy(n.p)
    this.project(n, side)
    delta.subVectors(n.p, delta)
    if (!pinned) left.p.add(delta)
    right.p.addScaledVector(delta, pinned ? 2 : 1)
  }
  candidates(p) {
    return this.xBands[cell(p.x)] & this.yBands[cell(p.y)]
  }
  project(n, side) {
    const p = n.p,
      r = n.radius
    // The lowest bit selects the first remaining capsule in solver order.
    let mask = this.candidates(p)
    while (mask) {
      const bit = mask & -mask
      const c = this.segments[31 - Math.clz32(bit)]
      mask ^= bit
      if (p.y < c.y0 || p.y > c.y1 || p.x < c.x0 || p.x > c.x1 || p.z < c.z0 || p.z > c.z1) continue
      const d = c.d,
        radius = c.r + r + margin
      let x = p.x - c.a.x,
        y = p.y - c.a.y,
        z = p.z - c.a.z
      if (c.lenSq > 0.00001) {
        const t = clamp((x * d.x + y * d.y + z * d.z) / c.lenSq, 0, 1)
        x -= t * d.x
        y -= t * d.y
        z -= t * d.z
      }
      const d2 = x * x + y * y + z * z
      if (d2 >= radius * radius) continue
      if (d2 < 1e-8) {
        p.z -= radius
        p.x += side * 0.1
      } else {
        const scale = radius / Math.sqrt(d2) - 1
        p.x += x * scale
        p.y += y * scale
        p.z += z * scale
      }
      // A correction can push the point into a new band. Keep all later
      // candidates there, without revisiting already projected capsules.
      mask = this.candidates(p) & -(bit << 1)
    }
  }
}

// Time step limited position dynamics helpers. All arguments are head-local.
function stretch(a, b, split) {
  const p = a.p,
    q = b.p
  const x = q.x - p.x,
    y = q.y - p.y,
    z = q.z - p.z
  const len = Math.sqrt(x * x + y * y + z * z)
  if (len < 1e-6) {
    q.copy(p).addScaledVector(b.dir, b.length)
    return
  }
  const s = (len - b.length) / len
  const sa = split ? s * 0.5 : 0,
    sb = s - sa
  p.x += x * sa
  p.y += y * sa
  p.z += z * sa
  q.x -= x * sb
  q.y -= y * sb
  q.z -= z * sb
}
function separate(left, right) {
  for (let i = start; i < left.length; i++) {
    const a = left[i],
      p = a.p
    for (let j = start; j < right.length; j++) {
      const b = right[j],
        q = b.p,
        r = a.radius + b.radius
      const x = p.x - q.x
      if (x >= r || x <= -r) continue
      const y = p.y - q.y,
        z = p.z - q.z,
        d2 = x * x + y * y + z * z
      if (d2 >= r * r) continue
      if (d2 < 1e-8) {
        p.x += r * 0.5
        q.x -= r * 0.5
        continue
      }
      const s = 0.5 * (r / Math.sqrt(d2) - 1)
      p.x += x * s
      p.y += y * s
      p.z += z * s
      q.x -= x * s
      q.y -= y * s
      q.z -= z * s
    }
  }
}
function coneClamp(dir, axis, cos, sin) {
  const dot = dir.dot(axis)
  if (dot >= cos) return
  dir.addScaledVector(axis, -dot)
  if (dir.lengthSq() < 1e-9) {
    if (Math.abs(axis.x) < 0.8) dir.set(0, axis.z, -axis.y)
    else dir.set(-axis.z, 0, axis.x)
  }
  dir.setLength(sin).addScaledVector(axis, cos)
}

export class HairPhysics {
  constructor(bones, unit = bones.Head.position.length() / 45) {
    // Support both the authoring units and the equivalent uniformly rescaled
    // rig baked into glTF. The whole rig may also have uniform scaling.
    if (bones.Tail0L || bones.Tail0C) {
      bones = { ...bones }
      for (const key in bones)
        if (/[LRC]$/.test(key)) bones[key.slice(0, -1) + '.' + key.slice(-1)] = bones[key]
    }
    this.unit = unit
    this.head = bones.Head
    this.strands = ['L', 'R', 'C'].filter((s) => bones['Tail0.' + s]).map((s) => new Strand(bones, s, unit))
    if (!this.strands.length) return
    this.contacts = new ColliderSet(bones, unit)
    this.stiffness = 1
    this.damping = 1
    this.gravity = 1
    this.inv = new Matrix4()
    this.worldScale = V()
    this.rot = new Quaternion()
    this.lastRot = new Quaternion()
    this.dq = new Quaternion()
    this.pos = V()
    this.lastPos = V()
    this.v = V()
    this.w = V()
    this.inertia = V()
    this.angAcc = V()
    this.up = V()
    this.g = V()
    this.a = V()
    this.b = V()
    this.c = V()
    this.d = V()
    this.spin = new Quaternion()
    this.invSpin = new Quaternion()
    this.reset()
  }
  sample(first) {
    this.lastPos.copy(this.pos)
    this.lastRot.copy(this.rot)
    this.head.matrixWorld.decompose(this.pos, this.rot, this.worldScale)
    this.rot.normalize()
    this.pos.multiplyScalar(1 / (this.unit * this.worldScale.x))
    this.contacts.sample(this.inv.copy(this.head.matrixWorld).invert(), first)
  }
  reset() {
    // Call after the pose has been written. This method also handles teleports.
    if (!this.strands.length) return
    for (const s of this.strands) s.reset()
    this.head.updateWorldMatrix(true, false)
    this.sample(true)
    this.v.set(0, 0, 0)
    this.w.set(0, 0, 0)
    this.inertia.set(0, 0, 0)
    this.angAcc.set(0, 0, 0)
    this.head.updateMatrixWorld(true)
  }
  motion(dt) {
    const dq = this.dq.copy(this.lastRot).invert().multiply(this.rot).normalize()
    const rate = this.a.set(dq.x, dq.y, dq.z)
    // Choose the shortest signed turn, regardless of quaternion sign flips.
    const angle = 2 * Math.atan2(rate.length(), Math.abs(dq.w))
    if (rate.lengthSq() > 1e-14) rate.setLength((dq.w < 0 ? -1 : 1) * Math.min(angle / dt, 63))
    else rate.set(0, 0, 0)
    const vel = cap(this.b.subVectors(this.pos, this.lastPos).multiplyScalar(1 / dt), 8500)
    // A short low-pass window keeps a noisy hand drag from flicking the tips.
    const k = 1 - Math.exp(-30 * dt)
    this.inertia.subVectors(vel, this.v).multiplyScalar(-k / dt)
    this.inertia.applyQuaternion(this.dq.copy(this.rot).invert())
    cap(this.inertia, 24500)
    this.v.lerp(vel, k)
    this.angAcc.subVectors(rate, this.w).multiplyScalar(k / dt)
    cap(this.angAcc, 390)
    this.w.lerp(rate, k)
  }
  integrate(s, h) {
    const { a, b, c, d, w } = this
    const { decay, soft, relax, wind } = this
    const N = s.nodes
    for (let i = start; i < N.length; i++) N[i].prev.copy(N[i].p)
    for (let i = start; i < N.length; i++) {
      const n = N[i],
        { p, v, rest, lever } = n
      const left = N[i - 1],
        right = N[i + 1]
      // The authored arc is the rest shape. Internal restoring forces retain
      // the characteristic S curve without pinning the locks to the torso.
      a.subVectors(rest, p).multiplyScalar(n.k * this.spring)
      if (right) {
        b.subVectors(left.prev, left.rest).add(right.prev).sub(right.rest)
        b.addScaledVector(n.prev, -2).addScaledVector(rest, 2)
        // Release some of the built-in curl as centrifugal tension grows.
        d.subVectors(left.rest, n.rest).add(right.rest).sub(n.rest)
        b.addScaledVector(d, relax)
        a.addScaledVector(b, soft)
      }
      a.add(this.g).add(this.inertia)
      a.y += this.preload * (1 - clamp((p.y - rest.y) / 125, 0, 1))
      // Use a material lever to avoid unbounded positive feedback in spins.
      b.crossVectors(w, lever)
      c.crossVectors(b, w)
      d.crossVectors(this.angAcc, lever)
      c.addScaledVector(b, -wind).addScaledVector(d, -0.75)
      // Smooth saturation represents the finite lift of a broad lock.
      c.multiplyScalar(1 / Math.sqrt(1 + c.lengthSq() / (88000 * 88000)))
      a.add(c)
      // The skew term is bounded independently from the stretching solver.
      b.crossVectors(w, v)
      a.addScaledVector(b, -0.38)
      v.addScaledVector(a, h).multiplyScalar(decay)
      cap(v, 5200)
      p.addScaledVector(v, h)
    }
  }
  project(s, final, h) {
    const N = s.nodes
    for (let i = start; i < N.length; i++) {
      const left = N[i - 1],
        n = N[i],
        p = n.p
      const r = n.radius
      this.contacts.project(n, s.sign)
      // Keep the two proximal sections outside the face on their own side.
      if (s.sign && i <= 5 && p.x * s.sign < (6 - i) * 12) p.x = s.sign * (6 - i) * 12
      if (this.height < 560) {
        const y = p.dot(this.up) + this.height
        if (y < r) p.addScaledVector(this.up, r - y)
      }
      if (final) {
        const dir = this.a.subVectors(p, left.p).normalize()
        const axis = i === start ? (s.first ?? n.dir) : this.b.subVectors(left.p, N[i - 2].p).normalize()
        if (dir.lengthSq() < 0.5) dir.copy(axis)
        coneClamp(dir, axis, n.cos, n.sin)
        p.copy(left.p).addScaledVector(dir, n.length)
        // Length projection can undo clearance at a tightly bent elbow.
        // Move only in the tangent plane of the parent sphere and reproject.
        for (let rep = 0; rep < 3; rep++) {
          this.c.copy(p)
          this.contacts.project(n, s.sign)
          if (this.c.distanceToSquared(p) < 1e-10) {
            p.copy(this.c)
            break
          }
          dir.subVectors(p, left.p).normalize()
          coneClamp(dir, axis, n.cos, n.sin)
          p.copy(left.p).addScaledVector(dir, n.length)
        }
        cap(n.v.subVectors(p, n.prev).multiplyScalar(1 / h), 5200)
      }
    }
  }
  write(s) {
    // Parallel transport in the preceding link's frame. No lookAt/up-vector
    // singularity when a tail passes vertical, and no artificial axial twist.
    const N = s.nodes,
      q = this.spin.identity()
    if (s.arch) N[0].joint.quaternion.copy(q.copy(s.arch))
    for (let i = start; i < N.length; i++) {
      const parent = N[i - 1],
        n = N[i]
      const dir = this.a.subVectors(n.p, parent.p).normalize().applyQuaternion(this.invSpin.copy(q).invert())
      parent.joint.quaternion.setFromUnitVectors(n.dir, dir)
      q.multiply(parent.joint.quaternion).normalize()
    }
    N[N.length - 1].joint.quaternion.identity()
    N[0].joint.updateMatrixWorld(true)
  }
  update(dt) {
    if (!this.strands.length || !(dt > 0)) return
    if (dt > 0.15) {
      this.reset()
      return
    }
    this.sample(false)
    if (this.lastPos.distanceToSquared(this.pos) > 600 * 600) {
      this.reset()
      return
    }
    this.motion(dt)
    this.spring = sizeFactor(this.stiffness)
    const gravity = Number.isFinite(this.gravity) ? clamp(this.gravity, 0, 3) : 1
    const count = Math.max(1, Math.ceil(dt / substep - 1e-6)),
      h = dt / count
    const spin = this.w.length()
    this.decay = Math.exp(-(4.4 + 8 * sizeFactor(this.damping) + 0.17 * spin) * h)
    this.soft = 5900 * Math.sqrt(this.spring)
    this.relax = clamp(this.w.lengthSq() / 1800, 0, 0.7)
    this.wind = 9 + 0.12 * spin
    for (let j = 1; j <= count; j++) {
      const t = j / count
      this.contacts.interpolate(t)
      this.height = this.lastPos.y + (this.pos.y - this.lastPos.y) * t
      this.up.set(0, 1, 0).applyQuaternion(this.dq.slerpQuaternions(this.lastRot, this.rot, t).invert())
      this.g.copy(this.up).multiplyScalar(-6900 * gravity)
      // A compensating preload preserves the upright, styled bind shape at 1g.
      this.preload = 6900 * Math.min(gravity, 1) * Math.max(0, this.up.y)
      for (const s of this.strands) {
        if (s.arch) s.deflect(this.contacts.shins)
        this.integrate(s, h)
      }
      for (let pass = 0; pass < 5; pass++) {
        for (const s of this.strands) {
          const N = s.nodes
          for (let i = N.length - 1; i >= start; i--) stretch(N[i - 1], N[i], i !== start)
          for (let i = start + 1; i < N.length; i++) stretch(N[i - 1], N[i], true)
          this.project(s, false, h)
          if (pass === 2 || pass === 4) {
            for (let i = start; i < N.length; i++) this.contacts.midpoint(N[i - 1], N[i], s.sign, i === start)
          }
        }
        if (this.strands.length === 2) separate(this.strands[0].nodes, this.strands[1].nodes)
      }
      for (const s of this.strands) {
        this.project(s, true, h)
        // Suppress high-frequency chatter after a sharp change in direction.
        const N = s.nodes
        for (let i = start; i < N.length; i++) {
          const n = N[i]
          n.v.lerp(N[i - 1].v, 18 * h)
          if (i + 1 < N.length) n.v.lerp(N[i + 1].v, 18 * h)
        }
      }
    }
    for (const s of this.strands) this.write(s)
  }
}
