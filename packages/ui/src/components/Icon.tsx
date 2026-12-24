const paths = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  arrow: 'M12 5v14M6 13l6 6 6-6',
  info: 'M12 11v5M12 8v.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  success: 'M8 12.5l2.7 2.7L16 9.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  warning: 'M12 10v4M12 17v.01M12 4L2.5 20h19L12 4z',
  danger: 'M12 7.5v5M12 16v.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  empty: 'M4 13l3-8h10l3 8v6H4v-6zM4 13h5a3 3 0 0 0 6 0h5',
}

export type IconName = keyof typeof paths

/** Always decorative. The text next to it carries the meaning. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="ui-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
