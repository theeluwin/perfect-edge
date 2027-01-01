import { ShapeUtils, Vector2 } from 'three'

// The selector and the model share the same contours, in shirt coordinates.
const star = [
  [0, 23], [-5.4, 6.9], [-18, 0], [-5.4, -6.9],
  [0, -23], [5.4, -6.9], [18, 0], [5.4, 6.9],
]
const lobe = [[-3, 14], [-6, 15.7], [-10, 16], [-13.5, 15], [-16.5, 12.5],
  [-18, 9], [-18, 5], [-17, 1], [-14, -4], [-9, -10]]
const mirror = points => points.slice().reverse().map(([x, y]) => [-x, y])
const heart = [[0, 10], ...lobe, [0, -18], ...mirror(lobe)]
const rotate = (a, x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
const arm = [[2.1, 9.5], [7, 14.3], [4.6, 16.7], [2.1, 14.3], [2.1, 20.5]]
const snowflake = Array.from({length: 6}, (_, i) =>
  [[2.6, 2.6 * Math.sqrt(3)], ...arm, ...mirror(arm)].map(([x, y]) => rotate(i * Math.PI / 3, x, y))
).flat()

// Two circles meet at (0.6, ±0.8) before tilting the crescent.
const arc = (x, radius, angle, n) => Array.from({length: n + 1}, (_, i) => {
  const a = Math.PI + angle * (2 * i / n - 1)
  return rotate(.46, x + radius * Math.cos(a), radius * Math.sin(a))
})
const moon = [...arc(0, 19, Math.acos(-.6), 20), ...arc(11.4, 15.2, -Math.PI / 2, 16).slice(1, -1)]
const shapes = {star, heart, moon, snowflake}
export function emblemPath(name) {
  if (!Object.hasOwn(shapes, name)) return ''
  return 'M' + shapes[name].map(([x, y]) => +x.toFixed(2) + ' ' + -y.toFixed(2)).join('L') + 'Z'
}

// A fan works for the star and heart. Subdivide each point so the long
// tips don't cut through a backbend, keeping the original star's topology.
function fan(outline, mesh, vertex) {
  const center = vertex(0, 0)
  const inner = outline.map(([x, y]) => vertex(x / 2, y / 2))
  const rim = outline.map(([x, y]) => vertex(x, y))
  outline.forEach(([x, y], i) => {
    const j = (i + 1) % rim.length
    const mid = vertex((x + outline[j][0]) / 2, (y + outline[j][1]) / 2)
    mesh.tri(center, inner[i], inner[j])
    mesh.tri(inner[i], rim[i], mid)
    mesh.tri(inner[i], mid, inner[j])
    mesh.tri(inner[j], mid, rim[j])
  })
}

// Concave cutouts need a triangulation that follows their inner edges.
function curved(outline, mesh, vertex) {
  const points = outline.map(([x, y]) => new Vector2(x, y))
  const indices = points.map(p => vertex(p.x, p.y))
  const edges = new Map()
  function mid(a, b) {
    const key = Math.min(a, b) * points.length + Math.max(a, b)
    if (!edges.has(key)) {
      const p = points[a].clone().lerp(points[b], .5)
      edges.set(key, vertex(p.x, p.y))
    }
    return edges.get(key)
  }
  for (const [a, b, c] of ShapeUtils.triangulateShape(points, [])) {
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
    mesh.tri(indices[a], ab, ca)
    mesh.tri(indices[b], bc, ab)
    mesh.tri(indices[c], ca, bc)
    mesh.tri(ab, bc, ca)
  }
}

export function chestEmblem({part, shirtWeight}) {
  if (!Object.hasOwn(shapes, this.emblem)) return
  const mesh = part('Shirt • ' + this.emblem)
  const [cx, cy] = this.emblemCenter ?? [43, 854]
  const vertex = (dx, dy) => {
    const x = cx + dx, y = cy + dy
    const i = this.shirtRows.findIndex(row => row[0] <= y)
    const a = this.shirtRows[i - 1], b = this.shirtRows[i]
    const t = (a[0] - y) / (a[0] - b[0])
    const [, , z, w, d] = a.map((v, k) => v + (b[k] - v) * t)
    const p = [x, y, z + d * Math.sqrt(1 - (x / w) ** 2) + 1.15]
    return mesh.vert(p, shirtWeight(p), this.accent)
  }
  const outline = shapes[this.emblem]
  if (outline === star || outline === heart) fan(outline, mesh, vertex)
  else curved(outline, mesh, vertex)
  mesh.done()
}
