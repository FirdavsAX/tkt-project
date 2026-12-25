import { useApi } from '@exam-prep/app-core'
import { createdSchema } from '@exam-prep/contracts/catalog'
import type { StudioDeckList } from '@exam-prep/contracts/learning-flashcards'
import { Button, CheckboxField, EmptyState, Table, TextField } from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useChange, useDecks } from '../lessons/api'
import { FormDialog, Loaded, ModulePicker, StatusBadge, useChosenModule } from '../lessons/parts'
import { useDateFormat, useIdempotencyKey } from '../questions/api'

type Deck = StudioDeckList['decks'][number]

export function DecksPage() {
  const { t } = useTranslation('decks')
  const chosen = useChosenModule()
  return (
    <div className="builder-stack">
      <h1>{t('list.title')}</h1>
      <Loaded query={chosen.courses}>
        {() =>
          chosen.moduleId ? (
            <>
              <ModulePicker {...chosen} />
              <ModuleDecks key={chosen.moduleId} moduleId={chosen.moduleId} />
            </>
          ) : (
            <EmptyState title={t('lessons:noModules')} />
          )
        }
      </Loaded>
    </div>
  )
}

function ModuleDecks({ moduleId }: { moduleId: string }) {
  const { t } = useTranslation('decks')
  const query = useDecks(moduleId)
  const [isCreating, setIsCreating] = useState(false)
  return (
    <>
      <div>
        <Button variant="primary" onClick={() => setIsCreating(true)}>
          {t('list.create')}
        </Button>
      </div>
      <Loaded query={query}>
        {({ decks }) =>
          decks.length === 0 ? (
            <EmptyState title={t('list.empty')} description={t('list.emptyHint')} />
          ) : (
            <DeckTable decks={decks} />
          )
        }
      </Loaded>
      {isCreating && <CreateDialog moduleId={moduleId} onClose={() => setIsCreating(false)} />}
    </>
  )
}

function DeckTable({ decks }: { decks: Deck[] }) {
  const { t } = useTranslation('decks')
  const date = useDateFormat()
  const [showsArchived, setShowsArchived] = useState(false)
  const visible = decks.filter(({ status }) => showsArchived || status !== 'archived')
  return (
    <>
      {decks.some(({ status }) => status === 'archived') && (
        <CheckboxField
          label={t('lessons:list.showArchived')}
          checked={showsArchived}
          onChange={(event) => setShowsArchived(event.target.checked)}
        />
      )}
      {visible.length > 0 && (
        <Table
          caption={t('list.caption')}
          rows={visible}
          rowKey={({ id }) => id}
          columns={[
            {
              id: 'title',
              header: t('fields.title'),
              rowHeader: true,
              cell: ({ id, title }) => (
                <Link className="builder-link" to={`/decks/${id}`}>
                  {title}
                </Link>
              ),
            },
            {
              id: 'cards',
              header: t('fields.cards'),
              align: 'end',
              cell: ({ cardCount }) => cardCount,
            },
            {
              id: 'lessons',
              header: t('fields.lessons'),
              align: 'end',
              cell: ({ lessonIds }) => lessonIds.length,
            },
            {
              id: 'status',
              header: t('lessons:fields.status'),
              cell: ({ status }) => <StatusBadge status={status} />,
            },
            {
              id: 'updatedAt',
              header: t('fields.updatedAt'),
              cell: ({ updatedAt }) => date.format(new Date(updatedAt)),
            },
          ]}
        />
      )}
    </>
  )
}

function CreateDialog({ moduleId, onClose }: { moduleId: string; onClose: () => void }) {
  const { t } = useTranslation('decks')
  const api = useApi()
  const navigate = useNavigate()
  const idempotency = useIdempotencyKey()
  const [title, setTitle] = useState('')
  const [checked, setChecked] = useState(false)
  const create = useChange(
    (body: unknown) =>
      api(createdSchema, '/v1/learning/studio/decks', {
        method: 'POST',
        body,
        headers: idempotency.headersFor(body),
      }),
    { inDialog: true, onDone: ({ id }) => void navigate(`/decks/${id}`) },
  )
  return (
    <FormDialog
      title={t('list.create')}
      submit={t('lessons:create')}
      pending={create.isPending}
      error={create.error}
      onSubmit={() => {
        setChecked(true)
        if (!title.trim()) return
        create.mutate({
          moduleId,
          title: title.trim(),
          description: null,
          topicId: null,
          lessonIds: [],
        })
      }}
      onClose={onClose}
    >
      <TextField
        label={t('fields.title')}
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={checked && !title.trim() ? t('lessons:needed.title') : undefined}
      />
    </FormDialog>
  )
}
