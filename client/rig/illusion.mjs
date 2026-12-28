// Phase is measured in turns. Entry and release are blended by the spin controller.
const wings = ['UpperArm.L', 'UpperArm.R', 'Forearm.L', 'Forearm.R', 'Shoulder.L', 'Shoulder.R']

export function applyIllusion(b, bank, key, turns) {
  const mirror = key.endsWith('~'),
    suffix = mirror ? '~' : '',
    side = mirror ? -1 : 1
  const phase = 2 * Math.PI * (turns - Math.floor(turns))
  const swing = Math.sin(phase)
  const dip = (1 - Math.cos(phase)) * 0.5
  const glide = bank['glide' + suffix],
    bottom = bank['illusion' + suffix],
    camel = bank['camel' + suffix]
  for (const k in glide) {
    const q = b[k].quaternion.copy(glide[k])
    q.slerp(bottom[k], dip)
  }
  for (const k of wings) b[k].quaternion.slerp(camel[k], 0.52 * swing * swing)
  const sway = side * swing
  b.Spine.rotateY(0.03 * sway)
  b.Chest.rotateY(0.07 * sway)
  b.UpperChest.rotateZ(-0.1 * sway)
  const free = mirror ? 'L' : 'R',
    anchor = mirror ? 'R' : 'L'
  b['Thigh.' + free].rotateY(-0.14 * sway)
  b['Thigh.' + free].rotateZ(0.11 * sway)
  // Keep the skating knee long on the second and third rises. Opposite
  // rotations above and below the knee avoid pumping the blade.
  const extend = (1 - dip) * 0.119
  b['Thigh.' + anchor].rotateX(extend)
  b['Shin.' + anchor].rotateX(-2 * extend)
  b['Foot.' + anchor].rotateX(extend)
}
