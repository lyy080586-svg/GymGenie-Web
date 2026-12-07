import { supabase } from '@/lib/supabase'
import type { ProgressPhoto } from '@/types'

export const progressPhotoService = {
  async getMonthlyPhotosForTrainee(
    traineeId: string,
    month = new Date().getMonth() + 1,
    year = new Date().getFullYear()
  ): Promise<{ before?: ProgressPhoto; after?: ProgressPhoto }> {
    const { data, error } = await supabase
      .from('progress_photos')
      .select('*')
      .eq('trainee_id', traineeId)
      .eq('month', month)
      .eq('year', year)

    if (error || !data) return {}

    const result: { before?: ProgressPhoto; after?: ProgressPhoto } = {}
    data.forEach((p: any) => {
      if (p.photo_type === 'before') result.before = p
      if (p.photo_type === 'after') result.after = p
    })

    return result
  },

  async getPhotoSignedUrl(storagePath: string): Promise<string | null> {
    try {
      const { data, error } = await supabase.storage
        .from('progress-photos')
        .createSignedUrl(storagePath, 3600) // 1 hour expiration

      if (error || !data) return null
      return data.signedUrl
    } catch {
      return null
    }
  },
}

