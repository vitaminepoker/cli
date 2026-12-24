import manifest from '../package.json' with { type: 'json' }

import { CLI_USER_AGENT_PREFIX } from '@repo/api-contract/client'

export const CLI_VERSION = manifest.version

export const USER_AGENT = `${CLI_USER_AGENT_PREFIX}${CLI_VERSION}`
