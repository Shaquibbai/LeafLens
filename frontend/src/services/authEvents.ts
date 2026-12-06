export interface AuthFailureDetail {
  status: 401
  code?: string
  url?: string
}

type AuthFailureListener = (detail: AuthFailureDetail) => void

const authFailureListeners = new Set<AuthFailureListener>()

export function subscribeToAuthFailure(listener: AuthFailureListener): () => void {
  authFailureListeners.add(listener)
  return () => {
    authFailureListeners.delete(listener)
  }
}

export function emitAuthFailure(detail: AuthFailureDetail): void {
  for (const listener of Array.from(authFailureListeners)) {
    listener(detail)
  }
}

export function getAuthFailureListenerCount(): number {
  return authFailureListeners.size
}
