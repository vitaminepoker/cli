const LONGER_THAN_KEY_PREFIX = /vit_[A-Za-z0-9_-]{9,}/g
const REDACTED = 'vit_[redacted]'
const MIN_SECRET_LENGTH = 8

export function withoutKey(text: string, key: string | undefined) {
  if (key === undefined || key.length < MIN_SECRET_LENGTH) return text
  return text.split(key).join(REDACTED)
}

export function withoutKeyShapes(text: string, key: string | undefined) {
  return withoutKey(text, key).replace(LONGER_THAN_KEY_PREFIX, REDACTED)
}
