import { env, pipeline, RawImage } from '@huggingface/transformers'

import type { CaptureImageReference, CaptureSessionForSceneUnderstanding } from './captureSession.ts'

export type DetectedBoxItem = {
  label: string
  score: number
  box: {
    xmin: number
    ymin: number
    xmax: number
    ymax: number
  }
}

export type RawVisionDetection = {
  className: string
  rawLabel: string
  score: number
  box: {
    x: number
    y: number
    width: number
    height: number
  }
  captureImageId?: string
  sourceImageId?: string
  sourceImageRole?: string
}

export type VisionDetectorSummary = {
  modelId: string
  runtime: 'webgpu' | 'wasm'
  detections: RawVisionDetection[]
  processedImages: number
  failedImages: number
  errors: string[]
}

export type VisionProgressCallback = (update: {
  stage: string
  progress: number
  label: string
  detail: string
}) => void

type ObjectDetectorFn = (
  image: RawImage,
  options?: { threshold?: number; percentage?: boolean },
) => Promise<DetectedBoxItem[]>

const primaryModelId = 'Xenova/detr-resnet-50'
const fallbackModelId = 'Xenova/yolos-tiny'

let cachedDetectorPromise: Promise<{
  modelId: string
  runtime: 'webgpu' | 'wasm'
  detector: ObjectDetectorFn
}> | null = null

export function resetCachedBrowserDetectorForTests(): void {
  cachedDetectorPromise = null
}

async function loadObjectDetector(
  preferWebGpu: boolean,
  onProgress?: VisionProgressCallback,
): Promise<{
  modelId: string
  runtime: 'webgpu' | 'wasm'
  detector: ObjectDetectorFn
}> {
  if (cachedDetectorPromise) {
    return cachedDetectorPromise
  }

  cachedDetectorPromise = (async () => {
    env.allowLocalModels = false
    env.allowRemoteModels = true

    const isNodeEnv =
      typeof process !== 'undefined' &&
      typeof process.versions === 'object' &&
      process.versions !== null &&
      typeof process.versions.node === 'string'
    const isBrowserEnv = !isNodeEnv
    const device: 'webgpu' | 'wasm' | 'cpu' =
      preferWebGpu && isBrowserEnv && typeof navigator !== 'undefined' && 'gpu' in navigator
        ? 'webgpu'
        : isBrowserEnv
          ? 'wasm'
          : 'cpu'
    const fallbackDevice: 'wasm' | 'cpu' = isBrowserEnv ? 'wasm' : 'cpu'
    const reportedRuntime: 'webgpu' | 'wasm' = device === 'webgpu' ? 'webgpu' : 'wasm'

    const candidates: Array<{ modelId: string; dtype: 'q8' | 'fp32' }> = [
      { modelId: primaryModelId, dtype: 'q8' },
      { modelId: fallbackModelId, dtype: 'q8' },
    ]

    let lastError: unknown = null
    for (const candidate of candidates) {
      try {
        onProgress?.({
          stage: 'model_loading',
          progress: 20,
          label: 'Loading CV object detection model',
          detail: `Loading ${candidate.modelId} (${device}) for room object detection.`,
        })
        const pipe = await pipeline('object-detection', candidate.modelId, {
          device,
          dtype: candidate.dtype,
        })
        const detector: ObjectDetectorFn = async (image, options) => {
          const result = await (pipe as unknown as ObjectDetectorFn)(image, options)
          return Array.isArray(result) ? result : []
        }
        return {
          modelId: candidate.modelId,
          runtime: reportedRuntime,
          detector,
        }
      } catch (error) {
        lastError = error
        // Retry on CPU/WASM if WebGPU backend initialization fails.
        if (device === 'webgpu') {
          try {
            const fallbackPipe = await pipeline('object-detection', candidate.modelId, {
              device: fallbackDevice,
              dtype: candidate.dtype,
            })
            const detector: ObjectDetectorFn = async (image, options) => {
              const result = await (fallbackPipe as unknown as ObjectDetectorFn)(image, options)
              return Array.isArray(result) ? result : []
            }
            return {
              modelId: candidate.modelId,
              runtime: 'wasm',
              detector,
            }
          } catch (fallbackError) {
            lastError = fallbackError
          }
        }
      }
    }

    cachedDetectorPromise = null
    throw lastError instanceof Error ? lastError : new Error(String(lastError))
  })()

  return cachedDetectorPromise
}

export async function detectRoomElementsInSession({
  session,
  sourceImageDataUrl,
  sourceImageId,
  scoreThreshold = 0.62,
  includeArchitecturalHeuristics = false,
  preferWebGpu = true,
  onProgress,
}: {
  session: CaptureSessionForSceneUnderstanding
  sourceImageDataUrl?: string
  sourceImageId?: string
  scoreThreshold?: number
  includeArchitecturalHeuristics?: boolean
  preferWebGpu?: boolean
  onProgress?: VisionProgressCallback
}): Promise<VisionDetectorSummary> {
  const loaded = await loadObjectDetector(preferWebGpu, onProgress)
  const targets = imageTargetsForSession(session, sourceImageDataUrl, sourceImageId)
  const allDetections: RawVisionDetection[] = []
  const errors: string[] = []
  let processedImages = 0
  let failedImages = 0

  for (let index = 0; index < targets.length; index += 1) {
    const target = targets[index]
    const progress = 25 + Math.round(((index + 1) / Math.max(1, targets.length)) * 60)
    onProgress?.({
      stage: 'detecting_objects',
      progress,
      label: `Detecting objects in ${target.role.replaceAll('_', ' ')}`,
      detail: `Running CV detection on photo ${index + 1} of ${targets.length}.`,
    })

    try {
      const rawImage = await rawImageFromDataUrl(target.dataUrl)
      const neuralThreshold = Math.max(0.5, Math.min(scoreThreshold, 0.7))
      const rawBoxes = await loaded.detector(rawImage, {
        threshold: neuralThreshold,
        percentage: false,
      })

      const contextualized = mapAndContextualizeNeuralBoxes({
        rawBoxes,
        image: target.image,
        imageWidth: rawImage.width,
        imageHeight: rawImage.height,
        scoreThreshold,
      })

      const structuralExtras = includeArchitecturalHeuristics
        ? detectArchitecturalRectangles({
            rawImage,
            image: target.image,
            existingBoxes: contextualized.map((item) => item.box),
          })
        : []

      allDetections.push(...contextualized, ...structuralExtras)
      processedImages += 1
    } catch (error) {
      failedImages += 1
      errors.push(error instanceof Error ? error.message : String(error))
    }
  }

  if (processedImages === 0 && failedImages > 0) {
    throw new Error(errors[0] ?? 'Failed to decode room photos for object detection.')
  }

  return {
    modelId: loaded.modelId,
    runtime: loaded.runtime,
    detections: allDetections,
    processedImages,
    failedImages,
    errors,
  }
}

async function rawImageFromDataUrl(dataUrl: string): Promise<RawImage> {
  if (!dataUrl.startsWith('data:')) {
    return RawImage.read(dataUrl)
  }
  const commaIndex = dataUrl.indexOf(',')
  if (commaIndex < 0) {
    throw new Error('Malformed image data URL.')
  }
  const header = dataUrl.slice(5, commaIndex)
  const mimeType = header.split(';')[0] || 'image/jpeg'
  const isBase64 = header.includes(';base64')
  const payload = dataUrl.slice(commaIndex + 1)
  if (!isBase64) {
    const blob = new Blob([decodeURIComponent(payload)], { type: mimeType })
    return RawImage.fromBlob(blob)
  }
  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return RawImage.fromBlob(new Blob([bytes], { type: mimeType }))
}

function imageTargetsForSession(
  session: CaptureSessionForSceneUnderstanding,
  sourceImageDataUrl?: string,
  sourceImageId?: string,
): Array<{ image: CaptureImageReference; dataUrl: string; role: string }> {
  const targets: Array<{ image: CaptureImageReference; dataUrl: string; role: string }> = []
  const seenImageIds = new Set<string>()

  for (const image of session.images) {
    const dataUrl =
      image.dataUrl ??
      (sourceImageDataUrl && (!sourceImageId || image.sourceImageId === sourceImageId)
        ? sourceImageDataUrl
        : undefined)
    if (!dataUrl) {
      continue
    }
    seenImageIds.add(image.captureImageId)
    targets.push({ image, dataUrl, role: image.role })
  }

  if (targets.length === 0 && sourceImageDataUrl && session.images.length > 0) {
    const fallback = session.images[0]
    if (!seenImageIds.has(fallback.captureImageId)) {
      targets.push({ image: fallback, dataUrl: sourceImageDataUrl, role: fallback.role })
    }
  }

  return targets
}

function mapAndContextualizeNeuralBoxes({
  rawBoxes,
  image,
  imageWidth,
  imageHeight,
  scoreThreshold,
}: {
  rawBoxes: DetectedBoxItem[]
  image: CaptureImageReference
  imageWidth: number
  imageHeight: number
  scoreThreshold: number
}): RawVisionDetection[] {
  const normalized = rawBoxes
    .map((item) => {
      const xmin = Math.max(0, Math.min(imageWidth, item.box.xmin))
      const ymin = Math.max(0, Math.min(imageHeight, item.box.ymin))
      const xmax = Math.max(xmin + 2, Math.min(imageWidth, item.box.xmax))
      const ymax = Math.max(ymin + 2, Math.min(imageHeight, item.box.ymax))
      return {
        label: item.label.trim().toLowerCase(),
        score: item.score,
        box: {
          x: Math.round(xmin),
          y: Math.round(ymin),
          width: Math.round(xmax - xmin),
          height: Math.round(ymax - ymin),
        },
      }
    })
    .filter((item) => item.score >= scoreThreshold)
    .filter((item) => {
      const tooTiny = item.box.width < imageWidth * 0.04 || item.box.height < imageHeight * 0.04
      const fullFrameNoise = item.box.width > imageWidth * 0.94 && item.box.height > imageHeight * 0.94
      return !tooTiny && !fullFrameNoise
    })

  const workAccessories = normalized.filter(
    (item) =>
      item.label === 'laptop' ||
      item.label === 'tv' ||
      item.label === 'keyboard' ||
      item.label === 'mouse',
  )

  const books = normalized.filter((item) => item.label === 'book')
  const mapped: RawVisionDetection[] = []
  let bookShelfEmitted = false

  for (const item of normalized) {
    // Only synthesize a bookshelf when multiple books span a vertical shelf region.
    if (item.label === 'book') {
      if (!bookShelfEmitted && books.length >= 4) {
        const minX = Math.min(...books.map((book) => book.box.x))
        const minY = Math.min(...books.map((book) => book.box.y))
        const maxX = Math.max(...books.map((book) => book.box.x + book.box.width))
        const maxY = Math.max(...books.map((book) => book.box.y + book.box.height))
        const clusterHeight = Math.max(12, maxY - minY)
        if (clusterHeight >= imageHeight * 0.18) {
          bookShelfEmitted = true
          mapped.push({
            className: 'shelf',
            rawLabel: 'bookshelf',
            score: Math.max(...books.map((book) => book.score)),
            box: {
              x: minX,
              y: minY,
              width: Math.max(12, maxX - minX),
              height: clusterHeight,
            },
            captureImageId: image.captureImageId,
            sourceImageId: image.sourceImageId,
            sourceImageRole: image.role,
          })
        }
      }
      continue
    }

    let className = mapCocoLabelToRoomClass(item.label, item.score, item.box, imageWidth, imageHeight)
    if (!className) {
      continue
    }

    // Upgrade dining_table -> desk when a laptop/monitor/keyboard sits on or directly above it.
    if (className === 'table' && hasOverlappingWorkAccessory(item.box, workAccessories)) {
      className = 'desk'
    }

    // Ignore tiny standalone laptops/keyboards that sit on top of an already-detected desk/table.
    if (
      (item.label === 'laptop' || item.label === 'keyboard' || item.label === 'mouse') &&
      normalized.some(
        (other) =>
          (other.label === 'dining table' || other.label === 'desk') &&
          boxesOverlapHorizontally(other.box, item.box),
      )
    ) {
      continue
    }

    mapped.push({
      className,
      rawLabel: item.label,
      score: Number(item.score.toFixed(3)),
      box: item.box,
      captureImageId: image.captureImageId,
      sourceImageId: image.sourceImageId,
      sourceImageRole: image.role,
    })
  }

  return deduplicateSameImageDetections(mapped)
}

function mapCocoLabelToRoomClass(
  label: string,
  score: number,
  box: { x: number; y: number; width: number; height: number },
  _imageWidth: number,
  imageHeight: number,
): string | null {
  switch (label) {
    case 'person':
      return 'human'
    case 'chair':
      return 'chair'
    case 'couch':
      return 'sofa'
    case 'bed':
      return 'bed'
    case 'dining table':
      return 'table'
    case 'bench':
      return box.y + box.height >= imageHeight * 0.55
        ? box.width > box.height * 1.3
          ? 'sofa'
          : 'chair'
        : null
    case 'refrigerator': {
      // Only treat tall floor-standing cabinet silhouettes as wardrobes when high-confidence.
      const aspectRatio = box.height / Math.max(1, box.width)
      const reachesLower = box.y + box.height >= imageHeight * 0.65
      return score >= 0.72 && aspectRatio >= 1.45 && reachesLower ? 'wardrobe' : null
    }
    case 'potted plant':
      return box.height >= imageHeight * 0.25 ? 'potted_plant' : null
    case 'toilet':
    case 'sink':
      return label
    case 'wardrobe':
    case 'closet':
    case 'cupboard':
    case 'cabinet':
    case 'dresser':
    case 'nightstand':
    case 'shelf':
    case 'desk':
    case 'table':
    case 'door':
    case 'window':
      return label
    default:
      return null
  }
}

function hasOverlappingWorkAccessory(
  tableBox: { x: number; y: number; width: number; height: number },
  accessories: Array<{ box: { x: number; y: number; width: number; height: number } }>,
): boolean {
  return accessories.some((acc) => boxesOverlapHorizontally(tableBox, acc.box))
}

function boxesOverlapHorizontally(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  const overlapX = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  const minWidth = Math.max(1, Math.min(a.width, b.width))
  const verticalProximity = b.y <= a.y + a.height && b.y + b.height >= a.y - a.height * 0.55
  return overlapX / minWidth >= 0.35 && verticalProximity
}

function deduplicateSameImageDetections(detections: RawVisionDetection[]): RawVisionDetection[] {
  const sorted = [...detections].sort((a, b) => b.score - a.score)
  const kept: RawVisionDetection[] = []
  for (const candidate of sorted) {
    const duplicate = kept.some((existing) => {
      const iou = boxIou(existing.box, candidate.box)
      if (existing.className === candidate.className) {
        return iou >= 0.4
      }
      // Suppress conflicting lower-score labels covering the exact same physical object.
      return iou >= 0.62
    })
    if (!duplicate) {
      kept.push(candidate)
    }
  }
  return kept
}

/**
 * Lightweight gradient/brightness heuristic over RawImage pixels to spot clear architectural
 * openings (windows, doors) and tall floor-to-ceiling cupboards/wardrobes not covered by COCO.
 */
function detectArchitecturalRectangles({
  rawImage,
  image,
  existingBoxes,
}: {
  rawImage: RawImage
  image: CaptureImageReference
  existingBoxes: Array<{ x: number; y: number; width: number; height: number }>
}): RawVisionDetection[] {
  const width = rawImage.width
  const height = rawImage.height
  const channels = rawImage.channels
  if (width < 64 || height < 64 || channels < 3) {
    return []
  }

  const gridCols = 32
  const gridRows = 18
  const cellW = width / gridCols
  const cellH = height / gridRows
  const cellBrightness = new Float32Array(gridCols * gridRows)
  const cellEdge = new Float32Array(gridCols * gridRows)

  const data = rawImage.data
  const stepX = Math.max(1, Math.floor(width / 320))
  const stepY = Math.max(1, Math.floor(height / 180))

  for (let gy = 0; gy < gridRows; gy += 1) {
    const yStart = Math.floor(gy * cellH)
    const yEnd = Math.min(height - 1, Math.floor((gy + 1) * cellH))
    for (let gx = 0; gx < gridCols; gx += 1) {
      const xStart = Math.floor(gx * cellW)
      const xEnd = Math.min(width - 1, Math.floor((gx + 1) * cellW))
      let sumLum = 0
      let sumGrad = 0
      let count = 0

      for (let y = yStart; y < yEnd; y += stepY) {
        for (let x = xStart; x < xEnd; x += stepX) {
          const idx = (y * width + x) * channels
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
          const nextIdx = (y * width + Math.min(width - 1, x + stepX)) * channels
          const nextLum =
            0.299 * data[nextIdx] + 0.587 * data[nextIdx + 1] + 0.114 * data[nextIdx + 2]
          const downIdx = (Math.min(height - 1, y + stepY) * width + x) * channels
          const downLum =
            0.299 * data[downIdx] + 0.587 * data[downIdx + 1] + 0.114 * data[downIdx + 2]
          sumLum += lum
          sumGrad += Math.abs(lum - nextLum) + Math.abs(lum - downLum)
          count += 1
        }
      }

      const cellIndex = gy * gridCols + gx
      cellBrightness[cellIndex] = count > 0 ? sumLum / count : 0
      cellEdge[cellIndex] = count > 0 ? sumGrad / count : 0
    }
  }

  let meanLum = 0
  for (let i = 0; i < cellBrightness.length; i += 1) {
    meanLum += cellBrightness[i]
  }
  meanLum /= cellBrightness.length

  const results: RawVisionDetection[] = []

  // Detect bright upper-to-mid rectangular window regions.
  const brightWindowMask = new Uint8Array(gridCols * gridRows)
  for (let gy = 1; gy < Math.floor(gridRows * 0.72); gy += 1) {
    for (let gx = 1; gx < gridCols - 1; gx += 1) {
      const idx = gy * gridCols + gx
      if (cellBrightness[idx] > Math.max(210, meanLum + 55)) {
        brightWindowMask[idx] = 1
      }
    }
  }

  const windowBoxes = connectedMaskBoxes(brightWindowMask, gridCols, gridRows, cellW, cellH)
  for (const box of windowBoxes) {
    if (box.width < width * 0.14 || box.height < height * 0.16) {
      continue
    }
    if (existingBoxes.some((existing) => boxIou(existing, box) > 0.3)) {
      continue
    }
    results.push({
      className: 'window',
      rawLabel: 'window_bright_opening',
      score: 0.64,
      box,
      captureImageId: image.captureImageId,
      sourceImageId: image.sourceImageId,
      sourceImageRole: image.role,
    })
    break
  }

  // Detect tall vertical dark/contrasted door or cupboard bays spanning mid-to-floor height.
  const tallDarkMask = new Uint8Array(gridCols * gridRows)
  for (let gy = 2; gy < gridRows - 1; gy += 1) {
    for (let gx = 1; gx < gridCols - 1; gx += 1) {
      const idx = gy * gridCols + gx
      if (cellBrightness[idx] < Math.min(72, meanLum - 48) && cellEdge[idx] < 24) {
        tallDarkMask[idx] = 1
      }
    }
  }

  const tallBoxes = connectedMaskBoxes(tallDarkMask, gridCols, gridRows, cellW, cellH)
  for (const box of tallBoxes) {
    const reachesLowerHalf = box.y + box.height >= height * 0.68
    const isTall = box.height >= height * 0.42
    const aspect = box.height / Math.max(1, box.width)
    if (!reachesLowerHalf || !isTall || box.width < width * 0.08 || box.width > width * 0.45) {
      continue
    }
    if (existingBoxes.some((existing) => boxIou(existing, box) > 0.25)) {
      continue
    }
    const className = aspect >= 1.65 && box.width <= width * 0.24 ? 'door' : 'wardrobe'
    results.push({
      className,
      rawLabel: className === 'door' ? 'door_vertical_bay' : 'cupboard_vertical_bay',
      score: 0.58,
      box,
      captureImageId: image.captureImageId,
      sourceImageId: image.sourceImageId,
      sourceImageRole: image.role,
    })
    if (results.length >= 2) {
      break
    }
  }

  return results
}

function connectedMaskBoxes(
  mask: Uint8Array,
  cols: number,
  rows: number,
  cellW: number,
  cellH: number,
): Array<{ x: number; y: number; width: number; height: number }> {
  const visited = new Uint8Array(mask.length)
  const boxes: Array<{ x: number; y: number; width: number; height: number }> = []

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const start = row * cols + col
      if (!mask[start] || visited[start]) {
        continue
      }
      const stack = [start]
      visited[start] = 1
      let minCol = col
      let maxCol = col
      let minRow = row
      let maxRow = row
      let count = 0

      while (stack.length > 0) {
        const current = stack.pop()!
        const r = Math.floor(current / cols)
        const c = current % cols
        count += 1
        if (c < minCol) minCol = c
        if (c > maxCol) maxCol = c
        if (r < minRow) minRow = r
        if (r > maxRow) maxRow = r

        const neighbors = [
          [r - 1, c],
          [r + 1, c],
          [r, c - 1],
          [r, c + 1],
        ]
        for (const [nr, nc] of neighbors) {
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue
          const nIdx = nr * cols + nc
          if (mask[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1
            stack.push(nIdx)
          }
        }
      }

      if (count >= 6) {
        boxes.push({
          x: Math.round(minCol * cellW),
          y: Math.round(minRow * cellH),
          width: Math.round((maxCol - minCol + 1) * cellW),
          height: Math.round((maxRow - minRow + 1) * cellH),
        })
      }
    }
  }

  return boxes
}

function boxIou(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): number {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.width, b.x + b.width)
  const y2 = Math.min(a.y + a.height, b.y + b.height)
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  if (inter <= 0) {
    return 0
  }
  const union = a.width * a.height + b.width * b.height - inter
  return union > 0 ? inter / union : 0
}
