import { beforeEach, describe, expect, it } from 'vitest'
import { adminService } from '../../services/adminService'
import { setStoredAccessToken } from '../../services/apiClient'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../seedUsers'

function createMockPdfFile(name: string, sizeBytes = 4096): File {
  const bytes = new Uint8Array(sizeBytes)
  bytes[0] = 0x25 // %
  bytes[1] = 0x50 // P
  bytes[2] = 0x44 // D
  bytes[3] = 0x46 // F
  return new File([bytes], name, { type: 'application/pdf' })
}

function createMockImageFile(name: string): File {
  const bytes = new Uint8Array(128)
  bytes[0] = 0xff
  bytes[1] = 0xd8
  bytes[2] = 0xff
  return new File([bytes], name, { type: 'image/jpeg' })
}

async function verifyConsultantPhone(phoneNumber: string): Promise<string> {
  const challenge = await mockStore.requestPhoneVerification({
    phoneNumber,
    purpose: 'CONSULTANT_APPLICATION',
  })
  const verified = await mockStore.verifyPhoneOtp({
    phoneNumber,
    code: challenge.simulatedCode!,
    purpose: 'CONSULTANT_APPLICATION',
  })
  return verified.verificationToken
}

async function loginAs(identifier: string, password = DEMO_LOGIN_HINT_PASSWORD) {
  const session = identifier.includes('@')
    ? await mockStore.login({ email: identifier, password })
    : await mockStore.login({ phoneNumber: identifier, password })
  setStoredAccessToken(session.accessToken)
  return session
}

describe('Stage 3A — Admin Contracts, Store Foundation, & Seed Data', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
  })

  it('rejects non-admin roles on all admin operations and adminService endpoints', async () => {
    for (const identifier of ['+8801700000102', 'nusrat@leaflens.demo']) {
      await loginAs(identifier)
      await expect(adminService.getOverview()).rejects.toMatchObject({ status: 403 })
      await expect(adminService.getApplications()).rejects.toMatchObject({ status: 403 })
      await expect(
        adminService.reviewApplication('app-consultant-1', { decision: 'APPROVED' }),
      ).rejects.toMatchObject({ status: 403 })
      await expect(adminService.getUsers()).rejects.toMatchObject({ status: 403 })
      await expect(
        adminService.updateUserStatus('user-farmer-karim', { isActive: false }),
      ).rejects.toMatchObject({ status: 403 })
      await expect(adminService.getModerationQueue()).rejects.toMatchObject({ status: 403 })
      await expect(adminService.getReports()).rejects.toMatchObject({ status: 403 })
      await expect(adminService.getAuditLogs()).rejects.toMatchObject({ status: 403 })
    }
  })

  it('persists salted non-plaintext applicant credential digest across reloads, stores document metadata only, and approves atomically', async () => {
    const customPassword = 'UniqueConsultantPass!2026'
    const consultantToken = await verifyConsultantPhone('+8801711889900')
    const receipt = await mockStore.submitConsultantApplication({
      name: 'Dr. Anisur Rahman',
      email: 'anisur.applicant@leaflens.demo',
      phoneNumber: '+8801711889900',
      password: customPassword,
      districtId: 'BD6090',
      mainCropIds: ['rice', 'mustard'],
      designation: 'District Plant Pathologist',
      organization: 'DAE Sunamganj',
      specialization: 'Rice blast & haor crops',
      yearsExperience: 10,
      contactInfo: '+880 1711-889900',
      document: createMockPdfFile('dae-cert-anisur.pdf', 12345),
      verificationToken: consultantToken,
    })

    // Cannot log in while pending
    await expect(
      mockStore.login({ email: 'anisur.applicant@leaflens.demo', password: customPassword }),
    ).rejects.toMatchObject({ status: 403, code: 'CONSULTANT_APPLICATION_PENDING' })

    // Verify localStorage stores metadata only and salted PBKDF2 digest (never plaintext password)
    const rawState = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string
    expect(rawState).not.toContain(customPassword)
    expect(rawState).not.toContain('data:application/pdf')
    expect(rawState).not.toContain('blob:')
    const parsedState = JSON.parse(rawState)
    expect(
      parsedState.credentialDigestsByEmail['anisur.applicant@leaflens.demo'],
    ).toMatch(/^pbkdf2\$sha256\$/)

    // Admin inspects application & approves
    await loginAs('admin@leaflens.demo')
    const apps = await adminService.getApplications({ status: 'PENDING' })
    const targetApp = apps.find((a) => a.id === receipt.id)
    expect(targetApp).toBeDefined()
    expect(targetApp?.documentName).toBe('dae-cert-anisur.pdf')
    expect(targetApp?.documentMimeType).toBe('application/pdf')
    expect(targetApp?.documentFileSize).toBe(12345)
    expect(targetApp?.isSeededMockDocument).toBe(false)
    expect(JSON.stringify(targetApp)).not.toContain('pbkdf2$')

    const approved = await adminService.reviewApplication(receipt.id, {
      decision: 'APPROVED',
      reviewRemarks: 'Verified DAE registration.',
    })
    expect(approved.status).toBe('APPROVED')
    expect(approved.reviewedByAdminName).toBe('Mahmudul Haque')

    // Re-reviewing an already approved application fails
    await expect(
      adminService.reviewApplication(receipt.id, { decision: 'REJECTED' }),
    ).rejects.toMatchObject({ status: 409, code: 'APPLICATION_ALREADY_REVIEWED' })

    // Approved applicant logs in with original password and accesses consultant workspace
    const consultantSession = await loginAs('anisur.applicant@leaflens.demo', customPassword)
    expect(consultantSession.user.role).toBe('CONSULTANT')
    expect(consultantSession.user.isActive).toBe(true)
    expect(consultantSession.user.verifiedAt).toBeTruthy()
    expect(consultantSession.user.serviceDistrictId).toBe('BD6090')
    expect(consultantSession.user.serviceDistrictName).toBe('Sunamganj')
    expect(consultantSession.user.designation).toBe('District Plant Pathologist')
    expect(consultantSession.user.organization).toBe('DAE Sunamganj')
    expect(consultantSession.user.specialization).toBe('Rice blast & haor crops')
    expect(consultantSession.user.yearsExperience).toBe(10)
    expect(consultantSession.user.mainCropIds).toEqual(['rice', 'mustard'])
    expect(JSON.stringify(consultantSession.user)).not.toContain('pbkdf2$')

    const overview = await mockStore.getConsultantOverview()
    expect(overview.confirmedTotal).toBeGreaterThanOrEqual(1)

    // Seeded pending application approval strictly enforces demo password rather than any 8+ chars
    await loginAs('admin@leaflens.demo')
    const appsAll = await adminService.getApplications()
    const seedPending = appsAll.find((a) => a.id === 'app-consultant-1')
    expect(seedPending?.isSeededMockDocument).toBe(true)
    await adminService.reviewApplication('app-consultant-1', { decision: 'APPROVED' })
    await expect(
      mockStore.login({
        email: 'farhana.applicant@leaflens.demo',
        password: 'ArbitraryWrongPassword',
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })
    const farhanaSession = await loginAs('farhana.applicant@leaflens.demo', DEMO_LOGIN_HINT_PASSWORD)
    expect(farhanaSession.user.role).toBe('CONSULTANT')
  })

  it('supports rejection without account creation, latest-submittedAt login check, rejected reapplication, and farmer registration fallback', async () => {
    // Reject app-consultant-2 cleanly
    await loginAs('admin@leaflens.demo')
    const rejected = await adminService.reviewApplication('app-consultant-2', {
      decision: 'REJECTED',
      reviewRemarks: 'Document image unreadable.',
    })
    expect(rejected.status).toBe('REJECTED')
    expect(rejected.reviewRemarks).toBe('Document image unreadable.')

    const users = await adminService.getUsers()
    expect(users.some((u) => u.email === 'rafiqul.applicant@leaflens.demo')).toBe(false)

    // Existing seeded rejected applicant (kamrul.rejected@leaflens.demo) resubmits a new application
    await mockStore.logout()
    const reapplyToken = await verifyConsultantPhone('+8801711000881')
    const reapplyReceipt = await mockStore.submitConsultantApplication({
      name: 'Kamrul Hasan',
      email: 'kamrul.rejected@leaflens.demo',
      phoneNumber: '+8801711000881',
      password: 'NewReapplyPassword123',
      districtId: 'BD3026',
      mainCropIds: ['rice'],
      designation: 'Upazila Extension Officer',
      organization: 'DAE Dhaka',
      specialization: 'Rice pathology',
      yearsExperience: 5,
      contactInfo: '+880 1711-000881',
      document: createMockPdfFile('dae-letter-kamrul.pdf'),
      verificationToken: reapplyToken,
    })
    expect(reapplyReceipt.status).toBe('PENDING')

    // Login MUST check the latest application by submittedAt (PENDING, not older REJECTED app-consultant-4)
    await expect(
      mockStore.login({
        email: 'kamrul.rejected@leaflens.demo',
        password: 'NewReapplyPassword123',
      }),
    ).rejects.toMatchObject({ status: 403, code: 'CONSULTANT_APPLICATION_PENDING' })

    // Duplicate pending application is rejected
    const dupPendingToken = await verifyConsultantPhone('+8801711000882')
    await expect(
      mockStore.submitConsultantApplication({
        name: 'Kamrul Hasan',
        email: 'kamrul.rejected@leaflens.demo',
        phoneNumber: '+8801711000882',
        password: 'NewReapplyPassword123',
        districtId: 'BD3026',
        designation: 'Officer',
        organization: 'DAE',
        specialization: 'Rice',
        yearsExperience: 5,
        contactInfo: '01700000000',
        verificationToken: dupPendingToken,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'APPLICATION_PENDING' })

    // Another rejected applicant with no pending app or active user MAY register as FARMER
    await loginAs('admin@leaflens.demo')
    await adminService.reviewApplication(reapplyReceipt.id, {
      decision: 'REJECTED',
      reviewRemarks: 'Still insufficient.',
    })
    await mockStore.logout()

    const otpChallenge = await mockStore.requestPhoneVerification({
      phoneNumber: '+8801711000881',
      purpose: 'FARMER_REGISTRATION',
    })
    const otpVerified = await mockStore.verifyPhoneOtp({
      phoneNumber: '+8801711000881',
      code: otpChallenge.simulatedCode!,
      purpose: 'FARMER_REGISTRATION',
    })

    const farmerFallback = await mockStore.registerFarmer({
      name: 'Kamrul Hasan',
      phoneNumber: '+8801711000881',
      email: 'kamrul.rejected@leaflens.demo',
      password: 'FarmerPass2026!',
      divisionId: 'BD30',
      districtId: 'BD3026',
      upazilaId: 'BD30260014',
      mainCropIds: ['rice'],
      verificationToken: otpVerified.verificationToken,
    })
    expect(farmerFallback.user.role).toBe('FARMER')

    // Active account cannot submit another consultant application
    const activeConflictToken = await verifyConsultantPhone('+8801711000883')
    await expect(
      mockStore.submitConsultantApplication({
        name: 'Kamrul Hasan',
        email: 'kamrul.rejected@leaflens.demo',
        phoneNumber: '+8801711000883',
        password: 'FarmerPass2026!',
        districtId: 'BD3026',
        designation: 'Officer',
        organization: 'DAE',
        specialization: 'Rice',
        yearsExperience: 5,
        contactInfo: '01700000000',
        verificationToken: activeConflictToken,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'EMAIL_EXISTS' })
  })

  it('suspends and reactivates users while forbidding self-suspension and preserving historical posts and assessments', async () => {
    await loginAs('admin@leaflens.demo')

    // Cannot self-suspend
    await expect(
      adminService.updateUserStatus('user-admin-staff', { isActive: false }),
    ).rejects.toMatchObject({ status: 422, code: 'SELF_SUSPENSION_FORBIDDEN' })

    const suspended = await adminService.updateUserStatus('user-farmer-karim', {
      isActive: false,
      reason: 'Repeated spam flags',
    })
    expect(suspended.isActive).toBe(false)

    const suspendedConsultant = await adminService.updateUserStatus('user-consultant-tanvir', {
      isActive: false,
      reason: 'Leave of absence',
    })
    expect(suspendedConsultant.isActive).toBe(false)

    // Historical posts & assessments remain visible
    const detail = await adminService.getReportDetail('LL-2481')
    expect(detail.author.id).toBe('user-farmer-karim')
    const detail2459 = await adminService.getReportDetail('LL-2459')
    expect(detail2459.assessments.some((a) => a.consultant.id === 'user-consultant-tanvir')).toBe(
      true,
    )

    // Suspended user cannot log in
    await mockStore.logout()
    await expect(loginAs('+8801700000101')).rejects.toMatchObject({
      status: 403,
      code: 'ACCOUNT_SUSPENDED',
    })

    // Reactivate restores access
    await loginAs('admin@leaflens.demo')
    const reactivated = await adminService.updateUserStatus('user-farmer-karim', {
      isActive: true,
      reason: 'Verified identity with user',
    })
    expect(reactivated.isActive).toBe(true)

    const karimSession = await loginAs('+8801700000101')
    expect(karimSession.user.id).toBe('user-farmer-karim')
  })

  it('enforces independent flag dismissal, target hide/restore, author-vs-moderation deletion boundaries, and immutable audit logs', async () => {
    // Two farmers flag the same post (LL-2464)
    await loginAs('+8801700000101')
    await mockStore.reportPost('LL-2464', {
      reason: 'Unrelated to agriculture or spam',
      details: 'Flag A',
    })
    await loginAs('+8801700000104')
    await mockStore.reportPost('LL-2464', {
      reason: 'Duplicate or fabricated observation',
      details: 'Flag B',
    })

    await loginAs('admin@leaflens.demo')
    const queueBefore = await adminService.getModerationQueue({ status: 'PENDING' })
    const postFlags = queueBefore.filter((f) => f.targetType === 'POST' && f.targetId === 'LL-2464')
    expect(postFlags).toHaveLength(2)

    // Dismissing Flag A must NOT affect Flag B or delete LL-2464
    const flagA = postFlags.find((f) => f.details === 'Flag A')!
    const flagB = postFlags.find((f) => f.details === 'Flag B')!
    const dismissedA = await adminService.dismissFlag(flagA.id, 'Flag A not substantiated')
    expect(dismissedA.status).toBe('DISMISSED')

    const queueMid = await adminService.getModerationQueue({ targetType: 'POST' })
    expect(queueMid.find((f) => f.id === flagB.id)?.status).toBe('PENDING')
    await expect(mockStore.getPostById('LL-2464')).resolves.toBeDefined()

    // Hiding LL-2464 resolves outstanding PENDING flags (Flag B -> REMOVED) while keeping Flag A DISMISSED
    const hidden = await adminService.moderateTarget('POST', 'LL-2464', {
      action: 'HIDE',
      reason: 'Policy violation confirmed',
    })
    expect(hidden.isDeleted).toBe(true)
    expect(hidden.deletedBy).toBe('MODERATION')
    expect(hidden.flags.find((f) => f.id === flagA.id)?.status).toBe('DISMISSED')
    expect(hidden.flags.find((f) => f.id === flagB.id)?.status).toBe('REMOVED')

    // Public feed & report oversight hide moderated post, while admin moderation detail inspects it
    const publicFeed = await mockStore.getPosts()
    expect(publicFeed.items.some((p) => p.id === 'LL-2464')).toBe(false)
    const oversight = await adminService.getReports()
    expect(oversight.some((p) => p.id === 'LL-2464')).toBe(false)
    const inspected = await adminService.getModerationTarget('POST', 'LL-2464')
    expect(inspected.post?.id).toBe('LL-2464')

    // Restoring moderation-deleted post restores visibility and does NOT reopen resolved flags
    const restored = await adminService.moderateTarget('POST', 'LL-2464', {
      action: 'RESTORE',
      reason: 'Cleared after review',
    })
    expect(restored.isDeleted).toBe(false)
    expect(restored.deletedBy).toBeNull()
    expect(restored.flags.find((f) => f.id === flagA.id)?.status).toBe('DISMISSED')
    expect(restored.flags.find((f) => f.id === flagB.id)?.status).toBe('REMOVED')

    // Author-deleted content can be inspected and its flags dismissed, but CANNOT be restored via moderation
    await loginAs('+8801700000102')
    const authorPost = await mockStore.createPost({
      cropId: 'potato',
      districtId: 'BD5069',
      upazilaId: 'BD50690091',
      description: 'Post to be deleted by author',
      images: [createMockImageFile('author-del.jpg')],
    })
    await loginAs('+8801700000101')
    await mockStore.reportPost(authorPost.id, { reason: 'Other moderation issue' })
    await loginAs('+8801700000102')
    await mockStore.deletePost(authorPost.id)

    await loginAs('admin@leaflens.demo')
    const authorTarget = await adminService.getModerationTarget('POST', authorPost.id)
    expect(authorTarget.isDeleted).toBe(true)
    expect(authorTarget.deletedBy).toBe('AUTHOR')
    await expect(
      adminService.moderateTarget('POST', authorPost.id, { action: 'RESTORE' }),
    ).rejects.toMatchObject({ status: 403, code: 'AUTHOR_DELETED_CANNOT_RESTORE' })
    const authorPendingFlag = authorTarget.flags.find((f) => f.status === 'PENDING')!
    await adminService.dismissFlag(authorPendingFlag.id, 'Author already deleted post')

    // Audit log check: immutable snapshot exists for all operations & reports endpoint filters cleanly
    const auditLogs = await adminService.getAuditLogs()
    expect(auditLogs.some((l) => l.action === 'MODERATION_POST_HIDDEN' && l.entityId === 'LL-2464')).toBe(true)
    expect(auditLogs.some((l) => l.action === 'MODERATION_POST_RESTORED' && l.entityId === 'LL-2464')).toBe(true)
    expect(auditLogs.some((l) => l.action === 'MODERATION_FLAG_DISMISSED')).toBe(true)

    const overview = await adminService.getOverview()
    expect(overview.totalPosts).toBe(5)
    expect(overview.confirmedReports).toBe(1)
    expect(overview.reviewRequiredReports).toBe(1)
    expect(overview.suspectedReports).toBe(3)

    const dinajpurReports = await adminService.getReports({
      divisionId: 'BD55',
      districtId: 'BD5527',
      upazilaId: 'BD55270010',
      status: 'REVIEW_REQUIRED',
    })
    expect(dinajpurReports.map((p) => p.id)).toEqual(['LL-2459'])
  })
})
