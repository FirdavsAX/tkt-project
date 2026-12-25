import { noContent, useApi } from '@exam-prep/app-core'
import {
  type DeckInput,
  deckInputSchema,
  maxDeckCards,
  type StudioDeck,
} from '@exam-prep/contracts/learning-flashcards'
import {
  Button,
  CheckboxField,
  EmptyState,
  IconButton,
  Notice,
  TextAreaField,
  TextField,
} from '@exam-prep/ui/components'
import { type FormEvent, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { inOrder, swap, useChange, useErrorText, useLessons, useReorder } from '../lessons/api'
import {
  FormDialog,
  focusFirstError,
  LeaveGuard,
  Loaded,
  MoveButtons,
  StatusBadge,
} from '../lessons/parts'
import { TopicField } from '../questions/fields'
import { deckKey, useDeck } from './api'
import { CardDialog } from './CardDialog'
import { DeckPreview } from './DeckPreview'

type Card = StudioDeck['cards'][number]

export function DeckPage() {
  const { t } = useTranslation('decks')
  const { id = '' } = useParams()
  const query = useDeck(id)
  const moduleId = query.data?.moduleId
  return (
    <div className="builder-stack">
      <Link className="builder-back" to={`/decks${moduleId ? `?module=${moduleId}` : ''}`}>
        {t('editor.back')}
      </Link>
      <h1>{t('editor.title')}</h1>
      <Loaded query={query}>
        {(deck) => (
          <div key={deck.id} className="builder-stack">
            <DeckToolbar deck={deck} />
            {deck.status === 'archived' && <Notice>{t('editor.archived')}</Notice>}
            {deck.status === 'published' && <Notice>{t('editor.atOnce')}</Notice>}
            <div className="builder-columns">
              <Cards deck={deck} />
              <DeckDetails deck={deck} />
            </div>
          </div>
        )}
      </Loaded>
    </div>
  )
}

/** Students see a question card only while its question is published. */
export const isVisible = ({ content }: Card) =>
  content.type === 'text' || content.status === 'published'

function DeckToolbar({ deck }: { deck: StudioDeck }) {
  const { t } = useTranslation('decks')
  const api = useApi()
  const [dialog, setDialog] = useState<'archive' | 'preview' | null>(null)
  const publish = useChange(
    () => api(noContent, `/v1/learning/studio/decks/${deck.id}/publish`, { method: 'POST' }),
    { done: t('done.publish') },
  )
  const archive = useChange(
    () => api(noContent, `/v1/learning/studio/decks/${deck.id}/archive`, { method: 'POST' }),
    { done: t('done.archive'), inDialog: true, onDone: () => setDialog(null) },
  )
  const visible = deck.cards.filter(isVisible)
  return (
    <div className="builder-row">
      <StatusBadge status={deck.status} />
      {deck.status !== 'published' && (
        <Button loading={publish.isPending} onClick={() => publish.mutate()}>
          {t(`lessons:actions.${deck.status === 'archived' ? 'restore' : 'publish'}`)}
        </Button>
      )}
      <Button disabled={visible.length === 0} onClick={() => setDialog('preview')}>
        {t('lessons:actions.preview')}
      </Button>
      {deck.status !== 'archived' && (
        <Button onClick={() => setDialog('archive')}>{t('lessons:actions.archive')}</Button>
      )}
      {dialog === 'preview' && <DeckPreview cards={visible} onClose={() => setDialog(null)} />}
      {dialog === 'archive' && (
        <FormDialog
          title={t('archive.title')}
          submit={t('lessons:actions.archive')}
          danger
          pending={archive.isPending}
          error={archive.error}
          onSubmit={() => archive.mutate()}
          onClose={() => setDialog(null)}
        >
          <p className="builder-note">{t('archive.note')}</p>
        </FormDialog>
      )}
    </div>
  )
}

const inputOf = ({ title, description, topicId, lessonIds }: DeckInput): DeckInput => ({
  title: title.trim(),
  description: description?.trim() || null,
  topicId,
  lessonIds: lessonIds.toSorted(),
})
const sameInput = (a: DeckInput, b: DeckInput) =>
  JSON.stringify(inputOf(a)) === JSON.stringify(inputOf(b))

function DeckDetails({ deck }: { deck: StudioDeck }) {
  const { t } = useTranslation('decks')
  const api = useApi()
  const errorText = useErrorText()
  const lessons = useLessons(deck.moduleId)
  const saved = useMemo(() => inputOf(deck), [deck])
  const [base, setBase] = useState(saved)
  const [seen, setSeen] = useState(saved)
  const [form, setForm] = useState(saved)
  const [checked, setChecked] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const isDirty = !sameInput(form, base)
  const save = useChange(
    (body: DeckInput) =>
      api(noContent, `/v1/learning/studio/decks/${deck.id}`, { method: 'PUT', body }),
    { done: t('done.save'), inDialog: true },
  )

  // The server's copy changed. It never replaces unsaved work.
  if (saved !== seen) {
    setSeen(saved)
    if (!isDirty && !sameInput(saved, base)) {
      setBase(saved)
      setForm(saved)
    }
  }
  const isOutdated = isDirty && !save.isPending && !sameInput(saved, base)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (save.isPending) return
    setChecked(true)
    const next = deckInputSchema.safeParse(inputOf(form))
    if (!next.success) {
      focusFirstError(formRef.current)
      return
    }
    save.mutate(next.data, {
      onSuccess: () => {
        setChecked(false)
        setBase(next.data)
        setForm(next.data)
      },
    })
  }

  return (
    <form className="builder-card" ref={formRef} onSubmit={submit} noValidate>
      <h2>{t('editor.details')}</h2>
      <fieldset className="builder-plain builder-stack" disabled={save.isPending}>
        <TextField
          label={t('fields.title')}
          maxLength={200}
          value={form.title}
          onChange={(event) => setForm({ ...form, title: event.target.value })}
          error={checked && !form.title.trim() ? t('lessons:needed.title') : undefined}
        />
        <TextAreaField
          label={t('fields.description')}
          rows={3}
          maxLength={5000}
          value={form.description ?? ''}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
        />
        <TopicField
          moduleId={deck.moduleId}
          value={form.topicId ?? ''}
          onChange={(topicId) => setForm({ ...form, topicId: topicId || null })}
          emptyLabel={t('lessons:noTopic')}
        />
        <fieldset className="builder-group">
          <legend>{t('fields.lessons')}</legend>
          <Loaded query={lessons}>
            {(data) => {
              const shown = data.lessons.filter(
                ({ id, status }) => status !== 'archived' || form.lessonIds.includes(id),
              )
              if (shown.length === 0) return <p className="builder-note">{t('editor.noLessons')}</p>
              return (
                <div className="builder-choices">
                  {shown.map(({ id, title }) => (
                    <CheckboxField
                      key={id}
                      label={title}
                      checked={form.lessonIds.includes(id)}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          lessonIds: event.target.checked
                            ? [...form.lessonIds, id]
                            : form.lessonIds.filter((other) => other !== id),
                        })
                      }
                    />
                  ))}
                </div>
              )
            }}
          </Loaded>
        </fieldset>
      </fieldset>
      {isOutdated && <Notice tone="warning">{t('editor.outdated')}</Notice>}
      {save.isError && (
        <Notice tone="danger" title={t('editor.failed')} announce>
          {errorText(save.error)}
        </Notice>
      )}
      <div className="builder-row">
        <Button variant="primary" type="submit" loading={save.isPending} disabled={!isDirty}>
          {t('lessons:save')}
        </Button>
        {isDirty && <span className="builder-note">{t('lessons:editor.unsaved')}</span>}
      </div>
      <LeaveGuard isDirty={isDirty} />
    </form>
  )
}

function Cards({ deck }: { deck: StudioDeck }) {
  const { t } = useTranslation('decks')
  const api = useApi()
  const [open, setOpen] = useState<{ name: 'edit' | 'remove'; card: Card } | 'new' | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const { cards } = deck
  const reorder = useReorder<StudioDeck>(
    deckKey(deck.id),
    `/v1/learning/studio/decks/${deck.id}/card-order`,
    (data, ids) => ({ ...data, cards: inOrder(data.cards, ids) }),
  )
  const remove = useChange(
    (id: string) => api(noContent, `/v1/learning/studio/cards/${id}/archive`, { method: 'POST' }),
    {
      done: t('done.remove'),
      inDialog: true,
      onDone: () => {
        setOpen(null)
        // The card's own button is gone.
        requestAnimationFrame(() => heading.current?.focus())
      },
    },
  )
  const close = () => setOpen(null)

  return (
    <section className="builder-stack">
      <h2 ref={heading} tabIndex={-1}>
        {t('cards.title', { count: cards.length })}
      </h2>
      <div className="builder-row">
        <Button
          variant="primary"
          disabled={cards.length >= maxDeckCards}
          onClick={() => setOpen('new')}
        >
          {t('cards.add')}
        </Button>
        {cards.length >= maxDeckCards && (
          <span className="builder-note">{t('lessons:errors.deck_full')}</span>
        )}
      </div>
      {cards.length === 0 ? (
        <EmptyState title={t('cards.empty')} description={t('cards.emptyHint')} />
      ) : (
        <ol className="builder-list">
          {cards.map((card, index) => {
            const { content } = card
            const name = content.type === 'text' ? content.front : content.prompt
            // Long texts would make the names of the buttons unreadable.
            const shortName = name.length > 60 ? `${name.slice(0, 60)}…` : name
            return (
              <li key={card.id}>
                <span className="builder-tight">
                  <span className="builder-text">
                    <strong>{name}</strong>
                  </span>
                  {content.type === 'text' ? (
                    <span className="builder-text builder-note">{content.back}</span>
                  ) : (
                    <span className="builder-note">
                      {t(isVisible(card) ? 'cards.question' : 'cards.hidden')}
                    </span>
                  )}
                </span>
                <span className="builder-tools">
                  <MoveButtons
                    name={shortName}
                    index={index}
                    count={cards.length}
                    onMove={(to) =>
                      reorder.mutate(
                        swap(
                          cards.map(({ id }) => id),
                          index,
                          to,
                        ),
                      )
                    }
                  />
                  <Button
                    variant="quiet"
                    aria-label={t('cards.editNamed', { name: shortName })}
                    onClick={() => setOpen({ name: 'edit', card })}
                  >
                    {t('cards.edit')}
                  </Button>
                  <IconButton
                    icon="close"
                    label={t('cards.remove', { name: shortName })}
                    onClick={() => {
                      remove.reset()
                      setOpen({ name: 'remove', card })
                    }}
                  />
                </span>
              </li>
            )
          })}
        </ol>
      )}
      {open === 'new' && <CardDialog deck={deck} onClose={close} />}
      {open !== null && open !== 'new' && open.name === 'edit' && (
        <CardDialog deck={deck} card={open.card} onClose={close} />
      )}
      {open !== null && open !== 'new' && open.name === 'remove' && (
        <FormDialog
          title={t('cards.removeTitle')}
          submit={t('cards.removeSubmit')}
          danger
          pending={remove.isPending}
          error={remove.error}
          onSubmit={() => remove.mutate(open.card.id)}
          onClose={close}
        >
          <p className="builder-note">{t('cards.removeNote')}</p>
        </FormDialog>
      )}
    </section>
  )
}
