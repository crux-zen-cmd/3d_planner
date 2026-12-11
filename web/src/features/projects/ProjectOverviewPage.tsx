import { ArrowRight, Check, MoreHorizontal, Pencil, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { ProductShell } from '../../components/shell/ProductShell'
import { StatePanel } from '../../components/ui/StatePanel'
import { StatusPill } from '../../components/ui/StatusPill'
import { demoProjectId, routes } from '../../lib/routes'
import { getPipelineState, pipelineSteps, projectReadyForEditor, type WorkspaceProject } from './projectData'
import { useProject } from './projectRepository'

export function ProjectOverviewPage() {
  const projectId = useParams().projectId ?? demoProjectId
  const { project, status, error } = useProject(projectId)
  const [displayName, setDisplayName] = useState('')
  const [nameDraft, setNameDraft] = useState('')
  const [isEditingName, setIsEditingName] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (project?.name) {
      setDisplayName(project.name)
      setNameDraft(project.name)
    }
  }, [project?.name])

  useEffect(() => {
    if (!moreOpen) {
      return undefined
    }

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!moreMenuRef.current?.contains(event.target as Node)) {
        setMoreOpen(false)
      }
    }

    window.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => window.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [moreOpen])

  if (!project && status === 'loading') {
    return <StatePanel eyebrow="Workspace" title="Loading project" body="Checking owned projects and latest status from Firebase." />
  }

  if (!project) {
    return (
      <StatePanel
        eyebrow="Workspace"
        title="Project not found"
        body={error ?? 'The requested project does not exist or your account does not have access.'}
        action={<Link className="rf-btn rf-btn--primary" to={routes.projects}>Back to projects</Link>}
      />
    )
  }

  const pipelineState = getPipelineState(project, 'status')
  const visibleName = displayName || project.name
  const workflow = overviewWorkflow(project)

  function saveProjectName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextName = nameDraft.trim()
    if (nextName) {
      setDisplayName(nextName)
      setNameDraft(nextName)
    }
    setIsEditingName(false)
  }

  return (
    <ProductShell active="overview" project={project}>
      <header className="page-head project-head">
        <div className="min-w-0">
          <div className="project-title-row">
            {isEditingName ? (
              <form className="project-title-edit" onSubmit={saveProjectName}>
                <input
                  aria-label="Project name"
                  autoFocus
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.target.value)}
                />
                <button className="rf-btn rf-btn--primary" type="submit">Save</button>
                <button
                  className="rf-btn"
                  type="button"
                  onClick={() => {
                    setNameDraft(visibleName)
                    setIsEditingName(false)
                  }}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <h1>{visibleName}</h1>
                <button className="icon-button" type="button" title="Edit name" aria-label="Edit name" onClick={() => setIsEditingName(true)}>
                  <Pencil size={15} />
                </button>
              </>
            )}
          </div>
          <div className="project-meta">
            <StatusPill label={project.statusLabel} tone={project.tone} />
            <span>{project.imageCount} images</span>
            {project.roomEstimate && <span>Estimated room {project.roomEstimate}</span>}
            <span>{project.updatedAtLabel}</span>
          </div>
        </div>
        <div className="rf-menu-wrap ml-auto" ref={moreMenuRef}>
          <button
            className="icon-button"
            type="button"
            aria-label="More actions"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <MoreHorizontal size={18} />
          </button>
          {moreOpen && (
            <div className="rf-popover rf-popover--right compact-menu" role="menu">
              <Link role="menuitem" to={routes.source(project.id)} onClick={() => setMoreOpen(false)}>Source images</Link>
              <Link role="menuitem" to={routes.status(project.id)} onClick={() => setMoreOpen(false)}>Conversion status</Link>
              <Link role="menuitem" to={routes.recovery(project.id)} onClick={() => setMoreOpen(false)}>Recovery status</Link>
              {projectReadyForEditor(project) ? (
                <Link role="menuitem" to={routes.editor(project.id)} onClick={() => setMoreOpen(false)}>Open editor</Link>
              ) : (
                <Link role="menuitem" to={routes.source(project.id)} onClick={() => setMoreOpen(false)}>Prepare conversion</Link>
              )}
            </div>
          )}
        </div>
      </header>

      <section className="pipeline-card" aria-label="Project pipeline stages">
        <div className="pipeline-stepper">
          {pipelineSteps.map((step, index) => {
            const state = pipelineState[step.key]
            return (
              <span className="pipeline-item" key={step.key}>
                <span className={`pipeline-node pipeline-node--${state}`}>
                  {state === 'done' ? <Check size={13} /> : <span />}
                </span>
                <span>{step.label}</span>
                {index < pipelineSteps.length - 1 && <i />}
              </span>
            )
          })}
        </div>
      </section>

      <section className="project-overview-grid">
        <div className="project-main-column">
          <article className="workflow-card">
            <header>
              <p className="rf-eyebrow">{workflow.eyebrow}</p>
              <StatusPill label={project.statusLabel} tone={project.tone} />
            </header>
            <div>
              <h2>{workflow.title}</h2>
              <p>{workflow.body}</p>
            </div>
            <div className="workflow-flow" aria-label="Workflow from source input to editor">
              {['Source input', '2D/3D conversion', 'Editor'].map((label, index) => (
                <span className={index === workflow.activeIndex ? 'is-active' : index < workflow.activeIndex ? 'is-done' : ''} key={label}>
                  {index < workflow.activeIndex ? <Check size={13} /> : <i />}
                  {label}
                </span>
              ))}
            </div>
            <div className="workflow-actions">
              <Link className="rf-btn rf-btn--primary" to={workflow.primaryTo}>
                {workflow.primaryLabel}
                <ArrowRight size={15} />
              </Link>
              {workflow.secondaryTo && (
                <Link className="rf-btn" to={workflow.secondaryTo}>
                  {workflow.secondaryLabel}
                </Link>
              )}
            </div>
          </article>

          <article className="next-step-card">
            <p className="rf-eyebrow">Next step</p>
            <div>
              <h2>{workflow.nextTitle}</h2>
              <p>{workflow.nextBody}</p>
            </div>
            <Link className="rf-btn rf-btn--primary" to={workflow.primaryTo}>
              {workflow.primaryLabel}
              <ArrowRight size={15} />
            </Link>
          </article>
        </div>

        <aside className="project-side-column">
          <article className="summary-card">
            <header>
              <h2>Source images</h2>
              <span>{project.imageCount}</span>
              <Link to={routes.source(project.id)}>View all</Link>
            </header>
            <div className="source-count-card">
              <strong>{project.imageCount}</strong>
              <span>Registered source images</span>
              <Link className="rf-btn" to={routes.source(project.id)}>
                <Plus size={16} />
                Manage
              </Link>
            </div>
          </article>

          <article className="summary-card">
            <header>
              <h2>Conversion status</h2>
              <Link to={routes.status(project.id)}>Details</Link>
            </header>
            <div className="status-summary-row">
              <span className={`status-icon status-icon--${project.tone}`}>
                <Check size={16} />
              </span>
              <span>
                <strong>{project.status === 'succeeded' ? 'Completed' : project.statusLabel}</strong>
                <small>{project.updatedAtLabel} · ~4 min</small>
              </span>
            </div>
            <dl className="metric-dl">
              <dt>Candidate faces</dt><dd>12</dd>
              <dt>Openings</dt><dd>1 door · 2 windows</dd>
              <dt>Scale basis</dt><dd>Door height 2.04 m</dd>
            </dl>
          </article>
        </aside>
      </section>

      {project.status === 'created' && !projectReadyForEditor(project) && (
        <section className="empty-project-panel">
          <span className="create-icon"><Plus size={24} /></span>
          <div>
            <h2>Add photos to convert your room</h2>
            <p>Upload photos or start guided capture in the mobile app to run 2D/3D conversion.</p>
          </div>
          <div className="empty-actions">
            <Link className="rf-btn rf-btn--primary" to={routes.source(project.id)}>
              Upload photos
            </Link>
            <Link className="rf-btn" to={routes.source(project.id)}>
              Capture with app
            </Link>
          </div>
        </section>
      )}
    </ProductShell>
  )
}

function overviewWorkflow(project: WorkspaceProject) {
  if (projectReadyForEditor(project)) {
    return {
      eyebrow: 'Editor ready',
      title: 'Ready to continue in the editor',
      body: 'Open the editor directly using saved source images and project progress without re-entering inputs.',
      activeIndex: 2,
      primaryLabel: 'Open editor',
      primaryTo: routes.editor(project.id),
      secondaryLabel: 'Conversion status',
      secondaryTo: routes.status(project.id),
      nextTitle: 'Refine your room in the editor',
      nextBody: 'Adjust converted walls, floors, and openings directly, then place furniture in 2D and 3D.',
    }
  }

  if (project.imageCount > 0) {
    return {
      eyebrow: 'Conversion required',
      title: 'Source images are ready',
      body: 'Review input images on the source page, then proceed to conversion to run the OpenCV worker.',
      activeIndex: 1,
      primaryLabel: 'Review sources & convert',
      primaryTo: routes.source(project.id),
      secondaryLabel: project.latestJobId ? 'Conversion status' : undefined,
      secondaryTo: project.latestJobId ? routes.status(project.id) : undefined,
      nextTitle: 'Run 2D/3D conversion',
      nextBody: 'Monitor worker progress on the status page and continue to the editor once complete.',
    }
  }

  return {
    eyebrow: 'Source required',
    title: 'Add source images first',
    body: 'Upload photos on the source images page or use guided mobile capture to prepare conversion inputs.',
    activeIndex: 0,
    primaryLabel: 'Add source images',
    primaryTo: routes.source(project.id),
    secondaryLabel: undefined,
    secondaryTo: undefined,
    nextTitle: 'Add photos to convert your room',
    nextBody: 'Once photos are added, run the OpenCV worker from the 2D/3D conversion screen.',
  }
}
