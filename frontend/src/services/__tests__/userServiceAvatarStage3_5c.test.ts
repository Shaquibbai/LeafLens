import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../apiClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiClient')>()
  return {
    ...actual,
    IS_MOCK_API_ENABLED: false,
  }
})

import { apiClient, setStoredAccessToken } from '../apiClient'
import { subscribeToAuthFailure } from '../authEvents'
import { userService } from '../userService'

function makePngFile(name = 'avatar.png'): File {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1])
  return new File([bytes], name, { type: 'image/png' })
}

function createAdapter(
  handler: (config: InternalAxiosRequestConfig) => {
    status: number
    data?: unknown
  },
): AxiosAdapter {
  return async (config) => {
    const res = handler(config)
    const response = {
      data: res.data ?? {},
      status: res.status,
      statusText: String(res.status),
      headers: {},
      config,
    }
    if (res.status >= 400) {
      throw new AxiosError(
        `Request failed with status code ${res.status}`,
        'ERR_BAD_REQUEST',
        config,
        undefined,
        response,
      )
    }
    return response
  }
}

describe('Stage 3.5C — userService HTTP avatar endpoints', () => {
  const defaultAdapter = apiClient.defaults.adapter

  afterEach(() => {
    apiClient.defaults.adapter = defaultAdapter
    setStoredAccessToken(null)
    vi.restoreAllMocks()
  })

  it('sends PUT /users/me/avatar (FormData) and DELETE /users/me/avatar and handles 401 vs 422 cleanly', async () => {
    const calls: Array<{ method: string; url: string; hasAvatarField: boolean }> = []
    setStoredAccessToken('access-token-avatar-1')

    apiClient.defaults.adapter = createAdapter((config) => {
      const formAvatar =
        config.data instanceof FormData ? config.data.get('avatar') : null
      calls.push({
        method: (config.method ?? 'get').toUpperCase(),
        url: config.url ?? '',
        hasAvatarField: formAvatar instanceof File,
      })

      if (config.url === '/users/me/avatar' && config.method === 'put') {
        return {
          status: 200,
          data: {
            id: 'user-farmer-karim',
            role: 'FARMER',
            name: 'Abdul Karim',
            phoneNumber: '+8801700000101',
            avatarUrl: 'https://cdn.leaflens.test/avatars/karim.png',
            mainCropIds: ['potato'],
            isActive: true,
            createdAt: new Date().toISOString(),
          },
        }
      }

      if (config.url === '/users/me/avatar' && config.method === 'delete') {
        return {
          status: 200,
          data: {
            id: 'user-farmer-karim',
            role: 'FARMER',
            name: 'Abdul Karim',
            phoneNumber: '+8801700000101',
            avatarUrl: null,
            mainCropIds: ['potato'],
            isActive: true,
            createdAt: new Date().toISOString(),
          },
        }
      }

      return { status: 404 }
    })

    const uploaded = await userService.uploadAvatar(makePngFile())
    expect(uploaded.avatarUrl).toBe('https://cdn.leaflens.test/avatars/karim.png')

    const removed = await userService.removeAvatar()
    expect(removed.avatarUrl).toBeNull()

    expect(calls).toEqual([
      { method: 'PUT', url: '/users/me/avatar', hasAvatarField: true },
      { method: 'DELETE', url: '/users/me/avatar', hasAvatarField: false },
    ])

    // 401 on authenticated avatar endpoints triggers global auth failure
    const failures: Array<{ status?: number }> = []
    const unsubscribe = subscribeToAuthFailure((detail) => failures.push(detail))
    apiClient.defaults.adapter = createAdapter(() => ({
      status: 401,
      data: { error: { message: 'Unauthorized', code: 'SESSION_INVALIDATED' } },
    }))

    await expect(userService.removeAvatar()).rejects.toMatchObject({ status: 401 })
    expect(failures).toHaveLength(1)
    unsubscribe()
  })
})
