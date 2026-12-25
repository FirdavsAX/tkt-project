import { SelectField } from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ReportIssue } from '../report-issue/ReportIssue'
import type { Step } from './steps'

type Asked = { id: string; questionVersionId: string }

/** A report names one question, so in a matching set the student says which. */
export function QuestionReport({ step }: { step: Step<Asked> }) {
  const { t } = useTranslation('tests')
  const { questions, start } = step
  const [id, setId] = useState(questions[0].id)
  const question = questions.find((item) => item.id === id) ?? questions[0]
  return (
    <div className="tests-report">
      {questions.length > 1 && (
        <SelectField
          label={t('question')}
          value={question.id}
          onChange={(event) => setId(event.target.value)}
        >
          {questions.map((item, index) => (
            <option key={item.id} value={item.id}>
              {start + index}
            </option>
          ))}
        </SelectField>
      )}
      <ReportIssue target={{ type: 'question', versionId: question.questionVersionId }} />
    </div>
  )
}
