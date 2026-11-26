import { create } from 'zustand';
import { CurrentUser } from '../types/common.types';
import { httpRequest } from '../lib/httpClient';

const TOKEN_STORAGE_KEY = 'vtf_access_token';
const USER_STORAGE_KEY = 'vtf_current_user';

function loadStoredUser(): CurrentUser | null {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const rawUser = localStorage.getItem(USER_STORAGE_KEY);
    if (!token || !rawUser) return null;
    const parsed = JSON.parse(rawUser) as CurrentUser;
    if (!parsed || !parsed.id || !parsed.username) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthState {
  user: CurrentUser | null;
  token: string | null;
  setUser: (user: CurrentUser | null) => void;
  loginSuccess: (token: string, user: CurrentUser) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: loadStoredUser(),
  token:
    typeof window !== 'undefined'
      ? localStorage.getItem(TOKEN_STORAGE_KEY)
      : null,
  setUser: (user) => {
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
    set({ user });
  },
  loginSuccess: (token, user) => {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    set({ token, user });
  },
  logout: () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    // Hủy auto-select của Google One Tap khi đăng xuất
    try {
      (window as any).google?.accounts?.id?.disableAutoSelect?.();
    } catch {
      // ignore
    }
    set({ user: null, token: null });
  },
  refreshProfile: async () => {
    const token = get().token || localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return;
    try {
      const res = await httpRequest<{
        authenticated: boolean;
        user?: CurrentUser;
      }>('/auth/me');
      if (res.authenticated && res.user) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(res.user));
        set({ user: res.user, token });
      } else {
        get().logout();
      }
    } catch (err: any) {
      // Nếu token hết hạn / tài khoản bị khóa (401/403) thì đăng xuất
      if (err?.status === 401 || err?.status === 403) {
        get().logout();
      }
    }
  },
}));
