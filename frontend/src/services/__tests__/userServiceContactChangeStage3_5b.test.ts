import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../apiClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiClient')>()
  return {
    ...actual,
    IS_MOCK_API_ENABLED: false,
  }
})

import {
  apiClient,
  getStoredAccessToken,
  setStoredAccessToken,
} from '../apiClient'
import { subscribeToAuthFailure } from '../authEvents'
import { userService } from '../userService'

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

describe('Stage 3.5B — userService HTTP contact-change endpoints & 401/400 handling', () => {
  const defaultAdapter = apiClient.defaults.adapter

  afterEach(() => {
    apiClient.defaults.adapter = defaultAdapter
    setStoredAccessToken(null)
    vi.restoreAllMocks()
  })

  it('calls the expected authenticated endpoints and adopts rotated access tokens', async () => {
    const requests: Array<{ method: string; url: string; data: unknown }> = []
    setStoredAccessToken('access-token-v1')

    apiClient.defaults.adapter = createAdapter((config) => {
      requests.push({
        method: (config.method ?? 'get').toUpperCase(),
        url: config.url ?? '',
        data:
          typeof config.data === 'string'
            ? JSON.parse(config.data)
            : config.data,
      })

      if (config.url === '/users/me/phone/verification-request') {
        return {
          status: 200,
          data: {
            message: 'OTP sent.',
            phoneNumber: '+8801711000999',
            purpose: 'PHONE_CHANGE',
            expiresAt: new Date(Date.now() + 300000).toISOString(),
            resendAvailableAt: new Date(Date.now() + 60000).toISOString(),
          },
        }
      }
      if (config.url === '/users/me/phone/verification-verify') {
        return {
          status: 200,
          data: {
            message: 'Verified.',
            phoneNumber: '+8801711000999',
            purpose: 'PHONE_CHANGE',
            verificationToken: 'pvtok.signed',
            expiresAt: new Date(Date.now() + 600000).toISOString(),
          },
        }
      }
      if (config.url === '/users/me/phone') {
        return {
          status: 200,
          data: {
            user: {
              id: 'user-farmer-karim',
              role: 'FARMER',
              name: 'Karim Ahmed',
              email: 'karim@leaflens.demo',
              phoneNumber: '+8801711000999',
              status: 'ACTIVE',
              createdAt: new Date().toISOString(),
            },
            accessToken: 'access-token-v2',
            message: 'Phone updated.',
          },
        }
      }
      if (config.url === '/users/me/email/change-request') {
        return {
          status: 200,
          data: { message: 'Email verification prepared.' },
        }
      }
      if (config.url === '/users/me/email/confirm') {
        return {
          status: 200,
          data: {
            user: {
              id: 'user-farmer-karim',
              role: 'FARMER',
              name: 'Karim Ahmed',
              email: 'karim.http@example.com',
              phoneNumber: '+8801711000999',
              status: 'ACTIVE',
              createdAt: new Date().toISOString(),
            },
            accessToken: 'access-token-v3',
            message: 'Email updated.',
          },
        }
      }
      return { status: 404, data: { message: 'Not found' } }
    })

    await userService.requestPhoneChangeVerification('01711000999')
    await userService.verifyPhoneChangeOtp({
      newPhoneNumber: '01711000999',
      code: '123456',
    })
    const phoneRes = await userService.confirmPhoneChange({
      newPhoneNumber: '01711000999',
      verificationToken: 'pvtok.signed',
    })
    expect(phoneRes.accessToken).toBe('access-token-v2')
    expect(getStoredAccessToken()).toBe('access-token-v2')

    await userService.requestEmailChange({
      newEmail: 'karim.http@example.com',
    })
    const emailRes = await userService.confirmEmailChange({
      token: 'evtok.signed',
    })
    expect(emailRes.accessToken).toBe('access-token-v3')
    expect(getStoredAccessToken()).toBe('access-token-v3')

    expect(requests).toEqual([
      {
        method: 'POST',
        url: '/users/me/phone/verification-request',
        data: { newPhoneNumber: '+8801711000999' },
      },
      {
        method: 'POST',
        url: '/users/me/phone/verification-verify',
        data: { newPhoneNumber: '+8801711000999', code: '123456' },
      },
      {
        method: 'PATCH',
        url: '/users/me/phone',
        data: {
          newPhoneNumber: '+8801711000999',
          verificationToken: 'pvtok.signed',
        },
      },
      {
        method: 'POST',
        url: '/users/me/email/change-request',
        data: { newEmail: 'karim.http@example.com' },
      },
      {
        method: 'PATCH',
        url: '/users/me/email/confirm',
        data: { token: 'evtok.signed' },
      },
    ])
  })

  it('triggers global 401 failure on authenticated HTTP 401 but not on 400/422 validation errors', async () => {
    const failures: Array<{ status?: number; url?: string }> = []
    const unsubscribe = subscribeToAuthFailure((detail) => {
      failures.push(detail)
    })

    setStoredAccessToken('access-token-valid')

    apiClient.defaults.adapter = createAdapter((config) => {
      if (config.url === '/users/me/phone/verification-verify') {
        return {
          status: 400,
          data: { error: { message: 'Invalid OTP', code: 'INVALID_OTP' } },
        }
      }
      if (config.url === '/users/me/email/confirm') {
        return {
          status: 422,
          data: {
            error: {
              message: 'Invalid token',
              code: 'INVALID_EMAIL_VERIFICATION_TOKEN',
            },
          },
        }
      }
      return {
        status: 401,
        data: { error: { message: 'Unauthorized', code: 'SESSION_INVALIDATED' } },
      }
    })

    await expect(
      userService.verifyPhoneChangeOtp({
        newPhoneNumber: '01711000999',
        code: '000000',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_OTP' })
    expect(failures).toHaveLength(0)

    await expect(
      userService.confirmEmailChange({ token: 'bad-token' }),
    ).rejects.toMatchObject({ status: 422 })
    expect(failures).toHaveLength(0)

    await expect(
      userService.confirmPhoneChange({
        newPhoneNumber: '01711000999',
        verificationToken: 'pvtok.signed',
      }),
    ).rejects.toMatchObject({ status: 401 })
    expect(failures).toHaveLength(1)
    expect(failures[0]).toMatchObject({
      status: 401,
      url: '/users/me/phone',
    })

    unsubscribe()
  })
})
