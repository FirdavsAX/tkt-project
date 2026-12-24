import { defineConfig } from 'vitest/config'

// The contrast test reads tokens.css. Vitest empties CSS files unless told otherwise.
export default defineConfig({ test: { css: true } })
