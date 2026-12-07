import { create } from 'zustand'
import { supabase } from '@/lib/supabase'
import type { Profile, UserPreferences, UserRole } from '@/types'
import type { Session, User } from '@supabase/supabase-js'
import { validateEditableProfileUpdates } from '@/lib/editableProfileUpdates'

interface AuthState {
  session: Session | null
  user: User | null
  profile: Profile | null
  preferences: UserPreferences | null
  isLoading: boolean
  isInitialized: boolean

  initialize: () => Promise<void>
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  setProfile: (profile: Profile | null) => void
  setPreferences: (preferences: UserPreferences | null) => void
  updateProfile: (updates: Partial<Profile>) => Promise<{ error: string | null }>
  updatePreferences: (updates: Partial<UserPreferences>) => Promise<{ error: string | null }>
  fetchProfile: (userId: string) => Promise<Profile | null>
  fetchPreferences: (userId: string) => Promise<UserPreferences | null>
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  user: null,
  profile: null,
  preferences: null,
  isLoading: true,
  isInitialized: false,

  initialize: async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()

      if (session?.user) {
        const profile = await get().fetchProfile(session.user.id)
        const preferences = await get().fetchPreferences(session.user.id)

        // Check if user is active
        if (profile && !profile.is_active) {
          await supabase.auth.signOut()
          set({ session: null, user: null, profile: null, preferences: null, isLoading: false, isInitialized: true })
          return
        }

        // Check trainee subscription if applicable
        if (profile?.role === 'trainee') {
          const { data: subscription } = await supabase
            .from('subscriptions')
            .select('*')
            .eq('trainee_id', profile.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .single()

          if (subscription && (subscription.status === 'expired' || subscription.status === 'cancelled')) {
            await supabase.auth.signOut()
            set({ session: null, user: null, profile: null, preferences: null, isLoading: false, isInitialized: true })
            return
          }
        }

        set({
          session,
          user: session.user,
          profile,
          preferences,
          isLoading: false,
          isInitialized: true,
        })
      } else {
        set({ session: null, user: null, profile: null, preferences: null, isLoading: false, isInitialized: true })
      }
    } catch {
      set({ isLoading: false, isInitialized: true })
    }

    // Listen for auth state changes
    supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' && session?.user) {
        const profile = await get().fetchProfile(session.user.id)
        const preferences = await get().fetchPreferences(session.user.id)
        set({ session, user: session.user, profile, preferences })
      } else if (event === 'SIGNED_OUT') {
        set({ session: null, user: null, profile: null, preferences: null })
      } else if (event === 'TOKEN_REFRESHED' && session) {
        set({ session })
      }
    })
  },

  signIn: async (email: string, password: string) => {
    set({ isLoading: true })
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })

      if (error) {
        set({ isLoading: false })
        return { error: error.message }
      }

      if (data.user) {
        const profile = await get().fetchProfile(data.user.id)

        if (!profile) {
          await supabase.auth.signOut()
          set({ isLoading: false })
          return { error: 'Profile not found' }
        }

        if (!profile.is_active) {
          await supabase.auth.signOut()
          set({ isLoading: false })
          return { error: 'account_inactive' }
        }

        // Prevent trainees from accessing web app
        if (profile.role === 'trainee') {
          // Check subscription status
          const { data: subscription } = await supabase
            .from('subscriptions')
            .select('*')
            .eq('trainee_id', profile.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .single()

          if (subscription && (subscription.status === 'expired' || subscription.status === 'cancelled')) {
            await supabase.auth.signOut()
            set({ isLoading: false })
            return { error: 'subscription_expired' }
          }

          // Trainees cannot access web app
          await supabase.auth.signOut()
          set({ isLoading: false })
          return { error: 'trainee_web_access_denied' }
        }

        const preferences = await get().fetchPreferences(data.user.id)

        set({
          session: data.session,
          user: data.user,
          profile,
          preferences,
          isLoading: false,
        })
      }

      return { error: null }
    } catch {
      set({ isLoading: false })
      return { error: 'An unexpected error occurred' }
    }
  },

  signOut: async () => {
    await supabase.auth.signOut()
    set({ session: null, user: null, profile: null, preferences: null })
  },

  setProfile: (profile) => set({ profile }),
  setPreferences: (preferences) => set({ preferences }),

  fetchProfile: async (userId: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()
    return data as Profile | null
  },

  fetchPreferences: async (userId: string) => {
    const { data } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('id', userId)
      .single()
    return data as UserPreferences | null
  },

  updateProfile: async (updates: Partial<Profile>) => {
    const profile = get().profile
    if (!profile) return { error: 'Not authenticated' }

    const validation = validateEditableProfileUpdates(updates)
    if (!validation.valid) {
      return { error: 'Profile update contains fields that cannot be edited here' }
    }

    const cleanUpdates = validation.updates as Pick<Profile, 'full_name' | 'phone' | 'avatar_url'>

    if (Object.keys(cleanUpdates).length === 0) {
      return { error: null }
    }

    const { error } = await supabase
      .from('profiles')
      .update(cleanUpdates)
      .eq('id', profile.id)

    if (!error) {
      set({ profile: { ...profile, ...cleanUpdates } })
    }
    return { error: error?.message || null }
  },

  updatePreferences: async (updates: Partial<UserPreferences>) => {
    const profile = get().profile
    const prefs = get().preferences
    if (!profile) return { error: 'Not authenticated' }

    if (prefs) {
      const { error } = await supabase
        .from('user_preferences')
        .update({
          language: updates.language,
          theme: updates.theme,
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id)

      if (!error) {
        set({ preferences: { ...prefs, ...updates } as UserPreferences })
      }
      return { error: error?.message || null }
    } else {
      const { error, data } = await supabase
        .from('user_preferences')
        .insert({
          id: profile.id,
          language: updates.language || 'en',
          theme: updates.theme || 'light',
        })
        .select()
        .single()

      if (!error && data) {
        set({ preferences: data as unknown as UserPreferences })
      }
      return { error: error?.message || null }
    }
  },
}))

// Helper hook to get role
export const useUserRole = (): UserRole | null => {
  return useAuthStore((state) => state.profile?.role ?? null)
}

export const useIsOwner = (): boolean => {
  return useAuthStore((state) => state.profile?.role === 'owner')
}

export const useIsTrainer = (): boolean => {
  return useAuthStore((state) => state.profile?.role === 'trainer')
}

