import { AlertTriangle, ArrowRight, Check, RotateCcw, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { ProductShell } from '../../components/shell/ProductShell'
import { StatePanel } from '../../components/ui/StatePanel'
import { demoProjectId, routes } from '../../lib/routes'
import { useAuth } from '../auth/AuthProvider'
import { useLatestOpenCvResultPayload } from '../editor/editorOpenCvResults'
import { useLatestSceneUnderstandingResultPayload } from '../editor/editorSceneUnderstandingResults'
import { useEditorSourceImagePayload } from '../editor/editorSourceImages'
import { reconstructionSteps, type ReconstructionStep } from '../projects/projectData'
import { useProject, useProjectRoomDimensions } from '../projects/projectRepository'
import {
  openCvConversionStageOrder,
  useOpenCvConversionWorker,
  type OpenCvConversionState,
} from './openCvConversionWorker'

export function ReconstructionStatusPage() {
  const projectId = useParams().projectId ?? demoProjectId
  const [searchParams] = useSearchParams()
  const auth = useAuth()
  const { project, status, error } = useProject(projectId)
  const [statusOverride, setStatusOverride] = useState<string | null>(null)
  const [showLogs, setShowLogs] = useState(false)
  const requestedConversion = searchParams.get('convert') === '1'
  const requestedJobId = searchParams.get('job')
  const forceConversion = searchParams.get('rerun') === '1'
  const conversionProject = useMemo(
    () =>
      project && requestedConversion && requestedJobId
        ? { ...project, latestJobId: requestedJobId, status: 'created' as const }
        : project,
    [project, requestedConversion, requestedJobId],
  )
  const effectiveStatus = statusOverride ?? conversionProject?.status
  const roomDimensionsState = useProjectRoomDimensions(project?.id)
  const sourceImageState = useEditorSourceImagePayload(conversionProject)
  const openCvResultState = useLatestOpenCvResultPayload(project)
  const sceneUnderstandingResultState = useLatestSceneUnderstandingResultPayload(project)
  const conversionDataLoading =
    openCvResultState.status === 'loading' ||
    sceneUnderstandingResultState.status === 'loading' ||
    roomDimensionsState.status === 'loading'
  const hasExistingConversionData =
    openCvResultState.status === 'ready' ||
    sceneUnderstandingResultState.status === 'ready'
  const isConversionActive =
    effectiveStatus === 'created' &&
    requestedConversion &&
    !conversionDataLoading &&
    (forceConversion || !hasExistingConversionData)
  const conversion = useOpenCvConversionWorker({
    active: isConversionActive,
    ownerUid: auth.status === 'signed-in' ? auth.user.uid : undefined,
    project: conversionProject,
    roomDimensions:
      roomDimensionsState.status === 'ready' ? roomDimensionsState.dimensions : undefined,
    sourceImageState,
  })

  if (!project && status === 'loading') {
    return <StatePanel eyebrow="Conversion" title="Loading conversion status" body="Checking the latest job status and execution history." />
  }

  if (!project) {
    return (
      <StatePanel
        eyebrow="Conversion"
        title="Project not found"
        body={error ?? 'The requested project does not exist or your account does not have access.'}
        action={<Link className="rf-btn rf-btn--primary" to={routes.projects}>Back to projects</Link>}
      />
    )
  }

  const isComplete = effectiveStatus === 'succeeded'

  return (
    <ProductShell active="status" project={project}>
      <header className="page-head">
        <div>
          <h1>2D/3D conversion</h1>
          <p>Preparing spatial data from your source images for use in the editor.</p>
        </div>
        {isComplete && (
          <Link className="rf-btn" to={routes.source(project.id)}>
            <RotateCcw size={15} />
            Re-run conversion
          </Link>
        )}
      </header>

      <StatusHero
        conversion={conversion}
        conversionDataLoading={effectiveStatus === 'created' && conversionDataLoading}
        existingConversionLabel={existingConversionLabel(
          openCvResultState.status,
          sceneUnderstandingResultState.status,
        )}
        hasExistingConversionData={hasExistingConversionData}
        isConversionActive={isConversionActive}
        projectStatus={effectiveStatus}
        projectId={project.id}
        onCancel={() => {
          conversion.cancel()
          setStatusOverride('cancelled')
        }}
      />

      <section className="status-grid">
        <article className="summary-card status-steps-card">
          <h2>Conversion steps</h2>
          <ul className="status-steps">
            {stepsFor(effectiveStatus, conversion, isConversionActive, hasExistingConversionData).map((step) => (
              <StatusStepRow key={step.label} step={step} />
            ))}
          </ul>
        </article>

        <aside className="status-side-column">
          {isComplete && (
            <article className="summary-card">
              <h2>Conversion summary</h2>
              <dl className="metric-dl">
                <dt>Images used</dt><dd>17 / 18</dd>
                <dt>Candidate faces</dt><dd>12</dd>
                <dt>Openings</dt><dd>1 door · 2 windows</dd>
                <dt>Scale basis</dt><dd>Door height 2.04 m</dd>
                <dt>Point count</dt><dd>1.2M</dd>
              </dl>
            </article>
          )}
          <article className="summary-card">
            <h2>Current conversion</h2>
            <ul className="history-list">
              <li>
                <span className={`history-dot ${conversion.status === 'complete' ? 'history-dot--success' : ''}`} />
                <strong>{currentConversionTitle({
                  conversionDataLoading,
                  hasExistingConversionData,
                  isConversionActive,
                  phaseLabel: conversion.phaseLabel,
                })}</strong>
                <span>{project.imageCount} images · {currentConversionDetail({
                  conversionDataLoading,
                  hasExistingConversionData,
                  isConversionActive,
                  conversionDetail: conversion.detail,
                })}</span>
                <small>{isConversionActive ? `${conversion.progress}%` : project.statusLabel}</small>
              </li>
              <li>
                <span className={`history-dot ${sourceImageState.status === 'ready' ? 'history-dot--success' : ''}`} />
                <strong>Source sync</strong>
                <span>{sourceImageStatusLabel(sourceImageState.status, project.latestSourceImageId)}</span>
                <button className="inline-action" type="button" onClick={() => setShowLogs((open) => !open)}>Logs</button>
              </li>
            </ul>
          </article>
          {showLogs && (
            <article className="summary-card" id="logs">
              <h2>Conversion logs</h2>
              <ul className="reconstruction-log">
                <li><strong>source_images</strong><span>{sourceImageStatusLabel(sourceImageState.status, project.latestSourceImageId)}</span></li>
                <li><strong>stored_results</strong><span>{existingConversionLabel(openCvResultState.status, sceneUnderstandingResultState.status)}</span></li>
                <li><strong>opencv_worker</strong><span>{conversion.phaseLabel} · {conversion.detail}</span></li>
                <li><strong>result</strong><span>{conversionResultLabel(conversion)}</span></li>
              </ul>
            </article>
          )}
        </aside>
      </section>
    </ProductShell>
  )
}

function StatusHero({
  conversion,
  conversionDataLoading,
  existingConversionLabel,
  hasExistingConversionData,
  isConversionActive,
  projectStatus,
  projectId,
  onCancel,
}: {
  conversion: OpenCvConversionState
  conversionDataLoading: boolean
  existingConversionLabel: string
  hasExistingConversionData: boolean
  isConversionActive: boolean
  projectStatus: string | undefined
  projectId: string
  onCancel: () => void
}) {
  if (projectStatus === 'processing' || projectStatus === 'retrying' || projectStatus === 'uploading') {
    return (
      <section className="status-hero status-hero--accent">
        <span className="status-hero-icon is-spinning"><RotateCcw size={24} /></span>
        <div>
          <h2>Converting to 2D/3D · 62%</h2>
          <p>Preparing spatial candidate data.</p>
        </div>
        <button className="rf-btn" type="button" onClick={onCancel}>Cancel</button>
        <span className="hero-progress"><span style={{ width: '62%' }} /></span>
      </section>
    )
  }

  if (projectStatus === 'cancelled') {
    return (
      <section className="status-hero status-hero--danger">
        <span className="status-hero-icon"><X size={24} /></span>
        <div>
          <h2>Conversion cancelled</h2>
          <p>Stopped the running job. Update your source images and run conversion again.</p>
        </div>
        <Link className="rf-btn rf-btn--primary" to={routes.source(projectId)}>
          <RotateCcw size={15} />
          Retry conversion
        </Link>
      </section>
    )
  }

  if (projectStatus === 'created') {
    if (conversionDataLoading) {
      return (
        <section className="status-hero status-hero--accent">
          <span className="status-hero-icon is-spinning"><RotateCcw size={24} /></span>
          <div>
            <h2>Checking saved conversion data</h2>
            <p>If saved results exist, you can go straight to the editor without re-running the worker.</p>
          </div>
        </section>
      )
    }

    if (hasExistingConversionData && !isConversionActive) {
      return (
        <section className="status-hero status-hero--success">
          <span className="status-hero-icon"><Check size={24} /></span>
          <div>
            <h2>Saved conversion data available</h2>
            <p>{existingConversionLabel} Open the editor with these saved results without recomputing.</p>
          </div>
          <div className="status-hero-actions">
            <Link className="rf-btn rf-btn--primary" to={routes.editor(projectId)}>
              Continue with saved data
              <ArrowRight size={15} />
            </Link>
            <Link className="rf-btn" to={`${routes.status(projectId)}?convert=1&rerun=1`}>
              Re-run conversion
              <RotateCcw size={15} />
            </Link>
          </div>
        </section>
      )
    }

    if (isConversionActive) {
      const heroTone =
        conversion.status === 'failed'
          ? 'danger'
          : conversion.status === 'complete'
            ? 'success'
            : 'accent'
      const Icon = conversion.status === 'failed' ? AlertTriangle : conversion.status === 'complete' ? Check : RotateCcw
      const failedWithStoredData = conversion.status === 'failed' && hasExistingConversionData
      const completedOrRecoverable = conversion.status === 'complete' || failedWithStoredData
      return (
        <section className={`status-hero status-hero--${heroTone}`}>
          <span className={`status-hero-icon ${conversion.status === 'running' ? 'is-spinning' : ''}`}><Icon size={24} /></span>
          <div>
            <h2>
              {conversion.status === 'complete'
                ? 'Conversion complete'
                : conversion.status === 'failed'
                  ? 'Conversion failed'
                  : `${conversion.phaseLabel} · ${conversion.progress}%`}
            </h2>
            <p>
              {failedWithStoredData
                ? `${conversion.detail} Previously saved conversion data is preserved and can be opened in the editor.`
                : conversion.detail}
            </p>
          </div>
          {conversion.status === 'running' ? (
            <button className="rf-btn" type="button" onClick={onCancel}>Cancel</button>
          ) : (
            <Link className="rf-btn rf-btn--primary" to={completedOrRecoverable ? routes.editor(projectId) : routes.source(projectId)}>
              {failedWithStoredData
                ? 'Open editor with saved data'
                : conversion.status === 'failed'
                  ? 'Check sources'
                  : 'Open editor with results'}
              <ArrowRight size={15} />
            </Link>
          )}
          <span className="hero-progress"><span style={{ width: `${conversion.progress}%` }} /></span>
        </section>
      )
    }

    return (
      <section className="status-hero status-hero--accent">
        <span className="status-hero-icon"><RotateCcw size={24} /></span>
        <div>
          <h2>Ready to convert</h2>
          <p>Source images and room dimensions are linked. Start conversion to open the editor when complete.</p>
        </div>
        <Link className="rf-btn rf-btn--primary" to={`${routes.status(projectId)}?convert=1`}>
          Start 2D/3D conversion
          <ArrowRight size={15} />
        </Link>
      </section>
    )
  }

  if (projectStatus === 'review_required') {
    return (
      <section className="status-hero status-hero--danger">
        <span className="status-hero-icon"><AlertTriangle size={24} /></span>
        <div>
          <h2>Needs review</h2>
          <p>Conversion candidates were generated, but manual review is required. Check boundaries and candidates in the editor.</p>
        </div>
        <Link className="rf-btn rf-btn--primary" to={routes.editor(projectId)}>
          Open review
          <ArrowRight size={15} />
        </Link>
      </section>
    )
  }

  if (projectStatus === 'failed' || projectStatus === 'timeout') {
    return (
      <section className="status-hero status-hero--danger">
        <span className="status-hero-icon"><AlertTriangle size={24} /></span>
        <div>
          <h2>Conversion failed</h2>
          <p>Insufficient overlap was found during camera alignment. Capture additional angles and retry.</p>
        </div>
        <Link className="rf-btn rf-btn--primary" to={routes.source(projectId)}>
          <RotateCcw size={15} />
          Retry
        </Link>
      </section>
    )
  }

  if (projectStatus === 'succeeded') {
    return (
      <section className="status-hero status-hero--success">
        <span className="status-hero-icon"><Check size={24} /></span>
        <div>
          <h2>Conversion complete</h2>
          <p>Your editable 2D/3D room space is ready.</p>
        </div>
        <Link className="rf-btn rf-btn--primary" to={routes.editor(projectId)}>
          Open editor
          <ArrowRight size={15} />
        </Link>
      </section>
    )
  }

  return (
    <section className="status-hero status-hero--accent">
      <span className="status-hero-icon"><RotateCcw size={24} /></span>
      <div>
        <h2>Checking conversion status</h2>
        <p>Loading the latest job status before displaying the next step.</p>
      </div>
    </section>
  )
}

function StatusStepRow({ step }: { step: ReconstructionStep }) {
  return (
    <li className={`status-step status-step--${step.state}`}>
      <span>
        {step.state === 'done' && <Check size={14} />}
        {step.state === 'failed' && <X size={14} />}
        {step.state === 'active' && <RotateCcw size={14} />}
      </span>
      <strong>{step.label}</strong>
      {step.note && <small>{step.note}</small>}
    </li>
  )
}

function sourceImageStatusLabel(status: string, latestSourceImageId?: string) {
  if (status === 'ready') return 'Latest image bytes and metadata are ready for worker input.'
  if (status === 'loading') return 'Loading latest source image from Storage.'
  if (status === 'error') return 'Failed to sync source images.'
  if (latestSourceImageId) return 'Latest image metadata is linked; waiting for image bytes.'
  return 'Waiting for source images to convert.'
}

function conversionResultLabel(conversion: OpenCvConversionState) {
  if (conversion.status === 'complete') {
    const confidence = typeof conversion.confidence === 'number'
      ? ` · confidence ${conversion.confidence.toFixed(2)}`
      : ''
    return `${conversion.qualityStatus ?? 'quality unknown'}${confidence} · ${conversion.persistence?.label ?? 'Checking save state'}`
  }
  if (conversion.status === 'failed') {
    return conversion.detail
  }
  return 'Waiting for OpenCV results.'
}

function existingConversionLabel(openCvStatus: string, sceneStatus: string): string {
  if (openCvStatus === 'ready' && sceneStatus === 'ready') {
    return 'Saved OpenCV outline and auto-placement draft found.'
  }
  if (sceneStatus === 'ready') {
    return 'Saved auto-placement draft found.'
  }
  if (openCvStatus === 'ready') {
    return 'Saved OpenCV outline result found.'
  }
  if (openCvStatus === 'loading' || sceneStatus === 'loading') {
    return 'Checking saved conversion results.'
  }
  if (openCvStatus === 'error' || sceneStatus === 'error') {
    return 'Some errors occurred while checking saved conversion results.'
  }
  return 'No saved conversion results found.'
}

function currentConversionTitle({
  conversionDataLoading,
  hasExistingConversionData,
  isConversionActive,
  phaseLabel,
}: {
  conversionDataLoading: boolean
  hasExistingConversionData: boolean
  isConversionActive: boolean
  phaseLabel: string
}) {
  if (isConversionActive) return phaseLabel
  if (conversionDataLoading) return 'Checking saved results'
  if (hasExistingConversionData) return 'Saved results available'
  return 'Waiting for conversion'
}

function currentConversionDetail({
  conversionDataLoading,
  hasExistingConversionData,
  isConversionActive,
  conversionDetail,
}: {
  conversionDataLoading: boolean
  hasExistingConversionData: boolean
  isConversionActive: boolean
  conversionDetail: string
}) {
  if (isConversionActive) return conversionDetail
  if (conversionDataLoading) return 'Checking for existing conversion results before running the worker.'
  if (hasExistingConversionData) return 'Open the editor directly with saved conversion results.'
  return 'Waiting for source images and job status.'
}

function stepsFor(
  status: string | undefined,
  conversion: OpenCvConversionState,
  isConversionActive = false,
  hasExistingConversionData = false,
): ReconstructionStep[] {
  if (status === 'created') {
    if (hasExistingConversionData && !isConversionActive) {
      return openCvConversionStageOrder.map((step) => ({
        label: step.label,
        state: 'done',
        note: 'Saved',
      }))
    }

    if (!isConversionActive) {
      return openCvConversionStageOrder.map((step, index) => ({
        label: step.label,
        state: index === 0 ? 'active' : 'pending',
        note: index === 0 ? 'Waiting' : `${step.progress}%`,
      }))
    }

    const activeStage = conversion.failedStage ?? conversion.stage
    const activeIndex = Math.max(
      0,
      openCvConversionStageOrder.findIndex((step) => step.stage === activeStage),
    )
    return openCvConversionStageOrder.map((step, index) => {
      if (conversion.status === 'complete' || index < activeIndex) {
        return { label: step.label, state: 'done', note: `${step.progress}%` }
      }
      if (index === activeIndex) {
        return {
          label: step.label,
          state: conversion.status === 'failed' ? 'failed' : 'active',
          note: conversion.status === 'failed' ? 'Failed' : `${conversion.progress}%`,
        }
      }
      return { label: step.label, state: 'pending', note: `${step.progress}%` }
    })
  }

  if (status === 'processing' || status === 'retrying' || status === 'uploading') {
    return openCvConversionStageOrder.map((step, index) => {
      if (index === 2) return { label: step.label, state: 'active', note: 'In progress' }
      if (index > 2) return { label: step.label, state: 'pending', note: `${step.progress}%` }
      return { label: step.label, state: 'done', note: `${step.progress}%` }
    })
  }

  if (status === 'review_required') {
    return reconstructionSteps.map((step, index) => {
      if (index === reconstructionSteps.length - 1) return { ...step, state: 'active', note: 'Needs review' }
      return step
    })
  }

  if (status === 'failed' || status === 'timeout') {
    return reconstructionSteps.map((step, index) => {
      if (index === 2) return { ...step, state: 'failed', note: 'Alignment failed' }
      if (index > 2) return { ...step, state: 'pending' }
      return step
    })
  }

  return reconstructionSteps
}
