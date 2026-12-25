import { expect, test } from 'vitest'
import css from './tokens.css?raw'

const colors = new Map(
  [...css.matchAll(/--color-([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(
    ([, name, light, dark]) => [name, { light, dark }],
  ),
)

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(foreground: string, background: string, theme: 'light' | 'dark') {
  const [low = 0, high = 0] = [foreground, background]
    .map((name) => {
      const hex = colors.get(name)?.[theme]
      if (!hex) throw new Error(`No ${theme} color named ${name}`)
      return luminance(hex)
    })
    .sort((a, b) => a - b)
  return (high + 0.05) / (low + 0.05)
}

const surfaces = ['background', 'surface', 'surface-muted']

// WCAG 2.2 AA: 1.4.3 for text, 1.4.11 for control outlines, focus and icons.
const textPairs = [
  ...['text', 'text-muted'].flatMap((color) => surfaces.map((surface) => [color, surface])),
  ...['success', 'warning', 'danger'].flatMap((tone) => [
    [tone, 'background'],
    [tone, 'surface'],
    [tone, `${tone}-soft`],
    ['text', `${tone}-soft`],
  ]),
  ['accent', 'background'],
  ['accent', 'surface'],
  ['accent', 'accent-soft'],
  ['text', 'tonal'],
  ['text', 'tonal-hover'],
  ['on-primary', 'primary'],
  ['on-primary', 'primary-hover'],
  ['on-danger', 'danger'],
  ['on-danger', 'danger-hover'],
] as [string, string][]

const controlPairs = surfaces.flatMap((surface) => [
  ['control', surface],
  ['accent', surface],
  ['primary', surface],
]) as [string, string][]

for (const theme of ['light', 'dark'] as const) {
  test.each(textPairs)(`${theme}: %s text is readable on %s`, (foreground, background) => {
    expect(contrast(foreground, background, theme)).toBeGreaterThanOrEqual(4.5)
  })
  test.each(controlPairs)(`${theme}: %s outline is visible on %s`, (foreground, background) => {
    expect(contrast(foreground, background, theme)).toBeGreaterThanOrEqual(3)
  })
}
