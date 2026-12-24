/** The server has no field for this yet, so another device shows the short onboarding again. */
const storageKey = (userId: string) => `onboarded-${userId}`
const finished = new Set<string>()

export function isOnboarded(userId: string) {
  if (finished.has(userId)) return true
  try {
    return localStorage.getItem(storageKey(userId)) !== null
  } catch {
    return false
  }
}

export function finishOnboarding(userId: string) {
  finished.add(userId)
  try {
    // The time of the consent.
    localStorage.setItem(storageKey(userId), new Date().toISOString())
  } catch {
    // Asked again after a restart.
  }
}
