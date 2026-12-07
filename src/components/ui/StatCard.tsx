import { type ReactNode } from 'react'
import { Card } from './Card'
import { cn } from '@/utils/cn'

export interface StatCardProps {
  title: string
  value: string | number
  subtitle?: string
  icon?: ReactNode
  trend?: {
    value: number
    label?: string
    isPositive?: boolean
  }
  variant?: 'primary' | 'energy' | 'accent' | 'success' | 'warning' | 'danger' | 'neutral'
  className?: string
  onClick?: () => void
}

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  trend,
  variant = 'primary',
  className,
  onClick,
}: StatCardProps) {
  const iconVariants = {
    neutral: 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-300',
    primary: 'bg-primary-50 text-primary-600 dark:bg-primary-950 dark:text-primary-400',
    energy: 'bg-energy-50 text-energy-600 dark:bg-energy-950 dark:text-energy-400',
    accent: 'bg-accent-50 text-accent-600 dark:bg-accent-950 dark:text-accent-400',
    success: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400',
    warning: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400',
    danger: 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400',
  }

  return (
    <Card
      hover={!!onClick}
      onClick={onClick}
      className={cn('p-5 flex flex-col justify-between transition-all duration-200', onClick && 'cursor-pointer', className)}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-surface-500 dark:text-surface-400 uppercase tracking-wider">
            {title}
          </p>
          <p className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading mt-1.5">
            {value}
          </p>
        </div>
        {icon && (
          <div
            className={cn(
              'p-2.5 rounded-xl shrink-0 flex items-center justify-center',
              iconVariants[variant]
            )}
          >
            {icon}
          </div>
        )}
      </div>

      {(subtitle || trend) && (
        <div className="mt-3 flex items-center gap-2 text-xs text-surface-500 dark:text-surface-400">
          {trend && (
            <span
              className={cn(
                'font-semibold inline-flex items-center',
                trend.isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              )}
            >
              {trend.isPositive ? '+' : ''}{trend.value}%
            </span>
          )}
          {subtitle && <span>{subtitle}</span>}
        </div>
      )}
    </Card>
  )
}

