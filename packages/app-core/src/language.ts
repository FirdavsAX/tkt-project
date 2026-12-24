import { defaultLanguage, type Language, languages } from '@exam-prep/ui/i18n'
import { readStored, writeStored } from './storage'

const storageKey = 'language'

/** Finds the first supported language among tags such as `uz-Cyrl-UZ` or `en-GB`. */
export function detectLanguage(tags: readonly string[]): Language {
  for (const tag of tags) {
    const [language, ...rest] = tag.toLowerCase().split(/[-_]/)
    if (language === 'uz') return rest.includes('cyrl') ? 'uz-Cyrl' : 'uz-Latn'
    if (language === 'en') return 'en'
  }
  return defaultLanguage
}

export function initialLanguage(tags: readonly string[]): Language {
  const stored = readStored(storageKey)
  return languages.find((known) => known === stored) ?? detectLanguage(tags)
}

export const rememberLanguage = (language: string) => writeStored(storageKey, language)
