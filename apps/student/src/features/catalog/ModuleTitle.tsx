/** "Module 1: Lesson planning" is a number and a name. A title without a colon stays whole. */
export function splitTitle(title: string): [label: string | null, name: string] {
  const [, label, name] = title.match(/^([^:]{1,24}):\s+(.+)$/s) ?? []
  return label && name ? [label, name] : [null, title]
}

/** Sets the number of the module above its name. It is read out as the whole title. */
export function ModuleTitle({ title }: { title: string }) {
  const [label, name] = splitTitle(title)
  if (!label) return title
  return (
    <>
      <span className="module-label">
        {label}
        <span className="module-colon">:</span>
      </span>{' '}
      <span className="module-name">{name}</span>
    </>
  )
}
