import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * @param {{
 *   manifest: { version?: string, repository?: { url?: string } },
 *   changelog: string,
 *   tag: string | undefined,
 *   repository: string | undefined
 * }} version
 */
export function versionProblems({ manifest, changelog, tag, repository }) {
  const problems = []
  const { version } = manifest
  if (tag !== `v${version}`) {
    problems.push(
      `The tag ${tag} is not v${version}, the version of package.json.`
    )
  }
  if (!changelog.split('\n').includes(`## ${version}`)) {
    problems.push(`CHANGELOG.md has no part "## ${version}".`)
  }
  const address = `git+https://github.com/${repository}.git`
  if (repository === undefined || manifest.repository?.url !== address) {
    problems.push(`The repository address of package.json is not ${address}.`)
  }
  return problems
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.join(import.meta.dirname, '..')
  const problems = versionProblems({
    manifest: JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')),
    changelog: readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'),
    tag: process.env.GITHUB_REF_NAME,
    repository: process.env.GITHUB_REPOSITORY
  })
  for (const problem of problems) console.error(problem)
  process.exitCode = problems.length === 0 ? 0 : 1
}
