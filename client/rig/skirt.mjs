import { Color, DynamicDrawUsage, Vector3 } from 'three'

// Horizontal sections of a short circular skirt. The hem is cut a little
// longer at the back. The first two rings share the waistband's skinning.
const rows = [
  [689, 70.8, 47.9],
  [683, 75, 51],
  [669, 85, 58],
  [655, 94, 66],
  [636, 101, 73],
  [615, 109, 80],
  [593, 118, 87],
  [570, 128, 96],
  [548, 138, 106],
  [529, 148, 115],
  [526, 149, 116],
  [521, 152, 119],
]
const segments = 48
const directions = Array.from({ length: segments }, (_, i) => {
  const angle = Math.PI * 2 * i / segments
  return { x: Math.sin(angle), z: Math.cos(angle), fold: Math.cos(8 * angle) }
})
const profile = rows.map(([y, width, depth]) => {
  const t = (689 - y) / 168
  return directions.map(({ x, z, fold }) => {
    const rho = 1 / Math.hypot(x / width, z / depth) + t * t * 4.5 * fold
    const dy = y - 627 + t * t * (10 * z - 7 + 1.7 * fold)
    return { rho, dy, r: Math.hypot(rho, dy), pitch: Math.atan2(dy, rho), t }
  })
})

export function makeSkirt(mesh, color, accent) {
  const positions = [], faces = [], weights = [], colors = []
  const fabric = new Color(color), piping = new Color(accent)
  for (let j = 0; j < rows.length; j++) {
    const u = Math.max(0, (rows[j][0] - 650) / 92)
    const spine = u * u * (3 - 2 * u)
    const weight = { Hips: 1 - spine, Spine: spine }
    for (let i = 0; i < segments; i++) {
      const { x, z, fold } = directions[i]
      const { rho, dy, t } = profile[j][i]
      const k = positions.length, next = i + 1 === segments ? k - i : k + 1
      positions.push([x * rho, 627 + dy, z * rho])
      weights.push(weight)
      colors.push((j >= rows.length - 2 ? piping : fabric).clone().multiplyScalar(.96 + .1 * t * fold))
      if (j) faces.push([k - segments, k, next], [k - segments, next, next - segments])
    }
  }
  const piece = mesh('Skirt', positions, faces, weights, '#ffffff', colors)
  piece.geometry.attributes.position.setUsage(DynamicDrawUsage)
}

// For each radial section, approximate the upper tangent to a tapered
// thigh capsule. Ease the lift over neighbouring panels to form one fold.
// The thigh axes are expressed in pelvis space. No history is required,
// so a seek, replay, or film export reproduces the same hem at this pose.
function drape(axis, side, x, z, r, pitch) {
  const radius = 46 - .042 * (r - 75)
  // The hip joints are (±46, -2, 0) relative to the pelvis. Solve for
  // the axis point at distance sqrt(r² - radius²) from the pelvis.
  const projection = side * axis.x - 2 * axis.y
  const along = Math.sqrt(Math.max(0, r * r - radius * radius - side * side - 4 + projection * projection)) - projection
  const cx = side + along * axis.x, cz = along * axis.z
  const h = Math.sqrt(cx * cx + cz * cz)
  const peak = Math.atan2(-2 + along * axis.y, h) + Math.asin(radius / r)
  if (peak <= pitch) return pitch
  const spread = .53 + Math.min(.8, 1.55 * radius * radius / (h * h + 1))
  const distance = Math.min(1, (1 - (cx * x + cz * z) / Math.max(h, 1)) / spread)
  return pitch + (peak - pitch) * (1 - distance * distance * (3 - 2 * distance))
}

const garments = new WeakMap()
export function updateSkirt(model, turnsPerSecond = 0) {
  if (!garments.has(model)) {
    const part = model.parts?.find(m => m.name === 'Skirt')
    garments.set(model, part && {
      position: part.geometry.attributes.position,
      left: new Vector3(), right: new Vector3(),
      scale: model.bones['Thigh.L'].position.x / 46,
    })
  }
  const skirt = garments.get(model)
  if (!skirt) return
  const { position, left, right, scale } = skirt, b = model.bones
  left.copy(b['Shin.L'].position).normalize().applyQuaternion(b['Thigh.L'].quaternion)
  right.copy(b['Shin.R'].position).normalize().applyQuaternion(b['Thigh.R'].quaternion)
  // Outward lift scales with squared speed and reaches half its
  // maximum at 2.5 turns per second. The two directions are symmetric.
  const speed2 = turnsPerSecond ** 2
  const flare = .88 * speed2 / (speed2 + 2.5 ** 2)
  for (let i = 0; i < segments; i++) {
    const { x, z } = directions[i]
    let last = profile[1][i].rho
    for (let j = 2; j < rows.length; j++) {
      const { pitch, t, r } = profile[j][i]
      const free = pitch + t * flare
      const lift = Math.max(drape(left, 46, x, z, r, free), drape(right, -46, x, z, r, free))
      // In a deep fold or a vertical split the fabric gathers at the hip.
      // Keep successive rings outside one another so they cannot invert.
      const angle = Math.min(1.4, lift)
      const rho = Math.max(last + .5, r * Math.cos(angle))
      last = rho
      const dy = Math.min(65 + t * 82, r * Math.sin(angle))
      position.setXYZ(j * segments + i, x * rho * scale, (627 + dy) * scale, z * rho * scale)
    }
  }
  position.needsUpdate = true
}
