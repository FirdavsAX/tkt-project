// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { loadYouTube } from './youtube'

afterEach(() => vi.useRealTimers())

test('loads the script again after it stalled', async () => {
  vi.useFakeTimers()
  const stalled = expect(loadYouTube()).rejects.toThrow()
  // What the first of YouTube's two scripts leaves behind.
  window.YT = {}
  await vi.advanceTimersByTimeAsync(15_000)
  await stalled
  expect(window.YT).toBeUndefined()

  const again = loadYouTube()
  expect(document.querySelectorAll('script')).toHaveLength(1)
  window.onYouTubeIframeAPIReady?.()
  await again
})
