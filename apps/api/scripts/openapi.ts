import { readFileSync, writeFileSync } from 'node:fs'
import { app } from '../src/app'

const file = new URL('../openapi.json', import.meta.url)
const document = app.getOpenAPI31Document({
  openapi: '3.1.0',
  info: { title: 'Exam prep API', version: '1' },
})
const content = `${JSON.stringify(document, null, 2)}\n`

if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== content) {
    console.error('openapi.json does not match the code. Run `pnpm openapi` and commit the result.')
    process.exit(1)
  }
} else {
  writeFileSync(file, content)
}
