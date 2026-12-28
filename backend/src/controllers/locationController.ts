import type { Request, Response } from 'express'
import { locationService, type LocationService } from '../services/locationService'

export function createLocationController(service: LocationService) {
  return {
    async getDivisions(_req: Request, res: Response): Promise<void> {
      const divisions = await service.getDivisions()
      res.status(200).json(divisions)
    },

    async getDistricts(_req: Request, res: Response): Promise<void> {
      const { divisionId } = (res.locals.validatedQuery ?? {}) as { divisionId?: string }
      const districts = await service.getDistricts(divisionId)
      res.status(200).json(districts)
    },

    async getUpazilas(_req: Request, res: Response): Promise<void> {
      const { districtId } = res.locals.validatedQuery as { districtId: string }
      const upazilas = await service.getUpazilas(districtId)
      res.status(200).json(upazilas)
    },

    async getCityCorporations(_req: Request, res: Response): Promise<void> {
      const { districtId } = (res.locals.validatedQuery ?? {}) as { districtId?: string }
      const cityCorporations = await service.getCityCorporations(districtId)
      res.status(200).json(cityCorporations)
    },
  }
}

export const locationController = createLocationController(locationService)
