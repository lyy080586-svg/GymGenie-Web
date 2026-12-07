export const editableProfileFields = ['full_name', 'phone', 'avatar_url'] as const
export type EditableProfileField = (typeof editableProfileFields)[number]

export type ProfileUpdateValidation =
  | { valid: true; updates: Record<EditableProfileField, unknown> }
  | { valid: false }

export function validateEditableProfileUpdates(value: unknown): ProfileUpdateValidation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { valid: false }

  const updates = value as Record<string, unknown>
  const keys = Object.keys(updates)
  if (keys.some((key) => !editableProfileFields.includes(key as EditableProfileField))) {
    return { valid: false }
  }

  return {
    valid: true,
    updates: Object.fromEntries(keys.map((key) => [key, updates[key]])) as Record<EditableProfileField, unknown>,
  }
}
