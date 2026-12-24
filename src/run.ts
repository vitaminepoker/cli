import { CommanderError } from 'commander'

import { FAILURE_EXIT_CODE } from './cli-error.ts'
import type { ContractRouter } from './contract-router.ts'
import { UnsupportedFieldError } from './flags.ts'
import type { Io } from './io.ts'
import { buildProgram } from './program.ts'
import type { RunState } from './run-state.ts'

const USAGE_EXIT_CODE = 2

export async function run(
  argv: readonly string[],
  io: Io,
  router: ContractRouter
): Promise<number> {
  const state: RunState = { exitCode: 0 }
  let program
  try {
    program = buildProgram(io, router, state)
  } catch (error) {
    if (error instanceof UnsupportedFieldError) {
      io.stderr.write(`${error.message}\n`)
      return FAILURE_EXIT_CODE
    }
    throw error
  }
  try {
    await program.parseAsync([...argv], { from: 'user' })
  } catch (error) {
    if (error instanceof CommanderError) {
      return error.exitCode === 0 ? 0 : USAGE_EXIT_CODE
    }
    throw error
  }
  return state.exitCode
}
