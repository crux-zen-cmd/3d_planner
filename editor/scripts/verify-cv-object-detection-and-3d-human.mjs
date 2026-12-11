import assert from 'node:assert/strict'

import { createRoomObjectAssetGroup, roomObjectAssetForCategory } from '../src/roomObjectAssets.ts'
import { estimateMetricPlacementForCandidate } from '../src/scenePlacement.ts'
import { sceneUnderstandingResponseMessage } from '../src/sceneUnderstandingWorker.ts'
import { furnitureSizePriorForCategory } from '../src/sizePriors.ts'
import { defaultSpatialModel } from '../src/spatialModel.ts'

// 1. Human 3D asset & size prior
const humanPrior = furnitureSizePriorForCategory('human')
assert.equal(humanPrior.category, 'human')
assert.equal(humanPrior.assetId, 'human.standing')
assert.equal(humanPrior.size.heightMeters, 1.72)

const humanAssetMeta = roomObjectAssetForCategory('human')
assert.equal(humanAssetMeta.assetId, 'human.standing')

const personAliasMeta = roomObjectAssetForCategory('person')
assert.equal(personAliasMeta.assetId, 'human.standing')

const humanMesh = createRoomObjectAssetGroup({ category: 'human' })
assert.equal(humanMesh.name, 'human.standing')
assert.ok(humanMesh.children.length >= 8, '3D human asset should build head, torso, arms, legs, and feet')

// 2. Cupboard alias -> cabinet 3D asset
const cupboardMeta = roomObjectAssetForCategory('cupboard')
assert.equal(cupboardMeta.assetId, 'cabinet.standard')
const cupboardMesh = createRoomObjectAssetGroup({ category: 'cupboard' })
assert.equal(cupboardMesh.name, 'cabinet.standard')

// 3. Detector output maps person -> human, cupboard -> cabinet, table -> table, chair -> chair, bed -> bed
const session = {
  captureSessionId: 'session-cv-elements',
  projectId: 'project-1',
  depthEnabled: false,
  availableRoles: ['front_wall', 'left_wall', 'front_right_corner'],
  images: [
    {
      captureImageId: 'img-front',
      captureSessionId: 'session-cv-elements',
      sourceImageId: 'src-front',
      role: 'front_wall',
      widthPx: 1600,
      heightPx: 900,
    },
    {
      captureImageId: 'img-left',
      captureSessionId: 'session-cv-elements',
      sourceImageId: 'src-left',
      role: 'left_wall',
      widthPx: 1600,
      heightPx: 900,
    },
    {
      captureImageId: 'img-fr-corner',
      captureSessionId: 'session-cv-elements',
      sourceImageId: 'src-fr-corner',
      role: 'front_right_corner',
      widthPx: 1600,
      heightPx: 900,
    },
  ],
}

const detectionResult = sceneUnderstandingResponseMessage({
  captureSession: session,
  detectorRuntime: { webgpuAvailable: false, modelAssetsPresent: true, scoreThreshold: 0.45 },
  detectorOutput: [
    { className: 'person', score: 0.94, captureImageId: 'img-front', box: { x: 220, y: 200, width: 140, height: 480 } },
    { className: 'bed', score: 0.91, captureImageId: 'img-front', box: { x: 520, y: 380, width: 580, height: 340 } },
    { className: 'chair', score: 0.87, captureImageId: 'img-left', box: { x: 400, y: 460, width: 180, height: 260 } },
    { className: 'dining table', score: 0.85, captureImageId: 'img-left', box: { x: 640, y: 450, width: 320, height: 220 } },
    { className: 'cupboard', score: 0.81, captureImageId: 'img-fr-corner', box: { x: 1120, y: 180, width: 260, height: 540 } },
  ],
})

const candidates = detectionResult.payload.sceneUnderstandingResult.candidateObjects
assert.equal(candidates.length, 5)
assert.ok(candidates.some((item) => item.category === 'human' && item.suggestedAssetId === 'human.standing'))
assert.ok(candidates.some((item) => item.category === 'bed' && item.suggestedAssetId === 'bed.double'))
assert.ok(candidates.some((item) => item.category === 'chair' && item.suggestedAssetId === 'chair.desk'))
assert.ok(candidates.some((item) => item.category === 'table' && item.suggestedAssetId === 'table.dining'))
assert.ok(candidates.some((item) => item.category === 'cabinet' && item.suggestedAssetId === 'cabinet.standard'))

// 4. Corner role placement maps right half of front_right_corner to right-wall instead of falling back to weak_or_missing_wall_role
const cupboardCandidate = candidates.find((item) => item.category === 'cabinet')
const cornerPlacement = estimateMetricPlacementForCandidate({
  candidate: cupboardCandidate,
  model: defaultSpatialModel(),
  images: session.images,
})
assert.equal(cornerPlacement.suggestedWallId, 'right-wall')
assert.equal(cornerPlacement.reviewReasons.includes('weak_or_missing_wall_role'), false)

console.log('CV object detection classes (human, cupboard, chair, table, bed) & 3D assets verified')
