import { PUBLIC_API_PATH } from '@repo/api-contract/client'

import type { Io } from './io.ts'
import { plainText, type Printer } from './output.ts'

export const DEFAULT_API_URL = 'https://vitaminepoker.com'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

type ApiUrl =
  | { ok: true; origin: string; address: string; base: URL }
  | { ok: false; message: string }

export function apiUrl(value: string | undefined): ApiUrl {
  const text = value === undefined || value === '' ? DEFAULT_API_URL : value
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return { ok: false, message: 'VITAMINE_API_URL is not a valid address.' }
  }
  if (url.username !== '' || url.password !== '') {
    return {
      ok: false,
      message: 'VITAMINE_API_URL must not hold a user name or a password.'
    }
  }
  if (url.search !== '' || url.hash !== '' || /[?#]/.test(text)) {
    return {
      ok: false,
      message: 'VITAMINE_API_URL must not hold a query (?) or a fragment (#).'
    }
  }
  const secure =
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))
  if (!secure) {
    return {
      ok: false,
      message:
        'VITAMINE_API_URL must use https, or http to 127.0.0.1, localhost or [::1].'
    }
  }
  const path = url.pathname.replace(/\/+$/, '')
  const base = new URL(url.href)
  base.pathname = `${path}${PUBLIC_API_PATH}`
  return { ok: true, origin: url.origin, address: `${url.origin}${path}`, base }
}

export function nameOtherAddress(
  io: Pick<Io, 'stderr'>,
  printer: Printer,
  address: string
) {
  if (address === DEFAULT_API_URL || !io.stderr.isTTY) return
  printer.err(
    `VITAMINE_API_URL is set, so vitamine sends its requests and your API key to ${plainText(address)}.\n`
  )
}
