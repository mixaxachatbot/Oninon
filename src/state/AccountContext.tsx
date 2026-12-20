import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { authAvailable, fetchSession, type SessionUser } from '../lib/api';
import { isDesktopApp } from '../lib/bridge';

interface AccountValue {
  user: SessionUser | null;
  loading: boolean;
  available: boolean;
  displayName: string;
  refresh: () => Promise<void>;
  signIn: () => Promise<{ ok: boolean; message?: string }>;
  signOut: () => Promise<void>;
}

const AccountContext = createContext<AccountValue | null>(null);

export function useAccount(): AccountValue {
  const value = useContext(AccountContext);
  if (!value) throw new Error('useAccount must be used inside AccountProvider');
  return value;
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(authAvailable);

  const refresh = useCallback(async () => {
    if (!authAvailable) {
      setUser(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setUser(await fetchSession());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Desktop app: sign in through the browser, then reload the account with the new token.
  const signIn = useCallback(async (): Promise<{ ok: boolean; message?: string }> => {
    if (!isDesktopApp || !window.oninon) return { ok: false, message: 'Sign in on the hosted web app.' };
    try {
      const result = await window.oninon.signIn();
      if (result.ok) await refresh();
      return result;
    } catch {
      return { ok: false, message: 'Sign-in could not start. Try again.' };
    }
  }, [refresh]);

  const signOut = useCallback(async () => {
    if (isDesktopApp && window.oninon) {
      try {
        await window.oninon.signOut();
      } catch {
        // The token is cleared on the next successful sign out.
      }
      await refresh();
    }
  }, [refresh]);

  const value = useMemo<AccountValue>(() => {
    const displayName =
      (user?.name && user.name.trim()) ||
      (user?.email ? user.email.split('@')[0] : '') ||
      'Oninon user';
    return { user, loading, available: authAvailable, displayName, refresh, signIn, signOut };
  }, [user, loading, refresh, signIn, signOut]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
