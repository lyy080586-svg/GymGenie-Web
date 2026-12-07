export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string
          full_name: string
          phone: string | null
          role: 'owner' | 'trainer' | 'trainee'
          avatar_url: string | null
          is_active: boolean
          status_version: number
          status_operation_token: string | null
          status_operation_state: 'pending' | 'auth_applied' | 'completed' | 'failed' | 'reconciliation_required'
          status_requested_active: boolean | null
          status_operation_expires_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email: string
          full_name: string
          phone?: string | null
          role: 'owner' | 'trainer' | 'trainee'
          avatar_url?: string | null
          is_active?: boolean
          status_version?: number
          status_operation_token?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          full_name?: string
          phone?: string | null
          role?: 'owner' | 'trainer' | 'trainee'
          avatar_url?: string | null
          is_active?: boolean
          status_version?: number
          status_operation_token?: string | null
          updated_at?: string
        }
      }
      trainer_profiles: {
        Row: {
          id: string
          specialization: string | null
          bio: string | null
          created_at: string
        }
        Insert: {
          id: string
          specialization?: string | null
          bio?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          specialization?: string | null
          bio?: string | null
        }
      }
      trainee_profiles: {
        Row: {
          id: string
          date_of_birth: string | null
          height: number | null
          weight: number | null
          goal: string | null
          medical_notes: string | null
          created_at: string
        }
        Insert: {
          id: string
          date_of_birth?: string | null
          height?: number | null
          weight?: number | null
          goal?: string | null
          medical_notes?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          date_of_birth?: string | null
          height?: number | null
          weight?: number | null
          goal?: string | null
          medical_notes?: string | null
        }
      }
      trainer_assignments: {
        Row: {
          id: string
          trainer_id: string
          trainee_id: string
          assigned_at: string
          assigned_by: string | null
          is_active: boolean
        }
        Insert: {
          id?: string
          trainer_id: string
          trainee_id: string
          assigned_at?: string
          assigned_by?: string | null
          is_active?: boolean
        }
        Update: {
          id?: string
          trainer_id?: string
          trainee_id?: string
          assigned_at?: string
          assigned_by?: string | null
          is_active?: boolean
        }
      }
      subscriptions: {
        Row: {
          id: string
          trainee_id: string
          start_date: string
          end_date: string
          renewal_date: string | null
          status: 'active' | 'paused' | 'expired' | 'cancelled'
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trainee_id: string
          start_date: string
          end_date: string
          renewal_date?: string | null
          status?: 'active' | 'paused' | 'expired' | 'cancelled'
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          trainee_id?: string
          start_date?: string
          end_date?: string
          renewal_date?: string | null
          status?: 'active' | 'paused' | 'expired' | 'cancelled'
          created_by?: string
          updated_at?: string
        }
      }
      subscription_history: {
        Row: {
          id: string
          subscription_id: string
          action: string
          previous_status: 'active' | 'paused' | 'expired' | 'cancelled' | null
          new_status: 'active' | 'paused' | 'expired' | 'cancelled'
          previous_end_date: string | null
          new_end_date: string | null
          performed_by: string
          notes: string | null
          created_at: string
        }
        Insert: {
          id?: string
          subscription_id: string
          action: string
          previous_status?: 'active' | 'paused' | 'expired' | 'cancelled' | null
          new_status: 'active' | 'paused' | 'expired' | 'cancelled'
          previous_end_date?: string | null
          new_end_date?: string | null
          performed_by: string
          notes?: string | null
          created_at?: string
        }
        Update: {
          notes?: string | null
        }
      }
      exercises: {
        Row: {
          id: string
          name: string
          description: string | null
          video_url: string | null
          image_url: string | null
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          description?: string | null
          video_url?: string | null
          image_url?: string | null
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          name?: string
          description?: string | null
          video_url?: string | null
          image_url?: string | null
          updated_at?: string
        }
      }
      workout_plans: {
        Row: {
          id: string
          trainee_id: string
          trainer_id: string
          name: string
          duration_type: 'weekly' | 'monthly'
          is_active: boolean
          start_date: string | null
          end_date: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trainee_id: string
          trainer_id: string
          name: string
          duration_type: 'weekly' | 'monthly'
          is_active?: boolean
          start_date?: string | null
          end_date?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          name?: string
          duration_type?: 'weekly' | 'monthly'
          is_active?: boolean
          start_date?: string | null
          end_date?: string | null
          updated_at?: string
        }
      }
      workout_days: {
        Row: {
          id: string
          workout_plan_id: string
          day_of_week: number
          name: string | null
          sort_order: number
          created_at: string
        }
        Insert: {
          id?: string
          workout_plan_id: string
          day_of_week: number
          name?: string | null
          sort_order?: number
          created_at?: string
        }
        Update: {
          day_of_week?: number
          name?: string | null
          sort_order?: number
        }
      }
      workout_plan_exercises: {
        Row: {
          id: string
          workout_day_id: string
          exercise_id: string
          sets: number
          repetitions: number
          sort_order: number
          notes: string | null
          created_at: string
        }
        Insert: {
          workout_day_id: string
          exercise_id: string
          sets?: number
          repetitions?: number
          sort_order?: number
          notes?: string | null
        }
        Update: {
          sets?: number
          repetitions?: number
          sort_order?: number
          notes?: string | null
        }
      }
      workout_sessions: {
        Row: {
          id: string
          trainee_id: string
          workout_plan_id: string
          workout_day_id: string | null
          started_at: string
          completed_at: string | null
          created_at: string
        }
        Insert: {
          trainee_id: string
          workout_plan_id: string
          workout_day_id?: string | null
          started_at?: string
        }
        Update: {
          completed_at?: string | null
        }
      }
      workout_exercise_logs: {
        Row: {
          id: string
          session_id: string
          exercise_id: string
          workout_plan_exercise_id: string | null
          status: 'completed' | 'skipped' | 'incomplete'
          skip_reason: string | null
          incomplete_reason: string | null
          sort_order: number
          created_at: string
        }
        Insert: {
          id?: string
          session_id: string
          exercise_id: string
          workout_plan_exercise_id?: string | null
          status?: 'completed' | 'skipped' | 'incomplete'
          skip_reason?: string | null
          incomplete_reason?: string | null
          sort_order?: number
          created_at?: string
        }
        Update: {
          status?: 'completed' | 'skipped' | 'incomplete'
          skip_reason?: string | null
          incomplete_reason?: string | null
        }
      }
      workout_set_logs: {
        Row: {
          id: string
          exercise_log_id: string
          set_number: number
          target_repetitions: number
          actual_repetitions: number | null
          weight_kg: number | null
          is_completed: boolean
          created_at: string
        }
        Insert: {
          id?: string
          exercise_log_id: string
          set_number: number
          target_repetitions: number
          actual_repetitions?: number | null
          weight_kg?: number | null
          is_completed?: boolean
          created_at?: string
        }
        Update: {
          actual_repetitions?: number | null
          weight_kg?: number | null
          is_completed?: boolean
        }
      }
      foods: {
        Row: {
          id: string
          name: string
          description: string | null
          image_url: string | null
          calories_per_100g: number
          protein_per_100g: number
          carbs_per_100g: number
          created_by: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          description?: string | null
          image_url?: string | null
          calories_per_100g: number
          protein_per_100g: number
          carbs_per_100g: number
          created_by: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          name?: string
          description?: string | null
          image_url?: string | null
          calories_per_100g?: number
          protein_per_100g?: number
          carbs_per_100g?: number
          updated_at?: string
        }
      }
      diet_plans: {
        Row: {
          id: string
          trainee_id: string
          trainer_id: string
          name: string
          daily_calorie_target: number | null
          daily_protein_target: number | null
          daily_carbs_target: number | null
          is_active: boolean
          start_date: string | null
          end_date: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trainee_id: string
          trainer_id: string
          name: string
          daily_calorie_target?: number | null
          daily_protein_target?: number | null
          daily_carbs_target?: number | null
          is_active?: boolean
          start_date?: string | null
          end_date?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          name?: string
          daily_calorie_target?: number | null
          daily_protein_target?: number | null
          daily_carbs_target?: number | null
          is_active?: boolean
          start_date?: string | null
          end_date?: string | null
          updated_at?: string
        }
      }
      diet_plan_meals: {
        Row: {
          id: string
          diet_plan_id: string
          name: string
          sort_order: number
          day_of_week: number | null
          created_at: string
        }
        Insert: {
          id?: string
          diet_plan_id: string
          name: string
          sort_order?: number
          day_of_week?: number | null
          created_at?: string
        }
        Update: {
          name?: string
          sort_order?: number
          day_of_week?: number | null
        }
      }
      diet_meal_items: {
        Row: {
          id: string
          meal_id: string
          food_id: string
          quantity_grams: number
          sort_order: number
          created_at: string
        }
        Insert: {
          id?: string
          meal_id: string
          food_id: string
          quantity_grams: number
          sort_order?: number
          created_at?: string
        }
        Update: {
          food_id?: string
          quantity_grams?: number
          sort_order?: number
        }
      }
      meal_logs: {
        Row: {
          id: string
          trainee_id: string
          food_id: string
          quantity_grams: number
          calories: number
          protein: number
          carbs: number
          meal_name: string | null
          logged_at: string
          created_at: string
        }
        Insert: {
          id?: string
          trainee_id: string
          food_id: string
          quantity_grams: number
          calories: number
          protein: number
          carbs: number
          meal_name?: string | null
          logged_at?: string
          created_at?: string
        }
        Update: {
          quantity_grams?: number
          calories?: number
          protein?: number
          carbs?: number
          meal_name?: string | null
        }
      }
      monthly_workout_summaries: {
        Row: {
          id: string
          trainee_id: string
          month: number
          year: number
          total_sessions: number
          completed_exercises: number
          skipped_exercises: number
          incomplete_exercises: number
          adherence_percentage: number
          total_sets: number
          total_repetitions: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trainee_id: string
          month: number
          year: number
          total_sessions?: number
          completed_exercises?: number
          skipped_exercises?: number
          incomplete_exercises?: number
          adherence_percentage?: number
          total_sets?: number
          total_repetitions?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          total_sessions?: number
          completed_exercises?: number
          skipped_exercises?: number
          incomplete_exercises?: number
          adherence_percentage?: number
          total_sets?: number
          total_repetitions?: number
          updated_at?: string
        }
      }
      monthly_nutrition_summaries: {
        Row: {
          id: string
          trainee_id: string
          month: number
          year: number
          avg_daily_calories: number
          avg_daily_protein: number
          avg_daily_carbs: number
          days_with_meals: number
          adherence_percentage: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          trainee_id: string
          month: number
          year: number
          avg_daily_calories?: number
          avg_daily_protein?: number
          avg_daily_carbs?: number
          days_with_meals?: number
          adherence_percentage?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          avg_daily_calories?: number
          avg_daily_protein?: number
          avg_daily_carbs?: number
          days_with_meals?: number
          adherence_percentage?: number
          updated_at?: string
        }
      }
      conversations: {
        Row: {
          id: string
          type: 'direct' | 'group'
          name: string | null
          created_by: string | null
          direct_user_pair: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          type?: 'direct' | 'group'
          name?: string | null
          created_by?: string | null
          direct_user_pair?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          type?: 'direct' | 'group'
          name?: string | null
          direct_user_pair?: string | null
          updated_at?: string
        }
      }
      conversation_members: {
        Row: {
          id: string
          conversation_id: string
          user_id: string
          joined_at: string
          last_read_at: string | null
        }
        Insert: {
          id?: string
          conversation_id: string
          user_id: string
          joined_at?: string
          last_read_at?: string | null
        }
        Update: {
          last_read_at?: string | null
        }
      }
      messages: {
        Row: {
          id: string
          conversation_id: string
          sender_id: string
          content: string
          created_at: string
        }
        Insert: {
          id?: string
          conversation_id: string
          sender_id: string
          content: string
          created_at?: string
        }
        Update: {
          content?: string
        }
      }
      notifications: {
        Row: {
          id: string
          user_id: string
          type: string
          title: string
          body: string | null
          data: Json | null
          is_read: boolean
          link: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          type: string
          title: string
          body?: string | null
          data?: Json | null
          is_read?: boolean
          link?: string | null
          created_at?: string
        }
        Update: {
          is_read?: boolean
        }
      }
      progress_photos: {
        Row: {
          id: string
          trainee_id: string
          photo_type: 'before' | 'after'
          storage_path: string
          month: number
          year: number
          uploaded_at: string
        }
        Insert: {
          id?: string
          trainee_id: string
          photo_type: 'before' | 'after'
          storage_path: string
          month: number
          year: number
          uploaded_at?: string
        }
        Update: {
          storage_path?: string
        }
      }
      device_tokens: {
        Row: {
          id: string
          user_id: string
          token: string
          platform: 'web' | 'android' | 'ios'
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          token: string
          platform: 'web' | 'android' | 'ios'
          created_at?: string
        }
        Update: {
          token?: string
        }
      }
      user_preferences: {
        Row: {
          id: string
          language: 'en' | 'ar'
          theme: 'light' | 'dark'
          updated_at: string
        }
        Insert: {
          id: string
          language?: 'en' | 'ar'
          theme?: 'light' | 'dark'
          updated_at?: string
        }
        Update: {
          language?: 'en' | 'ar'
          theme?: 'light' | 'dark'
          updated_at?: string
        }
      }
    }
    Views: {
      trainer_directory: {
        Row: {
          id: string
          full_name: string
          avatar_url: string | null
          is_active: boolean
          specialization: string | null
          bio: string | null
        }
      }
      conversation_member_profiles: {
        Row: {
          conversation_id: string
          id: string
          full_name: string
          avatar_url: string | null
          role: 'owner' | 'trainer' | 'trainee'
        }
      }
      discoverable_profiles: {
        Row: {
          id: string
          full_name: string
          avatar_url: string | null
          role: 'owner' | 'trainer' | 'trainee'
        }
      }
      account_status_audit_log: {
        Row: {
          id: string
          profile_id: string | null
          target_profile_id: string
          performed_by: string
          previous_is_active: boolean
          new_is_active: boolean
          previous_state: string
          new_state: string
          operation_token: string | null
          status_version: number
          notes: string
          observed_banned_until: string | null
          observed_gymgenie_ban: boolean | null
          auth_verified_at: string | null
          administrative_ban_preserved: boolean
          auth_login_allowed: boolean
          observed_ban_type: string | null
          escalation_verified: boolean
          created_at: string
        }
        Insert: {
          id?: string
          profile_id?: string | null
          target_profile_id: string
          performed_by: string
          previous_is_active: boolean
          new_is_active: boolean
          previous_state: string
          new_state: string
          operation_token?: string | null
          status_version: number
          notes: string
          observed_banned_until?: string | null
          observed_gymgenie_ban?: boolean | null
          auth_verified_at?: string | null
          administrative_ban_preserved?: boolean
          auth_login_allowed?: boolean
          observed_ban_type?: string | null
          escalation_verified?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          profile_id?: string | null
          target_profile_id?: string
          performed_by?: string
          previous_is_active?: boolean
          new_is_active?: boolean
          previous_state?: string
          new_state?: string
          operation_token?: string | null
          status_version?: number
          notes?: string
          observed_banned_until?: string | null
          observed_gymgenie_ban?: boolean | null
          auth_verified_at?: string | null
          administrative_ban_preserved?: boolean
          auth_login_allowed?: boolean
          observed_ban_type?: string | null
          escalation_verified?: boolean
          created_at?: string
        }
      }
    }
    Functions: {
      get_user_role: {
        Args: { user_id: string }
        Returns: 'owner' | 'trainer' | 'trainee'
      }
      is_owner: {
        Args: { user_id: string }
        Returns: boolean
      }
      is_trainer_of: {
        Args: { trainer_id: string; trainee_id: string }
        Returns: boolean
      }
      is_active_user: {
        Args: Record<string, never>
        Returns: boolean
      }
      create_direct_conversation: {
        Args: { p_user_a: string; p_user_b: string }
        Returns: string
      }
      create_group_conversation: {
        Args: { p_name: string; p_member_ids: string[] }
        Returns: string
      }
      assign_trainer_to_trainee: {
        Args: { p_trainer_id: string; p_trainee_id: string }
        Returns: string
      }
      terminate_trainer_assignment: {
        Args: { p_trainee_id: string }
        Returns: void
      }
      set_account_status: {
        Args: { p_profile_id: string; p_enable: boolean }
        Returns: void
      }
      begin_account_status_transition: {
        Args: { p_profile_id: string; p_requested_active: boolean; p_lease_seconds?: number }
        Returns: {
          operation_token: string
          status_version: number
          original_is_active: boolean
          lease_expires_at: string
        }[]
      }
      commit_account_status_transition: {
        Args: { p_profile_id: string; p_operation_token: string; p_expected_version: number }
        Returns: void
      }
      abort_account_status_transition: {
        Args: { p_profile_id: string; p_operation_token: string; p_final_state?: string; p_notes?: string }
        Returns: void
      }
      reconcile_account_status: {
        Args: {
          p_profile_id: string
          p_expected_token: string
          p_expected_version: number
          p_target_active: boolean
          p_observed_banned_until: string | null
          p_observed_gymgenie_ban: boolean
          p_auth_verified_at: string
          p_administrative_ban_override: boolean
          p_operator_notes: string
          p_auth_login_allowed?: boolean
          p_observed_ban_type?: string
        }
        Returns: void
      }
    }
    Enums: {
      user_role: 'owner' | 'trainer' | 'trainee'
      subscription_status: 'active' | 'paused' | 'expired' | 'cancelled'
      exercise_status: 'completed' | 'skipped' | 'incomplete'
      conversation_type: 'direct' | 'group'
      notification_type: string
      photo_type: 'before' | 'after'
    }
  }
}
