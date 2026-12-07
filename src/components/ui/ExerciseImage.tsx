import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  extractGoogleDriveFileId,
  toDirectImageUrl,
  toGoogleDriveFallbackUrl,
  toGoogleDriveWebUrl,
  isGoogleDriveUrl,
  isLikelyGif,
} from '@/lib/googleDriveImage'
import { Dumbbell, ImageOff, ExternalLink, Loader2 } from 'lucide-react'

export interface ExerciseImageProps {
  src?: string | null
  alt: string
  className?: string
  fallbackClassName?: string
  objectFit?: 'cover' | 'contain'
  showBadge?: boolean
  showDriveLinkOnError?: boolean
}

export function ExerciseImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackClassName = 'w-full h-full min-h-[140px] flex flex-col items-center justify-center bg-surface-100 dark:bg-surface-800 text-surface-400 p-4 text-center',
  objectFit = 'cover',
  showBadge = true,
  showDriveLinkOnError = false,
}: ExerciseImageProps) {
  const { t } = useTranslation()
  const trimmed = src?.trim() || ''
  const isDrive = isGoogleDriveUrl(trimmed)
  const fileId = isDrive ? extractGoogleDriveFileId(trimmed) : null
  const directUrl = toDirectImageUrl(trimmed)

  const [currentSrc, setCurrentSrc] = useState<string | null>(directUrl)
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(trimmed))
  const [hasError, setHasError] = useState(false)
  const [usedFallback, setUsedFallback] = useState(false)
  const [prevSrc, setPrevSrc] = useState(src)

  // Reset state during render when source prop changes (idiomatic React pattern)
  if (prevSrc !== src) {
    setPrevSrc(src)
    setCurrentSrc(directUrl)
    setIsLoading(Boolean(trimmed))
    setHasError(false)
    setUsedFallback(false)
  }

  const handleError = () => {
    // If primary CDN fails, attempt Google Drive thumbnail fallback
    if (!usedFallback && trimmed && isDrive) {
      const fallbackUrl = toGoogleDriveFallbackUrl(trimmed)
      if (fallbackUrl && fallbackUrl !== currentSrc) {
        setUsedFallback(true)
        setCurrentSrc(fallbackUrl)
        return
      }
    }
    // Both attempts failed or not a Google Drive URL
    setIsLoading(false)
    setHasError(true)
  }

  const handleLoad = () => {
    setIsLoading(false)
    setHasError(false)
  }

  // 1. Empty/Missing URL State
  if (!trimmed) {
    return (
      <div className={fallbackClassName}>
        <Dumbbell className="h-10 w-10 text-surface-300 dark:text-surface-600 mb-2" />
        <span className="text-xs font-medium text-surface-400">
          {alt || t('exercises.noImageProvided')}
        </span>
      </div>
    )
  }

  // 2. Error State
  if (hasError || !currentSrc) {
    const driveWebUrl = fileId ? toGoogleDriveWebUrl(trimmed) : null

    return (
      <div className={fallbackClassName}>
        <ImageOff className="h-8 w-8 text-amber-500 dark:text-amber-400 mb-2" />
        <span className="text-xs font-semibold text-surface-800 dark:text-surface-200 text-center max-w-xs">
          {isDrive ? t('exercises.imageUnavailable') : t('exercises.loadFailed')}
        </span>

        {isDrive && (
          <p className="text-[11px] text-surface-500 dark:text-surface-400 text-center mt-1.5 max-w-xs leading-relaxed">
            {t('exercises.drivePermissionInstructions')}
          </p>
        )}

        {isDrive && driveWebUrl && showDriveLinkOnError && (
          <a
            href={driveWebUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-200 dark:bg-surface-700 hover:bg-surface-300 dark:hover:bg-surface-600 text-surface-800 dark:text-surface-100 text-xs font-medium transition-colors shadow-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalLink className="h-3.5 w-3.5 text-primary-500" />
            {t('exercises.checkDriveLink')}
          </a>
        )}
      </div>
    )
  }

  const isGif = isLikelyGif(trimmed)
  const fitClass = objectFit === 'contain' ? 'object-contain' : 'object-cover'

  return (
    <div className="relative w-full h-full overflow-hidden flex items-center justify-center bg-surface-50 dark:bg-surface-900">
      {/* Loading state indicator */}
      {isLoading && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-surface-100/80 dark:bg-surface-800/80 backdrop-blur-xs">
          <Loader2 className="h-6 w-6 animate-spin text-primary-500 mb-1.5" />
          <span className="text-[11px] font-medium text-surface-500 dark:text-surface-400">
            {t('exercises.loadingImage')}
          </span>
        </div>
      )}

      <img
        src={currentSrc}
        alt={alt}
        className={`${className} ${fitClass} ${isLoading ? 'opacity-0' : 'opacity-100 transition-opacity duration-200'}`}
        onLoad={handleLoad}
        onError={handleError}
        loading="lazy"
        referrerPolicy="no-referrer"
      />

      {showBadge && isGif && !hasError && !isLoading && (
        <div className="absolute top-2 start-2 bg-black/75 backdrop-blur-xs text-white text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider shadow-xs pointer-events-none z-20">
          {t('exercises.gifBadge')}
        </div>
      )}
    </div>
  )
}
