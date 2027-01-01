// The arena keeps its original flat colours. For exhibitions both renderers
// use the same material response, in linear RGB and camera space.
import * as T from 'three'

const flat = { kind: 'flat' }
const hair = { kind: 'hair', ambient: 0.37, gloss: 0.115, power: 36, rim: 0.34 }
const cloth = { kind: 'dark', ambient: 0.53, gloss: 0.015, power: 12, rim: 0.19 }
const finishes = {
  FaceBase: { kind: 'face', ambient: 0.55, gloss: 0.025, power: 16, rim: 0.09 },
  SkinSurface: { kind: 'light', ambient: 0.74, gloss: 0.006, power: 12, rim: 0.095 },
  Shirt: { kind: 'light', ambient: 0.55, gloss: 0.019, power: 16, rim: 0.28 },
  Trousers: { ...cloth, rim: 0.24 },
  Skirt: { ...cloth, lining: 0.34 },
  Hair: hair,
  Twintails: hair,
  Expression: flat,
  Runners: flat,
}
export function finishFor(name) {
  return finishes[name] ?? cloth
}

// The sleeve and leg end caps intentionally overlap. Fade local curvature
// at their junctions so a bend never exposes a bright socket.
// One byte per affected vertex, shared by both renderers and all poses.
function jointMask(mesh) {
  const arms = mesh.name === 'Shirt' || mesh.name === 'SkinSurface'
  if (!arms && mesh.name !== 'Trousers') return false
  const p = mesh.geometry.attributes.position
  const weights = new Uint8Array(p.count)
  const fade = (d, range) => {
    const t = Math.min(1, Math.max(0, (Math.abs(d) / range - .32) / .68))
    return 1 - t * t * (3 - 2 * t)
  }
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i)
    const joint = arms
      ? Math.max(fade(x - 88, 68) * fade(y - 875, 78), fade(x - 107, 59) * fade(y - 761, 70))
      : Math.max(fade(y - 613, 98), fade(y - 366, 92))
    weights[i] = Math.round(255 * (1 - joint))
  }
  mesh.geometry.setAttribute('iceWeight', new T.BufferAttribute(weights, 1, true))
  return true
}

const lighting = `
  uniform float iceShow;
  uniform vec3 iceKey, iceColors[4], iceDirections[4];
`
// Keep in sync with the vertex lighting in software.mjs. The skater has
// double-sided panels, so orient their normals toward the orthographic camera.
function exhibition({ kind, ambient, gloss, power, rim, lining }, joints) {
  return `
    vec3 n = iceN * inversesqrt(max(1e-10, dot(iceN, iceN)));
    if (n.z < 0.) n = -n;
    ${joints ? `
    vec3 broad = normalize(vec3(iceOffset * vec2(.007, .0017), 1.));
    n = normalize(mix(broad, n, .48 * iceResponse));
    ` : ''}
    float k = dot(n, iceKey);
    float shade = 1. - smoothstep(-.32, 1., k);
    outgoingLight *= vec3(1.18, 1.14, 1.11) - (1.18 - ${ambient}) * shade * vec3(1., .87, .63);
    vec3 h = normalize(iceKey + vec3(0., 0., 1.));
    float gloss = clamp(dot(n, h), 0., 1.);
    ${kind === 'hair' ? `
    vec3 strand = iceFlow.xyz * inversesqrt(max(1e-10, dot(iceFlow.xyz, iceFlow.xyz)));
    float along = dot(strand, h);
    float shine = ${gloss} * iceFlow.w * gloss * gloss * pow(max(0., 1. - along * along), ${power}.);` : `
    float shine = ${gloss} * pow(gloss, ${power}.);`}
    outgoingLight += shine * vec3(1., .95, .88);
    float edge = 1. - n.z;
    vec3 spill = vec3(0.);
    for (int i = 0; i < 4; i++) {
      float incidence = max(0., dot(n, iceDirections[i]));
      spill += iceColors[i] * (incidence * incidence);
    }
    outgoingLight += ${rim} * (.24 + .76 * edge) * spill;
    ${lining ? `if (!gl_FrontFacing) outgoingLight *= ${lining};` : ''}
  `
}

export function flatSurface(mesh, center, lights) {
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const finish = finishFor(mesh.name)
  const { kind } = finish
  mat.name = mesh.name
  mesh.material = mat
  if (kind === 'flat') return
  const joints = lights && jointMask(mesh)
  const variant = joints ? '-' + mesh.name : finish.lining ? '-lined' : ''
  mat.customProgramCacheKey = () => 'flat-' + kind + (lights ? '-gala' + variant : '')
  mat.onBeforeCompile = (shader) => {
    const normal = kind === 'face' || kind === 'hair'
    let value = ''
    if (normal || lights) {
      value += 'varying vec3 iceN;\n'
      const hook = '#include <defaultnormal_vertex>'
      let assign = 'iceN = transformedNormal;'
      if (lights && kind === 'hair') {
        shader.vertexShader = 'attribute vec4 iceStrand;\n' + shader.vertexShader
        value += 'varying vec4 iceFlow;\n'
        assign += ' iceFlow = vec4(normalMatrix * mat3(skinMatrix) * iceStrand.xyz, iceStrand.w);'
      }
      if (joints) {
        // A single broad light field travels with the skater. Both sides
        // of a joint use the same position even when their normals oppose.
        shader.uniforms.icePivot = { value: mesh.skeleton.bones.find(b => b.name === 'Hips').matrixWorld }
        shader.vertexShader = 'attribute float iceWeight;\nuniform mat4 icePivot;\n' + shader.vertexShader
        value += 'varying float iceResponse;\nvarying vec2 iceOffset;\n'
        assign += ' iceResponse = iceWeight;'
      }
      shader.vertexShader = shader.vertexShader.replace(hook, hook + '\n' + assign)
    }
    if (!normal) {
      value += 'varying float iceDepth;\n'
      const hook = '#include <project_vertex>'
      const offset = joints ? '\niceOffset = mvPosition.xy - (viewMatrix * icePivot[3]).xy;' : ''
      shader.vertexShader = shader.vertexShader.replace(hook, hook + '\niceDepth = mvPosition.z;' + offset)
      shader.uniforms.iceCenter = center
    }
    shader.vertexShader = value + shader.vertexShader
    const shade = normal
      ? `
      vec3 n = normalize(iceN);
      float k = dot(n.z < 0. ? -n : n, vec3(-.356, .58, .731));
      float shade = 1. - smoothstep(-.006, .124, k);
      float a = 1. - shade * ${kind === 'face' ? '.085' : '.275'};
      outgoingLight *= vec3(a, a + .034 * shade, a + .095 * shade);
    `
      : `
      float reach = iceDepth - iceCenter;
      float rear = 1. - smoothstep(-135., 85., reach);
      float depth = rear * ${kind === 'light' ? '.15' : '.32'};
      outgoingLight *= vec3(1.) - depth * vec3(1., .82, .6);
      ${kind === 'dark' ? 'outgoingLight += vec3(.005, .007, .013) * smoothstep(-90., 138., reach);' : ''}
    `
    let apply = shade
    if (lights) {
      Object.assign(shader.uniforms, {
        iceShow: lights.enabled, iceKey: lights.key,
        iceColors: lights.colors, iceDirections: lights.directions,
      })
      const show = exhibition(finish, joints)
      apply = normal ? `if (iceShow > .5) { ${show} } else { ${shade} }` : `${shade} if (iceShow > .5) { ${show} }`
    }
    shader.fragmentShader =
      (normal ? '' : 'uniform float iceCenter;\n') + (lights ? lighting : '') +
      value +
      shader.fragmentShader.replace('#include <opaque_fragment>', apply + '\n#include <opaque_fragment>')
  }
}
