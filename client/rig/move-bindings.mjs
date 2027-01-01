// Ground poses use the main game's public state tokens. The motion controller
// still owns jump time, root travel, one-shot transitions and arm blends.
import {choreography} from '../generated/elements.mjs'
const {one,two,hands} = choreography.bindings
const folded = new Set(['low','pancake','sitbehind','broken','aframe','illusion','charlotte','I'])
export function groundPose({
  pose = 'neutral',
  foot = 'L',
  edge = 'Outside',
  arms = {},
  spin = null,
  twizzle = null,
} = {}) {
  if (pose === 'bauerLayL' || pose === 'bauerLayR') {
    if (arms.L === 'raise' && arms.R === 'raise') return pose === 'bauerLayL' ? 'bauerup' : 'bauerup~'
  }
  if (Object.hasOwn(two, pose)) return two[pose]
  if (!foot) return 'doubleglide'
  if (foot !== 'L' && foot !== 'R') throw new RangeError('Invalid supporting leg')
  const left = foot === 'L'
  const onLeg = (id) => (left ? id : id + '~')
  if (twizzle && !twizzle.single) return left ? 'twizzle~' : 'twizzle'
  if (Object.hasOwn(hands, pose)) {
    const near = arms[left ? 'R' : 'L'] === 'grab',
      across = arms[foot] === 'grab'
    return onLeg(hands[pose][across ? (near ? 2 : 1) : 0])
  }
  if (pose === 'lowback' && !spin) return onLeg('lowArch')
  if (Object.hasOwn(one, pose)) return onLeg(one[pose])
  switch (pose) {
    case 'neutral':
      if (spin) return onLeg('spin')
      if (edge === 'Outside') return left ? 'edge~' : 'edge'
      return onLeg(edge === 'Inside' ? 'inside' : 'glide')
    case 'up':
      return onLeg(spin || twizzle?.single ? 'spin' : 'uprightGlide')
    case 'low':
      return onLeg(spin ? 'sit' : 'low')
    case 'camel':
      return onLeg(spin ? 'camel' : 'arabesque')
    default:
      throw new RangeError('Invalid game pose ' + pose)
  }
}

// Select upper-body channels only. In particular, applying a standing or
// airborne pose to the legs here would silently change the support state.
export function armMask({ foot = 'L', arms = {}, air = null, spin = null, pose = 'neutral' } = {}) {
  const raised = arms.L === 'raise' && arms.R === 'raise'
  // These raised arms already use the arched shoulders of the Bauer pose.
  if (!air && raised && (pose === 'bauerLayL' || pose === 'bauerLayR')) return { L: null, R: null }
  function channel(side) {
    if (arms[side] === 'raise') return raised ? 'rippon' : side === 'L' ? 'tano' : 'tanoR'
    if (arms[side] === 'tuck') {
      if (air) return 'jump'
      if (pose === 'side' || pose === 'Y') return side === foot ? 'sitTuck' : null
      return folded.has(pose) ? 'sitTuck' : 'spin'
    }
    if (!air && spin && (pose === 'neutral' || pose === 'up') && arms[side] === 'free') return 'uprightGlide'
    return null
  }
  return { L: channel('L'), R: channel('R') }
}
