export interface DeviceLimits {
  /** Registered devices a student may have. */
  devices: number
  /** Sessions that may work at the same time. The others wait paused. */
  activeSessions: number
  /** Replacements a student may make without an admin within the window. */
  replacements: number
  replacementWindowDays: number
}

export const defaultDeviceLimits: DeviceLimits = {
  devices: 2,
  activeSessions: 1,
  replacements: 3,
  replacementWindowDays: 30,
}

/** The limits make account sharing harder, so they do not apply to staff. */
export const hasDeviceLimits = (roles: readonly string[]) =>
  !roles.includes('methodist') && !roles.includes('admin')

const dayMs = 24 * 60 * 60 * 1000

/** How many replacements are left, and when the next one becomes possible if none is. */
export function replacementAllowance(
  replacedAt: readonly Date[],
  { limits, resetAt, now }: { limits: DeviceLimits; resetAt: Date | null; now: Date },
): { left: number; nextAt: Date | null } {
  const windowMs = limits.replacementWindowDays * dayMs
  const counted = replacedAt
    .map((date) => date.getTime())
    .filter((time) => time > now.getTime() - windowMs && time > (resetAt?.getTime() ?? 0))
    .sort((a, b) => a - b)
  const left = Math.max(0, limits.replacements - counted.length)
  if (left > 0) return { left, nextAt: null }
  // With this one out of the window, one replacement fewer than the limit remains.
  const blocking = counted[counted.length - limits.replacements]
  return { left, nextAt: blocking === undefined ? null : new Date(blocking + windowMs) }
}

interface ActiveSession {
  id: string
  refreshedAt: Date
}

/** The sessions to pause so that `currentId` and the most recently used others fit the limit. */
export function sessionsToPause(
  active: readonly ActiveSession[],
  currentId: string,
  limit: number,
): string[] {
  return active
    .filter((session) => session.id !== currentId)
    .sort((a, b) => b.refreshedAt.getTime() - a.refreshedAt.getTime())
    .slice(Math.max(0, limit - 1))
    .map((session) => session.id)
}
