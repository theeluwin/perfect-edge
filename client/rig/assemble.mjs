import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
// Assemble coherent editable panels and batch GPU draws. Keep weights and shape keys.
export function assemble(model) {
  const sets = new Map(), out = []
  for (const piece of model.parts) {
    // The hem is animated in bind space and needs its own vertex buffer.
    if (piece.name === 'Skirt') {
      out.push(piece)
      continue
    }
    const n = piece.name
    const key = piece.morphTargetInfluences?.length
      ? 'Expression'
      : n === 'Hair.Crown'
        ? 'Hair'
        : n.startsWith('Hair.')
          ? 'Twintails'
          : /^(Face|Ear)/.test(n)
            ? 'Face'
            : /^(Neckline|Arm & fingers)/.test(n)
              ? 'Skin'
              : n.startsWith('Steel blade')
                ? 'Runners'
                : n.startsWith('Skate')
                  ? 'Skates'
                  : n.startsWith('Trousers')
                    ? 'Trousers'
                    : 'Shirt'
    if (!sets.has(key)) sets.set(key, [])
    sets.get(key).push(piece)
  }
  for (const [name, list] of sets) {
    const keys = [...new Set(list.flatMap((a) => Object.keys(a.morphTargetDictionary || {})))]
    const geos = list.map((a) => {
      let g = a.geometry,
        n = g.attributes.position.count
      let c = g.attributes.color
      if (!c) {
        const rgb = a.material.color.toArray(),
          cs = new Float32Array(n * 3)
        for (let i = 0; i < n; i++) cs.set(rgb, i * 3)
        g.setAttribute('color', new T.BufferAttribute(cs, 3))
      }
      if (keys.length) {
        const ma = g.morphAttributes.position || []
        g.morphAttributes.position = keys.map(
          (k) => ma[a.morphTargetDictionary?.[k]] || new T.Float32BufferAttribute(new Float32Array(n * 3), 3),
        )
        g.morphTargetsRelative = true
      }
      model.root.remove(a)
      return g
    })
    const geo = mergeGeometries(geos)
    geo.morphTargetsRelative = true
    if (keys.length) geo.morphAttributes.position.forEach((a, i) => (a.name = keys[i]))
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: name === 'Skates' ? 0.46 : 0.88,
      side: T.DoubleSide,
    })
    mat.name = name
    const m = new T.SkinnedMesh(geo, mat)
    m.name = name === 'Face' ? 'FaceBase' : name === 'Skin' ? 'SkinSurface' : name
    m.frustumCulled = false
    m.userData.flatIce = true
    m.bind(model.skeleton, new T.Matrix4())
    model.root.add(m)
    out.push(m)
  }
  model.parts = out
  model.root.updateMatrixWorld(true)
  return model
}
