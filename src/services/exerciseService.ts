import { supabase } from '@/lib/supabase'
import { toDirectImageUrl } from '@/lib/googleDriveImage'
import type { Exercise, CreateExerciseForm } from '@/types'

export const exerciseService = {
  async getAllExercises(search?: string): Promise<Exercise[]> {
    let query = supabase
      .from('exercises')
      .select('*')
      .order('name', { ascending: true })

    if (search) {
      query = query.ilike('name', `%${search}%`)
    }

    const { data, error } = await query
    if (error || !data) return []
    return data as Exercise[]
  },

  async getExerciseById(id: string): Promise<Exercise | null> {
    const { data, error } = await supabase
      .from('exercises')
      .select('*')
      .eq('id', id)
      .single()

    if (error || !data) return null
    return data as Exercise
  },

  async createExercise(
    form: CreateExerciseForm,
    ownerId: string
  ): Promise<{ data: Exercise | null; error: string | null }> {
    const directImageUrl = form.image_url ? toDirectImageUrl(form.image_url) : null
    const { data, error } = await supabase
      .from('exercises')
      .insert({
        name: form.name.trim(),
        description: form.description?.trim() || null,
        video_url: form.video_url?.trim() || null,
        image_url: directImageUrl,
        created_by: ownerId,
      })
      .select()
      .single()

    if (error) return { data: null, error: error.message }
    return { data: data as Exercise, error: null }
  },

  async updateExercise(
    id: string,
    updates: Partial<CreateExerciseForm>
  ): Promise<{ error: string | null }> {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }
    if (updates.name !== undefined) payload.name = updates.name.trim()
    if (updates.description !== undefined) {
      payload.description = updates.description?.trim() || null
    }
    if (updates.video_url !== undefined) {
      payload.video_url = updates.video_url?.trim() || null
    }
    if (updates.image_url !== undefined) {
      payload.image_url = updates.image_url ? toDirectImageUrl(updates.image_url) : null
    }

    const { error } = await supabase
      .from('exercises')
      .update(payload)
      .eq('id', id)

    return { error: error?.message || null }
  },

  async deleteExercise(id: string): Promise<{ error: string | null }> {
    const { error } = await supabase.from('exercises').delete().eq('id', id)
    return { error: error?.message || null }
  },
}

