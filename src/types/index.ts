// ============================================================
// GymGenie TypeScript Type Definitions
// ============================================================

// --- Enums ---
export type UserRole = 'owner' | 'trainer' | 'trainee'
export type SubscriptionStatus = 'active' | 'paused' | 'expired' | 'cancelled'
export type ExerciseLogStatus = 'completed' | 'skipped' | 'incomplete'
export type ConversationType = 'direct' | 'group'
export type NotificationType =
  | 'message'
  | 'nutrition_plan'
  | 'workout_reminder'
  | 'subscription_expiring'
  | 'subscription_expired'
  | 'renewal_reminder'
  | 'workout_plan'
  | 'workout_plan_updated'
export type PhotoType = 'before' | 'after'
export type ThemeMode = 'light' | 'dark'
export type Language = 'en' | 'ar'

// --- User & Profile ---
export interface Profile {
  id: string
  email: string
  full_name: string
  phone: string | null
  role: UserRole
  avatar_url: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface TrainerProfile {
  id: string
  specialization: string | null
  bio: string | null
  created_at: string
  profile?: Profile
}

export interface TrainerDirectoryItem {
  id: string
  full_name: string
  avatar_url: string | null
  is_active: boolean
  specialization: string | null
  bio: string | null
}

export interface TrainerWithStats extends TrainerDirectoryItem {
  trainee_count: number
  email?: string
  phone?: string | null
  trainer_profile?: TrainerProfile
}

export interface ConversationMemberProfile {
  conversation_id: string
  id: string
  full_name: string
  avatar_url: string | null
  role: UserRole
}

export interface TraineeProfile {
  id: string
  date_of_birth: string | null
  height: number | null
  weight: number | null
  goal: string | null
  medical_notes: string | null
  created_at: string
  profile?: Profile
}

export interface TrainerAssignment {
  id: string
  trainer_id: string
  trainee_id: string
  assigned_at: string
  assigned_by: string | null
  is_active: boolean
  trainer?: Profile
  trainee?: Profile
}

// --- Subscriptions ---
export interface Subscription {
  id: string
  trainee_id: string
  start_date: string
  end_date: string
  renewal_date: string | null
  status: SubscriptionStatus
  created_by: string
  created_at: string
  updated_at: string
  trainee?: Profile
}

export interface SubscriptionHistory {
  id: string
  subscription_id: string
  action: string
  previous_status: SubscriptionStatus | null
  new_status: SubscriptionStatus
  previous_end_date: string | null
  new_end_date: string | null
  performed_by: string
  notes: string | null
  created_at: string
  performer?: Profile
}

// --- Exercises ---
export interface Exercise {
  id: string
  name: string
  description: string | null
  video_url: string | null
  image_url: string | null
  created_by: string
  created_at: string
  updated_at: string
}

// --- Workout ---
export interface WorkoutPlan {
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
  trainee?: Profile
  trainer?: Profile
  workout_days?: WorkoutDay[]
}

export interface WorkoutDay {
  id: string
  workout_plan_id: string
  day_of_week: number
  name: string | null
  sort_order: number
  created_at: string
  exercises?: WorkoutPlanExercise[]
}

export interface WorkoutPlanExercise {
  id: string
  workout_day_id: string
  exercise_id: string
  sets: number
  repetitions: number
  sort_order: number
  notes: string | null
  created_at: string
  exercise?: Exercise
}

export interface WorkoutSession {
  id: string
  trainee_id: string
  workout_plan_id: string
  workout_day_id: string | null
  started_at: string
  completed_at: string | null
  created_at: string
  exercise_logs?: WorkoutExerciseLog[]
}

export interface StartWorkoutSessionInput {
  workout_plan_id: string
  workout_day_id?: string | null
  started_at?: string
}

export interface CompleteWorkoutSessionInput {
  completed_at?: string
}

export interface WorkoutExerciseLog {
  id: string
  session_id: string
  exercise_id: string
  workout_plan_exercise_id: string | null
  status: ExerciseLogStatus
  skip_reason: string | null
  incomplete_reason: string | null
  sort_order: number
  created_at: string
  exercise?: Exercise
  set_logs?: WorkoutSetLog[]
}

export interface WorkoutSetLog {
  id: string
  exercise_log_id: string
  set_number: number
  target_repetitions: number
  actual_repetitions: number | null
  weight_kg: number | null
  is_completed: boolean
  created_at: string
}

// --- Nutrition ---
export interface Food {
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

export interface DietPlan {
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
  trainee?: Profile
  trainer?: Profile
  meals?: DietPlanMeal[]
}

export interface DietPlanMeal {
  id: string
  diet_plan_id: string
  name: string
  sort_order: number
  day_of_week: number | null
  created_at: string
  items?: DietMealItem[]
}

export interface DietMealItem {
  id: string
  meal_id: string
  food_id: string
  quantity_grams: number
  sort_order: number
  created_at: string
  food?: Food
}

export interface MealLog {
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
  food?: Food
}

// --- Reports ---
export interface MonthlyWorkoutSummary {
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

export interface MonthlyNutritionSummary {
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

// --- Chat ---
export interface Conversation {
  id: string
  type: ConversationType
  name: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  members?: ConversationMember[]
  last_message?: Message
  unread_count?: number
}

export interface ConversationMember {
  id: string
  conversation_id: string
  user_id: string
  joined_at: string
  last_read_at: string | null
  profile?: Profile
}

export interface Message {
  id: string
  conversation_id: string
  sender_id: string
  content: string
  created_at: string
  sender?: Profile
  is_deleted_for_all?: boolean
}

// --- Notifications ---
export interface Notification {
  id: string
  user_id: string
  type: NotificationType
  title: string
  body: string | null
  data: Record<string, unknown> | null
  is_read: boolean
  link: string | null
  created_at: string
}

// --- Progress ---
export interface ProgressPhoto {
  id: string
  trainee_id: string
  photo_type: PhotoType
  storage_path: string
  month: number
  year: number
  uploaded_at: string
}

// --- User Preferences ---
export interface UserPreferences {
  id: string
  language: Language
  theme: ThemeMode
  updated_at: string
}

// --- Device Tokens ---
export interface DeviceToken {
  id: string
  user_id: string
  token: string
  platform: 'web' | 'android' | 'ios'
  created_at: string
}

// --- Dashboard Stats ---
export interface OwnerDashboardStats {
  totalTrainers: number
  totalTrainees: number
  activeTrainees: number
  expiredSubscriptions: number
  pausedSubscriptions: number
  upcomingExpirations: number
  traineesByTrainer: { trainer: Profile; count: number }[]
  recentActivity: ActivityItem[]
}

export interface TrainerDashboardStats {
  assignedTrainees: number
  activeTrainees: number
  upcomingExpirations: number
  todaysWorkouts: WorkoutPlan[]
  recentMessages: Message[]
}

export interface ActivityItem {
  id: string
  type: string
  description: string
  timestamp: string
  user?: Profile
}

// --- Form Types ---
export interface CreateTrainerForm {
  email: string
  password: string
  full_name: string
  phone?: string
  specialization?: string
  bio?: string
}

export interface CreateTraineeForm {
  email: string
  password: string
  full_name: string
  phone?: string
  date_of_birth?: string
  height?: number
  weight?: number
  goal?: string
  medical_notes?: string
  trainer_id: string
  subscription_start_date: string
  subscription_end_date: string
}

export interface CreateSubscriptionForm {
  trainee_id: string
  start_date: string
  end_date: string
}

export interface CreateExerciseForm {
  name: string
  description?: string
  video_url?: string
  image_url?: string
}

export interface CreateFoodForm {
  name: string
  description?: string
  image_url?: string
  calories_per_100g: number
  protein_per_100g: number
  carbs_per_100g: number
}

