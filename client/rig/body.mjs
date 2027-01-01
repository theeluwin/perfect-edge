/** Theeluwin • tailored body, articulated in the front-view model-sheet frame.
 * Dimensions expressed in pixels above the ice. +X = avatar left, +Z = forward.
 * Each surface is generated directly on its final rig.  No external assets. */
import { Vector3, ShapeUtils, Vector2 } from 'three'
const { sin, cos, PI, abs, max, min, exp, pow } = Math
const TAU = PI * 2,
  sat = (x) => max(0, min(x, 1)),
  mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => {
  let u = sat((x - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const v = (p) => new Vector3(...p),
  lerp = (a, b, t) => a.map((x, i) => mix(x, b[i], t))
function blend(a, b, t) {
  if (typeof a === 'string') a = { [a]: 1 }
  if (typeof b === 'string') b = { [b]: 1 }
  const c = {}
  for (const k in a) c[k] = a[k] * (1 - t)
  for (const k in b) c[k] = (c[k] || 0) + b[k] * t
  const q = Object.entries(c)
    .filter(([, w]) => w > 1e-6)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
  const sum = q.reduce((s, [, w]) => s + w, 0)
  return Object.fromEntries(q.map(([k, w]) => [k, w / sum]))
}
function trunk(y) {
  if (y < 737) return blend('Hips', 'Spine', smooth(650, 742, y))
  if (y < 820) return blend('Spine', 'Chest', smooth(740, 820, y))
  return blend('Chest', 'UpperChest', smooth(817, 877, y))
}

const digits = [
  [
    'Thumb',
    6.9,
    [
      [144, 587, 9],
      [136, 574, 15],
      [134, 557, 18],
      [133, 546, 19],
    ],
  ],
  [
    'Index',
    5.55,
    [
      [153, 561, 15],
      [155, 541, 14],
      [152, 527, 15],
      [148, 517, 15],
    ],
  ],
  [
    'Middle',
    5.4,
    [
      [156, 559, 5],
      [158, 537, 4.5],
      [154, 521, 5],
      [149, 511, 6],
    ],
  ],
  [
    'Ring',
    5.15,
    [
      [156, 557, -5],
      [158, 537, -5.5],
      [154, 525, -6],
      [149, 516, -5],
    ],
  ],
  [
    'Little',
    4.45,
    [
      [154, 555, -14],
      [155, 541, -15],
      [151, 531, -16],
      [147, 525, -16],
    ],
  ],
]

const sides = [1, -1]
const tag = (s) => (s === 1 ? '.L' : '.R')
function buildRig(bone) {
  const spine = ['Root', 'Hips', 'Spine', 'Chest', 'UpperChest', 'Neck']
  ;[627, 705, 780, 855, 920].forEach((y, i) => bone(spine[i + 1], spine[i], [0, y, 0]))
  const bind = {}
  for (const s of sides) {
    const side = tag(s),
      joint = (n, p, x, y, z) => {
        // Store the shared positive-X pattern in modelling units, independent
        // of the actual export scale. part() reflects it for the right side.
        if (s === 1) bind[n] = [x, y, z]
        bone(n + side, p, [s * x, y, z])
      }
    joint('Shoulder', 'UpperChest', 24, 901, 0)
    joint('UpperArm', 'Shoulder' + side, 88, 875, 0)
    joint('Forearm', 'UpperArm' + side, 107, 761, -11)
    joint('Hand', 'Forearm' + side, 146, 600, 0)
    joint('Thigh', 'Hips', 46, 625, 0)
    joint('Shin', 'Thigh' + side, 53, 366, 8)
    joint('Foot', 'Shin' + side, 67, 72, 0)
    joint('Toe', 'Foot' + side, 76, 27, 52)
  }

  for (const s of sides) {
    const side = tag(s)
    for (const [name, , path] of digits) {
      for (let i = 0; i < 3; i++) {
        const [x, y, z] = path[i]
        const parent = i ? name + i : 'Hand'
        bone(name + (i + 1) + side, parent + side, [s * x, y, z])
      }
    }
  }
  return bind
}

export function body({ bone, mesh }, cut) {
  const bind = buildRig(bone)
  if (!mesh) return
  const { skin, white, boot, steel } = cut
  // Surface tools. Reuse the same vertices across consecutive rings.
  function part(name, dir = 1) {
    const pos = [],
      faces = [],
      weights = [],
      colors = []
    const vert = (p, w, c) => {
      pos.push([dir * p[0], p[1], p[2]])
      weights.push(w)
      colors.push(c)
      return pos.length - 1
    }
    const tri = (a, b, c) => {
      if (a !== b && a !== c && b !== c) faces.push(dir > 0 ? [a, b, c] : [a, c, b])
    }
    function join(a, b, flip = false) {
      if (flip) [a, b] = [b, a]
      for (let i = 0; i < a.length; i++) {
        let j = (i + 1) % a.length
        tri(a[i], b[i], b[j])
        tri(a[i], b[j], a[j])
      }
    }
    function cap(a, top) {
      let r = top ? a : a.slice().reverse()
      for (let i = 1; i < r.length - 1; i++) tri(r[0], r[i], r[i + 1])
    }
    // descending sections [height,x,z,half width,half depth,side tilt,front tilt]
    function loft(rows, n, w, c, shape = null, ends = 3) {
      let r
      rows.forEach((row, j) => {
        let [y, x, z, a, b, t = 0, u = 0] = row,
          last = r
        r = Array.from({ length: n }, (_, i) => {
          const ph = (i * TAU) / n,
            h = sin(ph),
            d = cos(ph)
          let p = [x + a * h, y + t * h + u * d, z + b * d]
          if (shape) p = shape(p, ph, row, j)
          return vert(
            p,
            typeof w === 'function' ? w(p, ph, row, j) : w,
            typeof c === 'function' ? c(p, ph, row, j) : c,
          )
        })
        if (last) join(last, r)
        else if (ends & 1) cap(r, true)
      })
      if (ends & 2) cap(r, false)
    }
    // Parallel-transported section frames, used for stitching, laces and fingers.
    function tube(path, radius, w, c, n = 7) {
      let last, axis
      path.forEach((p, i) => {
        const d = v(path[min(i + 1, path.length - 1)])
          .sub(v(path[max(0, i - 1)]))
          .normalize()
        if (!axis) axis = abs(d.x) < 0.87 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1)
        axis.addScaledVector(d, -d.dot(axis)).normalize()
        const b = d.clone().cross(axis),
          rad = Array.isArray(radius) ? radius[i] : radius
        const r = Array.from({ length: n }, (_, k) => {
          const ph = (TAU * k) / n
          const q = v(p)
            .addScaledVector(axis, rad * cos(ph))
            .addScaledVector(b, rad * sin(ph))
            .toArray()
          return vert(q, typeof w === 'function' ? w(q, i) : w, typeof c === 'function' ? c(q, i) : c)
        })
        if (last) join(last, r, true)
        else cap(r, false)
        last = r
      })
      cap(last, true)
    }
    function orb([x, y, z], a, b, d, w, c, n = 10, k = 6) {
      const rows = Array.from({ length: k + 1 }, (_, i) => {
        let p = 0.04 + ((PI - 0.08) * i) / k
        return [y + b * cos(p), x, z, a * sin(p), d * sin(p)]
      })
      loft(rows, n, w, c)
    }
    function done() {
      mesh(name, pos, faces, weights, '#ffffff', colors)
    }
    return { vert, tri, join, cap, loft, tube, orb, done }
  }
  function dye(a, b, t) {
    return (
      '#' +
      [1, 3, 5]
        .map((i) =>
          Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), sat(t)))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
    )
  }
  const neckWeight = ([, y]) =>
    blend(blend('UpperChest', 'Neck', smooth(894, 936, y)), 'Head', smooth(941, 971, y))
  {
    const g = part('Neckline')
    g.loft(
      [
        [979, 0, -3, 20, 19],
        [967, 0, -2, 23, 22],
        [947, 0, -2, 23, 23],
        [932, 0, 0, 23, 24],
        [922, 0, 0, 23.4, 23],
        [912, 0, 1, 24, 24],
        [895, 0, 2, 25, 26],
      ],

      16,
      neckWeight,
      skin,
    )
    g.done()
  }

  const shirt = part(cut.shirtName ?? 'Shirt • oxford')
  function shirtWeight([x, y]) {
    const arm = tag(Math.sign(x)),
      t = smooth(28, 76, abs(x)) * smooth(794, 860, y)
    return blend(trunk(y), 'Shoulder' + arm, t)
  }
  if (cut.shirtPanel) cut.shirtPanel(shirt, shirtWeight)
  else shirt.loft(cut.shirtRows, 48, shirtWeight, white, null, 2)
  cut.dressFront?.({ part, shirtWeight, neckWeight, blend, smooth, bind })
  for (const s of sides) {
    const side = tag(s),
      shoulder = 'Shoulder' + side,
      upper = 'UpperArm' + side,
      fore = 'Forearm' + side,
      hand = 'Hand' + side

    const armW = ([x, y]) => blend(fore, hand, smooth(619, 582, y - 0.22 * (abs(x) - 146)))
    const h = part('Arm & fingers' + side, s)
    cut.sleeve({ part, s, side, shoulder, upper, fore, bind, lerp })
    cut.finishSleeve({ part, fore, side, s })
    const arms = [
      ...cut.bare,
      [619, 141, -1.5, 12, 14, 2],
      [611, 143, -1, 11.6, 13, 2],
      [601, 146, 0, 11.2, 13.3, 2],
      [594, 148, 1, 12.1, 15, 2],
      [586, 150, 1, 13, 18.2, 2],
      [576, 152, 1, 12.6, 20, 2],
      [568, 153, 1, 11, 20, 2],
      [558, 154, 0, 9, 19, 2, 3],
      [552, 154, 0, 6, 18, 2, 3],
    ]

    h.loft(arms, 16, armW, skin)
    for (const [f, r, p] of digits) {
      const joints = [1, 2, 3].map((i) => f + i + side)
      const path = [
        lerp(p[0], p[1], -0.39),
        p[0],
        lerp(p[0], p[1], 0.36),
        lerp(p[0], p[1], 0.77),
        p[1],
        lerp(p[1], p[2], 0.35),
        lerp(p[1], p[2], 0.74),
        p[2],
        lerp(p[2], p[3], 0.35),
        lerp(p[2], p[3], 0.73),
        lerp(p[2], p[3], 0.93),
        p[3],
      ]
      const radii = [1, 1, 0.9, 0.86, 0.88, 0.79, 0.77, 0.8, 0.74, 0.69, 0.47, 0.15].map((k) => k * r)
      const wt = [
        hand,
        blend(hand, joints[0], 0.5),
        joints[0],
        joints[0],
        blend(joints[0], joints[1], 0.5),
        joints[1],
        joints[1],
        blend(joints[1], joints[2], 0.5),
        joints[2],
        joints[2],
        joints[2],
        joints[2],
      ]

      h.tube(path, radii, (_, i) => wt[i], skin, 8)
    }
    h.done()
  }
  shirt.done()
  const trouser = part('Trousers')
  cut.legs({ part, trouser, trunk, sides, tag, dye, smooth, bind, lerp })
  // Stretch waistband follows the same section as the lower edge of the top.
  trouser.loft(
    [
      [700, 0, 1, 62, 40],
      [700, 0, 1, 68.5, 45.5],
      [698, 0, 1, 69, 46],
      [688, 0, 1, 70.8, 47.8],
      [687, 0, 1, 71, 48],
      [686, 0, 1, 71.2, 48.1],
      [684, 0, 1, 69, 45],
    ],

    28,
    ([, y]) => trunk(y),
    cut.belt,
    null,
    0,
  )

  cut.buckle({ trouser, trunk })
  trouser.done()
  // Figure boots in their own toe-out coordinates. Continuous vamp, sewn
  // quarters, eyelets, crossed laces, raised heel and scalloped steel runner.
  for (const s of sides) {
    const side = tag(s),
      foot = 'Foot' + side,
      toe = 'Toe' + side
    const az = 0.177,
      ca = cos(az),
      sa = sin(az)
    const loc = ([x, y, z]) => [67 + x * ca + z * sa, y, z * ca - x * sa]
    const wt = ([x, y, z]) =>
      blend('Shin' + side, blend(foot, toe, smooth(40, 82, z) * 0.84), smooth(120, 42, y))
    const b = part('Skate' + side, s),
      blade = part('Steel blade' + side, s)
    const arch = (z) => 19.6 * smooth(48, -4, z) + 2.3 * smooth(73, 94, z)
    const rows = [
      // Allow the tilted shin to enter the boot without breaking through its inner rim.
      [127, 0, 23, 24, 0],
      [118, 0, 21, 26, 0],
      [108, 0, 22.5, 28, 0],
      [98, 0, 23, 30, 0],
      [87, -1, 22.6, 31, 0],
      [79, -1, 23, 33, 0],
      [71, 1, 24, 36, 0],
      [65, 5, 25, 41, 0.1],
      [59, 9, 25, 45, 0.21],
      [54, 14, 25, 50, 0.37],
      [51, 19, 25, 55, 0.42],
      [49, 22, 25, 58, 0.48],
      [47, 24, 25.1, 60, 0.52],
      [44, 26.5, 25.5, 62.5, 0.58],
      [40, 28, 26, 64, 0.66],
      [36, 29, 26.5, 65, 0.72],
      [31, 29, 26.1, 65, 0.79],
      [27, 28, 25.8, 64.8, 0.95],
      [25, 28, 25.3, 64, 1],
    ]
    const surface = (row, t) => {
      let [y, z, w, d, h] = row
      const angularity = 1 - 0.33 * smooth(85, 40, y),
        shape = (t) => Math.sign(t) * pow(abs(t), angularity)
      z += shape(cos(t)) * d
      const x = shape(sin(t)) * w * (1 - 0.055 * exp(-(((z - 6) / 19) ** 2)) + 0.065 * smooth(10, 43, z))
      return [x, y + h * arch(z), z]
    }

    const samples = 18
    function shell(levels, colour) {
      let last
      for (let j = 0; j < levels.length; j++) {
        const row = levels[j]
        const r = Array.from({ length: samples }, (_, i) => {
          const t = (i * TAU) / samples,
            local = surface(row, t)

          return b.vert(loc(local), wt(local), colour)
        })
        if (last) b.join(last, r)
        else b.cap(r, true)
        last = r
      }
      b.cap(last, false)
    }

    shell(
      rows.filter((_, i) => ![1, 2, 4, 7, 11, 13, 16].includes(i)),
      boot,
    )
    shell(
      [
        [26, 28, 25, 65, 1],
        [25.6, 28, 26.7, 65, 1],
        [24.3, 28, 27, 65.5, 1],
        [22, 28, 26.8, 65.2, 1],
        [19.8, 28, 26.7, 65, 1],
        [19, 28, 25.4, 64, 1],
      ],

      cut.sole,
    )
    b.loft(
      [
        [41, 0, -16, 20, 18.4],
        [37, 0, -16, 20.2, 18.6],
        [23, 0, -16, 19.5, 17.5],
        [20, 0, -16, 19, 17.3],
        [19, 0, -16, 18.7, 17],
      ],

      12,
      foot,
      cut.sole,
      ([x, y, z]) =>
        loc([
          Math.sign(x) * pow(abs(x / 22), 0.77) * 22,
          y,
          -16 + Math.sign(z + 16) * pow(abs((z + 16) / 20), 0.77) * 20,
        ]),
    )
    cut.laces({ b, loc, wt, s, surface, rows })
    b.done()
    // planar steel profiles extruded across the tangent to the runner
    function steelPart(points, r, c) {
      const tris = ShapeUtils.triangulateShape(
        points.map(([z, y]) => new Vector2(z, y)),
        [],
      )
      const rings = [1, -1].map((m) =>
        points.map(([z, y]) => blade.vert(loc([m * r, y, z]), wt([0, y, z]), c)),
      )
      for (const [a, b, c] of tris) {
        blade.tri(rings[0][a], rings[0][c], rings[0][b])
        blade.tri(rings[1][a], rings[1][b], rings[1][c])
      }
      const area = ShapeUtils.area(points.map(([z, y]) => new Vector2(z, y)))
      blade.join(...rings, area > 0)
    }
    steelPart(
      [
        // A broad top bevel keeps the reflection readable on small
        // viewports. All rocker and pick contact points stay unchanged.
        [-46, 7.8],
        [-21, 7.5],
        [30, 7.8],
        [54, 8.1],
        [65, 9],
        [75, 10.7],
        [82, 14.6],
        [85, 18],
        [91, 18],
        [94, 15],
        [90.5, 14],
        [95, 12],
        [89.9, 10.7],
        [94, 8],
        [88.2, 8.4],
        [90.4, 5.6],
        [85.2, 7.2],
        [85.4, 3.5],
        [80, 6.1],
        [76, 4],
        [67, 2],
        [54, 0.55],
        [36, 0.16],
        [13, 0],
        [-18, 0.35],
        [-44, 1],
        [-46, 2],
      ],
      1.7,
      steel,
    )
    for (const [z, h] of [
      [-17, 19],
      [38, 20],
      [75, 19],
    ]) {
      steelPart(
        [
          [z - 7, 5],
          [z - 4, 8],
          [z - 3.5, h - 3],
          [z - 6, h - 1],
          [z + 6, h - 1],
          [z + 3.5, h - 3],
          [z + 4, 8],
          [z + 7, 5],
        ],
        2.3,
        '#bcbfd0',
      )
      const width = z < 0 ? 12 : 10
      steelPart(
        [
          [z - width, h - 1.7],
          [z - width, h + 1.5],
          [z + width, h + 1.5],
          [z + width, h - 1.7],
        ],
        10.5,
        '#c4c5d6',
      )
    }
    blade.done()
  }
}
