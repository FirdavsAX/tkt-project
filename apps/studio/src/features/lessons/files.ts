import type { resourceContentTypes } from '@exam-prep/contracts/catalog'

/** Browsers name some of these types differently or not at all, so the file extension decides. */
const types: Record<string, (typeof resourceContentTypes)[number]> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
}

export const fileExtensions = Object.keys(types)

export const contentTypeOf = (fileName: string) =>
  types[fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase()]

export const nameWithoutExtension = (fileName: string) => fileName.replace(/\.[^.]*$/, '')
