import { Color } from 'three'
import { chestEmblem } from './emblems.mjs'

const { PI, sin, cos, asin } = Math
const mix = (a, b, t) => a + (b - a) * t
const tint = (a, b, t) => new Color(a).lerp(new Color(b), t)

// Keep a tone-on-tone badge readable. Change only the backing fabric so
// the badge and accessories still use the player's exact accent colour.
function lining(base, accent) {
  const cloth = new Color(base), trim = new Color(accent)
  const delta = Math.max(...['r', 'g', 'b'].map(k => Math.abs(cloth[k] - trim[k])))
  if (delta >= .2) return cloth
  const dark = Math.max(trim.r, trim.g, trim.b) < .2
  return tint(cloth, dark ? '#c9d8ff' : '#161637', (dark ? .17 : .5) * (1 - delta / .2))
}

// All decoration is sampled from the same sections as the bodice. Its
// vertices follow the same weights even through a backbend or a shoulder lift.
function surface(rows, angle, y, lift = 0) {
  const i = rows.findIndex(row => row[0] <= y)
  const a = rows[Math.max(0, i - 1)], b = rows[i]
  const t = a === b ? 0 : (a[0] - y) / (a[0] - b[0])
  return [(mix(a[3], b[3], t) + lift) * sin(angle), y,
    mix(a[2], b[2], t) + (mix(a[4], b[4], t) + lift) * cos(angle)]
}

// The two borders of each stripe share the dye, never the next stripe's
// vertices. Positions and weights still coincide across the colour changes.
function stripes(mesh, profile, sections, weight, sample) {
  for (let i = 0; i < profile.length - 1; i++) {
    const [top, color] = profile[i], [bottom] = profile[i + 1]
    const rows = [[top, 0, 0, 1, 1], [bottom, 0, 0, 1, 1]]
    mesh.loft(rows, sections, weight, color, (_, a, row) => sample(a, row[0]), 0)
  }
}

// Turn the two outer edges back into the garment.
function band(mesh, rows, weight, profile, height, rise) {
  stripes(mesh, profile, 48, weight, (a, y) =>
    surface(rows, a, y + height(a), y === profile[0][0] || y === profile.at(-1)[0] ? -.8 : rise))
}

function section([y, , z, w, d], a) {
  return [w * sin(a), y, z + d * cos(a)]
}

// An open panel has its own colour up to both seams. Each row runs from
// u = -1 to u = 1 around the local axis.
function panel(mesh, rows, count, weight, color, angle) {
  let last
  rows.forEach((row, j) => {
    const next = Array.from({ length: count + 1 }, (_, i) => {
      const p = section(row, angle(row, 2 * i / count - 1, j))
      return mesh.vert(p, weight(p), color)
    })
    if (last) for (let i = 0; i < count; i++) {
      mesh.tri(last[i], next[i], next[i + 1])
      mesh.tri(last[i], next[i + 1], last[i + 1])
    }
    last = next
  })
}

// No separate ball at the shoulder. The opening in the fabric continues
// directly into the skin, then rounds over the arm pivot. Rigid skinning at
// the tangent ring keeps the socket round through a full overhead extension.
function shoulder({ part, shirtWeight, blend }, rows, angles, s, pivot, skin, accent) {
  const side = s > 0 ? '.L' : '.R', joint = 'Shoulder' + side
  const arm = part('Arm & fingers • shoulder' + side, s)
  const weight = ([x, y, z]) => shirtWeight([s * x, y, z])
  const trim = part('Shirt • binding' + side, s)
  const edge = rows.map((row, i) => section(row, angles[i]))
  const back = rows.map((row, i) => section(row, PI - angles[i]))
  // Let front and back meet at a single tangent below the arm. The opening
  // now curves around the underarm without a horizontal shelf on the chest.
  const arc = start => Array.from({ length: 6 }, (_, j) => section(rows[0], (start - j) * PI / 36))
  const binding = [...edge, ...back.slice(0, -1).reverse()]
  const rim = [...arc(18), ...binding.slice(0, -1), ...arc(24)]
  trim.tube(binding, 2, weight, accent, 6)
  trim.done()
  const [x, y, z] = pivot, radius = 24.2
  let last = rim.map(p => arm.vert(p, weight(p), skin))
  function ring(t, roll) {
    const r = radius * cos(roll)
    const next = rim.map((p, i) => {
      const a = 2 * PI * i / rim.length
      const q = [mix(p[0], x, t) + radius * sin(roll),
        mix(p[1], y + r * cos(a), t), mix(p[2], z + r * sin(a), t)]
      return arm.vert(q, blend(weight(p), joint, t), skin)
    })
    arm.join(last, next, true)
    last = next
  }
  for (const t of [.33, .65, .87, 1]) ring(t, 0)
  for (let i = 1; i <= 7; i++) ring(1, i * PI / 16)
  const pole = arm.vert([x + radius, y, z], joint, skin)
  last.forEach((v, j) => arm.tri(v, last[(j + 1) % last.length], pole))
  arm.done()
}

function gem(mesh, weight, rows, a, y, size, base, light) {
  const center = surface(rows, a, y, 3.2)
  const rim = [surface(rows, a, y + size), surface(rows, a - size / 130, y),
    surface(rows, a, y - size), surface(rows, a + size / 130, y)]
  for (const [i, color] of [base, base, light, light].entries()) {
    const at = p => mesh.vert(p, weight(p), color)
    mesh.tri(at(center), at(rim[i]), at(rim[(i + 1) % rim.length]))
  }
}

function halterFront(api) {
  const { part, shirtWeight } = api
  const { white, accent, shirtRows, yoke, opening } = this
  const rows = [...yoke.slice(0, -1), ...shirtRows]
  for (const s of [1, -1]) shoulder(api, yoke, opening, s, api.bind.UpperArm, this.skin, accent)
  const upper = part('Shirt • halter')
  const inset = this.emblem === 'none' ? white : lining(white, accent)
  // A 120° panel of the 72-sided collar opens into a full half
  // of the 48-sided torso. Each edge stays on its neighbour's vertices.
  for (const side of [0, PI])
    panel(upper, yoke, 24, shirtWeight, inset, (_, u, j) => side + opening[j] * u)
  upper.loft([[924, 0, 0, 21, 21], [925, 0, 0, 27, 27], yoke[0]],
    72, shirtWeight, accent, null, 0)
  upper.done()
  chestEmblem.call({ ...this, shirtRows: rows }, api)

  const sash = part('Shirt • aurora')
  const shadow = tint(white, '#181645', .74), light = tint(accent, '#ffffff', .7)
  const wave = a => 772 - 38 * sin(a) + 8 * sin(2 * a)
  const fabric = [[15, shadow], [12, accent], [0, shadow], [-5, accent], [-11, shadow], [-15]]
  band(sash, rows, shirtWeight, fabric, wave, 1.3)
  for (const face of [0, PI]) {
    for (let i = -3; i <= 3; i++) {
      const a = face + i * .255
      gem(sash, shirtWeight, rows, a, wave(a) + 27, i % 2 ? 5 : 9, accent, light)
    }
  }
  sash.done()
}

export function halter(rows, bare, link) {
  // End the opening just under the arm pivot and carry the fabric farther
  // across the collarbone. The chest and shoulder share this same outline.
  const shirtRows = rows.slice(rows.findIndex(row => row[0] === 846))
  const yoke = [
    [915, 0, 0, 28, 28], [909, 0, 0, 42, 32], [902, 0, 0, 63, 38],
    [893, 0, 0, 74, 43], [882, 0, 0, 81, 46], [870, 0, 0, 83, 48],
    [859, 0, 1, 82.7, 50.5], [851, 0, 1, 82, 52], shirtRows[0],
  ]
  const opening = [PI / 3, ...[32.2, 41, 52.4, 62.4, 71.3, 77.5, 80.8].map((x, i) => asin(x / yoke[i + 1][3])), PI / 2]
  return {
    shirtName: 'Shirt • sleeveless', shirtRows, yoke, opening, emblemCenter: [0, 871],
    dressFront: halterFront,
    sleeve({ part, side, s, bind, upper }) {
      const arm = part('Arm & fingers • upper arm' + side, s)
      link(arm, bind.UpperArm, bind.Forearm, 24, 19.5, upper, this.skin, 24)
      arm.done()
    },
    bare: [
      [779, 102.6, -12.2, 4, 4, 1], [776, 103.4, -12, 11, 11.4, 2.6],
      [771, 104.6, -11.7, 16, 16.5, 3.8], [765, 106, -11.3, 18, 18.9, 4.3],
      [758, 107.7, -10.8, 18.5, 19.3, 4.4], ...bare,
    ],
  }
}

// A double row of braid on the sleeve, in the local frame of the forearm.
function royalCuff(mesh, fore, { length, shape }) {
  const { accent, white } = this
  const dark = tint(white, '#141435', .88)
  const cuff = [[37, dark], [36, accent], [31, dark], [13, accent], [5, dark], [1, dark], [0]]
  stripes(mesh, cuff, 18, fore, (a, height) => {
    const rise = height === 37 || height === 0 ? -.4 : 1.4
    const r = 17.3 + 4.8 * height / length + rise
    return shape([r * sin(a), height - length, r * cos(a)])
  })
}

function jacketFront(api) {
  const { part, shirtWeight } = api
  const { shirtRows: rows, white, accent } = this
  const dark = tint(white, '#141435', .88), light = tint(accent, '#ffffff', .45)
  const mesh = part('Shirt • regalia')
  // Lapels and their piping use the same samples. Leave the chest clear
  // for the player's badge above the three braided fasteners.
  for (const face of [0, PI]) for (const s of [-1, 1]) {
    const path = rows.slice(2, -3).map(([y]) => surface(rows, face + s * lapel(y), y, .6))
    mesh.tube(path, 2.9, shirtWeight, accent, 7)
  }
  for (const [y, width] of [[834, .49], [801, .415], [768, .33]]) {
    const arc = Array.from({ length: 13 }, (_, i) => {
      const u = i / 6 - 1
      return surface(rows, u * width, y + 10 * (u * u - 1), 1.9)
    })
    mesh.tube(arc, 2.15, shirtWeight, accent, 6)
    for (const p of [arc[0], arc.at(-1)]) {
      mesh.orb(p, 5.9, 5.9, 3, shirtWeight, accent, 8, 4)
    }
  }
  // An inverted chevron makes the back easy to recognise during skating.
  for (const [y, width] of [[869, .67], [849, .61]]) {
    const path = Array.from({length: 15}, (_, i) => {
      const u = i / 7 - 1
      return surface(rows, PI + u * width, y - 26 * (1 - Math.abs(u)), 1.4)
    })
    mesh.tube(path, 2.8, shirtWeight, accent, 7)
  }
  gem(mesh, shirtWeight, rows, PI, 873, 16, accent, light)
  const belt = [[735, dark], [732, accent], [723, dark], [713, accent], [703, dark], [700]]
  band(mesh, rows, shirtWeight, belt, () => 0, 1.9)
  mesh.done()
  chestEmblem.call(this, api)
}

// Split each half into a facing and a side, meeting under the gold piping.
const lapel = y => .37 + .49 * Math.min(1, (y - 722) / 163)
function jacketAngle(row, side, u) {
  const w = lapel(row[0])
  return side * PI / 2 + (side % 2 ? PI / 2 - w : w) * u
}

export function royal(rows, white, accent) {
  const dark = tint(white, '#141435', .88)
  const inset = lining(dark, accent)
  return {
    shirtName: 'Shirt • royal',
    shirtRows: [[932, 0, 0, 21, 20], [933, 0, 0, 28, 29], [928, 0, 0, 29, 29],
      [925, 0, 0, 29, 29], [916, 0, 0, 30, 29], ...rows.slice(3, -3),
      [730, 0, 1, 67.5, 46], ...rows.slice(-3)],
    shirtPanel(mesh, weight) {
      const edge = (_, a, row) => {
        const f = a * 2 / PI, side = Math.round(f)
        return section(row, jacketAngle(row, side, 2 * (f - side)))
      }
      const fronts = this.shirtRows.slice(2, -2)
      mesh.loft(this.shirtRows.slice(0, 3), 48, weight, accent, edge, 0)
      for (let i = 0; i < 4; i++)
        panel(mesh, fronts, 12, weight, i % 2 ? white : inset, (row, u) => jacketAngle(row, i, u))
      mesh.loft(this.shirtRows.slice(-3), 48, weight, white, edge, 2)
    },
    emblemCenter: [0, 874], dressFront: jacketFront, cuff: royalCuff,
  }
}
