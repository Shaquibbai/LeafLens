import type { LocationRepository } from './locationRepository'
import { StaticLocationRepository } from './staticLocationRepository'

/**
 * Central repository registry/factory.
 * To switch to PrismaLocationRepository later, replace the instantiation here
 * without modifying services, controllers, or routes.
 */
export function createLocationRepository(): LocationRepository {
  return new StaticLocationRepository()
}

export const locationRepository: LocationRepository = createLocationRepository()
