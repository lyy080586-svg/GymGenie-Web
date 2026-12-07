import { supabase } from '@/lib/supabase'
import type { Subscription, SubscriptionHistory, SubscriptionStatus, CreateSubscriptionForm } from '@/types'
import { accountStatusService } from '@/services/accountStatusService'
import type { AccountStatusResult } from '@/services/accountStatusService'
import {
  classifySubscriptionUpdateError,
  classifyUpdatedSubscriptionRows,
  coordinateSubscriptionStatusChange,
  runHistoryForConfirmedSubscriptionUpdate,
  type SubscriptionUpdateOutcome,
} from '@/lib/subscriptionStatusCoordinator'

export interface SubscriptionStatusChangeResult {
  error: string | null
  historyError?: string | null
  subscriptionOutcome?: SubscriptionUpdateOutcome
  accountStatus?: AccountStatusResult
}

export interface SubscriptionWithTrainee extends Omit<Subscription, 'trainee'> {
  trainee?: {
    id: string
    full_name: string
    email: string
    avatar_url: string | null
    is_active: boolean
  }
}

async function updateSubscriptionAndVerify(
  subscriptionId: string,
  updates: Record<string, unknown>
): Promise<{ outcome: SubscriptionUpdateOutcome }> {
  const { data, error } = await supabase
    .from('subscriptions')
    .update(updates)
    .eq('id', subscriptionId)
    .select('id')

  if (error) return { outcome: classifySubscriptionUpdateError(error) }
  return { outcome: classifyUpdatedSubscriptionRows(data, subscriptionId) }
}

export const subscriptionService = {
  async getAllSubscriptions(filters?: {
    status?: SubscriptionStatus
    search?: string
  }): Promise<SubscriptionWithTrainee[]> {
    let query = supabase
      .from('subscriptions')
      .select('*, trainee:profiles!subscriptions_trainee_id_fkey(*)')
      .order('end_date', { ascending: true })

    if (filters?.status) {
      query = query.eq('status', filters.status)
    }

    const { data, error } = await query
    if (error || !data) return []

    let result = data as unknown as SubscriptionWithTrainee[]

    if (filters?.search) {
      const q = filters.search.toLowerCase()
      result = result.filter(
        (s) =>
          s.trainee?.full_name.toLowerCase().includes(q) ||
          s.trainee?.email.toLowerCase().includes(q)
      )
    }

    return result
  },

  async getUpcomingExpirations(days = 7): Promise<SubscriptionWithTrainee[]> {
    const todayStr = new Date().toISOString().split('T')[0]
    const targetDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

    const { data, error } = await supabase
      .from('subscriptions')
      .select('*, trainee:profiles!subscriptions_trainee_id_fkey(*)')
      .eq('status', 'active')
      .gte('end_date', todayStr)
      .lte('end_date', targetDate)
      .order('end_date', { ascending: true })

    if (error || !data) return []
    return data as unknown as SubscriptionWithTrainee[]
  },

  async getSubscriptionHistory(subscriptionId: string): Promise<SubscriptionHistory[]> {
    const { data, error } = await supabase
      .from('subscription_history')
      .select('*, performer:profiles!subscription_history_performed_by_fkey(*)')
      .eq('subscription_id', subscriptionId)
      .order('created_at', { ascending: false })

    if (error || !data) return []
    return data as unknown as SubscriptionHistory[]
  },

  async createSubscription(
    form: CreateSubscriptionForm,
    ownerId: string
  ): Promise<{ data: Subscription | null; error: string | null }> {
    const { data, error } = await supabase
      .from('subscriptions')
      .insert({
        trainee_id: form.trainee_id,
        start_date: form.start_date,
        end_date: form.end_date,
        status: 'active',
        created_by: ownerId,
      })
      .select()
      .single()

    if (error) return { data: null, error: error.message }

    // Log history
    await supabase.from('subscription_history').insert({
      subscription_id: data.id,
      action: 'created',
      new_status: 'active',
      new_end_date: form.end_date,
      performed_by: ownerId,
      notes: 'Initial subscription created',
    })

    return { data: data as Subscription, error: null }
  },

  async pauseSubscription(
    subscription: SubscriptionWithTrainee | Subscription,
    ownerId: string,
    notes?: string
  ): Promise<{ error: string | null; subscriptionOutcome: SubscriptionUpdateOutcome }> {
    const { outcome } = await updateSubscriptionAndVerify(subscription.id, {
      status: 'paused',
      updated_at: new Date().toISOString(),
    })

    const updateConfirmedForHistory = await runHistoryForConfirmedSubscriptionUpdate(outcome, async () => {
      await supabase.from('subscription_history').insert({
        subscription_id: subscription.id,
        action: 'paused',
        previous_status: subscription.status,
        new_status: 'paused',
        performed_by: ownerId,
        notes: notes || 'Subscription paused by owner',
      })
    })
    if (!updateConfirmedForHistory) return { error: `subscription_update_${outcome}`, subscriptionOutcome: outcome }

    return { error: null, subscriptionOutcome: 'updated' }
  },

  async resumeSubscription(
    subscription: SubscriptionWithTrainee | Subscription,
    ownerId: string
  ): Promise<{ error: string | null; subscriptionOutcome: SubscriptionUpdateOutcome }> {
    const { outcome } = await updateSubscriptionAndVerify(subscription.id, {
      status: 'active',
      updated_at: new Date().toISOString(),
    })

    const updateConfirmedForHistory = await runHistoryForConfirmedSubscriptionUpdate(outcome, async () => {
      await supabase.from('subscription_history').insert({
        subscription_id: subscription.id,
        action: 'activated',
        previous_status: subscription.status,
        new_status: 'active',
        performed_by: ownerId,
        notes: 'Subscription resumed by owner',
      })
    })
    if (!updateConfirmedForHistory) return { error: `subscription_update_${outcome}`, subscriptionOutcome: outcome }

    return { error: null, subscriptionOutcome: 'updated' }
  },

  async cancelSubscription(
    subscription: SubscriptionWithTrainee | Subscription,
    ownerId: string,
    notes?: string
  ): Promise<SubscriptionStatusChangeResult> {
    return coordinateSubscriptionStatusChange(
      async () => {
        return updateSubscriptionAndVerify(subscription.id, {
          status: 'cancelled',
          updated_at: new Date().toISOString(),
        })
      },
      async () => {
        const { error } = await supabase.from('subscription_history').insert({
          subscription_id: subscription.id,
          action: 'cancelled',
          previous_status: subscription.status,
          new_status: 'cancelled',
          performed_by: ownerId,
          notes: notes || 'Subscription cancelled by owner',
        })
        return { error: error?.message || null }
      },
      () => accountStatusService.setActive(subscription.trainee_id, false)
    )
  },

  async renewSubscription(
    subscription: SubscriptionWithTrainee | Subscription,
    newEndDate: string,
    ownerId: string,
    notes?: string
  ): Promise<SubscriptionStatusChangeResult> {
    const todayStr = new Date().toISOString().split('T')[0]

    return coordinateSubscriptionStatusChange(
      async () => {
        return updateSubscriptionAndVerify(subscription.id, {
          end_date: newEndDate,
          renewal_date: todayStr,
          status: 'active',
          updated_at: new Date().toISOString(),
        })
      },
      async () => {
        const { error } = await supabase.from('subscription_history').insert({
          subscription_id: subscription.id,
          action: 'renewed',
          previous_status: subscription.status,
          new_status: 'active',
          previous_end_date: subscription.end_date,
          new_end_date: newEndDate,
          performed_by: ownerId,
          notes: notes || 'Subscription renewed by owner',
        })
        return { error: error?.message || null }
      },
      () => accountStatusService.setActive(subscription.trainee_id, true)
    )
  },

  async sendRenewalReminder(traineeId: string, senderTrainerId: string): Promise<{ error: string | null }> {
    const { error } = await supabase.from('notifications').insert({
      user_id: traineeId,
      type: 'renewal_reminder',
      title: 'Subscription Renewal Reminder',
      body: 'Your subscription is expiring soon. Please contact the Gym Owner to renew.',
      data: { trainer_id: senderTrainerId },
      is_read: false,
    })

    return { error: error?.message || null }
  },
}
