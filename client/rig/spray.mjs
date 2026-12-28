// Ice engraving is in metres. Ballistic fragments are created once, indexed
// by birth frame, and evaluated at absolute time. No integration on a seek.
const { sin, cos, max, min, PI, floor } = Math
const TAU = 2 * PI
const sizes = {
  pick: [79, 3.38, 3.55, 0.023],
  land: [63, 2.54, 3.6, 0.019],
  lift: [27, 1.69, 2.85, 0.015],
  turn: [32, 2.01, 2.49, 0.017],
  stroke: [16, 1.39, 2.54, 0.015],
  spin: [12, 1.12, 1.67, 0.012],
  stop: [32, 1.9, 2.65, 0.017],
  edge: [1, 1.37, 1.75, 0.014],
}
const colors = ['#ffffff', '#f3feff', '#e3fbff', '#85bfd8']
// Each tick has its own seed. Store only the delay within that tick, so
// fragments stay valid when older frames leave the groove history.
const spraySeed = 727
export function emitSpray(row, f, events, tick) {
  let seed = Math.imul(tick + 1, 1664525) ^ spraySeed
  let carry = ((seed >>> 2) % 997) / 997
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
  const pieces = []
  function cast(type, power, side, x, z, angle) {
    const [count, height, spread, size] = sizes[type]
    const strike = type === 'pick',
      edge = type === 'edge',
      kick = type === 'lift'
    const n = edge ? 1 : Math.ceil(count * (0.46 + 0.54 * power))
    const sign = (row[side]?.[2] || 0) > 0 ? -1 : 1
    for (let j = 0; j < n; j++) {
      const fine = rand() < 0.54
      const scale = 0.48 + 0.52 * power
      const radius = size * (0.56 + rand() * 0.73) * (fine ? 0.47 : 1) * scale
      // A picked tooth fractures radially. A loaded blade throws snow
      // to the trailing side of the edge, into a much lower fan.
      const dir =
        angle +
        (strike
          ? rand() * TAU
          : PI + (edge ? 0.81 : 1.06) * (rand() > 0.17 ? sign : -sign) * (0.24 + 1.08 * rand()))
      const a = sin(dir),
        b = cos(dir),
        r = (edge ? 0.014 : 0.036) * rand()
      const lateral = spread * (0.27 + rand() * 0.79) * scale
      const vy = height * (0.24 + 0.78 * rand() ** 1.5) * scale * (fine ? 0.79 : 1)
      const delay = j < 6 || edge ? 0 : rand() * (strike ? 0.017 : 0.039)
      const vx = a * lateral,
        vz = b * lateral
      pieces.push({
        x: x + a * r,
        z: z + b * r,
        vx,
        vz,
        vy,
        delay,
        life: (2 * vy) / 9.81,
        angle: rand() * PI,
        twist: (rand() - 0.5) * 19,
        radius,
        aspect: 0.29 + 0.52 * rand(),
        color: rand() < 0.13 ? 3 : j % 3,
        fine,
        settle: !edge && !fine && !kick && rand() < 0.45,
      })
    }
  }
  for (const e of events) cast(e.type, e.power, e.side, e.x, e.z, e.direction)
  if (f.side) {
    const side = f.side,
      p = row[side]
    const drift = f.spin > 0.6 && f.speed < 0.8
    carry += 0.12 * f.glide + f.carve * (drift ? 1.55 : 3.35)
    for (; carry >= 1; carry--) {
      const h = drift ? p[3] : Math.atan2(row.vx, row.vz)
      cast('edge', 0.19 + 0.81 * f.carve, side, p[0], p[1], h)
    }
  }
  return pieces
}

// One sliding history per rink. All arrays have the same local origin.
// Keep old frame views immutable for capture and reset on a seek or a new game.
export function sprayPlan(samples, previous) {
  const offset = samples[0].tick
  const drop = offset - (previous?.score.offset ?? offset)
  const retained = previous ? previous.rows.length - drop : 0
  if (retained <= 0 || previous.rows[drop] !== samples[0].point) previous = null
  const rows = previous ? previous.rows.slice(drop) : []
  const frames = previous ? previous.score.frames.slice(drop) : []
  const bursts = previous ? previous.bursts.slice(drop) : []
  const events = []
  if (previous) for (const event of previous.score.events) {
    const frame = event.frame - drop
    if (frame >= 0) events.push(drop ? { ...event, frame, time: frame / 60 } : event)
  }
  const start = rows.length
  for (let i = start; i < samples.length; i++) {
    const sample = samples[i]
    rows.push(sample.point)
    frames.push(sample.frame)
    bursts.push(sample.pieces)
    for (const e of sample.events) events.push({ ...e, frame: i, time: i / 60 })
  }
  const score = { frames, events, offset, seed: spraySeed }
  return { bursts, score, rows, cuts: traceCuts(score, rows, previous?.cuts, drop, start) }
}

// The five-point filter only needs two neighbours on each side. When a
// tick enters or leaves the window, the entire interior stays unchanged.
function traceCuts(score, rows, old, drop = 0, start = 0) {
  return ['L', 'R'].map((side, index) => {
    const line = old ? old[index].line.slice(drop) : []
    const joins = old ? old[index].joins.slice(drop) : []
    const point = i => !score.frames[i].air && rows[i][side]
    if (drop && start) joins[0] = undefined
    for (let i = start; i < rows.length; i++) {
      const a = i ? point(i - 1) : undefined, b = point(i)
      joins[i] = a && b && (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 <= 0.235 ** 2
    }
    function smooth(i) {
      const p = point(i)
      // A turn's cusp, touchdown and release must stay exact.
      if (!joins[i] || !joins[i + 1] || rows[i].cusp === side) return p
      const a = point(i - 1), b = point(i + 1)
      const u = joins[i - 1] && rows[i - 1].cusp !== side ? point(i - 2) : a
      const v = joins[i + 2] && rows[i + 1].cusp !== side ? point(i + 2) : b
      return [
        (u[0] + 4 * a[0] + 6 * p[0] + 4 * b[0] + v[0]) / 16,
        (u[1] + 4 * a[1] + 6 * p[1] + 4 * b[1] + v[1]) / 16,
      ]
    }
    if (drop) for (let i = 0; i < min(2, start); i++) line[i] = smooth(i)
    for (let i = max(0, start - 2); i < rows.length; i++) line[i] = smooth(i)
    return { line, joins }
  })
}

export function grooves(c, { score, rows, cuts = traceCuts(score, rows) }, n, opacity) {
  // Fixed spans keep pressure variations anchored to the ice during playback.
  c.lineCap = 'butt'
  c.lineJoin = 'round'
  c.strokeStyle = '#fff'
  const offset = score.offset ?? 0
  for (let rel = floor((n + offset - 1) / 12) * 12 - offset; rel >= max(-11, n - 211); rel -= 12) {
    const block = max(0, rel)
    const end = min(n, rel + 12)
    let load = 0,
      samples = 0
    c.beginPath()
    for (const { line, joins } of cuts) {
      let connected = false
      for (let i = block + 1; i <= end; i++) {
        if (!joins[i]) {
          connected = false
          continue
        }
        if (!connected) c.moveTo(line[i - 1][0], line[i - 1][1])
        c.lineTo(line[i][0], line[i][1])
        connected = true
        load += score.frames[i].carve
        samples++
      }
    }
    if (!samples) continue
    load /= samples
    const age = (n - (block + end) * 0.5) / 207
    const fade = opacity * max(0, 1 - age) ** 1.45
    const width = 0.01 + 0.009 * load
    c.globalAlpha = fade * 0.12
    c.lineWidth = width * 2.0
    c.stroke()
    c.globalAlpha = fade * (0.68 + 0.19 * load)
    c.lineWidth = width
    c.stroke()
  }
  for (const e of score.events) {
    if (e.frame > n || n - e.frame > 195 || !(e.type === 'pick' || e.type === 'land')) continue
    const pick = e.type === 'pick'
    c.save()
    c.translate(e.x, e.z)
    c.rotate(-e.direction)
    c.globalAlpha = opacity * (1 - (n - e.frame) / 196)
    // Irregular, bright, chipped edges around the cut.
    c.beginPath()
    for (let j = 0; j < 14; j++) {
      const a = (TAU * j) / 14,
        r = j % 2 ? 0.039 : 0.068
      c.lineTo(r * cos(a) * 0.88, r * sin(a) * (pick ? 1.1 : 1.9))
    }
    c.fillStyle = '#edffff'
    c.fill()
    c.fillStyle = '#9acada'
    c.beginPath()
    c.moveTo(-0.02, -0.016)
    c.lineTo(0.026, -0.031)
    c.lineTo(0.007, pick ? 0.035 : 0.07)
    c.closePath()
    c.fill()
    c.restore()
  }
  c.globalAlpha = 1
}
export function drawSpray(c, plan, clock, n, path, localOnly, ox, oy, a, b, d, e, m, up) {
  const { bursts, rows, score } = plan
  const tx = ox - path.x * a - path.z * d,
    ty = oy - path.x * b - path.z * e
  const w = c.canvas.width,
    h = c.canvas.height
  // A low, translucent fan of pulverised ice close to hard contact.
  for (const ev of score.events) {
    let t = clock - ev.time
    if (t < 0 || t > 0.18) continue
    const pick = ev.type === 'pick',
      origin = rows[ev.frame]
    const x = ev.x - (localOnly ? origin.x : 0),
      z = ev.z - (localOnly ? origin.z : 0)
    const r = m * (0.045 + t * 1.03) * ev.power
    c.globalAlpha = 0.73 * (1 - t / 0.18) ** 2
    c.fillStyle = '#faffff'
    c.beginPath()
    c.ellipse(
      tx + a * x + d * z,
      ty + b * x + e * z - r * 0.14,
      r * (pick ? 1.13 : 1.35),
      r * 0.34,
      0,
      0,
      TAU,
    )
    c.fill()
  }
  // At most 1.25 s of debris; no dependence on total clip length.
  for (let i = max(0, n - 75); i <= n; i++) for (const q of bursts[i]) {
    const dt = clock - (i / 60 + q.delay)
    if (dt < 0 || dt > q.life + (q.settle ? 0.49 : 0)) continue
    const t = min(dt, q.life),
      origin = rows[i]
    const v = t * (1 - 0.4 * t)
    const x = q.x + q.vx * v - (localOnly ? origin.x : 0),
      z = q.z + q.vz * v - (localOnly ? origin.z : 0)
    const y = q.vy * t - 4.905 * t * t
    const px = tx + a * x + d * z,
      py = ty + b * x + e * z - y * up
    if (px < -15 || px > w + 15 || py < -15 || py > h + 15) continue
    const airborne = dt < q.life
    const r = max(0.64, q.radius * m) * (airborne ? 1 : 0.55)
    c.globalAlpha = airborne ? (q.fine ? 0.77 : 1) : 0.67 * (1 - (dt - t) / 0.49)
    c.fillStyle = colors[q.color]
    if (r < 1.5 || q.fine) {
      c.fillRect(px - r * 0.65, py - r * 0.56, r * 1.3, r * 1.1)
      continue
    }
    const angle = q.angle + t * q.twist,
      dx = r * cos(angle),
      dy = r * sin(angle)
    const sx = -dy * q.aspect,
      sy = dx * q.aspect * (airborne ? 1 : 0.41)
    c.beginPath()
    c.moveTo(px - dx, py - dy)
    c.lineTo(px + sx + 0.18 * dx, py + sy + 0.18 * dy)
    c.lineTo(px + dx, py + dy)
    c.lineTo(px - sx, py - sy)
    c.closePath()
    c.fill()
    if (r > 3.7 && q.color !== 3) {
      c.fillStyle = '#a0d7e9'
      c.beginPath()
      c.moveTo(px - dx, py - dy)
      c.lineTo(px + dx, py + dy)
      c.lineTo(px - sx, py - sy)
      c.closePath()
      c.fill()
    }
  }
  c.globalAlpha = 1
}
