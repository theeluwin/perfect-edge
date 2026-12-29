import {projectSlug} from '../project.mjs'
import * as T from 'three'
import { simpleHead } from './simple-head.mjs'
import { simpleBody } from './simple-body.mjs'
export const METRES = 0.00145
// rigOnly skips every surface while preserving the bind matrices and joint order.
export function createCharacter({ scale = 1, rigOnly = false, look } = {}) {
  const root = new T.Group()
  root.name = projectSlug
  const bones = {},
    names = [],
    pending = [],
    parts = [],
    palette = new Map()
  function bone(name, parent, point) {
    if (bones[name] || (parent && !bones[parent]))
      throw new Error('Invalid bone ' + name + ' parent ' + parent)
    const b = (bones[name] = new T.Bone())
    b.name = name
    names.push(name)
    b.position.fromArray(point).multiplyScalar(scale)
    if (parent) {
      b.position.sub(bones[parent].userData.rest)
      bones[parent].add(b)
    } else root.add(b)
    b.userData.rest = new T.Vector3(...point).multiplyScalar(scale)
    return b
  }
  function mesh(name, pos, faces, w, color = '#ffffff', colors = null, morphs = {}) {
    if (!pos.length) return
    const g = new T.BufferGeometry()
    // Pack directly into buffers. Morph deltas use the original coordinates
    // to avoid subtracting already-rounded positions in the metre export.
    function positions(points, relative = false) {
      const a = new Float32Array(3 * pos.length)
      if (points.length !== pos.length) throw Error('vertex count ' + name)
      for (let i = 0; i < points.length; i++) {
        const pt = points[i]
        for (let j = 0; j < 3; j++) a[i * 3 + j] = (relative ? pt[j] - pos[i][j] : pt[j]) * scale
      }
      if (!a.every(Number.isFinite)) throw Error('vertices ' + name)
      return new T.BufferAttribute(a, 3)
    }
    g.setAttribute('position', positions(pos))
    const Index = pos.length >= 65535 ? Uint32Array : Uint16Array
    const index = new Index(faces.length * 3)
    for (let i = 0; i < faces.length; i++) index.set(faces[i], 3 * i)
    g.setIndex(new T.BufferAttribute(index, 1))
    g.computeVertexNormals()
    if (colors) {
      if (colors.length !== pos.length) throw Error('color count ' + name)
      const cc = new Float32Array(3 * colors.length)
      for (let i = 0; i < colors.length; i++) {
        const c = colors[i]
        if (!palette.has(c)) palette.set(c, new T.Color(c))
        palette.get(c).toArray(cc, 3 * i)
      }
      g.setAttribute('color', new T.BufferAttribute(cc, 3))
    }
    if (Object.keys(morphs).length) {
      g.morphTargetsRelative = true
      g.morphAttributes.position = Object.entries(morphs).map(([k, pts]) => {
        const a = positions(pts, true)
        a.name = k
        return a
      })
    }
    const mat = new T.MeshStandardMaterial({
      color,
      vertexColors: !!colors,
      roughness: /blade|steel|metal/i.test(name) ? 0.36 : 0.84,
      metalness: /blade|steel/i.test(name) ? 0.25 : 0,
      side: T.DoubleSide,
    })
    mat.name = name
    const m = new T.SkinnedMesh(g, mat)
    m.name = name
    m.frustumCulled = false
    root.add(m)
    parts.push(m)
    pending.push([m, w])
    return m
  }
  const api = { bone, look, mesh: rigOnly ? null : mesh }
  bone('Root', null, [0, 0, 0])
  simpleBody(api)
  bone('Head', 'Neck', [0, 965, 0])
  simpleHead(api)
  const style = 'simple'
  bones.Root.userData.style = style
  root.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(names.map((n) => bones[n]))
  const ids = Object.fromEntries(names.map((n, i) => [n, i]))
  for (const [m, w] of pending) {
    const g = m.geometry,
      N = g.attributes.position.count,
      idx = new Uint16Array(4 * N),
      wt = new Float32Array(4 * N)
    // Rigid links share one joint for a complete panel or ring. Weighted
    // rings also reuse the same sparse map, so normalise each map just once.
    let previous, offset
    for (let i = 0; i < N; i++) {
      const map = typeof w === 'string' ? w : w[i]
      const base = i * 4
      if (typeof map === 'string') {
        if (ids[map] === undefined) throw Error(map)
        idx[base] = ids[map]
        wt[base] = 1
      } else if (previous && map === previous) {
        idx.copyWithin(base, offset, offset + 4)
        wt.copyWithin(base, offset, offset + 4)
      } else {
        previous = map
        offset = base
        const a = Object.entries(map)
          .filter(([, v]) => v > 1e-7)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
        const sum = a.reduce((s, [, w]) => s + w, 0)
        if (!sum) throw Error('unweighted ' + m.name + ' ' + i)
        for (let j = 0; j < a.length; j++) {
          const [k, v] = a[j]
          if (ids[k] === undefined) throw Error(k + ' in ' + m.name)
          idx[base + j] = ids[k]
          wt[base + j] = v / sum
        }
      }
    }
    g.setAttribute('skinIndex', new T.BufferAttribute(idx, 4))
    g.setAttribute('skinWeight', new T.BufferAttribute(wt, 4))
    m.bind(skeleton, new T.Matrix4())
  }
  return { root, bones, skeleton, parts, names, style }
}
