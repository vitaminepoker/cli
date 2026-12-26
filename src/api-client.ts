import { createORPCClient, ORPCError, type Client } from '@orpc/client'
import { OpenAPILink } from '@orpc/openapi-client/fetch'

import { publicErrorSchema, type Tool } from '@repo/api-contract/client'

import { internalError, type CliFailure } from './cli-error.ts'
import type { ContractRouter } from './contract-router.ts'
import type { Io } from './io.ts'
import { USER_AGENT } from './version.ts'

export type ApiResult =
  | { ok: true; output: unknown; matchesSchema: boolean }
  | { ok: false; failure: CliFailure }

class NetworkFailure extends Error {}

class UnexpectedStatus extends Error {
  readonly status: number

  constructor(status: number) {
    super()
    this.status = status
  }
}

const FIRST_SUCCESS_STATUS = 200
const FIRST_NON_SUCCESS_STATUS = 300
const FIRST_ERROR_STATUS = 400

const SERVER_ERROR_MARK = 'vitamine_server_error'

export const CHECK_ADDRESS_AND_VERSION =
  'Check that VITAMINE_API_URL names the Vitamine API, and that vitamine is up to date.'

type CallTarget = { base: URL; origin: string; key: string }

function isJsonObject(value: unknown) {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  )
}

function failure(message: string, hint?: string): ApiResult {
  return { ok: false, failure: { error: internalError(message, hint) } }
}

export async function callTool(
  io: Io,
  router: ContractRouter,
  tool: Tool,
  input: unknown,
  target: CallTarget
): Promise<ApiResult> {
  let serverFailure: CliFailure | undefined
  const link = new OpenAPILink(router, {
    url: target.base.href,
    headers: {
      authorization: `Bearer ${target.key}`,
      'user-agent': USER_AGENT
    },
    fetch: async (request, init) => {
      let response: Response
      try {
        response = await io.fetch(request, init)
      } catch {
        throw new NetworkFailure()
      }
      const { status } = response
      if (
        status < FIRST_SUCCESS_STATUS ||
        (status >= FIRST_NON_SUCCESS_STATUS && status < FIRST_ERROR_STATUS)
      ) {
        throw new UnexpectedStatus(status)
      }
      return response
    },
    customErrorResponseBodyDecoder: (body, response) => {
      const parsed = publicErrorSchema.safeParse(body)
      serverFailure = parsed.success
        ? { error: parsed.data, body }
        : {
            error: internalError(
              `The API answered with status ${response.status} in a form vitamine does not understand.`,
              'Check that VITAMINE_API_URL names the Vitamine API.'
            )
          }
      return new ORPCError(SERVER_ERROR_MARK)
    }
  })
  const call = createORPCClient<
    Client<Record<never, never>, unknown, unknown, unknown>
  >(link, { path: [...tool.path] })
  const signal = AbortSignal.timeout(io.requestTimeoutMs)
  let output: unknown
  try {
    output = await call(input, { signal })
  } catch (error) {
    if (serverFailure !== undefined)
      return { ok: false, failure: serverFailure }
    if (signal.aborted) {
      return failure(
        `No answer from ${target.origin} within ${io.requestTimeoutMs / 1000} seconds.`,
        'Try again later.'
      )
    }
    if (error instanceof UnexpectedStatus) {
      return failure(
        `The API answered with status ${error.status}, which vitamine does not follow.`,
        'Check that VITAMINE_API_URL names the Vitamine API.'
      )
    }
    if (error instanceof NetworkFailure) {
      return failure(
        `Could not reach ${target.origin}.`,
        'Check the network connection, and that VITAMINE_API_URL is right.'
      )
    }
    return failure(
      'The API answered in a form vitamine does not understand.',
      'Check that VITAMINE_API_URL names the Vitamine API.'
    )
  }
  if (!isJsonObject(output)) {
    return failure(
      'The API answered in a form vitamine does not understand.',
      CHECK_ADDRESS_AND_VERSION
    )
  }
  return {
    ok: true,
    output,
    matchesSchema: tool.outputSchema.safeParse(output).success
  }
}
