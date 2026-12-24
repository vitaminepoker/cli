import { describe, expect, it } from 'vitest'

import { accountFor, newApiKey, okServer, runVitamine } from './fake-io.ts'

describe('the number of requests', () => {
  it.each([
    [['whoami']],
    [['account', 'get']],
    [['whoami', '--format', 'table']]
  ])('%j sends exactly one request', async (argv) => {
    const key = newApiKey()
    const result = await runVitamine(argv, {
      env: { VITAMINE_API_KEY: key },
      fetch: okServer(accountFor(key)),
      stdoutTTY: true
    })

    expect(result.exitCode).toBe(0)
    expect(result.requests).toHaveLength(1)
  })

  it.each([
    [['--help']],
    [['--version']],
    [['whoami', '--help']],
    [['commands']],
    [['commands', '--json']],
    [['help']],
    [['help', 'exit-codes']],
    [['help', 'environment']],
    [['help', 'records']]
  ])('%j sends none, even with a key', async (argv) => {
    const key = newApiKey()
    const result = await runVitamine(argv, {
      env: { VITAMINE_API_KEY: key },
      fetch: okServer(accountFor(key))
    })

    expect(result.exitCode).toBe(0)
    expect(result.requests).toHaveLength(0)
  })
})
