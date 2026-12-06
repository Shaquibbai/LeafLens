import type { Disease } from '../types/common'

export const DISEASES: Disease[] = [
  {
    id: 'potato-late-blight',
    cropId: 'potato',
    name: 'Late blight',
    description: 'Water-soaked dark lesions on foliage spreading rapidly in cool foggy weather.',
    isActive: true,
  },
  {
    id: 'potato-early-blight',
    cropId: 'potato',
    name: 'Early blight',
    description: 'Concentric brown target-like spots on older lower leaves.',
    isActive: true,
  },
  {
    id: 'mustard-aphid',
    cropId: 'mustard',
    name: 'Mustard aphid',
    description: 'Clusters of soft-bodied aphids colonizing flowering shoots and buds.',
    isActive: true,
  },
  {
    id: 'mustard-alternaria',
    cropId: 'mustard',
    name: 'Alternaria blight',
    description: 'Dark circular spots on leaves and siliquae.',
    isActive: true,
  },
  {
    id: 'tomato-leaf-curl',
    cropId: 'tomato',
    name: 'Tomato yellow leaf curl',
    description: 'Upward curling and yellowing of young upper leaves transmitted by whiteflies.',
    isActive: true,
  },
  {
    id: 'tomato-bacterial-wilt',
    cropId: 'tomato',
    name: 'Bacterial wilt',
    description: 'Sudden wilting of green foliage without initial yellowing.',
    isActive: true,
  },
  {
    id: 'eggplant-borer',
    cropId: 'eggplant',
    name: 'Fruit and shoot borer',
    description: 'Wilted young shoots and entry holes on developing fruits.',
    isActive: true,
  },
  {
    id: 'rice-blast',
    cropId: 'rice',
    name: 'Rice blast',
    description: 'Spindle-shaped lesions with grey centers on rice leaves and necks.',
    isActive: true,
  },
  {
    id: 'rice-bacterial-leaf-blight',
    cropId: 'rice',
    name: 'Bacterial leaf blight',
    description: 'Yellow-white water-soaked stripes starting along leaf margins.',
    isActive: true,
  },
  {
    id: 'wheat-blast',
    cropId: 'wheat',
    name: 'Wheat blast',
    description: 'Bleached spikes and dark lesions on rachis.',
    isActive: true,
  },
  {
    id: 'jute-stem-rot',
    cropId: 'jute',
    name: 'Stem rot',
    description: 'Dark brown rotting lesions near the collar or lower stem.',
    isActive: true,
  },
]

export function getDiseasesByCrop(cropId?: string): Disease[] {
  if (!cropId) return DISEASES
  return DISEASES.filter((disease) => disease.cropId === cropId)
}
