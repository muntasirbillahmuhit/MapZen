import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const hasValidConfig = Boolean(
  typeof firebaseConfig?.projectId === 'string' &&
    firebaseConfig.projectId.trim() !== '' &&
    firebaseConfig.projectId !== 'remixed-project-id' &&
    typeof firebaseConfig?.apiKey === 'string' &&
    firebaseConfig.apiKey.trim() !== '' &&
    firebaseConfig.apiKey !== 'remixed-api-key'
);

export const isFirebaseConfigured = hasValidConfig;

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let providerInstance: GoogleAuthProvider | null = null;

if (hasValidConfig) {
  app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
  providerInstance = new GoogleAuthProvider();
}

export const auth = authInstance;
export const googleAuthProvider = providerInstance;
