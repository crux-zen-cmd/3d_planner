import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics'
import { initializeApp, type FirebaseApp } from 'firebase/app'
import { getFirestore, type Firestore } from 'firebase/firestore'

const requiredFirebaseConfig = {
  apiKey: import.meta.env.VITE_ROOMFORGE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_ROOMFORGE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_ROOMFORGE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_ROOMFORGE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_ROOMFORGE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_ROOMFORGE_FIREBASE_APP_ID,
}

const measurementId = import.meta.env.VITE_ROOMFORGE_FIREBASE_MEASUREMENT_ID

const firebaseConfig = {
  ...requiredFirebaseConfig,
  ...(typeof measurementId === 'string' && measurementId.length > 0 ? { measurementId } : {}),
}

export function hasFirebaseConfig() {
  return Object.values(requiredFirebaseConfig).every((value) => typeof value === 'string' && value.length > 0)
}

let app: FirebaseApp | undefined
let firestore: Firestore | undefined
let analyticsPromise: Promise<Analytics | null> | undefined

export function roomForgeFirebaseApp() {
  if (!hasFirebaseConfig()) {
    throw new Error('Home Decor Firebase web config is missing.')
  }
  if (!app) {
    app = initializeApp(firebaseConfig)
    void roomForgeAnalytics()
  }
  return app
}

export function roomForgeFirestore() {
  firestore ??= getFirestore(roomForgeFirebaseApp())
  return firestore
}

export function roomForgeAnalytics(): Promise<Analytics | null> {
  if (!hasFirebaseConfig() || !measurementId || typeof window === 'undefined') {
    return Promise.resolve(null)
  }
  analyticsPromise ??= isSupported()
    .then((supported) => (supported ? getAnalytics(roomForgeFirebaseApp()) : null))
    .catch(() => null)
  return analyticsPromise
}
