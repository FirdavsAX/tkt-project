import { LoadMore, QueryContent, useApi, useFormatDate } from '@exam-prep/app-core'
import { type AccountList, accountListSchema, staffRoleSchema } from '@exam-prep/contracts/identity'
import {
  Button,
  type Column,
  EmptyState,
  SelectField,
  Table,
  TextField,
} from '@exam-prep/ui/components'
import { useInfiniteQuery } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { AdminTabs, adminKey, toQuery } from './shared'

type Account = AccountList['users'][number]

export function UsersPage() {
  const { t } = useTranslation('admin')
  const api = useApi()
  const formatDate = useFormatDate()
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const role = staffRoleSchema.safeParse(params.get('role')).data

  const users = useInfiniteQuery({
    queryKey: [adminKey, 'users', search, role],
    queryFn: ({ pageParam, signal }) =>
      api(accountListSchema, `/v1/identity/users?${toQuery({ search, role, offset: pageParam })}`, {
        signal,
      }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.hasMore ? pages.reduce((count, page) => count + page.users.length, 0) : undefined,
  })

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setParams(
      toQuery({ search: String(form.get('search')).trim(), role: String(form.get('role')) }),
    )
  }

  const columns: Column<Account>[] = [
    {
      id: 'name',
      header: t('users.name'),
      rowHeader: true,
      cell: ({ id, name }) => <Link to={`/admin/users/${id}`}>{name || t('noName')}</Link>,
    },
    { id: 'telegram', header: t('telegramId'), cell: ({ telegramUserId }) => telegramUserId },
    {
      id: 'roles',
      header: t('roles.title'),
      cell: ({ roles }) => roles.map((name) => t(`roles.${name}`)).join(', '),
    },
    {
      id: 'created',
      header: t('registered'),
      cell: ({ createdAt }) => formatDate(createdAt),
    },
  ]

  return (
    <>
      <h1>{t('users.title')}</h1>
      <AdminTabs />
      <div className="admin-stack">
        {/* The key refills the fields when "Back" changes the address. */}
        <form className="admin-filter" key={params.toString()} onSubmit={filter}>
          <TextField
            label={t('users.search')}
            hint={t('users.searchHint')}
            type="search"
            name="search"
            maxLength={100}
            defaultValue={search}
          />
          <SelectField label={t('users.role')} name="role" defaultValue={role ?? ''}>
            <option value="">{t('users.anyRole')}</option>
            {staffRoleSchema.options.map((name) => (
              <option key={name} value={name}>
                {t(`roles.${name}`)}
              </option>
            ))}
          </SelectField>
          <Button type="submit">{t('users.find')}</Button>
        </form>
        <QueryContent query={users}>
          {({ pages }) => {
            // Somebody who registers meanwhile moves the last row to the next page too.
            const rows = [
              ...new Map(pages.flatMap((page) => page.users).map((user) => [user.id, user])),
            ].map(([, user]) => user)
            if (rows.length === 0) {
              return (
                <EmptyState title={t('users.empty')} description={t('users.emptyDescription')} />
              )
            }
            return (
              <>
                <Table
                  captionHidden
                  caption={t('users.title')}
                  columns={columns}
                  rows={rows}
                  rowKey={(user) => user.id}
                />
                <LoadMore query={users} />
              </>
            )
          }}
        </QueryContent>
      </div>
    </>
  )
}
