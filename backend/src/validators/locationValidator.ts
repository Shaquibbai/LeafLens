import { z } from 'zod'

export const districtsQuerySchema = z.object({
  divisionId: z.string().trim().min(1, 'divisionId cannot be empty.').optional(),
})

export const upazilasQuerySchema = z.object({
  districtId: z.string().trim().min(1, 'districtId is required.'),
})

export const cityCorporationsQuerySchema = z.object({
  districtId: z.string().trim().min(1, 'districtId cannot be empty.').optional(),
})
