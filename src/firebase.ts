import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  type Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadString } from 'firebase/storage';

export const BOOTSTRAP_ADMIN_EMAIL = 'electricalengineering.eeng@gmail.com';

const firebaseConfig: {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
} = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAASRRNu_s6IN0JYJMloGat2Ir0ZtNEJ4Q',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'monitoringmesin-app.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'monitoringmesin-app',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'monitoringmesin-app.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '735863991498',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:735863991498:web:ab811e88a49f2f4d519833',
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || undefined,
};

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return firebaseConfig.firestoreDatabaseId
      ? initializeFirestore(
          app,
          {
            localCache: persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
          },
          firebaseConfig.firestoreDatabaseId
        )
      : initializeFirestore(app, {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
  } catch {
    return firebaseConfig.firestoreDatabaseId
      ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
      : getFirestore(app);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const storage = firebaseConfig.storageBucket ? getStorage(app) : null;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

testConnection();

export async function uploadDamagePhotoToStorage(
  machineId: string,
  uid: string,
  compressedDataUrl: string
): Promise<string> {
  if (!storage || !compressedDataUrl.startsWith('data:image/')) {
    return compressedDataUrl;
  }
  try {
    const safePath = `damage-photos/${machineId}/${uid}-${Date.now()}.jpg`;
    const storageRef = ref(storage, safePath);
    const snapshot = await uploadString(storageRef, compressedDataUrl, 'data_url');
    const url = await getDownloadURL(snapshot.ref);
    return url;
  } catch {
    // Graceful fallback to compressed JPEG data URL if Storage bucket rules/tier restrict uploads
    return compressedDataUrl;
  }
}

export { firebaseConfig };
