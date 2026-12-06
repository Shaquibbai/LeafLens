import type { PostStatus } from './post'

export type GeographicLevel = 'division' | 'district' | 'upazila'

export type MapTimePeriod = '7d' | '28d' | '90d' | 'all'

export interface MapFilters {
  cropId?: string
  diseaseId?: string
  status?: PostStatus | 'UNCONFIRMED'
  timePeriod: MapTimePeriod
  divisionId?: string
  districtId?: string
  upazilaId?: string
}

export interface MapWeeklyPoint {
  label: string
  confirmedCount: number
  unconfirmedCount: number
  totalCount: number
}

export interface MapDiseaseCount {
  diseaseId: string
  diseaseName: string
  cropName: string
  count: number
}

export interface MapRegionStat {
  regionId: string
  regionName: string
  level: GeographicLevel
  parentId?: string
  totalReports: number
  confirmedReports: number
  unconfirmedReports: number
}

export interface MapStatisticsResponse {
  regionName: string
  totalReports: number
  confirmedReports: number
  unconfirmedReports: number
  weeklyTrend: MapWeeklyPoint[]
  topDiseases: MapDiseaseCount[]
  recentPostId?: string | null
}
