import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { API_URL } from './api';

interface AdminAccessState {
  isAdmin: boolean;
  email: string | null;
  loading: boolean;
}

const AdminAccessContext = createContext<AdminAccessState>({
  isAdmin: false,
  email: null,
  loading: true,
});

export function AdminAccessProvider({ children }: { children: ReactNode }) {
  const { getToken } = useAuth();
  const [state, setState] = useState<AdminAccessState>({
    isAdmin: false,
    email: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const token = await getToken();
        const response = await fetch(`${API_URL}/api/admin/access`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error('Could not check admin access.');
        const data = await response.json();
        if (!cancelled) {
          setState({
            isAdmin: Boolean(data.isAdmin),
            email: data.email ?? null,
            loading: false,
          });
        }
      } catch (error) {
        console.error(error);
        if (!cancelled) setState({ isAdmin: false, email: null, loading: false });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getToken]);

  const value = useMemo(
    () => ({ isAdmin: state.isAdmin, email: state.email, loading: state.loading }),
    [state.isAdmin, state.email, state.loading],
  );

  return <AdminAccessContext.Provider value={value}>{children}</AdminAccessContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAdminAccess() {
  return useContext(AdminAccessContext);
}
