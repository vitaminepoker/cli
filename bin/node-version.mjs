export const MINIMUM_NODE_MAJOR = 24

export const NODE_VERSION_LINE =
  'vitamine needs Node 24 or newer. Install it from https://nodejs.org, then run vitamine again.'

/** @param {string} version */
export function isSupportedNode(version) {
  return Number(version.split('.')[0]) >= MINIMUM_NODE_MAJOR
}
