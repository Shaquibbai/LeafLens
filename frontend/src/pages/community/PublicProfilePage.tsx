import { useEffect, useState } from 'react'
import { ArrowLeft, MapPin } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { ConsultantBadge } from '../../components/common/ConsultantBadge'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { UserAvatar } from '../../components/common/UserAvatar'
import { PostCard } from '../../components/community/PostCard'
import { getCropById } from '../../constants/crops'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { postService } from '../../services/postService'
import { userService } from '../../services/userService'
import type { PublicUserProfile } from '../../types/auth'
import type { Post } from '../../types/post'

function renderPublicRoleBadge(role: string) {
  if (role === 'CONSULTANT') {
    return <ConsultantBadge />
  }
  if (role === 'ADMIN') {
    return (
      <span className="inline-flex rounded-full bg-charcoal/10 px-3 py-0.5 text-xs font-semibold text-charcoal">
        Administrator
      </span>
    )
  }
  if (role === 'FARMER') {
    return (
      <span className="inline-flex rounded-full bg-forest-soft px-3 py-0.5 text-xs font-semibold text-forest">
        Farmer
      </span>
    )
  }
  return (
    <span className="inline-flex rounded-full bg-surface-muted px-3 py-0.5 text-xs font-semibold text-charcoal-muted">
      Community member
    </span>
  )
}

export function PublicProfilePage() {
  const { userId } = useParams()
  const { isAdmin } = useAuth()

  const [profile, setProfile] = useState<PublicUserProfile | null>(null)
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useDocumentTitle(profile ? profile.name : 'Member profile')

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    Promise.all([
      userService.getPublicProfile(userId),
      postService.getPosts({ authorId: userId }),
    ])
      .then(([profileData, postsData]) => {
        if (!cancelled) {
          setProfile(profileData)
          setPosts(postsData.items)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load member profile.')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  if (loading) {
    return <LoadingState label="Loading member profile..." />
  }

  if (error || !profile) {
    return (
      <div className="space-y-4">
        <Link
          to={isAdmin ? '/admin/users' : '/community'}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-forest hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back</span>
        </Link>
        <ErrorBanner message={error ?? 'Member profile not found.'} />
      </div>
    )
  }

  const memberSince = new Date(profile.createdAt).toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
  })

  const cropNames = profile.mainCropIds
    .map((id) => getCropById(id)?.name)
    .filter((name): name is string => Boolean(name))

  return (
    <div className="space-y-6">
      <Link
        to={isAdmin ? '/admin/users' : '/community'}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-forest underline-offset-4 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>{isAdmin ? 'Back to users' : 'Back to community'}</span>
      </Link>

      {/* Public profile summary — private account fields (email, credentials) are never rendered */}
      <section className="flex flex-wrap items-start gap-4 border-b border-border-subtle pb-6">
        <UserAvatar
          name={profile.name}
          avatarUrl={profile.avatarUrl}
          size="lg"
          tone={
            profile.role === 'CONSULTANT' || profile.role === 'ADMIN'
              ? 'solid'
              : 'soft'
          }
        />
        <div className="space-y-1.5">
          <h1 className="font-editorial text-3xl font-bold text-charcoal">
            {profile.name}
          </h1>
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-charcoal-muted">
            <MapPin className="h-3.5 w-3.5" />
            <span>{profile.districtName ?? 'Bangladesh'}</span>
            {profile.specialization && <span>· {profile.specialization}</span>}
            <span>· Member since {memberSince}</span>
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {renderPublicRoleBadge(profile.role)}
            {cropNames.length > 0 && (
              <span className="text-xs text-charcoal-muted">
                Crops: {cropNames.join(', ')}
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-editorial text-xl font-bold text-charcoal">
          Published observations ({posts.length})
        </h2>

        {posts.length === 0 ? (
          <EmptyState
            title="No public observations yet"
            description="This member has not published any active crop observations yet."
          />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} compact />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
