import type { CityCorporation, District, Division, Upazila } from '../types/location'

export interface LocationRepository {
  getDivisions(): Promise<Division[]>
  getDivisionById(divisionId: string): Promise<Division | null>
  getDistricts(divisionId?: string): Promise<District[]>
  getDistrictById(districtId: string): Promise<District | null>
  getUpazilas(districtId: string): Promise<Upazila[]>
  getCityCorporations(districtId?: string): Promise<CityCorporation[]>
}
