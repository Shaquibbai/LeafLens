import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocationSelector } from '../../components/common/LocationSelector'
import { SEED_POSTS } from '../../mocks/seedPosts'
import { SEED_CONSULTANT_APPLICATIONS, SEED_USERS } from '../../mocks/seedUsers'
import { locationService } from '../../services/locationService'
import {
  CITY_CORPORATIONS,
  DISTRICTS,
  DIVISIONS,
  getDistrictById,
  getDistrictsByDivision,
  getDivisionById,
  getUpazilaById,
  getUpazilasByDistrict,
  UPAZILAS,
} from '../locations'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const EXPECTED_DIVISION_COUNTS: Record<string, { districts: number; upazilas: number }> = {
  BD10: { districts: 6, upazilas: 42 }, // Barishal
  BD20: { districts: 11, upazilas: 104 }, // Chattogram
  BD30: { districts: 13, upazilas: 89 }, // Dhaka
  BD40: { districts: 10, upazilas: 59 }, // Khulna
  BD45: { districts: 4, upazilas: 35 }, // Mymensingh
  BD50: { districts: 8, upazilas: 67 }, // Rajshahi
  BD55: { districts: 8, upazilas: 58 }, // Rangpur
  BD60: { districts: 4, upazilas: 41 }, // Sylhet
}

describe('Bangladesh canonical administrative location dataset (BBS/OCHA COD-AB)', () => {
  it('contains exact source totals: 8 divisions, 64 districts, 495 upazilas, and 12 separate city corporations', () => {
    expect(DIVISIONS).toHaveLength(8)
    expect(DISTRICTS).toHaveLength(64)
    expect(UPAZILAS).toHaveLength(495)
    expect(CITY_CORPORATIONS).toHaveLength(12)
  })

  it('uses unique canonical BBS/OCHA P-codes with leading zeroes preserved and bilingual labels', () => {
    const allIds = [
      ...DIVISIONS.map((d) => d.id),
      ...DISTRICTS.map((d) => d.id),
      ...UPAZILAS.map((u) => u.id),
      ...CITY_CORPORATIONS.map((c) => c.id),
    ]
    expect(new Set(allIds).size).toBe(allIds.length)

    for (const div of DIVISIONS) {
      expect(div.id).toBe(div.code)
      expect(div.id).toMatch(/^BD\d{2}$/)
      expect(div.name.trim().length).toBeGreaterThan(0)
      expect(div.nameBn.trim().length).toBeGreaterThan(0)
    }

    for (const dist of DISTRICTS) {
      expect(dist.id).toBe(dist.code)
      expect(dist.id).toMatch(/^BD\d{4}$/)
      expect(dist.id.startsWith(dist.divisionId)).toBe(true)
      expect(dist.name.trim().length).toBeGreaterThan(0)
      expect(dist.nameBn.trim().length).toBeGreaterThan(0)
    }

    for (const upz of UPAZILAS) {
      expect(upz.id).toBe(upz.code)
      expect(upz.id).toMatch(/^BD\d{8}$/)
      expect(upz.id.startsWith(upz.districtId)).toBe(true)
      expect(upz.name.trim().length).toBeGreaterThan(0)
      expect(upz.nameBn.trim().length).toBeGreaterThan(0)
    }

    // Leading zero preservation check (e.g. Barguna BD1004, Birampur BD55270010, Shibganj BD50100094)
    expect(getDistrictById('BD1004')?.name).toBe('Barguna')
    expect(getUpazilaById('BD55270010')?.name).toBe('Birampur')
    expect(getUpazilaById('BD50100094')?.name).toBe('Shibganj')
  })

  it('links every district to a division and every upazila to its valid parent district and division', () => {
    for (const district of DISTRICTS) {
      const parentDiv = getDivisionById(district.divisionId)
      expect(parentDiv).toBeDefined()
    }

    for (const upazila of UPAZILAS) {
      const parentDistrict = getDistrictById(upazila.districtId)
      expect(parentDistrict).toBeDefined()
      expect(upazila.divisionId).toBe(parentDistrict?.divisionId)
    }
  })

  it('matches COD-AB per-division district and upazila counts and gives every district complete real upazilas', () => {
    for (const [divisionId, expected] of Object.entries(EXPECTED_DIVISION_COUNTS)) {
      const divDistricts = getDistrictsByDivision(divisionId)
      expect(divDistricts).toHaveLength(expected.districts)

      const divUpazilas = UPAZILAS.filter((u) => u.divisionId === divisionId)
      expect(divUpazilas).toHaveLength(expected.upazilas)
    }

    // Every single one of the 64 districts has real upazilas from COD-AB without synthetic placeholders
    for (const district of DISTRICTS) {
      const list = getUpazilasByDistrict(district.id)
      expect(list.length).toBeGreaterThanOrEqual(2)
      // Verify no legacy synthetic fallback code format (`<districtCode>01` 6-digit string)
      for (const upz of list) {
        expect(upz.code).not.toBe(`${district.code}01`)
      }
    }

    // Spot check districts that previously only had a synthetic Sadar fallback
    expect(getUpazilasByDistrict('BD6090')).toHaveLength(12) // Sunamganj
    expect(getUpazilasByDistrict('BD2046')).toHaveLength(9) // Khagrachhari
    expect(getUpazilasByDistrict('BD1078')).toHaveLength(8) // Patuakhali
    expect(getUpazilasByDistrict('BD1009')).toHaveLength(7) // Bhola
    expect(getUpazilasByDistrict('BD3048')).toHaveLength(13) // Kishoreganj
  })

  it('excludes all 12 City Corporations from UPAZILAS while keeping them separately identifiable', () => {
    const cityCorpIds = new Set(CITY_CORPORATIONS.map((c) => c.id))
    expect(UPAZILAS.some((u) => cityCorpIds.has(u.id))).toBe(false)
    expect(UPAZILAS.some((u) => /city\s*corporation/i.test(u.name))).toBe(false)
    expect(CITY_CORPORATIONS.every((c) => /city\s*corporation/i.test(c.name))).toBe(true)
    expect(cityCorpIds.has('BD30262500')).toBe(true) // Dhaka North City Corporation
    expect(cityCorpIds.has('BD30262000')).toBe(true) // Dhaka South City Corporation
  })

  it('validates that all seeded users, consultant applications, and posts use canonical P-codes', () => {
    for (const user of SEED_USERS) {
      if (user.districtId) {
        const dist = getDistrictById(user.districtId)
        expect(dist).toBeDefined()
        expect(user.districtName).toBe(dist?.name)
      }
      if (user.serviceDistrictId) {
        const sDist = getDistrictById(user.serviceDistrictId)
        expect(sDist).toBeDefined()
        expect(user.serviceDistrictName).toBe(sDist?.name)
      }
    }

    for (const app of SEED_CONSULTANT_APPLICATIONS) {
      const dist = getDistrictById(app.districtId)
      expect(dist).toBeDefined()
      expect(app.districtName).toBe(dist?.name)
    }

    for (const post of SEED_POSTS) {
      const div = getDivisionById(post.location.divisionId)
      const dist = getDistrictById(post.location.districtId)
      const upz = getUpazilaById(post.location.upazilaId)
      expect(div).toBeDefined()
      expect(dist).toBeDefined()
      expect(upz).toBeDefined()
      expect(dist?.divisionId).toBe(div?.id)
      expect(upz?.districtId).toBe(dist?.id)
    }
  })

  it('serves complete divisions, districts, and upazilas via locationService', async () => {
    const divs = await locationService.getDivisions()
    const dists = await locationService.getDistricts()
    const sylhetDists = await locationService.getDistricts('BD60')
    const boguraUpazilas = await locationService.getUpazilas('BD5010')
    const ccs = await locationService.getCityCorporations('BD3026')

    expect(divs).toHaveLength(8)
    expect(dists).toHaveLength(64)
    expect(sylhetDists).toHaveLength(4)
    expect(boguraUpazilas).toHaveLength(12)
    expect(ccs).toHaveLength(2) // Dhaka North & Dhaka South City Corporations
  })
})

describe('LocationSelector cascading behavior', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount()
      })
      root = null
    }
    container?.remove()
  })

  it('filters districts by division, loads upazilas per district, and clears upazila when district changes', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)

    const onDistrictChange = vi.fn()
    const onUpazilaChange = vi.fn()
    const onDivisionChange = vi.fn()

    const renderSelector = async (props: {
      divisionId?: string
      districtId: string
      upazilaId: string
    }) => {
      await act(async () => {
        if (!root) root = createRoot(container)
        root.render(
          <LocationSelector
            divisionId={props.divisionId}
            districtId={props.districtId}
            upazilaId={props.upazilaId}
            onDivisionChange={onDivisionChange}
            onDistrictChange={onDistrictChange}
            onUpazilaChange={onUpazilaChange}
            idPrefix="test-loc"
          />,
        )
      })
    }

    await renderSelector({ divisionId: '', districtId: 'BD5010', upazilaId: 'BD50100094' })

    const divSelect = container.querySelector('#test-loc-division') as HTMLSelectElement
    const distSelect = container.querySelector('#test-loc-district') as HTMLSelectElement
    const upzSelect = container.querySelector('#test-loc-upazila') as HTMLSelectElement

    expect(divSelect.options.length).toBe(9) // All divisions + 8
    expect(distSelect.options.length).toBe(65) // Choose district + 64
    expect(upzSelect.options.length).toBe(13) // Choose upazila + 12 Bogura upazilas

    // Changing district must immediately clear upazila
    await act(async () => {
      distSelect.value = 'BD6090' // Sunamganj
      distSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onDistrictChange).toHaveBeenCalledWith('BD6090')
    expect(onUpazilaChange).toHaveBeenCalledWith('')

    await renderSelector({ divisionId: '', districtId: 'BD6090', upazilaId: '' })
    expect(
      (container.querySelector('#test-loc-upazila') as HTMLSelectElement).options.length,
    ).toBe(13) // Choose upazila + 12 Sunamganj upazilas

    // Choosing a division that excludes Sunamganj (e.g. Barishal BD10) clears district and upazila
    await act(async () => {
      divSelect.value = 'BD10'
      divSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onDivisionChange).toHaveBeenCalledWith('BD10')
    expect(onDistrictChange).toHaveBeenCalledWith('')
    expect(onUpazilaChange).toHaveBeenCalledWith('')

    await renderSelector({ divisionId: 'BD10', districtId: '', upazilaId: '' })
    expect(
      (container.querySelector('#test-loc-district') as HTMLSelectElement).options.length,
    ).toBe(7) // Choose district + 6 Barishal districts
  })
})
