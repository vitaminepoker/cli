export const ZIP_ERROR_CODE = {
  notZip: 'zip_not_zip',
  truncated: 'zip_truncated',
  zip64: 'zip_zip64_unreadable',
  encrypted: 'zip_encrypted',
  method: 'zip_method_not_supported',
  badData: 'zip_bad_data',
  checksum: 'zip_checksum_mismatch',
  tooLarge: 'zip_member_too_large'
} as const

export type ZipErrorCode = (typeof ZIP_ERROR_CODE)[keyof typeof ZIP_ERROR_CODE]

export class ZipError extends Error {
  readonly code: ZipErrorCode

  constructor(code: ZipErrorCode) {
    super(`The zip file cannot be read: ${code}`)
    this.name = 'ZipError'
    this.code = code
  }
}

export type ZipMemberRecord = {
  flags: number
  method: number
  expectedCrc: number
  compressedSize: number
  size: number
  localOffset: number
}

export type ZipDirectoryEntry = {
  index: number
  name: string
  compressedSize: number
  size: number
  record: ZipMemberRecord
}

const END_SIGNATURE = 0x06054b50
const ZIP64_END_SIGNATURE = 0x06064b50
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50
const ZIP64_LOCATOR_BYTES = 20
const ZIP64_END_BYTES = 56
const ZIP64_EXTRA_ID = 0x0001
const ZIP16_MARK = 0xffff
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const END_RECORD_BYTES = 22
const MAX_COMMENT_BYTES = 0xffff
const CENTRAL_RECORD_BYTES = 46
const LOCAL_RECORD_BYTES = 30
const ZIP64_MARK = 0xffffffff
const FLAG_ENCRYPTED = 0x1
const FLAG_UTF8 = 0x800
export const METHOD_STORED = 0
export const METHOD_DEFLATE = 8
export const MAX_MEMBER_BYTES = 512 * 1024 * 1024

const METADATA_MEMBER = /^__MACOSX\/|(^|\/)\._/

export function isMetadataMember(name: string): boolean {
  return METADATA_MEMBER.test(name)
}

const CP437_HIGH =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ '

function decodeName(bytes: Uint8Array, utf8: boolean): string {
  if (utf8) return new TextDecoder('utf-8').decode(bytes)
  let name = ''
  for (const byte of bytes) {
    name += byte < 0x80 ? String.fromCharCode(byte) : CP437_HIGH[byte - 0x80]
  }
  return name
}

export function isZip(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  )
}

function closesItsDirectory(view: DataView, at: number): boolean {
  const locator = at - ZIP64_LOCATOR_BYTES
  if (
    locator >= 0 &&
    view.getUint32(locator, true) === ZIP64_LOCATOR_SIGNATURE
  ) {
    try {
      const directory = zip64Directory(view, at)
      return (
        directory.centralOffset + directory.centralSize === directory.record
      )
    } catch {
      return false
    }
  }
  return view.getUint32(at + 16, true) + view.getUint32(at + 12, true) === at
}

function findEndRecord(view: DataView): number {
  const lowest = Math.max(
    0,
    view.byteLength - END_RECORD_BYTES - MAX_COMMENT_BYTES
  )
  let found = -1
  for (let at = view.byteLength - END_RECORD_BYTES; at >= lowest; at--) {
    if (
      view.getUint32(at, true) === END_SIGNATURE &&
      at + END_RECORD_BYTES + view.getUint16(at + 20, true) ===
        view.byteLength &&
      closesItsDirectory(view, at)
    ) {
      found = at
    }
  }
  if (found < 0) throw new ZipError(ZIP_ERROR_CODE.notZip)
  return found
}

function safeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER))
    throw new ZipError(ZIP_ERROR_CODE.tooLarge)
  return Number(value)
}

function zip64Directory(
  view: DataView,
  end: number
): {
  entryCount: number
  centralSize: number
  centralOffset: number
  record: number
} {
  const locator = end - ZIP64_LOCATOR_BYTES
  if (locator < 0 || view.getUint32(locator, true) !== ZIP64_LOCATOR_SIGNATURE)
    throw new ZipError(ZIP_ERROR_CODE.zip64)
  const record = safeNumber(view.getBigUint64(locator + 8, true))
  if (
    record + ZIP64_END_BYTES > locator ||
    view.getUint32(record, true) !== ZIP64_END_SIGNATURE
  ) {
    throw new ZipError(ZIP_ERROR_CODE.zip64)
  }
  return {
    entryCount: safeNumber(view.getBigUint64(record + 32, true)),
    centralSize: safeNumber(view.getBigUint64(record + 40, true)),
    centralOffset: safeNumber(view.getBigUint64(record + 48, true)),
    record
  }
}

type EntrySizes = { compressedSize: number; size: number; localOffset: number }

function zip64Sizes(
  view: DataView,
  extraStart: number,
  extraEnd: number,
  sizes: EntrySizes
): EntrySizes {
  const wanted = [
    sizes.size === ZIP64_MARK,
    sizes.compressedSize === ZIP64_MARK,
    sizes.localOffset === ZIP64_MARK
  ]
  if (!wanted.some(Boolean)) return sizes
  let at = extraStart
  while (at + 4 <= extraEnd) {
    const id = view.getUint16(at, true)
    const length = view.getUint16(at + 2, true)
    const dataEnd = at + 4 + length
    if (dataEnd > extraEnd) break
    if (id === ZIP64_EXTRA_ID) {
      const values: number[] = []
      let field = at + 4
      for (const want of wanted) {
        if (!want) {
          values.push(-1)
          continue
        }
        if (field + 8 > dataEnd) throw new ZipError(ZIP_ERROR_CODE.zip64)
        values.push(safeNumber(view.getBigUint64(field, true)))
        field += 8
      }
      const [size = -1, compressedSize = -1, localOffset = -1] = values
      return {
        size: wanted[0] ? size : sizes.size,
        compressedSize: wanted[1] ? compressedSize : sizes.compressedSize,
        localOffset: wanted[2] ? localOffset : sizes.localOffset
      }
    }
    at = dataEnd
  }
  throw new ZipError(ZIP_ERROR_CODE.zip64)
}

export function zipDirectory(bytes: Uint8Array): ZipDirectoryEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.byteLength < END_RECORD_BYTES)
    throw new ZipError(ZIP_ERROR_CODE.notZip)
  const end = findEndRecord(view)
  let entryCount = view.getUint16(end + 10, true)
  let centralSize = view.getUint32(end + 12, true)
  let centralOffset = view.getUint32(end + 16, true)
  let directoryEnd = end
  const locator = end - ZIP64_LOCATOR_BYTES
  const hasLocator =
    locator >= 0 && view.getUint32(locator, true) === ZIP64_LOCATOR_SIGNATURE
  if (
    (entryCount === ZIP16_MARK && hasLocator) ||
    centralSize === ZIP64_MARK ||
    centralOffset === ZIP64_MARK
  ) {
    ;({ entryCount, centralSize, centralOffset } = zip64Directory(view, end))
    directoryEnd = end - ZIP64_LOCATOR_BYTES
  }
  if (centralOffset + centralSize > directoryEnd)
    throw new ZipError(ZIP_ERROR_CODE.truncated)

  const entries: ZipDirectoryEntry[] = []
  let at = centralOffset
  for (let entry = 0; entry < entryCount; entry++) {
    if (at + CENTRAL_RECORD_BYTES > directoryEnd)
      throw new ZipError(ZIP_ERROR_CODE.truncated)
    if (view.getUint32(at, true) !== CENTRAL_SIGNATURE)
      throw new ZipError(ZIP_ERROR_CODE.badData)
    const flags = view.getUint16(at + 8, true)
    const method = view.getUint16(at + 10, true)
    const expectedCrc = view.getUint32(at + 16, true)
    const nameLength = view.getUint16(at + 28, true)
    const extraLength = view.getUint16(at + 30, true)
    const commentLength = view.getUint16(at + 32, true)
    const nameStart = at + CENTRAL_RECORD_BYTES
    const extraStart = nameStart + nameLength
    if (extraStart + extraLength > directoryEnd)
      throw new ZipError(ZIP_ERROR_CODE.truncated)
    const { compressedSize, size, localOffset } = zip64Sizes(
      view,
      extraStart,
      extraStart + extraLength,
      {
        compressedSize: view.getUint32(at + 20, true),
        size: view.getUint32(at + 24, true),
        localOffset: view.getUint32(at + 42, true)
      }
    )
    const name = decodeName(
      bytes.subarray(nameStart, nameStart + nameLength),
      (flags & FLAG_UTF8) !== 0
    )
    at = extraStart + extraLength + commentLength

    if (name.endsWith('/')) continue
    entries.push({
      index: entries.length,
      name,
      compressedSize,
      size,
      record: {
        flags,
        method,
        expectedCrc,
        compressedSize,
        size,
        localOffset
      }
    })
  }
  if (at !== centralOffset + centralSize)
    throw new ZipError(ZIP_ERROR_CODE.badData)
  return entries
}

export function memberData(
  bytes: Uint8Array,
  record: ZipMemberRecord
): Uint8Array {
  if ((record.flags & FLAG_ENCRYPTED) !== 0)
    throw new ZipError(ZIP_ERROR_CODE.encrypted)
  if (record.size > MAX_MEMBER_BYTES)
    throw new ZipError(ZIP_ERROR_CODE.tooLarge)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const local = record.localOffset
  if (local + LOCAL_RECORD_BYTES > view.byteLength)
    throw new ZipError(ZIP_ERROR_CODE.truncated)
  if (view.getUint32(local, true) !== LOCAL_SIGNATURE)
    throw new ZipError(ZIP_ERROR_CODE.badData)
  const dataStart =
    local +
    LOCAL_RECORD_BYTES +
    view.getUint16(local + 26, true) +
    view.getUint16(local + 28, true)
  const dataEnd = dataStart + record.compressedSize
  if (dataEnd > view.byteLength) throw new ZipError(ZIP_ERROR_CODE.truncated)
  if (record.method !== METHOD_STORED && record.method !== METHOD_DEFLATE)
    throw new ZipError(ZIP_ERROR_CODE.method)
  return bytes.subarray(dataStart, dataEnd)
}
