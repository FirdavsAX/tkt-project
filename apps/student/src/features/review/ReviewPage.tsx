import { QueryContent, useFormatDate } from '@exam-prep/app-core'
import { buttonClass, EmptyState, List, ListItem } from '@exam-prep/ui/components'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { RowIcon } from '../../app/icons'
import { type DeckSummary, type Overview, useNextDue, useOverview } from './api'

/** What waits to be repeated first, then mistakes from tests and every deck. */
export function ReviewPage() {
  const { t } = useTranslation('review')
  return (
    <div className="review">
      <h1>{t('title')}</h1>
      <QueryContent query={useOverview()}>{(data) => <Decks overview={data} />}</QueryContent>
    </div>
  )
}

function Decks({ overview: { dueCount, mistakeCount, modules } }: { overview: Overview }) {
  const { t } = useTranslation('review')
  const decks = modules.flatMap((module) => module.decks)
  if (!modules.some(({ hasAccess }) => hasAccess)) {
    return <EmptyState title={t('closed.title')} description={t('closed.hint')} />
  }
  if (decks.length === 0 && mistakeCount === 0) {
    return <EmptyState title={t('empty.title')} description={t('empty.hint')} />
  }
  return (
    <>
      {dueCount > 0 ? (
        <section className="review-now">
          <p className="review-now-title">{t('due', { count: dueCount })}</p>
          <Link className={buttonClass('primary')} to="/practice/review">
            {t('start')}
          </Link>
        </section>
      ) : (
        decks.length > 0 && <NothingDue decks={decks} />
      )}
      {mistakeCount > 0 && (
        <List>
          <ListItem
            start={<RowIcon name="mistakes" />}
            title={<Link to="/practice/mistakes">{t('mistakes.open')}</Link>}
            end={
              <span className="review-state">{t('mistakes.count', { count: mistakeCount })}</span>
            }
          />
        </List>
      )}
      {modules.map((module) => (
        <ModuleDecks key={module.id} module={module} />
      ))}
    </>
  )
}

function NothingDue({ decks }: { decks: DeckSummary[] }) {
  const { t } = useTranslation('review')
  const date = useFormatDate({ time: true })
  const next = useNextDue(decks)
  const isStarted = decks.some(({ cardCount, newCount }) => cardCount > newCount)
  return (
    <section className="review-now">
      <p className="review-now-title">{t(isStarted ? 'nothingDue' : 'notStarted')}</p>
      <p className="review-note">
        {isStarted ? next && t('next', { date: date(next) }) : t('notStartedHint')}
      </p>
    </section>
  )
}

function ModuleDecks({ module }: { module: Overview['modules'][number] }) {
  const { t } = useTranslation('review')
  const headingId = useId()
  return (
    <section className="review-module" aria-labelledby={headingId}>
      <h2 id={headingId}>{module.title}</h2>
      {module.decks.length > 0 ? (
        <List>
          {module.decks.map((deck) => (
            <ListItem
              key={deck.id}
              start={<RowIcon name="cards" />}
              title={<Link to={`/practice/decks/${deck.id}`}>{deck.title}</Link>}
              end={<DeckState deck={deck} />}
            />
          ))}
        </List>
      ) : (
        <p className="review-note">{t(module.hasAccess ? 'empty.title' : 'moduleClosed')}</p>
      )}
    </section>
  )
}

/** Only the number that matters now: waiting cards, else new ones, else the size. */
function DeckState({ deck: { cardCount, newCount, dueCount } }: { deck: DeckSummary }) {
  const { t } = useTranslation('review')
  if (dueCount > 0) {
    return (
      <span className="review-state" data-due="">
        {t('deckDue', { count: dueCount })}
      </span>
    )
  }
  return (
    <span className="review-state">
      {newCount > 0 ? t('deckNew', { count: newCount }) : t('deckCards', { count: cardCount })}
    </span>
  )
}
