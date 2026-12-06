import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminService } from '../../services/adminService'
import { setStoredAccessToken } from '../../services/apiClient'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../mockStore'
import { DEMO_LOGIN_HINT_PASSWORD, SEED_USERS } from '../seedUsers'

describe('Stage 1 — Role-Based Phone & Email Authentication Foundation', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
    setStoredAccessToken(null)
  })

  it('logs in farmers using phone number across equivalent Bangladeshi formats', async () => {
    const formats = [
      '+8801700000101',
      '01700000101',
      '8801700000101',
      '01700-000101',
      '+880 1700-000101',
    ]

    for (const phoneNumber of formats) {
      const session = await mockStore.login({
        phoneNumber,
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      expect(session.user.id).toBe('user-farmer-karim')
      expect(session.user.role).toBe('FARMER')
      expect(session.user.phoneNumber).toBe('+8801700000101')
      await mockStore.logout()
    }

    // Farmer without optional email can log in cleanly by phone
    const jahidSession = await mockStore.login({
      phoneNumber: '01700000105',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(jahidSession.user.id).toBe('user-farmer-jahid')
    expect(jahidSession.user.email).toBeNull()

    // Farmers cannot use email-based login
    await expect(
      mockStore.login({
        email: 'karim@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })
  })

  it('logs in consultants and admins using email and blocks phone login for non-farmers', async () => {
    const consultantSession = await mockStore.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(consultantSession.user.id).toBe('user-consultant-nusrat')
    expect(consultantSession.user.role).toBe('CONSULTANT')

    await expect(
      mockStore.login({
        phoneNumber: '+8801700000201',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })

    const adminSession = await mockStore.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(adminSession.user.id).toBe('user-admin-staff')
    expect(adminSession.user.role).toBe('ADMIN')
  })

  it('rejects incorrect passwords for farmer, consultant, and admin accounts', async () => {
    await expect(
      mockStore.login({
        phoneNumber: '01700000101',
        password: 'WrongPassword!',
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })

    await expect(
      mockStore.login({
        email: 'nusrat@leaflens.demo',
        password: 'WrongPassword!',
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })

    await expect(
      mockStore.login({
        email: 'admin@leaflens.demo',
        password: 'WrongPassword!',
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('registers farmers with canonical normalized phone numbers, optional email, and rejects duplicate formatted numbers', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-06T10:00:00.000Z'))

    const otpReq = await mockStore.requestPhoneVerification({
      phoneNumber: '01812-345678',
      purpose: 'FARMER_REGISTRATION',
    })
    const otpVerified = await mockStore.verifyPhoneOtp({
      phoneNumber: '01812-345678',
      code: otpReq.simulatedCode!,
      purpose: 'FARMER_REGISTRATION',
    })

    const registered = await mockStore.registerFarmer({
      name: 'Mizanur Rahman',
      phoneNumber: '01812-345678',
      password: 'FarmerPassword2026!',
      divisionId: 'BD50',
      districtId: 'BD5010',
      upazilaId: 'BD50100094',
      mainCropIds: ['rice'],
      verificationToken: otpVerified.verificationToken,
    })

    expect(registered.user.role).toBe('FARMER')
    expect(registered.user.phoneNumber).toBe('+8801812345678')
    expect(registered.user.email).toBeNull()

    const persisted = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(persisted.credentialDigestsByPhone['+8801812345678']).toMatch(
      /^pbkdf2\$sha256\$/,
    )
    expect(Object.keys(persisted.credentialDigestsByEmail)).not.toContain('+8801812345678')

    // Reject duplicate phone across country-code and E.164 formats
    for (const duplicateFormat of ['8801812345678', '+8801812345678', '01812 345 678']) {
      vi.advanceTimersByTime(61_000)
      const dupReq = await mockStore.requestPhoneVerification({
        phoneNumber: duplicateFormat,
        purpose: 'FARMER_REGISTRATION',
      })
      const dupVerified = await mockStore.verifyPhoneOtp({
        phoneNumber: duplicateFormat,
        code: dupReq.simulatedCode!,
        purpose: 'FARMER_REGISTRATION',
      })

      await expect(
        mockStore.registerFarmer({
          name: 'Duplicate Farmer',
          phoneNumber: duplicateFormat,
          password: 'AnotherPassword2026!',
          divisionId: 'BD50',
          districtId: 'BD5010',
          upazilaId: 'BD50100094',
          mainCropIds: ['rice'],
          verificationToken: dupVerified.verificationToken,
        }),
      ).rejects.toMatchObject({ status: 409, code: 'PHONE_EXISTS' })
    }

    // Can immediately log in using +880 format
    await mockStore.logout()
    const loggedIn = await mockStore.login({
      phoneNumber: '8801812345678',
      password: 'FarmerPassword2026!',
    })
    expect(loggedIn.user.id).toBe(registered.user.id)
  })

  it('updates credentialDigestsByPhone for farmers and credentialDigestsByEmail for consultants on password change', async () => {
    // Farmer password change
    await mockStore.login({
      phoneNumber: '01700000102',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await mockStore.changePassword({
      currentPassword: DEMO_LOGIN_HINT_PASSWORD,
      newPassword: 'FarmerNewPass2026!',
    })
    await mockStore.logout()

    await expect(
      mockStore.login({
        phoneNumber: '+8801700000102',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })

    const farmerRelogin = await mockStore.login({
      phoneNumber: '8801700000102',
      password: 'FarmerNewPass2026!',
    })
    expect(farmerRelogin.user.id).toBe('user-farmer-rahima')

    // Consultant password change
    await mockStore.login({
      email: 'tanvir@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await mockStore.changePassword({
      currentPassword: DEMO_LOGIN_HINT_PASSWORD,
      newPassword: 'ConsultantNewPass2026!',
    })
    await mockStore.logout()

    await expect(
      mockStore.login({
        email: 'tanvir@leaflens.demo',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })

    const consultantRelogin = await mockStore.login({
      email: 'tanvir@leaflens.demo',
      password: 'ConsultantNewPass2026!',
    })
    expect(consultantRelogin.user.id).toBe('user-consultant-tanvir')

    const persisted = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(persisted.credentialDigestsByPhone['+8801700000102']).toMatch(
      /^pbkdf2\$sha256\$/,
    )
    expect(persisted.credentialDigestsByEmail['tanvir@leaflens.demo']).toMatch(
      /^pbkdf2\$sha256\$/,
    )
  })

  it('preserves consultant application and approval workflows with separate phoneNumber and contactInfo', async () => {
    const otpChallenge = await mockStore.requestPhoneVerification({
      phoneNumber: '01911-223344',
      purpose: 'CONSULTANT_APPLICATION',
    })
    const otpVerified = await mockStore.verifyPhoneOtp({
      phoneNumber: '01911-223344',
      code: otpChallenge.simulatedCode!,
      purpose: 'CONSULTANT_APPLICATION',
    })

    const receipt = await mockStore.submitConsultantApplication({
      name: 'Dr. Tasnim Ara',
      email: 'tasnim.applicant@leaflens.demo',
      phoneNumber: '01911-223344',
      password: 'ConsultantApplyPass!2026',
      districtId: 'BD3026',
      mainCropIds: ['tomato'],
      designation: 'Senior Scientific Officer',
      organization: 'BARI Gazipur',
      specialization: 'Horticulture pathology',
      yearsExperience: 11,
      contactInfo: 'Ext. 402, BARI Lab',
      verificationToken: otpVerified.verificationToken,
    })

    expect(receipt.phoneNumber).toBe('+8801911223344')

    await mockStore.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const approved = await adminService.reviewApplication(receipt.id, {
      decision: 'APPROVED',
      reviewRemarks: 'Accreditation confirmed.',
    })
    expect(approved.status).toBe('APPROVED')

    const consultantLogin = await mockStore.login({
      email: 'tasnim.applicant@leaflens.demo',
      password: 'ConsultantApplyPass!2026',
    })
    expect(consultantLogin.user.role).toBe('CONSULTANT')
    expect(consultantLogin.user.phoneNumber).toBe('+8801911223344')
    expect(consultantLogin.user.contactInfo).toBe('Ext. 402, BARI Lab')
  })

  it('loads older persisted mock state without credentialDigestsByPhone safely without inventing farmer phone numbers', async () => {
    // Capture a baseline snapshot, then remove credentialDigestsByPhone and strip farmer phone numbers
    // to simulate a pre-Stage-1 persisted state in localStorage.
    await mockStore.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await mockStore.changePassword({
      currentPassword: DEMO_LOGIN_HINT_PASSWORD,
      newPassword: 'LegacyConsultantPassword9!',
    })
    await mockStore.logout()

    const legacySnapshot = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    delete legacySnapshot.credentialDigestsByPhone
    legacySnapshot.users = legacySnapshot.users.map(
      (u: Record<string, unknown>) => {
        if (u.role === 'FARMER') {
          const copy = { ...u }
          delete copy.phoneNumber
          return copy
        }
        return u
      },
    )
    legacySnapshot.users.push({
      id: 'user-farmer-legacy-custom',
      name: 'Legacy Custom Farmer',
      email: 'legacy.farmer@example.com',
      role: 'FARMER',
      districtId: 'BD5010',
      districtName: 'Bogura',
      mainCropIds: ['rice'],
      isActive: true,
      createdAt: '2025-06-01T00:00:00.000Z',
    })
    window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(legacySnapshot))

    // Consultant login using preserved credentialDigestsByEmail continues working
    const consultantSession = await mockStore.login({
      email: 'nusrat@leaflens.demo',
      password: 'LegacyConsultantPassword9!',
    })
    expect(consultantSession.user.id).toBe('user-consultant-nusrat')

    // Missing credentialDigestsByPhone defaults safely to {} and legacy farmer gets no invented phone
    const migratedState = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(migratedState.credentialDigestsByPhone).toEqual({})
    const legacyFarmer = migratedState.users.find(
      (u: { id: string }) => u.id === 'user-farmer-legacy-custom',
    )
    expect(legacyFarmer).toBeDefined()
    expect(legacyFarmer.phoneNumber).toBeUndefined()

    // Admin directory search and user detail safely handle legacy farmer without phoneNumber
    await mockStore.login({
      email: 'admin@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    const searchResults = await adminService.getUsers({ search: 'Legacy Custom Farmer' })
    expect(searchResults.some((u) => u.id === 'user-farmer-legacy-custom')).toBe(true)
    const legacyDetail = await adminService.getUserDetail('user-farmer-legacy-custom')
    expect(legacyDetail.email).toBe('legacy.farmer@example.com')
    expect(legacyDetail.phoneNumber).toBeUndefined()
  })

  it('repairs legacy persisted seeded farmers for demo login, preserves Stage 3.5B changes and custom digests, restores missing seeds safely, and verifies FNV-1a digests under WebCrypto', async () => {
    // 1. Both seeded demo farmers log in after loading a legacy snapshot without phoneNumber,
    //    custom profile fields remain intact, and migration is idempotent.
    const snapshot = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    delete snapshot.credentialDigestsByPhone
    snapshot.users = snapshot.users
      .filter((u: { id: string }) => u.id !== 'user-farmer-jahid')
      .map((u: Record<string, unknown>) => {
        if (u.role === 'FARMER') {
          const copy = { ...u }
          delete copy.phoneNumber
          if (u.id === 'user-farmer-karim') {
            copy.name = 'Abdul Karim (Legacy Profile)'
          }
          return copy
        }
        return u
      })
    snapshot.users.push({
      id: 'user-farmer-legacy-unseeded',
      name: 'Legacy Unseeded Farmer',
      email: 'unseeded.farmer@example.com',
      role: 'FARMER',
      districtId: 'BD5010',
      districtName: 'Bogura',
      mainCropIds: ['rice'],
      isActive: true,
      createdAt: '2025-04-01T00:00:00.000Z',
    })
    window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(snapshot))

    const karimLogin = await mockStore.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(karimLogin.user.id).toBe('user-farmer-karim')
    expect(karimLogin.user.phoneNumber).toBe('+8801700000101')
    expect(karimLogin.user.name).toBe('Abdul Karim (Legacy Profile)')
    await mockStore.logout()

    const rahimaLogin = await mockStore.login({
      phoneNumber: '+8801700000102',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(rahimaLogin.user.id).toBe('user-farmer-rahima')
    expect(rahimaLogin.user.phoneNumber).toBe('+8801700000102')
    await mockStore.logout()

    // Missing seeded user (jahid) restored without duplicates; unseeded legacy farmer stays phoneless
    const afterFirstMigration = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(
      afterFirstMigration.users.filter((u: { id: string }) => u.id === 'user-farmer-karim'),
    ).toHaveLength(1)
    expect(
      afterFirstMigration.users.find((u: { id: string }) => u.id === 'user-farmer-jahid')?.phoneNumber,
    ).toBe('+8801700000105')
    expect(
      afterFirstMigration.users.find((u: { id: string }) => u.id === 'user-farmer-legacy-unseeded')
        ?.phoneNumber,
    ).toBeUndefined()

    // Idempotency: loading/logging in again does not duplicate or alter migrated state
    const usersSnapshotBefore = JSON.stringify(afterFirstMigration.users)
    await mockStore.login({
      phoneNumber: '+8801700000105',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await mockStore.logout()
    const afterSecondLoad = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(JSON.stringify(afterSecondLoad.users)).toBe(usersSnapshotBefore)
    expect(afterSecondLoad.users.length).toBeGreaterThanOrEqual(SEED_USERS.length)

    // 2. Skip restoring a missing seeded user if another user already owns its phone identifier
    const computeFnv1a = (plain: string) => {
      let hash = 2166136261
      for (let i = 0; i < plain.length; i++) {
        hash ^= plain.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
      }
      return `fallback$fnv1a$${plain.length}$${(hash >>> 0).toString(16)}`
    }

    const collisionState = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    collisionState.users = collisionState.users.filter(
      (u: { id: string }) => u.id !== 'user-farmer-jahid',
    )
    collisionState.users.push({
      id: 'user-farmer-phone-holder',
      name: 'Existing Phone Holder',
      phoneNumber: '+8801700000105',
      email: null,
      role: 'FARMER',
      districtId: 'BD5010',
      districtName: 'Bogura',
      mainCropIds: ['rice'],
      isActive: true,
      createdAt: '2025-09-01T00:00:00.000Z',
    })
    collisionState.credentialDigestsByPhone = {
      ...(collisionState.credentialDigestsByPhone ?? {}),
      '+8801700000105': computeFnv1a('HolderPass123!'),
    }
    window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(collisionState))

    const holderLogin = await mockStore.login({
      phoneNumber: '+8801700000105',
      password: 'HolderPass123!',
    })
    expect(holderLogin.user.id).toBe('user-farmer-phone-holder')
    await mockStore.logout()

    const stateAfterCollisionCheck = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(
      stateAfterCollisionCheck.users.some((u: { id: string }) => u.id === 'user-farmer-jahid'),
    ).toBe(false)

    // 3 & 4 & 6. Stage 3.5B phone change, custom password (PBKDF2), and existing valid phone survive migration
    window.localStorage.clear()
    mockStore.resetDemoData()
    await mockStore.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    await mockStore.changePassword({
      currentPassword: DEMO_LOGIN_HINT_PASSWORD,
      newPassword: 'CustomPbkdf2Pass!88',
    })
    const otpReq = await mockStore.requestPhoneVerification({
      phoneNumber: '01811-000888',
      purpose: 'PHONE_CHANGE',
    })
    const otpVer = await mockStore.verifyPhoneOtp({
      phoneNumber: '01811-000888',
      code: otpReq.simulatedCode!,
      purpose: 'PHONE_CHANGE',
    })
    await mockStore.confirmPhoneChange({
      newPhoneNumber: '01811-000888',
      verificationToken: otpVer.verificationToken,
    })
    await mockStore.logout()

    // Simulate reload from persisted localStorage and ensure changed phone + custom PBKDF2 password remain valid
    const persistedAfterStage35b = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    expect(persistedAfterStage35b.credentialDigestsByPhone['+8801811000888']).toMatch(
      /^pbkdf2\$sha256\$/,
    )
    window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(persistedAfterStage35b))

    await expect(
      mockStore.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })
    await expect(
      mockStore.login({
        phoneNumber: '+8801811000888',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })

    const customStage35bLogin = await mockStore.login({
      phoneNumber: '+8801811000888',
      password: 'CustomPbkdf2Pass!88',
    })
    expect(customStage35bLogin.user.id).toBe('user-farmer-karim')
    expect(customStage35bLogin.user.phoneNumber).toBe('+8801811000888')
    await mockStore.logout()

    // 5. Legacy fallback$fnv1a$ digests verify deterministically even when WebCrypto is available,
    //    and custom FNV-1a digests do not accept DEMO_LOGIN_HINT_PASSWORD.
    expect(typeof crypto !== 'undefined' && Boolean(crypto.subtle)).toBe(true)
    window.localStorage.clear()
    mockStore.resetDemoData()

    const fnvState = JSON.parse(
      window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
    )
    fnvState.credentialDigestsByPhone['+8801700000101'] = computeFnv1a('LegacyFnvCustom!1')
    fnvState.credentialDigestsByEmail['nusrat@leaflens.demo'] = computeFnv1a(DEMO_LOGIN_HINT_PASSWORD)
    window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(fnvState))

    await expect(
      mockStore.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })

    const fnvFarmerLogin = await mockStore.login({
      phoneNumber: '+8801700000101',
      password: 'LegacyFnvCustom!1',
    })
    expect(fnvFarmerLogin.user.id).toBe('user-farmer-karim')
    await mockStore.logout()

    const fnvConsultantLogin = await mockStore.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })
    expect(fnvConsultantLogin.user.id).toBe('user-consultant-nusrat')
  })
})
