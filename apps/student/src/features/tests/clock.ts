import { useEffect, useState } from 'react'

type Clock = { deadlineAt: string | null; serverTime: string; receivedAt: number }

/** By the server's clock. The device's own time may be wrong, only its pace is used. */
export function secondsLeft({ deadlineAt, serverTime, receivedAt }: Clock, now: number) {
  if (deadlineAt === null) return null
  const left = Date.parse(deadlineAt) - Date.parse(serverTime) - (now - receivedAt)
  return Math.max(0, Math.ceil(left / 1000))
}

/** Null when there is no time limit. */
export function useSecondsLeft({ deadlineAt, serverTime, receivedAt }: Clock) {
  const [left, setLeft] = useState(() =>
    secondsLeft({ deadlineAt, serverTime, receivedAt }, Date.now()),
  )
  useEffect(() => {
    const update = () => setLeft(secondsLeft({ deadlineAt, serverTime, receivedAt }, Date.now()))
    update()
    if (deadlineAt === null) return
    // Several times a second, so no second is skipped or stays for two.
    const timer = setInterval(update, 250)
    return () => clearInterval(timer)
  }, [deadlineAt, serverTime, receivedAt])
  return left
}

export function formatClock(seconds: number) {
  const pad = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  const rest = `${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
  return hours > 0 ? `${hours}:${rest}` : rest
}
