import type { CSSProperties, ReactNode } from 'react'

const radius = 46
const circumference = 2 * Math.PI * radius

type ProgressRingProps = {
  label: string
  value: number
  max?: number
  /** Any CSS length. */
  size?: string
  /** Replaces the percentage in the middle, for example with a score. */
  children?: ReactNode
}

export function ProgressRing({
  label,
  value,
  max = 100,
  size = '4.5rem',
  children,
}: ProgressRingProps) {
  // Rounded down, so unfinished work never reads as 100%.
  const percent = max > 0 ? Math.floor(Math.min(Math.max((value * 100) / max, 0), 100)) : 0
  return (
    <div
      className="ui-ring"
      style={{ '--ring-size': size } as CSSProperties}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={typeof children === 'string' ? children : `${percent}%`}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} />
        {percent > 0 && (
          <circle
            className="ui-ring-value"
            cx="50"
            cy="50"
            r={radius}
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - percent / 100)}
          />
        )}
      </svg>
      <span>{children ?? `${percent}%`}</span>
    </div>
  )
}
