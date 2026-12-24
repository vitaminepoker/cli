import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import manifest from '../../package.json' with { type: 'json' }
import { versionProblems } from '../../scripts/check-version.mjs'

const RIGHT = {
  manifest: {
    version: '1.2.3',
    repository: { url: 'git+https://github.com/example/cli.git' }
  },
  changelog: '# Changelog\n\n## 1.2.3\n\n- A line.\n',
  tag: 'v1.2.3',
  repository: 'example/cli'
}

describe('the check before a version is published', () => {
  it('passes when the tag, the version, the changelog and the address agree', () => {
    expect(versionProblems(RIGHT)).toEqual([])
  })

  it.each([
    ['another tag', { tag: 'v1.2.4' }, 'The tag v1.2.4 is not v1.2.3'],
    ['no tag', { tag: undefined }, 'The tag undefined is not v1.2.3'],
    [
      'no part in the changelog',
      { changelog: '# Changelog\n\n## 1.2.30\n' },
      'CHANGELOG.md has no part "## 1.2.3"'
    ],
    [
      'the address of another repository',
      { repository: 'example/other' },
      'is not git+https://github.com/example/other.git'
    ],
    [
      'no address in package.json',
      { manifest: { version: '1.2.3' } },
      'is not git+https://github.com/example/cli.git'
    ],
    [
      'no repository to compare with, even when the address spells that',
      {
        repository: undefined,
        manifest: {
          version: '1.2.3',
          repository: { url: 'git+https://github.com/undefined.git' }
        }
      },
      'The repository address of package.json is not'
    ],
    [
      'no repository to compare with',
      { repository: undefined, manifest: { version: '1.2.3' } },
      'The repository address of package.json is not'
    ]
  ])('stops on %s', (_label, change, text) => {
    const problems = versionProblems({ ...RIGHT, ...change })

    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain(text)
  })

  it('has a part of the changelog for the version of this code', () => {
    const changelog = readFileSync(
      path.join(import.meta.dirname, '../../CHANGELOG.md'),
      'utf8'
    )

    expect(changelog.split('\n')).toContain(`## ${manifest.version}`)
  })

  it('has the version of this code in the readme, where a player compares the bytes', () => {
    const readme = readFileSync(
      path.join(import.meta.dirname, '../../README.md'),
      'utf8'
    )

    expect(readme).toContain(
      `npm pack @vitaminepoker/cli@${manifest.version}\n`
    )
    expect(readme).toContain(
      `tar -xzf vitaminepoker-cli-${manifest.version}.tgz`
    )
    expect(readme).toContain(`here \`v${manifest.version}\``)
  })
})
