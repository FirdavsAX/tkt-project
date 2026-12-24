import { useTranslation } from 'react-i18next'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { TableScroll } from './Table'

type LessonTextProps = {
  /** Raw HTML inside it is shown as text, never run. */
  markdown: string
  /** Language the methodist wrote in. It can differ from the interface language. */
  contentLang: string
}

/** Used by the student app and by the Studio preview, so both show the same text. */
export function LessonText({ markdown, contentLang }: LessonTextProps) {
  const { t, i18n } = useTranslation('ui')
  return (
    <div className="ui-lesson" lang={contentLang}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          // The page title is the only h1.
          h1: ({ children }) => <h2>{children}</h2>,
          h2: ({ children }) => <h3>{children}</h3>,
          h3: ({ children }) => <h4>{children}</h4>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
              <span className="ui-visually-hidden" lang={i18n.language}>
                {` (${t('opensNewTab')})`}
              </span>
            </a>
          ),
          table: ({ children }) => (
            <TableScroll label={t('table')}>
              <table className="ui-table">{children}</table>
            </TableScroll>
          ),
        }}
      >
        {markdown}
      </Markdown>
    </div>
  )
}
