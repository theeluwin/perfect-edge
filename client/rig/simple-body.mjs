import { Color, Quaternion, Vector3 } from 'three'
import { body } from './body.mjs'
import { gold, skin } from './simple-palette.mjs'

const white = '#fffcf5',
  fold = '#e4ecf4',
  seam = '#c5d3e3'
const boot = '#161a31',
  sole = '#111325',
  steel = '#e3f2fc'
const ink = '#202846',
  belt = '#151b33'

// A closed body panel falls straight to the waist and gathers above the belt.
const shirtRows = [
  [909, 0, 0, 44, 32],
  [904, 0, 0, 64, 36],
  [900, 0, 0, 75, 40],
  [893, 0, 0, 81, 43],
  [882, 0, 0, 86, 46],
  [868, 0, 0, 88, 49],
  [853, 0, 1, 85, 51],
  [842, 0, 1, 82, 53],
  [834, 0, 1, 80, 54],
  [817, 0, 1, 79, 55],
  [792, 0, 1, 77, 54],
  [758, 0, 1, 74, 52],
  [730, 0, 1, 74, 52],
  [717, 0, 1, 75, 51],
  [709, 0, 1, 74, 50],
  [703, 0, 1, 70, 48],
  [698, 0, 1, 65, 43],
  [689, 0, 1, 63, 42],
]
// Build the two halves of each limb in their own local frames.
// A round end continues across the hinge into the neighbouring part, so
// turning the rig never blends two opposing rotations on one vertex.
// The end radii are slightly staggered to avoid coincident surfaces.
const axis = new Vector3(0, -1, 0)
function link(mesh, a, b, start, finish, bone, color, n = 20, hem = false) {
  const origin = new Vector3(...a),
    tangent = new Vector3(...b).sub(origin)
  const length = tangent.length()
  const frame = new Quaternion().setFromUnitVectors(axis, tangent.normalize())
  const rows = []
  const ring = (y, r) => rows.push([y, 0, 0, r, r])
  const round = (y, r, dir) => {
    for (let i = 1; i <= 5; i++) {
      const ang = ((dir > 0 ? 6 - i : i) * Math.PI) / 10
      ring(y + dir * r * Math.sin(ang), Math.max(0.5, r * Math.cos(ang)))
    }
  }
  round(0, start, 1)
  ring(0, start)
  ring(-length * 0.32, start * 0.68 + finish * 0.32)
  ring(-length * 0.72, start * 0.28 + finish * 0.72)
  ring(-length, finish)
  if (hem) {
    ring(-length - 1, finish - 0.5)
    ring(-length - 1.4, finish - 7)
  } else round(-length, finish, -1)
  mesh.loft(rows, n, bone, color, (p) => new Vector3(...p).applyQuaternion(frame).add(origin).toArray())
}
function sleeve({ part, s, side, shoulder, upper, fore, bind, lerp }) {
  const sleeve = part('Shirt • tailored sleeve' + side, s)
  const pivot = bind.UpperArm,
    elbow = bind.Forearm
  link(sleeve, [38, 880.5, 0], pivot, 28.1, 27.9, shoulder, white, 16)
  link(sleeve, pivot, elbow, 27.1, 25.7, upper, white, 18)
  link(sleeve, elbow, lerp(elbow, bind.Hand, 0.19), 25, 24.8, fore, white, 18, true)
  sleeve.done()
}
// Forearm and palm share one surface. Overlap the cuff inside so it remains closed
// when the elbow is bent towards the chest.
const bare = [
  [745, 111, -10, 18, 18.8, 4],
  [729, 115, -9, 19.3, 20.2, 4],
  [710, 119.5, -7.6, 19.4, 20.5, 4],
  [696, 122.8, -6.5, 19, 20, 4],
  [667, 129.7, -4.3, 16.8, 18, 3.6],
  [642, 136, -3, 14.4, 15.9, 3.2],
  [626, 139.8, -1.8, 12.7, 14.6, 3],
]
function dressFront({ part, shirtWeight, neckWeight, blend, smooth }) {
  const g = part('Shirt • collar stand')
  const collar = ([x, y, z]) => blend(shirtWeight([x, y, z]), neckWeight([x, y, z]), smooth(909, 920, y))
  g.loft(
    [
      [920, 0, 0, 20, 20],
      [924, 0, 0, 27, 28],
      [923, 0, 0, 29, 29],
      [914, 0, 0, 34, 31],
      [909, 0, 0, 44, 32],
    ],
    48,
    collar,
    fold,
    null,
    0,
  )
  g.done()
  // A short point collar. The V opens at centre front. The tips lie
  // close to the placket and on top of the sloping shirt front.
  for (const sign of [1, -1]) {
    const leaf = part('Shirt • folded collar' + (sign > 0 ? '.L' : '.R'), sign)
    leaf.loft(
      [
        [923, 17, 20, 7.5, 2.7],
        [920, 19, 21.5, 14.5, 3.5],
        [913, 19.5, 27.5, 13.2, 3.5],
        [907, 19.5, 34.5, 12, 3.3],
        [900, 19, 39.7, 9.6, 3.2],
        [893, 18, 42.9, 5, 3.1],
        [887, 17, 45.7, 0.65, 1.9],
      ],
      16,
      ([x, y, z]) => collar([x * sign, y, z]),
      (_, t) => (Math.cos(t) < -0.01 ? '#d3dfe8' : '#edf1f5'),
      ([x, y, z], t, row) => [x, y, z - 0.22 * (x - row[1])],
    )
    leaf.done()
  }
  const placket = part('Shirt • placket')
  const front = shirtRows.map(([y, _, z, w, d]) => [y, 0, d + z, 6, 1.65]).slice(0, -1)
  placket.loft(front, 8, shirtWeight, '#ebf0f5')
  for (const i of [2, 5, 9, 11, 13]) {
    const [y, _, z] = front[i]
    placket.orb([0, y, z + 1.7], 3.35, 3.35, 1.65, shirtWeight, '#8296b0', 8, 4)
  }
  placket.done()
}
function finishSleeve({ part, fore, side, s }) {
  // Two folded layers, both carried by the radius, with an explicit return
  // to the skin at the lower opening. Tilt is normal to the forearm.
  const band = part('Shirt • rolled cuff' + side, s)
  const rows = [
    [744, 111.2, -10, 22.8, 23.9, 5],
    [743, 111.5, -10, 26.8, 27.5, 5.8],
    [738, 112.6, -9.6, 27.2, 27.9, 6],
    [735, 113.4, -9.3, 26.5, 27.2, 6],
    [734, 113.6, -9.3, 28, 28.6, 6],
    [731, 114.3, -9, 28.6, 29.3, 6.1],
    [714, 118.4, -7.8, 27.3, 28.2, 6],
    [712, 119, -7.8, 26.5, 27.5, 5.9],
    [712, 119, -7.8, 18, 19, 4.3],
    [716, 118, -8.2, 17, 17, 4.1],
  ]
  band.loft(
    rows,
    20,
    fore,
    (_, t, r, j) => (j === 3 || j >= 8 ? seam : j === 0 || j === 4 ? white : fold),
    null,
    0,
  )
  band.done()
  if (s === -1) {
    // A single rounded strip sits on the forearm side of the wrist hinge.
    // Profile rows specify half-width fraction, rim depth and light level.
    const bracelet = part('Shirt • bracelet' + side, s)
    const metal = new Color(gold)
    const profile = [
      [1, 0, .58], [1, .48, .91], [.93, .84, 1.16], [.76, .98, 1.06],
      [.51, 1, 1], [0, 1, 1], [-.53, 1, 1], [-.8, .98, .98],
      [-.96, .79, .84], [-1, .43, .74], [-1, 0, .57],
    ]
    const rings = profile.map(([offset, depth]) => {
      const dy = 5.5 * offset, r = 12.3 + .105 * dy + 3.9 * depth
      return [628 + dy, 139.35 - .24 * dy, -1.95 - .074 * dy, r, r + 1.8, .231 * r]
    })
    const shade = (_, angle, row, i) => metal.clone().multiplyScalar(profile[i][2] * (.93 + .07 * Math.cos(angle)))
    bracelet.loft(rings, 32, fore, shade, null, 0)
    bracelet.done()
  }
}
function legs({ part, trouser, trunk, sides, tag, dye, smooth, bind, lerp }) {
  // A rounded pelvic shell stays with the waist. Each thigh starts well
  // inside it, with a complete proximal cap covering its own socket.
  const yoke = [
    [691, 0, 1, 69.4, 46],
    [681, 0, 1, 72.5, 47.5],
    [661, 0, 0, 78, 49],
    [646, 0, -1, 82.7, 50],
    [632, 0, -1, 85.8, 50],
    [618, 0, -1, 86, 49],
    [604, 0, -1, 81.8, 46.5],
    [595, 0, -1, 74, 40.8],
    [589, 0, -1, 63, 31],
    [585, 0, -1, 48, 20],
    [583, 0, -1, 30, 7],
  ]
  trouser.loft(
    yoke,
    32,
    ([, y]) => trunk(y),
    ink,
    ([, y], a, row) => {
      const exponent = 1 - 0.16 * smooth(681, 627, y)
      const power = (t) => Math.sign(t) * Math.abs(t) ** exponent
      return [row[3] * power(Math.sin(a)), y, row[2] + row[4] * power(Math.cos(a))]
    },
  )
  for (const s of sides) {
    const side = tag(s),
      g = part('Trousers • leg' + side, s)
    const hip = bind.Thigh,
      knee = bind.Shin,
      hem = lerp(knee, bind.Foot, 0.922)
    const color = ([, y]) => (s > 0 ? dye(ink, '#263151', smooth(617, 422, y)) : ink)
    link(g, hip, knee, 42.6, 35.2, 'Thigh' + side, color, 22)
    link(g, knee, hem, 34.5, 32.5, 'Shin' + side, color, 22, true)
    g.done()
  }
}
function buckle({ trouser, trunk }) {
  trouser.loft(
    [
      [699, 0, 49, 9, 2],
      [698, 0, 49, 10, 2.4],
      [688, 0, 49, 10, 2.3],
      [687, 0, 49, 9, 2],
    ],
    8,
    ([, y]) => trunk(y),
    '#78849b',
  )
  trouser.loft(
    [
      [696, 0, 51, 7, 1.5],
      [690, 0, 51, 7, 1.5],
    ],
    8,
    ([, y]) => trunk(y),
    belt,
  )
}
function laces({ b, loc, wt, s, surface, rows }) {
  // Only the left boot carries the band.
  if (s === 1) {
    const band = rows[4]
    const path = Array.from({ length: 23 }, (_, i) => {
      const angle = (2 * Math.PI * i) / 22
      const [x, y, z] = surface(band, angle)
      return [x * 1.038, y - 2.6 + 2 * Math.cos(angle), z * 1.04]
    })
    b.tube(path.map(loc), 3.9, (_, i) => wt(path[i]), gold, 6)
  }
  for (const j of s === 1 ? [6, 8] : [4, 6, 8]) {
    const path = [-0.61, -0.31, 0, 0.31, 0.61].map((t) => {
      const p = surface(rows[j], t)
      p[2] += 1.1
      p[1] += j === 8 ? 1.5 : 0.6
      return p
    })
    b.tube(path.map(loc), j === 4 ? 3.5 : 2.2, (_, i) => wt(path[i]), '#48516d', 5)
  }
}
const oxford = {
  skin,
  white,
  boot,
  steel,
  belt,
  sole,
  shirtRows,
  sleeve,
  bare,
  legs,
  dressFront,
  finishSleeve,
  buckle,
  laces,
}
export function simpleBody(api) {
  body(api, oxford)
}
