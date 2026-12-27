import { Router } from 'express'
import { locationController } from '../controllers/locationController'
import { validate } from '../middleware/validate'
import {
  cityCorporationsQuerySchema,
  districtsQuerySchema,
  upazilasQuerySchema,
} from '../validators/locationValidator'

export function createLocationRouter(controller = locationController): Router {
  const router = Router()

  router.get('/divisions', controller.getDivisions)
  router.get('/districts', validate({ query: districtsQuerySchema }), controller.getDistricts)
  router.get('/upazilas', validate({ query: upazilasQuerySchema }), controller.getUpazilas)
  router.get(
    '/city-corporations',
    validate({ query: cityCorporationsQuerySchema }),
    controller.getCityCorporations,
  )

  return router
}

export const locationRouter = createLocationRouter()
