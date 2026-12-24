import { crc32, inflateRawSync } from 'node:zlib'

import {
  MAX_MEMBER_BYTES,
  memberData,
  METHOD_STORED,
  ZIP_ERROR_CODE,
  zipDirectory,
  ZipError,
  type ZipMemberRecord
} from './zip-directory.ts'

export {
  isMetadataMember,
  isZip,
  MAX_MEMBER_BYTES,
  ZIP_ERROR_CODE,
  ZipError,
  type ZipErrorCode
} from './zip-directory.ts'

export type ZipMemberEntry = {
  index: number
  name: string
  compressedSize: number
  size: number
  read: () => Uint8Array
}

export function zipMembers(bytes: Uint8Array): ZipMemberEntry[] {
  return zipDirectory(bytes).map((entry) => ({
    index: entry.index,
    name: entry.name,
    compressedSize: entry.compressedSize,
    size: entry.size,
    read: () => readMember(bytes, entry.record)
  }))
}

function readMember(bytes: Uint8Array, record: ZipMemberRecord): Uint8Array {
  const data = memberData(bytes, record)
  let content: Uint8Array
  if (record.method === METHOD_STORED) {
    content = data
  } else {
    try {
      content = inflateRawSync(data, { maxOutputLength: MAX_MEMBER_BYTES })
    } catch {
      throw new ZipError(ZIP_ERROR_CODE.badData)
    }
  }
  if (content.length !== record.size) throw new ZipError(ZIP_ERROR_CODE.badData)
  if (crc32(content) >>> 0 !== record.expectedCrc)
    throw new ZipError(ZIP_ERROR_CODE.checksum)
  return content
}
