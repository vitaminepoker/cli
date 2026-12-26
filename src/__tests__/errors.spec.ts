import { describe, expect, it } from 'vitest'

import { publicErrorSchema } from '@repo/api-contract/client'

import {
  accountFor,
  ANSI,
  jsonResponse,
  newApiKey,
  runVitamine,
  type FakeFetch
} from './fake-io.ts'

function keyEnv() {
  return { VITAMINE_API_KEY: newApiKey() }
}

function errorOf(stderr: string) {
  return publicErrorSchema.parse(JSON.parse(stderr))
}

const refusalBody = {
  code: 'unauthorized',
  message: 'The API key is not valid.',
  hint: 'Send your API key as "Authorization: Bearer <key>". Create a key on the API keys page, /app/connect/keys.',
  retryable: false
}

describe('errors of a contract command', () => {
  it.each([
    ['no variable', {}],
    ['an empty variable', { VITAMINE_API_KEY: '' }]
  ])(
    'refuses with exit code 3 and sends no request with %s',
    async (_label, env) => {
      const result = await runVitamine(['whoami'], { env })

      expect(result.exitCode).toBe(3)
      expect(result.requests).toHaveLength(0)
      expect(result.stdout).toBe('')
      const error = errorOf(result.stderr)
      expect(error.code).toBe('unauthorized')
      expect(error.hint).toBe(
        'Set VITAMINE_API_KEY to your API key, or run vitamine login. Create a key on the API keys page, /app/connect/keys.'
      )
      expect(result.stderr.trimEnd().split('\n')).toHaveLength(1)
    }
  )

  it.each([
    ['a short key', () => 'vit_abc'],
    ['a key with a space', () => ` ${newApiKey()}`],
    [
      'a key with a line break',
      () => `${newApiKey().slice(0, 30)}\n${newApiKey().slice(4, 17)}`
    ],
    ['a key of another service', () => `sk_${newApiKey().slice(4)}`]
  ])(
    'refuses %s with exit code 3, sends no request, and never prints it',
    async (_label, makeKey) => {
      const key = makeKey()
      const result = await runVitamine(['whoami'], {
        env: { VITAMINE_API_KEY: key }
      })

      expect(result.exitCode).toBe(3)
      expect(result.requests).toHaveLength(0)
      expect(errorOf(result.stderr).code).toBe('unauthorized')
      for (const part of key.trim().split('\n')) {
        expect(result.stderr).not.toContain(part)
      }
    }
  )

  it('prints the server body of a 401 unchanged on standard error, exit code 3', async () => {
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(refusalBody, 401)
    })

    expect(result.exitCode).toBe(3)
    expect(result.stdout).toBe('')
    expect(result.stderr).toBe(`${JSON.stringify(refusalBody)}\n`)
  })

  it('keeps an added field of the server error body', async () => {
    const body = { ...refusalBody, requestId: 'req_1' }
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(body, 401)
    })

    expect(JSON.parse(result.stderr)).toEqual(body)
  })

  it('prints two readable lines for a refusal at a terminal, with no colour when standard error is a pipe', async () => {
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(refusalBody, 401),
      stdoutTTY: true
    })

    expect(result.exitCode).toBe(3)
    expect(result.stdout).toBe('')
    expect(result.stderr).toBe(
      [
        'Error: The API key is not valid. [unauthorized]',
        'Hint: Send your API key as "Authorization: Bearer <key>". Create a key on the API keys page, /app/connect/keys.',
        ''
      ].join('\n')
    )
  })

  it('prints the request id of a server error as a third line at a terminal, and keeps it in the JSON line', async () => {
    const requestId = '0b9b0a52-4d6f-4f3e-9c55-3a1d8f2e7c10'
    const body = {
      code: 'limit_reached',
      message: 'A limit of this API key is reached.',
      hint: 'Wait one minute, then call again.',
      retryable: true,
      requestId
    }

    const atTerminal = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(body, 429),
      stdoutTTY: true
    })
    const inPipe = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(body, 429)
    })

    expect(atTerminal.exitCode).toBe(4)
    expect(atTerminal.stderr).toBe(
      [
        'Error: A limit of this API key is reached. [limit_reached]',
        'Hint: Wait one minute, then call again.',
        `Request id: ${requestId}`,
        ''
      ].join('\n')
    )
    expect(inPipe.exitCode).toBe(4)
    expect(JSON.parse(inPipe.stderr)).toEqual(body)
  })

  it('prints the wait of a limit refusal as its own line at a terminal, and keeps it in the JSON line', async () => {
    const body = {
      code: 'limit_reached',
      message: 'A limit of this account is reached.',
      hint: 'Call again after the seconds in retryAfterSeconds.',
      retryable: true,
      retryAfterSeconds: 5
    }

    const atTerminal = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(body, 429),
      stdoutTTY: true
    })
    const inPipe = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(body, 429)
    })

    expect(atTerminal.exitCode).toBe(4)
    expect(atTerminal.stderr).toBe(
      [
        'Error: A limit of this account is reached. [limit_reached]',
        'Hint: Call again after the seconds in retryAfterSeconds.',
        'Retry after: 5 seconds',
        ''
      ].join('\n')
    )
    expect(inPipe.exitCode).toBe(4)
    expect(JSON.parse(inPipe.stderr)).toEqual(body)
  })

  it('colours the error label when standard error is a terminal', async () => {
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(refusalBody, 401),
      stdoutTTY: true,
      stderrTTY: true
    })

    expect(result.stderr).toContain(ANSI)
  })

  it('answers a 500 with exit code 1 and the server body', async () => {
    const body = {
      code: 'internal',
      message: 'The server failed.',
      retryable: true
    }
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(body, 500)
    })

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(JSON.parse(result.stderr)).toEqual(body)
  })

  it.each([
    ['invalid_input', 400, 2],
    ['limit_reached', 429, 4],
    ['not_found', 404, 5],
    ['payload_too_large', 413, 6]
  ])(
    'maps the server code %s to its exit code',
    async (code, status, exitCode) => {
      const result = await runVitamine(['whoami'], {
        env: keyEnv(),
        fetch: () =>
          jsonResponse({ code, message: 'No.', retryable: false }, status)
      })

      expect(result.exitCode).toBe(exitCode)
      expect(errorOf(result.stderr).code).toBe(code)
    }
  )

  it('prints a code it does not know, exits with 1, and keeps the server retryable value', async () => {
    const body = {
      code: 'gone_for_good',
      message: 'Already gone.',
      retryable: true
    }
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => jsonResponse(body, 410)
    })

    expect(result.exitCode).toBe(1)
    expect(JSON.parse(result.stderr)).toEqual(body)
  })

  it('answers a network failure with exit code 1 and retryable true', async () => {
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () => Promise.reject(new TypeError('fetch failed'))
    })

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    const error = errorOf(result.stderr)
    expect(error).toMatchObject({ code: 'internal', retryable: true })
    expect(error.message).toBe('Could not reach https://vitaminepoker.com.')
  })

  it('answers a timeout with exit code 1 and retryable true', async () => {
    const hang: FakeFetch = (request) =>
      new Promise((_resolve, reject) => {
        request.signal.addEventListener('abort', () => {
          reject(new Error('aborted'))
        })
      })
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: hang,
      requestTimeoutMs: 50
    })

    expect(result.exitCode).toBe(1)
    const error = errorOf(result.stderr)
    expect(error).toMatchObject({ code: 'internal', retryable: true })
    expect(error.message).toBe(
      'No answer from https://vitaminepoker.com within 0.05 seconds.'
    )
  })

  it.each<[string, FakeFetch]>([
    [
      'an HTML page with status 200',
      () =>
        new Response('<html>proxy</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' }
        })
    ],
    [
      'an HTML page with status 502',
      () =>
        new Response('<html>bad gateway</html>', {
          status: 502,
          headers: { 'content-type': 'text/html' }
        })
    ],
    [
      'broken JSON with status 200',
      () =>
        new Response('{"id":', {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    ],
    ['a JSON list with status 200', () => jsonResponse([{ ok: true }])],
    ['a JSON text with status 200', () => jsonResponse('ok')],
    ['a JSON null with status 200', () => jsonResponse(null)],
    ['an empty body with status 200', () => new Response('')],
    ['no body with status 204', () => new Response(null, { status: 204 })],
    [
      'a plain text with status 200',
      () =>
        new Response('{"ok":true}', {
          headers: { 'content-type': 'text/plain' }
        })
    ],
    [
      'the fields of a form with status 200',
      () => new Response(new URLSearchParams({ ok: 'true' }))
    ],
    [
      'JSON as a file to save, with status 200',
      () =>
        new Response('{"ok":true}', {
          headers: {
            'content-type': 'application/json',
            'content-disposition': 'attachment; filename="answer.json"'
          }
        })
    ],
    [
      'JSON that is not a public error with status 401',
      () => jsonResponse({ error: 'nope' }, 401)
    ],
    [
      'a redirect',
      () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://example.test/login' }
        })
    ]
  ])('answers %s with exit code 1 and internal', async (_label, fetch) => {
    const result = await runVitamine(['whoami'], { env: keyEnv(), fetch })

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(errorOf(result.stderr).code).toBe('internal')
  })

  it.each([300, 302, 307, 399])(
    'refuses a %i answer even when its body is a valid account',
    async (status) => {
      const env = keyEnv()
      const result = await runVitamine(['whoami'], {
        env,
        fetch: () => jsonResponse(accountFor(env.VITAMINE_API_KEY), status)
      })

      expect(result.exitCode).toBe(1)
      expect(result.stdout).toBe('')
      expect(errorOf(result.stderr)).toMatchObject({
        code: 'internal',
        message: `The API answered with status ${status}, which vitamine does not follow.`
      })
    }
  )

  it('escapes C1 control characters of a server error in JSON, keeping the same value', async () => {
    const message = 'Bad\u009b2J'
    const result = await runVitamine(['whoami'], {
      env: keyEnv(),
      fetch: () =>
        jsonResponse({ code: 'unauthorized', message, retryable: false }, 401)
    })

    expect(result.stderr).not.toContain('\u009b')
    expect(errorOf(result.stderr).message).toBe(message)
  })

  it('cleans control characters of a server error at a terminal', async () => {
    const result = await runVitamine(['whoami'], {
      env: { ...keyEnv(), NO_COLOR: '1' },
      fetch: () =>
        jsonResponse(
          {
            code: 'unauthorized',
            message: 'Bad\u001b[2Jkey\u009b',
            hint: 'Try\u0007 again',
            retryable: false
          },
          401
        ),
      stdoutTTY: true,
      stderrTTY: true
    })

    expect(result.exitCode).toBe(3)
    expect(result.stderr).toBe(
      'Error: Bad?[2Jkey? [unauthorized]\nHint: Try? again\n'
    )
  })
})

describe('usage errors', () => {
  it.each([
    [['nope']],
    [['whoami', '--nope']],
    [['--nope']],
    [['whoami', 'extra']],
    [['whoami', '--json', '--format', 'table']],
    [['whoami', '--format', 'xml']],
    [['account']],
    [[]],
    [['help', 'nope']],
    [['help', '__proto__']],
    [['help', 'hasOwnProperty']],
    [['help', 'constructor']]
  ])('%j exits with 2 and sends no request', async (argv) => {
    const result = await runVitamine(argv, { env: keyEnv() })

    expect(result.exitCode).toBe(2)
    expect(result.requests).toHaveLength(0)
    expect(result.stdout).toBe('')
  })

  it.each([[['--help']], [['-h']], [['whoami', '--help']], [['help']]])(
    '%j exits with 0 and prints help on standard output',
    async (argv) => {
      const result = await runVitamine(argv)

      expect(result.exitCode).toBe(0)
      expect(result.stdout).toContain('Usage: vitamine')
      expect(result.stderr).toBe('')
    }
  )

  it.each([[['--version']], [['-V']]])(
    '%j prints the version and exits with 0',
    async (argv) => {
      const result = await runVitamine(argv)

      expect(result.exitCode).toBe(0)
      expect(result.stdout).toMatch(/^\d+\.\d+\.\d+\n$/)
    }
  )
})
