import { Activity, Archive, ChevronDown, Folder, Images, Layers, RefreshCw, Ruler, Search, Smartphone, Users } from 'lucide-react'
import { Link, NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import { type FormEvent, useEffect, useRef, useState } from 'react'

import { Brand } from './Brand'
import { ThemeToggle } from './ThemeToggle'
import { demoProjectId, routes } from '../../lib/routes'
import { useAuth } from '../../features/auth/AuthProvider'
import type { WorkspaceProject } from '../../features/projects/projectData'

type ProductShellProps = {
  active?: 'projects' | 'overview' | 'room' | 'source' | 'status' | 'editor' | 'recovery' | 'admin'
  project?: WorkspaceProject
  children: React.ReactNode
}

export function ProductShell({ active = 'projects', project, children }: ProductShellProps) {
  const auth = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [accountOpen, setAccountOpen] = useState(false)
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [searchDraft, setSearchDraft] = useState(searchParams.get('q') ?? '')
  const accountRef = useRef<HTMLDivElement | null>(null)
  const workspaceRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const searchValueFromUrl = searchParams.get('q') ?? ''
  const projectScope = searchParams.get('scope') ?? 'mine'
  const userLabel = auth.status === 'signed-in' ? auth.user.displayName ?? 'Personal Workspace' : 'Personal Workspace'
  const userEmail = auth.status === 'signed-in' ? auth.user.email ?? 'Home Decor Account' : 'Sign in to sync your projects'
  const initials = auth.status === 'signed-in'
    ? (auth.user.displayName ?? auth.user.email ?? 'SY').slice(0, 2).toUpperCase()
    : 'SY'
  const projectId = project?.id ?? demoProjectId
  const projectLinks = [
    { key: 'overview', label: 'Overview', to: routes.project(projectId), icon: Folder, badge: undefined, pulse: false },
    { key: 'room', label: 'Room dimensions', to: routes.room(projectId), icon: Ruler, badge: undefined, pulse: false },
    { key: 'source', label: 'Source images', to: routes.source(projectId), icon: Images, badge: project?.imageCount ? String(project.imageCount) : undefined, pulse: false },
    { key: 'status', label: 'Status', to: routes.status(projectId), icon: Activity, badge: undefined, pulse: project?.status === 'processing' },
    { key: 'editor', label: 'Editor', to: routes.editor(projectId), icon: Layers, badge: undefined, pulse: true },
    { key: 'recovery', label: 'Recovery', to: routes.recovery(projectId), icon: RefreshCw, badge: undefined, pulse: false },
  ] as const
  const workspaceScopes = [
    { key: 'mine', label: 'My projects', to: routes.projects, icon: Folder, badge: '6' },
    { key: 'shared', label: 'Shared', to: `${routes.projects}?scope=shared`, icon: Users, badge: undefined },
    { key: 'templates', label: 'Templates', to: `${routes.projects}?scope=templates`, icon: Layers, badge: undefined },
    { key: 'archive', label: 'Archive', to: `${routes.projects}?scope=archive`, icon: Archive, badge: undefined },
  ] as const

  useEffect(() => {
    if (!accountOpen && !workspaceOpen) {
      return undefined
    }

    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (!accountRef.current?.contains(target)) {
        setAccountOpen(false)
      }
      if (!workspaceRef.current?.contains(target)) {
        setWorkspaceOpen(false)
      }
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => window.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [accountOpen, workspaceOpen])

  useEffect(() => {
    setSearchDraft(searchValueFromUrl)
  }, [searchValueFromUrl])

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }

    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  async function handleSignOut() {
    await auth.signOut()
    setAccountOpen(false)
    navigate(routes.landing)
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = searchDraft.trim()
    const params = new URLSearchParams(searchParams)
    params.delete('scope')
    if (query) {
      params.set('q', query)
    } else {
      params.delete('q')
    }
    navigate(`${routes.projects}${params.toString() ? `?${params.toString()}` : ''}`)
  }

  return (
    <div className="rf-page">
      <header className="product-topbar">
        <Brand />
        <nav aria-label="Breadcrumb" className="top-crumb">
          <NavLink to={routes.projects}>Projects</NavLink>
          {active !== 'projects' && <span>/</span>}
          {active !== 'projects' && <span>{project?.name ?? 'Living Room Renovation'}</span>}
        </nav>
        <form className="top-search" role="search" onSubmit={handleSearch}>
          <Search size={15} />
          <input
            ref={searchInputRef}
            name="q"
            type="search"
            placeholder="Search projects"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.currentTarget.value)}
          />
          <kbd>⌘K</kbd>
        </form>
        <div className="top-actions">
          <ThemeToggle />
          <div className="rf-menu-wrap" ref={accountRef}>
            <button
              className="account-avatar"
              type="button"
              aria-label="Account"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen((open) => !open)}
            >
              {initials}
            </button>
            {accountOpen && (
              <div className="rf-popover rf-popover--right account-menu" role="menu">
                <strong>{userLabel}</strong>
                <small>{userEmail}</small>
                <Link role="menuitem" to={routes.projects} onClick={() => setAccountOpen(false)}>My projects</Link>
                {auth.status === 'signed-in' ? (
                  <button role="menuitem" type="button" onClick={handleSignOut}>Sign out</button>
                ) : (
                  <Link role="menuitem" to={routes.login} onClick={() => setAccountOpen(false)}>Sign in</Link>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <aside className="product-sidebar" aria-label="Workspace navigation">
        <div className="rf-menu-wrap" ref={workspaceRef}>
          <button
            className="workspace-switcher"
            type="button"
            aria-expanded={workspaceOpen}
            onClick={() => setWorkspaceOpen((open) => !open)}
          >
            <span className="workspace-avatar">{initials}</span>
            <span className="workspace-copy">
              <span>{userLabel}</span>
              <small>{userEmail}</small>
            </span>
            <ChevronDown size={15} />
          </button>
          {workspaceOpen && (
            <div className="rf-popover workspace-menu" role="menu">
              {workspaceScopes.map((scope) => (
                <Link key={scope.key} role="menuitem" to={scope.to} onClick={() => setWorkspaceOpen(false)}>
                  <scope.icon size={15} />
                  {scope.label}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="sidebar-rule" />
        <nav className="sidebar-nav" aria-label="Project scope">
          {workspaceScopes.map((scope) => (
            <Link
              className={`nav-link ${active === 'projects' && projectScope === scope.key ? 'is-active' : ''}`}
              key={scope.key}
              to={scope.to}
            >
              <scope.icon size={16} />
              {scope.label}
              {scope.badge && <span className="nav-badge">{scope.badge}</span>}
            </Link>
          ))}
        </nav>

        {project && (
          <>
            <div className="sidebar-rule" />
            <div className="current-project-card">
              <span className="current-project-thumb">
                <Images size={15} />
              </span>
              <span className="workspace-copy">
                <span>{project.name}</span>
                <small>{project.imageCount} images · {project.statusLabel}</small>
              </span>
            </div>
          </>
        )}

        {project && (
          <nav className="sidebar-nav" aria-label="Current project">
            <p className="nav-grouptitle">Capture · Convert</p>
            {projectLinks.map((link) => (
              link.key !== 'editor' && link.key !== 'recovery' ? (
                <NavLink
                  className={() => `nav-link ${active === link.key ? 'is-active' : ''}`}
                  key={link.key}
                  to={link.to}
                >
                  <link.icon size={16} />
                  {link.label}
                  {link.badge && <span className="nav-badge">{link.badge}</span>}
                  {link.pulse && <span className="nav-dot is-pulsing" />}
                </NavLink>
              ) : null
            ))}
            <p className="nav-grouptitle">Edit</p>
            {projectLinks.map((link) => (
              link.key === 'editor' || link.key === 'recovery' ? (
                <NavLink
                  className={() => `nav-link ${active === link.key ? 'is-active' : ''}`}
                  key={link.key}
                  to={link.to}
                >
                  <link.icon size={16} />
                  {link.label}
                  {link.key === 'editor' && <span className="nav-dot is-pulsing" />}
                </NavLink>
              ) : null
            ))}
          </nav>
        )}

        <div className="mobile-handoff">
          <div className="mobile-handoff-title">
            <Smartphone size={15} />
            Mobile app
          </div>
          <p>Use the Home Decor mobile app for guided camera capture. Desktop focuses on review and editing.</p>
        </div>
      </aside>

      <main className="product-main">
        <div className="product-content">{children}</div>
      </main>
    </div>
  )
}
