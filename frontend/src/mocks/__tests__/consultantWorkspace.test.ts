import { beforeEach, describe, expect, it } from 'vitest'
import { DEMO_LOGIN_HINT_PASSWORD } from '../seedUsers'
import { mockStore } from '../mockStore'

function createMockImageFile(name: string): File {
  const bytes = new Uint8Array(64)
  bytes[0] = 0xff
  bytes[1] = 0xd8
  bytes[2] = 0xff
  return new File([bytes], name, { type: 'image/jpeg' })
}

async function loginAs(identifier: string) {
  return identifier.includes('@')
    ? mockStore.login({ email: identifier, password: DEMO_LOGIN_HINT_PASSWORD })
    : mockStore.login({ phoneNumber: identifier, password: DEMO_LOGIN_HINT_PASSWORD })
}

describe('Phase 3 — Consultant Workspace rules & workflows', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
  })

  it('denies workspace endpoints to FARMER and ADMIN accounts', async () => {
    await loginAs('+8801700000101')
    await expect(mockStore.getConsultantOverview()).rejects.toMatchObject({ status: 403 })
    await expect(mockStore.getConsultantReviewQueue()).rejects.toMatchObject({ status: 403 })
    await expect(mockStore.getConsultantAssessmentHistory()).rejects.toMatchObject({
      status: 403,
    })

    await loginAs('admin@leaflens.demo')
    await expect(mockStore.getConsultantOverview()).rejects.toMatchObject({ status: 403 })
    await expect(mockStore.getConsultantReviewQueue()).rejects.toMatchObject({ status: 403 })
  })

  it('allows nationwide queue browsing across Bangladesh while prioritizing service district and crop matches', async () => {
    await loginAs('nusrat@leaflens.demo')

    // Dr. Nusrat is in Rajshahi with main crops [potato, mustard, tomato].
    // Seeded open posts span Bogura (potato), Sherpur (rice), Natore (eggplant), Dinajpur (potato).
    const prioritized = await mockStore.getConsultantReviewQueue({ prioritizeMatches: true })
    expect(prioritized.length).toBeGreaterThanOrEqual(4)
    expect(prioritized.some((p) => p.location.districtName === 'Sherpur')).toBe(true)
    expect(prioritized.some((p) => p.location.districtName === 'Dinajpur')).toBe(true)

    // Crop-matched potato posts rank ahead of non-matching rice/eggplant
    expect(prioritized[0].matchesCrop).toBe(true)

    // Create a new post in Rajshahi (Dr. Nusrat's verified service district) on potato -> top priority
    await loginAs('+8801700000101')
    const rajshahiPost = await mockStore.createPost({
      cropId: 'potato',
      districtId: 'BD5081',
      upazilaId: 'BD50810072',
      description: 'New spots observed in Paba field.',
      images: [createMockImageFile('paba.jpg')],
    })

    await loginAs('nusrat@leaflens.demo')
    const updatedQueue = await mockStore.getConsultantReviewQueue({ prioritizeMatches: true })
    expect(updatedQueue[0].id).toBe(rajshahiPost.id)
    expect(updatedQueue[0].matchesServiceDistrict).toBe(true)
    expect(updatedQueue[0].matchesCrop).toBe(true)

    // Filtering by district & status works cleanly
    const reviewRequiredOnly = await mockStore.getConsultantReviewQueue({
      status: 'REVIEW_REQUIRED',
    })
    expect(reviewRequiredOnly.every((p) => p.status === 'REVIEW_REQUIRED')).toBe(true)
    expect(reviewRequiredOnly.some((p) => p.id === 'LL-2459')).toBe(true)
  })

  it('forbids consultants from assessing or confirming their own posts while allowing other consultants to do so', async () => {
    await loginAs('nusrat@leaflens.demo')
    const ownPost = await mockStore.createPost({
      cropId: 'potato',
      districtId: 'BD5081',
      upazilaId: 'BD50810072',
      description: 'Observation from demonstration plot.',
      images: [createMockImageFile('demo-plot.jpg')],
    })

    const queueAsNusrat = await mockStore.getConsultantReviewQueue()
    const ownQueueEntry = queueAsNusrat.find((p) => p.id === ownPost.id)
    expect(ownQueueEntry?.isOwnPost).toBe(true)

    await expect(
      mockStore.confirmPost(ownPost.id, {
        diseaseId: 'potato-late-blight',
        remarks: 'Self confirm attempt.',
      }),
    ).rejects.toMatchObject({ status: 403, code: 'SELF_ASSESSMENT_FORBIDDEN' })

    await expect(
      mockStore.assessPost(ownPost.id, {
        action: 'KEEP_SUSPECTED',
        remarks: 'Self assess attempt.',
      }),
    ).rejects.toMatchObject({ status: 403, code: 'SELF_ASSESSMENT_FORBIDDEN' })

    // Another verified consultant CAN assess and confirm Dr. Nusrat's post
    await loginAs('tanvir@leaflens.demo')
    const confirmedByPeer = await mockStore.confirmPost(ownPost.id, {
      diseaseId: 'potato-late-blight',
      remarks: 'Confirmed by peer consultant.',
    })
    expect(confirmedByPeer.status).toBe('CONFIRMED')
  })

  it('synchronizes queue, overview counts, and preserves invalidated history after edits & re-confirmations', async () => {
    await loginAs('nusrat@leaflens.demo')
    const beforeOverview = await mockStore.getConsultantOverview()

    // Confirm LL-2464 (Eggplant, currently awaiting initial review)
    const confirmed = await mockStore.confirmPost('LL-2464', {
      diseaseId: 'eggplant-borer',
      remarks: 'Clear fruit and shoot borer larva visible.',
    })
    expect(confirmed.status).toBe('CONFIRMED')

    // LL-2464 immediately leaves the open review queue and overview updates
    const queueAfterConfirm = await mockStore.getConsultantReviewQueue()
    expect(queueAfterConfirm.some((p) => p.id === 'LL-2464')).toBe(false)

    const afterConfirmOverview = await mockStore.getConsultantOverview()
    expect(afterConfirmOverview.awaitingInitialReview).toBe(
      beforeOverview.awaitingInitialReview - 1,
    )
    expect(afterConfirmOverview.confirmedTotal).toBe(beforeOverview.confirmedTotal + 1)

    // Author Rahima edits LL-2464 -> invalidated -> returns to REVIEW_REQUIRED
    await loginAs('+8801700000102')
    await mockStore.updatePost('LL-2464', {
      description: 'Updated description with shoot tip wilting details.',
    })

    // Dr. Nusrat's history preserves the invalidated confirmation as historical
    await loginAs('nusrat@leaflens.demo')
    const history = await mockStore.getConsultantAssessmentHistory()
    const invalidatedEntry = history.find(
      (h) => h.postId === 'LL-2464' && h.kind === 'CONFIRMATION',
    )
    expect(invalidatedEntry).toBeDefined()
    expect(invalidatedEntry?.isCurrentConfirmation).toBe(false)
    expect(invalidatedEntry?.currentPostStatus).toBe('REVIEW_REQUIRED')
  })

  it('keeps verified consultant credentials immutable while allowing editable personal fields', async () => {
    const session = await loginAs('nusrat@leaflens.demo')
    const original = session.user

    const updated = await mockStore.updateMe({
      name: 'Dr. Nusrat Jahan Chowdhury',
      districtId: 'BD3026',
      contactInfo: '+880 1711-999888',
      mainCropIds: ['potato', 'rice'],
      // Attempt to pass verified fields via untyped payload should not mutate them
      ...({
        specialization: 'Tampered specialization',
        designation: 'Tampered title',
        organization: 'Tampered org',
        yearsExperience: 99,
        serviceDistrictId: 'BD3026',
      } as Record<string, unknown>),
    })

    expect(updated.name).toBe('Dr. Nusrat Jahan Chowdhury')
    expect(updated.districtId).toBe('BD3026')
    expect(updated.contactInfo).toBe('+880 1711-999888')
    expect(updated.mainCropIds).toEqual(['potato', 'rice'])

    // Verified credentials remain locked
    expect(updated.specialization).toBe(original.specialization)
    expect(updated.designation).toBe(original.designation)
    expect(updated.organization).toBe(original.organization)
    expect(updated.yearsExperience).toBe(original.yearsExperience)
    expect(updated.serviceDistrictId).toBe(original.serviceDistrictId)
    expect(updated.serviceDistrictName).toBe(original.serviceDistrictName)
  })
})
