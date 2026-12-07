import { supabase } from '@/lib/supabase'
import type { Food, CreateFoodForm } from '@/types'

export const foodService = {
  async getAllFoods(search?: string): Promise<Food[]> {
    let query = supabase
      .from('foods')
      .select('*')
      .order('name', { ascending: true })

    if (search) {
      query = query.ilike('name', `%${search}%`)
    }

    const { data, error } = await query
    if (error || !data) return []
    return data as Food[]
  },

  async getFoodById(id: string): Promise<Food | null> {
    const { data, error } = await supabase
      .from('foods')
      .select('*')
      .eq('id', id)
      .single()

    if (error || !data) return null
    return data as Food
  },

  async createFood(
    form: CreateFoodForm,
    ownerId: string
  ): Promise<{ data: Food | null; error: string | null }> {
    const { data, error } = await supabase
      .from('foods')
      .insert({
        name: form.name,
        description: form.description || null,
        image_url: form.image_url || null,
        calories_per_100g: form.calories_per_100g,
        protein_per_100g: form.protein_per_100g,
        carbs_per_100g: form.carbs_per_100g,
        created_by: ownerId,
      })
      .select()
      .single()

    if (error) return { data: null, error: error.message }
    return { data: data as Food, error: null }
  },

  async updateFood(
    id: string,
    updates: Partial<CreateFoodForm>
  ): Promise<{ error: string | null }> {
    const { error } = await supabase
      .from('foods')
      .update({
        ...(updates.name ? { name: updates.name } : {}),
        description: updates.description !== undefined ? updates.description : undefined,
        image_url: updates.image_url !== undefined ? updates.image_url : undefined,
        calories_per_100g: updates.calories_per_100g !== undefined ? updates.calories_per_100g : undefined,
        protein_per_100g: updates.protein_per_100g !== undefined ? updates.protein_per_100g : undefined,
        carbs_per_100g: updates.carbs_per_100g !== undefined ? updates.carbs_per_100g : undefined,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)

    return { error: error?.message || null }
  },

  async deleteFood(id: string): Promise<{ error: string | null }> {
    const { error } = await supabase.from('foods').delete().eq('id', id)
    return { error: error?.message || null }
  },

  // Helper function to calculate macros given quantity in grams
  calculateMacros(food: Food, quantityGrams: number) {
    const factor = quantityGrams / 100
    return {
      calories: Math.round(food.calories_per_100g * factor * 10) / 10,
      protein: Math.round(food.protein_per_100g * factor * 10) / 10,
      carbs: Math.round(food.carbs_per_100g * factor * 10) / 10,
    }
  },
}

