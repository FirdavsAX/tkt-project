// Fails when a text exists in one language but is missing or empty in another.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const languages = ['uz-Latn', 'en', 'uz-Cyrl']
// i18next adds these to a key when a text has plural forms, and languages differ in which they need.
const pluralSuffix = /_(zero|one|two|few|many|other)$/

function flatten(value, prefix = '') {
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'object' && child !== null
      ? flatten(child, `${prefix}${key}.`)
      : [[`${prefix}${key}`.replace(pluralSuffix, ''), child]],
  )
}

const problems = []
for (const app of process.argv.slice(2)) {
  const root = join(app, 'src/locales')
  const files = new Set(languages.flatMap((language) => readdirSync(join(root, language))))
  for (const file of files) {
    const texts = languages.map((language) => {
      const path = join(root, language, file)
      if (!existsSync(path)) return new Map()
      const entries = flatten(JSON.parse(readFileSync(path, 'utf8')))
      for (const [key, text] of entries) {
        if (typeof text !== 'string' || text.trim() === '')
          problems.push(`${path}: "${key}" is empty`)
      }
      return new Map(entries)
    })
    const keys = new Set(texts.flatMap((map) => [...map.keys()]))
    languages.forEach((language, index) => {
      for (const key of keys) {
        if (!texts[index].has(key))
          problems.push(`${join(root, language, file)}: "${key}" is missing`)
      }
    })
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
