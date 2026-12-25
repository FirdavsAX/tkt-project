import { type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Badge,
  Button,
  CheckboxField,
  Dialog,
  EmptyState,
  ErrorState,
  LessonText,
  List,
  ListItem,
  LoadingState,
  Matching,
  MultipleChoice,
  Notice,
  ProgressRing,
  SelectField,
  type Sort,
  SuccessState,
  Table,
  TextAreaField,
  TextField,
  useToast,
} from '../../src/components'
import { languages } from '../../src/i18n'
import { contentLang, lessonMarkdown, matching, multipleChoice, topics } from './content'

const themes = ['system', 'light', 'dark'] as const
const languageNames = { 'uz-Latn': 'Oʻzbekcha', en: 'English', 'uz-Cyrl': 'Ўзбекча' }

export function Showcase() {
  const { t, i18n } = useTranslation('showcase')
  const [theme, setTheme] = useState<string>('system')

  useEffect(() => {
    if (theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = theme
  }, [theme])

  return (
    <main className="showcase">
      <header className="showcase-header">
        <h1>{t('title')}</h1>
        <div className="showcase-row">
          <SelectField
            label={t('language')}
            value={i18n.language}
            onChange={(event) => i18n.changeLanguage(event.target.value)}
          >
            {languages.map((language) => (
              <option key={language} value={language} lang={language}>
                {languageNames[language]}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t('theme')}
            value={theme}
            onChange={(event) => setTheme(event.target.value)}
          >
            {themes.map((name) => (
              <option key={name} value={name}>
                {t(`themes.${name}`)}
              </option>
            ))}
          </SelectField>
        </div>
      </header>

      <Section title={t('questions.title')}>
        <Questions />
      </Section>
      <Section title={t('lesson.title')}>
        <LessonText markdown={lessonMarkdown} contentLang={contentLang} />
      </Section>
      <Section title={t('progress.title')}>
        <div className="showcase-row">
          <ProgressRing label={t('progress.none')} value={0} />
          <ProgressRing label={t('progress.some')} value={7} max={12} />
          <ProgressRing label={t('progress.all')} value={12} max={12} />
          <ProgressRing label={t('progress.some')} value={7} max={12} size="7rem">
            7 / 12
          </ProgressRing>
        </div>
      </Section>
      <Section title={t('states.title')}>
        <div className="showcase-grid">
          <LoadingState />
          <EmptyState
            title={t('states.emptyTitle')}
            description={t('states.emptyDescription')}
            action={<Button variant="primary">{t('states.emptyAction')}</Button>}
          />
          <ErrorState onRetry={() => {}} />
          <SuccessState
            title={t('states.successTitle')}
            description={t('states.successDescription')}
          />
        </div>
      </Section>
      <Section title={t('buttons.title')}>
        <div className="showcase-row">
          <Button variant="primary">{t('buttons.primary')}</Button>
          <Button>{t('buttons.secondary')}</Button>
          <Button variant="quiet">{t('buttons.quiet')}</Button>
          <Button variant="danger">{t('buttons.danger')}</Button>
          <Button variant="primary" loading>
            {t('buttons.loading')}
          </Button>
          <Button disabled>{t('buttons.disabled')}</Button>
        </div>
      </Section>
      <Section title={t('form.title')}>
        <div className="showcase-grid">
          <TextField label={t('form.name')} hint={t('form.nameHint')} required />
          <TextField
            label={t('form.threshold')}
            error={t('form.thresholdError')}
            inputMode="numeric"
            defaultValue="170"
          />
          <SelectField label={t('form.level')}>
            <option>{t('form.easy')}</option>
            <option>{t('form.hard')}</option>
          </SelectField>
          <TextAreaField label={t('form.note')} />
          <CheckboxField label={t('form.shuffle')} defaultChecked />
        </div>
      </Section>
      <Section title={t('list.title')}>
        <List>
          <ListItem
            title={<a href="#list">{t('list.lesson')}</a>}
            note={t('list.lessonNote')}
            start={<ProgressRing label={t('list.lesson')} value={58} size="2.75rem" />}
          />
          <ListItem
            title={t('list.published')}
            end={<Badge tone="success">{t('list.publishedState')}</Badge>}
          />
          <ListItem title={t('list.draft')} end={<Badge>{t('list.draftState')}</Badge>} />
          <ListItem
            title={t('list.archived')}
            end={<Badge tone="muted">{t('list.archivedState')}</Badge>}
          />
        </List>
      </Section>
      <Section title={t('table.title')}>
        <Topics />
      </Section>
      <Section title={t('dialog.title')}>
        <Messages />
      </Section>
      <Section title={t('font.title')}>
        {languages.map((language) => (
          <p key={language} className="showcase-specimen" lang={language}>
            {t('font.sample', { lng: language })}
          </p>
        ))}
        <p className="showcase-specimen">Oʻ oʻ Gʻ gʻ Sh Ch ʼ Ў ў Қ қ Ғ ғ Ҳ ҳ 0123456789</p>
      </Section>
    </main>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="showcase-section">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function Questions() {
  const { t } = useTranslation('showcase')
  const [choice, setChoice] = useState<string | null>(null)
  const [matches, setMatches] = useState<Record<string, string>>({})
  const [reviewing, setReviewing] = useState(false)
  return (
    <>
      <CheckboxField
        label={t('questions.review')}
        checked={reviewing}
        onChange={(event) => setReviewing(event.target.checked)}
      />
      <MultipleChoice
        number={1}
        prompt={multipleChoice.prompt}
        options={multipleChoice.options}
        value={choice}
        onChange={setChoice}
        review={reviewing ? multipleChoice.review : undefined}
        contentLang={contentLang}
      />
      <Matching
        startNumber={2}
        instructions={matching.instructions}
        options={matching.options}
        questions={matching.questions.map(({ id, prompt, review }) => ({
          id,
          prompt,
          review: reviewing ? review : undefined,
        }))}
        value={matches}
        onChange={(questionId, optionId) =>
          setMatches((current) => ({ ...current, [questionId]: optionId }))
        }
        contentLang={contentLang}
      />
    </>
  )
}

function Topics() {
  const { t } = useTranslation('showcase')
  const [sort, setSort] = useState<Sort>({ columnId: 'name', direction: 'ascending' })
  const sign = sort.direction === 'ascending' ? 1 : -1
  const rows = topics.toSorted(
    (a, b) => sign * (sort.columnId === 'count' ? a.count - b.count : a.name.localeCompare(b.name)),
  )
  return (
    <Table
      caption={t('table.caption')}
      rows={rows}
      rowKey={(row) => row.id}
      sort={sort}
      onSortChange={setSort}
      columns={[
        {
          id: 'name',
          header: t('table.topic'),
          cell: (row) => <span lang={contentLang}>{row.name}</span>,
          sortable: true,
          rowHeader: true,
        },
        { id: 'updated', header: t('table.updated'), cell: (row) => row.updated },
        {
          id: 'count',
          header: t('table.count'),
          cell: (row) => row.count,
          sortable: true,
          align: 'end',
        },
      ]}
    />
  )
}

function Messages() {
  const { t } = useTranslation('showcase')
  const [open, setOpen] = useState(false)
  const showToast = useToast()
  return (
    <>
      <div className="showcase-row">
        <Button variant="primary" onClick={() => setOpen(true)}>
          {t('dialog.open')}
        </Button>
        <Button onClick={() => showToast(t('dialog.failed'), 'danger')}>
          {t('dialog.failure')}
        </Button>
      </div>
      <Dialog
        open={open}
        title={t('dialog.heading')}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button onClick={() => setOpen(false)}>{t('buttons.secondary')}</Button>
            <Button
              variant="primary"
              onClick={() => {
                setOpen(false)
                showToast(t('dialog.done'))
              }}
            >
              {t('dialog.confirm')}
            </Button>
          </>
        }
      >
        {t('dialog.body')}
      </Dialog>
      <div className="showcase-grid">
        <Notice>{t('notice.info')}</Notice>
        <Notice tone="success">{t('notice.success')}</Notice>
        <Notice tone="warning">{t('notice.warning')}</Notice>
        <Notice tone="danger">{t('notice.danger')}</Notice>
      </div>
    </>
  )
}
