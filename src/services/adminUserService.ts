import { supabase } from '@/lib/supabase'

export interface AdminResetPasswordParams {
  targetUserId: string
  action: 'send_reset_link' | 'set_temporary_password'
  customPassword?: string
}

export interface AdminResetPasswordResponse {
  success: boolean
  method?: 'send_reset_link' | 'set_temporary_password'
  temporaryPassword?: string
  error: string | null
}

export const adminUserService = {
  /**
   * Permanently deletes a Trainer or Trainee account via the secure admin-delete-user Edge Function.
   */
  async deleteUser(targetUserId: string): Promise<{ success: boolean; error: string | null }> {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        return { success: false, error: 'Your session has expired. Please sign in again.' }
      }

      const { data, error } = await supabase.functions.invoke('admin-delete-user', {
        body: { target_user_id: targetUserId },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      })

      if (error) {
        return { success: false, error: error.message || 'Failed to delete user' }
      }

      if (data?.error) {
        return { success: false, error: data.error }
      }

      return { success: true, error: null }
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'An unexpected error occurred while deleting user.',
      }
    }
  },

  /**
   * Resets a Trainer or Trainee password via the secure admin-reset-password Edge Function.
   * Method A: 'send_reset_link'
   * Method B: 'set_temporary_password'
   */
  async resetPassword({
    targetUserId,
    action,
    customPassword,
  }: AdminResetPasswordParams): Promise<AdminResetPasswordResponse> {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        return { success: false, error: 'Your session has expired. Please sign in again.' }
      }

      const redirectUrl = `${window.location.origin}/reset-password`

      const { data, error } = await supabase.functions.invoke('admin-reset-password', {
        body: {
          target_user_id: targetUserId,
          action,
          custom_password: customPassword || undefined,
          redirect_url: redirectUrl,
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      })

      if (error) {
        return { success: false, error: error.message || 'Failed to reset password' }
      }

      if (data?.error) {
        return { success: false, error: data.error }
      }

      return {
        success: true,
        method: data?.method,
        temporaryPassword: data?.temporary_password,
        error: null,
      }
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'An unexpected error occurred while resetting password.',
      }
    }
  },
}

