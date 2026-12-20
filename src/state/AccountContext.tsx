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

interface AccountValue {
  user: SessionUser | null;
  loading: boolean;
  available: boolean;
  displayName: string;
  refresh: () => Promise<void>;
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

  const value = useMemo<AccountValue>(() => {
    const displayName =
      (user?.name && user.name.trim()) ||
      (user?.email ? user.email.split('@')[0] : '') ||
      'Oninon user';
    return { user, loading, available: authAvailable, displayName, refresh };
  }, [user, loading, refresh]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
