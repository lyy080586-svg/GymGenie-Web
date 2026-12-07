import { supabase, createIsolatedAuthClient } from '@/lib/supabase'

export interface ChangePasswordParams {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

export interface PasswordValidationResult {
  valid: boolean
  error?: string
}

export const MIN_PASSWORD_LENGTH = 6

export const validatePasswordStrength = (password: string): PasswordValidationResult => {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    }
  }
  return { valid: true }
}

export const authService = {
  /**
   * Securely changes the currently logged-in user's password.
   * Re-authenticates against GoTrue with the current password using an isolated client
   * before applying the update on the active session.
   */
  async changePassword({
    currentPassword,
    newPassword,
    confirmPassword,
  }: ChangePasswordParams): Promise<{ success: boolean; error: string | null }> {
    // 1. Client-side input validations
    if (!currentPassword || !newPassword || !confirmPassword) {
      return { success: false, error: 'All fields are required.' }
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return {
        success: false,
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      }
    }

    if (newPassword !== confirmPassword) {
      return { success: false, error: 'New passwords do not match.' }
    }

    if (newPassword === currentPassword) {
      return {
        success: false,
        error: 'New password cannot be the same as your current password.',
      }
    }

    // 2. Session verification
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user || !user.email) {
      return {
        success: false,
        error: 'Your session has expired or is invalid. Please sign in again.',
      }
    }

    // 3. Re-authentication using isolated client:
    // Guarantees we do not overwrite or disturb the active session if the current password is wrong.
    try {
      const isolatedClient = createIsolatedAuthClient()
      const { data: signInData, error: signInError } =
        await isolatedClient.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        })

      if (signInError || !signInData?.user) {
        return {
          success: false,
          error: 'The current password you entered is incorrect.',
        }
      }
    } catch {
      return {
        success: false,
        error: 'The current password you entered is incorrect.',
      }
    }

    // 4. Update password on the current authenticated session
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
      data: {
        must_change_password: false,
      },
    })

    if (updateError) {
      return {
        success: false,
        error: updateError.message || 'Failed to update password. Please try again.',
      }
    }

    // 5. If app_metadata flag exists, authoritatively clear it server-side
    if (user.app_metadata?.must_change_password) {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()
        if (session) {
          await supabase.functions.invoke('complete-mandatory-password-change', {
            body: { new_password: newPassword },
            headers: { Authorization: `Bearer ${session.access_token}` },
          })
        }
      } catch {
        // Non-blocking in regular settings
      }
    }

    await supabase.auth.refreshSession()
    return { success: true, error: null }
  },

  /**
   * Sends a password reset email via Supabase Auth with redirect to /reset-password.
   */
  async resetPasswordForEmail(
    email: string
  ): Promise<{ success: boolean; error: string | null }> {
    const trimmed = email.trim()
    if (!trimmed || !trimmed.includes('@')) {
      return { success: false, error: 'Please enter a valid email address.' }
    }

    try {
      const redirectUrl = `${window.location.origin}/reset-password`
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: redirectUrl,
      })

      if (error) {
        return { success: false, error: error.message }
      }

      return { success: true, error: null }
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'An unexpected error occurred while requesting password reset.',
      }
    }
  },

  /**
   * Updates password during recovery or mandatory password change flow.
   * If mandatory password change is enforced in app_metadata, executes a secure server-side
   * operation via Edge Function to clear the authoritative flag.
   */
  async updatePassword(
    newPassword: string
  ): Promise<{ success: boolean; error: string | null }> {
    if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
      return {
        success: false,
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      }
    }

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session) {
        return {
          success: false,
          error: 'Your session has expired. Please sign in again.',
        }
      }

      const isMandatory =
        Boolean(session.user?.app_metadata?.must_change_password) ||
        Boolean(session.user?.user_metadata?.must_change_password)

      if (isMandatory) {
        // Authoritative server-side completion: updates password & clears app_metadata
        let invokeSuccess = false
        let errorMessage: string | null = null

        try {
          const { data, error: funcError } = await supabase.functions.invoke(
            'complete-mandatory-password-change',
            {
              body: { new_password: newPassword },
              headers: { Authorization: `Bearer ${session.access_token}` },
            }
          )

          if (!funcError && data?.success) {
            invokeSuccess = true
          } else {
            errorMessage = data?.error || funcError?.message || null
          }
        } catch (e: any) {
          errorMessage = e?.message || null
        }

        // Secondary fallback to admin-reset-password action
        if (!invokeSuccess) {
          try {
            const { data: fallbackData, error: fallbackError } =
              await supabase.functions.invoke('admin-reset-password', {
                body: {
                  action: 'complete_mandatory_password_change',
                  new_password: newPassword,
                },
                headers: { Authorization: `Bearer ${session.access_token}` },
              })

            if (!fallbackError && fallbackData?.success) {
              invokeSuccess = true
            } else {
              errorMessage = fallbackData?.error || fallbackError?.message || errorMessage
            }
          } catch (e: any) {
            errorMessage = e?.message || errorMessage
          }
        }

        if (!invokeSuccess) {
          return {
            success: false,
            error: errorMessage || 'Failed to complete mandatory password change. Please try again.',
          }
        }

        // Refresh session so GoTrue returns updated JWT with app_metadata.must_change_password = false
        await supabase.auth.refreshSession()
        return { success: true, error: null }
      }

      // Standard recovery update (when no mandatory flag is set)
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
        data: {
          must_change_password: false,
        },
      })

      if (error) {
        return { success: false, error: error.message }
      }

      await supabase.auth.refreshSession()
      return { success: true, error: null }
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'An unexpected error occurred while saving new password.',
      }
    }
  },
}

