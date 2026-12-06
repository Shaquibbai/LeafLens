import type { CityCorporation, District, Division, Upazila } from '../types/common'
import {
  BANGLADESH_CITY_CORPORATIONS,
  BANGLADESH_DISTRICTS,
  BANGLADESH_DIVISIONS,
  BANGLADESH_UPAZILAS,
} from './bangladeshLocationsData'

/**
 * Complete Bangladesh administrative hierarchy bundled locally from
 * BBS / UN OCHA COD-AB (bgd_admin_boundaries.xlsx, v03), cross-checked with
 * open-admin-data/bangladesh-administrative-divisions for Bengali labels:
 *   - 8 divisions (Admin 1)
 *   - 64 districts (Admin 2)
 *   - 495 upazilas (Admin 3, excluding the 12 City Corporations)
 *
 * Canonical identifiers preserve exact BBS/OCHA P-codes (e.g. BD50, BD5010, BD50100094).
 */
export const DIVISIONS: Division[] = BANGLADESH_DIVISIONS
export const DISTRICTS: District[] = BANGLADESH_DISTRICTS
export const UPAZILAS: Upazila[] = BANGLADESH_UPAZILAS
export const CITY_CORPORATIONS: CityCorporation[] = BANGLADESH_CITY_CORPORATIONS

const divisionMap = new Map(DIVISIONS.map((d) => [d.id, d]))
const districtMap = new Map(DISTRICTS.map((d) => [d.id, d]))
const upazilaMap = new Map(UPAZILAS.map((u) => [u.id, u]))
const cityCorpMap = new Map(CITY_CORPORATIONS.map((c) => [c.id, c]))

export function getDivisionById(divisionId: string): Division | undefined {
  return divisionMap.get(divisionId)
}

export function getDistrictById(districtId: string): District | undefined {
  return districtMap.get(districtId)
}

export function getDistrictsByDivision(divisionId?: string): District[] {
  if (!divisionId) return DISTRICTS
  return DISTRICTS.filter((d) => d.divisionId === divisionId)
}

export function getUpazilasByDistrict(districtId?: string): Upazila[] {
  if (!districtId) return []
  return UPAZILAS.filter((u) => u.districtId === districtId)
}

export function getUpazilaById(upazilaId: string): Upazila | undefined {
  return upazilaMap.get(upazilaId)
}

export function getCityCorporationsByDistrict(districtId?: string): CityCorporation[] {
  if (!districtId) return CITY_CORPORATIONS
  return CITY_CORPORATIONS.filter((c) => c.districtId === districtId)
}

export function getCityCorporationById(cityCorporationId: string): CityCorporation | undefined {
  return cityCorpMap.get(cityCorporationId)
}
