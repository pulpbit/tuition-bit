import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { API_URL } from './api';
import type { PlanCatalogEntry, PlanInfo } from '../types';

interface PlanState {
  plan: PlanInfo | null;
  catalog: PlanCatalogEntry[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const PlanContext = createContext<PlanState>({
  plan: null,
  catalog: [],
  loading: true,
  error: null,
  refresh: async () => {},
});

export function PlanProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const { getToken } = useAuth();
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [catalog, setCatalog] = useState<PlanCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/api/account/plan`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Could not load your plan.');
      const data = await response.json();
      setPlan(data.plan ?? null);
      setCatalog(Array.isArray(data.catalog) ? data.catalog : []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your plan.');
    } finally {
      setLoading(false);
    }
  }, [getToken, enabled]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({ plan, catalog, loading, error, refresh }),
    [plan, catalog, loading, error, refresh],
  );

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlan() {
  return useContext(PlanContext);
}

/** True when an API response is the plan-capacity rejection. */
export function isPlanLimitError(
  data: unknown,
): data is { error: string; code: 'plan_limit'; message: string; plan: PlanInfo; adding?: number } {
  if (!data || typeof data !== 'object') return false;
  const row = data as { code?: string; error?: string };
  return row.code === 'plan_limit' || row.error === 'plan_limit';
}

/** Read a JSON error body without throwing on an empty response. */
export async function readError(response: Response, fallback = 'Something went wrong.'): Promise<any> {
  return response.json().catch(() => ({ error: fallback }));
}
