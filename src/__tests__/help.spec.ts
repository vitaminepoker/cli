import { describe, expect, it } from 'vitest'

import { runVitamine } from './fake-io.ts'

describe('the help text', () => {
  it.each([
    [['--help']],
    [['account', 'get', '--help']],
    [['whoami', '--help']],
    [['import', '--help']],
    [['login', '--help']],
    [['help', 'exit-codes']],
    [['help', 'environment']],
    [['help', 'records']]
  ])('of %j', async (argv) => {
    const result = await runVitamine(argv)

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe('')
    expect(result.stdout).toMatchSnapshot()
  })

  it('vitamine help <command> prints the help of that command', async () => {
    const direct = await runVitamine(['account', 'get', '--help'])
    const viaHelp = await runVitamine(['help', 'account', 'get'])
    const viaAlias = await runVitamine(['help', 'whoami'])

    expect(viaHelp.stdout).toBe(direct.stdout)
    expect(viaAlias.exitCode).toBe(0)
    expect(viaAlias.stdout).toContain('Alias of: vitamine account get')
  })

  it.each([70, 120])(
    'wraps the help at a terminal width of %i',
    async (columns) => {
      const result = await runVitamine(['account', 'get', '--help'], {
        stdoutTTY: true,
        columns
      })
      const lines = result.stdout.split('\n')
      const longest = Math.max(...lines.map((line) => line.length))

      expect(longest).toBeLessThanOrEqual(columns)
      expect(longest).toBeGreaterThan(columns - 15)
      expect(result.stdout.replace(/\n {2}/g, ' ')).toContain(
        'Exit codes: 0 done, 1 failure, 2 invalid input, 3 no valid API key, 4 limit reached, 5 not found, 6 request too large, 7 format not supported, 8 conflict.'
      )
    }
  )
})
