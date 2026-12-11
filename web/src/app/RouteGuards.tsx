import { getIdTokenResult } from 'firebase/auth'
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'

import { Brand } from '../components/shell/Brand'
import { ThemeToggle } from '../components/shell/ThemeToggle'
import { StatePanel } from '../components/ui/StatePanel'
import { useAuth } from '../features/auth/AuthProvider'
import { routes } from '../lib/routes'
import { useRuntimeSurface } from '../lib/surface'

type GuardProps = {
  children: React.ReactNode
}

export function RequireAuth({ children }: GuardProps) {
  const auth = useAuth()
  const location = useLocation()

  if (!auth.isConfigured) {
    return <>{children}</>
  }

  if (auth.status === 'loading') {
    return <RouteLoading title="Checking account status" />
  }

  if (auth.status === 'signed-in') {
    return <>{children}</>
  }

  const next = encodeURIComponent(`${location.pathname}${location.search}`)
  return <Navigate to={`${routes.login}?next=${next}`} replace />
}

export function RequireAdmin({ children }: GuardProps) {
  const auth = useAuth()
  const location = useLocation()
  const surface = useRuntimeSurface()
  const [check, setCheck] = useState<'idle' | 'checking' | 'allowed' | 'denied'>('idle')

  useEffect(() => {
    let active = true

    if (!auth.isConfigured) {
      setCheck('allowed')
      return () => {
        active = false
      }
    }

    if (auth.status !== 'signed-in') {
      setCheck('idle')
      return () => {
        active = false
      }
    }

    setCheck('checking')
    getIdTokenResult(auth.user, true)
      .then((result) => {
        if (!active) return
        const roles = result.claims.roles
        const isAdmin =
          result.claims.admin === true ||
          result.claims.role === 'admin' ||
          (Array.isArray(roles) && roles.includes('admin'))
        setCheck(isAdmin ? 'allowed' : 'denied')
      })
      .catch(() => {
        if (active) setCheck('denied')
      })

    return () => {
      active = false
    }
  }, [auth])

  if (surface === 'mobile-web') {
    return <AdminMobileLockedPage />
  }

  if (!auth.isConfigured) {
    return <>{children}</>
  }

  if (auth.status === 'loading' || check === 'checking') {
    return <RouteLoading title="Verifying admin access" />
  }

  if (auth.status !== 'signed-in') {
    const next = encodeURIComponent(`${location.pathname}${location.search}`)
    return <Navigate to={`${routes.login}?next=${next}`} replace />
  }

  if (check === 'denied') {
    return <Navigate to={routes.adminAccessDenied} replace />
  }

  return <>{children}</>
}

export function RequireDesktopCapability({ children, feature }: GuardProps & { feature: 'editor' | 'room' }) {
  const surface = useRuntimeSurface()

  if (surface === 'desktop-web') {
    return <>{children}</>
  }

  const copy = {
    editor: {
      title: 'The editor is available on desktop',
      body: 'Mobile web focuses on status and previews. Continue geometry calibration, 2D floor plan editing, and furniture placement on desktop web.',
    },
    room: {
      title: 'Room dimension editing is available on desktop',
      body: 'You can view dimensions on mobile web, while precision input and calibration happen on desktop web. Photo capture connects to the mobile app.',
    },
  }[feature]

  return (
    <StatePanel
      eyebrow="Mobile web gate"
      title={copy.title}
      body={copy.body}
      action={
        <>
          <Link className="rf-btn rf-btn--primary" to={routes.projects}>Back to projects</Link>
          <a className="rf-btn" href="roomforge://projects">Open mobile app</a>
        </>
      }
    />
  )
}

export function RouteLoading({ title }: { title: string }) {
  return (
    <main className="route-loading-page">
      <header>
        <Brand />
        <div className="top-actions">
          <ThemeToggle />
        </div>
      </header>
      <section>
        <span className="route-loader" />
        <h1>{title}</h1>
      </section>
    </main>
  )
}

function AdminMobileLockedPage() {
  return (
    <StatePanel
      eyebrow="Admin unavailable"
      title="Admin pages are desktop only"
      body="Operational logs, retries, and audit actions require a wide viewport and admin verification. Mobile browsers only support checking project status."
      action={<Link className="rf-btn rf-btn--primary" to={routes.projects}>Go to projects</Link>}
    />
  )
}
