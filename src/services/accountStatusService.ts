import { supabase } from '@/lib/supabase'
import { invokeAccountStatus } from '@/lib/accountStatusRequest'
import type { AccountStatusResult } from '@/lib/accountStatusRequest'

export type { AccountStatusResult } from '@/lib/accountStatusRequest'

export const accountStatusService = {
  async setActive(profileId: string, isActive: boolean): Promise<AccountStatusResult> {
    try {
      const result = await invokeAccountStatus(
        async (body) => {
          const res = await supabase.functions.invoke('toggle-account-status', { body })
          return { ...res, httpOk: res.error === null }
        },
        profileId,
        isActive
      )

      // If Edge Function succeeded or returned a definitive business rejection (auth, conflict, reconciliation)
      if (
        result.outcome === 'succeeded' ||
        result.outcome === 'reconciliation_required' ||
        result.category === 'authentication' ||
        result.category === 'authorization' ||
        result.category === 'conflict'
      ) {
        return result
      }

      // If Edge Function is undeployed (e.g. 404 / NOT_FOUND) or ambiguous, fall back to safe database RPC
      return await accountStatusService.fallbackRpcSetActive(profileId, isActive, result)
    } catch {
      return await accountStatusService.fallbackRpcSetActive(profileId, isActive)
    }
  },

  async fallbackRpcSetActive(
    profileId: string,
    isActive: boolean,
    edgeResult?: AccountStatusResult
  ): Promise<AccountStatusResult> {
    try {
      const { error } = await supabase.rpc('set_account_status', {
        p_profile_id: profileId,
        p_enable: isActive,
      })

      if (!error) {
        return {
          outcome: 'succeeded',
          message: 'Account status updated successfully via database RPC.',
        }
      }

      const msg = error.message || ''
      if (msg.includes('Not authenticated')) {
        return {
          outcome: 'rejected',
          category: 'authentication',
          message: msg,
        }
      }
      if (msg.includes('Only an active gym owner') || msg.includes('Cannot modify status of another gym owner')) {
        return {
          outcome: 'rejected',
          category: 'authorization',
          message: msg,
        }
      }
      if (msg.includes('cannot deactivate their own account')) {
        return {
          outcome: 'rejected',
          category: 'validation',
          message: msg,
        }
      }

      return edgeResult || {
        outcome: 'rejected',
        category: 'server',
        message: msg || 'Database RPC error updating account status.',
      }
    } catch (err: unknown) {
      return edgeResult || {
        outcome: 'unknown',
        category: 'network',
        message: err instanceof Error ? err.message : 'Database RPC network failure.',
      }
    }
  },
}
