import { createCourseSchema } from '@exam-prep/contracts/catalog'

const maxLength = 60

/** Suggests a slug for a title. Empty when the title has no Latin letters or digits. */
export function toSlug(title: string) {
  return (
    title
      .normalize('NFKD')
      // Accents, and the marks inside Uzbek letters such as oʻ, do not split a word.
      .replace(/[\p{M}'`ʻʼ‘’]/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, maxLength)
      .replace(/^-|-$/g, '')
  )
}

export const isSlug = (text: string) => createCourseSchema.shape.slug.safeParse(text).success
