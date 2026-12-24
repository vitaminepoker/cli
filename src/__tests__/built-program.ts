import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import {
  build,
  NOTICES_FILE,
  PROGRAM_FILE,
  START_FILE
} from '../../scripts/build.mjs'

export type ProgramFiles = {
  start: string
  program: string
  notices: string
  packages: readonly string[]
  remove: () => void
}

export async function buildProgramFiles(): Promise<ProgramFiles> {
  const folder = mkdtempSync(path.join(tmpdir(), 'vitamine-build-'))
  const { packages } = await build(folder)
  return {
    start: path.join(folder, START_FILE),
    program: path.join(folder, PROGRAM_FILE),
    notices: path.join(folder, NOTICES_FILE),
    packages,
    remove: () => rmSync(folder, { recursive: true, force: true })
  }
}
