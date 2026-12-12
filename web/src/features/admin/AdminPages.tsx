import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  FileText,
  List,
  RefreshCw,
  Shield,
  X,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { Brand } from '../../components/shell/Brand'
import { ThemeToggle } from '../../components/shell/ThemeToggle'
import { StatusPill } from '../../components/ui/StatusPill'

type AdminJobStatus = 'completed' | 'processing' | 'review_required' | 'failed' | 'queued'

type AdminJob = {
  id: string
  project: string
  user: string
  status: AdminJobStatus
  progress: string
  startedAt: string
}

const adminJobs: AdminJob[] = [
  { id: 'J-2061', project: 'Bedroom Wing A', user: 'kim@studio.co', status: 'processing', progress: '62%', startedAt: 'Just now' },
  { id: 'J-2060', project: 'Office Meeting Room', user: 'lee@acme.io', status: 'review_required', progress: 'Low overlap', startedAt: '3m ago' },
  { id: 'J-2059', project: 'Living Room Renovation', user: 'sy00nb7907', status: 'completed', progress: '4m 12s', startedAt: '12m ago' },
  { id: 'J-2058', project: 'Studio Apartment', user: 'park@home.kr', status: 'failed', progress: 'Alignment', startedAt: '20m ago' },
  { id: 'J-2057', project: 'Balcony Extension', user: 'sy00nb7907', status: 'completed', progress: '3m 48s', startedAt: '34m ago' },
  { id: 'J-2056', project: 'Kitchen Remodel', user: 'choi@reno.kr', status: 'queued', progress: 'Queue #3', startedAt: '1h ago' },
]

const auditRows = [
  ['10:42:18', 'sy00nb7907', 'job.retry', '#J-2058', 'Succeeded', 'rcpt_9f2a31'],
  ['10:42:05', 'sy00nb7907', 'job.retry.request', '#J-2058', 'Succeeded', 'rcpt_9f2a30'],
  ['10:31:50', 'kim@studio.co', 'job.create', '#J-2061', 'Succeeded', '—'],
  ['10:24:11', 'guest@x.io', 'admin.access', '/admin', 'Denied', 'rcpt_9f29c7'],
  ['10:18:02', 'system', 'job.failed', '#J-2058', '—', '—'],
]

const job = adminJobs.find((item) => item.id === 'J-2058') ?? adminJobs[3]

export function AdminDashboardPage() {
  return (
    <AdminLayout active="dashboard">
      <header className="page-head">
        <div>
          <p className="rf-eyebrow admin-eyebrow">Operations</p>
          <h1>Dashboard</h1>
          <p>Monitor reconstruction queue, failure rate, and recent jobs from an operator view.</p>
        </div>
        <div className="workspace-toolbar">
          <button className="rf-btn" type="button">Last 24 hours</button>
          <button className="rf-btn" type="button"><RefreshCw size={15} />Refresh</button>
        </div>
      </header>

      <section className="admin-kpi-grid">
        {[
          ['Queued', '8', 'In queue', 'muted'],
          ['Processing', '4', 'Workers active', 'accent'],
          ['Completed today', '126', '+18%', 'success'],
          ['Failed · 24h', '4', '3.1% error rate', 'danger'],
        ].map(([label, value, detail, tone]) => (
          <article className="admin-card admin-kpi" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small className={`admin-tone-${tone}`}>{detail}</small>
          </article>
        ))}
      </section>

      <section className="admin-dashboard-grid">
        <AdminTableCard title="Recent jobs" link={<Link to="/admin/jobs">View all →</Link>} jobs={adminJobs.slice(0, 5)} compact />
        <aside className="admin-side-stack">
          <article className="admin-card">
            <header className="admin-card-head"><h2>Last 7 days throughput</h2><span>Completed jobs</span></header>
            <div className="admin-bar-chart">
              {[88, 102, 76, 119, 95, 134, 126].map((value, index, all) => (
                <span key={index}>
                  <i style={{ height: `${Math.round(value / Math.max(...all) * 100)}%` }} />
                  <small>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index]}</small>
                </span>
              ))}
            </div>
          </article>
          <SystemHealthCard />
          <article className="admin-attention">
            <div><AlertTriangle size={16} /><strong>Jobs needing attention</strong><span>3</span></div>
            <p>2 failed · 1 retry limit exceeded. Inspect them in the job list.</p>
            <Link to="/admin/jobs">View failed jobs <ArrowRight size={13} /></Link>
          </article>
        </aside>
      </section>
    </AdminLayout>
  )
}

export function AdminJobsPage() {
  return (
    <AdminLayout active="jobs">
      <header className="page-head">
        <div>
          <p className="rf-eyebrow admin-eyebrow">Job Operations</p>
          <h1>Jobs</h1>
          <p>Browse reconstruction jobs and retry failed jobs after authorization verification.</p>
        </div>
      </header>
      <div className="admin-tabs">
        {['All 142', 'Queued 8', 'Processing 4', 'Needs review 6', 'Completed 118', 'Failed 6'].map((tab, index) => (
          <button className={index === 0 ? 'is-active' : ''} key={tab} type="button">{tab}</button>
        ))}
      </div>
      <AdminTableCard title="Job list" jobs={adminJobs} />
      <p className="admin-footnote"><Shield size={14} />Retry and audit actions run through a Callable Function after permission verification.</p>
    </AdminLayout>
  )
}

export function AdminJobDetailPage() {
  const jobId = useParams().jobId ?? job.id
  return (
    <AdminLayout active="jobs" crumb={jobId}>
      <header className="page-head">
        <div>
          <p className="rf-eyebrow admin-eyebrow">Job Detail</p>
          <h1>#{jobId}</h1>
          <p>{job.project} · {job.user} · Inspecting alignment failure.</p>
        </div>
        <div className="workspace-toolbar">
          <Link className="rf-btn" to={`/admin/jobs/${jobId}/audit`}><FileText size={15} />Audit</Link>
          <Link className="rf-btn rf-btn--admin" to={`/admin/jobs/${jobId}/retry`}><RefreshCw size={15} />Retry</Link>
        </div>
      </header>
      <section className="admin-detail-grid">
        <article className="admin-card">
          <header className="admin-card-head"><h2>Reconstruction stages</h2><StatusPill label="failed" tone="danger" /></header>
          <ul className="admin-step-list">
            {['Upload validation', 'Feature extraction'].map((step) => <li className="is-done" key={step}><Check size={14} />{step}</li>)}
            <li className="is-failed"><X size={14} />Camera alignment <span>Insufficient overlap</span></li>
            {['Point cloud', 'Mesh & plane extraction', 'Candidate geometry'].map((step) => <li key={step}><Clock size={14} />{step}</li>)}
          </ul>
        </article>
        <article className="admin-card admin-log-card">
          <header className="admin-card-head"><h2>Logs</h2><span>RECON_OVERLAP</span></header>
          <pre>{`12:04:21 INFO  Validated 18 uploaded images
12:04:48 INFO  Feature extraction complete
12:06:02 WARN  Adjacent view overlap 38%
12:06:13 ERROR Alignment failed to converge
12:06:13 ERROR status=failed`}</pre>
        </article>
        <article className="admin-card">
          <h2>Job metadata</h2>
          <dl className="metric-dl">
            <dt>User</dt><dd>{job.user}</dd>
            <dt>Project</dt><dd>{job.project}</dd>
            <dt>Retries</dt><dd>1 / 3</dd>
            <dt>Worker</dt><dd>worker-03</dd>
          </dl>
        </article>
        <article className="admin-card">
          <header className="admin-card-head"><h2>Recent activity</h2><Link to={`/admin/jobs/${jobId}/audit`}>Full audit →</Link></header>
          <AuditTimeline compact />
        </article>
      </section>
    </AdminLayout>
  )
}

export function AdminJobRetryPage() {
  const jobId = useParams().jobId ?? job.id
  return (
    <AdminLayout active="jobs" crumb={`${jobId} retry`}>
      <div className="admin-modal-backdrop">
        <section className="admin-modal" role="dialog" aria-modal="true" aria-label="Retry job">
          <header>
            <span><RefreshCw size={20} /></span>
            <div><h1>Retry job</h1><p>#{jobId} · {job.project}</p></div>
            <Link to={`/admin/jobs/${jobId}`} aria-label="Close"><X size={18} /></Link>
          </header>
          <div className="admin-modal-body">
            <p>The original job is preserved and a linked retry job is queued. The outcome and reason are recorded in the audit log.</p>
            <label>
              <span>Reason</span>
              <textarea defaultValue="Alignment failed — reprocess after addressing low overlap" />
            </label>
            <div className="retry-option is-active"><Check size={15} /><strong>Retry with same settings</strong></div>
            <div className="retry-option"><Clock size={15} /><strong>Retry with adjusted settings</strong></div>
          </div>
          <footer>
            <Link className="rf-btn" to={`/admin/jobs/${jobId}`}>Cancel</Link>
            <button className="rf-btn rf-btn--admin" type="button"><RefreshCw size={15} />Create retry job</button>
          </footer>
        </section>
      </div>
    </AdminLayout>
  )
}

export function AdminJobAuditPage() {
  const jobId = useParams().jobId ?? job.id
  return (
    <AdminLayout active="jobs" crumb={`${jobId} audit`}>
      <header className="page-head">
        <div>
          <p className="rf-eyebrow admin-eyebrow">Job Audit</p>
          <h1>Job audit #{jobId}</h1>
          <p>Privileged actions are recorded immutably with a receipt ID.</p>
        </div>
        <Link className="rf-btn" to={`/admin/jobs/${jobId}`}><ArrowLeft size={15} />Back to job</Link>
      </header>
      <article className="admin-card">
        <AuditTimeline />
      </article>
    </AdminLayout>
  )
}

export function AdminAuditPage() {
  return (
    <AdminLayout active="audit">
      <header className="page-head">
        <div>
          <p className="rf-eyebrow admin-eyebrow">Global Audit</p>
          <h1>Audit log</h1>
          <p>Inspect admin permissions, retries, and job transition events in chronological order.</p>
        </div>
      </header>
      <div className="admin-tabs">
        {['All', 'Permissions', 'Jobs', 'Retries', 'Denied'].map((tab, index) => (
          <button className={index === 0 ? 'is-active' : ''} key={tab} type="button">{tab}</button>
        ))}
      </div>
      <article className="admin-card admin-table-card">
        <table className="admin-table">
          <thead><tr><th>Time</th><th>Actor</th><th>Event</th><th>Target</th><th>Result</th><th>Receipt</th></tr></thead>
          <tbody>
            {auditRows.map((row) => (
              <tr key={row.join('-')}>{row.map((cell) => <td key={cell}>{cell}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </article>
    </AdminLayout>
  )
}

export function AdminAccessDeniedPage() {
  return (
    <main className="access-denied-page">
      <header><Brand /><div className="top-actions"><ThemeToggle /></div></header>
      <section>
        <span><Shield size={28} /></span>
        <p className="rf-eyebrow admin-eyebrow">Access denied</p>
        <h1>Admin permission required</h1>
        <p>Only Home Decor operations admins can access this page. Your current account does not have an admin role.</p>
        <Link className="rf-btn rf-btn--primary" to="/projects">Back to projects</Link>
      </section>
    </main>
  )
}

function AdminLayout({ active, crumb, children }: { active: 'dashboard' | 'jobs' | 'audit'; crumb?: string; children: React.ReactNode }) {
  return (
    <main className="admin-page">
      <header className="admin-topbar">
        <Brand />
        <nav className="top-crumb">
          <Link to="/admin">Admin</Link>
          {crumb && <span>/</span>}
          {crumb && <span>{crumb}</span>}
        </nav>
        <div className="top-actions">
          <StatusPill label="admin required" tone="warning" />
          <ThemeToggle />
          <button className="account-avatar" type="button" aria-label="Account">SY</button>
        </div>
      </header>
      <aside className="admin-sidebar" aria-label="Admin navigation">
        <p className="nav-grouptitle">Operations</p>
        <Link className={`nav-link ${active === 'dashboard' ? 'is-active' : ''}`} to="/admin"><Shield size={17} />Dashboard</Link>
        <Link className={`nav-link ${active === 'jobs' ? 'is-active' : ''}`} to="/admin/jobs"><List size={17} />Jobs <span className="nav-badge">142</span></Link>
        <Link className={`nav-link ${active === 'audit' ? 'is-active' : ''}`} to="/admin/audit"><FileText size={17} />Audit log</Link>
        <div className="mobile-handoff">
          <div className="mobile-handoff-title"><Shield size={15} />Permission boundary</div>
          <p>Admin APIs enforce Callable Function and Security Rules checks separate from standard user permissions.</p>
        </div>
      </aside>
      <section className="admin-main">
        <div className="admin-content">{children}</div>
      </section>
    </main>
  )
}

function AdminTableCard({ title, link, jobs, compact = false }: { title: string; link?: React.ReactNode; jobs: AdminJob[]; compact?: boolean }) {
  return (
    <article className="admin-card admin-table-card">
      <header className="admin-card-head"><h2>{title}</h2>{link}</header>
      <table className="admin-table">
        <thead><tr><th>Job ID</th><th>Project</th>{!compact && <th>User</th>}<th>Status</th><th>{compact ? 'Time' : 'Progress / Duration'}</th>{!compact && <th>Actions</th>}</tr></thead>
        <tbody>{jobs.map((item) => <AdminJobRow compact={compact} job={item} key={item.id} />)}</tbody>
      </table>
    </article>
  )
}

function AdminJobRow({ job: item, compact }: { job: AdminJob; compact: boolean }) {
  return (
    <tr>
      <td><Link to={`/admin/jobs/${item.id}`}>#{item.id}</Link></td>
      <td>{item.project}</td>
      {!compact && <td>{item.user}</td>}
      <td><JobBadge status={item.status} /></td>
      <td>{compact ? item.startedAt : item.progress}</td>
      {!compact && (
        <td>
          {item.status === 'failed' && <Link className="admin-action admin-action--primary" to={`/admin/jobs/${item.id}/retry`}>Retry</Link>}
          <Link className="admin-action" to={`/admin/jobs/${item.id}`}>Details</Link>
        </td>
      )}
    </tr>
  )
}

function JobBadge({ status }: { status: AdminJobStatus }) {
  const map: Record<AdminJobStatus, { label: string; tone: 'success' | 'accent' | 'warning' | 'danger' | 'muted' }> = {
    completed: { label: 'Completed', tone: 'success' },
    processing: { label: 'Processing', tone: 'accent' },
    review_required: { label: 'Needs review', tone: 'warning' },
    failed: { label: 'Failed', tone: 'danger' },
    queued: { label: 'Queued', tone: 'muted' },
  }
  return <StatusPill label={map[status].label} tone={map[status].tone} />
}

function SystemHealthCard() {
  return (
    <article className="admin-card">
      <h2>System health</h2>
      <ul className="admin-health">
        {[
          ['Reconstruction workers', 'Healthy · 4/4', 'success'],
          ['Queue depth', '8 queued', 'success'],
          ['Average runtime', '4m 21s ↑', 'warning'],
          ['24h error rate', '3.1%', 'success'],
        ].map(([label, value, tone]) => (
          <li key={label}><span className={`history-dot history-dot--${tone === 'warning' ? 'warning' : 'success'}`} />{label}<strong>{value}</strong></li>
        ))}
      </ul>
    </article>
  )
}

function AuditTimeline({ compact = false }: { compact?: boolean }) {
  const rows = [
    ['Retry job created', 'admin · sy00nb7907', 'Just now', 'Created linked retry #J-2062 · same settings', 'rcpt_9f2a31'],
    ['Retry requested', 'admin · sy00nb7907', '1m ago', 'Reason: Alignment failed — reprocess after addressing low overlap', 'rcpt_9f2a30'],
    ['Job failed', 'system', '20m ago', 'RECON_OVERLAP · Camera alignment failed', '—'],
    ['Processing started', 'worker-03', '22m ago', 'Started reconstruction after validating 18 uploads', '—'],
  ]
  return (
    <ol className={`audit-timeline ${compact ? 'is-compact' : ''}`}>
      {rows.map(([title, who, at, detail, receipt]) => (
        <li key={`${title}-${at}`}>
          <span />
          <div>
            <strong>{title}</strong>
            <small>{who} · {at}</small>
            {!compact && <p>{detail}</p>}
            {!compact && <em>{receipt}</em>}
          </div>
        </li>
      ))}
    </ol>
  )
}
