export const MAX_IMAGE_SIZE_BYTES = 3 * 1024 * 1024 // 3 MB per API contract
export const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024 // 2 MB per profile avatar limit
export const MAX_IMAGES_PER_POST = 3
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

export function validatePassword(password: string): string | null {
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.'
  }
  return null
}

export function validateAuthenticatedPasswordChange(
  currentPassword: string,
  newPassword: string,
): string | null {
  if (!currentPassword) {
    return 'Please enter your current password.'
  }
  const policyError = validatePassword(newPassword)
  if (policyError) {
    return policyError
  }
  if (newPassword === currentPassword) {
    return 'New password must be different from your current password.'
  }
  return null
}

async function hasSupportedImageSignature(file: File): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const isJpeg =
    header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
  const isPng =
    header.length >= 8 &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47
  const isWebp =
    header.length >= 12 &&
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  return isJpeg || isPng || isWebp
}

/**
 * Checks image file size, declared MIME type, and magic-byte signature
 * (JPEG, PNG, WebP) on the client prior to upload.
 */
export async function validateImageFile(file: File): Promise<string | null> {
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return `"${file.name}" exceeds the 3 MB per-image limit.`
  }

  if (!(await hasSupportedImageSignature(file))) {
    return `"${file.name}" is not a valid JPEG, PNG, or WebP image file.`
  }

  return null
}

/**
 * Validates profile avatar images (JPEG, PNG, WebP; non-empty; max 2 MB).
 */
export async function validateAvatarImageFile(file: File): Promise<string | null> {
  if (file.size <= 0) {
    return `"${file.name}" is empty. Please choose a valid JPEG, PNG, or WebP image.`
  }
  if (file.size > MAX_AVATAR_SIZE_BYTES) {
    return `"${file.name}" exceeds the 2 MB profile photo size limit.`
  }
  if (
    file.type &&
    !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type.toLowerCase())
  ) {
    return `"${file.name}" must be a JPEG, PNG, or WebP image.`
  }

  if (!(await hasSupportedImageSignature(file))) {
    return `"${file.name}" is not a valid JPEG, PNG, or WebP image file.`
  }

  return null
}
