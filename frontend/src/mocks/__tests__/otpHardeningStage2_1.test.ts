import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authService } from '../../services/authService'
import { setStoredAccessToken } from '../../services/apiClient'
import type { PhoneVerificationPurpose } from '../../types/auth'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../mockStore'

async function verifyPhoneForPurpose(
  phoneNumber: string,
  purpose: PhoneVerificationPurpose,
): Promise<string> {
  const challenge = await authService.requestPhoneVerification({
    phoneNumber,
    purpose,
  })
  expect(challenge.simulated).toBe(true)
  expect(challenge.simulatedCode).toMatch(/^\d{6}$/)

  const verified = await authService.verifyPhoneOtp({
    phoneNumber,
    code: challenge.simulatedCode!,
    purpose,
  })
  expect(verified.verified).toBe(true)
  expect(verified.purpose).toBe(purpose)
  return verified.verificationToken
}

describe('Stage 2.1 — OTP Concurrency, Consultant Phone Verification, & Simulated OTP Safeguards', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
    setStoredAccessToken(null)
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-06T14:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  describe('1. Concurrent & single-use verification-token consumption', () => {
    it('allows only one of two concurrent registerFarmer calls with the same token and works cleanly when Web Locks API is absent', async () => {
      // Ensure explicit fallback works when navigator.locks is unavailable
      const originalLocksDescriptor = Object.getOwnPropertyDescriptor(
        window.navigator,
        'locks',
      )
      Object.defineProperty(window.navigator, 'locks', {
        value: undefined,
        configurable: true,
      })

      try {
        const token = await verifyPhoneForPurpose('01777-111222', 'FARMER_REGISTRATION')

        const basePayload = {
          name: 'Concurrent Farmer',
          phoneNumber: '+8801777111222',
          password: 'FarmerConcurrent2026!',
          divisionId: 'BD50',
          districtId: 'BD5010',
          upazilaId: 'BD50100094',
          mainCropIds: ['potato'],
          verificationToken: token,
        }

        const results = await Promise.allSettled([
          mockStore.registerFarmer(basePayload),
          mockStore.registerFarmer(basePayload),
        ])

        const fulfilled = results.filter((r) => r.status === 'fulfilled')
        const rejected = results.filter(
          (r): r is PromiseRejectedResult => r.status === 'rejected',
        )

        expect(fulfilled).toHaveLength(1)
        expect(rejected).toHaveLength(1)
        expect(rejected[0].reason).toMatchObject({
          status: 409,
          code: 'VERIFICATION_TOKEN_USED',
        })

        const persisted = JSON.parse(
          window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
        )
        const matchingUsers = persisted.users.filter(
          (u: { phoneNumber?: string }) => u.phoneNumber === '+8801777111222',
        )
        expect(matchingUsers).toHaveLength(1)

        // Sequential reuse also rejects with 409 VERIFICATION_TOKEN_USED
        await expect(mockStore.registerFarmer(basePayload)).rejects.toMatchObject({
          status: 409,
          code: 'VERIFICATION_TOKEN_USED',
        })
      } finally {
        if (originalLocksDescriptor) {
          Object.defineProperty(window.navigator, 'locks', originalLocksDescriptor)
        }
      }
    })

    it('does not consume the verification token when farmer registration fails validation', async () => {
      const token = await verifyPhoneForPurpose('01777-111333', 'FARMER_REGISTRATION')

      await expect(
        mockStore.registerFarmer({
          name: 'Invalid Crops Farmer',
          phoneNumber: '01777111333',
          password: 'FarmerPass2026!',
          divisionId: 'BD50',
          districtId: 'BD5010',
          upazilaId: 'BD50100094',
          mainCropIds: [],
          verificationToken: token,
        }),
      ).rejects.toMatchObject({ status: 422, code: 'INVALID_CROPS' })

      // Same token still works once validation errors are fixed
      const created = await mockStore.registerFarmer({
        name: 'Recovered Farmer',
        phoneNumber: '01777111333',
        password: 'FarmerPass2026!',
        divisionId: 'BD50',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        mainCropIds: ['rice'],
        verificationToken: token,
      })
      expect(created.user.role).toBe('FARMER')
    })

    it('allows only one of two concurrent submitConsultantApplication calls with the same token and rejects sequential reuse', async () => {
      const token = await verifyPhoneForPurpose('01777-222333', 'CONSULTANT_APPLICATION')

      const baseApp = {
        name: 'Dr. Concurrent Consultant',
        email: 'concurrent.consultant@leaflens.demo',
        phoneNumber: '+8801777222333',
        password: 'ConsultantConcurrent2026!',
        districtId: 'BD5081',
        mainCropIds: ['potato'],
        designation: 'Plant Pathologist',
        organization: 'BARI Rajshahi',
        specialization: 'Fungal blight',
        yearsExperience: 7,
        contactInfo: 'BARI Ext 12',
        verificationToken: token,
      }

      const results = await Promise.allSettled([
        mockStore.submitConsultantApplication(baseApp),
        mockStore.submitConsultantApplication(baseApp),
      ])

      const fulfilled = results.filter((r) => r.status === 'fulfilled')
      const rejected = results.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      )

      expect(fulfilled).toHaveLength(1)
      expect(rejected).toHaveLength(1)
      expect(rejected[0].reason).toMatchObject({
        status: 409,
        code: 'VERIFICATION_TOKEN_USED',
      })

      const persisted = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      const matchingApps = persisted.consultantApplications.filter(
        (a: { applicantEmail: string }) =>
          a.applicantEmail === 'concurrent.consultant@leaflens.demo',
      )
      expect(matchingApps).toHaveLength(1)

      await expect(
        mockStore.submitConsultantApplication(baseApp),
      ).rejects.toMatchObject({
        status: 409,
        code: 'VERIFICATION_TOKEN_USED',
      })
    })

    it('does not consume the consultant token when application validation fails', async () => {
      const token = await verifyPhoneForPurpose('01777-222444', 'CONSULTANT_APPLICATION')

      await expect(
        mockStore.submitConsultantApplication({
          name: 'Dr. Validation Recovery',
          email: 'recovery.consultant@leaflens.demo',
          phoneNumber: '01777-222444',
          password: 'ConsultantRecovery2026!',
          districtId: 'BD-INVALID',
          designation: 'Agronomist',
          organization: 'DAE',
          specialization: 'Rice',
          yearsExperience: 5,
          contactInfo: 'Room 4',
          verificationToken: token,
        }),
      ).rejects.toMatchObject({ status: 422, code: 'INVALID_DISTRICT' })

      const receipt = await mockStore.submitConsultantApplication({
        name: 'Dr. Validation Recovery',
        email: 'recovery.consultant@leaflens.demo',
        phoneNumber: '01777-222444',
        password: 'ConsultantRecovery2026!',
        districtId: 'BD5081',
        designation: 'Agronomist',
        organization: 'DAE',
        specialization: 'Rice',
        yearsExperience: 5,
        contactInfo: 'Room 4',
        verificationToken: token,
      })
      expect(receipt.status).toBe('PENDING')
    })
  })

  describe('2. Consultant OTP purpose isolation, token checks, and pending-only submission', () => {
    it('creates a PENDING application (not an active user or session) when verified with CONSULTANT_APPLICATION', async () => {
      const token = await verifyPhoneForPurpose('01888-100200', 'CONSULTANT_APPLICATION')

      const receipt = await authService.submitConsultantApplication({
        name: 'Dr. Salma Begum',
        email: 'salma.consultant@leaflens.demo',
        phoneNumber: '01888-100200',
        password: 'ConsultantPass2026!',
        districtId: 'BD3026',
        designation: 'Senior Entomologist',
        organization: 'BRRI Gazipur',
        specialization: 'Rice stem borer',
        yearsExperience: 9,
        contactInfo: 'BRRI Lab 2',
        verificationToken: token,
      })

      expect(receipt.status).toBe('PENDING')
      expect(receipt.phoneNumber).toBe('+8801888100200')
      await expect(mockStore.getCurrentUser()).rejects.toMatchObject({ status: 401 })

      // Pending consultant still cannot log in until admin approval
      await expect(
        mockStore.login({
          email: 'salma.consultant@leaflens.demo',
          password: 'ConsultantPass2026!',
        }),
      ).rejects.toMatchObject({ status: 403, code: 'CONSULTANT_APPLICATION_PENDING' })
    })

    it('rejects missing/invalid tokens and enforces strict FARMER vs CONSULTANT purpose isolation', async () => {
      // Missing or fabricated token
      await expect(
        mockStore.submitConsultantApplication({
          name: 'Dr. Missing Token',
          email: 'missing.token@leaflens.demo',
          phoneNumber: '01888-100201',
          password: 'ConsultantPass2026!',
          districtId: 'BD3026',
          designation: 'Agronomist',
          organization: 'DAE',
          specialization: 'Wheat',
          yearsExperience: 4,
          contactInfo: 'Desk 1',
          verificationToken: '',
        }),
      ).rejects.toMatchObject({ status: 401, code: 'INVALID_VERIFICATION_TOKEN' })

      await expect(
        mockStore.submitConsultantApplication({
          name: 'Dr. Bad Token',
          email: 'bad.token@leaflens.demo',
          phoneNumber: '01888-100201',
          password: 'ConsultantPass2026!',
          districtId: 'BD3026',
          designation: 'Agronomist',
          organization: 'DAE',
          specialization: 'Wheat',
          yearsExperience: 4,
          contactInfo: 'Desk 1',
          verificationToken: 'vtok_fake.badsecret',
        }),
      ).rejects.toMatchObject({ status: 401, code: 'INVALID_VERIFICATION_TOKEN' })

      // Farmer token cannot authorize consultant application
      const farmerToken = await verifyPhoneForPurpose('01888-100202', 'FARMER_REGISTRATION')
      await expect(
        mockStore.submitConsultantApplication({
          name: 'Dr. Wrong Purpose',
          email: 'wrong.purpose.c@leaflens.demo',
          phoneNumber: '01888-100202',
          password: 'ConsultantPass2026!',
          districtId: 'BD3026',
          designation: 'Agronomist',
          organization: 'DAE',
          specialization: 'Wheat',
          yearsExperience: 4,
          contactInfo: 'Desk 1',
          verificationToken: farmerToken,
        }),
      ).rejects.toMatchObject({ status: 403, code: 'VERIFICATION_TOKEN_MISMATCH' })

      // Consultant token cannot authorize farmer registration
      const consultantToken = await verifyPhoneForPurpose(
        '01888-100203',
        'CONSULTANT_APPLICATION',
      )
      await expect(
        mockStore.registerFarmer({
          name: 'Farmer Wrong Purpose',
          phoneNumber: '01888-100203',
          password: 'FarmerPass2026!',
          divisionId: 'BD50',
          districtId: 'BD5010',
          upazilaId: 'BD50100094',
          mainCropIds: ['rice'],
          verificationToken: consultantToken,
        }),
      ).rejects.toMatchObject({ status: 403, code: 'VERIFICATION_TOKEN_MISMATCH' })

      // Token for a different phone number is rejected
      await expect(
        mockStore.submitConsultantApplication({
          name: 'Dr. Wrong Phone',
          email: 'wrong.phone.c@leaflens.demo',
          phoneNumber: '01888-100299',
          password: 'ConsultantPass2026!',
          districtId: 'BD3026',
          designation: 'Agronomist',
          organization: 'DAE',
          specialization: 'Wheat',
          yearsExperience: 4,
          contactInfo: 'Desk 1',
          verificationToken: consultantToken,
        }),
      ).rejects.toMatchObject({ status: 403, code: 'VERIFICATION_TOKEN_MISMATCH' })
    })

    it('rejects expired and invalidated consultant verification tokens', async () => {
      // 1. Expired consultant verification token (> 10 minutes)
      const expiredToken = await verifyPhoneForPurpose('01888-100204', 'CONSULTANT_APPLICATION')
      vi.advanceTimersByTime(10 * 60 * 1000 + 1000)

      await expect(
        mockStore.submitConsultantApplication({
          name: 'Dr. Expired Token',
          email: 'expired.c@leaflens.demo',
          phoneNumber: '01888-100204',
          password: 'ConsultantPass2026!',
          districtId: 'BD3026',
          designation: 'Agronomist',
          organization: 'DAE',
          specialization: 'Wheat',
          yearsExperience: 4,
          contactInfo: 'Desk 1',
          verificationToken: expiredToken,
        }),
      ).rejects.toMatchObject({ status: 410, code: 'VERIFICATION_TOKEN_EXPIRED' })

      // 2. Invalidated by a newer OTP request for the same phone & purpose
      const firstToken = await verifyPhoneForPurpose('01888-100205', 'CONSULTANT_APPLICATION')
      vi.advanceTimersByTime(61_000)
      await mockStore.requestPhoneVerification({
        phoneNumber: '01888-100205',
        purpose: 'CONSULTANT_APPLICATION',
      })

      await expect(
        mockStore.submitConsultantApplication({
          name: 'Dr. Invalidated Token',
          email: 'invalidated.c@leaflens.demo',
          phoneNumber: '01888-100205',
          password: 'ConsultantPass2026!',
          districtId: 'BD3026',
          designation: 'Agronomist',
          organization: 'DAE',
          specialization: 'Wheat',
          yearsExperience: 4,
          contactInfo: 'Desk 1',
          verificationToken: firstToken,
        }),
      ).rejects.toMatchObject({ status: 400, code: 'VERIFICATION_TOKEN_INVALIDATED' })
    })
  })

  describe('3. Simulated OTP exposure safeguards', () => {
    it('returns simulatedCode in dev + mock mode, omits it when mock mode is disabled or PROD is true, and never logs OTPs', async () => {
      const consoleLogSpy = vi.spyOn(console, 'log')
      const consoleInfoSpy = vi.spyOn(console, 'info')
      const consoleDebugSpy = vi.spyOn(console, 'debug')
      const consoleWarnSpy = vi.spyOn(console, 'warn')

      // 1. Dev + mock mode enabled (baseline) -> returns simulatedCode
      const devMockResp = await mockStore.requestPhoneVerification({
        phoneNumber: '01799-000001',
        purpose: 'FARMER_REGISTRATION',
      })
      expect(devMockResp.simulated).toBe(true)
      expect(devMockResp.simulatedCode).toMatch(/^\d{6}$/)

      // 2. Mock mode disabled (VITE_USE_MOCK_API=false) -> mockStore does NOT return simulatedCode
      vi.resetModules()
      vi.stubEnv('VITE_USE_MOCK_API', 'false')
      const { mockStore: mockDisabledStore } = await import('../mockStore')
      const noMockResp = await mockDisabledStore.requestPhoneVerification({
        phoneNumber: '01799-000002',
        purpose: 'FARMER_REGISTRATION',
      })
      expect(noMockResp.simulated).toBeUndefined()
      expect(noMockResp.simulatedCode).toBeUndefined()

      // 3. Production build (import.meta.env.PROD = true) -> never returns simulatedCode even if mock flag is true
      vi.resetModules()
      vi.stubEnv('VITE_USE_MOCK_API', 'true')
      vi.stubEnv('PROD', true)
      const { mockStore: prodMockStore } = await import('../mockStore')
      const prodResp = await prodMockStore.requestPhoneVerification({
        phoneNumber: '01799-000003',
        purpose: 'CONSULTANT_APPLICATION',
      })
      expect(prodResp.simulated).toBeUndefined()
      expect(prodResp.simulatedCode).toBeUndefined()

      expect(consoleLogSpy).not.toHaveBeenCalled()
      expect(consoleInfoSpy).not.toHaveBeenCalled()
      expect(consoleDebugSpy).not.toHaveBeenCalled()
      expect(consoleWarnSpy).not.toHaveBeenCalled()
    })
  })
})
