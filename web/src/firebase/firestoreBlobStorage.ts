import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  type Firestore,
} from 'firebase/firestore'
import { getBlob, getDownloadURL, getStorage, ref as storageRef } from 'firebase/storage'

import type { roomForgeFirebaseApp } from './config'

const blobUrlCache = new Map<string, Promise<string>>()
const maxBlobUrlCacheEntries = 24

const sha256K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits))
}

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input)
  const bitLength = bytes.length * 8
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64
  const padded = new Uint8Array(paddedLength)
  padded.set(bytes)
  padded[bytes.length] = 0x80

  const view = new DataView(padded.buffer)
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false)
  view.setUint32(paddedLength - 4, bitLength >>> 0, false)

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19

  const w = new Uint32Array(64)
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false)
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7

    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + s1 + ch + sha256K[i] + w[i]) >>> 0
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (s0 + maj) >>> 0

      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
    h5 = (h5 + f) >>> 0
    h6 = (h6 + g) >>> 0
    h7 = (h7 + h) >>> 0
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('')
}

export function blobIdForStoragePath(storagePath: string): string {
  return sha256Hex(storagePath)
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read image blob.'))
    reader.readAsDataURL(blob)
  })
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export async function loadFirestoreBlobDataUrl(
  firestore: Firestore,
  projectId: string,
  storagePath: string,
): Promise<string | null> {
  const blobId = blobIdForStoragePath(storagePath)
  const blobRef = doc(firestore, 'projects', projectId, 'image_blobs', blobId)
  const manifestSnap = await getDoc(blobRef)
  if (!manifestSnap.exists()) {
    return null
  }

  const manifest = manifestSnap.data()
  const contentType =
    typeof manifest.content_type === 'string' && manifest.content_type.length > 0
      ? manifest.content_type
      : 'image/jpeg'
  const expectedChunkCount =
    typeof manifest.chunk_count === 'number' && Number.isFinite(manifest.chunk_count)
      ? manifest.chunk_count
      : undefined

  const chunksSnap = await getDocs(
    query(collection(blobRef, 'chunks'), orderBy('chunk_index', 'asc')),
  )
  const chunks = chunksSnap.docs
    .map((chunkDoc) => chunkDoc.data().data_base64)
    .filter((value): value is string => typeof value === 'string' && value.length > 0)

  if (chunks.length === 0) {
    return null
  }
  if (expectedChunkCount !== undefined && chunks.length < expectedChunkCount) {
    throw new Error('Incomplete Firestore image chunks for uploaded image.')
  }

  const canJoinDirectly = chunks.slice(0, -1).every((chunk) => !chunk.endsWith('='))
  if (canJoinDirectly) {
    return `data:${contentType};base64,${chunks.join('')}`
  }

  const decodedChunks = chunks.map(decodeBase64ToBytes)
  const totalBytes = decodedChunks.reduce((sum, part) => sum + part.byteLength, 0)
  const combined = new Uint8Array(totalBytes)
  let offset = 0
  for (const part of decodedChunks) {
    combined.set(part, offset)
    offset += part.byteLength
  }
  return blobToDataUrl(new Blob([combined.buffer as ArrayBuffer], { type: contentType }))
}

export async function loadProjectImageUrlWithFallback(
  app: ReturnType<typeof roomForgeFirebaseApp>,
  firestore: Firestore,
  projectId: string,
  storagePath: string,
  mode: 'data-url' | 'preview-url',
): Promise<string> {
  const cacheKey = `${mode}:${projectId}:${storagePath}`
  const cached = blobUrlCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const promise = (async () => {
    const firestoreDataUrl = await loadFirestoreBlobDataUrl(firestore, projectId, storagePath)
    if (firestoreDataUrl) {
      return firestoreDataUrl
    }

    if (!app.options.storageBucket) {
      throw new Error('Image blob was not found in Firestore and Storage bucket is not configured.')
    }

    const ref = storageRef(getStorage(app), storagePath)
    if (mode === 'preview-url') {
      return getDownloadURL(ref)
    }
    const blob = await getBlob(ref)
    return blobToDataUrl(blob)
  })().catch((error) => {
    blobUrlCache.delete(cacheKey)
    throw error
  })

  blobUrlCache.set(cacheKey, promise)
  trimBlobCache()
  return promise
}

function trimBlobCache(): void {
  while (blobUrlCache.size > maxBlobUrlCacheEntries) {
    const oldestKey = blobUrlCache.keys().next().value
    if (!oldestKey) {
      return
    }
    blobUrlCache.delete(oldestKey)
  }
}
