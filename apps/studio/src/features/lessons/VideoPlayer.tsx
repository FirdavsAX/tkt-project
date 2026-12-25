import { useTranslation } from 'react-i18next'

/** Nothing may cover the player, and YouTube refuses to play without the referrer. */
export function VideoPlayer({ videoKey, title }: { videoKey: string; title: string }) {
  const { t } = useTranslation('lessons')
  return (
    <iframe
      key={videoKey}
      className="builder-video"
      src={`https://www.youtube.com/embed/${videoKey}`}
      title={t('video.player', { title })}
      allow="encrypted-media; picture-in-picture; fullscreen"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  )
}
