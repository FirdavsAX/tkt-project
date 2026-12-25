import { Button, ErrorState, LoadingState, Notice } from '@exam-prep/ui/components'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type Query<Data> = {
  data: Data | undefined
  isError: boolean
  isFetching: boolean
  refetch: () => unknown
}

/** A query's loading and error states. Loaded data stays when a later refresh fails. */
export function QueryContent<Data>({
  query,
  children,
}: {
  query: Query<Data>
  children: (data: Data) => ReactNode
}) {
  if (query.data !== undefined) return children(query.data)
  if (query.isError) {
    return <ErrorState onRetry={() => void query.refetch()} retrying={query.isFetching} />
  }
  return <LoadingState />
}

type PagedQuery = {
  hasNextPage: boolean
  isFetchingNextPage: boolean
  isFetchNextPageError: boolean
  fetchNextPage: () => unknown
}

/** The button under a list loaded with `useInfiniteQuery`. */
export function LoadMore({ query }: { query: PagedQuery }) {
  const { t } = useTranslation('app')
  if (!query.hasNextPage) return null
  return (
    <>
      {query.isFetchNextPageError && (
        <Notice tone="danger" announce>
          {t('loadMoreFailed')}
        </Notice>
      )}
      <Button loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
        {t('loadMore')}
      </Button>
    </>
  )
}
