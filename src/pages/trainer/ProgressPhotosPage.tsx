import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { progressPhotoService } from '@/services/progressPhotoService'
import { traineeService, type TraineeDetail } from '@/services/traineeService'
import { useAuthStore } from '@/stores/authStore'
import type { ProgressPhoto } from '@/types'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { Camera, Calendar, ShieldCheck } from 'lucide-react'

export function ProgressPhotosPage() {
  const { t, i18n } = useTranslation()
  const { profile } = useAuthStore()

  const [trainees, setTrainees] = useState<TraineeDetail[]>([])
  const [selectedTraineeId, setSelectedTraineeId] = useState<string>('')
  const [photos, setPhotos] = useState<{ before?: ProgressPhoto; after?: ProgressPhoto }>({})
  const [photoUrls, setPhotoUrls] = useState<{ before?: string; after?: string }>({})
  const [isLoading, setIsLoading] = useState(true)

  const currentDate = new Date()
  const currentMonth = currentDate.getMonth() + 1
  const currentYear = currentDate.getFullYear()

  useEffect(() => {
    async function loadTrainees() {
      if (!profile) return
      const myTrainees = await traineeService.getAssignedTrainees(profile.id)
      setTrainees(myTrainees)
      if (myTrainees.length > 0) {
        setSelectedTraineeId(myTrainees[0].id)
      } else {
        setIsLoading(false)
      }
    }
    loadTrainees()
  }, [profile])

  useEffect(() => {
    async function loadPhotos() {
      if (!selectedTraineeId) return
      setIsLoading(true)
      const data = await progressPhotoService.getMonthlyPhotosForTrainee(
        selectedTraineeId,
        currentMonth,
        currentYear
      )
      setPhotos(data)

      const urls: { before?: string; after?: string } = {}
      if (data.before) {
        urls.before = (await progressPhotoService.getPhotoSignedUrl(data.before.storage_path)) || undefined
      }
      if (data.after) {
        urls.after = (await progressPhotoService.getPhotoSignedUrl(data.after.storage_path)) || undefined
      }
      setPhotoUrls(urls)
      setIsLoading(false)
    }
    loadPhotos()
  }, [selectedTraineeId])

  const traineeOptions = trainees.map((tr) => ({
    value: tr.id,
    label: tr.full_name,
  }))

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('progressPhotos.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {t('progressPhotos.description')}
          </p>
        </div>

        <div className="w-full sm:w-64">
          <Select
            placeholder={t('progressPhotos.selectTrainee')}
            options={traineeOptions}
            value={selectedTraineeId}
            onChange={(e) => setSelectedTraineeId(e.target.value)}
          />
        </div>
      </div>

      {/* Security notice banner */}
      <div className="p-4 rounded-2xl bg-primary-50 dark:bg-primary-950/40 border border-primary-200 dark:border-primary-800 text-xs text-primary-800 dark:text-primary-300 flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 text-primary-600 dark:text-primary-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">{t('progressPhotos.confidentialTitle')}</p>
          <p className="mt-0.5 text-primary-700/80 dark:text-primary-400">
            {t('progressPhotos.confidentialDescription')}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="p-12 text-center text-surface-400">{t('progressPhotos.loading')}</div>
      ) : !selectedTraineeId ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-surface-200 dark:border-surface-800 text-surface-400">
          {t('progressPhotos.noAssignedTrainees')}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Period Card */}
          <div className="flex items-center justify-between p-4 rounded-2xl border border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-energy-50 dark:bg-energy-950/60 text-energy-600 dark:text-energy-400 flex items-center justify-center">
                <Calendar className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-surface-400">{t('progressPhotos.trackingPeriod')}</p>
                <p className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                  {t('progressPhotos.monthLabel', { month: currentMonth, year: currentYear })}
                </p>
              </div>
            </div>

            <Badge variant="energy" size="md">
              {t('progressPhotos.currentMonthOnly')}
            </Badge>
          </div>

          {/* Before & After Visual Comparison Side-by-Side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Before Photo */}
            <Card className="overflow-hidden flex flex-col">
              <CardHeader className="bg-surface-50 dark:bg-surface-800/40 py-3.5">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary-500" />
                    <span>{t('progressPhotos.before')} ({t('progressPhotos.startOfMonth')})</span>
                  </CardTitle>
                  {photos.before && (
                    <span className="text-xs text-surface-400">
                      {t('progressPhotos.uploaded', { date: new Date(photos.before.uploaded_at).toLocaleDateString(i18n.resolvedLanguage || 'en') })}
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-6 flex-1 flex items-center justify-center min-h-[380px] bg-surface-100/50 dark:bg-surface-950/40">
                {photoUrls.before ? (
                  <img
                    src={photoUrls.before}
                    alt={t('progressPhotos.before')}
                    className="max-h-96 w-auto object-contain rounded-xl shadow-md"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-center text-surface-400">
                    <div className="h-16 w-16 rounded-full bg-surface-200 dark:bg-surface-800 flex items-center justify-center mb-3">
                      <Camera className="h-8 w-8 opacity-40" />
                    </div>
                    <p className="font-semibold text-sm">{t('progressPhotos.noBeforePhoto')}</p>
                    <p className="text-xs mt-1 max-w-xs text-surface-400">
                      {t('progressPhotos.beforeDescription')}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* After Photo */}
            <Card className="overflow-hidden flex flex-col">
              <CardHeader className="bg-surface-50 dark:bg-surface-800/40 py-3.5">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    <span>{t('progressPhotos.after')} ({t('progressPhotos.endOfMonth')})</span>
                  </CardTitle>
                  {photos.after && (
                    <span className="text-xs text-surface-400">
                      {t('progressPhotos.uploaded', { date: new Date(photos.after.uploaded_at).toLocaleDateString(i18n.resolvedLanguage || 'en') })}
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-6 flex-1 flex items-center justify-center min-h-[380px] bg-surface-100/50 dark:bg-surface-950/40">
                {photoUrls.after ? (
                  <img
                    src={photoUrls.after}
                    alt={t('progressPhotos.after')}
                    className="max-h-96 w-auto object-contain rounded-xl shadow-md"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-center text-surface-400">
                    <div className="h-16 w-16 rounded-full bg-surface-200 dark:bg-surface-800 flex items-center justify-center mb-3">
                      <Camera className="h-8 w-8 opacity-40" />
                    </div>
                    <p className="font-semibold text-sm">{t('progressPhotos.noAfterPhoto')}</p>
                    <p className="text-xs mt-1 max-w-xs text-surface-400">
                      {t('progressPhotos.afterDescription')}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

