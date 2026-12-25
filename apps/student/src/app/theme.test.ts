import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8')
const colors = new Map(
  [...css.matchAll(/--color-([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(
    ([, name, light = '', dark = '']) => [name, { light, dark }],
  ),
)

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(front: string, back: string, theme: 'light' | 'dark') {
  const [low = 0, high = 0] = [front, back]
    .map((name) => {
      const hex = name.startsWith('#') ? name : colors.get(name)?.[theme]
      if (!hex) throw new Error(`No ${theme} color named ${name}`)
      return luminance(hex)
    })
    .sort((a, b) => a - b)
  return (high + 0.05) / (low + 0.05)
}

// WCAG 2.2 AA: 1.4.3 asks 4.5 for text, 1.4.11 asks 3 for marks, outlines and focus.
const pairs: [number, string, string[]][] = [
  [4.5, 'text', ['background', 'surface', 'surface-muted', 'accent-soft', 'tonal', 'tonal-hover']],
  [4.5, 'text', ['success-soft', 'warning-soft', 'danger-soft']],
  [4.5, 'text-muted', ['background', 'surface']],
  [4.5, 'text-soft', ['background', 'surface', 'surface-muted', 'warning-soft', 'danger-soft']],
  [4.5, 'heading', ['background', 'surface', 'surface-muted', 'accent-soft']],
  [4.5, 'accent', ['background', 'surface', 'surface-muted', 'accent-soft']],
  [4.5, 'on-primary', ['primary', 'primary-hover']],
  [4.5, 'success', ['background', 'surface', 'success-soft']],
  [4.5, 'warning-text', ['background', 'surface', 'warning-soft']],
  [4.5, 'danger', ['background', 'surface', 'danger-soft']],
  [4.5, 'on-danger', ['danger', 'danger-hover']],
  [4.5, '#ffffff', ['panel']],
  [4.5, '#c9d6e8', ['panel']],
  [3, 'control', ['background', 'surface', 'surface-muted']],
  [3, 'warning', ['background', 'surface', 'warning-soft']],
]

for (const theme of ['light', 'dark'] as const) {
  const cases = pairs.flatMap(([least, front, backs]) =>
    backs.map((back) => [front, back, least] as const),
  )
  test.each(cases)(`${theme}: %s is visible on %s`, (front, back, least) => {
    expect(contrast(front, back, theme)).toBeGreaterThanOrEqual(least)
  })
}
