export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
}

export type RawEnvMap = Record<string, string | boolean | undefined>;

function cleanEnvValue(value: string | boolean | undefined): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^["']|["']$/g, '').trim();
}

export function parseFirebaseEnvConfig(env: RawEnvMap): FirebaseEnvConfig | null {
  const apiKey = cleanEnvValue(env.VITE_FIREBASE_API_KEY);
  const authDomain = cleanEnvValue(env.VITE_FIREBASE_AUTH_DOMAIN);
  const projectId = cleanEnvValue(env.VITE_FIREBASE_PROJECT_ID);
  const appId = cleanEnvValue(env.VITE_FIREBASE_APP_ID);

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  const storageBucket = cleanEnvValue(env.VITE_FIREBASE_STORAGE_BUCKET);
  const messagingSenderId = cleanEnvValue(env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const measurementId = cleanEnvValue(env.VITE_FIREBASE_MEASUREMENT_ID);

  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    ...(measurementId ? { measurementId } : {}),
  };
}

/**
 * Returns true if the serialized payload matches the last remote snapshot applied
 * for the same key, preventing echo write loops back to Firestore.
 */
export function isDuplicateCloudPayload(
  lastRemoteByKey: Map<string, string>,
  key: string,
  serializedPayload: string
): boolean {
  return lastRemoteByKey.get(key) === serializedPayload;
}
