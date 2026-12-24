import { homedir } from 'node:os'

import { contract } from '@repo/api-contract/client'

import { REQUEST_TIMEOUT_MS } from './io.ts'
import { run } from './run.ts'

function homeFolder() {
  try {
    return homedir()
  } catch {
    return ''
  }
}

process.exitCode = await run(
  process.argv.slice(2),
  {
    stdin: { stream: process.stdin, isTTY: process.stdin.isTTY === true },
    stdout: {
      write: (text) => process.stdout.write(text),
      isTTY: process.stdout.isTTY === true,
      columns: process.stdout.isTTY ? process.stdout.columns : undefined
    },
    stderr: {
      write: (text) => process.stderr.write(text),
      isTTY: process.stderr.isTTY === true,
      columns: process.stderr.isTTY ? process.stderr.columns : undefined
    },
    promptOutput: process.stderr,
    env: process.env,
    homeDir: homeFolder(),
    platform: process.platform,
    fetch: (request, init) => fetch(request, init),
    requestTimeoutMs: REQUEST_TIMEOUT_MS
  },
  contract
)
