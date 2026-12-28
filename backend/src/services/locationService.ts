import { AppError } from '../errors/AppError'
import { locationRepository } from '../repositories'
import type { LocationRepository } from '../repositories/locationRepository'
import type { CityCorporation, District, Division, Upazila } from '../types/location'

export interface LocationService {
  getDivisions(): Promise<Division[]>
  getDistricts(divisionId?: string): Promise<District[]>
  getUpazilas(districtId: string): Promise<Upazila[]>
  getCityCorporations(districtId?: string): Promise<CityCorporation[]>
}

export function createLocationService(repository: LocationRepository): LocationService {
  return {
    async getDivisions(): Promise<Division[]> {
      return repository.getDivisions()
    },

    async getDistricts(divisionId?: string): Promise<District[]> {
      if (divisionId !== undefined) {
        const division = await repository.getDivisionById(divisionId)
        if (!division) {
          throw new AppError(404, 'DIVISION_NOT_FOUND', `Division '${divisionId}' not found.`)
        }
      }
      return repository.getDistricts(divisionId)
    },

    async getUpazilas(districtId: string): Promise<Upazila[]> {
      const district = await repository.getDistrictById(districtId)
      if (!district) {
        throw new AppError(404, 'DISTRICT_NOT_FOUND', `District '${districtId}' not found.`)
      }
      return repository.getUpazilas(districtId)
    },

    async getCityCorporations(districtId?: string): Promise<CityCorporation[]> {
      if (districtId !== undefined) {
        const district = await repository.getDistrictById(districtId)
        if (!district) {
          throw new AppError(404, 'DISTRICT_NOT_FOUND', `District '${districtId}' not found.`)
        }
      }
      return repository.getCityCorporations(districtId)
    },
  }
}

export const locationService: LocationService = createLocationService(locationRepository)
