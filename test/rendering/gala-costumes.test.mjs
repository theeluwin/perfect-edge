import test from 'node:test'
import assert from 'node:assert/strict'
import { Color, Raycaster, Vector3 } from 'three'
import { createCharacter } from '../../client/rig/model.mjs'
import { assemble } from '../../client/rig/assemble.mjs'
import { applyPose } from '../../client/rig/poses.mjs'

const tops = ['sleeveless', 'royal']
const part = (model, name) => model.parts.find(piece => piece.name === name)

test('sash, cuffs, facing, belt and gems keep a single dye per facet', () => {
  for (const top of tops) {
    const model = createCharacter({ look: { top, topColor: '#202846', accentColor: '#ffcb60', bracelet: false } })
    for (const { name, geometry } of model.parts) {
      if (!name.startsWith('Shirt •')) continue
      const { index, attributes: { color } } = geometry
      for (let i = 0; i < index.count; i += 3) {
        const j = index.getX(i)
        for (const k of [index.getX(i + 1), index.getX(i + 2)]) {
          assert.equal(color.getX(j), color.getX(k), name)
          assert.equal(color.getY(j), color.getY(k), name)
          assert.equal(color.getZ(j), color.getZ(k), name)
        }
      }
    }
  }
})

test('the gala tops keep the same skinning and vertex order when recoloured', () => {
  for (const top of tops) {
    const look = { top, bottom: 'skirt' }
    const source = assemble(createCharacter({ look }))
    const dyed = assemble(createCharacter({ look: {
      ...look, topColor: '#202846', accentColor: '#fffcf5', skinColor: '#6c402e',
    } }))
    for (const [i, piece] of source.parts.entries()) {
      assert.equal(piece.name, dyed.parts[i].name)
      const a = piece.geometry, b = dyed.parts[i].geometry
      assert.deepEqual(a.index.array, b.index.array)
      for (const key of ['position', 'skinWeight', 'skinIndex']) {
        assert.deepEqual(a.attributes[key].array, b.attributes[key].array)
      }
      if (piece.name === 'Shirt' || piece.name === 'SkinSurface') {
        assert.notDeepEqual(a.attributes.color.array, b.attributes.color.array)
        const n = a.attributes.normal
        for (let j = 0; j < n.count; j++) {
          assert.ok(Math.hypot(n.getX(j), n.getY(j), n.getZ(j)) > .99)
        }
      }
    }
  }
})

// Find the open rim without assuming a specific subdivision count.
function boundary(mesh) {
  const indices = mesh.geometry.index.array, edges = new Map()
  for (let i = 0; i < indices.length; i += 3) for (let j = 0; j < 3; j++) {
    const a = indices[i + j], b = indices[i + (j + 1) % 3]
    const key = Math.min(a, b) + ':' + Math.max(a, b)
    if (edges.has(key)) edges.delete(key)
    else edges.set(key, [a, b])
  }
  return new Set([...edges.values()].flat())
}

test('both sleeveless armholes meet the skin exactly even in overhead positions', () => {
  const model = createCharacter({ look: { top: 'sleeveless' } })
  const fabric = ['halter', 'sleeveless'].map(name => part(model, 'Shirt • ' + name))
  const rimPoints = fabric.flatMap(piece => [...boundary(piece)].map(j => [piece, j]))
  const seams = []
  for (const side of ['L', 'R']) {
    const shoulder = part(model, 'Arm & fingers • shoulder.' + side)
    const rim = boundary(shoulder)
    assert.ok(rim.size >= 16)
    const heights = [...rim].map(i => shoulder.geometry.attributes.position.getY(i))
    // The two sides meet at a point, with no flat ledge under the arm.
    assert.equal(heights.filter(y => y === Math.min(...heights)).length, 1)
    for (const i of rim) {
      const p = shoulder.getVertexPosition(i, new Vector3())
      // Open at the shoulders, with the edge kept outside the upper chest.
      assert.ok(p.y >= 845)
      if (p.y >= 850 && p.y <= 875) assert.ok(Math.abs(p.x) >= 60)
      if (p.y >= 875 && p.y <= 895) assert.ok(Math.abs(p.x) >= 52)
      const match = rimPoints.find(([piece, j]) => piece.getVertexPosition(j, new Vector3()).distanceTo(p) < 1e-5)
      assert.ok(match, side + ' ' + i)
      seams.push([shoulder, i, ...match])
    }
  }
  const a = new Vector3(), b = new Vector3()
  for (const pose of ['spin', 'yboth', 'bauerback', 'biellmann', 'yuna']) {
    applyPose(model.bones, pose)
    model.root.updateMatrixWorld(true)
    for (const [skin, i, cloth, j] of seams) {
      assert.ok(skin.getVertexPosition(i, a).distanceTo(cloth.getVertexPosition(j, b)) < 1e-5, pose)
    }
  }
})

test('gala emblems sit on the fabric and remain independent of the bracelet and trim', () => {
  const ray = new Raycaster(), p = new Vector3(), accentColor = '#23bd9c'
  for (const top of tops) {
    for (const emblem of ['none', 'star', 'heart', 'moon', 'snowflake']) {
      const look = { top, emblem, accentColor, bracelet: emblem === 'none' }
      const model = createCharacter({ look })
      assert.equal(!!part(model, 'Shirt • bracelet.R'), look.bracelet)
      assert.ok(part(model, 'Shirt • ' + (top === 'royal' ? 'regalia' : 'aurora')))
      if (emblem === 'none') {
        assert.ok(!model.parts.some(piece => /^Shirt • (star|heart|moon|snowflake)$/.test(piece.name)))
        continue
      }
      const shirt = part(model, 'Shirt • ' + (top === 'royal' ? 'royal' : 'halter'))
      const badge = part(model, 'Shirt • ' + emblem)
      const { index, attributes: { color } } = badge.geometry
      assert.equal(new Color().fromBufferAttribute(color, 0).getHexString(), accentColor.slice(1))
      for (const pose of ['spin', 'yboth', 'bauerback']) {
        applyPose(model.bones, pose)
        model.root.updateMatrixWorld(true)
        shirt.computeBoundingSphere()
        ray.ray.direction.set(0, 0, -1).transformDirection(model.bones.UpperChest.matrixWorld)
        for (let i = 0; i < index.count; i += 3) {
          const center = ray.ray.origin.set(0, 0, 0)
          for (let j = 0; j < 3; j++) center.add(badge.getVertexPosition(index.getX(i + j), p))
          center.divideScalar(3)
          const [hit] = ray.intersectObject(shirt, false)
          assert.ok(hit && hit.distance < 3, [top, emblem, pose].join(' '))
        }
      }
    }
  }
})
