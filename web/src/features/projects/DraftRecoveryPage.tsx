import { AlertTriangle, Check, Cloud, RefreshCw, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { ProductShell } from '../../components/shell/ProductShell'
import { StatePanel } from '../../components/ui/StatePanel'
import { StatusPill } from '../../components/ui/StatusPill'
import { demoProjectId, routes } from '../../lib/routes'
import { useProject } from './projectRepository'

const recoveryRows = [
  ['Local draft', '2m ago', 'Edit state saved in IndexedDB', 'available'],
  ['Cloud save', '5m ago', 'Firestore layout state', 'synced'],
  ['Last export', '2d ago', 'PNG floor plan artifact', 'synced'],
] as const

export function DraftRecoveryPage() {
  const projectId = useParams().projectId ?? demoProjectId
  const navigate = useNavigate()
  const { project, status, error } = useProject(projectId)
  const [resolution, setResolution] = useState<'local' | 'cloud' | null>(null)

  if (!project && status === 'loading') {
    return <StatePanel eyebrow="Recovery" title="Loading recovery status" body="Checking local draft and cloud save states." />
  }

  if (!project) {
    return (
      <StatePanel
        eyebrow="Recovery"
        title="Project not found"
        body={error ?? 'The requested project does not exist or your account does not have access.'}
        action={<Link className="rf-btn rf-btn--primary" to={routes.projects}>Back to projects</Link>}
      />
    )
  }

  function resolveDraft(nextResolution: 'local' | 'cloud') {
    setResolution(nextResolution)
    window.setTimeout(() => navigate(`${routes.editor(project!.id)}?recovered=${nextResolution}`), 650)
  }

  return (
    <ProductShell active="recovery" project={project}>
      <header className="page-head">
        <div>
          <p className="rf-eyebrow">Draft recovery</p>
          <h1>Recovery</h1>
          <p>Compare editor autosave, local draft, and cloud save states and recover changes.</p>
        </div>
        <Link className="rf-btn rf-btn--primary" to={routes.editor(project.id)}>
          Back to editor
        </Link>
      </header>

      <section className="recovery-grid">
        <article className="summary-card recovery-primary-card">
          <span><AlertTriangle size={24} /></span>
          <div>
            <StatusPill label="Recoverable" tone="warning" />
            <h2>Your local draft is newer than the cloud save</h2>
            <p>Recovering opens the editor from the local draft and syncs to Firestore layout state when saved.</p>
            {resolution && (
              <p className="recovery-result">
                {resolution === 'local' ? 'Applying local draft. Opening editor...' : 'Keeping cloud save. Opening editor...'}
              </p>
            )}
          </div>
          <div className="recovery-actions">
            <button className="rf-btn rf-btn--primary" type="button" onClick={() => resolveDraft('local')} disabled={resolution !== null}>
              <RotateCcw size={15} />
              {resolution === 'local' ? 'Recovering' : 'Recover local draft'}
            </button>
            <button className="rf-btn" type="button" onClick={() => resolveDraft('cloud')} disabled={resolution !== null}>
              <Cloud size={15} />
              {resolution === 'cloud' ? 'Keeping' : 'Keep cloud save'}
            </button>
          </div>
        </article>

        <article className="summary-card">
          <header><h2>Save state</h2><RefreshCw size={16} /></header>
          <ul className="recovery-list">
            {recoveryRows.map(([label, time, detail, state]) => (
              <li key={label}>
                <span className={`history-dot history-dot--${state === 'available' ? 'warning' : 'success'}`} />
                <strong>{label}</strong>
                <em>{time}</em>
                <small>{detail}</small>
              </li>
            ))}
          </ul>
        </article>

        <article className="summary-card">
          <header><h2>Sync policy</h2><Check size={16} /></header>
          <p>The editor does not use the Firebase SDK directly; the web app shell owns auth, saving, and recovery.</p>
          <dl className="metric-dl">
            <dt>Local storage</dt><dd>IndexedDB</dd>
            <dt>System of record</dt><dd>Firestore</dd>
            <dt>Export</dt><dd>PNG artifact</dd>
          </dl>
        </article>
      </section>
    </ProductShell>
  )
}
