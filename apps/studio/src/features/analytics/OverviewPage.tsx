import { QueryContent, useUser } from '@exam-prep/app-core'
import type { AnalyticsOverview, ModuleActivity, Share } from '@exam-prep/contracts/analytics'
import {
  type Column,
  EmptyState,
  List,
  ListItem,
  ProgressRing,
  Table,
} from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { useDays, useOverview, useSales } from './api'

export function OverviewPage() {
  const { t } = useTranslation('analytics')
  const { roles } = useUser()
  const overview = useOverview(useDays())
  return (
    <>
      <QueryContent query={overview}>
        {(data) => (
          <div className="analytics" aria-busy={overview.isPlaceholderData}>
            <Learning {...data} />
          </div>
        )}
      </QueryContent>
      {/* The server refuses it to anyone else. */}
      {roles.includes('admin') && <Sales />}
      {overview.data && <p className="analytics-note">{t('scope')}</p>}
    </>
  )
}

function Learning({ activation, lessonCompletion, tests, retention, modules }: AnalyticsOverview) {
  const { t } = useTranslation('analytics')
  const columns: Column<ModuleActivity>[] = [
    { id: 'module', header: t('modules.module'), rowHeader: true, cell: ({ title }) => title },
    {
      id: 'students',
      header: t('modules.students'),
      align: 'end',
      cell: ({ activeStudents }) => activeStudents,
    },
    {
      id: 'lessons',
      header: t('modules.lessons'),
      align: 'end',
      cell: ({ lessonsCompleted }) => lessonsCompleted,
    },
    {
      id: 'tests',
      header: t('modules.tests'),
      align: 'end',
      cell: ({ testsFinished }) => testsFinished,
    },
    {
      id: 'average',
      header: t('modules.average'),
      align: 'end',
      cell: ({ averagePercent }) => percentText(averagePercent),
    },
  ]
  return (
    <>
      <List label={t('pages.overview')}>
        <ShareItem name="activation" share={activation} />
        <ShareItem name="lessonCompletion" share={lessonCompletion} />
        <ShareItem name="retention" share={retention} />
        {(['practice', 'mock'] as const).map((kind) => {
          const { finished, averagePercent, passed } = tests[kind]
          return (
            <Metric
              key={kind}
              name={kind}
              percent={averagePercent}
              amount={t('attempts', { count: finished })}
              detail={passed.total > 0 ? t('passed', { ...passed }) : undefined}
            />
          )
        })}
      </List>
      <section className="analytics-section">
        <h2>{t('modules.title')}</h2>
        <p className="analytics-note">{t('modules.definition')}</p>
        {modules.length === 0 ? (
          <EmptyState title={t('modules.empty')} />
        ) : (
          <Table
            caption={t('modules.title')}
            captionHidden
            columns={columns}
            rows={modules}
            rowKey={({ moduleId }) => moduleId}
          />
        )}
      </section>
    </>
  )
}

function Sales() {
  const { t } = useTranslation('analytics')
  const sales = useSales(useDays())
  return (
    <section className="analytics-section">
      <h2>{t('sales.title')}</h2>
      <QueryContent query={sales}>
        {({ conversion, grants }) => (
          <div className="analytics" aria-busy={sales.isPlaceholderData}>
            <List label={t('sales.title')}>
              <ShareItem name="conversion" share={conversion} />
              {grants.map(({ source, count }) => (
                <ListItem
                  key={source}
                  title={t(`sales.source.${source}.name`)}
                  note={t(`sales.source.${source}.definition`)}
                  end={<span className="analytics-count">{count}</span>}
                />
              ))}
            </List>
          </div>
        )}
      </QueryContent>
    </section>
  )
}

type MetricName =
  'activation' | 'lessonCompletion' | 'retention' | 'practice' | 'mock' | 'conversion'

function ShareItem({ name, share }: { name: MetricName; share: Share }) {
  const { count, total, percent } = share
  return <Metric name={name} percent={percent} amount={`${count} / ${total}`} />
}

function Metric({
  name,
  percent,
  amount,
  detail,
}: {
  name: MetricName
  percent: number | null
  /** What the percentage was counted from. */
  amount: string
  detail?: string | undefined
}) {
  const { t } = useTranslation('analytics')
  const title = t(`metrics.${name}.name`)
  return (
    <ListItem
      start={
        <ProgressRing label={title} value={percent ?? 0} size="3.5rem">
          {percentText(percent)}
        </ProgressRing>
      }
      title={title}
      note={t(`metrics.${name}.definition`)}
      end={
        <span className="analytics-amount">
          {amount}
          {detail && <small>{detail}</small>}
        </span>
      }
    />
  )
}

/** A dash when there was nothing to count, which is not the same as 0%. */
const percentText = (percent: number | null) => (percent === null ? '–' : `${percent}%`)
