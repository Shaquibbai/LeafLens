export interface Division {
  id: string
  name: string
  nameBn: string
  code: string
}

export interface District {
  id: string
  divisionId: string
  name: string
  nameBn: string
  code: string
}

export interface Upazila {
  id: string
  districtId: string
  divisionId: string
  name: string
  nameBn: string
  code: string
}

export interface CityCorporation {
  id: string
  districtId: string
  divisionId: string
  name: string
  code: string
}

export interface Crop {
  id: string
  name: string
  scientificName?: string
  isActive: boolean
}

export interface Disease {
  id: string
  cropId: string
  name: string
  description?: string
  isActive: boolean
}

export interface ApiErrorDetail {
  field?: string
  message: string
}

export interface ApiErrorResponse {
  error: {
    code: string
    message: string
    details?: ApiErrorDetail[]
  }
}

export interface PaginatedResponse<T> {
  items: T[]
  page: number
  limit: number
  total: number
  hasMore: boolean
}
