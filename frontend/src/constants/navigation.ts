export interface NavItem {
  label: string
  mobileLabel?: string
  to: string
  iconName: 'leaf' | 'map' | 'plus' | 'user' | 'shield-check' | 'layout' | 'users' | 'badge-check' | 'flag' | 'file-text' | 'history'
  consultantOnly?: boolean
  isPrimaryCta?: boolean
}

export const COMMUNITY_NAV_ITEMS: NavItem[] = [
  { label: 'Community', mobileLabel: 'Community', to: '/community', iconName: 'leaf' },
  { label: 'Agricultural Map', mobileLabel: 'Map', to: '/map', iconName: 'map' },
  { label: 'Create Post', mobileLabel: 'Create Post', to: '/posts/create', iconName: 'plus', isPrimaryCta: true },
  { label: 'Profile', mobileLabel: 'Profile', to: '/profile', iconName: 'user' },
]

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/admin', iconName: 'layout' },
  { label: 'Users', to: '/admin/users', iconName: 'users' },
  { label: 'Verification', to: '/admin/verifications', iconName: 'badge-check' },
  { label: 'Moderation', to: '/admin/moderation', iconName: 'flag' },
  { label: 'Reports', to: '/admin/reports', iconName: 'file-text' },
  { label: 'Audit logs', to: '/admin/audit-logs', iconName: 'history' },
]
