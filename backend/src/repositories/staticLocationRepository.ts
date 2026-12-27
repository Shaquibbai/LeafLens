import type { CityCorporation, District, Division, LocationDataset, Upazila } from '../types/location'
import type { LocationRepository } from './locationRepository'

const EMPTY_LOCATION_DATASET: LocationDataset = {
  divisions: [],
  districts: [],
  upazilas: [],
  cityCorporations: [],
}

/**
 * Temporary in-memory repository backed by a static LocationDataset.
 * Defaults to empty collections until the canonical Bangladesh administrative
 * JSON dataset is supplied by the database teammate.
 */
export class StaticLocationRepository implements LocationRepository {
  private readonly dataset: LocationDataset

  constructor(dataset: LocationDataset = EMPTY_LOCATION_DATASET) {
    this.dataset = dataset
  }

  async getDivisions(): Promise<Division[]> {
    return [...this.dataset.divisions]
  }

  async getDivisionById(divisionId: string): Promise<Division | null> {
    return this.dataset.divisions.find((division) => division.id === divisionId) ?? null
  }

  async getDistricts(divisionId?: string): Promise<District[]> {
    if (!divisionId) {
      return [...this.dataset.districts]
    }
    return this.dataset.districts.filter((district) => district.divisionId === divisionId)
  }

  async getDistrictById(districtId: string): Promise<District | null> {
    return this.dataset.districts.find((district) => district.id === districtId) ?? null
  }

  async getUpazilas(districtId: string): Promise<Upazila[]> {
    return this.dataset.upazilas.filter((upazila) => upazila.districtId === districtId)
  }

  async getCityCorporations(districtId?: string): Promise<CityCorporation[]> {
    if (!districtId) {
      return [...this.dataset.cityCorporations]
    }
    return this.dataset.cityCorporations.filter(
      (cityCorporation) => cityCorporation.districtId === districtId,
    )
  }
}
