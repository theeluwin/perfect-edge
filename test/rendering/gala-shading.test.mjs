import test from 'node:test'
import assert from 'node:assert/strict'
import { OrthographicCamera, Scene, ShaderLib } from 'three'
import { installGlobal } from '../support/browser.mjs'
import { makeGalaLights } from '../../client/gala-lighting.mjs'
import { createCharacter } from '../../client/rig/model.mjs'
import { assemble } from '../../client/rig/assemble.mjs'
import { flatSurface } from '../../client/rig/vertex.mjs'
import { SoftwareRenderer } from '../../client/rig/software.mjs'

function skater(top) {
  const model = assemble(createCharacter({ look: { top, topColor: '#202846', bottom: 'skirt' } }))
  const lights = makeGalaLights()
  for (const m of model.parts) flatSurface(m, { value: 0 }, lights)
  return { model, lights }
}

test('gala shaders follow the stage uniforms without colouring eyes or blade cues', () => {
  const { model, lights } = skater('sleeveless')
  const programs = new Map()
  for (const m of model.parts) {
    const shader = { ...ShaderLib.basic, uniforms: {} }
    m.material.onBeforeCompile(shader)
    if (m.name === 'Expression' || m.name === 'Runners') {
      assert.equal(shader.fragmentShader, ShaderLib.basic.fragmentShader)
      continue
    }
    assert.equal(shader.uniforms.iceShow, lights.enabled)
    assert.equal(shader.uniforms.iceKey, lights.key)
    assert.equal(shader.uniforms.iceColors, lights.colors)
    assert.equal(shader.uniforms.iceDirections, lights.directions)
    assert.equal(lights.colors.value.length, 4)
    assert.equal(lights.directions.value.length, 4)
    assert.match(shader.vertexShader, /iceN = transformedNormal/)
    assert.match(shader.fragmentShader, /if \(iceShow/)
    assert.equal(shader.fragmentShader.includes('!gl_FrontFacing'), m.name === 'Skirt')
    const key = m.material.customProgramCacheKey()
    if (programs.has(key)) assert.equal(shader.fragmentShader, programs.get(key))
    programs.set(key, shader.fragmentShader)
    if (m.name === 'Hair' || m.name === 'Twintails') {
      const { position, iceStrand } = m.geometry.attributes
      assert.equal(iceStrand.count, position.count)
      assert.match(shader.vertexShader, /mat3\(skinMatrix\) \* iceStrand.xyz/)
      assert.match(shader.fragmentShader, /dot\(strand, h\)/)
    } else assert.equal(m.geometry.attributes.iceStrand, undefined)
    if (['Shirt', 'SkinSurface', 'Trousers'].includes(m.name)) {
      const { position, iceWeight } = m.geometry.attributes
      assert.equal(shader.uniforms.icePivot.value, model.bones.Hips.matrixWorld)
      assert.equal(iceWeight.count, position.count)
      assert.ok(iceWeight.array.includes(0))
      assert.ok(iceWeight.normalized && iceWeight.array.some(w => w < 255))
      assert.ok(iceWeight.array.some(w => w === 255))
    }
  }
})

function softwareCanvas(t) {
  const canvas = () => ({
    getContext: () => ({
      createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      clearRect() {}, putImageData() {}, drawImage() {},
    }),
  })
  installGlobal(t, 'document', { createElement: canvas })
  return new SoftwareRenderer(canvas())
}

test('the cropped software pass follows the skater across both edges and clears the previous frame', t => {
  const { model, lights } = skater('sleeveless')
  const renderer = softwareCanvas(t)
  renderer.lights = lights
  lights.enabled.value = 1
  const w = 640, h = 720, pixels = new Uint32Array(w * h)
  const camera = new OrthographicCamera(-w, w, 1200, -240, 1, 8000)
  renderer.setSize(w, h)
  renderer.ctx.clearRect = (x, y, width, height) => {
    for (let j = y; j < Math.min(y + height, h); j++) {
      pixels.fill(0, j * w + x, j * w + Math.min(w, x + width))
    }
  }
  renderer.ctx.putImageData = (image, x, y, left, top, width, height) => {
    assert.ok(image.width * image.height < w * h)
    const source = new Uint32Array(image.data.buffer)
    for (let j = top; j < top + height; j++) {
      const start = j * image.width + left
      pixels.set(source.subarray(start, start + width), (y + j) * w + x + left)
    }
  }
  function pan(dx) {
    camera.position.set(-dx * 2, 0, 4200)
    camera.updateMatrixWorld()
    renderer.render(model.root, camera)
  }
  pan(0)
  const center = pixels.slice()
  assert.ok(center.some(Boolean))
  for (const dx of [-w / 2, w / 2, w, 0]) {
    pan(dx)
    let changed = 0
    for (let i = 0; i < pixels.length; i++) {
      const u = i % w - dx
      if (pixels[i] !== (u < 0 || u >= w ? 0 : center[i - dx])) changed++
    }
    // A few edge samples can change after the floating-point translation.
    assert.ok(changed < 20, `shift ${dx}: ${changed} changed pixels`)
  }
})

test('hidden elbow and knee caps pick up the lamp, independently of their local normal', t => {
  const { model, lights } = skater('royal')
  const renderer = softwareCanvas(t)
  const camera = new OrthographicCamera(-300, 300, 1100, 0, 1, 8000)
  camera.position.z = 4200
  camera.updateMatrixWorld()
  renderer.setSize(240, 440)
  renderer.lights = lights
  lights.enabled.value = 1
  const targets = []
  for (const m of model.parts) {
    const { normal, position, iceWeight } = m.geometry.attributes
    m.visible = m.name === 'Shirt' || m.name === 'Trousers'
    if (!m.visible) continue
    const y = m.name === 'Shirt' ? 761 : 366
    for (let i = 0; i < normal.count; i++) {
      if (Math.abs(position.getY(i) - y) < 20 && iceWeight.getX(i) === 0) targets.push([normal, i])
    }
  }
  assert.ok(targets.length > 40)
  const render = x => {
    for (const [normal, i] of targets) normal.setXYZ(i, x, 0, .1)
    renderer.resetModel()
    renderer.render(model.root, camera)
    return renderer.getBuffer(false).rgba.slice()
  }
  const unlit = render(-1)
  assert.deepEqual(render(1), unlit)
  lights.colors.value[0].set(1, 0, 0)
  assert.ok(render(1).some((c, i) => (c & 255) > (unlit[i] & 255)))
})

test('the inside of the hem stays in shadow as the skater rolls upside down', t => {
  const renderer = softwareCanvas(t)
  const { model, lights } = skater('sleeveless')
  for (const m of model.parts) {
    m.visible = m.name === 'Skirt'
    if (m.visible) m.geometry.attributes.color.array.fill(.5)
  }
  renderer.setSize(160, 160)
  renderer.lights = lights
  lights.key.value.set(0, 0, 1)
  const camera = new OrthographicCamera(-160, 160, 160, -160, 1, 8000)
  function brightness(side, show) {
    camera.position.set(0, 627 + side * 4200, 0)
    camera.up.set(0, 0, -side)
    camera.lookAt(0, 627, 0)
    camera.updateMatrixWorld()
    lights.enabled.value = show
    renderer.render(model.root, camera)
    const pixels = renderer.getBuffer(false).rgba.filter(pixel => pixel !== 0)
    assert.ok(pixels.length > 4000)
    return pixels.reduce((sum, c) => sum + (c & 255), 0) / pixels.length
  }
  const outer = brightness(1, 1), inner = brightness(-1, 1)
  assert.ok(inner > .45 * outer && inner < .8 * outer)
  assert.ok(brightness(-1, 0) > .8 * brightness(1, 0))
})

test('the sheen crosses the crown in a band and turns with the head', t => {
  const renderer = softwareCanvas(t)
  const { model, lights } = skater('sleeveless')
  // A black crown with no coloured fills isolates the specular lobe.
  for (const m of model.parts) {
    m.visible = m.name === 'Hair'
    if (m.visible) m.geometry.attributes.color.array.fill(0)
  }
  const camera = new OrthographicCamera(-200, 200, 1165, 765, 1, 8000)
  camera.position.z = 4200
  camera.updateMatrixWorld()
  renderer.setSize(200, 200)
  renderer.lights = lights
  lights.enabled.value = 1
  for (const roll of [0, Math.PI / 2]) {
    model.bones.Head.rotation.z = roll
    model.root.updateMatrixWorld(true)
    lights.key.value.set(-Math.sin(roll), Math.cos(roll), .72).normalize()
    renderer.render(model.root, camera)
    const { stride, rgba } = renderer.getBuffer(false)
    let n = 0, x = 0, y = 0, xx = 0, yy = 0
    for (let i = 0; i < rgba.length; i++) {
      if ((rgba[i] & 255) < 40) continue
      const u = i % stride, v = Math.floor(i / stride)
      n++
      x += u
      y += v
      xx += u * u
      yy += v * v
    }
    // Compare the variance along the two axes, ignoring isolated glints.
    const dx = n * xx - x * x, dy = n * yy - y * y
    assert.ok(roll === 0 ? dx > 3 * dy : dy > 3 * dx)
  }
})

test('each lamp relights a stationary software frame and disabling restores every pixel', t => {
  const renderer = softwareCanvas(t)
  const { model, lights } = skater('royal')
  const camera = new OrthographicCamera(-400, 400, 1200, -100, 1, 8000)
  camera.position.z = 4200
  camera.updateMatrixWorld()
  const scene = new Scene().add(model.root)
  scene.updateMatrixWorld(true)
  renderer.setSize(120, 195)
  renderer.lights = lights
  // Settle on the high-resolution buffer and exercise the still-frame cache.
  for (let i = 0; i < 5; i++) renderer.render(scene, camera)
  const frame = () => {
    renderer.render(scene, camera)
    return renderer.getBuffer(true).rgba.slice()
  }
  const arena = frame()
  lights.enabled.value = 1
  const spot = frame()
  assert.ok(spot.some((c, i) => c !== arena[i]))
  for (const [i, lamp] of lights.colors.value.entries()) {
    lamp.set(0, 0, 1)
    const lit = frame()
    assert.ok(lit.some((c, i) => (c >>> 16 & 255) > (spot[i] >>> 16 & 255)), 'lamp ' + i)
    assert.ok(lit.every((c, i) => (c & 0xff00ffff) === (spot[i] & 0xff00ffff)))
    lights.directions.value[i].negate()
    assert.ok(frame().some((c, i) => c !== lit[i]))
    lamp.set(0, 0, 0)
  }
  lights.enabled.value = 0
  assert.deepEqual(frame(), arena)
})
