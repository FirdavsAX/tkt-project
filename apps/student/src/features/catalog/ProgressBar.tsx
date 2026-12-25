import type { CSSProperties } from 'react'

/** How much of a module is done. The numbers stand next to it as text. */
export function ProgressBar({ label, value, max }: { label: string; value: number; max: number }) {
  // Rounded down, so unfinished work never reads as 100%.
  const percent = max > 0 ? Math.floor((Math.min(value, max) * 100) / max) : 0
  return (
    <div
      className="progress-bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent}%`}
      style={{ '--share': percent / 100 } as CSSProperties}
    />
  )
}
