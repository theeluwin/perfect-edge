// Share a shader program across surfaces with identical shading. The limbs
// require only view-space depth; the hair and face require only normals.
import * as T from 'three'
export function flatSurface(mesh, center) {
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const kind =
    {
      FaceBase: 'face',
      Hair: 'hair',
      Twintails: 'hair',
      SkinSurface: 'light',
      Shirt: 'light',
      Expression: 'eyes',
      Runners: 'metal',
    }[mesh.name] ?? 'dark'
  mat.name = mesh.name
  mat.customProgramCacheKey = () => 'flat-' + kind
  mesh.material = mat
  if (kind === 'eyes' || kind === 'metal') return
  mat.onBeforeCompile = (shader) => {
    const normal = kind === 'face' || kind === 'hair'
    const value = normal ? 'varying vec3 iceN;\n' : 'varying float iceDepth;\n'
    const hook = normal ? '#include <defaultnormal_vertex>' : '#include <project_vertex>'
    const assign = normal ? 'iceN = transformedNormal;' : 'iceDepth = mvPosition.z;'
    shader.vertexShader = value + shader.vertexShader.replace(hook, hook + '\n' + assign)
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
    if (!normal) shader.uniforms.iceCenter = center
    shader.fragmentShader =
      (normal ? '' : 'uniform float iceCenter;\n') +
      value +
      shader.fragmentShader.replace('#include <opaque_fragment>', shade + '\n#include <opaque_fragment>')
  }
}
