import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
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

const firebaseConfig = {
  apiKey: 'AIzaSyBRjSsTOkhbrwpag_0tUC3FRQ7vwsrcyNc',
  authDomain: 'monitoringmesin-kmil.firebaseapp.com',
  projectId: 'monitoringmesin-kmil',
  storageBucket: 'monitoringmesin-kmil.firebasestorage.app',
  messagingSenderId: '253918703347',
  appId: '1:253918703347:web:c590519401b464412a1186',
};

const firestoreDatabaseId: string | undefined =
  import.meta.env.VITE_FIREBASE_DATABASE_ID || undefined;

const app = initializeApp(firebaseConfig);

const appCheckSiteKey = import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY;
if (typeof window !== 'undefined' && appCheckSiteKey) {
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn('App Check initialization skipped:', err);
  }
}

function createFirestoreInstance(): Firestore {
  try {
    return firestoreDatabaseId
      ? initializeFirestore(
          app,
          {
            localCache: persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
          },
          firestoreDatabaseId
        )
      : initializeFirestore(app, {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
  } catch {
    return firestoreDatabaseId
      ? getFirestore(app, firestoreDatabaseId)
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

export async function uploadPhotoToStorage(
  folder: 'machine-photos' | 'damage-photos' | 'history-photos' | 'loto-photos',
  machineId: string,
  uid: string,
  compressedDataUrl: string
): Promise<string> {
  if (
    !storage ||
    !compressedDataUrl.startsWith('data:image/') ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return compressedDataUrl;
  }
  try {
    const safePath = `${folder}/${machineId}/${uid}-${Date.now()}.jpg`;
    const storageRef = ref(storage, safePath);
    const snapshot = await uploadString(storageRef, compressedDataUrl, 'data_url');
    const url = await getDownloadURL(snapshot.ref);
    return url;
  } catch {
    // Graceful fallback to compressed JPEG data URL if Storage bucket rules/tier restrict uploads
    return compressedDataUrl;
  }
}

export async function uploadDamagePhotoToStorage(
  machineId: string,
  uid: string,
  compressedDataUrl: string
): Promise<string> {
  return uploadPhotoToStorage('damage-photos', machineId, uid, compressedDataUrl);
}

export { firebaseConfig };
