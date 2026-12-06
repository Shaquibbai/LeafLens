const AVATAR_DB_NAME = 'leaflens_media_db'
const AVATAR_DB_VERSION = 1
const AVATAR_STORE_NAME = 'user_avatars'

export interface StoredAvatarRecord {
  userId: string
  blob: Blob
  mimeType: string
  updatedAt: string
}

interface CachedAvatarUrlEntry {
  url: string
  isObjectUrl: boolean
  updatedAt: string
}

/**
 * In-memory fallback used ONLY when IndexedDB is unavailable (e.g., plain JSdom
 * tests without an IndexedDB polyfill). Never written to localStorage.
 */
const memoryAvatarStore = new Map<string, StoredAvatarRecord>()
const resolvedAvatarUrlCache = new Map<string, CachedAvatarUrlEntry>()

function hasIndexedDb(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.indexedDB !== 'undefined' &&
    window.indexedDB !== null &&
    typeof window.indexedDB.open === 'function'
  )
}

function revokeCachedUrl(entry: CachedAvatarUrlEntry | undefined): void {
  if (
    entry?.isObjectUrl &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    try {
      URL.revokeObjectURL(entry.url)
    } catch {
      // Ignore object URL revocation errors
    }
  }
}

async function blobToRenderableUrl(
  blob: Blob,
): Promise<{ url: string; isObjectUrl: boolean } | null> {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return {
      url: URL.createObjectURL(blob),
      isObjectUrl: true,
    }
  }

  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => {
        resolve(
          typeof reader.result === 'string' && reader.result
            ? { url: reader.result, isObjectUrl: false }
            : null,
        )
      }
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  }

  return null
}

function openAvatarDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const request = window.indexedDB.open(AVATAR_DB_NAME, AVATAR_DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(AVATAR_STORE_NAME)) {
          db.createObjectStore(AVATAR_STORE_NAME, { keyPath: 'userId' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () =>
        reject(request.error ?? new Error('Unable to open avatar storage.'))
    } catch (err) {
      reject(err)
    }
  })
}

function isValidStoredAvatarRecord(
  value: unknown,
  expectedUserId: string,
): value is StoredAvatarRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<StoredAvatarRecord>
  if (record.userId !== expectedUserId) return false
  if (typeof record.updatedAt !== 'string' || !record.updatedAt) return false
  if (typeof Blob !== 'undefined' && !(record.blob instanceof Blob)) return false
  if (!record.blob || typeof record.blob.size !== 'number' || record.blob.size <= 0) {
    return false
  }
  return true
}

async function readStoredAvatarRecord(
  userId: string,
): Promise<StoredAvatarRecord | null> {
  if (!userId) return null

  if (!hasIndexedDb()) {
    const record = memoryAvatarStore.get(userId)
    return isValidStoredAvatarRecord(record, userId) ? record : null
  }

  let db: IDBDatabase | null = null
  try {
    db = await openAvatarDatabase()
    return await new Promise<StoredAvatarRecord | null>((resolve) => {
      const tx = db!.transaction(AVATAR_STORE_NAME, 'readonly')
      const store = tx.objectStore(AVATAR_STORE_NAME)
      const req = store.get(userId)
      req.onsuccess = () => {
        resolve(isValidStoredAvatarRecord(req.result, userId) ? req.result : null)
      }
      req.onerror = () => resolve(null)
    })
  } catch {
    return null
  } finally {
    db?.close()
  }
}

async function writeStoredAvatarRecord(record: StoredAvatarRecord): Promise<void> {
  if (!hasIndexedDb()) {
    memoryAvatarStore.set(record.userId, record)
    return
  }

  let db: IDBDatabase | null = null
  try {
    db = await openAvatarDatabase()
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(AVATAR_STORE_NAME, 'readwrite')
      const store = tx.objectStore(AVATAR_STORE_NAME)
      const req = store.put(record)
      req.onsuccess = () => resolve()
      req.onerror = () =>
        reject(req.error ?? new Error('Unable to save profile photo to browser storage.'))
    })
  } finally {
    db?.close()
  }
}

async function removeStoredAvatarRecord(userId: string): Promise<void> {
  memoryAvatarStore.delete(userId)
  if (!hasIndexedDb()) return

  let db: IDBDatabase | null = null
  try {
    db = await openAvatarDatabase()
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(AVATAR_STORE_NAME, 'readwrite')
      const store = tx.objectStore(AVATAR_STORE_NAME)
      const req = store.delete(userId)
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
    })
  } catch {
    // Ignore storage cleanup errors when IndexedDB is restricted
  } finally {
    db?.close()
  }
}

export async function compactAvatarBlob(file: File): Promise<Blob> {
  if (
    file.size <= 150 * 1024 ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return file
  }

  const tempUrl = URL.createObjectURL(file)
  try {
    return await new Promise<Blob>((resolve) => {
      let settled = false
      const finish = (result: Blob) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
        resolve(result)
      }
      const timeoutId = setTimeout(() => finish(file), 500)

      const img = new Image()
      img.onload = () => {
        try {
          const maxDim = 512
          const scale = Math.min(
            1,
            maxDim / Math.max(img.width || 1, img.height || 1),
          )
          const width = Math.max(1, Math.round((img.width || maxDim) * scale))
          const height = Math.max(1, Math.round((img.height || maxDim) * scale))
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const ctx = canvas.getContext('2d')
          if (!ctx || typeof canvas.toBlob !== 'function') {
            finish(file)
            return
          }
          ctx.drawImage(img, 0, 0, width, height)
          const outputMime =
            file.type === 'image/png' || file.type === 'image/webp'
              ? file.type
              : 'image/jpeg'
          canvas.toBlob(
            (blob) => {
              finish(blob && blob.size > 0 && blob.size < file.size ? blob : file)
            },
            outputMime,
            0.85,
          )
        } catch {
          finish(file)
        }
      }
      img.onerror = () => finish(file)
      img.src = tempUrl
    })
  } finally {
    URL.revokeObjectURL(tempUrl)
  }
}

export const avatarStorage = {
  async saveUserAvatar(
    userId: string,
    blob: Blob,
    updatedAt = new Date().toISOString(),
  ): Promise<string | null> {
    const record: StoredAvatarRecord = {
      userId,
      blob,
      mimeType: blob.type || 'image/jpeg',
      updatedAt,
    }
    await writeStoredAvatarRecord(record)

    const previous = resolvedAvatarUrlCache.get(userId)
    revokeCachedUrl(previous)
    resolvedAvatarUrlCache.delete(userId)

    const renderable = await blobToRenderableUrl(blob)
    if (renderable) {
      resolvedAvatarUrlCache.set(userId, {
        ...renderable,
        updatedAt,
      })
      return renderable.url
    }
    return null
  },

  async hydrateAvatars(
    avatarUpdatedAtByUser: Record<string, string>,
    userIds?: Iterable<string>,
  ): Promise<void> {
    const targetIds = userIds
      ? Array.from(new Set(userIds))
      : Object.keys(avatarUpdatedAtByUser)

    for (const userId of targetIds) {
      const expectedUpdatedAt = avatarUpdatedAtByUser[userId]
      if (!expectedUpdatedAt) {
        const stale = resolvedAvatarUrlCache.get(userId)
        if (stale) {
          revokeCachedUrl(stale)
          resolvedAvatarUrlCache.delete(userId)
        }
        continue
      }

      const cached = resolvedAvatarUrlCache.get(userId)
      if (cached && cached.updatedAt === expectedUpdatedAt) {
        continue
      }

      const record = await readStoredAvatarRecord(userId)
      if (!record) {
        if (cached) {
          revokeCachedUrl(cached)
          resolvedAvatarUrlCache.delete(userId)
        }
        continue
      }

      const renderable = await blobToRenderableUrl(record.blob)
      if (!renderable) {
        if (cached) {
          revokeCachedUrl(cached)
          resolvedAvatarUrlCache.delete(userId)
        }
        continue
      }

      revokeCachedUrl(cached)
      resolvedAvatarUrlCache.set(userId, {
        ...renderable,
        updatedAt: expectedUpdatedAt,
      })
    }
  },

  getCachedAvatarUrl(
    userId: string,
    expectedUpdatedAt?: string,
  ): string | null {
    if (!expectedUpdatedAt) return null
    const cached = resolvedAvatarUrlCache.get(userId)
    if (!cached || cached.updatedAt !== expectedUpdatedAt) return null
    return cached.url
  },

  async deleteUserAvatar(userId: string): Promise<void> {
    const cached = resolvedAvatarUrlCache.get(userId)
    revokeCachedUrl(cached)
    resolvedAvatarUrlCache.delete(userId)
    await removeStoredAvatarRecord(userId)
  },

  /**
   * Clears ONLY the in-memory object URL cache to simulate a page reload
   * while preserving IndexedDB binary records.
   */
  clearInMemoryCache(): void {
    for (const entry of resolvedAvatarUrlCache.values()) {
      revokeCachedUrl(entry)
    }
    resolvedAvatarUrlCache.clear()
  },

  async resetAll(): Promise<void> {
    this.clearInMemoryCache()
    memoryAvatarStore.clear()
    if (!hasIndexedDb()) return

    let db: IDBDatabase | null = null
    try {
      db = await openAvatarDatabase()
      await new Promise<void>((resolve) => {
        const tx = db!.transaction(AVATAR_STORE_NAME, 'readwrite')
        const store = tx.objectStore(AVATAR_STORE_NAME)
        const req = store.clear()
        req.onsuccess = () => resolve()
        req.onerror = () => resolve()
      })
    } catch {
      // Ignore cleanup errors
    } finally {
      db?.close()
    }
  },
}
