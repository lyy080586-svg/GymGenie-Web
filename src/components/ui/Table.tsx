import { type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { EmptyState } from './EmptyState'
import { cn } from '@/utils/cn'
import { useTranslation } from 'react-i18next'

export interface Column<T> {
  key: string
  header: ReactNode
  render?: (row: T) => ReactNode
  className?: string
}

export interface TableProps<T> {
  columns: Column<T>[]
  data: T[]
  isLoading?: boolean
  emptyMessage?: string
  emptyActionLabel?: string
  onEmptyAction?: () => void
  onRowClick?: (row: T) => void
  pagination?: {
    page: number
    pageSize: number
    total: number
    onPageChange: (newPage: number) => void
  }
}

export function Table<T extends Record<string, unknown>>({
  columns,
  data,
  isLoading,
  emptyMessage,
  emptyActionLabel,
  onEmptyAction,
  onRowClick,
  pagination,
}: TableProps<T>) {
  const { t } = useTranslation()

  if (isLoading) {
    return (
      <div className="w-full bg-white dark:bg-surface-900 rounded-xl border border-surface-200 dark:border-surface-800 p-8 flex justify-center">
        <div className="flex items-center gap-3 text-surface-500">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" />
          <span>{t('common.loading')}</span>
        </div>
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <EmptyState
        title={emptyMessage || t('common.noDataAvailable')}
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
      />
    )
  }

  const totalPages = pagination ? Math.ceil(pagination.total / pagination.pageSize) : 1

  return (
    <div className="w-full overflow-hidden rounded-xl border border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900 shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left rtl:text-right text-sm">
          <thead className="bg-surface-50 dark:bg-surface-800/60 text-xs font-semibold text-surface-500 uppercase tracking-wider border-b border-surface-200 dark:border-surface-800">
            <tr>
              {columns.map((col) => (
                <th key={col.key} className={cn('px-5 py-3.5', col.className)}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-100 dark:divide-surface-800">
            {data.map((row, index) => (
              <tr
                key={(row.id as string) || index}
                onClick={() => onRowClick && onRowClick(row)}
                className={cn(
                  'transition-colors duration-150',
                  onRowClick
                    ? 'cursor-pointer hover:bg-surface-50/80 dark:hover:bg-surface-800/40'
                    : 'hover:bg-surface-50/40 dark:hover:bg-surface-800/20'
                )}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn('px-5 py-4 text-surface-700 dark:text-surface-300', col.className)}
                  >
                    {col.render ? col.render(row) : (row[col.key] as ReactNode)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagination && totalPages > 1 && (
        <div className="flex items-center justify-between px-5 py-3.5 border-t border-surface-200 dark:border-surface-800 bg-surface-50/50 dark:bg-surface-800/30 text-xs text-surface-500">
          <div>
            {t('common.showing')} {(pagination.page - 1) * pagination.pageSize + 1}{' '}
            {t('common.to')}{' '}
            {Math.min(pagination.page * pagination.pageSize, pagination.total)} {t('common.of')}{' '}
            {pagination.total} {t('common.entries')}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => pagination.onPageChange(pagination.page - 1)}
              aria-label={t('common.previousPage')}
              disabled={pagination.page <= 1}
              className="p-1 rounded-md border border-surface-200 dark:border-surface-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-surface-100 dark:hover:bg-surface-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 font-medium text-surface-700 dark:text-surface-300">
              {pagination.page} / {totalPages}
            </span>
            <button
              onClick={() => pagination.onPageChange(pagination.page + 1)}
              aria-label={t('common.nextPage')}
              disabled={pagination.page >= totalPages}
              className="p-1 rounded-md border border-surface-200 dark:border-surface-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-surface-100 dark:hover:bg-surface-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

