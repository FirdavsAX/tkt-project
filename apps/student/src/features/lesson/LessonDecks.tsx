import { useApi } from '@exam-prep/app-core'
import { deckListSchema } from '@exam-prep/contracts/learning-flashcards'
import { List, ListItem } from '@exam-prep/ui/components'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { RowIcon } from '../../app/icons'

/** An extra to the lesson, so it stays away when there is nothing or it did not load. */
export function LessonDecks({ lessonId, moduleId }: { lessonId: string; moduleId: string }) {
  const { t } = useTranslation('lesson')
  const api = useApi()
  const { data } = useQuery({
    queryKey: ['catalog', 'lesson-decks', lessonId],
    queryFn: () =>
      api(deckListSchema, `/v1/learning/decks?moduleId=${moduleId}&lessonId=${lessonId}`),
  })
  const decks = data?.decks.filter(({ cardCount }) => cardCount > 0) ?? []
  if (decks.length === 0) return null
  return (
    <section className="catalog-section">
      <h2>{t('decks')}</h2>
      <List>
        {decks.map(({ id, title, cardCount }) => (
          <ListItem
            key={id}
            start={<RowIcon name="cards" />}
            title={<Link to={`/practice/decks/${id}`}>{title}</Link>}
            note={t('cards', { value: cardCount })}
          />
        ))}
      </List>
    </section>
  )
}
