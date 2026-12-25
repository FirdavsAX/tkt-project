import { Button, buttonClass, Notice } from '@exam-prep/ui/components'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { embedUrl, loadYouTube, playerState, watchUrl, type YouTubePlayer } from './youtube'

const readyTimeoutMs = 15_000
const saveEveryMs = 15_000
/** Closer to the end than this, only the credits are left. */
const endSeconds = 10

type Problem = 'unavailable' | 'network'

type LessonVideoProps = {
  videoKey: string
  title: string
  startSeconds: number
  /** Gets whole seconds, or 0 after the video was watched to its end. Must not change. */
  onPosition: (seconds: number) => void
}

/** Give it `key={videoKey}`: another video needs a new player. */
export function LessonVideo({ startSeconds, onPosition, ...video }: LessonVideoProps) {
  const [attempt, setAttempt] = useState({ number: 0, startSeconds })
  const lastSeconds = useRef(startSeconds)
  const keep = useCallback(
    (seconds: number) => {
      if (seconds === lastSeconds.current) return
      lastSeconds.current = seconds
      onPosition(seconds)
    },
    [onPosition],
  )
  return (
    <Player
      {...video}
      key={attempt.number}
      startSeconds={attempt.startSeconds}
      onPosition={keep}
      onRetry={() =>
        setAttempt(({ number }) => ({ number: number + 1, startSeconds: lastSeconds.current }))
      }
    />
  )
}

function Player({
  videoKey,
  title,
  startSeconds,
  onPosition,
  onRetry,
}: LessonVideoProps & { onRetry: () => void }) {
  const { t } = useTranslation('lesson')
  const iframe = useRef<HTMLIFrameElement>(null)
  const [src] = useState(() => embedUrl(videoKey, startSeconds))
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
      onPosition(nearEnd ? 0 : Math.floor(seconds))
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
  }, [onPosition])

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
