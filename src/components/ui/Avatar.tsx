import { useState, type ImgHTMLAttributes } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/utils/cn'
import { User } from 'lucide-react'

export interface AvatarProps extends ImgHTMLAttributes<HTMLImageElement> {
  name?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
}

export function Avatar({
  src,
  alt,
  name,
  size = 'md',
  className,
  ...props
}: AvatarProps) {
  const { t } = useTranslation()
  const [hasError, setHasError] = useState(false)

  const sizeClasses = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-12 w-12 text-base',
    xl: 'h-16 w-16 text-lg',
  }

  const getInitials = (str?: string) => {
    if (!str) return ''
    const parts = str.trim().split(/\s+/)
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  }

  const initials = getInitials(name || alt)

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center shrink-0 rounded-full font-medium bg-primary-100 text-primary-700 dark:bg-primary-950 dark:text-primary-300 ring-2 ring-white dark:ring-surface-900 overflow-hidden select-none',
        sizeClasses[size],
        className
      )}
    >
      {src && !hasError ? (
        <img
          src={src}
          alt={alt || name || t('common.avatar')}
          onError={() => setHasError(true)}
          className="h-full w-full object-cover"
          {...props}
        />
      ) : initials ? (
        <span>{initials}</span>
      ) : (
        <User className="h-1/2 w-1/2 opacity-70" />
      )}
    </div>
  )
}

