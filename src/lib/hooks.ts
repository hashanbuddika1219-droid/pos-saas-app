import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useBusiness } from '@/lib/business';

/**
 * Generic data fetcher scoped to the active business.
 * Pass a builder function that receives (supabase, businessId, branchId) and returns a query.
 */
export function useBusinessQuery<T>(
  builder: (supa: typeof supabase, businessId: string, branchId: string | null) => any,
  deps: any[] = [],
): { data: T[] | null; loading: boolean; error: string | null; refresh: () => void } {
  const { activeBusiness, activeBranch } = useBusiness();
  const [data, setData] = useState<T[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [counter, setCounter] = useState(0);

  const refresh = useCallback(() => setCounter((c) => c + 1), []);

  useEffect(() => {
    if (!activeBusiness) {
      setData(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    builder(supabase, activeBusiness.id, activeBranch?.id ?? null)
      .then((res: any) => {
        if (cancelled) return;
        if (res.error) {
          setError(res.error.message);
          setData(null);
        } else {
          setData(res.data ?? []);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Request failed');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBusiness?.id, activeBranch?.id, counter, ...deps]);

  return { data, loading, error, refresh };
}

/** Fetch a single row by id within the active business. */
export async function fetchById<T>(
  table: string,
  id: string,
  select = '*',
): Promise<T | null> {
  const { data, error } = await supabase.from(table).select(select).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as T | null;
}

/** Insert a row, auto-scoping business_id. */
export async function insertRow(table: string, payload: Record<string, any>) {
  const { data, error } = await supabase.from(table).insert(payload).select().single();
  if (error) throw error;
  return data;
}

/** Update a row by id. */
export async function updateRow(table: string, id: string, payload: Record<string, any>) {
  const { data, error } = await supabase.from(table).update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

/** Delete a row by id. */
export async function deleteRow(table: string, id: string) {
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) throw error;
}
