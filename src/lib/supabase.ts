import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import {
  createControlledFetch,
  type ControlledFetchOptions,
  DEFAULT_MAX_BODY_SIZE_BYTES,
  DEFAULT_HEADER_TIMEOUT_MS,
  DEFAULT_IDLE_CHUNK_TIMEOUT_MS,
  DEFAULT_TOTAL_STREAM_TIMEOUT_MS,
  NULL_BODY_STATUSES,
} from './controlledFetch'

export const DEFAULT_STREAM_TIMEOUT_MS = DEFAULT_TOTAL_STREAM_TIMEOUT_MS

export {
  createControlledFetch,
  DEFAULT_MAX_BODY_SIZE_BYTES,
  DEFAULT_HEADER_TIMEOUT_MS,
  DEFAULT_IDLE_CHUNK_TIMEOUT_MS,
  DEFAULT_TOTAL_STREAM_TIMEOUT_MS,
  NULL_BODY_STATUSES,
}
export type { ControlledFetchOptions }

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || ''
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

if (!isSupabaseConfigured) {
  console.error(
    '[GymGenie] Configuration Error: Missing Supabase environment variables. Please ensure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are defined in your .env.local file.'
  )
}

export const controlledFetch = createControlledFetch()

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    global: {
      fetch: controlledFetch,
    },
  }
)

/**
 * Creates an unpersisted Supabase client for client-side Auth operations (e.g. trainee provisioning).
 * Guarantees that invoking signUp() does not overwrite the active Gym Owner's browser session or localStorage.
 */
export const createIsolatedAuthClient = () =>
  createClient(
    supabaseUrl || 'https://placeholder.supabase.co',
    supabaseAnonKey || 'placeholder-anon-key',
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: controlledFetch,
      },
    }
  )
