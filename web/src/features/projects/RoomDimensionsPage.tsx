import { Check, DoorOpen, Ruler, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { ProductShell } from '../../components/shell/ProductShell'
import { StatePanel } from '../../components/ui/StatePanel'
import { StatusPill } from '../../components/ui/StatusPill'
import { demoProjectId, routes } from '../../lib/routes'
import { useProject } from './projectRepository'

export function RoomDimensionsPage() {
  const projectId = useParams().projectId ?? demoProjectId
  const { project, status, error } = useProject(projectId)
  const [dimensions, setDimensions] = useState({
    width: '5.20',
    depth: '6.00',
    height: '2.80',
    scaleBasis: 'Door height 2.04',
  })

  if (!project && status === 'loading') {
    return <StatePanel eyebrow="Room" title="Loading room dimensions" body="Checking saved metric room state and scale reference." />
  }

  if (!project) {
    return (
      <StatePanel
        eyebrow="Room"
        title="Project not found"
        body={error ?? 'The requested project does not exist or your account does not have access.'}
        action={<Link className="rf-btn rf-btn--primary" to={routes.projects}>Back to projects</Link>}
      />
    )
  }

  const hasDimensionEdits = dimensions.width !== '5.20' || dimensions.depth !== '6.00' || dimensions.height !== '2.80' || dimensions.scaleBasis !== 'Door height 2.04'
  const wallRows = [
    ['North wall', `${dimensions.width} m`, '1 window'],
    ['East wall', `${dimensions.depth} m`, '1 window'],
    ['South wall', `${dimensions.width} m`, '1 door'],
    ['West wall', `${dimensions.depth} m`, 'No openings'],
  ] as const

  function updateDimension(key: keyof typeof dimensions, value: string) {
    setDimensions((current) => ({ ...current, [key]: value }))
  }

  return (
    <ProductShell active="room" project={project}>
      <header className="page-head">
        <div>
          <p className="rf-eyebrow">Metric room</p>
          <h1>Room dimensions</h1>
          <p>Reference dimensions in meters shared between source images and reconstruction results.</p>
        </div>
        <div className="workspace-toolbar">
          <StatusPill label="meters" tone="accent" />
          <Link className="rf-btn rf-btn--primary" to={routes.source(project.id)}>
            Go to source images
          </Link>
        </div>
      </header>

      {hasDimensionEdits && (
        <section className="data-notice">
          <strong>Dimensions updated</strong>
          <span>Your inputs are reflected in the floor plan preview and wall lengths below.</span>
        </section>
      )}

      <section className="room-dimension-grid">
        <article className="summary-card room-canvas-card">
          <header>
            <h2>Floor plan reference</h2>
            <StatusPill label={`${dimensions.width} x ${dimensions.depth} m`} tone="success" />
          </header>
          <div className="room-plan-preview" aria-label="Room dimension floor plan">
            <svg viewBox="0 0 520 600" aria-hidden="true">
              <rect x="20" y="20" width="480" height="560" rx="8" />
              <line x1="160" y1="20" x2="300" y2="20" />
              <path d="M20 430a110 110 0 0 0 110 110" />
              <text x="260" y="55">{dimensions.width} m</text>
              <text x="462" y="308" transform="rotate(90 462 308)">{dimensions.depth} m</text>
            </svg>
          </div>
        </article>

        <aside className="room-side-stack">
          <article className="summary-card">
            <header><h2>Reference dimensions</h2><Ruler size={16} /></header>
            <div className="dimension-field-grid">
              <label><span>Width</span><input value={dimensions.width} onChange={(event) => updateDimension('width', event.currentTarget.value)} /><small>m</small></label>
              <label><span>Depth</span><input value={dimensions.depth} onChange={(event) => updateDimension('depth', event.currentTarget.value)} /><small>m</small></label>
              <label><span>Ceiling</span><input value={dimensions.height} onChange={(event) => updateDimension('height', event.currentTarget.value)} /><small>m</small></label>
              <label><span>Scale basis</span><input value={dimensions.scaleBasis} onChange={(event) => updateDimension('scaleBasis', event.currentTarget.value)} /><small>m</small></label>
            </div>
          </article>

          <article className="summary-card">
            <header><h2>Walls & openings</h2><DoorOpen size={16} /></header>
            <ul className="wall-list">
              {wallRows.map(([label, length, openings]) => (
                <li key={label}>
                  <span><Check size={14} /></span>
                  <strong>{label}</strong>
                  <em>{length}</em>
                  <small>{openings}</small>
                </li>
              ))}
            </ul>
          </article>

          <article className="app-guide-card">
            <span><Smartphone size={20} /></span>
            <div>
              <strong>Supplement with mobile app capture</strong>
              <p>If measurements are incomplete, fill missing angles using guided mobile capture.</p>
            </div>
            <a href={`roomforge://projects/${project.id}/capture`}>Open</a>
          </article>
        </aside>
      </section>
    </ProductShell>
  )
}
