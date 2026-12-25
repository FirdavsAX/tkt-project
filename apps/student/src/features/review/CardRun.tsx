import {
  type CardRating,
  cardRatingSchema,
  type StudentCard,
} from '@exam-prep/contracts/learning-flashcards'
import { Button, Notice, useToast } from '@exam-prep/ui/components'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { earliest, hasCode, useSaveReview } from './api'
import { CardFace } from './CardFace'

const ratings = cardRatingSchema.options

export type RunResult = {
  count: number
  /** When the first of the repeated cards comes back. */
  nextDueAt: string | null
}

type Run = {
  /** The first one is on the screen. */
  queue: StudentCard[]
  done: number
  nextDueAt: string | null
  /** Grows with every card shown, also when the same card comes back. */
  step: number
  /** The previous card on its way out: off the pile, or back under it. */
  leaving: { card: StudentCard; chosen: string | null; to: 'away' | 'under' } | null
}

export function CardRun({
  cards,
  onFinish,
}: {
  cards: StudentCard[]
  onFinish: (result: RunResult) => void
}) {
  const { t } = useTranslation('review')
  const showToast = useToast()
  const save = useSaveReview()
  const isSaving = useRef(false)
  const cardElement = useRef<HTMLDivElement>(null)
  const [run, setRun] = useState<Run>({
    queue: cards,
    done: 0,
    nextDueAt: null,
    step: 0,
    leaving: null,
  })
  const [isOpen, setIsOpen] = useState(false)
  const [chosen, setChosen] = useState<string | null>(null)
  const { queue, done, step, leaving } = run
  const [card] = queue
  const total = done + queue.length

  // Lets a screen reader read the new side, and the keys below work without a click.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs for every new card
  useEffect(() => {
    window.scrollTo(0, 0)
    cardElement.current?.focus({ preventScroll: true })
  }, [step])

  if (!card) return null

  function show(next: Omit<Run, 'step'>) {
    if (next.queue.length === 0) {
      onFinish({ count: next.done, nextDueAt: next.nextDueAt })
      return
    }
    setRun({ ...next, step: step + 1 })
    setIsOpen(false)
    setChosen(null)
    save.reset()
  }

  function open() {
    setIsOpen(true)
    cardElement.current?.focus({ preventScroll: true })
  }

  function rate(rating: CardRating) {
    if (isSaving.current || !card) return
    isSaving.current = true
    const rest = queue.slice(1)
    save.mutate(
      { cardId: card.id, rating },
      {
        onSuccess: ({ dueAt }) =>
          show(
            rating === 'again'
              ? { ...run, queue: [...rest, card], leaving: { card, chosen, to: 'under' } }
              : {
                  queue: rest,
                  done: done + 1,
                  nextDueAt: earliest([run.nextDueAt, dueAt]),
                  leaving: { card, chosen, to: 'away' },
                },
          ),
        onError: (error) => {
          // A methodist removed the card, or its question is now part of an open test.
          if (!hasCode(error, 'not_found')) return
          showToast(t('cardGone'), 'info')
          show({ ...run, queue: rest, leaving: null })
        },
        onSettled: () => {
          isSaving.current = false
        },
      },
    )
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
    // Buttons and answers have their own keys.
    const isOnControl = (event.target as Element).closest('button, input') !== null
    if (!isOpen) {
      if (isOnControl || (event.key !== ' ' && event.key !== 'Enter')) return
      event.preventDefault()
      open()
      return
    }
    const rating = ratings[Number(event.key) - 1]
    if (rating) rate(rating)
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only shortcuts, every action has a button
    <div className="review-run" onKeyDown={onKeyDown}>
      <div className="review-progress">
        <div
          className="review-progress-track"
          role="progressbar"
          aria-label={t('progress')}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-valuetext={`${done}/${total}`}
        >
          <span style={{ scale: `${done / total} 1` }} />
        </div>
        <span className="review-count" aria-hidden="true">
          {done}/{total}
        </span>
      </div>

      <div className="review-pile" data-behind={Math.min(queue.length - 1, 2)}>
        <div className="review-card" key={step} ref={cardElement} tabIndex={-1}>
          <CardFace card={card} isOpen={isOpen} chosen={chosen} onChoose={setChosen} />
        </div>
        {leaving && (
          <div
            className="review-card review-card-leaving"
            key={`leaving ${step}`}
            data-to={leaving.to}
            aria-hidden="true"
            inert
          >
            <CardFace card={leaving.card} isOpen chosen={leaving.chosen} />
          </div>
        )}
      </div>

      <div className="review-controls">
        {save.error && !hasCode(save.error, 'not_found') && (
          <Notice tone="danger" announce>
            {t(hasCode(save.error, 'access_required') ? 'moduleClosed' : 'saveFailed')}
          </Notice>
        )}
        {isOpen ? (
          <fieldset className="review-ratings">
            <legend className="ui-visually-hidden">{t('rate')}</legend>
            {ratings.map((rating, index) => (
              <Button
                key={rating}
                aria-keyshortcuts={String(index + 1)}
                loading={save.isPending && save.variables.rating === rating}
                onClick={() => rate(rating)}
              >
                {t(`ratings.${rating}`)}
              </Button>
            ))}
          </fieldset>
        ) : (
          <Button variant="primary" onClick={open}>
            {t(chosen === null ? 'showAnswer' : 'check')}
          </Button>
        )}
      </div>
    </div>
  )
}
