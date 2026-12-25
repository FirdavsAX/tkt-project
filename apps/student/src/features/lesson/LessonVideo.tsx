import { useUser } from '@exam-prep/app-core'
import { Button, buttonClass, Notice } from '@exam-prep/ui/components'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { readVideoPosition, saveVideoPosition } from './progress'
import { embedUrl, loadYouTube, playerState, watchUrl, type YouTubePlayer } from './youtube'

const readyTimeoutMs = 15_000
const saveEveryMs = 5000
/** Closer to the end than this, only the credits are left. */
const endSeconds = 10

type Problem = 'unavailable' | 'network'

/** Give it `key={videoKey}`: another video needs a new player. */
export function LessonVideo({ videoKey, title }: { videoKey: string; title: string }) {
  const [attempt, setAttempt] = useState(0)
  return (
    <Player
      key={attempt}
      videoKey={videoKey}
      title={title}
      onRetry={() => setAttempt((current) => current + 1)}
    />
  )
}

function Player({
  videoKey,
  title,
  onRetry,
}: {
  videoKey: string
  title: string
  onRetry: () => void
}) {
  const { t } = useTranslation('lesson')
  const userId = useUser().id
  const iframe = useRef<HTMLIFrameElement>(null)
  const [src] = useState(() => embedUrl(videoKey, readVideoPosition(userId, videoKey)))
  const [problem, setProblem] = useState<Problem | null>(null)

  useEffect(() => {
    let left = false
    let player: YouTubePlayer | undefined
    // Before the first play the position is unknown and must not replace the saved one.
    let playing = false

    const save = () => {
      if (!player || !playing) return
      const seconds = player.getCurrentTime()
      const duration = player.getDuration()
      const nearEnd = duration > 0 && seconds > duration - endSeconds
      saveVideoPosition(userId, videoKey, nearEnd ? null : seconds)
    }
    const readyTimer = setTimeout(() => setProblem('network'), readyTimeoutMs)
    const saveTimer = setInterval(save, saveEveryMs)
    // Phones often end a hidden page without any other event.
    document.addEventListener('visibilitychange', save)

    loadYouTube().then(
      ({ Player }) => {
        if (left || !iframe.current) return
        player = new Player(iframe.current, {
          events: {
            onReady: () => {
              clearTimeout(readyTimer)
              setProblem((current) => (current === 'network' ? null : current))
            },
            onStateChange: ({ data }) => {
              if (data === playerState.playing) {
                playing = true
                setProblem(null)
              } else if (data === playerState.paused || data === playerState.ended) {
                save()
                playing = false
              }
            },
            onError: () => {
              clearTimeout(readyTimer)
              setProblem('unavailable')
            },
          },
        })
      },
      () => {
        clearTimeout(readyTimer)
        if (!left) setProblem('network')
      },
    )

    return () => {
      save()
      left = true
      clearTimeout(readyTimer)
      clearInterval(saveTimer)
      document.removeEventListener('visibilitychange', save)
    }
  }, [userId, videoKey])

  return (
    <div className="lesson-video">
      {/* Nothing may cover the player, and YouTube refuses to play without the referrer. */}
      <iframe
        ref={iframe}
        src={src}
        title={t('video.player', { title })}
        allow="encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
      {problem && (
        <Notice tone="warning" title={t(`video.${problem}`)} announce>
          <p className="lesson-video-help">{t(`video.${problem}Hint`)}</p>
          <div className="lesson-video-actions">
            {problem === 'network' && <Button onClick={onRetry}>{t('video.retry')}</Button>}
            <a className={buttonClass()} href={watchUrl(videoKey)} target="_blank" rel="noreferrer">
              {t('video.onYouTube')}
            </a>
          </div>
        </Notice>
      )}
    </div>
  )
}
