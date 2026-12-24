#!/usr/bin/env node
import { isSupportedNode, NODE_VERSION_LINE } from './node-version.mjs'

if (!isSupportedNode(process.versions.node)) {
  process.stderr.write(`${NODE_VERSION_LINE}\n`)
  process.exit(1)
}

await import('../src/main.ts')
