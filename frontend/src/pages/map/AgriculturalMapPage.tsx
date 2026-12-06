import { useAuth } from '../../hooks/useAuth'
import { PhasePlaceholderPage } from '../PhasePlaceholderPage'

export function AgriculturalMapPage() {
  const { isAdmin } = useAuth()

  return (
    <PhasePlaceholderPage
      title="Bangladesh crop disease map"
      phase="Planned for Phase 4"
      description="An interactive Bangladesh agricultural map for exploring crop disease reports geographically by crop, disease, and division, district, or upazila is planned for Phase 4 and is not yet available in this release. Use the community feed or regional summary cards in the meantime."
      actionLabel={isAdmin ? 'Back to admin overview' : 'Back to community'}
      actionTo={isAdmin ? '/admin' : '/community'}
    />
  )
}
