// A continuous swept hairline, with optional tied locks.
// Coordinates are in the common rig's bind space, +Z toward the face.
import { BufferAttribute, Vector3 } from 'three'
import { eyeColor, gold, skin } from './simple-palette.mjs'

const { sin, cos, PI, acos, sqrt, abs, min, max, floor } = Math
const tau = 2 * PI
const V = (p) => new Vector3(...p)
const clip = (x, lo = 0, hi = 1) => min(hi, max(lo, x))
const mix = (a, b, t) => a + (b - a) * t
const blue = '#7784e9'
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
  const piece = mesh(name, pos, faces, weights.length ? weights : weight, color, null, morphs)
  if (name.startsWith('Hair.')) comb(piece.geometry, pos, n, m)
}

// Each strip column runs along a lock. Keep its direction in bind space
// so the highlight follows a tilt of the head or a swinging ponytail.
function comb(geometry, points, n, m) {
  const strand = new Float32Array(points.length * 4)
  const tangent = new Vector3(), start = new Vector3()
  for (let i = 0; i < n; i++) {
    const angle = i * tau / n
    const sheen = .67 + .17 * sin(angle * 7) + .13 * cos(angle * 17) + .03 * sin(angle * 26)
    for (let j = 0; j <= m; j++) {
      const k = i + n * j
      start.fromArray(points[j === 0 ? k : k - n])
      tangent.fromArray(points[j === m ? k : k + n]).sub(start).normalize()
      tangent.toArray(strand, k * 4)
      strand[k * 4 + 3] = sheen * min(1, j / 3, (m - j) / 3)
    }
  }
  geometry.setAttribute('iceStrand', new BufferAttribute(strand, 4))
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
function face({ mesh, bone }, complexion) {
  if (mesh) ball(mesh, 'Face.Oval', [0, 1019, 6], [76, 80, 75], complexion, 40, 20)
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R',
      eye = 'Eye.' + side
    bone(eye, 'Head', [s * 29, 1007, 72])
    if (!mesh) continue
    ball(mesh, 'Ear.' + side, [s * 75, 1000, 4], [12, 16, 12], complexion)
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
      eyeColor(complexion),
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
// A cropped nape reveals both ears. The bob drops past the ears, then
// curls towards the jaw. The same upper cap joins its longer lower rings.
const cropped = [
  [-180, 966], [-162, 968], [-157, 973], [-150, 969], [-134, 978], [-115, 997],
  [-101, 1014], [-84, 1019], [-73, 1018], [-65, 1001], [-61, 1024], [-53, 1040],
  [-48, 1033], [-39, 1043], [-25, 1058], [-17, 1053], [-5, 1042], [14, 1032],
  [16, 1045], [36, 1038], [48, 1043], [59, 1025], [65, 1001], [73, 1017],
  [84, 1019], [101, 1014], [115, 997], [135, 977], [140, 975], [146, 977],
  [155, 971], [170, 966], [180, 966],
]
const bob = [
  [-180, 934], [-127, 935], [-94, 941], [-74, 940], [-62, 946], [-56, 951],
  [-54, 1026], [-34, 1027], [-6, 1026], [2, 1034], [4, 1026], [31, 1027],
  [54, 1026], [56, 951], [62, 946], [74, 940], [94, 941], [127, 935], [180, 934],
]
function cap(mesh, style, color) {
  const hemline = style === 'bob' ? bob : style === 'short' ? cropped : hem
  const outline = []
  for (let i = 0; i < hemline.length - 1; i++) {
    const n = max(2, Math.round(abs(hemline[i + 1][0] - hemline[i][0]) / 5))
    for (let j = 0; j < n; j++) {
      const [, h] = curve(hemline, i + j / n)
      outline.push([mix(hemline[i][0], hemline[i + 1][0], j / n), h])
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
      if (style === 'bob') {
        // Arc length along the crown continues vertically at the equator.
        const arc = mix(0.015, PI / 2 + (1037 - height) / 96, v)
        const t = max(0, arc - PI / 2)
        const radius = sin(min(arc, PI / 2)) + .07 * t - 1.4 * max(0, t - .71) ** 2
        const trim = j <= 13 ? 0 : [3, 10, 23][j - 14]
        const y = 1037 + 96 * (t ? -t : cos(arc)) + trim * .3
        return [(92 * radius - trim) * sin(phi), y, -4 + (94 * radius - trim) * cos(phi)]
      }
      const back = max(0, -cos(phi)) ** 1.8
      const ry = 96 + 17 * back * max(0, -cos(PI * v)) ** 2
      const theta = mix(0.015, acos((height - 1037) / ry), v)
      const trim = (j <= 13 ? 0 : [3, 11, 25][j - 14]) + (style === 'short' ? 5 : 0)
      const x = (89 - trim) * sin(theta) * sin(phi) + 3 * cos(theta) ** 2 * max(0, cos(theta))
      const y = 1037 + (ry - trim) * cos(theta) + 3.7 * sin(phi + 0.7) * sin(theta) * cos(theta)
      const z = -4 + (92 - trim) * sin(theta) * cos(phi)
      // Tuck only the lower back edge in toward the neck, keeping the round crown.
      if (style === 'short' && y < 1025) {
        const taper = back * ((1025 - y) / 65) ** 1.3
        return [x - 2.5 * sin(phi) * taper, y, z + 13 * taper]
      }
      return [x, y, z]
    },
    color,
    'Head',
    true,
  )
}

// High crown, narrow tie, then a smooth, slightly outward bent taper. Last
// joint reaches the shoulder line at rest, without resting on the shirt.
const twin = [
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
// A single high ponytail arcs over the nape, with enough space to flex
// behind the shoulders in a spiral. Its rest curve lies in the sagittal plane.
const pony = [
  [0, 1086, -63, 17, 17],
  [0, 1112, -105, 24, 23],
  [0, 1106, -143, 29, 26],
  [0, 1079, -156, 29, 28],
  [0, 1052, -156, 28, 27],
  [0, 1024, -149, 26, 25],
  [0, 996, -142, 25, 24],
  [0, 968, -142, 25, 24],
  [0, 940, -149, 23, 21],
  [0, 912, -160, 20, 18],
  [0, 885, -167, 13, 12],
  [0, 860, -155, .47, .47],
]
function tail({ bone, mesh }, side, color, tie) {
  const single = side === 'C', lock = single ? pony : twin
  const s = side === 'R' ? -1 : 1
  const tag = '.' + side,
    id = (i) => 'Tail' + i + tag
  // Pivot the centre lock and its tie around the crown in a high catch.
  for (let j = 0; j < lock.length; j++) {
    const point = single && j === 0 ? [0, 1037, 0] : xyz(V(lock[j]), s)
    bone(id(j), j ? id(j - 1) : 'Head', point)
  }
  if (!mesh) return
  const frames = new Map()
  const at = (t) => {
    if (frames.has(t)) return frames.get(t)
    const p = curve(lock, t),
      tangent = V(curve(lock, t + 0.01))
        .sub(V(curve(lock, t - 0.01)))
        .normalize()
    const axis = single ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1).cross(tangent).normalize()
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
      const inward = single ? 1 : 1 - 0.255 * Math.exp(-(((t - 1.3) / 0.66) ** 2)) * max(0, -cos(a))
      return xyz(
        p
          .clone()
          .addScaledVector(axis, w * cos(a) * inward)
          .addScaledVector(normal, d * sin(a)),
        s,
      )
    },
    color,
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
    tie,
    single ? id(0) : 'Head',
    s < 0,
  )
}
export function simpleHead(api) {
  const { hair = 'twins', hairColor = blue, accentColor = gold, skinColor = skin } = api.look ?? {}
  face(api, skinColor)
  if (api.mesh) {
    cap(api.mesh, hair, hairColor)
    if (hair === 'bun') ball(api.mesh, 'Hair.Bun', [0, 1121, -73], [49, 45, 46], hairColor, 28, 16)
  }
  if (hair === 'pony') tail(api, 'C', hairColor, accentColor)
  if (hair === 'twins') for (const side of ['L', 'R']) tail(api, side, hairColor, accentColor)
}
