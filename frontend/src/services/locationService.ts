import {
  CITY_CORPORATIONS,
  DIVISIONS,
  getCityCorporationsByDistrict,
  getDistrictsByDivision,
  getUpazilasByDistrict,
  UPAZILAS,
} from '../constants/locations'
import type { CityCorporation, District, Division, Upazila } from '../types/common'
import { apiClient, IS_MOCK_API_ENABLED, normalizeApiError } from './apiClient'

export const locationService = {
  async getDivisions(): Promise<Division[]> {
    if (IS_MOCK_API_ENABLED) {
      return DIVISIONS
    }
    try {
      const { data } = await apiClient.get<Division[]>('/locations/divisions')
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getDistricts(divisionId?: string): Promise<District[]> {
    if (IS_MOCK_API_ENABLED) {
      return getDistrictsByDivision(divisionId)
    }
    try {
      const { data } = await apiClient.get<District[]>('/locations/districts', {
        params: divisionId ? { divisionId } : undefined,
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getUpazilas(districtId: string): Promise<Upazila[]> {
    if (IS_MOCK_API_ENABLED) {
      return getUpazilasByDistrict(districtId)
    }
    try {
      const { data } = await apiClient.get<Upazila[]>('/locations/upazilas', {
        params: { districtId },
      })
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  async getCityCorporations(districtId?: string): Promise<CityCorporation[]> {
    if (IS_MOCK_API_ENABLED) {
      return getCityCorporationsByDistrict(districtId)
    }
    try {
      const { data } = await apiClient.get<CityCorporation[]>(
        '/locations/city-corporations',
        { params: districtId ? { districtId } : undefined },
      )
      return data
    } catch (error) {
      throw normalizeApiError(error)
    }
  },

  getLocalDivisions(): Division[] {
    return DIVISIONS
  },

  getLocalDistricts(divisionId?: string): District[] {
    return getDistrictsByDivision(divisionId)
  },

  getLocalUpazilas(districtId?: string): Upazila[] {
    if (!districtId) return UPAZILAS
    return getUpazilasByDistrict(districtId)
  },

  getLocalCityCorporations(districtId?: string): CityCorporation[] {
    return districtId ? getCityCorporationsByDistrict(districtId) : CITY_CORPORATIONS
  },
}
