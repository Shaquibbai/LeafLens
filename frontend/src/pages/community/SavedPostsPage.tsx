import { useEffect, useState } from 'react'
import { Bookmark } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../../components/common/EmptyState'
import { ErrorBanner } from '../../components/common/ErrorBanner'
import { LoadingState } from '../../components/common/LoadingState'
import { PostCard } from '../../components/community/PostCard'
import { Button } from '../../components/ui/button'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { postService } from '../../services/postService'
import type { Post } from '../../types/post'

export function SavedPostsPage() {
  useDocumentTitle('Saved posts')
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    postService
      .getSavedPosts()
      .then((items) => {
        if (!cancelled) {
          setPosts(items)
          setError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load saved posts.')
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
  }, [])

  async function handleToggleSave(post: Post) {
    setError(null)
    try {
      const res = await postService.toggleSavePost(post.id, Boolean(post.viewerHasSaved))
      if (!res.saved) {
        setPosts((prev) => prev.filter((item) => item.id !== post.id))
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update saved observation.',
      )
    }
  }

  async function handleToggleHelpful(post: Post) {
    setError(null)
    try {
      const updated = await postService.toggleHelpful(
        post.id,
        Boolean(post.viewerHasMarkedHelpful),
      )
      setPosts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update helpful vote.')
    }
  }

  async function handleToggleSeeToo(post: Post) {
    setError(null)
    try {
      const updated = await postService.toggleSeeToo(post.id, Boolean(post.viewerSeesToo))
      setPosts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update observation reaction.',
      )
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-3xl font-bold text-charcoal">
          Saved observations
        </h1>
        <p className="mt-1 text-sm text-charcoal-muted">
          Bookmarked crop reports and verified consultant notes you want to keep handy.
        </p>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState label="Loading saved observations..." />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-5 w-5" />}
          title="No saved observations yet"
          description="Tap the bookmark icon on any community post to save it for quick reference later."
          action={
            <Button asChild>
              <Link to="/community">Explore community feed</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onToggleHelpful={handleToggleHelpful}
              onToggleSeeToo={handleToggleSeeToo}
              onToggleSave={handleToggleSave}
            />
          ))}
        </div>
      )}
    </div>
  )
}
