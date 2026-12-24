export const DETECTED_FORMAT = {
  pokerstars: 'pokerstars',
  otherSite: 'other_site',
  unknown: 'unknown'
} as const

export type DetectedFormat =
  (typeof DETECTED_FORMAT)[keyof typeof DETECTED_FORMAT]

export const OTHER_SITE = {
  ggpoker: 'ggpoker',
  winamax: 'winamax',
  partypoker: 'partypoker',
  pacific888: '888poker',
  ipoker: 'ipoker',
  wpn: 'wpn',
  fullTilt: 'full_tilt'
} as const

export type OtherSite = (typeof OTHER_SITE)[keyof typeof OTHER_SITE]

export type FormatDetection =
  | { format: typeof DETECTED_FORMAT.pokerstars }
  | { format: typeof DETECTED_FORMAT.otherSite; site: OtherSite }
  | { format: typeof DETECTED_FORMAT.unknown }

const DETECTION_LINE_COUNT = 5

const POKERSTARS_LINE = /^PokerStars (?:[\w']+ )*(?:Hand|Game) #\d+: /

const OTHER_SITE_LINES: readonly [RegExp, OtherSite][] = [
  [/^Poker Hand #[A-Z]{2}\d+: /, OTHER_SITE.ggpoker],
  [/^Winamax Poker - /, OTHER_SITE.winamax],
  [/^\*{5} Hand History [Ff]or Game \d+ \*{5}/, OTHER_SITE.partypoker],
  [/^Game #\d+ starts\./, OTHER_SITE.partypoker],
  [/^#Game No : \d+/, OTHER_SITE.pacific888],
  [/^\*{5} 888poker Hand History/, OTHER_SITE.pacific888],
  [/^<session sessioncode=/, OTHER_SITE.ipoker],
  [/^Game Hand #\d+ - /, OTHER_SITE.wpn],
  [/^Hand #\d+-\d+ - /, OTHER_SITE.wpn],
  [/^Full Tilt Poker Game #\d+: /, OTHER_SITE.fullTilt]
]

export function detectFormat(head: string): FormatDetection {
  const lines = head
    .replace(/^\uFEFF/, '')
    .split('\n')
    .map((line) => line.replace(/\r$/, '').trimStart())
    .filter((line) => line.length > 0)
    .slice(0, DETECTION_LINE_COUNT)
  for (const line of lines) {
    if (POKERSTARS_LINE.test(line))
      return { format: DETECTED_FORMAT.pokerstars }
    for (const [pattern, site] of OTHER_SITE_LINES) {
      if (pattern.test(line)) return { format: DETECTED_FORMAT.otherSite, site }
    }
  }
  return { format: DETECTED_FORMAT.unknown }
}
