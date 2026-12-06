import type { Crop } from '../types/common'

export const CROPS: Crop[] = [
  { id: 'rice', name: 'Rice', scientificName: 'Oryza sativa', isActive: true },
  { id: 'potato', name: 'Potato', scientificName: 'Solanum tuberosum', isActive: true },
  { id: 'mustard', name: 'Mustard', scientificName: 'Brassica juncea', isActive: true },
  { id: 'tomato', name: 'Tomato', scientificName: 'Solanum lycopersicum', isActive: true },
  { id: 'eggplant', name: 'Eggplant', scientificName: 'Solanum melongena', isActive: true },
  { id: 'wheat', name: 'Wheat', scientificName: 'Triticum aestivum', isActive: true },
  { id: 'jute', name: 'Jute', scientificName: 'Corchorus capsularis', isActive: true },
]

export function getCropById(cropId: string): Crop | undefined {
  return CROPS.find((crop) => crop.id === cropId)
}
