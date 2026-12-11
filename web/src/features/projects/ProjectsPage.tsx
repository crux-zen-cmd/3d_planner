import { Check, Folder, Grid2X2, List, MoreHorizontal, Pencil, Plus, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { ProductShell } from '../../components/shell/ProductShell'
import { StatusPill } from '../../components/ui/StatusPill'
import { routes } from '../../lib/routes'
import { useAuth } from '../auth/AuthProvider'
import { getProjectFilters, projectReadyForEditor, type ProjectFilterKey, type WorkspaceProject } from './projectData'
import {
  createWorkspaceProject,
  deleteWorkspaceProject,
  renameWorkspaceProject,
  useProjects,
} from './projectRepository'

type ProjectViewMode = 'grid' | 'list'
type ProjectSortKey = 'updated' | 'name' | 'status'
type ProjectScope = 'mine' | 'shared' | 'templates' | 'archive'

const projectSortOptions = [
  { key: 'updated', label: 'Recently updated' },
  { key: 'name', label: 'Name' },
  { key: 'status', label: 'Status' },
] as const

const projectScopeCopy: Record<ProjectScope, { eyebrow: string; title: string; description: string; emptyTitle: string; emptyBody: string }> = {
  mine: {
    eyebrow: 'Workspace',
    title: 'My projects',
    description: 'Manage spatial models, conversion status, and editor entry points from one place.',
    emptyTitle: 'No projects yet',
    emptyBody: 'Create a new project and add your first source image.',
  },
  shared: {
    eyebrow: 'Shared',
    title: 'Shared',
    description: 'Projects shared by other members appear here.',
    emptyTitle: 'No shared projects',
    emptyBody: 'Invited projects will appear here once shared with you.',
  },
  templates: {
    eyebrow: 'Templates',
    title: 'Templates',
    description: 'Manage reusable room configurations and furniture layout presets.',
    emptyTitle: 'No saved templates',
    emptyBody: 'Layouts saved as templates in the editor will appear here.',
  },
  archive: {
    eyebrow: 'Archive',
    title: 'Archive',
    description: 'Find completed or archived projects again.',
    emptyTitle: 'No archived projects',
    emptyBody: 'Projects archived from the project menu appear here.',
  },
}

export function ProjectsPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const projectState = useProjects()
  const [demoProjectNames, setDemoProjectNames] = useState<Record<string, string>>({})
  const [deletedDemoProjectIds, setDeletedDemoProjectIds] = useState<Set<string>>(() => new Set())
  const projects = useMemo(
    () =>
      projectState.projects
        .filter((project) => !deletedDemoProjectIds.has(project.id))
        .map((project) => ({
          ...project,
          name: demoProjectNames[project.id] ?? project.name,
        })),
    [deletedDemoProjectIds, demoProjectNames, projectState.projects],
  )
  const scope = parseProjectScope(searchParams.get('scope'))
  const searchQuery = (searchParams.get('q') ?? '').trim().toLowerCase()
  const scopeCopy = projectScopeCopy[scope]
  const filters = getProjectFilters(projects)
  const [activeFilter, setActiveFilter] = useState<ProjectFilterKey>('all')
  const [viewMode, setViewMode] = useState<ProjectViewMode>('grid')
  const [sortKey, setSortKey] = useState<ProjectSortKey>('updated')
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [createProjectName, setCreateProjectName] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [projectActionError, setProjectActionError] = useState<string | null>(null)
  const [projectActionBusy, setProjectActionBusy] = useState(false)
  const [renameTarget, setRenameTarget] = useState<WorkspaceProject | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceProject | null>(null)
  const sortMenuRef = useRef<HTMLDivElement | null>(null)
  const scopedProjects = scope === 'mine' ? projects : []
  const visibleProjects = sortProjects(scopedProjects.filter((project) => {
    if (activeFilter === 'all') return true
    if (activeFilter === 'active') return ['uploading', 'processing', 'retrying'].includes(project.status)
    if (activeFilter === 'review') return project.status === 'review_required'
    if (activeFilter === 'done') return project.status === 'succeeded'
    return false
  }).filter((project) => {
    if (!searchQuery) return true
    return [project.name, project.description, project.statusLabel, project.roomEstimate ?? '']
      .join(' ')
      .toLowerCase()
      .includes(searchQuery)
  }), sortKey)
  const demoEmptyProjectId = projects.find((project) => project.imageCount === 0)?.id ?? projects[0]?.id

  useEffect(() => {
    if (!sortMenuOpen) {
      return undefined
    }

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!sortMenuRef.current?.contains(event.target as Node)) {
        setSortMenuOpen(false)
      }
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => window.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [sortMenuOpen])

  function openCreateProjectDialog() {
    if (isCreating) {
      return
    }

    setCreateError(null)

    if (auth.isConfigured && auth.status === 'loading') {
      return
    }

    if (auth.isConfigured && auth.status !== 'signed-in') {
      navigate(routes.login)
      return
    }

    setCreateProjectName('')
    setCreateDialogOpen(true)
  }

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isCreating) {
      return
    }

    const nextName = createProjectName.trim()
    if (!nextName) {
      setCreateError('Enter a project name.')
      return
    }

    setCreateError(null)

    setIsCreating(true)
    try {
      if (!auth.isConfigured) {
        if (!demoEmptyProjectId) {
          throw new Error('No demo project is available.')
        }
        setDemoProjectNames((current) => ({ ...current, [demoEmptyProjectId]: nextName }))
        setCreateDialogOpen(false)
        setCreateProjectName('')
        navigate(routes.source(demoEmptyProjectId))
        return
      }

      if (auth.status !== 'signed-in') {
        navigate(routes.login)
        return
      }

      const projectId = await createWorkspaceProject(auth.user, nextName)
      setCreateDialogOpen(false)
      setCreateProjectName('')
      navigate(routes.source(projectId))
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : String(error))
    } finally {
      setIsCreating(false)
    }
  }

  function openRenameDialog(project: WorkspaceProject) {
    setProjectActionError(null)
    setRenameTarget(project)
    setRenameValue(project.name)
  }

  function openDeleteDialog(project: WorkspaceProject) {
    setProjectActionError(null)
    setDeleteTarget(project)
  }

  async function handleRenameProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!renameTarget || projectActionBusy) {
      return
    }

    const nextName = renameValue.trim()
    if (!nextName) {
      setProjectActionError('Enter a project name.')
      return
    }

    setProjectActionBusy(true)
    setProjectActionError(null)
    try {
      if (!auth.isConfigured) {
        setDemoProjectNames((current) => ({ ...current, [renameTarget.id]: nextName }))
      } else if (auth.status === 'signed-in') {
        await renameWorkspaceProject(renameTarget.id, nextName)
      } else {
        navigate(routes.login)
        return
      }
      setRenameTarget(null)
      setRenameValue('')
    } catch (error) {
      setProjectActionError(error instanceof Error ? error.message : String(error))
    } finally {
      setProjectActionBusy(false)
    }
  }

  async function handleDeleteProject() {
    if (!deleteTarget || projectActionBusy) {
      return
    }

    setProjectActionBusy(true)
    setProjectActionError(null)
    try {
      if (!auth.isConfigured) {
        setDeletedDemoProjectIds((current) => new Set([...current, deleteTarget.id]))
      } else if (auth.status === 'signed-in') {
        await deleteWorkspaceProject(deleteTarget.id)
      } else {
        navigate(routes.login)
        return
      }
      setDeleteTarget(null)
    } catch (error) {
      setProjectActionError(error instanceof Error ? error.message : String(error))
    } finally {
      setProjectActionBusy(false)
    }
  }

  return (
    <ProductShell active="projects">
      <header className="page-head workspace-head">
        <div>
          <p className="rf-eyebrow">{scopeCopy.eyebrow}</p>
          <h1>{scopeCopy.title}</h1>
          <p>{scopeCopy.description}</p>
        </div>
        <div className="workspace-toolbar">
          <div className="rf-menu-wrap" ref={sortMenuRef}>
            <button
              className="rf-btn"
              type="button"
              aria-expanded={sortMenuOpen}
              onClick={() => setSortMenuOpen((open) => !open)}
            >
              <SlidersHorizontal size={15} />
              {projectSortOptions.find((option) => option.key === sortKey)?.label}
            </button>
            {sortMenuOpen && (
              <div className="rf-popover rf-popover--right compact-menu" role="menu">
                {projectSortOptions.map((option) => (
                  <button
                    key={option.key}
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setSortKey(option.key)
                      setSortMenuOpen(false)
                    }}
                  >
                    {sortKey === option.key && <Check size={14} />}
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="view-toggle" role="group" aria-label="View mode">
            <button
              className={viewMode === 'grid' ? 'is-active' : ''}
              type="button"
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
            >
              <Grid2X2 size={16} />
            </button>
            <button
              className={viewMode === 'list' ? 'is-active' : ''}
              type="button"
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
            >
              <List size={16} />
            </button>
          </div>
        </div>
      </header>

      {projectState.status === 'error' && (
        <section className="data-notice data-notice--danger">
          <strong>Failed to load project data</strong>
          <span>{projectState.error}</span>
        </section>
      )}

      {projectState.source === 'demo' && (
        <section className="data-notice">
          <strong>Demo mode</strong>
          <span>Showing sample projects because Firebase web config is not configured.</span>
        </section>
      )}

      {createError && (
        <section className="data-notice data-notice--danger">
          <strong>Could not create project</strong>
          <span>{createError}</span>
        </section>
      )}

      {projectActionError && (
        <section className="data-notice data-notice--danger">
          <strong>Could not complete project action</strong>
          <span>{projectActionError}</span>
        </section>
      )}

      {searchQuery && (
        <section className="data-notice">
          <strong>Search filter active</strong>
          <span>{visibleProjects.length} results for `{searchParams.get('q')}`</span>
          <Link className="rf-inline-link" to={scope === 'mine' ? routes.projects : `${routes.projects}?scope=${scope}`}>Clear search</Link>
        </section>
      )}

      {scope === 'mine' && (
        <div className="filter-row" role="group" aria-label="Project filters">
          {filters.map((filter) => (
            <button
              className={`filter-chip ${activeFilter === filter.key ? 'is-active' : ''}`}
              key={filter.key}
              type="button"
              onClick={() => setActiveFilter(filter.key)}
            >
              {filter.label}
              {filter.count > 0 && <span>{filter.count}</span>}
            </button>
          ))}
        </div>
      )}

      <section className={`project-grid ${viewMode === 'list' ? 'project-grid--list' : ''}`} aria-label="Project list">
        {scope === 'mine' && (
          <button
            className="create-project-card"
            type="button"
            onClick={openCreateProjectDialog}
            disabled={isCreating || (auth.isConfigured && auth.status === 'loading')}
          >
            <span className="create-icon"><Plus size={22} /></span>
            <span className="create-copy">
              <strong>{isCreating ? 'Creating project...' : 'New project'}</strong>
              <span>Create an empty project and add your first source image.</span>
            </span>
          </button>
        )}

        {visibleProjects.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            onRequestDelete={openDeleteDialog}
            onRequestRename={openRenameDialog}
          />
        ))}
      </section>

      {visibleProjects.length === 0 && scope !== 'mine' && (
        <section className="empty-project-panel">
          <span className="create-icon"><Folder size={24} /></span>
          <div>
            <h2>{scopeCopy.emptyTitle}</h2>
            <p>{scopeCopy.emptyBody}</p>
          </div>
          <div className="empty-actions">
            <Link className="rf-btn rf-btn--primary" to={routes.projects}>Go to my projects</Link>
          </div>
        </section>
      )}

      {visibleProjects.length === 0 && scope === 'mine' && searchQuery && (
        <section className="empty-project-panel">
          <span className="create-icon"><Folder size={24} /></span>
          <div>
            <h2>No search results</h2>
            <p>Try searching by another project name, description, or status.</p>
          </div>
          <div className="empty-actions">
            <Link className="rf-btn rf-btn--primary" to={routes.projects}>Clear search</Link>
          </div>
        </section>
      )}

      {createDialogOpen && (
        <ProjectCreateDialog
          busy={isCreating}
          value={createProjectName}
          onCancel={() => {
            setCreateDialogOpen(false)
            setCreateProjectName('')
            setCreateError(null)
          }}
          onChange={(value) => {
            setCreateProjectName(value)
            setCreateError(null)
          }}
          onSubmit={handleCreateProject}
        />
      )}

      {renameTarget && (
        <ProjectRenameDialog
          busy={projectActionBusy}
          project={renameTarget}
          value={renameValue}
          onCancel={() => {
            setRenameTarget(null)
            setRenameValue('')
          }}
          onChange={setRenameValue}
          onSubmit={handleRenameProject}
        />
      )}

      {deleteTarget && (
        <ProjectDeleteDialog
          busy={projectActionBusy}
          project={deleteTarget}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleDeleteProject}
        />
      )}
    </ProductShell>
  )
}

function parseProjectScope(value: string | null): ProjectScope {
  if (value === 'shared' || value === 'templates' || value === 'archive') {
    return value
  }
  return 'mine'
}

function sortProjects(projects: WorkspaceProject[], sortKey: ProjectSortKey) {
  return [...projects].sort((left, right) => {
    if (sortKey === 'name') {
      return left.name.localeCompare(right.name, 'en')
    }
    if (sortKey === 'status') {
      return left.statusLabel.localeCompare(right.statusLabel, 'en') || left.name.localeCompare(right.name, 'en')
    }
    return (right.updatedAtMs ?? 0) - (left.updatedAtMs ?? 0)
  })
}

function ProjectCard({
  project,
  onRequestDelete,
  onRequestRename,
}: {
  project: WorkspaceProject
  onRequestDelete: (project: WorkspaceProject) => void
  onRequestRename: (project: WorkspaceProject) => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const cardStage = projectCardStage(project)
  const editorReady = projectReadyForEditor(project)
  const primaryRoute = editorReady ? routes.editor(project.id) : routes.project(project.id)
  const primaryLabel = editorReady ? `Open ${project.name} in editor` : `View ${project.name} overview`

  useEffect(() => {
    if (!menuOpen) {
      return undefined
    }

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => window.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [menuOpen])

  return (
    <article className="project-card">
      <Link className="project-card-media-link" to={primaryRoute} aria-label={primaryLabel}>
        <div className={`project-card-media project-card-media--${project.coverMode}`}>
          <span className="project-card-stage-kicker">{cardStage.kicker}</span>
          <div className="project-card-stage-copy">
            <strong>{cardStage.title}</strong>
            <span>{cardStage.body}</span>
          </div>
          <StatusPill label={project.statusLabel} tone={project.tone} />
          {project.progress !== undefined && project.progress < 100 && (
            <span className="progress-rail" aria-hidden="true">
              <span style={{ width: `${project.progress}%` }} />
            </span>
          )}
        </div>
      </Link>
      <div className="project-card-body">
        <div className="project-card-title">
          <Link className="project-title-link" to={primaryRoute}>
            <h2>{project.name}</h2>
          </Link>
          <div className="project-card-menu-wrap" ref={menuRef}>
            <button
              className="project-card-menu-button"
              type="button"
              aria-label={`${project.name} actions`}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <MoreHorizontal size={18} />
            </button>
            {menuOpen && (
              <div className="project-card-menu" role="menu">
                <Link role="menuitem" to={routes.project(project.id)} onClick={() => setMenuOpen(false)}>
                  View overview
                </Link>
                <Link role="menuitem" to={routes.source(project.id)} onClick={() => setMenuOpen(false)}>
                  Source images
                </Link>
                {editorReady ? (
                  <Link role="menuitem" to={routes.editor(project.id)} onClick={() => setMenuOpen(false)}>
                    Open editor
                  </Link>
                ) : (
                  <Link role="menuitem" to={routes.source(project.id)} onClick={() => setMenuOpen(false)}>
                    Prepare conversion
                  </Link>
                )}
                <span className="project-card-menu-separator" />
                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    onRequestRename(project)
                  }}
                >
                  <Pencil size={14} />
                  Rename
                </button>
                <button
                  className="is-danger"
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    onRequestDelete(project)
                  }}
                >
                  <Trash2 size={14} />
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>
        <Link className="project-card-summary" to={routes.project(project.id)}>
          <p>{project.imageCount ? `${project.imageCount} images · ${project.updatedAtLabel}` : `Guided mobile capture · ${project.updatedAtLabel}`}</p>
          <small>{project.description}</small>
        </Link>
      </div>
    </article>
  )
}

function projectCardStage(project: WorkspaceProject) {
  if (projectReadyForEditor(project)) {
    return {
      kicker: `${project.imageCount} sources`,
      title: 'Editor ready',
      body: 'Conversion results ready to inspect',
    }
  }

  if (project.imageCount > 0) {
    return {
      kicker: `${project.imageCount} sources`,
      title: 'Conversion needed',
      body: 'Review sources and run worker',
    }
  }

  return {
    kicker: 'No sources',
    title: 'Awaiting input',
    body: 'Upload photos or capture with app',
  }
}

function ProjectCreateDialog({
  busy,
  value,
  onCancel,
  onChange,
  onSubmit,
}: {
  busy: boolean
  value: string
  onCancel: () => void
  onChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <div className="project-action-backdrop" role="presentation">
      <form
        aria-labelledby="project-create-title"
        aria-modal="true"
        className="project-action-dialog project-action-dialog--create"
        role="dialog"
        onSubmit={onSubmit}
      >
        <header>
          <span className="project-action-icon">
            <Plus size={18} />
          </span>
          <div>
            <p className="rf-eyebrow">Workspace</p>
            <h2 id="project-create-title">New project</h2>
          </div>
        </header>
        <label className="project-action-field">
          <span>Project name</span>
          <input
            autoFocus
            maxLength={80}
            placeholder="e.g. Living Room Renovation"
            value={value}
            onChange={(event) => onChange(event.currentTarget.value)}
          />
        </label>
        <p className="project-action-copy">Enter a name for the room where you will add source images.</p>
        <footer>
          <button className="rf-btn" disabled={busy} type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="rf-btn rf-btn--primary" disabled={busy || !value.trim()} type="submit">
            {busy ? 'Creating...' : 'Create'}
          </button>
        </footer>
      </form>
    </div>
  )
}

function ProjectRenameDialog({
  busy,
  project,
  value,
  onCancel,
  onChange,
  onSubmit,
}: {
  busy: boolean
  project: WorkspaceProject
  value: string
  onCancel: () => void
  onChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <div className="project-action-backdrop" role="presentation">
      <form
        aria-labelledby="project-rename-title"
        aria-modal="true"
        className="project-action-dialog"
        role="dialog"
        onSubmit={onSubmit}
      >
        <header>
          <span className="project-action-icon">
            <Pencil size={18} />
          </span>
          <div>
            <p className="rf-eyebrow">Project settings</p>
            <h2 id="project-rename-title">Rename project</h2>
          </div>
        </header>
        <label className="project-action-field">
          <span>Project name</span>
          <input
            autoFocus
            maxLength={80}
            value={value}
            onChange={(event) => onChange(event.currentTarget.value)}
          />
        </label>
        <p className="project-action-copy">Current name: {project.name}</p>
        <footer>
          <button className="rf-btn" disabled={busy} type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="rf-btn rf-btn--primary" disabled={busy || !value.trim()} type="submit">
            {busy ? 'Saving...' : 'Save'}
          </button>
        </footer>
      </form>
    </div>
  )
}

function ProjectDeleteDialog({
  busy,
  project,
  onCancel,
  onConfirm,
}: {
  busy: boolean
  project: WorkspaceProject
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div className="project-action-backdrop" role="presentation">
      <section className="project-action-dialog project-action-dialog--danger" role="dialog" aria-modal="true" aria-labelledby="project-delete-title">
        <header>
          <span className="project-action-icon project-action-icon--danger">
            <Trash2 size={18} />
          </span>
          <div>
            <p className="rf-eyebrow">Danger zone</p>
            <h2 id="project-delete-title">Delete project</h2>
          </div>
        </header>
        <p className="project-action-copy">
          Delete <strong>{project.name}</strong>? It will be removed from your workspace and cannot be undone.
        </p>
        <footer>
          <button className="rf-btn" disabled={busy} type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="danger-button" disabled={busy} type="button" onClick={onConfirm}>
            {busy ? 'Deleting...' : 'Delete'}
          </button>
        </footer>
      </section>
    </div>
  )
}
