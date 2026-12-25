/** The part of YouTube's player API the app uses. See https://developers.google.com/youtube/iframe_api_reference */
export type YouTubePlayer = { getCurrentTime(): number; getDuration(): number }

type YouTubeApi = {
  Player: new (
    iframe: HTMLIFrameElement,
    options: {
      events: {
        onReady(): void
        onStateChange(event: { data: number }): void
        onError(event: { data: number }): void
      }
    },
  ) => YouTubePlayer
}

declare global {
  interface Window {
    YT?: Partial<YouTubeApi>
    onYouTubeIframeAPIReady?: () => void
  }
}

export const playerState = { ended: 0, playing: 1, paused: 2 } as const

let loading: Promise<YouTubeApi> | null = null

/** Loads the script once. After a failure the next call tries again. */
export function loadYouTube(): Promise<YouTubeApi> {
  loading ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT as YouTubeApi)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      script.remove()
      loading = null
      reject(new Error('The YouTube script did not load'))
    }
    document.head.append(script)
  })
  return loading
}

export function embedUrl(videoKey: string, startSeconds: number) {
  const url = new URL(`https://www.youtube.com/embed/${videoKey}`)
  url.searchParams.set('enablejsapi', '1')
  url.searchParams.set('origin', window.location.origin)
  // Without it iPhones open every video in full screen.
  url.searchParams.set('playsinline', '1')
  if (startSeconds > 0) url.searchParams.set('start', String(startSeconds))
  return url.href
}

export const watchUrl = (videoKey: string) => `https://www.youtube.com/watch?v=${videoKey}`
