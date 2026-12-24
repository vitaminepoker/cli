import { rmSync, statSync } from 'node:fs'
import type * as FsPromises from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TEMP_FILE_PATTERN, writeCredentials } from '../credentials.ts'
import { newApiKey, tempFolder } from './fake-io.ts'

const seen = vi.hoisted(() => ({
  opens: [] as { file: string; flags: unknown; mode: unknown }[],
  renames: [] as { from: string; mode: number }[],
  events: [] as string[]
}))

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof FsPromises>()
  const { statSync: stat } = await import('node:fs')
  return {
    ...original,
    open: async (file: string, flags: unknown, mode: unknown) => {
      seen.opens.push({ file: String(file), flags, mode })
      const handle = await original.open(file, flags as string, mode as number)
      const sync = handle.sync.bind(handle)
      handle.sync = async () => {
        seen.events.push('sync')
        return sync()
      }
      return handle
    },
    rename: (from: string, to: string) => {
      seen.events.push('rename')
      seen.renames.push({ from, mode: stat(from).mode & 0o777 })
      return original.rename(from, to)
    }
  }
})

let root: string

beforeEach(() => {
  root = tempFolder()
  seen.opens.length = 0
  seen.renames.length = 0
  seen.events.length = 0
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('writing the key file', () => {
  it('refuses a file larger than the reader accepts, and writes nothing', async () => {
    const folder = path.join(root, 'vitamine')
    await expect(
      writeCredentials(path.join(folder, 'credentials.json'), {
        apiKey: newApiKey(),
        apiUrl: `https://example.test/${'a'.repeat(5000)}`
      })
    ).rejects.toMatchObject({ code: 'EFBIG' })
    expect(seen.opens).toHaveLength(0)
  })

  it('creates a new file with mode 600 and renames it only then', async () => {
    const folder = path.join(root, 'vitamine')
    const file = path.join(folder, 'credentials.json')
    await writeCredentials(file, {
      apiKey: newApiKey(),
      apiUrl: 'https://vitaminepoker.com'
    })

    expect(seen.opens).toHaveLength(1)
    const [opened] = seen.opens
    expect(opened?.flags).toBe('wx')
    expect(opened?.mode).toBe(0o600)
    expect(path.dirname(opened?.file ?? '')).toBe(folder)
    expect(opened?.file).not.toBe(file)
    expect(TEMP_FILE_PATTERN.test(path.basename(opened?.file ?? ''))).toBe(true)
    expect(seen.renames).toEqual([{ from: opened?.file, mode: 0o600 }])
    expect(seen.events).toEqual(['sync', 'rename'])
    expect(statSync(file).mode & 0o777).toBe(0o600)
  })
})
