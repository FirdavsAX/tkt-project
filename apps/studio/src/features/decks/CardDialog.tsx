import { noContent, useApi } from '@exam-prep/app-core'
import { createdSchema } from '@exam-prep/contracts/catalog'
import {
  type CardInput,
  cardInputSchema,
  type StudioDeck,
} from '@exam-prep/contracts/learning-flashcards'
import { Notice, TextAreaField, TextField } from '@exam-prep/ui/components'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useChange } from '../lessons/api'
import { FormDialog, focusFirstError, Loaded } from '../lessons/parts'
import { useIdempotencyKey, useQuestionList } from '../questions/api'

type Card = StudioDeck['cards'][number]
type Form = { type: CardInput['type']; front: string; back: string; questionId: string }

const emptyForm: Form = { type: 'text', front: '', back: '', questionId: '' }

const formOf = (card: Card | undefined): Form =>
  card ? { ...emptyForm, ...card.content } : emptyForm

const inputOf = ({ type, front, back, questionId }: Form) =>
  type === 'text' ? { type, front, back } : { type, questionId }

/** Adds cards one after another, or changes one card. */
export function CardDialog({
  deck,
  card,
  onClose,
}: {
  deck: StudioDeck
  card?: Card
  onClose: () => void
}) {
  const { t } = useTranslation('decks')
  const api = useApi()
  const idempotency = useIdempotencyKey()
  const [form, setForm] = useState(() => formOf(card))
  const [checked, setChecked] = useState(false)
  const [addedCount, setAddedCount] = useState(0)
  const fields = useRef<HTMLDivElement>(null)
  const typeName = useId()
  const parsed = cardInputSchema.safeParse(inputOf(form))

  const add = useChange(
    (body: CardInput) =>
      api(createdSchema, `/v1/learning/studio/decks/${deck.id}/cards`, {
        method: 'POST',
        body,
        headers: idempotency.headersFor(body),
      }),
    {
      inDialog: true,
      onDone: () => {
        idempotency.finish()
        setAddedCount((count) => count + 1)
        setChecked(false)
        setForm({ ...emptyForm, type: form.type })
        fields.current?.querySelector<HTMLElement>('textarea, input')?.focus()
      },
    },
  )
  const edit = useChange(
    (body: CardInput) =>
      api(noContent, `/v1/learning/studio/cards/${card?.id}`, { method: 'PUT', body }),
    { done: t('done.edit'), inDialog: true, onDone: onClose },
  )
  const action = card ? edit : add

  function submit() {
    setChecked(true)
    if (parsed.success) action.mutate(parsed.data)
    else focusFirstError(fields.current)
  }

  const side = (name: 'front' | 'back') => ({
    label: t(`cards.${name}`),
    rows: 3,
    maxLength: 5000,
    value: form[name],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [name]: event.target.value }),
    error: checked && !form[name].trim() ? t(`cards.${name}Needed`) : undefined,
  })

  return (
    <FormDialog
      title={t(card ? 'cards.editTitle' : 'cards.add')}
      submit={t(card ? 'lessons:save' : 'cards.addSubmit')}
      {...(addedCount > 0 && { close: t('cards.finish') })}
      pending={action.isPending}
      error={action.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <fieldset className="builder-group">
        <legend>{t('cards.type')}</legend>
        {(['text', 'question'] as const).map((type) => (
          <label key={type} className="ui-checkbox">
            <input
              type="radio"
              name={typeName}
              checked={form.type === type}
              onChange={() => {
                setChecked(false)
                setForm({ ...form, type })
              }}
            />
            {t(`cards.types.${type}`)}
          </label>
        ))}
      </fieldset>
      <div className="builder-stack" ref={fields}>
        {form.type === 'text' ? (
          <>
            <TextAreaField {...side('front')} />
            <TextAreaField {...side('back')} />
          </>
        ) : (
          <QuestionPicker
            deck={deck}
            card={card}
            value={form.questionId}
            onChange={(questionId) => setForm({ ...form, questionId })}
          />
        )}
      </div>
      {checked && form.type === 'question' && !form.questionId && (
        <Notice tone="danger" announce>
          {t('cards.questionNeeded')}
        </Notice>
      )}
      <p className="builder-note" role="status">
        {addedCount > 0 && t('cards.added', { count: addedCount })}
      </p>
    </FormDialog>
  )
}

const pageSize = 20
const typingPause = 300

function QuestionPicker({
  deck,
  card,
  value,
  onChange,
}: {
  deck: StudioDeck
  card: Card | undefined
  value: string
  onChange: (questionId: string) => void
}) {
  const { t } = useTranslation('decks')
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const name = useId()
  const query = useQuestionList({
    moduleId: deck.moduleId,
    limit: pageSize,
    ...(search && { search }),
  })
  const used = new Set(
    deck.cards.flatMap(({ id, content }) =>
      content.type === 'question' && id !== card?.id ? [content.questionId] : [],
    ),
  )

  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), typingPause)
    return () => clearTimeout(timer)
  }, [text])

  return (
    <>
      <TextField
        type="search"
        label={t('cards.search')}
        maxLength={200}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Loaded query={query}>
        {({ items, total }) =>
          items.length === 0 ? (
            <p className="builder-note">{t('cards.nothingFound')}</p>
          ) : (
            <fieldset className="builder-group">
              <legend>{t('cards.chooseQuestion')}</legend>
              <div className="builder-choices">
                {items.map(({ id, status, current }) => (
                  <label key={id} className="ui-checkbox">
                    <input
                      type="radio"
                      name={name}
                      disabled={used.has(id)}
                      checked={value === id}
                      onChange={() => onChange(id)}
                    />
                    <span className="builder-tight">
                      <span className="builder-text">{current.prompt}</span>
                      {used.has(id) ? (
                        <span className="builder-note">{t('cards.used')}</span>
                      ) : (
                        status !== 'published' && (
                          <span className="builder-note">{t('cards.hidden')}</span>
                        )
                      )}
                    </span>
                  </label>
                ))}
              </div>
              {total > items.length && (
                <p className="builder-note">
                  {t('cards.more', { shown: items.length, count: total })}
                </p>
              )}
            </fieldset>
          )
        }
      </Loaded>
    </>
  )
}
