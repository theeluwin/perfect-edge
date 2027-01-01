// Orthographic fallback for the standalone studio when WebGL2 is unavailable.
// Geometry, shape keys and skeleton are shared with the hardware path.
import { Matrix4 } from 'three'
import { finishFor } from './vertex.mjs'
const { sqrt, max, min, floor, ceil, abs } = Math
const srgb = Uint8Array.from({ length: 8193 }, (_, i) => {
  const c = i / 8192
  return Math.round(255 * (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055))
})
const encode = (x) => srgb[min(8192, max(0, (x * 8192 + 0.5) | 0))]
const smooth = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x))
function layer(mesh) {
  const g = mesh.geometry,
    a = g.attributes
  const finish = finishFor(mesh.name)
  return {
    mesh,
    finish,
    inside: finish.lining ? new Uint8Array(a.position.count * 6) : null,
    response: a.iceWeight?.array,
    flow: a.iceStrand?.array,
    p: a.position.array,
    n: a.normal.array,
    c: a.color.array,
    weights: a.skinWeight.array,
    bones: a.skinIndex.array,
    f: g.index.array,
    out: new Float32Array(a.position.count * 6),
    morphs: (g.morphAttributes.position || []).map((x) => x.array),
  }
}
function project(l, mat, w, h, sx, sy, ox, oy, pivot, lights) {
  const { p, n, c, weights, bones, out, morphs, finish, response } = l,
    fac = l.mesh.morphTargetInfluences
  const { kind, ambient, gloss, power, rim } = finish
  const centerDepth = pivot[14]
  const lit = kind === 'face' || kind === 'hair'
  const dark = kind === 'dark'
  const show = lights && kind !== 'flat'
  const strand = show && l.flow
  const faceDepth = kind === 'face' ? 0.085 : 0.275
  const key = lights?.key.value
  const colors = lights?.colors.value, directions = lights?.directions.value
  const half = show ? 1 / sqrt(2 + 2 * key.z) : 0
  let xMin = w,
    yMin = h,
    xMax = 0,
    yMax = 0
  for (let i = 0, j = 0, k = 0; i < p.length; i += 3, j += 4, k += 6) {
    let x = p[i],
      y = p[i + 1],
      z = p[i + 2]
    for (let m = 0; m < morphs.length; m++) {
      const a = fac[m]
      if (!a) continue
      const v = morphs[m]
      x += v[i] * a
      y += v[i + 1] * a
      z += v[i + 2] * a
    }
    const a = n[i],
      b = n[i + 1],
      d = n[i + 2]
    let xx = 0,
      yy = 0,
      zz = 0,
      nx = 0,
      ny = 0,
      nz = 0,
      tx = 0, ty = 0, tz = 0
    for (let index = j; index < j + 4; index++) {
      const wt = weights[index]
      if (!wt) break
      const u = bones[index] << 4
      xx += wt * (mat[u] * x + mat[u + 4] * y + mat[u + 8] * z + mat[u + 12])
      yy += wt * (mat[u + 1] * x + mat[u + 5] * y + mat[u + 9] * z + mat[u + 13])
      zz += wt * (mat[u + 2] * x + mat[u + 6] * y + mat[u + 10] * z + mat[u + 14])
      if (lit || show) {
        nx += wt * (mat[u] * a + mat[u + 4] * b + mat[u + 8] * d)
        ny += wt * (mat[u + 1] * a + mat[u + 5] * b + mat[u + 9] * d)
        nz += wt * (mat[u + 2] * a + mat[u + 6] * b + mat[u + 10] * d)
      }
      if (strand) {
        const x = strand[j], y = strand[j + 1], z = strand[j + 2]
        tx += wt * (mat[u] * x + mat[u + 4] * y + mat[u + 8] * z)
        ty += wt * (mat[u + 1] * x + mat[u + 5] * y + mat[u + 9] * z)
        tz += wt * (mat[u + 2] * x + mat[u + 6] * y + mat[u + 10] * z)
      }
    }
    const dx = xx - pivot[12], dy = yy - pivot[13]
    xx = xx * sx + ox
    yy = yy * sy + oy
    out[k] = xx
    out[k + 1] = yy
    out[k + 2] = zz
    xMin = min(xx, xMin)
    xMax = max(xx, xMax)
    yMin = min(yy, yMin)
    yMax = max(yy, yMax)
    let r = c[i],
      g = c[i + 1],
      bl = c[i + 2]
    if (lit && !show) {
      const q = (nz < 0 ? -1 : 1) / sqrt(max(1e-10, nx * nx + ny * ny + nz * nz))
      const key = (-0.356 * nx + 0.58 * ny + 0.731 * nz) * q
      const shade = 1 - smooth((key + 0.06) / 0.24)
      const f = 1 - shade * faceDepth
      r *= f
      g *= f + 0.034 * shade
      bl *= f + 0.095 * shade
    } else if (!lit && kind !== 'flat') {
      // A small depth contrast distinguishes crossed limbs.
      const depth = (1 - smooth((zz - centerDepth + 135) / 220)) * (dark ? 0.32 : 0.15)
      r *= 1 - depth
      g *= 1 - depth * 0.82
      bl *= 1 - depth * 0.6
      if (dark) {
        const near = smooth((zz - centerDepth + 90) / 228)
        r += 0.005 * near
        g += 0.007 * near
        bl += 0.013 * near
      }
    }
    if (show) {
      // Same soft spotlight, fabric sheen and four coloured fills as WebGL.
      const q = (nz < 0 ? -1 : 1) / sqrt(max(1e-10, nx * nx + ny * ny + nz * nz))
      nx *= q
      ny *= q
      nz *= q
      if (response) {
        // Same smooth field as the GPU. Only the fabric between joints
        // picks up a contribution from its own surface normals.
        const x = .007 * dx, y = .0017 * dy, local = .48 * response[i / 3] / 255
        const broad = (1 - local) / sqrt(x * x + y * y + 1)
        nx = nx * local + x * broad
        ny = ny * local + y * broad
        nz = nz * local + broad
        const inv = 1 / sqrt(nx * nx + ny * ny + nz * nz)
        nx *= inv
        ny *= inv
        nz *= inv
      }
      const dot = nx * key.x + ny * key.y + nz * key.z
      const shade = (1.18 - ambient) * (1 - smooth((dot + 0.32) / 1.32))
      const reflection = min(1, max(0, (dot + nz) * half))
      let shine
      if (strand) {
        // An elongated highlight across the locks, narrow along them.
        const along = (tx * key.x + ty * key.y + tz * (1 + key.z)) * half / sqrt(max(1e-10, tx * tx + ty * ty + tz * tz))
        shine = gloss * strand[j + 3] * reflection * reflection * max(0, 1 - along * along) ** power
      } else shine = gloss * reflection ** power
      const edge = rim * (1 - 0.76 * nz)
      r += r * (0.18 - shade) + shine
      g += g * (0.14 - 0.87 * shade) + 0.95 * shine
      bl += bl * (0.11 - 0.63 * shade) + 0.88 * shine
      for (let lamp = 0; lamp < 4; lamp++) {
        const dir = directions[lamp], color = colors[lamp]
        const incidence = max(0, nx * dir.x + ny * dir.y + nz * dir.z)
        const strength = incidence * incidence * edge
        r += color.x * strength
        g += color.y * strength
        bl += color.z * strength
      }
      if (l.inside) {
        l.inside[k + 3] = encode(r * finish.lining)
        l.inside[k + 4] = encode(g * finish.lining)
        l.inside[k + 5] = encode(bl * finish.lining)
      }
    }
    out[k + 3] = encode(r)
    out[k + 4] = encode(g)
    out[k + 5] = encode(bl)
  }
  l.x0 = xMin
  l.x1 = xMax
  l.y0 = yMin
  l.y1 = yMax
  return !(xMin > w || yMin > h || xMax < 0 || yMax < 0)
}
function triangles({ out: a, f }, { w, h, stride, z, rgba }, origin, inside) {
  for (let i = 0; i < f.length; i += 3) {
    const A = f[i] * 6,
      B = f[i + 1] * 6,
      C = f[i + 2] * 6
    const ax = a[A],
      ay = a[A + 1],
      bx = a[B],
      by = a[B + 1],
      cx = a[C],
      cy = a[C + 1]
    const xB = bx - ax,
      yB = by - ay,
      xC = cx - ax,
      yC = cy - ay,
      den = xB * yC - xC * yB
    if (abs(den) < 1e-9) continue
    // Screen Y points down. Decide which side of the moving hem is visible
    // from the deformed triangle, not from the rest-pose vertex normals.
    const rgb = inside && den > 0 ? inside : a
    const x0 = max(0, ceil(min(ax, bx, cx))),
      x1 = min(w - 1, floor(max(ax, bx, cx)))
    if (x0 > x1) continue
    const y0 = max(0, ceil(min(ay, by, cy))),
      y1 = min(h - 1, floor(max(ay, by, cy)))
    if (y0 > y1) continue
    const inv = 1 / den,
      du = yC * inv,
      dv = -yB * inv,
      zu = a[B + 2] - a[A + 2],
      zv = a[C + 2] - a[A + 2]
    // For a large or elongated triangle, intersect the active scanline with
    // two edges before interpolation. Small triangles use the same barycentrics.
    const spans = (x1 - x0) * (y1 - y0) > 30
    let l = A,
      m = B,
      n = C
    if (spans) {
      if (a[l + 1] > a[m + 1]) {
        const tmp = l
        l = m
        m = tmp
      }
      if (a[m + 1] > a[n + 1]) {
        const tmp = m
        m = n
        n = tmp
      }
      if (a[l + 1] > a[m + 1]) {
        const tmp = l
        l = m
        m = tmp
      }
    }
    for (let y = y0; y <= y1; y++) {
      let left = x0,
        right = x1
      if (spans) {
        const s = y < a[m + 1] ? l : n
        const p = a[l] + ((a[n] - a[l]) * (y - a[l + 1])) / (a[n + 1] - a[l + 1])
        const q =
          a[s + 1] === a[m + 1] ? a[m] : a[s] + ((a[m] - a[s]) * (y - a[s + 1])) / (a[m + 1] - a[s + 1])
        left = max(left, ceil(min(p, q) - 1e-7))
        right = min(right, floor(max(p, q) + 1e-7))
      }
      let u = (left - ax) * du - (y - ay) * xC * inv,
        v = (left - ax) * dv + (y - ay) * xB * inv
      for (let x = left, idx = y * stride + left - origin; x <= right; x++, idx++, u += du, v += dv) {
        const t = 1 - u - v
        if (u < -0.0000001 || v < -0.0000001 || t < -0.0000001) continue
        const depth = a[A + 2] + zu * u + zv * v
        if (depth <= z[idx]) continue
        z[idx] = depth
        const r = rgb[A + 3] * t + rgb[B + 3] * u + rgb[C + 3] * v + 0.5
        const g = rgb[A + 4] * t + rgb[B + 4] * u + rgb[C + 4] * v + 0.5
        const b = rgb[A + 5] * t + rgb[B + 5] * u + rgb[C + 5] * v + 0.5
        rgba[idx] = 0xff000000 | (b << 16) | (g << 8) | r
      }
    }
  }
}
export class SoftwareRenderer {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: true })
    this.dpr = 1
    this.tmp = new Matrix4()
    this.still = 0
    this.passes = []
  }
  setPixelRatio(d) {
    this.dpr = d
  }
  setClearColor() {}
  setSize(w, h) {
    this.w = max(1, w)
    this.h = max(1, h)
    this.canvas.width = Math.round(this.w * this.dpr)
    this.canvas.height = Math.round(this.h * this.dpr)
    this.passes = []
    this.still = 0
    this.lastHigh = false
  }
  getBuffer(high) {
    const slot = high ? 1 : 0
    if (this.passes[slot]) return this.passes[slot]
    const res = min(
      high ? this.dpr * 2 : min(1.12, this.dpr),
      sqrt((high ? 3720000 : 660000) / (this.w * this.h)),
    )
    const w = max(1, Math.round(this.w * res)),
      h = max(1, Math.round(this.h * res))
    const direct = w === this.canvas.width && h === this.canvas.height
    const surface = direct ? null : document.createElement('canvas')
    const ctx = direct ? this.ctx : surface.getContext('2d', { alpha: true })
    this.passes[slot] = { w, h, stride: 0, rows: 0, surface, ctx }
    return this.passes[slot]
  }
  // The lens spans the whole rink but only the figure needs colour and
  // depth storage. Grow each pass in coarse steps, never per motion pixel.
  reserve(f, width, height) {
    if (width <= f.stride && height <= f.rows) return
    f.stride = min(f.w, max(f.stride, ceil(width / 64) * 64))
    f.rows = min(f.h, max(f.rows, ceil(height / 64) * 64))
    if (f.surface) {
      f.surface.width = f.stride
      f.surface.height = f.rows
    }
    f.img = f.ctx.createImageData(f.stride, f.rows)
    f.z = new Float32Array(f.stride * f.rows)
    f.rgba = new Uint32Array(f.img.data.buffer)
  }
  resetModel() {
    // Rebuild references to the active geometry on the next draw.
    this.layers = this.skeleton = this.pelvis = null
  }
  render(scene, camera) {
    if (!this.layers) {
      this.layers = []
      scene.traverse((m) => {
        if (m.isSkinnedMesh) this.layers.push(layer(m))
      })
      this.skeleton = this.layers[0].mesh.skeleton
      this.pelvis = this.skeleton.bones.find((b) => b.name === 'Hips')
      this.lastHigh = false
      this.still = 0
      this.palette = new Float32Array(this.skeleton.bones.length * 16)
      this.last = this.palette.slice()
    }
    const view = camera.matrixWorldInverse,
      proj = camera.projectionMatrix.elements
    const { bones, boneInverses } = this.skeleton,
      mat = this.palette
    const scale = this.h * proj[5] * 0.5
    let motion = abs((this.scale ?? 0) - scale) * 1200
    let visibleMotion = abs((this.savedScale ?? 0) - scale) * 1000
    this.scale = scale
    // MatrixWorld already contains world translation. In attached bind mode
    // model matrix and inverse bind transform cancel exactly.
    for (let i = 0; i < bones.length; i++) {
      const e = this.tmp.multiplyMatrices(view, bones[i].matrixWorld).multiply(boneInverses[i]).elements
      for (let j = 0; j < 16; j++) {
        const k = (i << 4) + j
        const amount = j >= 12 ? scale : scale * 700
        motion = max(motion, abs(e[j] - mat[k]) * amount)
        visibleMotion = max(visibleMotion, abs(e[j] - this.last[k]) * amount)
        mat[k] = e[j]
      }
    }
    let morph = 0
    for (const layer of this.layers)
      if (layer.morphs.length)
        for (const value of layer.mesh.morphTargetInfluences) morph = morph * 3.17 + value
    this.still = motion < 0.34 ? this.still + 1 : 0
    const high = this.still >= 3
    const sameFrame = this.offsetX === proj[12] && this.offsetY === proj[13]
    // A flat-to-edge change can alter only the blade material.
    const steel = this.layers.find((l) => l.mesh.name === 'Runners')?.mesh.geometry.attributes.color.version
    // Moving lights change a held pose, including the first frame after switch-off.
    const lights = this.lights?.enabled.value > 0.5 ? this.lights : null
    const lamps = lights && [lights.key.value, ...lights.colors.value, ...lights.directions.value]
    if (sameFrame && high && this.lastHigh && visibleMotion < 0.18 && this.morph === morph && this.steel === steel) {
      const sameLights = lights
        ? this.lastShow && lamps.every((v, i) => this.lastShow[i].equals(v))
        : !this.lastShow
      if (sameLights) return
    }
    if (lights) {
      if (!this.lastShow) this.lastShow = lamps.map(v => v.clone())
      else lamps.forEach((v, i) => this.lastShow[i].copy(v))
    } else this.lastShow = null
    this.offsetX = proj[12]
    this.offsetY = proj[13]
    this.steel = steel
    this.last.set(mat)
    this.savedScale = scale
    this.morph = morph
    this.lastHigh = high
    const buffer = this.getBuffer(high)
    const { w, h } = buffer
    const sx = w * 0.5 * proj[0],
      sy = -h * 0.5 * proj[5],
      ox = w * 0.5 * (1 + proj[12]) - 0.5,
      oy = h * 0.5 * (1 - proj[13]) - 0.5
    const pivot = this.tmp.multiplyMatrices(view, this.pelvis.matrixWorld).elements
    let left = w,
      right = 0,
      top = h,
      bottom = 0
    for (const l of this.layers) {
      l.visible = l.mesh.visible && project(l, mat, w, h, sx, sy, ox, oy, pivot, lights)
      if (!l.visible) continue
      left = min(left, l.x0)
      right = max(right, l.x1)
      top = min(top, l.y0)
      bottom = max(bottom, l.y1)
    }
    // Send only the figure's projected rectangle to the canvas. A small
    // transparent apron prevents stale texels at filtered crop boundaries.
    const c = this.ctx,
      W = this.canvas.width,
      H = this.canvas.height
    const x0 = max(0, floor(left) - 4),
      x1 = min(w, ceil(right) + 5)
    const y0 = max(0, floor(top) - 4),
      y1 = min(h, ceil(bottom) + 5)
    if (this.lastRect) {
      c.clearRect(...this.lastRect)
      this.lastRect = null
    }
    if (x1 <= x0 || y1 <= y0) return
    const width = x1 - x0, height = y1 - y0
    this.reserve(buffer, width, height)
    const { surface, ctx, img, z, rgba, stride } = buffer
    rgba.fill(0)
    z.fill(-1e9)
    // Keep barycentrics in screen coordinates. Only the destination
    // index changes, so sub-pixel coverage is independent of the crop.
    const origin = y0 * stride + x0
    for (const l of this.layers) {
      if (l.visible) triangles(l, buffer, origin, lights && l.inside)
    }
    const X = floor((x0 * W) / w),
      Y = floor((y0 * H) / h)
    this.lastRect = [X, Y, ceil((x1 * W) / w) - X + 1, ceil((y1 * H) / h) - Y + 1]
    ctx.putImageData(img, surface ? 0 : x0, surface ? 0 : y0, 0, 0, width, height)
    if (!surface) return
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = high ? 'high' : 'low'
    c.drawImage(
      surface,
      0,
      0,
      width,
      height,
      (x0 * W) / w,
      (y0 * H) / h,
      (width * W) / w,
      (height * H) / h,
    )
  }
}
