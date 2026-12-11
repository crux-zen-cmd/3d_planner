import { demoProjectId } from '../../lib/routes'

export type ProjectTone = 'success' | 'accent' | 'warning' | 'danger' | 'muted'

export type ProjectStatus =
  | 'created'
  | 'uploading'
  | 'processing'
  | 'review_required'
  | 'succeeded'
  | 'failed'
  | 'timeout'
  | 'cancelled'
  | 'retrying'

export type ProjectPipelineStepKey = 'source' | 'status' | 'editor'

export type WorkspaceProject = {
  id: string
  name: string
  status: ProjectStatus
  statusLabel: string
  tone: ProjectTone
  imageCount: number
  sourceCaptureComplete?: boolean
  currentPipelineStep?: ProjectPipelineStepKey
  latestSourceImageId?: string
  latestJobId?: string
  latestFloorPlanId?: string
  latestLayoutId?: string
  updatedAtMs?: number
  updatedAtLabel: string
  roomEstimate?: string
  progress?: number
  coverMode: 'image' | 'placeholder'
  description: string
}

export type SourceDirection = {
  key: 'NW' | 'N' | 'NE' | 'W' | 'ROOM' | 'E' | 'SW' | 'S' | 'SE'
  label: string
  filled: boolean
  quality?: 'ok' | 'warn'
  brightness?: number
}

export type ReconstructionStep = {
  label: string
  state: 'done' | 'active' | 'pending' | 'failed'
  note?: string
}

export const demoProjects: WorkspaceProject[] = [
  {
    id: demoProjectId,
    name: 'Living Room Renovation',
    status: 'succeeded',
    statusLabel: '3D Ready',
    tone: 'success',
    imageCount: 24,
    sourceCaptureComplete: true,
    currentPipelineStep: 'editor',
    latestSourceImageId: 'demo-source-image',
    latestJobId: 'demo-reconstruction-job',
    updatedAtLabel: 'Updated 2d ago',
    roomEstimate: '5.2 x 6.0 m',
    progress: 100,
    coverMode: 'image',
    description: 'Candidate geometry confirmed; ready for 2D/3D layout planning in the editor.',
  },
  {
    id: 'bedroom-a',
    name: 'Bedroom Wing A',
    status: 'processing',
    statusLabel: 'Processing 62%',
    tone: 'accent',
    imageCount: 18,
    sourceCaptureComplete: true,
    currentPipelineStep: 'status',
    latestSourceImageId: 'demo-bedroom-source-image',
    latestJobId: 'demo-bedroom-reconstruction-job',
    updatedAtLabel: 'Updated just now',
    roomEstimate: '4.8 x 5.4 m',
    progress: 62,
    coverMode: 'image',
    description: 'Generating point cloud. Candidate geometry will be available for review once complete.',
  },
  {
    id: 'meeting-room',
    name: 'Office Meeting Room',
    status: 'review_required',
    statusLabel: 'Needs review',
    tone: 'warning',
    imageCount: 16,
    sourceCaptureComplete: true,
    currentPipelineStep: 'editor',
    latestSourceImageId: 'demo-meeting-room-source-image',
    latestJobId: 'demo-meeting-room-reconstruction-job',
    updatedAtLabel: '1d ago',
    roomEstimate: '7.1 x 4.6 m',
    progress: 86,
    coverMode: 'image',
    description: 'Wall and window candidates overlap and require manual review.',
  },
  {
    id: 'studio-room',
    name: 'Studio Apartment',
    status: 'created',
    statusLabel: 'Capture needed',
    tone: 'muted',
    imageCount: 0,
    sourceCaptureComplete: false,
    currentPipelineStep: 'source',
    updatedAtLabel: 'Created just now',
    coverMode: 'placeholder',
    description: 'Add your first source image via guided mobile capture or desktop upload.',
  },
  {
    id: 'balcony-extension',
    name: 'Balcony Extension',
    status: 'succeeded',
    statusLabel: '3D Ready',
    tone: 'success',
    imageCount: 31,
    sourceCaptureComplete: true,
    currentPipelineStep: 'editor',
    latestSourceImageId: 'demo-balcony-source-image',
    latestJobId: 'demo-balcony-reconstruction-job',
    updatedAtLabel: 'Updated 5d ago',
    roomEstimate: '6.4 x 3.2 m',
    progress: 100,
    coverMode: 'image',
    description: 'Archive candidate project with completed scale calibration and opening estimates.',
  },
]

export const projectFilterLabels = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'In progress' },
  { key: 'review', label: 'Needs review' },
  { key: 'done', label: 'Completed' },
  { key: 'archived', label: 'Archived' },
] as const

export type ProjectFilterKey = (typeof projectFilterLabels)[number]['key']

export const pipelineSteps = [
  { key: 'source', label: 'Source' },
  { key: 'status', label: 'Convert' },
  { key: 'editor', label: 'Edit' },
] as const

export const requiredSourceImageCount = 8

export const sourceDirections: SourceDirection[] = [
  { key: 'NW', label: 'NW', filled: true, quality: 'ok', brightness: 0.9 },
  { key: 'N', label: 'N', filled: true, quality: 'ok', brightness: 0.85 },
  { key: 'NE', label: 'NE', filled: false },
  { key: 'W', label: 'W', filled: true, quality: 'warn', brightness: 0.6 },
  { key: 'ROOM', label: 'Room', filled: true },
  { key: 'E', label: 'E', filled: true, quality: 'ok', brightness: 0.78 },
  { key: 'SW', label: 'SW', filled: false },
  { key: 'S', label: 'S', filled: true, quality: 'ok', brightness: 0.7 },
  { key: 'SE', label: 'SE', filled: true, quality: 'ok', brightness: 0.82 },
]

export const reconstructionSteps: ReconstructionStep[] = [
  { label: 'Upload validation', state: 'done' },
  { label: 'Feature extraction', state: 'done' },
  { label: 'Camera alignment', state: 'done' },
  { label: 'Point cloud', state: 'done' },
  { label: 'Mesh & plane extraction', state: 'done' },
  { label: 'Candidate geometry', state: 'done' },
]

export function getProject(projectId: string | undefined) {
  return demoProjects.find((project) => project.id === projectId) ?? demoProjects[0]
}

export function getProjectFilters(projects: WorkspaceProject[]) {
  return projectFilterLabels.map((filter) => {
    const count = projects.filter((project) => {
      if (filter.key === 'all') return true
      if (filter.key === 'active') return ['uploading', 'processing', 'retrying'].includes(project.status)
      if (filter.key === 'review') return project.status === 'review_required'
      if (filter.key === 'done') return project.status === 'succeeded'
      return false
    }).length
    return { ...filter, count }
  })
}

export function getPipelineState(project: WorkspaceProject, current: 'source' | 'status' | 'editor') {
  if (projectReadyForEditor(project)) {
    return { source: 'done', status: 'done', editor: current === 'editor' ? 'active' : 'pending' } as const
  }
  if (
    project.status === 'processing' ||
    project.status === 'failed' ||
    project.status === 'review_required' ||
    project.status === 'timeout' ||
    project.status === 'cancelled' ||
    project.status === 'retrying' ||
    project.status === 'uploading'
  ) {
    return { source: 'done', status: current === 'status' ? 'active' : 'done', editor: 'pending' } as const
  }
  return { source: current === 'source' ? 'active' : 'pending', status: 'pending', editor: 'pending' } as const
}

export function projectHasCompleteSourceCapture(project: Pick<WorkspaceProject, 'imageCount' | 'sourceCaptureComplete'>) {
  return Boolean(project.sourceCaptureComplete) || project.imageCount >= requiredSourceImageCount
}

export function projectReadyForEditor(
  project: Pick<
    WorkspaceProject,
    'imageCount' | 'latestFloorPlanId' | 'latestLayoutId' | 'sourceCaptureComplete' | 'status'
  >,
) {
  if (project.status === 'uploading' || project.status === 'processing' || project.status === 'retrying') {
    return false
  }
  return (
    project.status === 'succeeded' ||
    project.status === 'review_required' ||
    projectHasCompleteSourceCapture(project) ||
    Boolean(project.latestFloorPlanId || project.latestLayoutId)
  )
}

export function projectResumeStep(project: WorkspaceProject): ProjectPipelineStepKey {
  if (projectReadyForEditor(project)) {
    return 'editor'
  }
  if (
    project.status === 'uploading' ||
    project.status === 'processing' ||
    project.status === 'retrying' ||
    project.status === 'failed' ||
    project.status === 'timeout' ||
    project.status === 'cancelled'
  ) {
    return 'status'
  }
  return 'source'
}

export function projectToneForStatus(status: ProjectStatus): ProjectTone {
  if (status === 'succeeded') return 'success'
  if (status === 'processing' || status === 'uploading' || status === 'retrying') return 'accent'
  if (status === 'review_required') return 'warning'
  if (status === 'failed' || status === 'timeout' || status === 'cancelled') return 'danger'
  return 'muted'
}

export function projectLabelForStatus(status: ProjectStatus) {
  const labels: Record<ProjectStatus, string> = {
    created: 'Capture needed',
    uploading: 'Uploading',
    processing: 'Processing',
    review_required: 'Needs review',
    succeeded: '3D Ready',
    failed: 'Failed',
    timeout: 'Timed out',
    cancelled: 'Cancelled',
    retrying: 'Retrying',
  }
  return labels[status]
}
