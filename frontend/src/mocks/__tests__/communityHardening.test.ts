import { beforeEach, describe, expect, it } from 'vitest'
import { getStoredAccessToken, setStoredAccessToken } from '../../services/apiClient'
import { authService } from '../../services/authService'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../seedUsers'

function createMockImageFile(name: string): File {
  const bytes = new Uint8Array(64)
  bytes[0] = 0xff
  bytes[1] = 0xd8
  bytes[2] = 0xff
  return new File([bytes], name, { type: 'image/jpeg' })
}

async function loginAs(identifier: string, password = DEMO_LOGIN_HINT_PASSWORD) {
  const session = identifier.includes('@')
    ? await mockStore.login({ email: identifier, password })
    : await mockStore.login({ phoneNumber: identifier, password })
  setStoredAccessToken(session.accessToken)
  return session
}

describe('Stage 1 — Farmer Community Hardening (mockStore & auth)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
  })

  describe('1. Password change verification', () => {
    it('rejects an incorrect current password and preserves the existing digest', async () => {
      await loginAs('+8801700000102')

      await expect(
        mockStore.changePassword({
          currentPassword: 'WrongPassword123',
          newPassword: 'NewStrongPassword9',
        }),
      ).rejects.toMatchObject({
        status: 401,
        code: 'INVALID_CURRENT_PASSWORD',
      })

      // Existing password still authenticates; new password does not
      await mockStore.logout()
      await expect(
        mockStore.login({
          phoneNumber: '+8801700000102',
          password: 'NewStrongPassword9',
        }),
      ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' })

      const session = await loginAs('+8801700000102', DEMO_LOGIN_HINT_PASSWORD)
      expect(session.user.phoneNumber).toBe('+8801700000102')
    })

    it('rejects new passwords shorter than 8 characters without changing the stored digest', async () => {
      await loginAs('+8801700000102')

      await expect(
        mockStore.changePassword({
          currentPassword: DEMO_LOGIN_HINT_PASSWORD,
          newPassword: 'short',
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: 'VALIDATION_ERROR',
      })

      await mockStore.logout()
      const session = await loginAs('+8801700000102', DEMO_LOGIN_HINT_PASSWORD)
      expect(session.user.id).toBe('user-farmer-rahima')
    })

    it('updates the password digest after valid verification and never exposes digests in responses', async () => {
      const loginSession = await loginAs('+8801700000102')
      expect('password' in loginSession.user).toBe(false)
      expect('passwordDigest' in loginSession.user).toBe(false)

      await mockStore.changePassword({
        currentPassword: DEMO_LOGIN_HINT_PASSWORD,
        newPassword: 'UpdatedFieldPass2026',
      })

      // Second password change must verify against updated password, not demo default
      await expect(
        mockStore.changePassword({
          currentPassword: DEMO_LOGIN_HINT_PASSWORD,
          newPassword: 'AnotherPassword2026',
        }),
      ).rejects.toMatchObject({ status: 401, code: 'INVALID_CURRENT_PASSWORD' })

      await mockStore.logout()
      await expect(
        mockStore.login({
          phoneNumber: '+8801700000102',
          password: DEMO_LOGIN_HINT_PASSWORD,
        }),
      ).rejects.toMatchObject({ status: 401 })

      const relogin = await loginAs('+8801700000102', 'UpdatedFieldPass2026')
      const me = await mockStore.getCurrentUser()
      expect(relogin.user.id).toBe(me.id)
      expect(JSON.stringify(me)).not.toContain('UpdatedFieldPass2026')
      expect('passwordHash' in me).toBe(false)
    })
  })

  describe('2. Suspended user session enforcement', () => {
    it('rejects suspended users in getCurrentUser and mutations and clears stored session state', async () => {
      await loginAs('+8801700000101')
      expect(getStoredAccessToken()).not.toBeNull()

      // Simulate suspension while user holds an active mock session
      const raw = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY)
      expect(raw).not.toBeNull()
      const state = JSON.parse(raw as string)
      state.users = state.users.map((u: { id: string; isActive: boolean }) =>
        u.id === 'user-farmer-karim' ? { ...u, isActive: false } : u,
      )
      window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(state))

      await expect(authService.getMe()).rejects.toMatchObject({
        status: 403,
        code: 'ACCOUNT_SUSPENDED',
      })
      expect(getStoredAccessToken()).toBeNull()

      const afterMeState = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      expect(afterMeState.activeUserId).toBeNull()

      // Re-inject stale session directly to verify protected mutations also reject & clear session
      afterMeState.activeUserId = 'user-farmer-karim'
      window.localStorage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(afterMeState))
      setStoredAccessToken('mock-jwt.user-farmer-karim.stale')

      await expect(
        mockStore.createPost({
          cropId: 'rice',
          districtId: 'BD4589',
          upazilaId: 'BD45890088',
          description: 'Should not succeed when suspended.',
          images: [createMockImageFile('suspended.jpg')],
        }),
      ).rejects.toMatchObject({
        status: 403,
        code: 'ACCOUNT_SUSPENDED',
      })
      expect(getStoredAccessToken()).toBeNull()

      const afterMutationState = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      expect(afterMutationState.activeUserId).toBeNull()
    })

    it('keeps active farmer, consultant, and admin sessions working normally', async () => {
      await loginAs('+8801700000102')
      const farmerMe = await authService.getMe()
      expect(farmerMe.role).toBe('FARMER')
      expect(farmerMe.phoneNumber).toBe('+8801700000102')
      expect(farmerMe.isActive).toBe(true)

      for (const email of ['nusrat@leaflens.demo', 'admin@leaflens.demo']) {
        await loginAs(email)
        const current = await authService.getMe()
        expect(current.email).toBe(email)
        expect(current.isActive).toBe(true)
      }
    })
  })

  describe('3. Duplicate report prevention', () => {
    it('prevents the same user from reporting the same post twice while allowing other users and other targets', async () => {
      await loginAs('+8801700000101')
      await mockStore.reportPost('LL-2476', {
        reason: 'Duplicate or fabricated observation',
        details: 'First flag',
      })

      await expect(
        mockStore.reportPost('LL-2476', {
          reason: 'Unrelated to agriculture or spam',
          details: 'Second flag attempt',
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'DUPLICATE_REPORT',
      })

      // Same user can report a different post
      await expect(
        mockStore.reportPost('LL-2459', {
          reason: 'Other moderation issue',
        }),
      ).resolves.toBeUndefined()

      // A different user can report the first post
      await loginAs('nusrat@leaflens.demo')
      await expect(
        mockStore.reportPost('LL-2476', {
          reason: 'Other moderation issue',
        }),
      ).resolves.toBeUndefined()

      const persisted = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      const reportsFor2476 = persisted.reports.filter(
        (r: { targetType: string; targetId: string }) =>
          r.targetType === 'POST' && r.targetId === 'LL-2476',
      )
      expect(reportsFor2476).toHaveLength(2)
    })

    it('prevents the same user from reporting the same comment twice while allowing distinct users and comments', async () => {
      await loginAs('+8801700000102')
      const added = await mockStore.addComment('LL-2476', 'Please share morning leaf photos too.')

      await loginAs('+8801700000101')
      await mockStore.reportComment('LL-2476', added.id, {
        reason: 'Unrelated to agriculture or spam',
      })

      await expect(
        mockStore.reportComment('LL-2476', added.id, {
          reason: 'Unrelated to agriculture or spam',
        }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'DUPLICATE_REPORT',
      })

      // Different user can report the same comment
      await loginAs('nusrat@leaflens.demo')
      await expect(
        mockStore.reportComment('LL-2476', added.id, {
          reason: 'Misleading or harmful chemical advice',
        }),
      ).resolves.toBeUndefined()
    })
  })

  describe('4. GPS coordinate privacy and author editing', () => {
    it('omits exact coordinates from public feed and non-author views while letting the author inspect, edit, and clear them', async () => {
      await loginAs('+8801700000102')
      const created = await mockStore.createPost({
        cropId: 'potato',
        districtId: 'BD5010',
        upazilaId: 'BD50100094',
        latitude: 24.848123,
        longitude: 89.373045,
        description: 'Early blight spots on lower leaves.',
        images: [createMockImageFile('leaf-gps.jpg')],
      })

      // Author detail view includes exact GPS coordinates
      expect(created.location.latitude).toBe(24.848123)
      expect(created.location.longitude).toBe(89.373045)

      // Public feed omits exact coordinates even for the author
      const feed = await mockStore.getPosts({ authorId: 'user-farmer-rahima' })
      const feedItem = feed.items.find((p) => p.id === created.id)
      expect(feedItem).toBeDefined()
      expect(feedItem?.location.latitude).toBeUndefined()
      expect(feedItem?.location.longitude).toBeUndefined()
      expect('latitude' in (feedItem?.location ?? {})).toBe(false)
      expect('longitude' in (feedItem?.location ?? {})).toBe(false)

      // Other authenticated viewers and guests cannot see exact coordinates on post detail
      await loginAs('+8801700000101')
      const otherViewerDetail = await mockStore.getPostById(created.id)
      expect(otherViewerDetail.location.latitude).toBeUndefined()
      expect(otherViewerDetail.location.longitude).toBeUndefined()
      expect('latitude' in otherViewerDetail.location).toBe(false)

      await mockStore.logout()
      const guestDetail = await mockStore.getPostById(created.id)
      expect(guestDetail.location.latitude).toBeUndefined()
      expect(guestDetail.location.longitude).toBeUndefined()

      // Consultant confirms post, then author edits & clears GPS -> triggers REVIEW_REQUIRED
      await loginAs('nusrat@leaflens.demo')
      await mockStore.confirmPost(created.id, {
        diseaseId: 'potato-early-blight',
        remarks: 'Confirmed concentric lesions.',
      })

      await loginAs('+8801700000102')
      const editedGps = await mockStore.updatePost(created.id, {
        latitude: 24.851,
        longitude: 89.376,
      })
      expect(editedGps.status).toBe('REVIEW_REQUIRED')
      expect(editedGps.location.latitude).toBe(24.851)
      expect(editedGps.location.longitude).toBe(89.376)

      // Stored record preserves coordinates internally for map aggregation
      const stateWithCoords = JSON.parse(
        window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) as string,
      )
      const storedAfterEdit = stateWithCoords.posts.find(
        (p: { id: string }) => p.id === created.id,
      )
      expect(storedAfterEdit.location.latitude).toBe(24.851)
      expect(storedAfterEdit.location.longitude).toBe(89.376)

      // Author clears GPS while keeping district & upazila
      const clearedGps = await mockStore.updatePost(created.id, {
        latitude: null,
        longitude: null,
      })
      expect(clearedGps.location.districtId).toBe('BD5010')
      expect(clearedGps.location.upazilaId).toBe('BD50100094')
      expect(clearedGps.location.latitude).toBeNull()
      expect(clearedGps.location.longitude).toBeNull()

      // Partial/invalid coordinates reject cleanly
      await expect(
        mockStore.updatePost(created.id, {
          latitude: 95,
          longitude: 89.37,
        }),
      ).rejects.toMatchObject({ status: 422, code: 'INVALID_COORDINATES' })
    })
  })
})
