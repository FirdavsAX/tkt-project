/** Puts values in place of `{{name}}`. A missing value is an error, not a gap in the message. */
export function fillText(text: string, params: Record<string, string | number> = {}) {
  return text.replaceAll(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = params[name]
    if (value === undefined) throw new Error(`The message needs a value for "${name}"`)
    return String(value)
  })
}
