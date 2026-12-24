import { PUBLIC_ERROR_CODE, PUBLIC_ERRORS } from './public-error.ts'
import type { PublicError } from './schemas.ts'

type PathSegment = PropertyKey | { key: PropertyKey }

export type InputIssue = {
  message: string
  path?: readonly PathSegment[] | undefined
}

const INVALID_INPUT_MESSAGE = "The input does not match the tool's schema."
export const INVALID_INPUT_HINT =
  "Correct the fields named in issues. The tool's input schema lists every field and its type."

function segmentText(segment: PathSegment) {
  const key = typeof segment === 'object' ? segment.key : segment
  return typeof key === 'symbol' ? (key.description ?? '') : String(key)
}

export function issuePath(path: InputIssue['path']) {
  return (path ?? []).map(segmentText).join('.')
}

export function invalidInputError(issues: readonly InputIssue[]): PublicError {
  return {
    code: PUBLIC_ERROR_CODE.invalidInput,
    message: INVALID_INPUT_MESSAGE,
    hint: INVALID_INPUT_HINT,
    retryable: PUBLIC_ERRORS.invalid_input.retryable,
    issues: issues.map((issue) => ({
      path: issuePath(issue.path),
      message: issue.message
    }))
  }
}
