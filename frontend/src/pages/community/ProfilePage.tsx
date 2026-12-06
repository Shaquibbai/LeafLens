import { useEffect, useState } from 'react'
import { MapPin, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ConsultantBadge } from '../../components/common/ConsultantBadge'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { UserAvatar } from '../../components/common/UserAvatar'
import { PostCard } from '../../components/community/PostCard'
import { Button } from '../../components/ui/button'
import { getCropById } from '../../constants/crops'
import { useAuth } from '../../hooks/useAuth'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { cn } from '../../lib/utils'
import { postService } from '../../services/postService'
import type { Post } from '../../types/post'

type ProfileTab = 'published' | 'saved'

export function ProfilePage() {
  useDocumentTitle('Your profile')
  const { user, isConsultant } = useAuth()

  const [activeTab, setActiveTab] = useState<ProfileTab>('published')
  const [publishedPosts, setPublishedPosts] = useState<Post[]>([])
  const [savedPosts, setSavedPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const userId = user?.id

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    Promise.all([
      postService.getPosts({ authorId: userId }),
      postService.getSavedPosts(),
    ])
      .then(([publishedRes, savedRes]) => {
        if (!cancelled) {
          setPublishedPosts(publishedRes.items)
          setSavedPosts(savedRes)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load profile posts.')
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

  if (!user) return null

  const memberSinceYear = new Date(user.createdAt).toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
  })

  const cropNames = user.mainCropIds
    .map((id) => getCropById(id)?.name)
    .filter((name): name is string => Boolean(name))

  async function handleToggleSave(post: Post) {
    setError(null)
    try {
      const res = await postService.toggleSavePost(post.id, Boolean(post.viewerHasSaved))
      setPublishedPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, viewerHasSaved: res.saved } : p)),
      )
      if (!res.saved) {
        setSavedPosts((prev) => prev.filter((p) => p.id !== post.id))
      } else {
        const refreshedSaved = await postService.getSavedPosts()
        setSavedPosts(refreshedSaved)
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update saved observation.',
      )
    }
  }

  const visiblePosts = activeTab === 'published' ? publishedPosts : savedPosts

  return (
    <div className="space-y-6">
      {/* Profile header card */}
      <section className="flex flex-col gap-5 border-b border-border-subtle pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <UserAvatar
            name={user.name}
            avatarUrl={user.avatarUrl}
            size="lg"
            tone={isConsultant ? 'solid' : 'soft'}
          />
          <div className="space-y-1.5">
            <h1 className="font-editorial text-3xl font-bold text-charcoal">
              {user.name}
            </h1>
            <p className="flex flex-wrap items-center gap-1.5 text-sm text-charcoal-muted">
              <MapPin className="h-3.5 w-3.5" />
              <span>{user.districtName ?? 'Bangladesh'}</span>
              <span>· Member since {memberSinceYear}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {isConsultant ? (
                <ConsultantBadge />
              ) : (
                <span className="inline-flex rounded-full bg-forest-soft px-3 py-0.5 text-xs font-semibold text-forest">
                  Account role: Farmer
                </span>
              )}
              {cropNames.length > 0 && (
                <span className="text-xs text-charcoal-muted">
                  Main crops: {cropNames.join(', ')}
                </span>
              )}
            </div>
          </div>
        </div>

        <Button asChild className="self-start sm:self-auto">
          <Link to="/posts/create">
            <Plus className="h-4 w-4" />
            <span>New post</span>
          </Link>
        </Button>
      </section>

      {/* Profile tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('published')}
          className={cn(
            'rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
            activeTab === 'published'
              ? 'border-forest bg-forest text-white'
              : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
          )}
        >
          Published posts ({publishedPosts.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('saved')}
          className={cn(
            'rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
            activeTab === 'saved'
              ? 'border-forest bg-forest text-white'
              : 'border-border-strong bg-surface text-charcoal hover:bg-surface-muted',
          )}
        >
          Saved ({savedPosts.length})
        </button>

        <Link
          to="/profile/settings"
          className="rounded-full border border-border-strong bg-surface px-4 py-1.5 text-sm font-semibold text-charcoal hover:bg-surface-muted"
        >
          Account settings
        </Link>

        <Link
          to="/saved"
          className="ml-auto text-xs font-semibold text-forest underline-offset-4 hover:underline"
        >
          Open dedicated saved list →
        </Link>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState label="Loading observations..." />
      ) : visiblePosts.length === 0 ? (
        <EmptyState
          title={
            activeTab === 'published'
              ? 'You have not shared an observation yet'
              : 'No saved observations yet'
          }
          description={
            activeTab === 'published'
              ? 'Share a crop photo and location so neighbouring farmers and verified consultants can help.'
              : 'Bookmark helpful posts from the community feed to revisit them here.'
          }
          action={
            <Button asChild>
              <Link to={activeTab === 'published' ? '/posts/create' : '/community'}>
                {activeTab === 'published' ? 'Share an observation' : 'Browse community'}
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {visiblePosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              compact
              onToggleSave={handleToggleSave}
            />
          ))}
        </div>
      )}
    </div>
  )
}
