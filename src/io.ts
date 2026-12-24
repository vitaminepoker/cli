import type { Readable, Writable } from 'node:stream'

export type OutputStream = {
  write: (text: string) => void
  isTTY: boolean
  columns?: number | undefined
}

export type InputStream = {
  stream: Readable
  isTTY: boolean
}

export type Io = {
  stdin: InputStream
  stdout: OutputStream
  stderr: OutputStream
  promptOutput: Writable
  env: Readonly<Record<string, string | undefined>>
  homeDir: string
  platform: NodeJS.Platform
  fetch: (request: Request, init?: RequestInit) => Promise<Response>
  requestTimeoutMs: number
}

export const REQUEST_TIMEOUT_MS = 30_000
