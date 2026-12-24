import { SelectField, TextField } from '@exam-prep/ui/components'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCollections, useTags } from './api'
import { DifficultyField, ModuleField, SourceField, TopicField } from './fields'

const detailNames = ['topicId', 'type', 'difficulty', 'collectionId', 'tagId', 'sourceId'] as const
export const filterNames = ['search', 'moduleId', 'status', ...detailNames] as const
type Filters = Partial<Record<(typeof filterNames)[number], string>>

const typingPause = 300

export function QuestionFilters({
  query,
  onChange,
}: {
  query: Filters
  onChange: (values: Filters) => void
}) {
  const { t } = useTranslation('questions')
  const { data: collections = [] } = useCollections()
  const { data: tags = [] } = useTags()
  const all = t('filters.all')
  const detailCount = detailNames.filter((name) => query[name]).length
  // Open from the start when the address already has such a filter.
  const [open, setOpen] = useState(detailCount > 0)
  const field = (name: (typeof filterNames)[number]) => ({
    value: query[name] ?? '',
    onChange: (value: string) => onChange({ [name]: value }),
    emptyLabel: all,
  })
  const select = (name: (typeof filterNames)[number]) => ({
    value: query[name] ?? '',
    onChange: (event: { target: { value: string } }) => onChange({ [name]: event.target.value }),
  })

  return (
    <search className="questions-stack">
      <div className="questions-filters">
        <SearchField value={query.search ?? ''} onChange={(search) => onChange({ search })} />
        <ModuleField
          {...field('moduleId')}
          onChange={(moduleId) => onChange({ moduleId, topicId: '' })}
        />
        <SelectField label={t('fields.status')} {...select('status')}>
          <option value="">{t('filters.notArchived')}</option>
          <option value="draft">{t('status.draft')}</option>
          <option value="published">{t('status.published')}</option>
          <option value="archived">{t('status.archived')}</option>
        </SelectField>
      </div>
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>
          {t('filters.more')}
          {detailCount > 0 && ` (${detailCount})`}
        </summary>
        <div className="questions-filters">
          <TopicField
            {...field('topicId')}
            moduleId={query.moduleId ?? ''}
            hint={query.moduleId ? undefined : t('filters.moduleFirst')}
          />
          <SelectField label={t('fields.type')} {...select('type')}>
            <option value="">{all}</option>
            <option value="multiple_choice">{t('type.multiple_choice')}</option>
            <option value="matching">{t('type.matching')}</option>
          </SelectField>
          <DifficultyField {...field('difficulty')} />
          <SelectField label={t('fields.collection')} {...select('collectionId')}>
            <option value="">{all}</option>
            {collections.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
          <SelectField label={t('fields.tag')} {...select('tagId')}>
            <option value="">{all}</option>
            {tags.map(({ id, name, questionCount }) => (
              <option key={id} value={id}>
                {name} ({questionCount})
              </option>
            ))}
          </SelectField>
          <SourceField {...field('sourceId')} />
        </div>
      </details>
    </search>
  )
}

/** Searches after a pause in typing, not on every letter. */
function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation('questions')
  const [text, setText] = useState(value)
  const [known, setKnown] = useState(value)
  // The address changed by itself, for example when the filters were cleared.
  if (value !== known) {
    setKnown(value)
    if (value !== text.trim()) setText(value)
  }

  useEffect(() => {
    const next = text.trim()
    if (next === value) return
    const timer = setTimeout(() => onChange(next), typingPause)
    return () => clearTimeout(timer)
  })

  return (
    <TextField
      type="search"
      label={t('filters.search')}
      maxLength={200}
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  )
}
