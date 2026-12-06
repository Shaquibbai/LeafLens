/**
 * Normalizes a Bangladeshi mobile phone number into canonical E.164 format (`+8801XXXXXXXXX`).
 *
 * Accepts common user-entered formats (with optional spaces, hyphens, or parentheses):
 * - `01XXXXXXXXX`
 * - `8801XXXXXXXXX`
 * - `+8801XXXXXXXXX`
 *
 * Returns `null` when the input is not a valid Bangladeshi mobile number.
 */
export function normalizeBangladeshPhoneNumber(raw: string): string | null {
  if (typeof raw !== 'string') return null

  const compact = raw.trim().replace(/[\s().-]+/g, '')
  if (!compact) return null

  const match = compact.match(/^(?:\+880|880|0)(1[3-9]\d{8})$/)
  if (!match) return null

  return `+880${match[1]}`
}

export function isValidBangladeshPhoneNumber(raw: string): boolean {
  return normalizeBangladeshPhoneNumber(raw) !== null
}
