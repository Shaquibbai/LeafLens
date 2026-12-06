import { useEffect, useState } from 'react'
import { locationService } from '../../services/locationService'
import type { District, Division, Upazila } from '../../types/common'
import { Label } from '../ui/label'
import { Select } from '../ui/select'

interface LocationSelectorProps {
  districtId: string
  onDistrictChange: (districtId: string) => void
  upazilaId?: string
  onUpazilaChange?: (upazilaId: string) => void
  divisionId?: string
  onDivisionChange?: (divisionId: string) => void
  showDivision?: boolean
  showUpazila?: boolean
  divisionLabel?: string
  districtLabel?: string
  upazilaLabel?: string
  divisionRequired?: boolean
  districtRequired?: boolean
  upazilaRequired?: boolean
  idPrefix?: string
}

export function LocationSelector({
  districtId,
  onDistrictChange,
  upazilaId = '',
  onUpazilaChange,
  divisionId,
  onDivisionChange,
  showDivision = true,
  showUpazila = true,
  divisionLabel = 'Division (optional)',
  districtLabel = 'District',
  upazilaLabel = 'Upazila',
  divisionRequired = false,
  districtRequired = false,
  upazilaRequired = false,
  idPrefix = 'location',
}: LocationSelectorProps) {
  const [divisions, setDivisions] = useState<Division[]>(() =>
    locationService.getLocalDivisions(),
  )
  const [districts, setDistricts] = useState<District[]>(() =>
    locationService.getLocalDistricts(),
  )
  const [internalDivisionId, setInternalDivisionId] = useState('')
  const [upazilaState, setUpazilaState] = useState<{
    districtId: string
    items: Upazila[]
  }>({ districtId: '', items: [] })

  const effectiveDivisionId = divisionId !== undefined ? divisionId : internalDivisionId

  useEffect(() => {
    if (!showDivision) return
    let cancelled = false
    locationService
      .getDivisions()
      .then((list) => {
        if (!cancelled && list.length > 0) {
          setDivisions(list)
        }
      })
      .catch(() => {
        // Keep bundled reference divisions if API call fails
      })
    return () => {
      cancelled = true
    }
  }, [showDivision])

  useEffect(() => {
    let cancelled = false
    locationService
      .getDistricts(effectiveDivisionId || undefined)
      .then((list) => {
        if (!cancelled && list.length > 0) {
          setDistricts(list)
        }
      })
      .catch(() => {
        // Keep local district reference list if API call is unavailable
      })
    return () => {
      cancelled = true
    }
  }, [effectiveDivisionId])

  useEffect(() => {
    if (!showUpazila || !districtId) {
      return
    }
    let cancelled = false
    locationService
      .getUpazilas(districtId)
      .then((list) => {
        if (!cancelled) {
          setUpazilaState({ districtId, items: list })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUpazilaState({ districtId, items: [] })
        }
      })
    return () => {
      cancelled = true
    }
  }, [showUpazila, districtId])

  const visibleDistricts = effectiveDivisionId
    ? districts.filter((d) => d.divisionId === effectiveDivisionId)
    : divisionRequired
      ? []
      : districts
  const loadingUpazilas = Boolean(districtId) && upazilaState.districtId !== districtId
  const visibleUpazilas =
    districtId && upazilaState.districtId === districtId ? upazilaState.items : []

  function handleDivisionSelect(nextDivisionId: string) {
    if (divisionId === undefined) {
      setInternalDivisionId(nextDivisionId)
    }
    onDivisionChange?.(nextDivisionId)

    if (divisionRequired) {
      onDistrictChange('')
      onUpazilaChange?.('')
      return
    }

    if (nextDivisionId) {
      const currentDistrict =
        districts.find((d) => d.id === districtId) ??
        locationService.getLocalDistricts().find((d) => d.id === districtId)
      if (currentDistrict && currentDistrict.divisionId !== nextDivisionId) {
        onDistrictChange('')
        onUpazilaChange?.('')
      }
    }
  }

  function handleDistrictSelect(nextDistrictId: string) {
    onDistrictChange(nextDistrictId)
    onUpazilaChange?.('')
  }

  const columnCount = (showDivision ? 1 : 0) + 1 + (showUpazila ? 1 : 0)
  const gridClass =
    columnCount === 3
      ? 'grid gap-4 sm:grid-cols-3'
      : columnCount === 2
        ? 'grid gap-4 sm:grid-cols-2'
        : 'space-y-4'

  return (
    <div className={gridClass}>
      {showDivision && (
        <div>
          <Label htmlFor={`${idPrefix}-division`}>{divisionLabel}</Label>
          <Select
            id={`${idPrefix}-division`}
            value={effectiveDivisionId}
            onChange={(e) => handleDivisionSelect(e.target.value)}
            required={divisionRequired}
          >
            <option value="">
              {divisionRequired ? 'Choose division' : 'All divisions (64 districts)'}
            </option>
            {divisions.map((division) => (
              <option key={division.id} value={division.id}>
                {division.name}
              </option>
            ))}
          </Select>
        </div>
      )}

      <div>
        <Label htmlFor={`${idPrefix}-district`}>{districtLabel}</Label>
        <Select
          id={`${idPrefix}-district`}
          value={districtId}
          onChange={(e) => handleDistrictSelect(e.target.value)}
          disabled={divisionRequired && !effectiveDivisionId}
          required={districtRequired}
        >
          <option value="">
            {divisionRequired && !effectiveDivisionId
              ? 'Choose division first'
              : 'Choose district'}
          </option>
          {visibleDistricts.map((district) => (
            <option key={district.id} value={district.id}>
              {district.name}
            </option>
          ))}
        </Select>
      </div>

      {showUpazila && (
        <div>
          <Label htmlFor={`${idPrefix}-upazila`}>{upazilaLabel}</Label>
          <Select
            id={`${idPrefix}-upazila`}
            value={upazilaId}
            onChange={(e) => onUpazilaChange?.(e.target.value)}
            disabled={!districtId || loadingUpazilas}
            required={upazilaRequired}
          >
            <option value="">
              {!districtId
                ? 'Choose district first'
                : loadingUpazilas
                  ? 'Loading upazilas...'
                  : 'Choose upazila'}
            </option>
            {visibleUpazilas.map((upazila) => (
              <option key={upazila.id} value={upazila.id}>
                {upazila.name}
              </option>
            ))}
          </Select>
        </div>
      )}
    </div>
  )
}
