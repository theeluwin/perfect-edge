import { Color, Quaternion, Vector3 } from 'three'
import { body } from './body.mjs'
import { chestEmblem } from './emblems.mjs'
import { halter, royal } from './gala-costumes.mjs'
import { gold, skin } from './simple-palette.mjs'
import { makeSkirt } from './skirt.mjs'

const white = '#fffcf5',
  fold = '#e4ecf4',
  seam = '#c5d3e3'
const boot = '#161a31',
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
  const shape = (p) => new Vector3(...p).applyQuaternion(frame).add(origin).toArray()
  mesh.loft(rows, n, bone, color, shape)
  return { length, shape }
}
function sleeve({ part, s, side, shoulder, upper, fore, bind, lerp }) {
  const { white } = this
  const pivot = bind.UpperArm,
    elbow = bind.Forearm
  const sleeve = part('Shirt • tailored sleeve' + side, s)
  link(sleeve, [38, 880.5, 0], pivot, 28.1, 27.9, shoulder, white, 16)
  const slim = this.skating
  const cuff = lerp(elbow, bind.Hand, slim ? 0.73 : 0.19)
  link(sleeve, pivot, elbow, 27.1, slim ? 22.6 : 25.7, upper, white, 18)
  const frame = link(sleeve, elbow, cuff, slim ? 22.1 : 25, slim ? 17.3 : 24.8, fore, white, 18, true)
  this.cuff?.(sleeve, fore, frame)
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
  const { fold, leafDark, leafLight, facing, buttons } = this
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
      (_, t) => (Math.cos(t) < -0.01 ? leafDark : leafLight),
      ([x, y, z], t, row) => [x, y, z - 0.22 * (x - row[1])],
    )
    leaf.done()
  }
  const placket = part('Shirt • placket')
  const front = shirtRows.map(([y, _, z, w, d]) => [y, 0, d + z, 6, 1.65]).slice(0, -1)
  placket.loft(front, 8, shirtWeight, facing)
  for (const i of [2, 5, 9, 11, 13]) {
    const [y, _, z] = front[i]
    placket.orb([0, y, z + 1.7], 3.35, 3.35, 1.65, shirtWeight, buttons, 8, 4)
  }
  placket.done()
}
function foldedCuff({ part, fore, side, s }, { seam, white, fold }) {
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
}
// Shared rounded rim and baked lighting for the two metal bands.
function metalBand(mesh, bone, accent, ring, shape = null) {
  const metal = new Color(accent)
  const profile = [
    [1, 0, .58], [1, .48, .91], [.93, .84, 1.16], [.76, .98, 1.06],
    [.51, 1, 1], [0, 1, 1], [-.53, 1, 1], [-.8, .98, .98],
    [-.96, .79, .84], [-1, .43, .74], [-1, 0, .57],
  ]
  const rings = profile.map(([offset, depth]) => ring(offset, depth))
  const shade = (_, angle, row, i) => metal.clone().multiplyScalar(profile[i][2] * (.93 + .07 * Math.cos(angle)))
  mesh.loft(rings, 32, bone, shade, shape, 0)
}
function finishSleeve(arm) {
  if (!this.skating) foldedCuff(arm, this)
  const { part, fore, side, s } = arm
  if (s === -1 && this.bracelet) {
    const bracelet = part('Shirt • bracelet' + side, s)
    metalBand(bracelet, fore, this.accent, (offset, depth) => {
      const dy = 5.5 * offset, r = 12.3 + .105 * dy + 3.9 * depth
      return [628 + dy, 139.35 - .24 * dy, -1.95 - .074 * dy, r, r + 1.8, .231 * r]
    })
    bracelet.done()
  }
}
function legs({ part, trouser, trunk, sides, tag, dye, smooth, bind, lerp }) {
  const { ink, highlight, fitted } = this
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
      hem = lerp(knee, bind.Foot, fitted ? 0.94 : 0.922)
    const color = ([, y]) => (s > 0 ? dye(ink, highlight, smooth(617, 422, y)) : ink)
    link(g, hip, knee, fitted ? 40.4 : 42.6, fitted ? 29 : 35.2, 'Thigh' + side, color, 22)
    const start = fitted ? 28.4 : 34.5, end = fitted ? 16.5 : 32.5
    const shin = 'Shin' + side
    const { length, shape } = link(g, knee, hem, start, end, shin, color, 22, true)
    if (s === 1 && this.legBand) {
      // Follow the shin's taper and rotation, independently of boot flexion.
      const ring = (height, depth) => {
        const r = end + (start - end) * height / length + depth
        return [height - length, 0, 0, r, r]
      }
      if (fitted) {
        metalBand(g, shin, this.accent, (offset, depth) => ring(51 + 5.5 * offset, 4.4 * depth - .7), shape)
      } else {
        const stripe = [ring(14, -.5), ring(14, .55), ring(5, .55), ring(5, -.5)]
        g.loft(stripe, 22, shin, this.accent, shape, 0)
      }
    }
    g.done()
  }
}
function buckle({ trouser, trunk }) {
  if (this.fitted || this.skating) return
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
    this.belt,
  )
}
function laces({ b, loc, wt, surface, rows }) {
  for (const j of [4, 6, 8]) {
    const path = [-0.61, -0.31, 0, 0.31, 0.61].map((t) => {
      const p = surface(rows[j], t)
      p[2] += 1.1
      p[1] += j === 8 ? 1.5 : 0.6
      return p
    })
    b.tube(path.map(loc), j === 4 ? 3.5 : 2.2, (_, i) => wt(path[i]), this.laceColor, 5)
  }
}

function skatingTop() {
  return {
    shirtName: 'Shirt • skating',
    bare: [[654, 133, -3.6, 15.5, 16.6, 3.4], ...bare.slice(-2)],
    shirtRows: [
      [922, 0, 0, 21, 20],
      [921, 0, 0, 26, 27],
      [916, 0, 0, 28, 28],
      [909, 0, 0, 42, 32],
      [901, 0, 0, 73, 40],
      [890, 0, 0, 82, 44],
      [874, 0, 0, 85, 47],
      [861, 0, 1, 83, 50],
      [858, 0, 1, 82.7, 50.5],
      [849, 0, 1, 82, 52],
      [846, 0, 1, 81.8, 52.5],
      [835, 0, 1, 80, 53],
      [816, 0, 1, 78, 54],
      [789, 0, 1, 74, 52],
      [755, 0, 1, 69, 48],
      [722, 0, 1, 67, 45],
      [699, 0, 1, 66, 44],
      [689, 0, 1, 63, 42],
    ],
    dressFront: chestEmblem,
  }
}

// Match the heel and sole to the boot. In linear RGB, solve for a 2.4:1
// lace contrast by lifting dark colours toward white or dimming light ones.
function bootColours(boot) {
  const base = new Color(boot)
  const luminance = .2126 * base.r + .7152 * base.g + .0722 * base.b
  const sole = base.clone().multiplyScalar(.72)
  const contrast = 2.4
  const laceColor = luminance < .2
    ? base.lerp(new Color('#ffffff'), (contrast - 1) * (luminance + .05) / (1 - luminance))
    : base.multiplyScalar(((luminance + .05) / contrast - .05) / luminance)
  return { boot, sole, laceColor }
}

// Preserve the original Oxford palette exactly. Derive the corresponding
// shadows and highlights for the other fabrics in linear colour space.
function tint(hex, amount, tone = '#ffffff') {
  return '#' + new Color(hex).lerp(new Color(tone), amount).getHexString()
}

function oxford(color) {
  if (color === white) {
    return { fold, seam, leafDark: '#d3dfe8', leafLight: '#edf1f5', facing: '#ebf0f5', buttons: '#8296b0' }
  }
  const shade = (amount) => tint(color, amount, '#121934')
  return {
    fold: shade(.18), seam: shade(.45),
    leafDark: shade(.4), leafLight: tint(color, .1),
    facing: shade(.16), buttons: tint(color, .35),
  }
}

export function simpleBody(api) {
  const look = api.look ?? {}
  const color = look.topColor ?? white, pants = look.bottomColor ?? ink, boots = look.bootColor ?? boot
  const accent = look.accentColor ?? gold, skirt = look.skirtColor ?? pants
  const skating = ['skating', 'sleeveless', 'royal'].includes(look.top), layered = look.bottom === 'skirt'
  const top = skating ? skatingTop() : oxford(color)
  if (look.top === 'sleeveless') Object.assign(top, halter(top.shirtRows, bare, link))
  if (look.top === 'royal') Object.assign(top, royal(top.shirtRows, color, accent))
  const waist = layered ? skirt : pants
  body(api, {
    skin: look.skinColor ?? skin,
    white: color, skating, emblem: look.emblem ?? 'star',
    shirtRows, sleeve, bare, dressFront, finishSleeve,
    ...top,
    ...bootColours(boots), steel, laces,
    ink: pants, fitted: layered || look.bottom === 'leggings', legs, buckle,
    highlight: pants === ink ? '#263151' : tint(pants, .055, '#9da6c1'),
    belt: waist === ink ? belt : tint(waist, .32, '#10162b'),
    accent, bracelet: look.bracelet !== false, legBand: look.legBand !== false,
  })
  if (api.mesh && layered) makeSkirt(api.mesh, skirt, accent)
}
