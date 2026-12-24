import type { Tool } from '@repo/api-contract/client'

export function commandPath(tool: Tool): readonly string[] {
  const [noun, ...rest] = tool.path
  const shown = tool.meta.cli?.noun ?? noun
  return shown === undefined ? rest : [shown, ...rest]
}
