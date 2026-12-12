import { useCallback, useEffect, useRef, useState } from 'react'

import type { EditorBridgeMessage } from '../editor/editorBridge'
import { isEditorBridgeMessage } from '../editor/editorBridge'
import {
  persistEditorBridgeEvent,
  type EditorEventPersistenceResult,
} from '../editor/editorEventPersistence'
import type { SourceImageState } from '../editor/editorSourceImages'
import type { WorkspaceProject } from '../projects/projectData'

const OPENCV_BRIDGE_VERSION = 1

export type OpenCvConversionStage =
  | 'idle'
  | 'source_loading'
  | 'runtime_loading'
  | 'extracting_candidates'
  | 'persisting_result'
  | 'complete'
  | 'failed'

export type OpenCvConversionState = {
  status: 'idle' | 'running' | 'complete' | 'failed'
  stage: OpenCvConversionStage
  failedStage?: OpenCvConversionStage
  progress: number
  phaseLabel: string
  detail: string
  qualityStatus?: string
  confidence?: number
  reason?: string
  persistence?: EditorEventPersistenceResult
}

type OpenCvConversionOptions = {
  active: boolean
  ownerUid?: string
  project: WorkspaceProject | null | undefined
  roomDimensions?: {
    widthM: number
    depthM: number
    heightM: number
  }
  sourceImageState: SourceImageState
}

type UseOpenCvConversionWorkerResult = OpenCvConversionState & {
  cancel: () => void
}

const idleState: OpenCvConversionState = {
  status: 'idle',
  stage: 'idle',
  progress: 0,
  phaseLabel: 'Waiting for conversion',
  detail: 'Select source images and start conversion.',
}

export const openCvConversionStageOrder: Array<{
  stage: Exclude<OpenCvConversionStage, 'idle' | 'failed'>
  label: string
  progress: number
}> = [
  { stage: 'source_loading', label: 'Load source images', progress: 12 },
  { stage: 'runtime_loading', label: 'Load OpenCV runtime', progress: 35 },
  { stage: 'extracting_candidates', label: 'Extract candidate geometry', progress: 72 },
  { stage: 'persisting_result', label: 'Save results', progress: 90 },
  { stage: 'complete', label: 'Editor handoff', progress: 100 },
]

export function useOpenCvConversionWorker({
  active,
  ownerUid,
  project,
  roomDimensions,
  sourceImageState,
}: OpenCvConversionOptions): UseOpenCvConversionWorkerResult {
  const [state, setState] = useState<OpenCvConversionState>(idleState)
  const workerRef = useRef<Worker | null>(null)
  const sceneWorkerRef = useRef<Worker | null>(null)
  const runIdRef = useRef(0)
  const projectRef = useRef(project)
  const roomDimensionsRef = useRef(roomDimensions)
  const sourceRef = useRef(sourceImageState)

  useEffect(() => {
    projectRef.current = project
    roomDimensionsRef.current = roomDimensions
    sourceRef.current = sourceImageState
  }, [project, roomDimensions, sourceImageState])

  const cancel = useCallback(() => {
    runIdRef.current += 1
    workerRef.current?.terminate()
    workerRef.current = null
    sceneWorkerRef.current?.terminate()
    sceneWorkerRef.current = null
    setState({
      status: 'failed',
      stage: 'failed',
      failedStage: 'extracting_candidates',
      progress: 100,
      phaseLabel: 'Conversion cancelled',
      detail: 'Conversion worker was cancelled by the user.',
    })
  }, [])

  useEffect(() => {
    runIdRef.current += 1
    const runId = runIdRef.current
    let disposed = false
    let watchdogTimer: number | undefined
    let workerErrorTimer: number | undefined
    let currentStage: OpenCvConversionStage = 'idle'
    let workerFailureReported = false

    workerRef.current?.terminate()
    workerRef.current = null
    sceneWorkerRef.current?.terminate()
    sceneWorkerRef.current = null

    function update(next: OpenCvConversionState) {
      if (disposed || runId !== runIdRef.current) return
      currentStage = next.stage
      setState(next)
    }

    function clearFailureTimers() {
      window.clearTimeout(watchdogTimer)
      window.clearTimeout(workerErrorTimer)
    }

    function fail(stage: OpenCvConversionStage, phaseLabel: string, detail: string) {
      clearFailureTimers()
      workerRef.current?.terminate()
      workerRef.current = null
      sceneWorkerRef.current?.terminate()
      sceneWorkerRef.current = null
      update({
        status: 'failed',
        stage: 'failed',
        failedStage: stage,
        progress: 100,
        phaseLabel,
        detail,
      })
    }

    if (!active) {
      setState(idleState)
      return () => {
        disposed = true
      }
    }

    if (!project) {
      setState({
        status: 'failed',
        stage: 'failed',
        failedStage: 'source_loading',
        progress: 100,
        phaseLabel: 'Project not found',
        detail: 'Could not find a project to run conversion on.',
      })
      return () => {
        disposed = true
      }
    }

    if (sourceImageState.status === 'loading') {
      setState({
        status: 'running',
        stage: 'source_loading',
        progress: 12,
        phaseLabel: 'Loading source images',
        detail: 'Fetching latest source images and capture metadata from Storage.',
      })
      return () => {
        disposed = true
      }
    }

    if (sourceImageState.status === 'error') {
      setState({
        status: 'failed',
        stage: 'failed',
        failedStage: 'source_loading',
        progress: 100,
        phaseLabel: 'Failed to load source images',
        detail: sourceImageState.error ?? 'Could not load source images.',
      })
      return () => {
        disposed = true
      }
    }

    const source = sourceImageState.bridgePayload
    const sourceImage = source?.sourceImage
    if (!sourceImage?.dataUrl) {
      setState({
        status: 'failed',
        stage: 'failed',
        failedStage: 'source_loading',
        progress: 100,
        phaseLabel: 'Missing source image',
        detail: 'No source image bytes are available to pass to the OpenCV worker.',
      })
      return () => {
        disposed = true
      }
    }

    const worker = new Worker(new URL('../../../../editor/src/opencvWorker.ts', import.meta.url), {
      type: 'module',
    })
    workerRef.current = worker

    update({
      status: 'running',
      stage: 'runtime_loading',
      progress: 35,
      phaseLabel: 'Loading OpenCV.js runtime',
      detail: 'Initializing the OpenCV.js module in the browser worker.',
    })

    watchdogTimer = window.setTimeout(() => {
      fail('runtime_loading', 'OpenCV worker timed out', 'The worker did not respond before the timeout.')
    }, 30000)

    worker.onerror = (event) => {
      if (workerFailureReported) {
        return
      }
      event.preventDefault()
      const stageAtError = failureStageFromCurrent(currentStage)
      const detail = workerErrorEventDetail(event)
      window.clearTimeout(workerErrorTimer)
      workerErrorTimer = window.setTimeout(() => {
        if (workerFailureReported || disposed || runId !== runIdRef.current) {
          return
        }
        fail(stageAtError, 'OpenCV worker error', detail)
      }, 120)
    }

    worker.onmessageerror = () => {
      fail(
        failureStageFromCurrent(currentStage),
        'OpenCV worker message error',
        'The browser could not deserialize the OpenCV worker response.',
      )
    }

    worker.onmessage = (event: MessageEvent<unknown>) => {
      if (disposed || runId !== runIdRef.current || !isEditorBridgeMessage(event.data)) {
        return
      }

      const message = event.data
      if (message.type === 'roomforge.opencv.progress') {
        update(conversionStateFromWorkerProgress(message.payload))
        return
      }

      if (message.type === 'roomforge.opencv.workerFailed') {
        workerFailureReported = true
        fail(
          failureStageFromPayload(message.payload, currentStage),
          'OpenCV worker failed',
          messageDetail(message, 'An error occurred while running the OpenCV worker.'),
        )
        return
      }

      if (message.type === 'roomforge.opencv.runtimeLoaded') {
        update({
          status: 'running',
          stage: 'extracting_candidates',
          progress: 72,
          phaseLabel: 'Extracting candidate geometry',
          detail: 'Computing room boundary candidates using Canny edges and Hough lines.',
        })
        worker.postMessage({
          type: 'roomforge.opencv.extractCandidates',
          version: OPENCV_BRIDGE_VERSION,
          requestId: `status-opencv-extract-${project.id}-${Date.now()}`,
          payload: { sourceImage },
        } satisfies EditorBridgeMessage)
        return
      }

      if (message.type === 'roomforge.opencv.runtimeFailed') {
        workerFailureReported = true
        fail('runtime_loading', 'OpenCV.js runtime load failed', messageDetail(message, 'Failed to initialize OpenCV.js runtime.'))
        return
      }

      if (message.type === 'roomforge.opencv.candidatesExtracted') {
        window.clearTimeout(watchdogTimer)
        worker.terminate()
        workerRef.current = null
        update({
          status: 'running',
          stage: 'extracting_candidates',
          progress: 76,
          phaseLabel: 'Detecting objects in photos',
          detail: 'Running CV object detection to identify people, tables, chairs, beds, cupboards, and fixtures.',
          qualityStatus: stringValue(message.payload.qualityStatus),
          confidence: numberValue(message.payload.confidence),
          reason: stringValue(message.payload.reasonMessage),
        })

        void (async () => {
          const persistenceProject = await projectForPersistence(projectRef, project)
          const openCvPersistence = await persistEditorBridgeEvent({
            message,
            project: persistenceProject,
            ownerUid,
            source: sourceRef.current.bridgePayload,
          })

          if (disposed || runId !== runIdRef.current) return

          const sceneDetectionResult = await runSceneUnderstandingDetection({
            project: persistenceProject,
            source: sourceRef.current.bridgePayload,
            roomDimensions: roomDimensionsRef.current,
            sceneWorkerRef,
            isCancelled: () => disposed || runId !== runIdRef.current,
            onProgress: (progressPayload) => {
              const label = stringValue(progressPayload.label) ?? 'Detecting objects in photos'
              const detail =
                stringValue(progressPayload.detail) ??
                'Analyzing photos for furniture, people, and architectural fixtures.'
              const workerProgress = numberValue(progressPayload.progress) ?? 50
              update({
                status: 'running',
                stage: 'extracting_candidates',
                progress: clampProgress(76 + Math.round(workerProgress * 0.14)),
                phaseLabel: label,
                detail,
                qualityStatus: stringValue(message.payload.qualityStatus),
                confidence: numberValue(message.payload.confidence),
                reason: stringValue(message.payload.reasonMessage),
              })
            },
          })

          if (disposed || runId !== runIdRef.current) return

          let finalPersistence = openCvPersistence
          let detectedSummary = ''
          if (sceneDetectionResult.message?.type === 'roomforge.sceneUnderstanding.candidatesExtracted') {
            update({
              status: 'running',
              stage: 'persisting_result',
              progress: 94,
              phaseLabel: 'Saving detected 3D elements',
              detail: 'Saving room geometry and detected objects for the 3D editor.',
              qualityStatus: stringValue(message.payload.qualityStatus),
              confidence: numberValue(message.payload.confidence),
              reason: stringValue(message.payload.reasonMessage),
            })
            finalPersistence = await persistEditorBridgeEvent({
              message: sceneDetectionResult.message,
              project: persistenceProject,
              ownerUid,
              source: sourceRef.current.bridgePayload,
            })
            detectedSummary = formatDetectedSummary(sceneDetectionResult.message.payload)
          } else if (sceneDetectionResult.errorMessage) {
            detectedSummary = `Object detector note: ${sceneDetectionResult.errorMessage}.`
          }

          if (disposed || runId !== runIdRef.current) return
          const baseDetail =
            finalPersistence.status === 'stored'
              ? 'Saved geometry and detected elements. Ready to open the 3D editor.'
              : `${finalPersistence.label}. Review results again in the editor.`
          setState({
            status: 'complete',
            stage: 'complete',
            progress: 100,
            phaseLabel: 'Conversion complete',
            detail: detectedSummary ? `${detectedSummary} ${baseDetail}` : baseDetail,
            qualityStatus: stringValue(message.payload.qualityStatus),
            confidence: numberValue(message.payload.confidence),
            reason: stringValue(message.payload.reasonMessage),
            persistence: finalPersistence,
          })
        })().catch((error) => {
          if (disposed || runId !== runIdRef.current) return
          setState({
            status: 'complete',
            stage: 'complete',
            progress: 100,
            phaseLabel: 'Conversion complete',
            detail: `OpenCV results were generated, but saving failed. ${errorMessage(error)}`,
            qualityStatus: stringValue(message.payload.qualityStatus),
            confidence: numberValue(message.payload.confidence),
            reason: stringValue(message.payload.reasonMessage),
            persistence: {
              status: 'skipped',
              label: errorMessage(error),
            },
          })
        })
      }
    }

    worker.postMessage({
      type: 'roomforge.opencv.loadRuntime',
      version: OPENCV_BRIDGE_VERSION,
      requestId: `status-opencv-runtime-${project.id}-${Date.now()}`,
      payload: {},
    } satisfies EditorBridgeMessage)

    return () => {
      disposed = true
      clearFailureTimers()
      worker.terminate()
      if (workerRef.current === worker) {
        workerRef.current = null
      }
      sceneWorkerRef.current?.terminate()
      sceneWorkerRef.current = null
    }
  }, [
    active,
    ownerUid,
    project?.id,
    sourceImageState.bridgePayload?.sourceImage?.dataUrl,
    sourceImageState.sourceImageId,
    sourceImageState.status,
  ])

  return { ...state, cancel }
}

function failureStageFromCurrent(currentStage: OpenCvConversionStage): OpenCvConversionStage {
  if (currentStage === 'idle' || currentStage === 'complete' || currentStage === 'failed') {
    return 'extracting_candidates'
  }
  return currentStage
}

function failureStageFromPayload(
  payload: Record<string, unknown>,
  currentStage: OpenCvConversionStage,
): OpenCvConversionStage {
  const workerStage = stringValue(payload.stage)
  if (!workerStage) {
    return failureStageFromCurrent(currentStage)
  }
  return appStageFromWorkerStage(workerStage, numberValue(payload.progress) ?? 100)
}

function workerErrorEventDetail(event: ErrorEvent): string {
  const location = event.filename
    ? ` (${event.filename}:${event.lineno}:${event.colno})`
    : ''
  return `${event.message || 'An error occurred while running the OpenCV worker.'}${location}`
}

function conversionStateFromWorkerProgress(payload: Record<string, unknown>): OpenCvConversionState {
  const workerStage = stringValue(payload.stage) ?? 'extracting_candidates'
  const progress = clampProgress(numberValue(payload.progress) ?? 50)
  const stage = appStageFromWorkerStage(workerStage, progress)
  return {
    status: 'running',
    stage,
    progress,
    phaseLabel: workerStageLabel(workerStage),
    detail: workerStageDetail(workerStage, stringValue(payload.detail)),
  }
}

function appStageFromWorkerStage(workerStage: string, progress: number): OpenCvConversionStage {
  if (workerStage.startsWith('runtime_') || progress < 40) {
    return 'runtime_loading'
  }
  if (workerStage === 'source_image_missing') {
    return 'source_loading'
  }
  return 'extracting_candidates'
}

function workerStageLabel(stage: string) {
  const labels: Record<string, string> = {
    runtime_loading: 'Loading OpenCV.js runtime',
    runtime_ready: 'OpenCV.js runtime ready',
    source_image_received: 'Source image received',
    image_decoding: 'Decoding source image',
    image_decoded: 'Source image decoded',
    preprocessing: 'Preprocessing image',
    edge_detection: 'Detecting edges',
    line_detection: 'Detecting wall lines',
    geometry_building: 'Building candidate geometry',
    quality_scoring: 'Scoring candidate quality',
    candidate_extraction_complete: 'Candidate geometry extracted',
    source_image_missing: 'Missing source image',
  }
  return labels[stage] ?? 'Running OpenCV worker'
}

function workerStageDetail(stage: string, fallback?: string) {
  const details: Record<string, string> = {
    runtime_loading: 'Loading the OpenCV.js module inside the browser worker.',
    runtime_ready: 'OpenCV.js image processing API is ready.',
    source_image_received: 'The source image from Storage has been passed to the worker.',
    image_decoding: 'Converting the image into an ImageBitmap and processing canvas.',
    image_decoded: 'Pixel data is ready for processing.',
    preprocessing: 'Applying grayscale conversion and noise reduction.',
    edge_detection: 'Finding wall and outline edges with Canny edge detection.',
    line_detection: 'Finding candidate wall line segments with Hough line detection.',
    geometry_building: 'Assembling room boundary candidates from detected edges and lines.',
    quality_scoring: 'Computing confidence and review status for extracted candidates.',
    candidate_extraction_complete: 'OpenCV candidate geometry is ready to save.',
    source_image_missing: 'No source image bytes are available to pass to the OpenCV worker.',
  }
  return details[stage] ?? fallback ?? 'OpenCV worker step is running.'
}

async function projectForPersistence(
  projectRef: React.RefObject<WorkspaceProject | null | undefined>,
  fallback: WorkspaceProject,
): Promise<WorkspaceProject> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const current = projectRef.current ?? fallback
    if (current.latestJobId || attempt === 11) {
      return current
    }
    await new Promise((resolve) => window.setTimeout(resolve, 150))
  }
  return projectRef.current ?? fallback
}

function messageDetail(message: EditorBridgeMessage, fallback: string): string {
  return stringValue(message.payload.reasonMessage) ??
    stringValue(message.payload.message) ??
    stringValue(message.payload.error) ??
    fallback
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function clampProgress(value: number): number {
  return Math.min(Math.max(Math.round(value), 0), 100)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function runSceneUnderstandingDetection({
  project,
  source,
  roomDimensions,
  sceneWorkerRef,
  isCancelled,
  onProgress,
}: {
  project: WorkspaceProject
  source: SourceImageState['bridgePayload']
  roomDimensions?: {
    widthM: number
    depthM: number
    heightM: number
  }
  sceneWorkerRef: React.RefObject<Worker | null>
  isCancelled: () => boolean
  onProgress: (payload: Record<string, unknown>) => void
}): Promise<{ message?: EditorBridgeMessage; errorMessage?: string }> {
  if (!source?.captureSession && !source?.sourceImage) {
    return { errorMessage: 'No capture session available for object detection' }
  }

  return new Promise((resolve) => {
    const sceneWorker = new Worker(
      new URL('../../../../editor/src/sceneUnderstandingWorker.ts', import.meta.url),
      { type: 'module' },
    )
    sceneWorkerRef.current = sceneWorker

    const timeout = window.setTimeout(() => {
      sceneWorker.terminate()
      if (sceneWorkerRef.current === sceneWorker) {
        sceneWorkerRef.current = null
      }
      resolve({ errorMessage: 'Object detection timed out' })
    }, 90000)

    const finish = (result: { message?: EditorBridgeMessage; errorMessage?: string }) => {
      window.clearTimeout(timeout)
      sceneWorker.terminate()
      if (sceneWorkerRef.current === sceneWorker) {
        sceneWorkerRef.current = null
      }
      resolve(result)
    }

    sceneWorker.onerror = (event) => {
      finish({ errorMessage: event.message || 'Scene understanding worker error' })
    }

    sceneWorker.onmessage = (event: MessageEvent<unknown>) => {
      if (isCancelled()) {
        finish({ errorMessage: 'Cancelled' })
        return
      }
      if (!isEditorBridgeMessage(event.data)) {
        return
      }
      if (event.data.type === 'roomforge.sceneUnderstanding.progress') {
        onProgress(event.data.payload)
        return
      }
      if (event.data.type === 'roomforge.sceneUnderstanding.candidatesExtracted') {
        finish({ message: event.data })
        return
      }
      if (event.data.type === 'roomforge.sceneUnderstanding.candidatesFailed') {
        const errorRecord = event.data.payload.error
        const detail =
          typeof errorRecord === 'object' && errorRecord !== null
            ? stringValue((errorRecord as Record<string, unknown>).message)
            : undefined
        finish({ errorMessage: detail ?? 'Object detection failed' })
      }
    }

    sceneWorker.postMessage({
      type: 'roomforge.sceneUnderstanding.extractCandidates',
      version: OPENCV_BRIDGE_VERSION,
      requestId: `status-scene-understanding-${project.id}-${Date.now()}`,
      payload: {
        sourceImage: source.sourceImage,
        captureSession: source.captureSession,
        ...(roomDimensions
          ? {
              roomDimensions: {
                widthMeters: roomDimensions.widthM,
                depthMeters: roomDimensions.depthM,
                heightMeters: roomDimensions.heightM,
              },
            }
          : {}),
        detectorRuntime: {
          scoreThreshold: 0.62,
          webgpuAvailable: typeof navigator !== 'undefined' && 'gpu' in navigator,
        },
      },
    } satisfies EditorBridgeMessage)
  })
}

function formatDetectedSummary(payload: Record<string, unknown>): string {
  const result = payload.sceneUnderstandingResult
  if (typeof result !== 'object' || result === null) {
    return ''
  }
  const record = result as Record<string, unknown>
  const candidates = Array.isArray(record.candidateObjects) ? record.candidateObjects : []
  const fixtures = Array.isArray(record.structuralFixtures) ? record.structuralFixtures : []
  const counts = new Map<string, number>()

  for (const item of [...candidates, ...fixtures]) {
    if (typeof item !== 'object' || item === null) continue
    const category = stringValue((item as Record<string, unknown>).category)
    if (!category) continue
    counts.set(category, (counts.get(category) ?? 0) + 1)
  }

  if (counts.size === 0) {
    return 'No objects detected above threshold.'
  }

  const summary = Array.from(counts.entries())
    .map(([category, count]) => `${count} ${category.replaceAll('_', ' ')}`)
    .join(', ')
  return `Detected: ${summary}.`
}
