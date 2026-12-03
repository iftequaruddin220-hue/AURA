import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { getJson } from '../lib/apiClient';
import { UserRole } from '../types';

export interface ServerWorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  isOwner: boolean;
  createdAt: string;
}

export interface ServerAuthProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  defaultWorkspaceId: string;
}

interface AuthMeResponse {
  user: ServerAuthProfile;
  permissions: Record<string, boolean>;
  workspaces: ServerWorkspaceSummary[];
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: ServerAuthProfile | null;
  permissions: Record<string, boolean>;
  workspaces: ServerWorkspaceSummary[];
  activeWorkspaceId: string | null;
  setActiveWorkspaceId: (workspaceId: string) => void;
  isLoading: boolean;
  authError: string | null;
  isAuthenticated: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<ServerAuthProfile | null>(null);
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});
  const [workspaces, setWorkspaces] = useState<ServerWorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Tokens are retrieved dynamically from Firebase Auth SDK memory — never persisted to localStorage/sessionStorage.
  const getIdToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      if (!firebaseUser) return null;
      try {
        return await firebaseUser.getIdToken(forceRefresh);
      } catch {
        return null;
      }
    },
    [firebaseUser]
  );

  const loadServerProfile = useCallback(async (user: FirebaseUser) => {
    try {
      const token = await user.getIdToken();
      const me = await getJson<AuthMeResponse>('/api/v1/auth/me', { token });
      setProfile(me.user);
      setPermissions(me.permissions || {});
      setWorkspaces(me.workspaces || []);
      setActiveWorkspaceId((prev) => {
        if (prev && me.workspaces.some((w) => w.id === prev)) return prev;
        return me.user.defaultWorkspaceId || me.workspaces[0]?.id || null;
      });
      setAuthError(null);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Unable to verify your workspace session.');
      setProfile(null);
      setPermissions({});
      setWorkspaces([]);
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      setFirebaseUser(null);
      setProfile(null);
      setPermissions({});
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setIsLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await loadServerProfile(user);
      } else {
        setProfile(null);
        setPermissions({});
        setWorkspaces([]);
        setActiveWorkspaceId(null);
        setAuthError(null);
      }
      setIsLoading(false);
    });
    return () => unsubscribe();
  }, [loadServerProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (!auth) {
      setAuthError('Firebase Sign-In is not configured. Add VITE_FIREBASE_* environment variables to enable Google Sign-In.');
      return;
    }
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      if (result.user) {
        await loadServerProfile(result.user);
      }
    } catch (error: any) {
      if (error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request') {
        return;
      }
      setAuthError(error instanceof Error ? error.message : 'Google sign-in failed.');
    }
  }, [loadServerProfile]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    if (auth) {
      await signOut(auth);
    }
    setProfile(null);
    setPermissions({});
    setWorkspaces([]);
    setActiveWorkspaceId(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadServerProfile(firebaseUser);
    }
  }, [firebaseUser, loadServerProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      permissions,
      workspaces,
      activeWorkspaceId,
      setActiveWorkspaceId,
      isLoading,
      authError,
      isAuthenticated: Boolean(firebaseUser && profile),
      signInWithGoogle,
      signOutUser,
      getIdToken,
      refreshProfile,
    }),
    [
      firebaseUser,
      profile,
      permissions,
      workspaces,
      activeWorkspaceId,
      isLoading,
      authError,
      signInWithGoogle,
      signOutUser,
      getIdToken,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
