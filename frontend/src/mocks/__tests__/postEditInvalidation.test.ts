import { beforeEach, describe, expect, it } from 'vitest'
import { DEMO_LOGIN_HINT_PASSWORD } from '../seedUsers'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../mockStore'

function createMockImageFile(name: string, sizeBytes = 1024): File {
  // Valid JPEG SOI header (FF D8 FF) padded to requested size
  const bytes = new Uint8Array(Math.max(16, sizeBytes))
  bytes[0] = 0xff
  bytes[1] = 0xd8
  bytes[2] = 0xff
  return new File([bytes], name, { type: 'image/jpeg' })
}

async function loginAsRahima() {
  await mockStore.login({
    phoneNumber: '+8801700000102',
    password: DEMO_LOGIN_HINT_PASSWORD,
  })
}

async function loginAsKarim() {
  await mockStore.login({
    phoneNumber: '+8801700000101',
    password: DEMO_LOGIN_HINT_PASSWORD,
  })
}

async function loginAsConsultantNusrat() {
  await mockStore.login({
    email: 'nusrat@leaflens.demo',
    password: DEMO_LOGIN_HINT_PASSWORD,
  })
}

describe('Confirmed post edit invalidation rules', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mockStore.resetDemoData()
  })

  it('invalidates confirmation when adding an image to an already-confirmed post (LL-2476) and persists across reload', async () => {
    await loginAsRahima()
    const before = await mockStore.getPostById('LL-2476')
    expect(before.status).toBe('CONFIRMED')
    expect(before.activeConfirmation?.isCurrent).toBe(true)

    const updated = await mockStore.updatePost('LL-2476', {
      keepImageIds: before.images.map((i) => i.id),
      newImages: [createMockImageFile('closeup-stem.jpg', 2048)],
    })

    expect(updated.status).toBe('REVIEW_REQUIRED')
    expect(updated.activeConfirmation).toBeNull()
    expect(updated.confirmationHistory).toHaveLength(1)
    expect(updated.confirmationHistory[0].isCurrent).toBe(false)
    expect(updated.statusHistory.at(-1)).toMatchObject({
      oldStatus: 'CONFIRMED',
      newStatus: 'REVIEW_REQUIRED',
    })

    // Simulate full browser reload by reading directly from localStorage via fresh call
    expect(window.localStorage.getItem(MOCK_STATE_STORAGE_KEY)).toBeTruthy()
    const afterReload = await mockStore.getPostById('LL-2476')
    expect(afterReload.status).toBe('REVIEW_REQUIRED')
    expect(afterReload.activeConfirmation).toBeNull()
    expect(afterReload.confirmationHistory[0].isCurrent).toBe(false)
  })

  it('invalidates confirmation when removing or replacing an image on a confirmed post', async () => {
    await loginAsKarim()
    const created = await mockStore.createPost({
      cropId: 'potato',
      districtId: 'BD5010',
      upazilaId: 'BD50100094',
      description: 'Two leaf photos before confirmation.',
      images: [
        createMockImageFile('leaf-1.jpg'),
        createMockImageFile('leaf-2.jpg'),
      ],
    })

    await loginAsConsultantNusrat()
    await mockStore.confirmPost(created.id, {
      diseaseId: 'potato-late-blight',
      remarks: 'Confirmed late blight.',
    })

    await loginAsKarim()
    // Remove leaf-2 and replace with leaf-3
    const updated = await mockStore.updatePost(created.id, {
      keepImageIds: [created.images[0].id],
      newImages: [createMockImageFile('leaf-3.jpg')],
    })

    expect(updated.status).toBe('REVIEW_REQUIRED')
    expect(updated.activeConfirmation).toBeNull()
    expect(updated.confirmationHistory).toHaveLength(1)
    expect(updated.confirmationHistory[0].isCurrent).toBe(false)
    expect(updated.statusHistory.map((h) => `${h.oldStatus ?? 'NEW'}->${h.newStatus}`)).toEqual([
      'NEW->SUSPECTED',
      'SUSPECTED->CONFIRMED',
      'CONFIRMED->REVIEW_REQUIRED',
    ])
  })

  it('invalidates confirmation when editing description on a confirmed post', async () => {
    await loginAsRahima()
    const updated = await mockStore.updatePost('LL-2476', {
      description: 'Updated field observation: aphids spread to adjacent border rows.',
    })

    expect(updated.status).toBe('REVIEW_REQUIRED')
    expect(updated.activeConfirmation).toBeNull()
    expect(updated.confirmationHistory[0].isCurrent).toBe(false)
    expect(updated.statusHistory.at(-1)?.oldStatus).toBe('CONFIRMED')
    expect(updated.statusHistory.at(-1)?.newStatus).toBe('REVIEW_REQUIRED')
  })

  it('invalidates confirmation when changing the crop on a confirmed post', async () => {
    await loginAsRahima()
    const updated = await mockStore.updatePost('LL-2476', {
      cropId: 'potato',
    })

    expect(updated.cropId).toBe('potato')
    expect(updated.cropName).toBe('Potato')
    expect(updated.status).toBe('REVIEW_REQUIRED')
    expect(updated.activeConfirmation).toBeNull()
    expect(updated.confirmationHistory[0].isCurrent).toBe(false)
  })

  it('invalidates confirmation when changing district or upazila on a confirmed post', async () => {
    await loginAsRahima()
    const updated = await mockStore.updatePost('LL-2476', {
      districtId: 'BD5069',
      upazilaId: 'BD50690063',
    })

    expect(updated.location.upazilaName).toBe('Natore Sadar')
    expect(updated.status).toBe('REVIEW_REQUIRED')
    expect(updated.activeConfirmation).toBeNull()
    expect(updated.confirmationHistory[0].isCurrent).toBe(false)
    expect(updated.statusHistory.at(-1)).toMatchObject({
      oldStatus: 'CONFIRMED',
      newStatus: 'REVIEW_REQUIRED',
    })
  })

  it('invalidates confirmation when changing GPS coordinates on a confirmed post', async () => {
    await loginAsRahima()
    const updated = await mockStore.updatePost('LL-2476', {
      latitude: 24.4821,
      longitude: 89.1243,
    })

    expect(updated.status).toBe('REVIEW_REQUIRED')
    expect(updated.activeConfirmation).toBeNull()
    expect(updated.confirmationHistory[0].isCurrent).toBe(false)
  })

  it('keeps post CONFIRMED on a no-op save where no report fields changed', async () => {
    await loginAsRahima()
    const before = await mockStore.getPostById('LL-2476')
    const unchanged = await mockStore.updatePost('LL-2476', {
      cropId: before.cropId,
      districtId: before.location.districtId,
      upazilaId: before.location.upazilaId,
      description: before.description ?? '',
      keepImageIds: before.images.map((i) => i.id),
      newImages: [],
    })

    expect(unchanged.status).toBe('CONFIRMED')
    expect(unchanged.activeConfirmation?.isCurrent).toBe(true)
    expect(unchanged.statusHistory).toHaveLength(before.statusHistory.length)
  })

  it('does NOT invalidate confirmation on comments, reactions, bookmarks, or views', async () => {
    await loginAsKarim()

    // View
    const viewed = await mockStore.getPostById('LL-2476')
    expect(viewed.status).toBe('CONFIRMED')

    // Reactions & bookmark
    await mockStore.toggleHelpful('LL-2476')
    await mockStore.toggleSeeToo('LL-2476')
    await mockStore.toggleSavePost('LL-2476')

    // Comment add, edit, delete
    const comment = await mockStore.addComment('LL-2476', 'Helpful confirmation!')
    await mockStore.updateComment(comment.id, 'Updated comment note')
    await mockStore.deleteComment(comment.id)

    const after = await mockStore.getPostById('LL-2476')
    expect(after.status).toBe('CONFIRMED')
    expect(after.activeConfirmation?.isCurrent).toBe(true)
    expect(after.statusHistory.at(-1)?.newStatus).toBe('CONFIRMED')
  })

  it('preserves historical confirmations and assessments and requires a new consultant assessment to re-confirm', async () => {
    await loginAsConsultantNusrat()
    // Record a pre-confirmation assessment note on LL-2481, then confirm it
    await mockStore.confirmPost('LL-2481', {
      diseaseId: 'potato-late-blight',
      remarks: 'First confirmation.',
    })

    // Author edits post -> becomes REVIEW_REQUIRED with old confirmation & assessment preserved
    await loginAsKarim()
    const invalidated = await mockStore.updatePost('LL-2481', {
      description: 'Updated description after morning inspection.',
    })
    expect(invalidated.status).toBe('REVIEW_REQUIRED')
    expect(invalidated.activeConfirmation).toBeNull()
    expect(invalidated.assessments).toHaveLength(1)
    expect(invalidated.confirmationHistory).toHaveLength(1)
    expect(invalidated.confirmationHistory[0].isCurrent).toBe(false)

    // Consultant re-confirms -> new active confirmation created, historical one retained
    await loginAsConsultantNusrat()
    const reconfirmed = await mockStore.confirmPost('LL-2481', {
      diseaseId: 'potato-late-blight',
      remarks: 'Re-confirmed after author update.',
    })
    expect(reconfirmed.status).toBe('CONFIRMED')
    expect(reconfirmed.activeConfirmation?.remarks).toBe('Re-confirmed after author update.')
    expect(reconfirmed.confirmationHistory).toHaveLength(2)
    expect(reconfirmed.confirmationHistory.filter((c) => c.isCurrent)).toHaveLength(1)
    expect(reconfirmed.confirmationHistory.filter((c) => !c.isCurrent)).toHaveLength(1)
    expect(reconfirmed.assessments).toHaveLength(1)
  })
})
