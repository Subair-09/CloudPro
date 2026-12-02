import {
  apiFetch,
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  setAuthTokens,
} from './apiClient';
import type { UserAccount, UserRole } from '../types/platform';

export interface LoginCredentials {
  email: string;
  password: string;
  expectedRole: UserRole;
}

interface TokenApiResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: UserAccount;
}

export const authService = {
  async login({
    email,
    password,
    expectedRole,
  }: LoginCredentials): Promise<UserAccount> {
    if (!email.trim() || !password.trim()) {
      throw new Error('Please enter both email address and password.');
    }

    const res = await apiFetch<TokenApiResponse>('/api/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({
        email: email.trim(),
        password,
        expected_role: expectedRole,
      }),
    });

    setAuthTokens(res.access_token, res.refresh_token);
    return res.user;
  },

  async restoreSession(): Promise<UserAccount | null> {
    if (!getAccessToken() && !getRefreshToken()) {
      return null;
    }
    try {
      return await apiFetch<UserAccount>('/api/auth/me');
    } catch {
      clearAuthTokens();
      return null;
    }
  },

  async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<UserAccount> {
    const res = await apiFetch<TokenApiResponse>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });
    setAuthTokens(res.access_token, res.refresh_token);
    return res.user;
  },

  async logout(): Promise<void> {
    const refreshToken = getRefreshToken();
    try {
      if (getAccessToken()) {
        await apiFetch('/api/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
      }
    } catch {
      // Clear local session regardless of server reachability
    } finally {
      clearAuthTokens();
    }
  },
};
