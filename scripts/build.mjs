import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { rolldown } from 'rolldown'

const ROOT = path.join(import.meta.dirname, '..')

export const START_FILE = 'vitamine.mjs'
export const PROGRAM_FILE = 'main.mjs'
export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt'

const PROGRAM_SOURCE = '../src/main.ts'
const LICENCE_FILE = /^(licen[cs]e|copying|notice)(\.|$)/i
const PERMISSIVE = new Set([
  'MIT',
  'ISC',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '(MIT OR CC0-1.0)'
])

/** @param {string} id */
function packageFolder(id) {
  const file = id.replace(/^\0/, '').replace(/\?.*$/, '')
  const marker = `${path.sep}node_modules${path.sep}`
  const at = file.lastIndexOf(marker)
  if (at < 0) return undefined
  const start = at + marker.length
  const [scope = '', name = ''] = file.slice(start).split(path.sep)
  return (
    file.slice(0, start) +
    (scope.startsWith('@') ? path.join(scope, name) : scope)
  )
}

/** @param {string} folder */
export function noticeOf(folder) {
  const manifest = JSON.parse(
    readFileSync(path.join(folder, 'package.json'), 'utf8')
  )
  const { name, version, license } = manifest
  if (!PERMISSIVE.has(license)) {
    throw new Error(
      `${name}@${version}: the licence ${license} is not on the list of scripts/build.mjs.`
    )
  }
  const files = readdirSync(folder)
    .filter((file) => LICENCE_FILE.test(file))
    .sort()
  if (files.length === 0) {
    throw new Error(`${name}@${version} has no licence file to carry.`)
  }
  const texts = files.map((file) =>
    readFileSync(path.join(folder, file), 'utf8')
      .replaceAll('\r\n', '\n')
      .trim()
  )
  return {
    name,
    version,
    text: [`${name} ${version} (${license})`, '', ...texts].join('\n')
  }
}

/** @param {readonly string[]} moduleIds */
function thirdPartyNotices(moduleIds) {
  const folders = new Set(
    moduleIds.map(packageFolder).filter((folder) => folder !== undefined)
  )
  if (moduleIds.some((id) => id.includes('rolldown/runtime'))) {
    folders.add(
      path.dirname(path.dirname(fileURLToPath(import.meta.resolve('rolldown'))))
    )
  }
  return [...folders].map(noticeOf).sort((a, b) => (a.name < b.name ? -1 : 1))
}

/** @param {string} outDir */
export async function build(outDir) {
  const out = path.resolve(outDir)
  mkdirSync(out, { recursive: true })
  const common = /** @type {const} */ ({
    cwd: ROOT,
    platform: 'node',
    tsconfig: path.join(ROOT, 'tsconfig.json')
  })

  const program = await rolldown({ ...common, input: 'src/main.ts' })
  const { output } = await program.write({
    file: path.join(out, PROGRAM_FILE),
    format: 'esm',
    codeSplitting: false,
    banner: `// The licences of the third-party code in this file: ${NOTICES_FILE}`
  })
  await program.close()

  const start = await rolldown({
    ...common,
    input: 'bin/vitamine.mjs',
    plugins: [
      {
        name: 'the-built-program',
        resolveId: (source) =>
          source === PROGRAM_SOURCE
            ? { id: `./${PROGRAM_FILE}`, external: true }
            : null
      }
    ]
  })
  await start.write({ file: path.join(out, START_FILE), format: 'esm' })
  await start.close()

  const moduleIds = output.flatMap((chunk) =>
    chunk.type === 'chunk' ? chunk.moduleIds : []
  )
  const notices = thirdPartyNotices(moduleIds)
  writeFileSync(
    path.join(out, NOTICES_FILE),
    [
      'vitamine contains code of the packages below, each under its own licence.',
      ...notices.map(({ text }) => `${'-'.repeat(72)}\n${text}`)
    ].join('\n\n') + '\n'
  )
  return { packages: notices.map(({ name }) => name), moduleIds }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await build(process.argv[2] ?? path.join(ROOT, 'dist'))
}
