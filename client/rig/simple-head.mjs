// A continuous swept hairline and two solid ribbon-like locks.
// Coordinates are in the common rig's bind space, +Z toward the face.
import { Vector3 } from 'three'
import { gold, skin } from './simple-palette.mjs'

const { sin, cos, PI, acos, sqrt, abs, min, max, floor } = Math
const tau = 2 * PI
const V = (p) => new Vector3(...p)
const clip = (x, lo = 0, hi = 1) => min(hi, max(lo, x))
const mix = (a, b, t) => a + (b - a) * t
const blue = '#7784e9',
  ink = '#232138'
const xyz = (v, s = 1) => [s * v.x, v.y, v.z]

// Uniform Catmull-Rom interpolation on a short control polygon.
function curve(path, t) {
  const i = clip(floor(t), 0, path.length - 2),
    u = clip(t - i)
  const a = path[max(i - 1, 0)],
    b = path[i],
    c = path[i + 1],
    d = path[min(i + 2, path.length - 1)]
  return b.map(
    (x, j) =>
      x +
      0.5 * u * (c[j] - a[j] + u * (2 * a[j] - 5 * x + 4 * c[j] - d[j] + u * (3 * (x - c[j]) + d[j] - a[j]))),
  )
}

// All rings share a seam. Capped ends prevent a hole from appearing at a low camera angle.
function strip(mesh, name, n, m, at, color, weight = 'Head', flip = false, shapes = []) {
  const pos = [],
    faces = [],
    weights = []
  const morphs = Object.fromEntries(shapes.map((k) => [k, []]))
  function tri(a, b, c) {
    faces.push(flip ? [a, c, b] : [a, b, c])
  }
  for (let j = 0; j <= m; j++) {
    const v = j / m,
      r = j * n
    const ringWeight = typeof weight === 'function' ? weight(v) : null
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n
      pos.push(at(a, v))
      if (ringWeight) weights.push(ringWeight)
      for (const key of shapes) morphs[key].push(at(a, v, key))
      if (j) {
        const p = r + i,
          q = r + ((i + 1) % n)
        tri(p - n, q - n, p)
        tri(q - n, q, p)
      }
    }
  }
  const last = n * m
  for (let i = 1; i < n - 1; i++) {
    tri(0, i + 1, i)
    tri(last, last + i, last + i + 1)
  }
  mesh(name, pos, faces, weights.length ? weights : weight, color, null, morphs)
}
function ball(mesh, name, center, radii, color, n = 16, m = 9) {
  strip(
    mesh,
    name,
    n,
    m,
    (a, v) => {
      const t = (v - 0.5) * (PI - 0.04)
      return [
        center[0] + radii[0] * sin(a) * cos(t),
        center[1] + radii[1] * sin(t),
        center[2] + radii[2] * cos(a) * cos(t),
      ]
    },
    color,
  )
}
const front = (x, y) => 6 + 75 * sqrt(max(0, 1 - (x / 76) ** 2 - ((y - 1019) / 80) ** 2))
function face({ mesh, bone }) {
  if (mesh) ball(mesh, 'Face.Oval', [0, 1019, 6], [76, 80, 75], skin, 40, 20)
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R',
      eye = 'Eye.' + side
    bone(eye, 'Head', [s * 29, 1007, 72])
    if (!mesh) continue
    ball(mesh, 'Ear.' + side, [s * 75, 1000, 4], [12, 16, 12], skin)
    // Fit the dark eye ovals to the head surface during the blink.
    strip(
      mesh,
      'Gaze.' + side,
      16,
      6,
      (a, v, k) => {
        const t = (v - 0.5) * (PI - 0.02),
          dx = cos(t) * sin(a),
          dy = sin(t),
          z = cos(t) * cos(a)
        const blink = k === 'Blink_' + side
        const x = s * 29 + dx * (blink ? 7.4 : 6.25)
        const y = 1007 + dy * (blink ? 1.3 : 11) + (blink ? 1.9 * (1 - dx * dx) : 0)
        return [x, y, front(x, y) + 0.82 + z * (blink ? 0.52 : 1.77)]
      },
      ink,
      eye,
      false,
      ['Blink_' + side],
    )
  }
}

// Height of the fringe by meridian. The asymmetry gives the character a
// clear facing direction even as the eyes turn out of sight.
const hem = [
  [-180, 946],
  [-141, 950],
  [-125, 961],
  [-106, 992],
  [-89, 1014],
  [-75, 1013],
  [-66, 984],
  [-61, 1010],
  [-53, 1025],
  [-42, 1033],
  [-35, 1044],
  [-33, 1031],
  [-25, 1038],
  [-19, 1045],
  [-14, 1052],
  [-4, 1034],
  [16, 1023],
  [17.6, 1036],
  [29, 1031],
  [40, 1034],
  [53, 1027],
  [59, 1016],
  [65, 984],
  [76, 1014],
  [89, 1018],
  [105, 997],
  [125, 963],
  [143, 950],
  [180, 946],
]
function cap(mesh) {
  const outline = []
  for (let i = 0; i < hem.length - 1; i++) {
    const n = max(2, Math.round(abs(hem[i + 1][0] - hem[i][0]) / 5))
    for (let j = 0; j < n; j++) {
      const [, h] = curve(hem, i + j / n)
      outline.push([mix(hem[i][0], hem[i + 1][0], j / n), h])
    }
  }
  const n = outline.length
  strip(
    mesh,
    'Hair.Crown',
    n,
    16,
    (a, u) => {
      const j = Math.round(u * 16)
      const v = min(j / 13, 1),
        [deg, height] = outline[Math.round((a * n) / tau) % n]
      const phi =
        mix(a - PI, (deg * PI) / 180, v * v * v) + 0.29 * sin(PI * (v - 1)) * max(0, cos((deg * PI) / 180))
      const back = max(0, -cos(phi)) ** 1.8
      const ry = 96 + 17 * back * max(0, -cos(PI * v)) ** 2
      const theta = mix(0.015, acos((height - 1037) / ry), v)
      const trim = j <= 13 ? 0 : [3, 11, 25][j - 14]
      const x = (89 - trim) * sin(theta) * sin(phi) + 3 * cos(theta) ** 2 * max(0, cos(theta))
      const y = 1037 + (ry - trim) * cos(theta) + 3.7 * sin(phi + 0.7) * sin(theta) * cos(theta)
      const z = -4 + (92 - trim) * sin(theta) * cos(phi)
      return [x, y, z]
    },
    blue,
    'Head',
    true,
  )
}

// High crown, narrow tie, then a smooth, slightly outward bent taper. Last
// joint reaches the shoulder line at rest, without resting on the shirt.
const lock = [
  [51, 1080, -56, 14, 14],
  [88, 1104, -82, 22, 21],
  [116, 1092, -93, 25, 24],
  [123, 1069, -91, 25, 26],
  [122, 1047, -88, 25, 25],
  [118, 1024, -85, 23, 23],
  [116, 1002, -85, 22, 23],
  [119, 980, -89, 23, 24],
  [126, 958, -97, 22, 22],
  [137, 936, -106, 18, 18],
  [143, 913, -114, 11, 12],
  [129, 890, -121, 0.47, 0.47],
]
function twin({ bone, mesh }, s) {
  const tag = s > 0 ? '.L' : '.R',
    id = (i) => 'Tail' + i + tag
  for (let j = 0; j < lock.length; j++) bone(id(j), j ? id(j - 1) : 'Head', xyz(V(lock[j]), s))
  if (!mesh) return
  const frames = new Map()
  const at = (t) => {
    if (frames.has(t)) return frames.get(t)
    const p = curve(lock, t),
      tangent = V(curve(lock, t + 0.01))
        .sub(V(curve(lock, t - 0.01)))
        .normalize()
    const axis = new Vector3(0, 0, 1).cross(tangent).normalize()
    const normal = tangent.clone().cross(axis).normalize()
    // Keep the hair tie and chain length fixed. Widen through the belly of the lock.
    const fullness = 1 + 0.235 * Math.min(1, Math.max(0, (t - 0.45) / 2.0))
    const f = { p: V(p), axis, normal, w: p[3] * fullness, d: p[4] * fullness }
    frames.set(t, f)
    return f
  }
  strip(
    mesh,
    'Hair.Tail' + tag,
    16,
    39,
    (a, v) => {
      const t = 11 * v * (0.56 + 0.44 * v),
        { p, axis, normal, w, d } = at(t)
      const inward = 1 - 0.255 * Math.exp(-(((t - 1.3) / 0.66) ** 2)) * max(0, -cos(a))
      return xyz(
        p
          .clone()
          .addScaledVector(axis, w * cos(a) * inward)
          .addScaledVector(normal, d * sin(a)),
        s,
      )
    },
    blue,
    (v) => {
      const t = 11 * v * (0.56 + 0.44 * v),
        i = min(10, floor(t))
      const w = {}
      for (let k = max(0, i - 1); k <= min(10, i + 2); k++) {
        const x = abs(k - t + 0.45) / 1.75
        if (x < 1) w[id(k)] = (1 - x * x) ** 3
      }
      return w
    },
    s < 0,
  )
  strip(
    mesh,
    'Hair.Ribbon' + tag,
    16,
    5,
    (a, v) => {
      const t = 0.18 + 0.42 * v,
        { p, axis, normal, w, d } = at(t)
      const extra = 1 + 2.5 * sin(PI * v)
      return xyz(
        p
          .clone()
          .addScaledVector(axis, (w + extra) * cos(a))
          .addScaledVector(normal, (d + extra) * sin(a)),
        s,
      )
    },
    gold,
    'Head',
    s < 0,
  )
}
export function simpleHead(api) {
  face(api)
  if (api.mesh) cap(api.mesh)
  for (const s of [1, -1]) twin(api, s)
}
