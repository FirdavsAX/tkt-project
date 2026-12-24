import i18next, { type i18n, type Resource } from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en/ui.json'
import uzCyrl from './locales/uz-Cyrl/ui.json'
import uzLatn from './locales/uz-Latn/ui.json'

export const languages = ['uz-Latn', 'en', 'uz-Cyrl'] as const
export type Language = (typeof languages)[number]
export const defaultLanguage: Language = 'uz-Latn'

/**
 * Turns `import.meta.glob` output for `locales/<language>/<feature>.json` into
 * i18next resources. The feature name is the namespace.
 */
export function toResources(files: Record<string, unknown>): Resource {
  const resources: Resource = {}
  for (const [path, content] of Object.entries(files)) {
    const [, language, namespace] = path.match(/([^/]+)\/([^/]+)\.json$/) ?? []
    if (!language || !namespace) throw new Error(`Unexpected language file path: ${path}`)
    resources[language] = { ...resources[language], [namespace]: content as Resource[string] }
  }
  return resources
}

/** Texts of the shared components. The `ui` namespace is reserved for them. */
const componentFiles = {
  'locales/uz-Latn/ui.json': uzLatn,
  'locales/en/ui.json': en,
  'locales/uz-Cyrl/ui.json': uzCyrl,
}

export async function createI18n(files: Record<string, unknown>): Promise<i18n> {
  const instance = i18next.createInstance()
  await instance.use(initReactI18next).init({
    resources: toResources({ ...files, ...componentFiles }),
    lng: defaultLanguage,
    fallbackLng: false,
    supportedLngs: languages,
    interpolation: { escapeValue: false },
  })
  return instance
}
