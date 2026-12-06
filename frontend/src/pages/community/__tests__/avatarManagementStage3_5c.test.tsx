import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UserAvatar } from '../../../components/common/UserAvatar'
import { AuthProvider } from '../../../context/AuthContext'
import { MAX_AVATAR_SIZE_BYTES } from '../../../lib/validators'
import { avatarStorage } from '../../../mocks/avatarStorage'
import { MOCK_STATE_STORAGE_KEY, mockStore } from '../../../mocks/mockStore'
import { DEMO_LOGIN_HINT_PASSWORD } from '../../../mocks/seedUsers'
import { AppRoutes } from '../../../routes/AppRouter'
import { setStoredAccessToken } from '../../../services/apiClient'
import { authService } from '../../../services/authService'
import { userService } from '../../../services/userService'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function LocationObserver() {
  const location = useLocation()
  return <span data-testid="s35c-path">{location.pathname}</span>
}

async function flushAsync(ms = 25) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 3000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return
    await flushAsync(20)
  }
  if (!predicate()) {
    throw new Error('Timed out waiting for Stage 3.5C condition')
  }
}

function makePngFile(name = 'avatar.png', extraBytes = 0): File {
  const header = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]
  const data = new Uint8Array(header.length + extraBytes)
  data.set(header, 0)
  return new File([data], name, { type: 'image/png' })
}

function makeJpegFile(name = 'photo.jpg'): File {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
  return new File([bytes], name, { type: 'image/jpeg' })
}

function selectFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [file],
  })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function clickButtonByText(container: ParentNode, label: string): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll('button')).find((el) =>
    el.textContent?.includes(label),
  )
  if (!btn) {
    throw new Error(`Expected button containing "${label}"`)
  }
  return btn
}

function installFakeIndexedDb(): {
  tables: Map<string, Map<string, unknown>>
  restore: () => void
} {
  const original = window.indexedDB
  const tables = new Map<string, Map<string, unknown>>()

  const makeReq = <T,>() => ({
    result: undefined as unknown as T,
    error: null as DOMException | null,
    onsuccess: null as ((ev: Event) => void) | null,
    onerror: null as ((ev: Event) => void) | null,
    onupgradeneeded: null as ((ev: IDBVersionChangeEvent) => void) | null,
  })

  const fakeIdb = {
    open(name: string) {
      const openReq = makeReq<IDBDatabase>()
      queueMicrotask(() => {
        if (!tables.has(name)) {
          const dbStub = {
            objectStoreNames: {
              contains: (storeName: string) => tables.has(`${name}:${storeName}`),
            },
            createObjectStore: (storeName: string) => {
              const storeMap = new Map<string, unknown>()
              tables.set(`${name}:${storeName}`, storeMap)
              return storeMap
            },
            close: () => undefined,
          }
          tables.set(name, new Map())
          openReq.result = dbStub as unknown as IDBDatabase
          openReq.onupgradeneeded?.({} as IDBVersionChangeEvent)
        }

        const db = {
          objectStoreNames: {
            contains: (storeName: string) => tables.has(`${name}:${storeName}`),
          },
          close: () => undefined,
          transaction(storeName: string) {
            const storeMap =
              tables.get(`${name}:${storeName}`) ??
              (() => {
                const created = new Map<string, unknown>()
                tables.set(`${name}:${storeName}`, created)
                return created
              })()
            return {
              objectStore() {
                return {
                  get(key: string) {
                    const req = makeReq<unknown>()
                    queueMicrotask(() => {
                      req.result = storeMap.get(key)
                      req.onsuccess?.(new Event('success'))
                    })
                    return req
                  },
                  put(record: { userId: string }) {
                    const req = makeReq<string>()
                    queueMicrotask(() => {
                      storeMap.set(record.userId, record)
                      req.result = record.userId
                      req.onsuccess?.(new Event('success'))
                    })
                    return req
                  },
                  delete(key: string) {
                    const req = makeReq<undefined>()
                    queueMicrotask(() => {
                      storeMap.delete(key)
                      req.onsuccess?.(new Event('success'))
                    })
                    return req
                  },
                  clear() {
                    const req = makeReq<undefined>()
                    queueMicrotask(() => {
                      storeMap.clear()
                      req.onsuccess?.(new Event('success'))
                    })
                    return req
                  },
                }
              },
            }
          },
        }
        openReq.result = db as unknown as IDBDatabase
        openReq.onsuccess?.(new Event('success'))
      })
      return openReq
    },
  }

  Object.defineProperty(window, 'indexedDB', {
    configurable: true,
    value: fakeIdb,
  })

  return {
    tables,
    restore: () => {
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        value: original,
      })
    },
  }
}

describe('Stage 3.5C — Avatar Upload & Profile Image Management', () => {
  let container: HTMLDivElement
  let root: Root | null = null
  let objectUrlSeq = 0

  beforeEach(async () => {
    window.localStorage.clear()
    await avatarStorage.resetAll()
    mockStore.resetDemoData()
    setStoredAccessToken(null)
    objectUrlSeq = 0

    if (typeof URL.createObjectURL !== 'function') {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: () => `blob:mock-avatar-${++objectUrlSeq}`,
      })
    } else {
      vi.spyOn(URL, 'createObjectURL').mockImplementation(
        () => `blob:mock-avatar-${++objectUrlSeq}`,
      )
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: () => undefined,
      })
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    }

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    if (root) {
      await act(async () => {
        root?.unmount()
      })
      root = null
    }
    container.remove()
    await avatarStorage.resetAll()
    setStoredAccessToken(null)
  })

  async function renderRoute(initialEntry = '/profile/settings') {
    await act(async () => {
      root!.render(
        <MemoryRouter
          key={`${initialEntry}-${Math.random()}`}
          initialEntries={[initialEntry]}
        >
          <AuthProvider>
            <LocationObserver />
            <AppRoutes />
          </AuthProvider>
        </MemoryRouter>,
      )
    })
  }

  it('previews before saving, cancels cleanly, uploads & replaces avatar, syncs AuthContext/ProfilePage, and removes back to default initials', async () => {
    await authService.login({
      phoneNumber: '+8801700000101',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderRoute('/profile/settings')
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="avatar-settings-section"]')),
    )

    const section = container.querySelector(
      '[data-testid="avatar-settings-section"]',
    ) as HTMLElement
    // Default avatar starts as initials (no <img>)
    expect(section.querySelector('[data-testid="settings-avatar-preview"] img')).toBeNull()
    expect(section.querySelector('[data-testid="settings-avatar-preview"]')?.textContent).toBe('AK')

    const uploadSpy = vi.spyOn(userService, 'uploadAvatar')
    const fileInput = section.querySelector('#avatar-file-input') as HTMLInputElement

    // 1. Preview before saving + cancel restores default without uploading
    const firstFile = makePngFile('karim-first.png')
    await act(async () => {
      selectFile(fileInput, firstFile)
    })
    await waitForCondition(() => Boolean(section.textContent?.includes('Preview ready')))

    const previewImg = section.querySelector(
      '[data-testid="settings-avatar-preview"] img',
    ) as HTMLImageElement
    expect(previewImg).toBeTruthy()
    expect(previewImg.src).toContain('blob:mock-avatar-')
    expect(uploadSpy).not.toHaveBeenCalled()

    await act(async () => {
      clickButtonByText(section, 'Cancel').click()
    })
    expect(section.querySelector('[data-testid="settings-avatar-preview"] img')).toBeNull()
    expect(uploadSpy).not.toHaveBeenCalled()

    // 2. Upload avatar (and verify double-click save prevention)
    await act(async () => {
      selectFile(fileInput, firstFile)
    })
    await waitForCondition(() => Boolean(section.textContent?.includes('Preview ready')))

    const saveBtn = clickButtonByText(section, 'Save photo')
    await act(async () => {
      saveBtn.click()
      saveBtn.click()
    })
    await waitForCondition(() =>
      Boolean(section.textContent?.includes('Profile photo updated.')),
    )

    expect(uploadSpy).toHaveBeenCalledTimes(1)
    const savedImg = section.querySelector(
      '[data-testid="settings-avatar-preview"] img',
    ) as HTMLImageElement
    expect(savedImg).toBeTruthy()
    const firstSavedSrc = savedImg.src

    // Header navbar avatar (AuthContext) also displays uploaded avatar
    const headerImg = container.querySelector('header img[alt="Abdul Karim"]') as HTMLImageElement
    expect(headerImg).toBeTruthy()
    expect(headerImg.src).toBe(firstSavedSrc)

    // localStorage contains lightweight timestamp only — NEVER binary/data-URI image data
    const rawLocalStorage = window.localStorage.getItem(MOCK_STATE_STORAGE_KEY) ?? ''
    expect(rawLocalStorage).not.toContain('data:image/')
    const parsedState = JSON.parse(rawLocalStorage)
    expect(parsedState.avatarUpdatedAtByUser['user-farmer-karim']).toBeTruthy()

    // 3. Replace existing avatar
    const secondFile = makeJpegFile('karim-replacement.jpg')
    await act(async () => {
      selectFile(fileInput, secondFile)
    })
    await waitForCondition(() => Boolean(section.textContent?.includes('Preview ready')))
    await act(async () => {
      clickButtonByText(section, 'Save photo').click()
    })
    await waitForCondition(() =>
      Boolean(section.textContent?.includes('Profile photo updated.')),
    )
    const replacedImg = section.querySelector(
      '[data-testid="settings-avatar-preview"] img',
    ) as HTMLImageElement
    expect(replacedImg.src).not.toBe(firstSavedSrc)

    // Profile page & public profile & community posts reflect the uploaded avatar
    await act(async () => {
      root?.unmount()
      root = createRoot(container)
    })
    await renderRoute('/profile')
    await waitForCondition(() => Boolean(container.querySelector('h1')?.textContent?.includes('Abdul Karim')))
    const profileImg = container.querySelector('main img[alt="Abdul Karim"]') as HTMLImageElement
    expect(profileImg).toBeTruthy()
    expect(profileImg.src).toBe(replacedImg.src)

    const publicProfile = await userService.getPublicProfile('user-farmer-karim')
    expect(publicProfile.avatarUrl).toBe(replacedImg.src)

    // 4. Remove avatar restores default initials and preserves all profile info
    await act(async () => {
      root?.unmount()
      root = createRoot(container)
    })
    await renderRoute('/profile/settings')
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="avatar-settings-section"]')),
    )
    const sectionAfterReload = container.querySelector(
      '[data-testid="avatar-settings-section"]',
    ) as HTMLElement

    await act(async () => {
      clickButtonByText(sectionAfterReload, 'Remove photo').click()
    })
    await waitForCondition(() =>
      Boolean(sectionAfterReload.textContent?.includes('Profile photo removed. Default avatar restored.')),
    )

    expect(sectionAfterReload.querySelector('[data-testid="settings-avatar-preview"] img')).toBeNull()
    expect(sectionAfterReload.querySelector('[data-testid="settings-avatar-preview"]')?.textContent).toBe('AK')
    expect((container.querySelector('#settings-name') as HTMLInputElement).value).toBe('Abdul Karim')
    expect((container.querySelector('#settings-phone') as HTMLInputElement).value).toBe('+8801700000101')
    expect((container.querySelector('#settings-district') as HTMLSelectElement).value).toBe('BD5010')
  })

  it('persists avatar in IndexedDB across simulated page refresh and keeps images isolated by user ID', async () => {
    const idbMock = installFakeIndexedDb()
    try {
      // Karim uploads an avatar -> persisted to IndexedDB under 'user-farmer-karim'
      await authService.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })
      const karimUploaded = await userService.uploadAvatar(makePngFile('karim-idb.png'))
      expect(karimUploaded.avatarUrl).toBeTruthy()

      const storeTable = idbMock.tables.get('leaflens_media_db:user_avatars')
      expect(storeTable?.has('user-farmer-karim')).toBe(true)
      expect(storeTable?.has('user-farmer-rahima')).toBe(false)

      // Simulate full page refresh: clear in-memory object URL cache + unmount + remount AuthProvider
      avatarStorage.clearInMemoryCache()
      setStoredAccessToken(null)
      await renderRoute('/profile')
      await waitForCondition(() => Boolean(container.querySelector('main img[alt="Abdul Karim"]')))
      const restoredImg = container.querySelector('main img[alt="Abdul Karim"]') as HTMLImageElement
      expect(restoredImg).toBeTruthy()
      expect(restoredImg.src).toContain('blob:mock-avatar-')

      // Isolation: Rahima logs in -> does NOT see Karim's avatar
      await authService.logout()
      await authService.login({
        phoneNumber: '+8801700000102',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })

      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderRoute('/profile')
      await waitForCondition(() => Boolean(container.querySelector('h1')?.textContent?.includes('Rahima Begum')))
      expect(container.querySelector('header img[alt="Rahima Begum"]')).toBeNull()
      expect(container.querySelector('main img[alt="Rahima Begum"]')).toBeNull()

      // Missing/corrupt IndexedDB record degrades gracefully to default initials without crashing
      storeTable?.delete('user-farmer-karim')
      avatarStorage.clearInMemoryCache()
      await authService.logout()
      await authService.login({
        phoneNumber: '+8801700000101',
        password: DEMO_LOGIN_HINT_PASSWORD,
      })

      await act(async () => {
        root?.unmount()
        root = createRoot(container)
      })
      await renderRoute('/profile')
      await waitForCondition(() => Boolean(container.querySelector('h1')?.textContent?.includes('Abdul Karim')))
      expect(container.querySelector('main img[alt="Abdul Karim"]')).toBeNull()
      expect(container.textContent).toContain('AK')
    } finally {
      idbMock.restore()
    }
  })

  it('rejects invalid file types, spoofed headers, empty files, and oversized files with clear validation errors', async () => {
    await authService.login({
      email: 'nusrat@leaflens.demo',
      password: DEMO_LOGIN_HINT_PASSWORD,
    })

    await renderRoute('/profile/settings')
    await waitForCondition(() =>
      Boolean(container.querySelector('[data-testid="avatar-settings-section"]')),
    )

    const section = container.querySelector(
      '[data-testid="avatar-settings-section"]',
    ) as HTMLElement
    const fileInput = section.querySelector('#avatar-file-input') as HTMLInputElement

    // 1. Unsupported MIME type (.txt)
    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    await act(async () => {
      selectFile(fileInput, textFile)
    })
    await waitForCondition(() =>
      Boolean(section.textContent?.includes('must be a JPEG, PNG, or WebP image')),
    )
    expect(section.querySelector('[data-testid="settings-avatar-preview"] img')).toBeNull()

    // 2. Spoofed MIME type with invalid magic bytes
    const spoofedPng = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])], 'fake.png', {
      type: 'image/png',
    })
    await act(async () => {
      selectFile(fileInput, spoofedPng)
    })
    await waitForCondition(() =>
      Boolean(section.textContent?.includes('not a valid JPEG, PNG, or WebP image file')),
    )

    // 3. Oversized (> 2 MB) file
    const oversizedFile = makePngFile('huge.png', MAX_AVATAR_SIZE_BYTES + 1024)
    await act(async () => {
      selectFile(fileInput, oversizedFile)
    })
    await waitForCondition(() =>
      Boolean(section.textContent?.includes('exceeds the 2 MB profile photo size limit')),
    )

    // 4. Empty 0-byte file
    const emptyFile = new File([], 'empty.png', { type: 'image/png' })
    await act(async () => {
      selectFile(fileInput, emptyFile)
    })
    await waitForCondition(() => Boolean(section.textContent?.includes('is empty')))

    // Service-level guard also rejects invalid/oversized files
    await expect(userService.uploadAvatar(oversizedFile)).rejects.toMatchObject({
      status: 422,
      code: 'INVALID_AVATAR_IMAGE',
    })
  })

  it('falls back gracefully in UserAvatar when avatarUrl is missing or fails to load', async () => {
    await act(async () => {
      root!.render(
        <div>
          <UserAvatar name="Abdul Karim" avatarUrl={null} />
          <UserAvatar name="Rahima Begum" avatarUrl="blob:broken-avatar-url" />
        </div>,
      )
    })

    expect(container.textContent).toContain('AK')
    const brokenImg = container.querySelector('img[alt="Rahima Begum"]') as HTMLImageElement
    expect(brokenImg).toBeTruthy()

    await act(async () => {
      brokenImg.dispatchEvent(new Event('error'))
    })

    expect(container.querySelector('img[alt="Rahima Begum"]')).toBeNull()
    expect(container.textContent).toContain('RB')
  })
})
