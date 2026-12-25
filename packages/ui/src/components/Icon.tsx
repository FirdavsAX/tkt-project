const paths = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  arrow: 'M12 5v14M6 13l6 6 6-6',
  info: 'M12 11v5M12 8v.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  success: 'M8 12.5l2.7 2.7L16 9.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  warning: 'M12 10v4M12 17v.01M12 4L2.5 20h19L12 4z',
  danger: 'M12 7.5v5M12 16v.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  empty: 'M4 13l3-8h10l3 8v6H4v-6zM4 13h5a3 3 0 0 0 6 0h5',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4v-9z',
  learn: 'M12 6.5C10 5 7 4.5 3 4.5v13c4 0 7 .5 9 2 2-1.5 5-2 9-2v-13c-4 0-7 .5-9 2zM12 6.5v13',
  practice: 'M9 5H5v16h14V5h-4M9 3h6v4H9V3zM8.5 14l2.5 2.5 4.5-5',
  lock: 'M6 11h12v9H6v-9zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4.5 21a7.5 7.5 0 0 1 15 0',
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
