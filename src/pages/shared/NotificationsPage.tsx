import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { notificationService } from '@/services/notificationService'
import { useAuthStore } from '@/stores/authStore'
import type { Notification } from '@/types'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import {
  Bell,
  CheckCheck,
  MessageSquare,
  UtensilsCrossed,
  Dumbbell,
  AlertTriangle,
} from 'lucide-react'
import toast from 'react-hot-toast'

export function NotificationsPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { profile } = useAuthStore()

  const [notifications, setNotifications] = useState<Notification[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const loadNotifications = async () => {
    if (!profile) return
    setIsLoading(true)
    const data = await notificationService.getNotifications(profile.id)
    setNotifications(data)
    setIsLoading(false)
  }

  useEffect(() => {
    loadNotifications()

    if (profile) {
      const unsubscribe = notificationService.subscribeToNotifications(
        profile.id,
        (newNotif) => {
          setNotifications((prev) => [newNotif, ...prev])
          toast.success(getNotificationCopy(newNotif, t).title)
        }
      )
      return () => unsubscribe()
    }
  }, [profile])

  const handleMarkAllRead = async () => {
    if (!profile) return
    await notificationService.markAllAsRead(profile.id)
    setNotifications(notifications.map((n) => ({ ...n, is_read: true })))
    toast.success(t('notifications.markAllRead'))
  }

  const handleNotificationClick = async (notif: Notification) => {
    if (!notif.is_read) {
      await notificationService.markAsRead(notif.id)
      setNotifications(
        notifications.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
      )
    }

    if (notif.link) {
      navigate(notif.link)
    }
  }

  const getIcon = (type: string) => {
    switch (type) {
      case 'message':
        return <MessageSquare className="h-5 w-5 text-primary-500" />
      case 'workout_plan':
      case 'workout_plan_updated':
      case 'workout_reminder':
        return <Dumbbell className="h-5 w-5 text-accent-500" />
      case 'nutrition_plan':
        return <UtensilsCrossed className="h-5 w-5 text-emerald-500" />
      case 'subscription_expiring':
      case 'subscription_expired':
      case 'renewal_reminder':
        return <AlertTriangle className="h-5 w-5 text-energy-500" />
      default:
        return <Bell className="h-5 w-5 text-surface-400" />
    }
  }

  const getNotificationCopy = (notification: Notification, translate: typeof t) => {
    if (notification.type === 'workout_plan' || notification.type === 'nutrition_plan' || notification.type === 'renewal_reminder') {
      const base = `notifications.messages.${notification.type}`
      const planName = notification.body?.split(': ').slice(1).join(': ') || ''
      return {
        title: translate(`${base}.title`),
        body: notification.type === 'renewal_reminder'
          ? translate(`${base}.body`)
          : translate(`${base}.body`, { name: planName }),
      }
    }
    // Unknown notification content may be user-authored; preserve it verbatim.
    return { title: notification.title, body: notification.body }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('notifications.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {t('notifications.description')}
          </p>
        </div>

        {notifications.some((n) => !n.is_read) && (
          <Button
            size="sm"
            variant="outline"
            onClick={handleMarkAllRead}
            leftIcon={<CheckCheck className="h-4 w-4" />}
          >
            {t('notifications.markAllRead')}
          </Button>
        )}
      </div>

      {/* Notifications List */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-12 text-center text-sm text-surface-400">{t('notifications.loading')}</div>
          ) : notifications.length === 0 ? (
            <div className="p-12 text-center text-surface-400">
              <Bell className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm font-semibold">{t('notifications.noNotifications')}</p>
            </div>
          ) : (
            <div className="divide-y divide-surface-100 dark:divide-surface-800">
              {notifications.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => handleNotificationClick(notif)}
                  className={`p-4 sm:p-5 flex items-start gap-4 transition-colors cursor-pointer ${
                    notif.is_read
                      ? 'hover:bg-surface-50 dark:hover:bg-surface-800/40'
                      : 'bg-primary-50/50 dark:bg-primary-950/20 hover:bg-primary-50 dark:hover:bg-primary-950/30'
                  }`}
                >
                  <div className="p-2.5 rounded-xl bg-white dark:bg-surface-800 shadow-xs shrink-0 border border-surface-200 dark:border-surface-700/60">
                    {getIcon(notif.type)}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`text-sm ${
                          notif.is_read
                            ? 'font-medium text-surface-800 dark:text-surface-200'
                            : 'font-semibold text-surface-900 dark:text-surface-100'
                        }`}
                      >
                        {getNotificationCopy(notif, t).title}
                      </p>
                      <span className="text-[11px] text-surface-400 shrink-0">
                        {new Date(notif.created_at).toLocaleString(i18n.resolvedLanguage || 'en', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {notif.body && (
                      <p className="text-xs text-surface-500 dark:text-surface-400 mt-1">
                        {getNotificationCopy(notif, t).body}
                      </p>
                    )}
                  </div>

                  {!notif.is_read && (
                    <span className="h-2 w-2 rounded-full bg-primary-600 shrink-0 mt-2" />
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

