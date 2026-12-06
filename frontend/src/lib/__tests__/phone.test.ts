import { describe, expect, it } from 'vitest'
import {
  isValidBangladeshPhoneNumber,
  normalizeBangladeshPhoneNumber,
} from '../phone'

describe('Bangladesh phone normalization utility', () => {
  it('normalizes valid local, country-code, and E.164 formats to +8801XXXXXXXXX', () => {
    expect(normalizeBangladeshPhoneNumber('01711000101')).toBe('+8801711000101')
    expect(normalizeBangladeshPhoneNumber('8801711000101')).toBe('+8801711000101')
    expect(normalizeBangladeshPhoneNumber('+8801711000101')).toBe('+8801711000101')
    expect(normalizeBangladeshPhoneNumber('  01812-345 678 ')).toBe('+8801812345678')
    expect(normalizeBangladeshPhoneNumber('+880 (1911) 223-344')).toBe('+8801911223344')
    expect(isValidBangladeshPhoneNumber('8801611998877')).toBe(true)
  })

  it('rejects invalid prefixes, wrong lengths, emails, and non-phone strings', () => {
    expect(normalizeBangladeshPhoneNumber('')).toBeNull()
    expect(normalizeBangladeshPhoneNumber('0171100010')).toBeNull()
    expect(normalizeBangladeshPhoneNumber('017110001019')).toBeNull()
    expect(normalizeBangladeshPhoneNumber('01011000101')).toBeNull()
    expect(normalizeBangladeshPhoneNumber('01211000101')).toBeNull()
    expect(normalizeBangladeshPhoneNumber('+447911123456')).toBeNull()
    expect(normalizeBangladeshPhoneNumber('karim@leaflens.demo')).toBeNull()
    expect(isValidBangladeshPhoneNumber('invalid-phone')).toBe(false)
  })
})
