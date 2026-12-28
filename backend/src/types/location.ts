export interface Division {
  id: string
  name: string
  nameBn: string
  code: string
}

export interface District {
  id: string
  divisionId: string
  name: string
  nameBn: string
  code: string
}

export interface Upazila {
  id: string
  districtId: string
  divisionId: string
  name: string
  nameBn: string
  code: string
}

export interface CityCorporation {
  id: string
  districtId: string
  divisionId: string
  name: string
  code: string
}

export interface LocationDataset {
  divisions: Division[]
  districts: District[]
  upazilas: Upazila[]
  cityCorporations: CityCorporation[]
}
