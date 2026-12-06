import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authService } from '../../services/authService'
import { setStoredAccessToken } from '../../services/apiClient'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../mockStore'

async function verifyPhone(phoneNumber: string): Promise<string> {
  const challenge = await authService.requestPhoneVerification({
    phoneNumber,
    purpose: 'FARMER_REGISTRATION',
  })
  expect(challenge.simulated).toBe(true)
  expect(challenge.simulatedCode).toMatch(/^\d{6}$/)
  const verified = await authService.verifyPhoneOtp({
    phoneNumber,
    code: challenge.simulatedCode!,
    purpose: 'FARMER_REGISTRATION',
  })
  return verified.verificationToken
}

describe('Stage 2 — Farmer Registration & Phone OTP Verification (mockStore & authService)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
    setStoredAccessToken(null)
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-06T12:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('completes farmer registration with valid phone OTP, preserves P-codes, and supports immediate phone login', async () => {
    const verificationToken = await verifyPhone('01755-123456')

    const session = await authService.registerFarmer({
      name: 'Faruk Ahmed',
      phoneNumber: '01755-123456',
      password: 'StrongPassword2026!',
      divisionId: 'BD50',
      districtId: 'BD5010',
      upazilaId: 'BD50100094',
      mainCropIds: ['potato', 'rice'],
      verificationToken,
    })

    expect(session.user.role).toBe('FARMER')
    expect(session.user.isActive).toBe(true)
    expect(session.user.phoneNumber).toBe('+8801755123456')
    expect(session.user.email).toBeNull()
    expect(session.user.divisionId).toBe('BD50')
    expect(session.user.districtId).toBe('BD5010')
    expect(session.user.upazilaId).toBe('BD50100094')
    expect(session.user.mainCropIds).toEqual(['potato', 'rice'])

    // Verify no plaintext OTP or token was stored in localStorage
    const rawState = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string
    expect(rawState).not.toContain(verificationToken)

    // Log out and log back in with differently formatted phone number
    await authService.logout()
    const relogin = await authService.login({
      phoneNumber: '8801755123456',
      password: 'StrongPassword2026!',
    })
    expect(relogin.user.id).toBe(session.user.id)
  })

  it('rejects registration without verification, invalid OTPs, expired OTPs (5m), and >5 verification attempts', async () => {
    // 1. Cannot register without valid verification token
    await expect(
      mockStore.registerFarmer({
        name: 'Unverified Farmer',
        phoneNumber: '01755000001',
        password: 'StrongPassword2026!',
        divisionId: 'BD50',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        mainCropIds: ['rice'],
        verificationToken: '',
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_VERIFICATION_TOKEN' })

    // 2. Request OTP and test wrong attempts up to max 5
    const req = await mockStore.requestPhoneVerification({
      phoneNumber: '01755000001',
      purpose: 'FARMER_REGISTRATION',
    })
    const wrongCode = req.simulatedCode === '000000' ? '111111' : '000000'

    for (let attempt = 1; attempt < 5; attempt++) {
      await expect(
        mockStore.verifyPhoneOtp({
          phoneNumber: '01755000001',
          code: wrongCode,
          purpose: 'FARMER_REGISTRATION',
        }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_OTP' })
    }

    // 5th wrong attempt exhausts challenge
    await expect(
      mockStore.verifyPhoneOtp({
        phoneNumber: '01755000001',
        code: wrongCode,
        purpose: 'FARMER_REGISTRATION',
      }),
    ).rejects.toMatchObject({ status: 429, code: 'OTP_MAX_ATTEMPTS' })

    // Even entering the real code afterwards fails because attempts are exhausted
    await expect(
      mockStore.verifyPhoneOtp({
        phoneNumber: '01755000001',
        code: req.simulatedCode!,
        purpose: 'FARMER_REGISTRATION',
      }),
    ).rejects.toMatchObject({ status: 429, code: 'OTP_MAX_ATTEMPTS' })

    // 3. Expired OTP (> 5 minutes) rejected
    vi.advanceTimersByTime(61_000)
    const expReq = await mockStore.requestPhoneVerification({
      phoneNumber: '01755000002',
      purpose: 'FARMER_REGISTRATION',
    })
    vi.advanceTimersByTime(5 * 60 * 1000 + 1000)

    await expect(
      mockStore.verifyPhoneOtp({
        phoneNumber: '01755000002',
        code: expReq.simulatedCode!,
        purpose: 'FARMER_REGISTRATION',
      }),
    ).rejects.toMatchObject({ status: 410, code: 'OTP_EXPIRED' })
  })

  it('enforces 60s resend cooldown and invalidates previous unconsumed challenges and verified tokens on resend', async () => {
    const firstReq = await mockStore.requestPhoneVerification({
      phoneNumber: '01755000003',
      purpose: 'FARMER_REGISTRATION',
    })

    // Immediate resend before 60s rejected
    await expect(
      mockStore.requestPhoneVerification({
        phoneNumber: '01755000003',
        purpose: 'FARMER_REGISTRATION',
      }),
    ).rejects.toMatchObject({ status: 429, code: 'OTP_RESEND_COOLDOWN' })

    // Verify first challenge to obtain Token A (unconsumed)
    const firstVerified = await mockStore.verifyPhoneOtp({
      phoneNumber: '01755000003',
      code: firstReq.simulatedCode!,
      purpose: 'FARMER_REGISTRATION',
    })

    // Advance 61s and request a new OTP -> MUST invalidate previous challenge & Token A
    vi.advanceTimersByTime(61_000)
    const secondReq = await mockStore.requestPhoneVerification({
      phoneNumber: '01755000003',
      purpose: 'FARMER_REGISTRATION',
    })

    // Token A must now be rejected as invalidated
    await expect(
      mockStore.registerFarmer({
        name: 'Resend Test Farmer',
        phoneNumber: '01755000003',
        password: 'StrongPassword2026!',
        divisionId: 'BD50',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        mainCropIds: ['rice'],
        verificationToken: firstVerified.verificationToken,
      }),
    ).rejects.toMatchObject({ status: 400, code: 'VERIFICATION_TOKEN_INVALIDATED' })

    // Also test unverified first OTP invalidated after resend
    vi.advanceTimersByTime(61_000)
    const thirdReq = await mockStore.requestPhoneVerification({
      phoneNumber: '01755000003',
      purpose: 'FARMER_REGISTRATION',
    })
    if (secondReq.simulatedCode !== thirdReq.simulatedCode) {
      await expect(
        mockStore.verifyPhoneOtp({
          phoneNumber: '01755000003',
          code: secondReq.simulatedCode!,
          purpose: 'FARMER_REGISTRATION',
        }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_OTP' })
    }
  })

  it('rejects expired (10m), mismatched-phone, and reused verification tokens', async () => {
    // 1. Expired verification token (> 10 minutes)
    const expToken = await verifyPhone('01755000004')
    vi.advanceTimersByTime(10 * 60 * 1000 + 1000)

    await expect(
      mockStore.registerFarmer({
        name: 'Expired Token Farmer',
        phoneNumber: '01755000004',
        password: 'StrongPassword2026!',
        divisionId: 'BD50',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        mainCropIds: ['rice'],
        verificationToken: expToken,
      }),
    ).rejects.toMatchObject({ status: 410, code: 'VERIFICATION_TOKEN_EXPIRED' })

    // 2. Mismatched phone number rejected
    const phoneToken = await verifyPhone('01755000005')
    await expect(
      mockStore.registerFarmer({
        name: 'Mismatched Phone',
        phoneNumber: '01755000006',
        password: 'StrongPassword2026!',
        divisionId: 'BD50',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        mainCropIds: ['rice'],
        verificationToken: phoneToken,
      }),
    ).rejects.toMatchObject({ status: 403, code: 'VERIFICATION_TOKEN_MISMATCH' })

    // 3. Valid registration consumes token; reuse is rejected
    await mockStore.registerFarmer({
      name: 'Valid Farmer',
      phoneNumber: '01755000005',
      password: 'StrongPassword2026!',
      divisionId: 'BD50',
      districtId: 'BD5010',
      upazilaId: 'BD50100094',
      mainCropIds: ['rice'],
      verificationToken: phoneToken,
    })

    await expect(
      mockStore.registerFarmer({
        name: 'Reuse Attempt',
        phoneNumber: '01755000005',
        password: 'StrongPassword2026!',
        divisionId: 'BD50',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        mainCropIds: ['rice'],
        verificationToken: phoneToken,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'VERIFICATION_TOKEN_USED' })
  })

  it('validates agricultural crops and Division -> District -> Upazila parent-child consistency while keeping email optional', async () => {
    const token = await verifyPhone('01755000007')

    // Missing crops rejected
    await expect(
      mockStore.registerFarmer({
        name: 'Crop Check Farmer',
        phoneNumber: '01755000007',
        password: 'StrongPassword2026!',
        divisionId: 'BD50',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        mainCropIds: [],
        verificationToken: token,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_CROPS' })

    // Unknown crop rejected
    await expect(
      mockStore.registerFarmer({
        name: 'Crop Check Farmer',
        phoneNumber: '01755000007',
        password: 'StrongPassword2026!',
        divisionId: 'BD50',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        mainCropIds: ['nonexistent-crop'],
        verificationToken: token,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_CROPS' })

    // Mismatched division/district/upazila rejected (BD50100094 belongs to Bogura BD5010/BD50, NOT Dhaka BD3026/BD30)
    await expect(
      mockStore.registerFarmer({
        name: 'Location Check Farmer',
        phoneNumber: '01755000007',
        password: 'StrongPassword2026!',
        divisionId: 'BD30',
        districtId: 'BD3026',
        upazilaId: 'BD50100094',
        mainCropIds: ['rice'],
        verificationToken: token,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_LOCATION' })

    // City Corporation P-code cannot be passed as upazilaId
    await expect(
      mockStore.registerFarmer({
        name: 'Location Check Farmer',
        phoneNumber: '01755000007',
        password: 'StrongPassword2026!',
        divisionId: 'BD30',
        districtId: 'BD3026',
        upazilaId: 'BD30262500',
        mainCropIds: ['rice'],
        verificationToken: token,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_LOCATION' })

    // Token remained valid after recoverable validation failures and succeeds once corrected (without email)
    const created = await mockStore.registerFarmer({
      name: 'Location Check Farmer',
      phoneNumber: '01755000007',
      password: 'StrongPassword2026!',
      divisionId: 'BD50',
      districtId: 'BD5010',
      upazilaId: 'BD50100094',
      mainCropIds: ['potato'],
      verificationToken: token,
    })
    expect(created.user.email).toBeNull()
    expect(created.user.upazilaName).toBe('Shibganj')
  })
})
