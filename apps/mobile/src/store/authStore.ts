import { useWalletStore } from './walletStore';
import { unregisterDevicePushTokenOnLogout } from '../services/pushNotifications';
import { create } from 'zustand';
import { UserProfile } from '@adpayon/shared';
import {
  AuthTokens,
  BackendUser,
  getProfileApi,
  logoutApi,
  mapBackendUserToProfile,
} from '../services/api/auth.api';
import {
  ApiError,
  getAccessToken,
  isTransientConnectivityError,
  performTokenRefresh,
  registerSessionInvalidatedHandler,
  setAccessToken,
} from '../services/api/client';
import {
  clearRefreshToken,
  getRefreshToken,
  setRefreshToken,
} from '../services/storage/secureStorage';

interface AuthState {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  sessionRestoreError: string | null;
  initializeAuth: () => Promise<boolean>;
  setAuthSession: (backendUser: BackendUser, tokens: AuthTokens) => Promise<void>;
  login: (user: UserProfile, token: string) => void;
  logout: () => Promise<void>;
  clearLocalSession: () => Promise<void>;
  updateUser: (patch: Partial<UserProfile>) => void;
  unlockDashboard: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => {
  registerSessionInvalidatedHandler(() => {
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      isInitialized: true,
      sessionRestoreError: null,
    });
  });

  return {
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,
  isInitialized: false,
  sessionRestoreError: null,

  /**
   * Initializes authentication state on app launch by rehydrating the refresh
   * token from hardware-backed secure storage and validating against the backend.
   * Preserves valid refresh tokens on transient network/timeout/429/5xx errors.
   */
  initializeAuth: async () => {
    set({ isLoading: true, sessionRestoreError: null });
    try {
      const persistedRefreshToken = await getRefreshToken();
      if (!persistedRefreshToken) {
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isLoading: false,
          isInitialized: true,
          sessionRestoreError: null,
        });
        return false;
      }

      if (!getAccessToken()) {
        const refreshedAccessToken = await performTokenRefresh();
        if (!refreshedAccessToken) {
          await clearRefreshToken();
          setAccessToken(null);
          set({
            user: null,
            token: null,
            isAuthenticated: false,
            isLoading: false,
            isInitialized: true,
            sessionRestoreError: null,
          });
          return false;
        }
      }

      // Validate session and retrieve live profile from backend
      const profileResponse = await getProfileApi();
      if (profileResponse.success && profileResponse.data?.user) {
        const userProfile = mapBackendUserToProfile(profileResponse.data.user);
        set({
          user: userProfile,
          token: getAccessToken(),
          isAuthenticated: true,
          isLoading: false,
          isInitialized: true,
          sessionRestoreError: null,
        });
        return true;
      }

      // Definitive invalid profile response
      await clearRefreshToken();
      setAccessToken(null);
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        isLoading: false,
        isInitialized: true,
        sessionRestoreError: null,
      });
      return false;
    } catch (err: any) {
      if (isTransientConnectivityError(err)) {
        // Keep refresh token intact; allow user to retry without forcing OTP login
        set({
          isLoading: false,
          isInitialized: false,
          sessionRestoreError:
            err instanceof ApiError
              ? err.message
              : 'Unable to reach AdPayOn server. Please check your connection and try again.',
        });
        return false;
      }

      // Definitive auth rejection (401/403/deleted/suspended)
      await clearRefreshToken();
      setAccessToken(null);
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        isLoading: false,
        isInitialized: true,
        sessionRestoreError: null,
      });
      return false;
    }
  },

  /**
   * Establishes an authenticated session: stores access token in memory,
   * stores refresh token in secure storage, and sets user profile in state.
   */
  setAuthSession: async (backendUser: BackendUser, tokens: AuthTokens) => {
    useWalletStore.getState().reset();
    setAccessToken(tokens.accessToken);
    await setRefreshToken(tokens.refreshToken);
    const userProfile = mapBackendUserToProfile(backendUser);

    set({
      user: userProfile,
      token: tokens.accessToken,
      isAuthenticated: true,
      isLoading: false,
      isInitialized: true,
      sessionRestoreError: null,
    });
  },

  /**
   * Backward-compatible login helper.
   */
  login: (user, token) => {
    setAccessToken(token);
    set({
      user,
      token,
      isAuthenticated: true,
      isLoading: false,
      isInitialized: true,
      sessionRestoreError: null,
    });
  },

  /**
   * Clears local credentials, profile, and cached wallet without calling backend logout
   * (used after permanent account deletion).
   */
  clearLocalSession: async () => {
    useWalletStore.getState().reset();
    await clearRefreshToken();
    setAccessToken(null);
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      isInitialized: true,
      sessionRestoreError: null,
    });
  },

  /**
   * Completely tears down authenticated session on device and backend.
   */
  logout: async () => {
    useWalletStore.getState().reset();
    try {
      await unregisterDevicePushTokenOnLogout().catch(() => {});
      const refreshToken = await getRefreshToken();
      if (refreshToken) {
        await logoutApi(refreshToken).catch(() => {});
      }
    } catch {
      // Silent error during network logout
    } finally {
      await clearRefreshToken();
      setAccessToken(null);
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        isLoading: false,
        isInitialized: true,
        sessionRestoreError: null,
      });
    }
  },

  updateUser: (patch) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...patch } : null,
    })),

  unlockDashboard: () =>
    set((state) => ({
      user: state.user
        ? {
            ...state.user,
            dashboardUnlocked: true,
            isActive: true,
            signupBonusClaimed: true,
          }
        : null,
    })),
  };
});

if (typeof window !== 'undefined') {
  (window as any).__authStore = useAuthStore;
}
