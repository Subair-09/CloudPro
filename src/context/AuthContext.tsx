import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { authService, type LoginCredentials } from '../services/authService';
import type { UserAccount } from '../types/platform';

interface AuthContextValue {
  user: UserAccount | null;
  isLoading: boolean;
  isInitializing: boolean;
  login: (credentials: LoginCredentials) => Promise<UserAccount>;
  completePasswordReset: (
    currentPassword: string,
    newPassword: string
  ) => Promise<UserAccount>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    let active = true;
    authService
      .restoreSession()
      .then((restored) => {
        if (active) setUser(restored);
      })
      .finally(() => {
        if (active) setIsInitializing(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function login(credentials: LoginCredentials): Promise<UserAccount> {
    setIsLoading(true);
    try {
      const account = await authService.login(credentials);
      setUser(account);
      return account;
    } finally {
      setIsLoading(false);
    }
  }

  async function completePasswordReset(
    currentPassword: string,
    newPassword: string
  ): Promise<UserAccount> {
    setIsLoading(true);
    try {
      const updated = await authService.changePassword(
        currentPassword,
        newPassword
      );
      setUser(updated);
      return updated;
    } finally {
      setIsLoading(false);
    }
  }

  async function logout(): Promise<void> {
    setIsLoading(true);
    try {
      await authService.logout();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isInitializing,
        login,
        completePasswordReset,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
