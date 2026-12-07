export interface SubProfileUpdateResult {
  error: string | null
}

export interface SupabaseLikeClient {
  from: (table: string) => {
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => {
        select: (columns: string) => PromiseLike<{ data: unknown[] | null; error: { code?: string; message: string } | null }>
      } & PromiseLike<{ error: { code?: string; message: string } | null }>
    }
    insert: (values: Record<string, unknown>) => PromiseLike<{ error: { code?: string; message: string } | null }>
  }
}

/**
 * Safe UPDATE-first, INSERT-if-missing helper for sub-profile tables.
 *
 * Guarantees:
 * 1. NEVER includes `id` in the UPDATE payload, strictly honoring column-level
 *    privilege restrictions where UPDATE is not granted on `id`.
 * 2. Preserves existing primary keys and foreign key relationships.
 * 3. Only inserts with `id` if the row does not already exist in the sub-profile table.
 * 4. Handles duplicate-key race conditions (SQLSTATE 23505) by retrying the UPDATE.
 * 5. Preserves and returns specific Supabase error messages.
 */
export async function safeUpdateOrInsertSubProfile<T extends Record<string, unknown>>(
  supabaseClient: SupabaseLikeClient,
  tableName: 'trainee_profiles' | 'trainer_profiles',
  id: string,
  fields: T
): Promise<SubProfileUpdateResult> {
  // Strip `id` from the payload to guarantee it cannot be updated
  const cleanFields = { ...fields }
  delete (cleanFields as Record<string, unknown>).id

  // 1. UPDATE-first: attempt to update existing row without touching `id`
  const { data: updatedRows, error: updateError } = await supabaseClient
    .from(tableName)
    .update(cleanFields)
    .eq('id', id)
    .select('id')

  if (updateError) {
    return { error: updateError.message }
  }

  // 2. If row was updated, return success immediately
  if (Array.isArray(updatedRows) && updatedRows.length > 0) {
    return { error: null }
  }

  // 3. INSERT-if-missing: row does not exist yet, insert with id to link 1:1
  const { error: insertError } = await supabaseClient
    .from(tableName)
    .insert({
      id,
      ...cleanFields,
    })

  if (!insertError) {
    return { error: null }
  }

  // 4. Handle duplicate-key race condition (SQLSTATE 23505)
  const isDuplicateKey =
    insertError.code === '23505' ||
    insertError.message?.toLowerCase().includes('duplicate key') ||
    insertError.message?.toLowerCase().includes('unique constraint')

  if (isDuplicateKey) {
    const { error: retryError } = await supabaseClient
      .from(tableName)
      .update(cleanFields)
      .eq('id', id)

    if (retryError) {
      return { error: retryError.message }
    }
    return { error: null }
  }

  // 5. Return specific Supabase error message
  return { error: insertError.message }
}
