import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleAuthProvider, isFirebaseConfigured } from './firebase';
import type { UserProfile } from '../types/map';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  idToken: string | null;
  loading: boolean;
  authConfigured: boolean;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(isFirebaseConfigured);

  const fetchBackendProfile = useCallback(async (user: User) => {
    try {
      const token = await user.getIdToken();
      setIdToken(token);
      const res = await fetch('/api/v1/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { user: UserProfile };
        setProfile(data.user);
      }
    } catch {
      // Non-fatal profile sync error
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await fetchBackendProfile(user);
      } else {
        setIdToken(null);
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [fetchBackendProfile]);

  const signIn = useCallback(async () => {
    if (!auth || !googleAuthProvider) {
      return;
    }
    const cred = await signInWithPopup(auth, googleAuthProvider);
    await fetchBackendProfile(cred.user);
  }, [fetchBackendProfile]);

  const logout = useCallback(async () => {
    if (auth) {
      await signOut(auth);
    }
    setIdToken(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await fetchBackendProfile(firebaseUser);
    }
  }, [firebaseUser, fetchBackendProfile]);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (firebaseUser) {
        const freshToken = await firebaseUser.getIdToken();
        setIdToken(freshToken);
        headers.set('Authorization', `Bearer ${freshToken}`);
      } else if (idToken) {
        headers.set('Authorization', `Bearer ${idToken}`);
      }
      return fetch(input, { ...init, headers });
    },
    [firebaseUser, idToken]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        idToken,
        loading,
        authConfigured: isFirebaseConfigured,
        signIn,
        logout,
        refreshProfile,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
